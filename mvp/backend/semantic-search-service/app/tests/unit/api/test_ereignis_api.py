"""
Meldungen ohne Konto (#799) am neutralen Sammelpfad ``POST /api/v1/ereignis``: nur mit
Schalter (der nur mit "Ja, gepostet" wirkt), je Klick +1, Angemeldete zaehlen hier
nicht, Drosselung im Sekundenfenster ohne Adresse, die Art steht nur im Body. Dazu das
Danke ohne Konto (Variante B, Jura 09.12.2026): Beitrag nur im Body, je Klick +1, ohne
Pruefwert, gedrosselt je Anschluss ohne Bezug zum Beitrag.
"""

import asyncio
from types import SimpleNamespace
from unittest.mock import Mock, patch

import pytest
from fastapi import FastAPI
from fastapi.testclient import TestClient

from api.v1 import ereignis as ereignis_modul
from api.v1.ereignis import router as ereignis_router
from core.config import Settings
from dependencies import (
    get_beitrag_laden,
    get_ereignis_rate_limiter,
    get_nutzung_rate_limiter,
    get_settings,
)
from services.beitrag_laden import BeitragUnlesbar
from services.gepostet_ohne_konto_service import get_gepostet_ohne_konto_service
from utils.rate_limiter import RateLimiter

pytestmark = pytest.mark.unit

PFAD = "/api/v1/ereignis"
ART = {"art": "gepostet_ohne_konto"}
BESUCHER = {"X-User": "anonymous"}


BEITRAG_ID = "11111111-1111-4111-8111-111111111111"
UNLESBAR_ID = "33333333-3333-4333-8333-333333333333"
DANKE = {"art": "danke", "content_id": BEITRAG_ID}


async def _laden(content_id):
    if str(content_id) == BEITRAG_ID:
        return SimpleNamespace(id=content_id, original_author="autorin-7")
    if str(content_id) == UNLESBAR_ID:
        raise BeitragUnlesbar()
    return None


def _client(dienst, limiter=None, danke_limiter=None, **schalter):
    app = FastAPI()
    app.include_router(ereignis_router, prefix=PFAD)
    werte = dict(gepostet_ohne_konto_aktiv=True)
    werte.update(schalter)
    app.dependency_overrides[get_settings] = lambda: Settings(**werte)
    app.dependency_overrides[get_gepostet_ohne_konto_service] = lambda: dienst
    drossel = limiter or RateLimiter(max_requests=100, window_seconds=1)
    app.dependency_overrides[get_ereignis_rate_limiter] = lambda: drossel
    danke_drossel = danke_limiter or RateLimiter(max_requests=100, window_minutes=1)
    app.dependency_overrides[get_nutzung_rate_limiter] = lambda: danke_drossel
    app.dependency_overrides[get_beitrag_laden] = lambda: _laden
    return TestClient(app), app


@pytest.fixture
def dienst():
    return Mock()


def test_besucher_zaehlt_je_klick(dienst):
    client, _ = _client(dienst)

    for _ in range(3):
        antwort = client.post(PFAD, json=ART, headers=BESUCHER)
        assert antwort.status_code == 200
        assert antwort.json() == {"gezaehlt": True}

    assert dienst.melden.call_count == 3
    # Ohne Argument: weder Adresse noch Person noch Beitrag gehen an den Dienst.
    for aufruf in dienst.melden.call_args_list:
        assert aufruf.args == () and aufruf.kwargs == {}


def test_ohne_kopfzeile_wie_besucher(dienst):
    client, _ = _client(dienst)

    assert client.post(PFAD, json=ART).json() == {"gezaehlt": True}
    dienst.melden.assert_called_once_with()


def test_notaus_404_und_nichts_gezaehlt(dienst):
    """Not-Aus SEMANTIC_SEARCH_GEPOSTET_OHNE_KONTO_AKTIV=false (Schalter-Umbau 27.11.)."""
    client, _ = _client(dienst, gepostet_ohne_konto_aktiv=False)

    antwort = client.post(PFAD, json=ART, headers=BESUCHER)

    assert antwort.status_code == 404
    dienst.melden.assert_not_called()


