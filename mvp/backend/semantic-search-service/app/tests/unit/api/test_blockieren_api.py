"""
Blockieren (GET/POST/DELETE /api/v1/blockieren, GLOSSARY.md "Blockieren") mit gemocktem
Repository und Schalter. Gegen PostgreSQL: tests/integration/test_blockierungen.py.
"""

import uuid
from datetime import datetime, timezone
from types import SimpleNamespace
from unittest.mock import AsyncMock, Mock

import pytest
from fastapi import FastAPI
from fastapi.testclient import TestClient

from api.v1 import blockieren as modul
from api.v1.blockieren import router
from core.config import Settings
from dependencies import get_beitrag_laden, get_settings, get_statement_service
from repositories import blockierung_repository
from repositories.blockierung_repository import Blockierung
from services.schalter_service import SchalterService, schalter_service_setzen

pytestmark = [pytest.mark.unit, pytest.mark.api]

URL = "/api/v1/blockieren"
KIM = {"X-User": "kim-1"}
BEITRAG = uuid.UUID("11111111-1111-4111-8111-111111111111")
EIGENER = uuid.UUID("22222222-2222-4222-8222-222222222222")
GELOESCHTER = uuid.UUID("33333333-3333-4333-8333-333333333333")
ID = uuid.UUID("44444444-4444-4444-8444-444444444444")
ZEIT = datetime(2026, 12, 10, 9, 0, tzinfo=timezone.utc)

POST = uuid.UUID("55555555-5555-4555-8555-555555555555")
ZWEITER = uuid.UUID("66666666-6666-4666-8666-666666666666")
AUTOREN = {
    BEITRAG: "anna-1",
    EIGENER: "kim-1",
    GELOESCHTER: "ehemalige-person",
    POST: "anna-1",
    ZWEITER: "anna-1",
}
TYPEN = {POST: "post"}


@pytest.fixture
def repo(monkeypatch):
    r = Mock()
    r.liste.return_value = [Blockierung(ID, "kim-1", "anna-1", ZEIT)]
    r.blockieren.return_value = Blockierung(ID, "kim-1", "anna-1", ZEIT)
    r.aufheben.return_value = True
    monkeypatch.setattr(blockierung_repository, "_repository", r)
    monkeypatch.setattr(modul, "_namen", lambda kennungen: {"anna-1": "Anna B."})
    return r


@pytest.fixture
def schalter():
    def setzen(an: bool):
        schalter_service_setzen(
            SchalterService(
                admin_werte_lesen=lambda: {"blockieren": an},
                admin_wert_setzen=Mock(),
            )
        )

    setzen(True)
    yield setzen
    schalter_service_setzen(None)


def _client(obergrenze: bool = True) -> TestClient:
    app = FastAPI()
    app.include_router(router, prefix=URL)
    app.dependency_overrides[get_settings] = lambda: Settings(
        blockieren_aktiv=obergrenze
    )

    async def laden(content_id):
        autor = AUTOREN.get(content_id)
        if not autor:
            return None
        typ = SimpleNamespace(value=TYPEN.get(content_id, "commentary"))
        return SimpleNamespace(original_author=autor, content_type=typ)

    app.dependency_overrides[get_beitrag_laden] = lambda: laden

    async def antworten_mit_autor(ids):
        return {
            i: (
                SimpleNamespace(content_type=TYPEN.get(i, "commentary")),
                AUTOREN[i],
            )
            for i in ids
            if i in AUTOREN
        }

    statement_service = Mock()
    statement_service.antworten_mit_autor = AsyncMock(side_effect=antworten_mit_autor)
    app.dependency_overrides[get_statement_service] = lambda: statement_service
    return TestClient(app, raise_server_exceptions=False)


def test_liste_mit_namen_ohne_kennung(repo, schalter):
    antwort = _client().get(URL, headers=KIM)

    assert antwort.status_code == 200
    eintrag = antwort.json()["blockiert"][0]
    assert eintrag == {
        "id": str(ID),
        "name": "Anna B.",
        "angelegt_am": "2026-12-10T09:00:00Z",
    }
    assert "anna-1" not in antwort.text
    repo.liste.assert_called_once_with("kim-1")


def test_blockieren_loest_die_person_am_beitrag_selbst_auf(repo, schalter):
    antwort = _client().post(URL, json={"inhalt_id": str(BEITRAG)}, headers=KIM)

    assert antwort.status_code == 201
    assert antwort.json()["name"] == "Anna B."
    assert "anna-1" not in antwort.text
    repo.blockieren.assert_called_once_with("kim-1", "anna-1")


