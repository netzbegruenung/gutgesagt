"""
Fundstueck-Feature: Goldnugget oder Braunbrocken, Wege am Braunbrocken, Fund -> Aussage,
Fund als Herkunft (Schalter), und dass Braunbrocken nie oeffentlich werden.
"""

import uuid
from datetime import date, datetime, timezone
from types import SimpleNamespace
from unittest.mock import AsyncMock, MagicMock, patch

import pytest
from fastapi import FastAPI
from fastapi.testclient import TestClient

from api.v1.einwurf import router as einwurf_router
from dependencies import (
    get_commentary_service,
    get_generic_text_service,
    get_post_service,
)
from domain.models.content_type import ContentType
from domain.models.einwurf import (
    LAGEBILD_AB,
    AktionNichtErlaubt,
    BraunbrockenWeg,
    EinwurfNichtGefunden,
    EinwurfStatus,
    EinwurfWeg,
    NurFuerBraunbrocken,
)
from domain.satz_feed import Freigabe
from repositories.einwurf_repository import get_einwurf_repository
from utils.rate_limiter import ignorieren_rate_limiter, wege_laden_rate_limiter
from utils.tagesdeckel import wege_monatsdeckel

pytestmark = [pytest.mark.unit, pytest.mark.api]

EINWURF_ID = uuid.UUID("11111111-2222-3333-4444-555555555555")
BASIS = f"/api/v1/rawinput/{EINWURF_ID}"
KIM = {"X-User": "kim"}
TEXT = "Wärmepumpen funktionieren in alten Häusern grundsätzlich nicht."

app = FastAPI()
app.include_router(einwurf_router, prefix="/api/v1/rawinput")


def _einwurf(**overrides):
    eintrag = {
        "id": str(EINWURF_ID),
        "content": TEXT,
        "url": None,
        "image_url": None,
        "submitted_by": "kim",
        "source_channel": EinwurfWeg.WEB.value,
        "status": EinwurfStatus.OPEN.value,
        "created_at": datetime(2026, 12, 17, 12, 0, tzinfo=timezone.utc),
        "art": "braun",
    }
    eintrag.update(overrides)
    return eintrag


@pytest.fixture
def repository():
    repo = MagicMock()
    repo.create.return_value = _einwurf()
    repo.get_all.return_value = []
    repo.count.return_value = 0
    repo.text_und_art.return_value = (TEXT, "braun")
    repo.weg_waehlen.return_value = _einwurf(status="ignored")
    repo.art_setzen.return_value = _einwurf(art="gold")
    repo.herkunft_anhaengen.return_value = _einwurf(art="gold")
    repo.herkunft_loesen.return_value = _einwurf(art="gold")
    app.dependency_overrides[get_einwurf_repository] = lambda: repo
    yield repo
    app.dependency_overrides.clear()


@pytest.fixture
def client(repository):
    return TestClient(app)


@pytest.fixture(autouse=True)
def frische_zaehler():
    def leeren():
        ignorieren_rate_limiter._requests.clear()
        wege_laden_rate_limiter._requests.clear()
        wege_monatsdeckel._zaehler.clear()

    leeren()
    yield
    leeren()


class TestEinwerfen:
    def test_braunbrocken_ablegen(self, client, repository):
        antwort = client.post(
            "/api/v1/rawinput/addRawInput",
            json={"content": TEXT, "art": "braun"},
            headers=KIM,
        )

        assert antwort.status_code == 201
        assert repository.create.call_args.kwargs["art"] == "braun"

    def test_unbekannte_art_ist_422(self, client, repository):
        antwort = client.post(
            "/api/v1/rawinput/addRawInput",
            json={"content": TEXT, "art": "silber"},
            headers=KIM,
        )

        assert antwort.status_code == 422
        repository.create.assert_not_called()