def test_ohne_admin_wert_an_standard_an(dienst):
    """Kein Admin-Wert mehr: Basisfunktion, Standard an."""
    from services.schalter_service import SchalterService, schalter_service_setzen

    schalter_service_setzen(SchalterService(lambda: {}, lambda n, a, w: None))
    app = FastAPI()
    app.include_router(ereignis_router, prefix=PFAD)
    app.dependency_overrides[get_settings] = lambda: Settings()
    app.dependency_overrides[get_gepostet_ohne_konto_service] = lambda: dienst
    app.dependency_overrides[get_ereignis_rate_limiter] = lambda: RateLimiter(
        max_requests=100, window_seconds=1
    )

    assert TestClient(app).post(PFAD, json=ART).status_code == 200
    dienst.melden.assert_called_once_with()


def test_angemeldete_zaehlen_hier_nicht(dienst):
    """Sie zaehlen ueber /users/me/gepostet als Menschen, nicht zusaetzlich hier."""
    client, _ = _client(dienst)

    antwort = client.post(PFAD, json=ART, headers={"X-User": "kim-1"})

    assert antwort.json() == {"gezaehlt": False}
    dienst.melden.assert_not_called()


def test_drosselung_im_sekundenfenster(dienst):
    client, _ = _client(dienst, RateLimiter(max_requests=2, window_seconds=1))

    codes = [client.post(PFAD, json=ART).status_code for _ in range(3)]

    assert codes == [200, 200, 429]
    assert dienst.melden.call_count == 2


def test_drosselung_mit_einem_schluessel_fuer_alle(dienst):
    """Kein Schluessel aus Adresse oder Person: nur der feste Sammelschluessel."""
    limiter = RateLimiter(max_requests=100, window_seconds=1)
    client, _ = _client(dienst, limiter)

    client.post(PFAD, json=ART, headers={"X-Forwarded-For": "203.0.113.7"})
    client.post(PFAD, json=ART, headers={"X-Forwarded-For": "198.51.100.9"})

    assert set(limiter._requests) == {ereignis_modul.DROSSEL_SCHLUESSEL}


def test_drosselung_vergisst_nach_dem_fenster():
    limiter = RateLimiter(max_requests=1, window_seconds=0.05)

    async def lauf():
        assert await limiter.is_rate_limited("ereignis") is False
        assert await limiter.is_rate_limited("ereignis") is True
        await asyncio.sleep(0.1)
        return await limiter.is_rate_limited("ereignis")

    assert asyncio.run(lauf()) is False


@pytest.mark.parametrize(
    "body",
    [
        {
            "art": "gepostet_ohne_konto",
            "beitrag_id": "11111111-1111-4111-8111-111111111111",
        },
        {"art": "gepostet_ohne_konto", "content_id": "x"},
        {"art": "etwas_anderes"},
        {},
    ],
)
def test_nur_die_art_im_body(dienst, body):
    """Kein Beitrag, keine weiteren Felder: abgewiesen statt still verworfen."""
    client, _ = _client(dienst)

    assert client.post(PFAD, json=body).status_code == 422
    dienst.melden.assert_not_called()


def test_fehler_beim_zaehlen_500(dienst):
    dienst.melden.side_effect = RuntimeError("weg")
    client, _ = _client(dienst)

    assert client.post(PFAD, json=ART).status_code == 500


def test_pfad_enthaelt_keine_art():
    """Neutrale Adresse: die Art steht weder im Pfad noch in der Query."""
    _, app = _client(Mock())
    [route] = [r for r in app.routes if getattr(r, "path", "").startswith(PFAD)]
    schema = app.openapi()["paths"]

    assert route.path == PFAD
    for verboten in ("gepostet", "konto", "art", "beitrag"):
        assert verboten not in route.path.lower()
    # Nur die Kopfzeile X-User vom BFF; kein Pfad- und kein Query-Parameter.
    orte = {p["in"] for p in schema[PFAD]["post"].get("parameters", [])}
    assert orte <= {"header"}
    assert route.methods == {"POST"}


def test_echte_einbindung_unter_neutralem_pfad():
    """main.py bindet den Router genau unter /api/v1/ereignis ein, nur POST."""
    from main import app

    pfade = {
        r.path: r.methods
        for r in app.routes
        if getattr(r, "path", "").startswith("/api/v1/ereignis")
    }
    assert pfade == {PFAD: {"POST"}}


DANKE_AN = dict(wirkungs_echo_aktiv=True, danke_ohne_konto_aktiv=True)


