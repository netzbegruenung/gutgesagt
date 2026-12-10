"""
Satz-Feed ueber die API: /content/recent/fangkorb/saetze (auch ohne Konto) und die
Freigabe am eigenen Satz (/rawinput/{id}/draft/startseite).
"""

import uuid
from datetime import datetime, timedelta, timezone
from unittest.mock import MagicMock

import pytest
from fastapi import FastAPI
from fastapi.testclient import TestClient

from api.v1.content import get_einwilligungen, router as content_router
from api.v1.einwurf import router as einwurf_router
from core.config import Settings
from dependencies import get_settings, require_art9_einwilligung
from domain.satz_feed import Freigabe, Kandidat
from repositories.einwurf_repository import get_einwurf_repository
from services.einstellungen_service import (
    EinstellungenService,
    einstellungen_service_setzen,
)
from services.schalter_service import SchalterService, schalter_service_setzen

pytestmark = pytest.mark.unit

URL = "/api/v1/content/recent/fangkorb/saetze"
SATZ = "Windkraft schafft Jobs vor Ort"


@pytest.fixture
def schalter():
    """Admin-Wert satz_feed an; die Obergrenze setzt jeder Test ueber Settings."""
    schalter_service_setzen(
        SchalterService(lambda: {"satz_feed": True}, lambda *a: None)
    )
    # Wartezeit: Standard (24 h), ohne Datenbank
    einstellungen_service_setzen(EinstellungenService(lambda: {}, lambda *a: None))
    yield
    schalter_service_setzen(None)
    einstellungen_service_setzen(None)


def _client(an: bool, kandidaten=(), zaehlende=("alice",)):
    app = FastAPI()
    app.include_router(content_router, prefix="/api/v1/content")
    app.include_router(einwurf_router, prefix="/api/v1/rawinput")
    repository = MagicMock()
    repository.feed_kandidaten.return_value = list(kandidaten)
    repository.startseite_freigeben.return_value = Freigabe.FREIGEGEBEN
    repository.startseite_zuruecknehmen.return_value = True
    einwilligungen = MagicMock()
    einwilligungen.zaehlende.return_value = set(zaehlende)
    app.dependency_overrides[get_einwurf_repository] = lambda: repository
    app.dependency_overrides[get_einwilligungen] = lambda: einwilligungen
    app.dependency_overrides[get_settings] = lambda: Settings(satz_feed_aktiv=an)
    app.dependency_overrides[require_art9_einwilligung] = lambda: None
    return TestClient(app), repository


def _kandidat(**werte):
    standard = dict(
        satz_id="s1",
        einwurf_id="e1",
        satz="Windkraft schafft Jobs vor Ort",
        user_id="alice",
        freigegeben_am=datetime.now(timezone.utc) - timedelta(days=2),
        url="https://www.instagram.com/p/abc/",
        themen=["klima"],
    )
    standard.update(werte)
    return Kandidat(**standard)


def test_schalter_aus_nur_zahlen(schalter):
    """Aus: 200 mit aktiv false, ohne die Datenbank zu fragen (automatischer Abruf)."""
    client, repository = _client(False, [_kandidat()])

    antwort = client.get(URL, headers={"X-User": "anonymous"})

    assert antwort.status_code == 200
    assert antwort.json() == {"aktiv": False, "saetze": []}
    repository.feed_kandidaten.assert_not_called()


def test_an_nur_satz_thema_netzwerk_alter(schalter):
    client, _ = _client(True, [_kandidat()])

    body = client.get(URL, headers={"X-User": "anonymous"}).json()

    assert body["aktiv"] is True
    [satz] = body["saetze"]
    assert set(satz) == {"id", "satz", "themen", "netzwerk", "alter_tage"}
    assert satz["satz"] == "Windkraft schafft Jobs vor Ort"
    assert satz["netzwerk"] == "Instagram"
    assert [t["schluessel"] for t in satz["themen"]] == ["klima"]
    # Keine Kennung, kein Link, kein Bild-Link irgendwo in der Antwort
    text = str(body)
    for verboten in ("alice", "instagram.com", "http", "e1"):
        assert verboten not in text


