"""
Einladungen (#429): Verwalten im Admin-Dashboard (GET/POST /api/v1/einladungen,
PATCH /api/v1/einladungen/{id}) und Einloesen ohne Anmeldung
(POST /api/v1/einladungen/pruefen, POST /api/v1/einladungen/einloesen).
"""

import uuid
from datetime import date, timedelta
from unittest.mock import Mock

import pytest
from fastapi import FastAPI
from fastapi.testclient import TestClient

from api.v1.einladungen import router as einladungen_router
from dependencies import get_einladung_service, get_vorgaenge_service
from services.einladung_service import (
    AenderungUngueltig,
    EinladungSchonEingeloest,
    Einladung,
    UNVERAENDERT,
    EinladungUngueltig,
    KontoAnlegenFehlgeschlagen,
    EinloesenNichtEingerichtet,
)
from utils.rate_limiter import einladung_rate_limiter
from utils.utc_tag import heute_utc

pytestmark = [pytest.mark.unit, pytest.mark.api]

BASIS = "/api/v1/einladungen"
IN_ZWEI_WOCHEN = heute_utc() + timedelta(days=14)
ADMIN = {"X-User": "admin", "X-Is-Admin": "true"}
MITWIRKEND = {"X-User": "user-001", "X-Is-Admin": "false"}
EINLADUNG = Einladung(
    id=uuid.UUID("33333333-3333-3333-3333-333333333333"),
    code="Ab3dEf6hIj9kLm2nOp4qRs",
    notiz="Kreisverband, Herbsttreffen",
    erlaubte_einloesungen=50,
    einloesungen=3,
    gueltig_bis=date(2099, 11, 27),
    abgeschaltet=False,
    angelegt_am=date(2026, 10, 30),
)


@pytest.fixture
def service():
    service = Mock()
    service.alle.return_value = [EINLADUNG]
    service.anlegen.return_value = EINLADUNG
    service.aendern.return_value = EINLADUNG
    service.teams_wirksam = False
    service.ist_einloesbar.return_value = True
    service.einloesen_eingerichtet = True
    return service


@pytest.fixture
def vorgaenge():
    return Mock()


@pytest.fixture
def client(service, vorgaenge):
    app = FastAPI()
    app.include_router(einladungen_router, prefix=BASIS)
    app.dependency_overrides[get_einladung_service] = lambda: service
    app.dependency_overrides[get_vorgaenge_service] = lambda: vorgaenge
    return TestClient(app)


@pytest.fixture(autouse=True)
def frisches_limit():
    einladung_rate_limiter._requests.clear()
    yield
    einladung_rate_limiter._requests.clear()