def test_blockieren_nennt_die_sichtbaren_beitraege_der_person(repo, schalter):
    """Sofort ausblenden: nur ihre, ohne den anonymen Post, den Beitrag selbst zuerst."""
    sichtbar = [str(i) for i in (ZWEITER, EIGENER, POST, BEITRAG, uuid.uuid4())]

    antwort = _client().post(
        URL, json={"inhalt_id": str(BEITRAG), "sichtbar": sichtbar}, headers=KIM
    )

    assert antwort.status_code == 201
    assert antwort.json()["ausblenden"] == [str(BEITRAG), str(ZWEITER)]
    assert "anna-1" not in antwort.text


def test_blockieren_bleibt_wenn_die_pruefung_scheitert(repo, schalter):
    """Scheitert das Nachschlagen, verschwinden die anderen erst beim naechsten Laden."""
    client = _client()
    dienst = client.app.dependency_overrides[get_statement_service]()
    dienst.antworten_mit_autor.side_effect = RuntimeError("weg")

    antwort = client.post(
        URL,
        json={"inhalt_id": str(BEITRAG), "sichtbar": [str(ZWEITER)]},
        headers=KIM,
    )

    assert antwort.status_code == 201
    assert antwort.json()["ausblenden"] == [str(BEITRAG)]
    repo.blockieren.assert_called_once_with("kim-1", "anna-1")


def test_blockieren_hoechstens_200_sichtbare(repo, schalter):
    sichtbar = [str(uuid.uuid4()) for _ in range(201)]

    antwort = _client().post(
        URL, json={"inhalt_id": str(BEITRAG), "sichtbar": sichtbar}, headers=KIM
    )

    assert antwort.status_code == 422
    repo.blockieren.assert_not_called()


@pytest.mark.parametrize(
    "inhalt,status",
    [(EIGENER, 422), (GELOESCHTER, 422), (uuid.uuid4(), 404), (POST, 404)],
    # Posts und Bilder sind anonym: Blockieren daran wuerde den Namen nennen
    ids=["sich-selbst", "geloeschte-person", "unbekannter-beitrag", "anonymer-post"],
)
def test_blockieren_abgelehnt(repo, schalter, inhalt, status):
    antwort = _client().post(URL, json={"inhalt_id": str(inhalt)}, headers=KIM)

    assert antwort.status_code == status
    repo.blockieren.assert_not_called()


def test_aufheben_nur_eigene(repo, schalter):
    assert _client().delete(f"{URL}/{ID}", headers=KIM).status_code == 204
    repo.aufheben.assert_called_once_with("kim-1", ID)

    repo.aufheben.return_value = False
    assert _client().delete(f"{URL}/{ID}", headers=KIM).status_code == 404


def test_ohne_anmeldung_401(repo, schalter):
    client = _client()
    assert client.get(URL).status_code == 401
    assert client.post(URL, json={"inhalt_id": str(BEITRAG)}).status_code == 401


@pytest.mark.parametrize("obergrenze,admin", [(False, True), (True, False)])
def test_ohne_schalter_404_ohne_datenbank(repo, schalter, obergrenze, admin):
    schalter(admin)
    client = _client(obergrenze)

    assert client.get(URL, headers=KIM).status_code == 404
    assert (
        client.post(URL, json={"inhalt_id": str(BEITRAG)}, headers=KIM).status_code
        == 404
    )
    assert client.delete(f"{URL}/{ID}", headers=KIM).status_code == 404
    repo.liste.assert_not_called()
    repo.blockieren.assert_not_called()


def test_datenbankfehler_500_ohne_details(repo, schalter):
    repo.blockieren.side_effect = RuntimeError("geheim")

    antwort = _client().post(URL, json={"inhalt_id": str(BEITRAG)}, headers=KIM)

    assert antwort.status_code == 500
    assert "geheim" not in antwort.text


class TestDatenschutz:
    """Absatz der DSE: an oder Eintraege gespeichert (wie die Merkliste), ohne Anmeldung."""

    def test_an_ohne_datenbank(self, repo, schalter):
        antwort = _client().get(f"{URL}/datenschutz")
        assert antwort.json() == {"aktiv": True, "gespeichert": True}
        repo.gibt_eintraege.assert_not_called()

    @pytest.mark.parametrize("gespeichert", [True, False])
    def test_aus_fragt_ob_eintraege_da_sind(self, repo, schalter, gespeichert):
        schalter(False)
        repo.gibt_eintraege.return_value = gespeichert
        antwort = _client().get(f"{URL}/datenschutz")
        assert antwort.status_code == 200
        assert antwort.json() == {"aktiv": False, "gespeichert": gespeichert}

    def test_datenbank_weg_gilt_gespeichert(self, repo, schalter):
        schalter(False)
        repo.gibt_eintraege.side_effect = RuntimeError("weg")
        antwort = _client().get(f"{URL}/datenschutz")
        assert antwort.json() == {"aktiv": False, "gespeichert": True}