class TestListe:
    def test_filtert_nach_art_und_themen_ohne_ignorierte(self, client, repository):
        client.get(
            "/api/v1/rawinput/getRawInputs",
            params={"art": "braun", "themen": ["klima", "klima", "verkehr"]},
            headers=KIM,
        )

        kwargs = repository.get_all.call_args.kwargs
        assert kwargs["art"] == "braun"
        assert kwargs["themen"] == ["klima", "verkehr"]
        assert kwargs["ohne_ignorierte"] is True
        assert repository.count.call_args.kwargs["angemeldet"] is True

    def test_unbekanntes_thema_ist_422(self, client, repository):
        antwort = client.get(
            "/api/v1/rawinput/getRawInputs", params={"themen": ["mond"]}, headers=KIM
        )

        assert antwort.status_code == 422
        repository.get_all.assert_not_called()

    def test_antwort_traegt_art_aber_keine_wege_je_person(self, client, repository):
        repository.get_all.return_value = [_einwurf()]
        repository.count.return_value = 1

        antwort = client.get("/api/v1/rawinput/getRawInputs", headers=KIM)

        (einwurf,) = antwort.json()["results"]
        assert einwurf["art"] == "braun"
        assert "eigene_wege" not in einwurf
        # Antworten ist ein normaler Beitrag und haengt nicht am Braunbrocken
        assert "aussage_ids" not in einwurf
        assert "aussage_wartet" not in einwurf


class TestArt:
    def test_einwerfer_aendert_die_art(self, client, repository):
        antwort = client.put(f"{BASIS}/art", json={"art": "gold"}, headers=KIM)

        assert antwort.status_code == 200
        assert antwort.json()["art"] == "gold"
        args = repository.art_setzen.call_args
        assert args.args[2] == "kim" and args.kwargs["ist_admin"] is False

    def test_fremde_ohne_adminrechte_ist_403(self, client, repository):
        repository.art_setzen.side_effect = AktionNichtErlaubt(EINWURF_ID)

        antwort = client.put(f"{BASIS}/art", json={"art": "gold"}, headers=KIM)

        assert antwort.status_code == 403

    def test_ohne_anmeldung_401(self, client, repository):
        antwort = client.put(f"{BASIS}/art", json={"art": "gold"})

        assert antwort.status_code == 401


WEG = "/api/v1/rawinput/weg"


def _weg(weg):
    return {"einwurf_id": str(EINWURF_ID), "weg": weg}


class TestWeg:
    def test_ignorieren_zaehlt_den_weg_ohne_person(self, client, repository):
        antwort = client.post(WEG, json=_weg("ignorieren"), headers=KIM)

        assert antwort.status_code == 200
        # Die Kennung geht nur als Aufrufer fuer die Antwort mit (eigener Satz)
        repository.weg_waehlen.assert_called_once_with(
            EINWURF_ID, BraunbrockenWeg.IGNORIEREN, "kim", zaehlen=True
        )

    def test_antworten_wird_nur_gezaehlt(self, client, repository):
        # Sebastian 18.12.2026: die Aussage entsteht im Beitragsformular, hier nur die Summe
        antwort = client.post(WEG, json=_weg("antworten"), headers=KIM)

        assert antwort.status_code == 200
        repository.weg_waehlen.assert_called_once_with(
            EINWURF_ID, BraunbrockenWeg.ANTWORTEN, "kim", zaehlen=True
        )

    def test_es_gibt_keinen_eigenen_weg_fuer_die_aussage_mehr(self, client, repository):
        antwort = client.post(
            f"{BASIS}/aussage",
            json={"text": "Eine Aussage in eigenen Worten."},
            headers=KIM,
        )

        assert antwort.status_code in (404, 405)

    def test_goldnugget_ist_409(self, client, repository):
        repository.weg_waehlen.side_effect = NurFuerBraunbrocken()

        antwort = client.post(WEG, json=_weg("melden"), headers=KIM)

        assert antwort.status_code == 409

    def test_unbekannter_einwurf_ist_404(self, client, repository):
        repository.weg_waehlen.side_effect = EinwurfNichtGefunden(EINWURF_ID)

        antwort = client.post(WEG, json=_weg("melden"), headers=KIM)

        assert antwort.status_code == 404

    def test_die_einwurf_id_steht_nicht_in_der_adresse(self, client, repository):
        # Jura 18.12.2026, M3: Das Zugriffsprotokoll haelt die Adresse fest
        antwort = client.post(f"{BASIS}/weg", json={"weg": "melden"}, headers=KIM)

        assert antwort.status_code in (404, 405)
        repository.weg_waehlen.assert_not_called()

    def test_ohne_einwurf_id_ist_422(self, client, repository):
        antwort = client.post(WEG, json={"weg": "melden"}, headers=KIM)

        assert antwort.status_code == 422
        repository.weg_waehlen.assert_not_called()