class TestVerwalten:
    def test_admin_sieht_alle_einladungen_mit_zaehler_und_zustand(self, client):
        response = client.get(BASIS, headers=ADMIN)

        assert response.status_code == 200
        body = response.json()
        assert body["einloesen_eingerichtet"] is True
        [e] = body["einladungen"]
        assert e["code"] == EINLADUNG.code
        assert e["einloesungen"] == 3
        assert e["erlaubte_einloesungen"] == 50
        assert e["zustand"] == "aktiv"

    @pytest.mark.parametrize("kopf", [{}, MITWIRKEND])
    def test_nur_admins_verwalten(self, client, service, kopf):
        assert client.get(BASIS, headers=kopf).status_code in (401, 403)
        antwort = client.post(
            BASIS,
            headers=kopf,
            json={
                "notiz": "x",
                "erlaubte_einloesungen": 1,
                "gueltig_bis": "2099-01-01",
            },
        )
        assert antwort.status_code in (401, 403)
        antwort = client.patch(
            f"{BASIS}/{EINLADUNG.id}", headers=kopf, json={"abgeschaltet": True}
        )
        assert antwort.status_code in (401, 403)
        service.anlegen.assert_not_called()
        service.aendern.assert_not_called()

    def test_anlegen(self, client, service):
        response = client.post(
            BASIS,
            headers=ADMIN,
            json={
                "notiz": " Persönlicher Link ",
                "erlaubte_einloesungen": 1,
                "gueltig_bis": IN_ZWEI_WOCHEN.isoformat(),
            },
        )

        assert response.status_code == 201
        service.anlegen.assert_called_once_with(
            "Persönlicher Link", 1, IN_ZWEI_WOCHEN, team=None, abgeschaltet=False
        )

    def test_abgeschaltet_anlegen(self, client, service):
        response = client.post(
            BASIS,
            headers=ADMIN,
            json={
                "notiz": "Vorbereitet",
                "erlaubte_einloesungen": 30,
                "gueltig_bis": IN_ZWEI_WOCHEN.isoformat(),
                "abgeschaltet": True,
            },
        )

        assert response.status_code == 201
        service.anlegen.assert_called_once_with(
            "Vorbereitet", 30, IN_ZWEI_WOCHEN, team=None, abgeschaltet=True
        )

    def test_grenze_beim_anlegen_kommt_als_422_mit_text(self, client, service):
        service.anlegen.side_effect = AenderungUngueltig("Bleibt abgeschaltet")

        response = client.post(
            BASIS,
            headers=ADMIN,
            json={
                "notiz": "x",
                "erlaubte_einloesungen": 1,
                "gueltig_bis": IN_ZWEI_WOCHEN.isoformat(),
            },
        )

        assert response.status_code == 422
        assert response.json()["detail"] == "Bleibt abgeschaltet"

    def test_tag_der_zustimmung_nachtragen(self, client, service):
        tag = heute_utc() - timedelta(days=1)

        response = client.patch(
            f"{BASIS}/{EINLADUNG.id}",
            headers=ADMIN,
            json={"team_zustimmung_nachtragen": tag.isoformat(), "abgeschaltet": False},
        )

        assert response.status_code == 200
        service.aendern.assert_called_once_with(
            EINLADUNG.id, abgeschaltet=False, team=UNVERAENDERT, zustimmung_am=tag
        )

    def test_tag_nachtragen_und_team_setzen_zugleich_geht_nicht(self, client, service):
        response = client.patch(
            f"{BASIS}/{EINLADUNG.id}",
            headers=ADMIN,
            json={
                "team_zustimmung_nachtragen": "2026-11-20",
                "team_name": "Netzfeuerwehr",
                "team_motiv": "🌱",
            },
        )

        assert response.status_code == 422
        service.aendern.assert_not_called()

    @pytest.mark.parametrize(
        "werte",
        [
            {"notiz": "  ", "erlaubte_einloesungen": 1},
            {"notiz": "x", "erlaubte_einloesungen": 0},
            {"notiz": "x", "erlaubte_einloesungen": 1001},
            {"notiz": "x" * 201, "erlaubte_einloesungen": 1},
        ],
    )
    def test_anlegen_weist_ungueltige_werte_ab(self, client, service, werte):
        response = client.post(
            BASIS,
            headers=ADMIN,
            json={**werte, "gueltig_bis": IN_ZWEI_WOCHEN.isoformat()},
        )

        assert response.status_code == 422
        service.anlegen.assert_not_called()

    def test_letzter_tag_in_der_vergangenheit_wird_abgewiesen(self, client, service):
        response = client.post(
            BASIS,
            headers=ADMIN,
            json={
                "notiz": "x",
                "erlaubte_einloesungen": 1,
                "gueltig_bis": "2020-01-01",
            },
        )

        assert response.status_code == 422
        service.anlegen.assert_not_called()

    def test_letzter_tag_mehr_als_ein_jahr_voraus_wird_abgewiesen(
        self, client, service
    ):
        response = client.post(
            BASIS,
            headers=ADMIN,
            json={
                "notiz": "x",
                "erlaubte_einloesungen": 1,
                "gueltig_bis": "2199-01-01",
            },
        )

        assert response.status_code == 422
        service.anlegen.assert_not_called()

    def test_abschalten(self, client, service):
        response = client.patch(
            f"{BASIS}/{EINLADUNG.id}", headers=ADMIN, json={"abgeschaltet": True}
        )

        assert response.status_code == 200
        service.aendern.assert_called_once_with(
            EINLADUNG.id, abgeschaltet=True, team=UNVERAENDERT
        )

    def test_erlaubte_einloesungen_und_letzten_tag_aendern(self, client, service):
        response = client.patch(
            f"{BASIS}/{EINLADUNG.id}",
            headers=ADMIN,
            json={
                "erlaubte_einloesungen": 80,
                "gueltig_bis": IN_ZWEI_WOCHEN.isoformat(),
            },
        )

        assert response.status_code == 200
        service.aendern.assert_called_once_with(
            EINLADUNG.id,
            abgeschaltet=None,
            team=UNVERAENDERT,
            erlaubte_einloesungen=80,
            gueltig_bis=IN_ZWEI_WOCHEN,
        )

    @pytest.mark.parametrize("zahl", [0, 1001])
    def test_erlaubte_einloesungen_ausserhalb_des_rahmens(self, client, service, zahl):
        response = client.patch(
            f"{BASIS}/{EINLADUNG.id}",
            headers=ADMIN,
            json={"erlaubte_einloesungen": zahl},
        )

        assert response.status_code == 422
        service.aendern.assert_not_called()

    def test_grenze_des_service_kommt_als_422_mit_text(self, client, service):
        service.aendern.side_effect = AenderungUngueltig("Schon 3-mal eingelöst")

        response = client.patch(
            f"{BASIS}/{EINLADUNG.id}",
            headers=ADMIN,
            json={"erlaubte_einloesungen": 2},
        )

        assert response.status_code == 422
        assert response.json()["detail"] == "Schon 3-mal eingelöst"

    def test_beenden_ueberlaesst_den_tag_dem_server(self, client, service):
        response = client.patch(
            f"{BASIS}/{EINLADUNG.id}", headers=ADMIN, json={"beenden": True}
        )

        assert response.status_code == 200
        service.aendern.assert_called_once_with(
            EINLADUNG.id, abgeschaltet=None, team=UNVERAENDERT, beenden=True
        )

    def test_beenden_mit_tag_wird_abgewiesen(self, client, service):
        response = client.patch(
            f"{BASIS}/{EINLADUNG.id}",
            headers=ADMIN,
            json={"beenden": True, "gueltig_bis": IN_ZWEI_WOCHEN.isoformat()},
        )

        assert response.status_code == 422
        service.aendern.assert_not_called()

    def test_grenzen_aendern_unbekannt(self, client, service):
        service.aendern.return_value = None

        response = client.patch(
            f"{BASIS}/{uuid.uuid4()}",
            headers=ADMIN,
            json={"erlaubte_einloesungen": 5},
        )

        assert response.status_code == 404

    def test_ohne_aenderung_wird_abgewiesen(self, client, service):
        response = client.patch(f"{BASIS}/{EINLADUNG.id}", headers=ADMIN, json={})

        assert response.status_code == 422
        service.aendern.assert_not_called()

    def test_abschalten_unbekannt(self, client, service):
        service.aendern.return_value = None

        response = client.patch(
            f"{BASIS}/{uuid.uuid4()}", headers=ADMIN, json={"abgeschaltet": True}
        )

        assert response.status_code == 404


