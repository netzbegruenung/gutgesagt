"""
Suchrueckmeldung: POST /api/v1/suchrueckmeldung/senden ohne Anmeldung, die Admin-Liste
GET /api/v1/suchrueckmeldung, Erledigt-Setzen und Einzelloeschen nur fuer Admins.

Gespeichert wird nur, was die Seite gezeigt hat und die Person eingibt, und der Tag;
keine Kennung, keine Sitzung, auch nicht bei Angemeldeten.
"""

import uuid
from dataclasses import replace
from datetime import date
from unittest.mock import Mock

import pytest
from fastapi import FastAPI
from fastapi.testclient import TestClient

from api.v1.suche_rueckmeldung import router
from core.config import Settings
from dependencies import get_settings, get_suche_rueckmeldung_service
from services.suche_rueckmeldung_service import (
    GezeigterTreffer,
    SucheRueckmeldung,
    SucheRueckmeldungEintrag,
)
from utils.rate_limiter import suche_rueckmeldung_rate_limiter

pytestmark = [pytest.mark.unit, pytest.mark.api]

BASIS = "/api/v1/suchrueckmeldung"
SENDEN = f"{BASIS}/senden"
ADMIN = {"X-User": "admin", "X-Is-Admin": "true"}
EINTRAG = SucheRueckmeldungEintrag(
    id=uuid.UUID("11111111-1111-1111-1111-111111111111"),
    suchtext="Die Grünen wollen das Auto verbieten",
    aussage_id="a1",
    aussage_text="Die Grünen wollen Autos verbieten",
    themenfilter=None,
    gezeigte_treffer=[{"beitrag_id": "b1", "gruppe": "beste", "score": 0.81}],
    markierter_treffer="b1",
    freitext=None,
    eingegangen_am=date(2026, 11, 30),
    erledigt=False,
)
EINTRAG_URL = f"{BASIS}/{EINTRAG.id}"
UNBEKANNT_URL = f"{BASIS}/22222222-2222-2222-2222-222222222222"

KOERPER = {
    "suchtext": "  Die Grünen wollen das Auto verbieten ",
    "aussage_id": "a1",
    "aussage_text": "Die Grünen wollen Autos verbieten",
    "themenfilter": "",
    "gezeigte_treffer": [
        {"beitrag_id": "b1", "gruppe": "beste", "score": 0.81},
        {"beitrag_id": "b2", "gruppe": "weniger", "score": None},
    ],
    "markierter_treffer": "b2",
    "freitext": " passt thematisch nicht ",
}


@pytest.fixture
def service():
    service = Mock()
    service.neueste.return_value = [EINTRAG]
    service.erledigt_setzen.return_value = replace(EINTRAG, erledigt=True)
    service.loeschen.return_value = True
    return service


@pytest.fixture
def settings():
    return Settings()


@pytest.fixture
def client(service, settings):
    app = FastAPI()
    app.include_router(router, prefix=BASIS)
    app.dependency_overrides[get_suche_rueckmeldung_service] = lambda: service
    app.dependency_overrides[get_settings] = lambda: settings
    return TestClient(app)


@pytest.fixture(autouse=True)
def frisches_limit():
    suche_rueckmeldung_rate_limiter._requests.clear()
    yield
    suche_rueckmeldung_rate_limiter._requests.clear()


