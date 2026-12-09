"""
Seitenaufrufe je Seite und Tag (#761, Umbau nach Jura 09.12.2026): Gezaehlt wird am
Server aus Abrufen, die die App ohnehin macht, nur mit Schalter; gespeichert wird nur
die Seite, kein Besuchermerkmal, kein Pseudonym, keine Adresse. Admins sehen
Tageszahlen ohne Besucher. Ohne Datenbank: das Repository ist ersetzt; gegen
PostgreSQL pruefen tests/integration/test_aufrufe_repository.py.
"""

import asyncio
from datetime import date
from unittest.mock import Mock

import pytest
from fastapi import FastAPI
from fastapi.testclient import TestClient

import api.v1.aufrufe as modul
import middleware.aufrufe_zaehlen as mw
from core.config import Settings
from dependencies import get_settings
from repositories.aufrufe_repository import AufrufTag
from services import aufrufe_service
from services.aufrufe_service import seite_von
from services.schalter_service import SchalterService, schalter_service_setzen

pytestmark = pytest.mark.unit

URL = "/api/v1/aufrufe"
ADMIN = {"X-User": "admin-1", "X-Is-Admin": "true"}
ADRESSE = {"X-Real-IP": "203.0.113.7"}
HEUTE = date(2026, 11, 22)


@pytest.fixture
def werte(schalter_admin_alle_an):
    werte = {"aufrufe_zaehlen": True}
    schalter_service_setzen(
        SchalterService(
            admin_werte_lesen=lambda: dict(werte),
            admin_wert_setzen=lambda n, a, w: werte.__setitem__(n, a),
        )
    )
    return werte


@pytest.fixture
def repo():
    r = Mock()
    r.heute.return_value = AufrufTag(tag=HEUTE, aufrufe=9)
    r.tage.return_value = [AufrufTag(tag=date(2026, 11, 21), aufrufe=30)]
    return r


@pytest.fixture(autouse=True)
def ohne_rate_limit(monkeypatch):
    limiter = Mock()

    async def frei(schluessel):
        return False

    limiter.is_rate_limited = frei
    monkeypatch.setattr(mw, "aufrufe_rate_limiter", limiter)
    return limiter


def _client(repo, obergrenze=True):
    app = FastAPI()
    app.include_router(modul.router, prefix=URL)
    app.dependency_overrides[get_settings] = lambda: Settings(
        aufrufe_zaehlen_aktiv=obergrenze
    )
    app.dependency_overrides[modul._repository] = lambda: repo
    return TestClient(app)


def _seiten_app(repo, obergrenze=True):
    """Eine App mit den gezaehlten Routen, wie die echten ohne Inhalt."""
    app = FastAPI()

    @app.get("/api/v1/content/recent")
    def recent():
        return {"results": []}

    @app.get("/api/v1/content/beitrag/{beitrag_id}")
    def beitrag(beitrag_id: str):
        if beitrag_id == "fehlt":
            from fastapi import HTTPException

            raise HTTPException(status_code=404)
        return {"id": beitrag_id}

    @app.post("/api/v1/search/searchByText")
    def suche():
        return {"treffer": []}

    @app.get("/api/v1/search/thema/{schluessel}")
    def thema(schluessel: str):
        return {"aussagen": []}

    @app.get("/api/v1/metrics/getMetrics")
    def anderes():
        return {}

    app.add_middleware(
        mw.AufrufeZaehlenMiddleware,
        einstellungen=lambda: Settings(aufrufe_zaehlen_aktiv=obergrenze),
        repository=lambda: repo,
        heute=lambda: HEUTE,
    )
    return app


def _abrufen(app, *abrufe):
    """Abrufe ausfuehren und die Zaehl-Aufgaben danach abwarten."""

    async def abwarten():
        await asyncio.gather(*list(mw.AUSSTEHEND))

    with TestClient(app) as client:
        antworten = [
            client.request(methode, pfad, headers=ADRESSE) for methode, pfad in abrufe
        ]
        client.portal.call(abwarten)
    return antworten


class TestSeiten:
    @pytest.mark.parametrize(
        "methode, pfad, seite",
        [
            ("GET", "/api/v1/content/recent", "start"),
            (
                "GET",
                "/api/v1/content/beitrag/11111111-1111-4111-8111-111111111111",
                "beitrag|11111111-1111-4111-8111-111111111111",
            ),
            (
                "GET",
                "/api/v1/content/beitrag/11111111111141118111111111111111",
                "beitrag|11111111-1111-4111-8111-111111111111",
            ),
            ("POST", "/api/v1/search/searchByText", "suche"),
            ("GET", "/api/v1/search/thema/klima", "thema|klima"),
        ],
    )
    def test_gezaehlte_abrufe(self, methode, pfad, seite):
        assert seite_von(methode, pfad) == seite

    @pytest.mark.parametrize(
        "methode, pfad",
        [
            ("GET", "/api/v1/content/beitrag/keine-uuid"),
            ("POST", "/api/v1/content/recent"),
            ("GET", "/api/v1/search/searchByText"),
            ("GET", "/api/v1/metrics/getMetrics"),
            ("GET", "/api/v1/aufrufe"),
            ("GET", "/api/v1/content/beitrag/b-1/weiter"),
            ("DELETE", "/api/v1/content/b-1"),
        ],
    )
    def test_andere_abrufe_zaehlen_nicht(self, methode, pfad):
        assert seite_von(methode, pfad) is None