class TestVorgangszaehler:
    """Angefangen und abgeschlossen je Tag (services/vorgaenge_service.py)."""

    def _gezaehlt(self, vorgaenge):
        return [aufruf.args[:2] for aufruf in vorgaenge.zaehlen.call_args_list]

    def test_einloesbare_einladung_ohne_konto_ist_angefangen(self, client, vorgaenge):
        client.post(f"{BASIS}/pruefen", json={"code": EINLADUNG.code})

        assert self._gezaehlt(vorgaenge) == [("anmeldung", "angefangen")]
        # Weder Code noch Kennung gehen an den Zaehler.
        assert EINLADUNG.code not in str(vorgaenge.zaehlen.call_args)

    def test_nicht_einloesbar_zaehlt_nicht(self, client, service, vorgaenge):
        service.ist_einloesbar.return_value = False

        client.post(f"{BASIS}/pruefen", json={"code": "unbekannt"})

        vorgaenge.zaehlen.assert_not_called()

    def test_mit_konto_zaehlt_nicht(self, client, vorgaenge):
        client.post(
            f"{BASIS}/pruefen", json={"code": EINLADUNG.code}, headers=MITWIRKEND
        )

        vorgaenge.zaehlen.assert_not_called()

    def test_angenommenes_einloesen_ist_fertig(self, client, vorgaenge):
        client.post(
            f"{BASIS}/einloesen",
            json={"code": EINLADUNG.code, "email": "neu@example.org"},
        )

        assert self._gezaehlt(vorgaenge) == [("anmeldung", "fertig")]

    def test_abgelehntes_einloesen_zaehlt_nicht(self, client, service, vorgaenge):
        service.einloesen.side_effect = EinladungUngueltig()

        client.post(
            f"{BASIS}/einloesen",
            json={"code": EINLADUNG.code, "email": "neu@example.org"},
        )

        vorgaenge.zaehlen.assert_not_called()