def test_blockierte_person_faellt_weg_und_der_feed_rueckt_nach(schalter, monkeypatch):
    """Blockieren: vor der Auswahl filtern, der naechste Satz des Einwurfs rueckt nach."""
    import api.v1.content as content_modul

    gefragt = []

    def blockierte(aufrufer):
        gefragt.append(aufrufer.kennung)
        return frozenset({"anna"})

    monkeypatch.setattr(content_modul, "blockierte_kennungen", blockierte)
    jetzt = datetime.now(timezone.utc)
    client, _ = _client(
        True,
        [
            _kandidat(
                satz_id="s1",
                user_id="anna",
                satz="Erster Satz zum Thema Wind",
                freigegeben_am=jetzt - timedelta(days=3),
            ),
            _kandidat(satz_id="s2", freigegeben_am=jetzt - timedelta(days=2)),
        ],
        zaehlende=("alice", "anna"),
    )

    body = client.get(URL, headers={"X-User": "kim"}).json()

    assert [s["id"] for s in body["saetze"]] == ["s2"]
    assert gefragt == ["kim"]


def test_ohne_einwilligung_nicht(schalter):
    client, _ = _client(True, [_kandidat(user_id="carla")])

    assert client.get(URL).json()["saetze"] == []


def test_freigeben_speichert_die_kennung_des_texts(schalter):
    client, repository = _client(True)
    einwurf = uuid.uuid4()

    antwort = client.put(
        f"/api/v1/rawinput/{einwurf}/draft/startseite",
        json={"wortlaut": "startseite-satz-2026-12-08", "sentence": SATZ},
        headers={"X-User": "alice"},
    )

    assert antwort.status_code == 200
    assert antwort.json() == {"freigegeben": True}
    repository.startseite_freigeben.assert_called_once_with(
        einwurf, "alice", "startseite-satz-2026-12-08", SATZ
    )


def test_freigeben_mit_unbekanntem_text_422(schalter):
    client, repository = _client(True)

    antwort = client.put(
        f"/api/v1/rawinput/{uuid.uuid4()}/draft/startseite",
        json={"wortlaut": "erfunden", "sentence": SATZ},
        headers={"X-User": "alice"},
    )

    assert antwort.status_code == 422
    repository.startseite_freigeben.assert_not_called()


def test_freigeben_bei_schalter_aus_404(schalter):
    client, repository = _client(False)

    antwort = client.put(
        f"/api/v1/rawinput/{uuid.uuid4()}/draft/startseite",
        json={"wortlaut": "startseite-satz-2026-12-08", "sentence": SATZ},
        headers={"X-User": "alice"},
    )

    assert antwort.status_code == 404
    repository.startseite_freigeben.assert_not_called()


def test_freigeben_ohne_eigenen_satz_404(schalter):
    client, repository = _client(True)
    repository.startseite_freigeben.return_value = Freigabe.KEIN_SATZ

    antwort = client.put(
        f"/api/v1/rawinput/{uuid.uuid4()}/draft/startseite",
        json={"wortlaut": "startseite-satz-2026-12-08", "sentence": SATZ},
        headers={"X-User": "bob"},
    )

    assert antwort.status_code == 404


@pytest.mark.parametrize("ergebnis", [Freigabe.ANDERER_TEXT, Freigabe.AUS_DEM_HINWEIS])
def test_freigeben_anderer_text_oder_aus_dem_hinweis_409_mit_grund(schalter, ergebnis):
    """Anderer Text als gesehen (Race) oder der Hinweis des Einwurfs: 409 mit Satz."""
    client, repository = _client(True)
    repository.startseite_freigeben.return_value = ergebnis

    antwort = client.put(
        f"/api/v1/rawinput/{uuid.uuid4()}/draft/startseite",
        json={"wortlaut": "startseite-satz-2026-12-08", "sentence": SATZ},
        headers={"X-User": "alice"},
    )

    assert antwort.status_code == 409
    assert antwort.json()["detail"]