class TestSchutzDerWege:
    """#1148: Ignorieren gedrosselt, Lagebild nicht von einer Person allein zu fuellen."""

    @pytest.fixture(autouse=True)
    def schalter(self):
        with patch(
            "api.v1.einwurf.schalter_wirksam",
            side_effect=lambda name, _: name == "wege_monatsdeckel",
        ) as wirksam:
            yield wirksam

    def test_schalter_aus_merkt_sich_keine_person(self, client, repository, schalter):
        schalter.side_effect = lambda name, _: False

        client.post(WEG, json=_weg("melden"), headers=KIM)

        assert repository.weg_waehlen.call_args.kwargs["zaehlen"] is True
        assert wege_monatsdeckel._zaehler == {}

    @staticmethod
    def _gezaehlt(repository):
        return sum(a.kwargs["zaehlen"] for a in repository.weg_waehlen.call_args_list)

    def test_ignorieren_ist_je_person_gedrosselt(self, client, repository):
        for _ in range(ignorieren_rate_limiter.max_requests):
            assert (
                client.post(WEG, json=_weg("ignorieren"), headers=KIM).status_code
                == 200
            )
        bisher = repository.weg_waehlen.call_count

        antwort = client.post(WEG, json=_weg("ignorieren"), headers=KIM)

        assert antwort.status_code == 429
        assert repository.weg_waehlen.call_count == bisher
        # Andere Wege und andere Personen trifft die Grenze nicht
        assert client.post(WEG, json=_weg("melden"), headers=KIM).status_code == 200
        bo = client.post(WEG, json=_weg("ignorieren"), headers={"X-User": "bo"})
        assert bo.status_code == 200

    def test_eine_person_allein_erreicht_die_schwelle_nicht(self, client, repository):
        for _ in range(LAGEBILD_AB + 5):
            antwort = client.post(WEG, json=_weg("melden"), headers=KIM)
            assert antwort.status_code == 200

        assert self._gezaehlt(repository) == LAGEBILD_AB - 1

        client.post(WEG, json=_weg("melden"), headers={"X-User": "bo"})
        assert self._gezaehlt(repository) == LAGEBILD_AB

    def test_weiterer_tipp_wirkt_ohne_zu_zaehlen(self, client, repository):
        antwort = client.post(
            WEG, json={**_weg("ignorieren"), "zaehlen": False}, headers=KIM
        )

        assert antwort.status_code == 200
        repository.weg_waehlen.assert_called_once_with(
            EINWURF_ID, BraunbrockenWeg.IGNORIEREN, "kim", zaehlen=False
        )
        assert wege_monatsdeckel._zaehler == {}

    def test_gescheiterter_weg_verbraucht_den_deckel_nicht(self, client, repository):
        repository.weg_waehlen.side_effect = EinwurfNichtGefunden(EINWURF_ID)

        client.post(WEG, json=_weg("melden"), headers=KIM)

        assert wege_monatsdeckel._zaehler == {}

    def test_der_zaehler_kennt_nur_person_monat_und_zahl(self, client, repository):
        client.post(WEG, json=_weg("melden"), headers=KIM)

        ((kennung, (monat, zahl)),) = wege_monatsdeckel._zaehler.items()
        assert (kennung, monat.day, zahl) == ("kim", 1, 1)

    def test_neuer_monat_neuer_deckel(self, client, repository, monkeypatch):
        monkeypatch.setattr(wege_monatsdeckel, "_heute", lambda: date(2026, 12, 1))
        for _ in range(LAGEBILD_AB):
            client.post(WEG, json=_weg("melden"), headers=KIM)
        monkeypatch.setattr(wege_monatsdeckel, "_heute", lambda: date(2027, 1, 1))

        client.post(WEG, json=_weg("melden"), headers=KIM)

        assert repository.weg_waehlen.call_args.kwargs["zaehlen"] is True