class TestEinloesen:
    def test_pruefen_ohne_anmeldung(self, client, service):
        response = client.post(f"{BASIS}/pruefen", json={"code": EINLADUNG.code})

        assert response.status_code == 200
        assert response.json() == {"einloesbar": True, "team": None}

    def test_pruefen_verraet_keine_details(self, client, service):
        service.ist_einloesbar.return_value = False

        response = client.post(f"{BASIS}/pruefen", json={"code": "unbekannt"})

        assert response.json() == {"einloesbar": False, "team": None}

    def test_einloesen_legt_konto_an(self, client, service):
        response = client.post(
            f"{BASIS}/einloesen",
            json={"code": EINLADUNG.code, "email": " Neu@Example.org "},
        )

        assert response.status_code == 202
        # Ohne Namen geht es weiter (eine alte, zwischengespeicherte Seite).
        service.einloesen.assert_called_once_with(
            EINLADUNG.code,
            "neu@example.org",
            vorname=None,
            nachname=None,
            team_einwilligung=False,
            team_oeffentlich=False,
            team_einwilligung_kennung=None,
            team_oeffentlich_kennung=None,
        )

    def test_einloesen_mit_namen(self, client, service):
        response = client.post(
            f"{BASIS}/einloesen",
            json={
                "code": EINLADUNG.code,
                "email": "neu@example.org",
                "vorname": "  Anna   Maria ",
                "nachname": "O'Beispiel-Muster",
            },
        )

        assert response.status_code == 202
        service.einloesen.assert_called_once_with(
            EINLADUNG.code,
            "neu@example.org",
            vorname="Anna Maria",
            nachname="O'Beispiel-Muster",
            team_einwilligung=False,
            team_oeffentlich=False,
            team_einwilligung_kennung=None,
            team_oeffentlich_kennung=None,
        )

    @pytest.mark.parametrize(
        "namen",
        [
            {"vorname": "Anna"},
            {"nachname": "Beispiel"},
            {"vorname": "  ", "nachname": "Beispiel"},
            {"vorname": "Anna", "nachname": "<b>Beispiel</b>"},
            {"vorname": "Anna!", "nachname": "Beispiel"},
            {"vorname": "Anna", "nachname": "anna@example.org"},
            {"vorname": "A" * 101, "nachname": "Beispiel"},
        ],
    )
    def test_ungueltiger_name(self, client, service, namen):
        response = client.post(
            f"{BASIS}/einloesen",
            json={"code": EINLADUNG.code, "email": "neu@example.org", **namen},
        )

        assert response.status_code == 422
        service.einloesen.assert_not_called()

    def test_ungueltige_einladung(self, client, service):
        service.einloesen.side_effect = EinladungUngueltig()

        response = client.post(
            f"{BASIS}/einloesen", json={"code": "x", "email": "neu@example.org"}
        )

        assert response.status_code == 410

    @pytest.mark.parametrize("email", ["", "keine-adresse", "a@b", "a b@example.org"])
    def test_ungueltige_mail_adresse(self, client, service, email):
        response = client.post(
            f"{BASIS}/einloesen", json={"code": EINLADUNG.code, "email": email}
        )

        assert response.status_code == 422
        service.einloesen.assert_not_called()

    def test_keycloak_fehler(self, client, service):
        service.einloesen.side_effect = KontoAnlegenFehlgeschlagen()

        response = client.post(
            f"{BASIS}/einloesen",
            json={"code": EINLADUNG.code, "email": "neu@example.org"},
        )

        assert response.status_code == 502

    def test_nicht_eingerichtet(self, client, service):
        service.einloesen.side_effect = EinloesenNichtEingerichtet()

        response = client.post(
            f"{BASIS}/einloesen",
            json={"code": EINLADUNG.code, "email": "neu@example.org"},
        )

        assert response.status_code == 503

    def test_gruppenlink_hinter_einer_adresse_bekommt_mehr_als_fuenf(self):
        # Gruppenlink in einem Raum hinter NAT (#429, Review 472 Befund 6).
        assert einladung_rate_limiter.max_requests >= 20

    def test_rate_limit(self, client, service):
        erlaubt = einladung_rate_limiter.max_requests
        for _ in range(erlaubt):
            client.post(
                f"{BASIS}/einloesen",
                json={"code": EINLADUNG.code, "email": "neu@example.org"},
            )

        response = client.post(
            f"{BASIS}/einloesen",
            json={"code": EINLADUNG.code, "email": "neu@example.org"},
        )

        assert response.status_code == 429
        assert service.einloesen.call_count == erlaubt