@pytest.fixture
def wirkung():
    dienst = Mock()
    with patch.object(ereignis_modul, "get_wirkung_service", return_value=dienst):
        yield dienst


class TestDankeOhneKonto:
    def test_je_klick_plus_eins_am_beitrag(self, dienst, wirkung):
        client, _ = _client(dienst, **DANKE_AN)

        for _ in range(3):
            antwort = client.post(PFAD, json=DANKE, headers=BESUCHER)
            assert antwort.json() == {"gezaehlt": True}

        # Mehrfachklicks werden hingenommen; nur der Beitrag geht an den Dienst.
        assert wirkung.danke_ohne_konto.call_count == 3
        for aufruf in wirkung.danke_ohne_konto.call_args_list:
            assert [str(a) for a in aufruf.args] == [BEITRAG_ID]
            assert aufruf.kwargs == {}
        wirkung.danke_sagen.assert_not_called()
        dienst.melden.assert_not_called()

    @pytest.mark.parametrize(
        "schalter",
        [
            {},
            dict(wirkungs_echo_aktiv=True),
            dict(danke_ohne_konto_aktiv=True),
        ],
    )
    def test_nur_mit_beiden_schaltern(self, dienst, wirkung, schalter):
        client, _ = _client(dienst, **schalter)

        assert client.post(PFAD, json=DANKE).status_code == 404
        wirkung.danke_ohne_konto.assert_not_called()

    def test_angemeldete_zaehlen_hier_nicht(self, dienst, wirkung):
        """Sie danken entdoppelt ueber /usage/content/{id}/danke."""
        client, _ = _client(dienst, **DANKE_AN)

        antwort = client.post(PFAD, json=DANKE, headers={"X-User": "kim-1"})

        assert antwort.json() == {"gezaehlt": False}
        wirkung.danke_ohne_konto.assert_not_called()

    def test_drosselung_je_anschluss_ohne_beitrag(self, dienst, wirkung):
        drossel = RateLimiter(max_requests=2, window_minutes=1)
        client, _ = _client(dienst, danke_limiter=drossel, **DANKE_AN)
        kopf = {"X-Real-IP": "203.0.113.7"}

        codes = [
            client.post(PFAD, json=DANKE, headers=kopf).status_code for _ in range(3)
        ]
        anderer = client.post(PFAD, json=DANKE, headers={"X-Real-IP": "198.51.100.9"})

        assert codes == [200, 200, 429]
        assert anderer.status_code == 200
        schluessel = set(drossel._requests)
        assert len(schluessel) == 2
        for s in schluessel:
            assert BEITRAG_ID not in s and "203.0.113.7" not in s

    def test_unbekannter_beitrag_404_kaputte_id_400(self, dienst, wirkung):
        client, _ = _client(dienst, **DANKE_AN)

        unbekannt = {
            "art": "danke",
            "content_id": "44444444-4444-4444-8444-444444444444",
        }
        assert client.post(PFAD, json=unbekannt).status_code == 404
        kaputt = {"art": "danke", "content_id": "x"}
        assert client.post(PFAD, json=kaputt).status_code == 400
        wirkung.danke_ohne_konto.assert_not_called()

    def test_unlesbarer_beitrag_zaehlt_nicht(self, dienst, wirkung):
        client, _ = _client(dienst, **DANKE_AN)

        antwort = client.post(PFAD, json={"art": "danke", "content_id": UNLESBAR_ID})

        assert antwort.json() == {"gezaehlt": False}
        wirkung.danke_ohne_konto.assert_not_called()

    @pytest.mark.parametrize(
        "body",
        [
            {"art": "danke"},
            {"art": "danke", "content_id": BEITRAG_ID, "merkmal": "abc"},
        ],
    )
    def test_ohne_beitrag_oder_mit_mehr_422(self, dienst, wirkung, body):
        client, _ = _client(dienst, **DANKE_AN)

        assert client.post(PFAD, json=body).status_code == 422
        wirkung.danke_ohne_konto.assert_not_called()

    def test_fehler_beim_zaehlen_500_ohne_beitrag_im_log(self, dienst, wirkung, caplog):
        wirkung.danke_ohne_konto.side_effect = RuntimeError(BEITRAG_ID)
        client, _ = _client(dienst, **DANKE_AN)

        assert client.post(PFAD, json=DANKE).status_code == 500
        assert BEITRAG_ID not in caplog.text