class TestZaehlenAusAbrufen:
    def test_an_zaehlt_die_seite_ohne_merkmal(self, werte, repo):
        (antwort,) = _abrufen(
            _seiten_app(repo),
            ("GET", "/api/v1/content/beitrag/11111111-1111-4111-8111-111111111111"),
        )

        assert antwort.status_code == 200
        repo.zaehlen.assert_called_once_with(
            HEUTE, "beitrag|11111111-1111-4111-8111-111111111111"
        )

    def test_jeder_abruf_zaehlt_auch_wiederholt(self, werte, repo):
        """Ohne Besuchermerkmal keine Wiederholsperre: Nachladen zaehlt mit."""
        _abrufen(
            _seiten_app(repo),
            ("GET", "/api/v1/content/recent"),
            ("GET", "/api/v1/content/recent"),
            ("POST", "/api/v1/search/searchByText"),
            ("GET", "/api/v1/content/beitrag/11111111-1111-4111-8111-111111111111"),
            ("GET", "/api/v1/content/beitrag/22222222-2222-4222-8222-222222222222"),
            ("GET", "/api/v1/search/thema/klima"),
        )
        seiten = [c.args[1] for c in repo.zaehlen.call_args_list]
        assert sorted(seiten) == sorted(
            [
                "start",
                "start",
                "suche",
                "beitrag|11111111-1111-4111-8111-111111111111",
                "beitrag|22222222-2222-4222-8222-222222222222",
                "thema|klima",
            ]
        )

    def test_nichts_aus_der_adresse_geht_ans_repository(self, werte, repo):
        _abrufen(_seiten_app(repo), ("GET", "/api/v1/content/recent"))

        for aufruf in repo.method_calls:
            assert "203.0.113" not in repr(aufruf)

    def test_andere_abrufe_und_fehler_zaehlen_nicht(self, werte, repo):
        antworten = _abrufen(
            _seiten_app(repo),
            ("GET", "/api/v1/metrics/getMetrics"),
            ("GET", "/api/v1/content/beitrag/fehlt"),
        )
        assert [a.status_code for a in antworten] == [200, 404]
        repo.zaehlen.assert_not_called()

    @pytest.mark.parametrize(
        "obergrenze, admin_wert", [(True, False), (False, True), (False, False)]
    )
    def test_schalter_aus_nichts_gezaehlt_antwort_gleich(
        self, werte, repo, obergrenze, admin_wert
    ):
        werte["aufrufe_zaehlen"] = admin_wert
        (antwort,) = _abrufen(
            _seiten_app(repo, obergrenze), ("GET", "/api/v1/content/recent")
        )

        assert antwort.status_code == 200 and antwort.json() == {"results": []}
        assert repo.method_calls == []

    def test_ueber_dem_rate_limit_still_nicht_gezaehlt(
        self, werte, repo, ohne_rate_limit
    ):
        async def begrenzt(schluessel):
            return True

        ohne_rate_limit.is_rate_limited = begrenzt
        (antwort,) = _abrufen(_seiten_app(repo), ("GET", "/api/v1/content/recent"))

        assert antwort.status_code == 200
        repo.zaehlen.assert_not_called()

    def test_fehler_beim_speichern_kostet_nur_den_aufruf(self, werte, repo, caplog):
        repo.zaehlen.side_effect = RuntimeError("geheim")
        (antwort,) = _abrufen(_seiten_app(repo), ("GET", "/api/v1/content/recent"))

        assert antwort.status_code == 200
        assert "geheim" not in caplog.text

    def test_keine_eigene_zaehl_route_mehr(self, werte, repo):
        """Variante B: Der Browser schickt nichts Zusaetzliches; die alte Route ist weg."""
        assert _client(repo).post(f"{URL}/zaehlen").status_code in (404, 405)


class TestTageszahlen:
    def test_nur_fuer_admins(self, werte, repo):
        client = _client(repo)
        assert client.get(URL).status_code == 401
        assert client.get(URL, headers={"X-User": "p-1"}).status_code == 403

    def test_an_heute_und_vergangene_tage(self, werte, repo):
        daten = _client(repo).get(URL, headers=ADMIN).json()

        assert daten["aktiv"] is True
        assert daten["heute"] == {"tag": "2026-11-22", "aufrufe": 9}
        assert daten["tage"] == [{"tag": "2026-11-21", "aufrufe": 30}]
        ab, vor = repo.tage.call_args.args
        assert vor == aufrufe_service.heute_utc() and ab < vor

    def test_aus_nichts_sichtbar(self, werte, repo):
        werte["aufrufe_zaehlen"] = False
        daten = _client(repo).get(URL, headers=ADMIN).json()

        assert daten == {"aktiv": False, "heute": None, "tage": []}
        assert repo.method_calls == []


def test_zu_lange_seite_zaehlt_nicht():
    assert seite_von("GET", "/api/v1/search/thema/" + "x" * 300) is None


def test_kein_pseudonym_und_keine_sperre_mehr():
    """Jura 09.12.2026: kein Besucher-Hash fuers Zaehlen."""
    for name in ("Wiederholsperre", "aufruf_pseudonym", "verdichten_im_takt"):
        assert not hasattr(aufrufe_service, name)