def test_team_setzen_mit_konflikt_gibt_422_mit_text(client, service):
    service.aendern.side_effect = AenderungUngueltig("Dafür „Team umbenennen“")

    response = client.patch(
        f"{BASIS}/{uuid.uuid4()}", headers=ADMIN, json={"abgeschaltet": True}
    )

    assert response.status_code == 422
    assert response.json()["detail"] == "Dafür „Team umbenennen“"


class TestLoeschen:
    def test_loeschen(self, client, service):
        service.loeschen.return_value = True
        einladung_id = uuid.uuid4()

        response = client.delete(f"{BASIS}/{einladung_id}", headers=ADMIN)

        assert response.status_code == 204
        service.loeschen.assert_called_once_with(einladung_id)

    def test_unbekannt_404(self, client, service):
        service.loeschen.return_value = False

        assert (
            client.delete(f"{BASIS}/{uuid.uuid4()}", headers=ADMIN).status_code == 404
        )

    def test_eingeloest_409_mit_text(self, client, service):
        service.loeschen.side_effect = EinladungSchonEingeloest()

        response = client.delete(f"{BASIS}/{uuid.uuid4()}", headers=ADMIN)

        assert response.status_code == 409
        assert "eingelöst" in response.json()["detail"]

    def test_nur_admins(self, client, service):
        assert client.delete(f"{BASIS}/{uuid.uuid4()}").status_code in (401, 403)
        service.loeschen.assert_not_called()