class TestSenden:
    def test_besucher_sendet_mit_gezeigten_treffern(self, client, service):
        antwort = client.post(SENDEN, json=KOERPER)

        assert antwort.status_code == 201
        service.senden.assert_called_once_with(
            SucheRueckmeldung(
                suchtext="Die Grünen wollen das Auto verbieten",
                aussage_id="a1",
                aussage_text="Die Grünen wollen Autos verbieten",
                themenfilter=None,
                gezeigte_treffer=[
                    GezeigterTreffer("b1", "beste", 0.81),
                    GezeigterTreffer("b2", "weniger", None),
                ],
                markierter_treffer="b2",
                freitext="passt thematisch nicht",
            )
        )

    def test_nichts_passend_ohne_markierten_treffer(self, client, service):
        antwort = client.post(SENDEN, json={"suchtext": "Heizung"})

        assert antwort.status_code == 201
        gesendet = service.senden.call_args.args[0]
        assert gesendet.markierter_treffer is None
        assert gesendet.gezeigte_treffer == []

    def test_kennung_wird_nicht_gelesen(self, client, service):
        client.post(SENDEN, json=KOERPER, headers={"X-User": "anna", **ADMIN})

        gesendet = service.senden.call_args.args[0]
        assert "anna" not in repr(gesendet)
        assert "admin" not in repr(gesendet)

    @pytest.mark.parametrize(
        "feld,wert",
        [
            ("suchtext", "   "),
            ("suchtext", "x" * 501),
            ("freitext", "x" * 301),
            ("markierter_treffer", "x" * 101),
        ],
    )
    def test_ungueltige_angaben(self, client, service, feld, wert):
        antwort = client.post(SENDEN, json={**KOERPER, feld: wert})

        assert antwort.status_code == 422
        service.senden.assert_not_called()

    def test_unbekannte_gruppe(self, client, service):
        koerper = {
            **KOERPER,
            "gezeigte_treffer": [{"beitrag_id": "b1", "gruppe": "egal"}],
        }
        assert client.post(SENDEN, json=koerper).status_code == 422

    def test_score_ohne_nan(self, client, service):
        koerper = (
            '{"suchtext": "x", "gezeigte_treffer": '
            '[{"beitrag_id": "b1", "gruppe": "beste", "score": NaN}]}'
        )
        antwort = client.post(
            SENDEN, content=koerper, headers={"Content-Type": "application/json"}
        )
        assert antwort.status_code == 201
        assert service.senden.call_args.args[0].gezeigte_treffer[0].score is None

    def test_zu_viele_treffer(self, client, service):
        koerper = {
            **KOERPER,
            "gezeigte_treffer": [
                {"beitrag_id": f"b{i}", "gruppe": "beste"} for i in range(101)
            ],
        }
        assert client.post(SENDEN, json=koerper).status_code == 422

    def test_not_aus_antwortet_409(self, service):
        app = FastAPI()
        app.include_router(router, prefix=BASIS)
        app.dependency_overrides[get_suche_rueckmeldung_service] = lambda: service
        app.dependency_overrides[get_settings] = lambda: Settings(
            suche_rueckmeldung_aktiv=False
        )

        antwort = TestClient(app).post(SENDEN, json=KOERPER)

        assert antwort.status_code == 409
        service.senden.assert_not_called()

    def test_rate_limit(self, client, service, monkeypatch):
        monkeypatch.setattr(suche_rueckmeldung_rate_limiter, "max_requests", 2)
        for _ in range(2):
            assert client.post(SENDEN, json=KOERPER).status_code == 201

        assert client.post(SENDEN, json=KOERPER).status_code == 429

    def test_fehler_beim_speichern(self, client, service):
        service.senden.side_effect = RuntimeError("db weg")

        assert client.post(SENDEN, json=KOERPER).status_code == 500


class TestAdmin:
    def test_liste_nur_fuer_admins(self, client):
        assert client.get(BASIS).status_code in (401, 403)
        assert client.get(BASIS, headers={"X-User": "anna"}).status_code in (401, 403)

    def test_liste_mit_frist(self, client, service):
        antwort = client.get(BASIS, headers=ADMIN, params={"erledigt": "false"})

        assert antwort.status_code == 200
        daten = antwort.json()
        assert daten["aufbewahrung_tage"] == 90
        assert daten["eintraege"][0]["markierter_treffer"] == "b1"
        assert daten["eintraege"][0]["gezeigte_treffer"][0]["score"] == 0.81
        service.neueste.assert_called_once_with(100, False)

    def test_erledigt_setzen(self, client, service):
        antwort = client.patch(EINTRAG_URL, headers=ADMIN, json={"erledigt": True})

        assert antwort.status_code == 200
        assert antwort.json()["erledigt"] is True
        service.erledigt_setzen.assert_called_once_with(EINTRAG.id, True)

    def test_erledigt_unbekannt(self, client, service):
        service.erledigt_setzen.return_value = None

        antwort = client.patch(UNBEKANNT_URL, headers=ADMIN, json={"erledigt": True})

        assert antwort.status_code == 404

    def test_loeschen(self, client, service):
        assert client.delete(EINTRAG_URL, headers=ADMIN).status_code == 204
        service.loeschen.assert_called_once_with(EINTRAG.id)

    def test_loeschen_unbekannt(self, client, service):
        service.loeschen.return_value = False

        assert client.delete(UNBEKANNT_URL, headers=ADMIN).status_code == 404

    def test_aendern_nur_fuer_admins(self, client, service):
        assert client.delete(EINTRAG_URL).status_code in (401, 403)
        assert client.patch(EINTRAG_URL, json={"erledigt": True}).status_code in (
            401,
            403,
        )
        service.loeschen.assert_not_called()
        service.erledigt_setzen.assert_not_called()