def _treffer(n):
    return [
        SimpleNamespace(
            id=uuid.uuid4(),
            content_type=ContentType.COMMENTARY,
            title=f"Antwort {i}",
            text=f"Text {i}",
        )
        for i in range(n)
    ]


class TestWege:
    def test_drei_antworten_empfehlen_uebertoenen(self, client, repository):
        with patch(
            "api.v1.search.antworten_ohne_spuren",
            AsyncMock(return_value=_treffer(3)),
        ) as suche:
            antwort = client.get(f"{BASIS}/wege", headers=KIM)

        assert antwort.status_code == 200
        daten = antwort.json()
        assert daten["empfehlung"]["weg"] == "uebertoenen"
        assert daten["empfehlung"]["quelle"] == "regel"
        assert len(daten["antworten"]) == 3
        # gesucht wird mit dem Text des Funds, ohne Spuren
        assert suche.call_args.args[0] == TEXT

    def test_ohne_antworten_empfehlen_antworten(self, client, repository):
        with patch("api.v1.search.antworten_ohne_spuren", AsyncMock(return_value=[])):
            antwort = client.get(f"{BASIS}/wege", headers=KIM)

        assert antwort.json()["empfehlung"]["weg"] == "antworten"
        assert antwort.json()["antworten"] == []

    def test_suche_faellt_aus_empfehlung_kommt_trotzdem(self, client, repository):
        with patch(
            "api.v1.search.antworten_ohne_spuren",
            AsyncMock(side_effect=RuntimeError("weg")),
        ):
            antwort = client.get(f"{BASIS}/wege", headers=KIM)

        assert antwort.status_code == 200
        assert antwort.json()["antworten"] == []

    def test_goldnugget_ist_409(self, client, repository):
        repository.text_und_art.return_value = (TEXT, "gold")

        antwort = client.get(f"{BASIS}/wege", headers=KIM)

        assert antwort.status_code == 409

    def test_ohne_anmeldung_401(self, client, repository):
        assert client.get(f"{BASIS}/wege").status_code == 401

    def test_je_person_gedrosselt_ohne_weitere_suche(self, client, repository):
        with patch(
            "api.v1.search.antworten_ohne_spuren", AsyncMock(return_value=[])
        ) as suche:
            for _ in range(wege_laden_rate_limiter.max_requests):
                assert client.get(f"{BASIS}/wege", headers=KIM).status_code == 200
            bisher = suche.call_count

            antwort = client.get(f"{BASIS}/wege", headers=KIM)

            assert antwort.status_code == 429
            assert suche.call_count == bisher
            bo = client.get(f"{BASIS}/wege", headers={"X-User": "bo"})
            assert bo.status_code == 200


@pytest.fixture
def beitraege():
    dienste = {
        "commentary": MagicMock(get=AsyncMock(return_value=MagicMock())),
        "generic_text": MagicMock(get=AsyncMock(side_effect=ValueError("nein"))),
        "post": MagicMock(get=AsyncMock(side_effect=ValueError("nein"))),
    }
    app.dependency_overrides[get_commentary_service] = lambda: dienste["commentary"]
    app.dependency_overrides[get_generic_text_service] = lambda: dienste["generic_text"]
    app.dependency_overrides[get_post_service] = lambda: dienste["post"]
    yield dienste