class TestEingabefehlerAlsText:
    """
    Anlegen, Aendern und Umbenennen antworten auf eine ungueltige Eingabe mit einem Satz
    statt der Liste von pydantic (api/v1/einladung_eingabefehler.py): Die Admin-Seite
    zeigte sonst nur "konnte nicht angelegt werden" ohne Grund. Nie mit dem Eingabewert.
    """

    @pytest.mark.parametrize(
        "werte, erwartet",
        [
            ({"gueltig_bis": "2199-01-01"}, "Gültig bis: ein Tag von heute"),
            ({"gueltig_bis": "2020-01-01"}, "Gültig bis: ein Tag von heute"),
            ({"gueltig_bis": ""}, "Gültig bis: ein Tag von heute"),
            ({"erlaubte_einloesungen": 1001}, "Erlaubte Einlösungen: eine ganze Zahl"),
            ({"erlaubte_einloesungen": None}, "Erlaubte Einlösungen: eine ganze Zahl"),
            ({"notiz": "  "}, "Notiz: nicht leer"),
        ],
    )
    def test_anlegen_nennt_das_feld(self, client, service, werte, erwartet):
        body = {
            "notiz": "Kreisverband",
            "erlaubte_einloesungen": 5,
            "gueltig_bis": IN_ZWEI_WOCHEN.isoformat(),
            **werte,
        }

        response = client.post(BASIS, headers=ADMIN, json=body)

        assert response.status_code == 422
        detail = response.json()["detail"]
        assert isinstance(detail, str)
        assert detail.startswith(erwartet)
        service.anlegen.assert_not_called()

    def test_mehrere_felder_in_einem_satz(self, client):
        response = client.post(
            BASIS,
            headers=ADMIN,
            json={
                "notiz": "x",
                "erlaubte_einloesungen": 0,
                "gueltig_bis": "2199-01-01",
            },
        )

        detail = response.json()["detail"]
        assert "Erlaubte Einlösungen" in detail
        assert "Gültig bis" in detail

    def test_text_aus_dem_validator(self, client):
        response = client.post(
            BASIS,
            headers=ADMIN,
            json={
                "notiz": "x",
                "erlaubte_einloesungen": 1,
                "gueltig_bis": IN_ZWEI_WOCHEN.isoformat(),
                "team_name": "Team <b>",
                "team_motiv": "🌱",
            },
        )

        assert response.status_code == 422
        detail = response.json()["detail"]
        assert detail == "Der Teamname enthaelt ein Zeichen, das nicht geht."
        assert "<b>" not in detail

    def test_freitext_steht_nie_im_satz(self, client):
        geheim = "Notiz-Wert-der-nicht-zurueckkommt"
        response = client.post(
            BASIS,
            headers=ADMIN,
            json={"notiz": geheim * 10, "erlaubte_einloesungen": 1, "gueltig_bis": "x"},
        )

        assert response.status_code == 422
        assert geheim not in response.text

    def test_aendern_nennt_das_feld(self, client, service):
        response = client.patch(
            f"{BASIS}/{EINLADUNG.id}",
            headers=ADMIN,
            json={"erlaubte_einloesungen": 0},
        )

        assert response.status_code == 422
        assert response.json()["detail"].startswith("Erlaubte Einlösungen")
        service.aendern.assert_not_called()

    def test_aendern_nennt_beim_tag_das_jahr_ab_dem_anlegen(self, client):
        response = client.patch(
            f"{BASIS}/{EINLADUNG.id}", headers=ADMIN, json={"gueltig_bis": "kein Tag"}
        )

        assert response.status_code == 422
        assert response.json()["detail"] == (
            "Gültig bis: ein Datum, höchstens ein Jahr ab dem Anlegen."
        )

    def test_aendern_ohne_aenderung_als_satz(self, client):
        response = client.patch(f"{BASIS}/{EINLADUNG.id}", headers=ADMIN, json={})

        assert response.status_code == 422
        assert isinstance(response.json()["detail"], str)

    def test_umbenennen_nennt_das_feld(self, client):
        response = client.post(
            f"{BASIS}/teams/umbenennen",
            headers=ADMIN,
            json={"saison": "Winter", "alter_name": "A", "neuer_name": "B", "art": "x"},
        )

        assert response.status_code == 422
        assert response.json()["detail"].startswith("Teamart")

    def test_einloesen_behaelt_die_liste(self, client):
        # Die Einloese-Seite liest das Feld aus detail[].loc (einladung.component.ts)
        response = client.post(f"{BASIS}/einloesen", json={"code": "x"})

        assert response.status_code == 422
        assert isinstance(response.json()["detail"], list)

    def test_nicht_admin_bekommt_403_vor_dem_satz(self, client):
        response = client.post(
            BASIS, headers=MITWIRKEND, json={"notiz": "x", "erlaubte_einloesungen": 0}
        )

        assert response.status_code == 403


def test_satz_nimmt_nur_den_text_eines_eingabefehlers():
    """Ein beliebiger ValueError traegt keinen Text hinaus (core/fehler.py, #486)."""
    from api.v1.einladung_eingabefehler import Eingabefehler, eingabefehler_als_satz

    satz = eingabefehler_als_satz(
        [
            {
                "type": "value_error",
                "loc": ("body", "team_name"),
                "ctx": {"error": ValueError("host=db-intern geheim")},
            },
            {
                "type": "value_error",
                "loc": ("body",),
                "ctx": {"error": Eingabefehler("Ein Team braucht ein Motiv")},
            },
        ],
        "POST /api/v1/einladungen",
    )

    assert satz == "Teamname: ungültige Angabe. Ein Team braucht ein Motiv."