def test_freigeben_gesperrt_409_mit_sperrgrund(schalter):
    """Von der Moderation genommen: 409 mit dem Grund, nie ohne (Art. 17 DSA)."""
    client, repository = _client(True)
    repository.startseite_freigeben.return_value = Freigabe.GESPERRT
    repository.startseite_sperrgrund.return_value = "personendaten_dritter"

    antwort = client.put(
        f"/api/v1/rawinput/{uuid.uuid4()}/draft/startseite",
        json={"wortlaut": "startseite-satz-2026-12-08", "sentence": SATZ},
        headers={"X-User": "alice"},
    )

    assert antwort.status_code == 409
    assert antwort.json()["detail"] == {"gesperrt": "personendaten_dritter"}


def test_aus_dem_feed_ohne_grund_422(schalter):
    from unittest.mock import AsyncMock

    from api.v1.moderation import router as moderation_router
    from dependencies import get_moderation_service

    app = FastAPI()
    app.include_router(moderation_router, prefix="/api/v1/moderation")
    service = MagicMock()
    service.satz_aus_dem_feed_nehmen = AsyncMock(return_value=True)
    app.dependency_overrides[get_moderation_service] = lambda: service
    app.dependency_overrides[get_settings] = lambda: Settings()
    admin = {"X-User": "admin-1", "X-Is-Admin": "true"}
    pfad = f"/api/v1/moderation/feed-satz/{uuid.uuid4()}/aus-dem-feed"

    assert TestClient(app).put(pfad, json={}, headers=admin).status_code == 422
    assert (
        TestClient(app)
        .put(pfad, json={"grund": "personendaten_dritter"}, headers=admin)
        .status_code
        == 200
    )
    assert (
        service.satz_aus_dem_feed_nehmen.await_args.args[2] == "personendaten_dritter"
    )


def test_freigeben_ohne_satz_422(schalter):
    client, repository = _client(True)

    antwort = client.put(
        f"/api/v1/rawinput/{uuid.uuid4()}/draft/startseite",
        json={"wortlaut": "startseite-satz-2026-12-08"},
        headers={"X-User": "alice"},
    )

    assert antwort.status_code == 422
    repository.startseite_freigeben.assert_not_called()


def test_herunternehmen_geht_auch_bei_schalter_aus(schalter):
    client, repository = _client(False)
    einwurf = uuid.uuid4()

    antwort = client.delete(
        f"/api/v1/rawinput/{einwurf}/draft/startseite", headers={"X-User": "alice"}
    )

    assert antwort.status_code == 200
    assert antwort.json() == {"freigegeben": False}
    repository.startseite_zuruecknehmen.assert_called_once_with(einwurf, "alice")


def test_herunternehmen_ohne_anmeldung_401(schalter):
    client, _ = _client(True)

    antwort = client.delete(
        f"/api/v1/rawinput/{uuid.uuid4()}/draft/startseite",
        headers={"X-User": "anonymous"},
    )

    assert antwort.status_code == 401


def test_admin_liste_mit_erscheinungszeit(schalter):
    """Admins sehen freigegebene Saetze schon in der Wartezeit, ohne Kennung."""
    from unittest.mock import AsyncMock

    from api.v1.moderation import router as moderation_router
    from dependencies import get_moderation_service
    from domain.satz_feed import FreigegebenerSatz

    app = FastAPI()
    app.include_router(moderation_router, prefix="/api/v1/moderation")
    service = MagicMock()
    freigabe = datetime(2026, 12, 8, 10, 0, tzinfo=timezone.utc)
    service.freigegebene_saetze = AsyncMock(
        return_value=[FreigegebenerSatz("s1", "Ein Satz", freigabe)]
    )
    app.dependency_overrides[get_moderation_service] = lambda: service
    app.dependency_overrides[get_settings] = lambda: Settings()

    antwort = TestClient(app).get(
        "/api/v1/moderation/feed-saetze",
        headers={"X-User": "admin-1", "X-Is-Admin": "true"},
    )

    assert antwort.status_code == 200
    [satz] = antwort.json()
    assert set(satz) == {"satz_id", "satz", "freigegeben_am", "erscheint_am"}
    assert satz["erscheint_am"].startswith("2026-12-09T10:00")