class TestFundAlsHerkunft:
    def test_schalter_aus_ist_404(self, client, repository, beitraege):
        with patch("api.v1.einwurf.schalter_wirksam", return_value=False):
            antwort = client.post(
                f"{BASIS}/herkunft",
                json={"content_id": str(uuid.uuid4())},
                headers=KIM,
            )

        assert antwort.status_code == 404
        repository.herkunft_anhaengen.assert_not_called()

    def test_schalter_an_verknuepft(self, client, repository, beitraege):
        repository.text_und_art.return_value = (TEXT, "gold")
        beitrag = uuid.uuid4()
        with patch("api.v1.einwurf.schalter_wirksam", return_value=True):
            antwort = client.post(
                f"{BASIS}/herkunft",
                json={"content_id": str(beitrag), "content_type": "commentary"},
                headers=KIM,
            )

        assert antwort.status_code == 200
        repository.herkunft_anhaengen.assert_called_once_with(
            EINWURF_ID, beitrag, "kim"
        )

    def test_unbekannter_beitrag_ist_422(self, client, repository, beitraege):
        with patch("api.v1.einwurf.schalter_wirksam", return_value=True):
            antwort = client.post(
                f"{BASIS}/herkunft",
                json={"content_id": str(uuid.uuid4()), "content_type": "post"},
                headers=KIM,
            )

        assert antwort.status_code == 422
        repository.herkunft_anhaengen.assert_not_called()


class TestHerkunftLoesen:
    def test_wer_verknuepft_hat_loest(self, client, repository):
        beitrag = uuid.uuid4()

        antwort = client.delete(f"{BASIS}/herkunft/{beitrag}", headers=KIM)

        assert antwort.status_code == 200
        repository.herkunft_loesen.assert_called_once_with(
            EINWURF_ID, beitrag, "kim", ist_admin=False
        )

    def test_geht_auch_bei_ausgeschaltetem_schalter(self, client, repository):
        with patch("api.v1.einwurf.schalter_wirksam", return_value=False):
            antwort = client.delete(f"{BASIS}/herkunft/{uuid.uuid4()}", headers=KIM)

        assert antwort.status_code == 200

    def test_fremde_ohne_adminrechte_ist_403(self, client, repository):
        repository.herkunft_loesen.side_effect = AktionNichtErlaubt(EINWURF_ID)

        antwort = client.delete(f"{BASIS}/herkunft/{uuid.uuid4()}", headers=KIM)

        assert antwort.status_code == 403

    def test_ohne_verknuepfung_ist_404(self, client, repository):
        repository.herkunft_loesen.side_effect = EinwurfNichtGefunden(EINWURF_ID)

        antwort = client.delete(f"{BASIS}/herkunft/{uuid.uuid4()}", headers=KIM)

        assert antwort.status_code == 404

    def test_ohne_anmeldung_401(self, client, repository):
        antwort = client.delete(f"{BASIS}/herkunft/{uuid.uuid4()}")

        assert antwort.status_code == 401


class TestNieOeffentlich:
    def test_satz_eines_braunbrockens_nicht_auf_die_startseite(
        self, client, repository
    ):
        repository.startseite_freigeben.return_value = Freigabe.BRAUNBROCKEN
        with patch("api.v1.einwurf.schalter_wirksam", return_value=True):
            antwort = client.put(
                f"{BASIS}/draft/startseite",
                json={"wortlaut": _wortlaut(), "sentence": "Ein Satz"},
                headers=KIM,
            )

        assert antwort.status_code == 409


def _wortlaut():
    from domain.satz_feed import STARTSEITE_ERKLAERUNGEN

    return next(iter(STARTSEITE_ERKLAERUNGEN))
