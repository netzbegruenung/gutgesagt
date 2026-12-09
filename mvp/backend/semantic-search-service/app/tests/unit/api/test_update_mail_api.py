"""
Update-Mail (api/v1/update_mail.py): eigenes Haekchen, Widerruf immer, Abbestellen ohne
Anmeldung, die Admin-Seite nur mit Schalter update_mail.
"""

import base64
from datetime import datetime, timedelta, timezone
from unittest.mock import MagicMock
from uuid import uuid4

import pytest
from fastapi import FastAPI
from fastapi.testclient import TestClient

from api.v1.update_mail import admin_router, router
from core.config import Settings
from dependencies import get_settings, get_update_mail_service
from domain.update_mail import AKTUELLER_WORTLAUT, WEG_APP, WORTLAUTE
from repositories.update_mail_repository import UpdateMailAntwort, Versand
from services.update_mail_service import (
    AnzahlGeaendert,
    KeineAdresse,
    NichtEingerichtet,
    Vorbereitet,
    ZuFrueh,
)

pytestmark = pytest.mark.unit

KIM = {"X-User": "kim-1"}
ADMIN = {"X-User": "admin-9", "X-Is-Admin": "true"}
EINWILLIGUNG = "/api/v1/update-mail/einwilligung"
ABBESTELLEN = "/api/v1/update-mail/abbestellen"
ADMIN_URL = "/api/v1/moderation/update-mail"
INHALT = {"betreff": "Neu", "text": "Hallo", "bilder": []}


@pytest.fixture
def repo(monkeypatch):
    import repositories.update_mail_repository as modul

    repository = MagicMock()
    repository.lesen.return_value = None
    monkeypatch.setattr(modul, "_repository", repository)
    return repository


@pytest.fixture
def dienst():
    return MagicMock()


def _client(dienst, aktiv=True):
    app = FastAPI()
    app.include_router(router, prefix="/api/v1/update-mail")
    app.include_router(admin_router, prefix=ADMIN_URL)
    app.dependency_overrides[get_settings] = lambda: Settings(update_mail_aktiv=aktiv)
    app.dependency_overrides[get_update_mail_service] = lambda: dienst
    return TestClient(app)


class TestEinwilligung:
    def test_angeboten_nichts_vorbelegt(self, repo, dienst):
        antwort = _client(dienst).get(EINWILLIGUNG, headers=KIM)
        assert antwort.status_code == 200
        daten = antwort.json()
        assert daten["aktiv"] is True
        assert daten["eingewilligt"] is False
        assert daten["aktueller_wortlaut"] == {
            "kennung": AKTUELLER_WORTLAUT,
            "text": WORTLAUTE[AKTUELLER_WORTLAUT],
        }

    def test_nur_angemeldet(self, repo, dienst):
        assert _client(dienst).get(EINWILLIGUNG).status_code == 401

    def test_ohne_schalter_200_mit_aktiv_false(self, repo, dienst):
        antwort = _client(dienst, aktiv=False).get(EINWILLIGUNG, headers=KIM)
        assert antwort.status_code == 200
        assert antwort.json()["aktiv"] is False

    def test_einwilligen_speichert_nachweis(self, repo, dienst):
        dienst.email_bestaetigt.return_value = True
        antwort = _client(dienst).put(
            EINWILLIGUNG,
            headers=KIM,
            json={"eingewilligt": True, "wortlaut": AKTUELLER_WORTLAUT},
        )
        assert antwort.status_code == 204
        repo.antworten.assert_called_once_with(
            "kim-1", True, AKTUELLER_WORTLAUT, WEG_APP, True
        )

    def test_einwilligen_ohne_schalter_409(self, repo, dienst):
        antwort = _client(dienst, aktiv=False).put(
            EINWILLIGUNG,
            headers=KIM,
            json={"eingewilligt": True, "wortlaut": AKTUELLER_WORTLAUT},
        )
        assert antwort.status_code == 409
        repo.antworten.assert_not_called()

    def test_widerruf_geht_immer(self, repo, dienst):
        repo.lesen.return_value = UpdateMailAntwort(
            True, AKTUELLER_WORTLAUT, datetime.now(timezone.utc)
        )
        antwort = _client(dienst, aktiv=False).put(
            EINWILLIGUNG,
            headers=KIM,
            json={"eingewilligt": False, "wortlaut": AKTUELLER_WORTLAUT},
        )
        assert antwort.status_code == 204
        repo.antworten.assert_called_once_with(
            "kim-1", False, AKTUELLER_WORTLAUT, WEG_APP, None
        )

    def test_unbekannter_wortlaut(self, repo, dienst):
        antwort = _client(dienst).put(
            EINWILLIGUNG, headers=KIM, json={"eingewilligt": True, "wortlaut": "x"}
        )
        assert antwort.status_code == 422

    def test_eingewilligt_auch_ohne_schalter_sichtbar(self, repo, dienst):
        repo.lesen.return_value = UpdateMailAntwort(
            True, AKTUELLER_WORTLAUT, datetime.now(timezone.utc)
        )
        daten = _client(dienst, aktiv=False).get(EINWILLIGUNG, headers=KIM).json()
        assert daten["eingewilligt"] is True and daten["aktiv"] is False


class TestAbbestellen:
    def test_ohne_anmeldung_und_auch_ohne_schalter(self, dienst):
        dienst.abbestellen.return_value = True
        antwort = _client(dienst, aktiv=False).post(
            ABBESTELLEN, json={"token": "v1.abc"}
        )
        assert antwort.status_code == 200
        assert antwort.json() == {"abbestellt": True}
        dienst.abbestellen.assert_called_once_with("v1.abc")

    def test_one_click_nach_rfc_8058(self, dienst):
        # Der Mailanbieter schickt ein Formular, das Token steht in der Adresse.
        dienst.abbestellen.return_value = True
        antwort = _client(dienst).post(
            f"{ABBESTELLEN}?t=v1.xyz",
            content="List-Unsubscribe=One-Click",
            headers={"Content-Type": "application/x-www-form-urlencoded"},
        )
        assert antwort.status_code == 200
        dienst.abbestellen.assert_called_once_with("v1.xyz")

    def test_fremdes_token_200_ohne_treffer(self, dienst):
        dienst.abbestellen.return_value = False
        antwort = _client(dienst).post(ABBESTELLEN, content="kaputt")
        assert antwort.status_code == 200
        assert antwort.json() == {"abbestellt": False}

    def test_get_meldet_nicht_ab_sondern_fuehrt_zur_seite(self, dienst):
        # RFC 8058: Ein GET (Linkscanner, Mailprogramm ohne One-Click) meldet nicht ab,
        # sondern fuehrt zur Seite, die erst per POST abmeldet.
        dienst.abbestellen_seite.return_value = (
            "https://app.example/update-mail/abbestellen#t=v1.abc"
        )
        antwort = _client(dienst).get(f"{ABBESTELLEN}?t=v1.abc", follow_redirects=False)
        assert antwort.status_code == 303
        assert antwort.headers["location"] == dienst.abbestellen_seite.return_value
        dienst.abbestellen_seite.assert_called_once_with("v1.abc")
        dienst.abbestellen.assert_not_called()

    def test_get_ohne_app_adresse(self, dienst):
        dienst.abbestellen_seite.return_value = None
        assert (
            _client(dienst).get(ABBESTELLEN, follow_redirects=False).status_code == 404
        )
        dienst.abbestellen.assert_not_called()


class TestDatenschutz:
    URL = "/api/v1/update-mail/datenschutz"

    def test_ohne_anmeldung_zwei_wahrheitswerte(self, repo, dienst):
        repo.gibt_antworten.return_value = True
        antwort = _client(dienst, aktiv=False).get(self.URL)
        assert antwort.status_code == 200
        assert antwort.json() == {"aktiv": False, "gespeichert": True}

    def test_mit_schalter_ohne_antworten(self, repo, dienst):
        repo.gibt_antworten.return_value = False
        assert _client(dienst).get(self.URL).json() == {
            "aktiv": True,
            "gespeichert": False,
        }

    def test_ohne_datenbank_gilt_gespeichert(self, repo, dienst):
        repo.gibt_antworten.side_effect = RuntimeError("weg")
        antwort = _client(dienst, aktiv=False).get(self.URL)
        assert antwort.status_code == 200
        assert antwort.json() == {"aktiv": False, "gespeichert": True}


class TestAdmin:
    def test_nur_admins(self, dienst):
        assert _client(dienst).get(ADMIN_URL, headers=KIM).status_code == 403

    def test_stand_ohne_schalter(self, dienst):
        dienst.fehlt.return_value = []
        daten = _client(dienst, aktiv=False).get(ADMIN_URL, headers=ADMIN).json()
        assert daten["aktiv"] is False

    def test_stand(self, dienst):
        dienst.fehlt.return_value = ["anschrift"]
        am = datetime(2026, 12, 1, 10, tzinfo=timezone.utc)
        letzter = Versand(am, "Gut gesagt-Update: Alt", 12, 1, False)
        dienst.letzter_versand.return_value = letzter
        dienst.naechster_versand_ab.return_value = am + timedelta(days=28)
        daten = _client(dienst).get(ADMIN_URL, headers=ADMIN).json()
        assert daten["aktiv"] is True
        assert daten["fehlt"] == ["anschrift"]
        assert daten["letzter_versand"]["anzahl"] == 12
        assert daten["letzter_versand"]["betreff"] == "Gut gesagt-Update: Alt"
        assert daten["naechster_versand_ab"].startswith("2026-12-29")
        assert daten["mindestabstand_tage"] == 28

    @pytest.mark.parametrize(
        "methode,pfad",
        [
            ("get", "/empfaenger"),
            ("post", "/vorschau"),
            ("post", "/test"),
            ("post", "/versand"),
        ],
    )
    def test_ohne_schalter_409(self, dienst, methode, pfad):
        client = _client(dienst, aktiv=False)
        antwort = getattr(client, methode)(
            ADMIN_URL + pfad,
            headers=ADMIN,
            **({"json": {**INHALT, "anzahl": 1}} if methode == "post" else {}),
        )
        assert antwort.status_code == 409

    def test_empfaenger_nur_die_zahl(self, dienst):
        dienst.empfaenger.return_value = {"kim-1": "kim@example.org"}
        antwort = _client(dienst).get(ADMIN_URL + "/empfaenger", headers=ADMIN)
        assert antwort.json() == {"anzahl": 1}
        assert "example.org" not in antwort.text

    def test_vorschau(self, dienst):
        dienst.vorschau.return_value = MagicMock(
            betreff="Gut gesagt-Update: Neu", html="<p>x</p>", text="x"
        )
        png = base64.b64encode(b"\x89PNG\r\n\x1a\n0000").decode()
        antwort = _client(dienst).post(
            ADMIN_URL + "/vorschau",
            headers=ADMIN,
            json={
                "betreff": "Neu",
                "text": "![B](bild1)",
                "bilder": [{"name": "bild1", "daten": png}],
            },
        )
        assert antwort.status_code == 200
        assert antwort.json()["html"] == "<p>x</p>"
        [inhalt] = dienst.vorschau.call_args.args
        assert inhalt.bilder[0].mime == "image/png"

    def test_vorschau_ungueltiges_bild(self, dienst):
        antwort = _client(dienst).post(
            ADMIN_URL + "/vorschau",
            headers=ADMIN,
            json={
                "betreff": "Neu",
                "text": "x",
                "bilder": [{"name": "bild1", "daten": "kein base64!"}],
            },
        )
        assert antwort.status_code == 422

    def test_test_an_eigene_adresse(self, dienst):
        antwort = _client(dienst).post(ADMIN_URL + "/test", headers=ADMIN, json=INHALT)
        assert antwort.status_code == 204
        assert dienst.testversand.call_args.args[0] == "admin-9"

    def test_test_ohne_eigene_adresse(self, dienst):
        dienst.testversand.side_effect = KeineAdresse()
        antwort = _client(dienst).post(ADMIN_URL + "/test", headers=ADMIN, json=INHALT)
        assert antwort.status_code == 409
        assert antwort.json()["detail"] == "keine_adresse"

    def test_nicht_eingerichtet(self, dienst):
        dienst.testversand.side_effect = NichtEingerichtet(["smtp"])
        dienst.fehlt.return_value = ["smtp"]
        antwort = _client(dienst).post(ADMIN_URL + "/test", headers=ADMIN, json=INHALT)
        assert antwort.status_code == 409
        assert antwort.json() == {"detail": "nicht_eingerichtet", "fehlt": ["smtp"]}

    def test_versand_startet_im_hintergrund(self, dienst):
        vorbereitet = Vorbereitet(uuid4(), MagicMock(), {"kim-1": "kim@example.org"})
        dienst.versand_vorbereiten.return_value = vorbereitet
        antwort = _client(dienst).post(
            ADMIN_URL + "/versand", headers=ADMIN, json={**INHALT, "anzahl": 1}
        )
        assert antwort.status_code == 202
        assert antwort.json() == {"anzahl": 1}
        assert dienst.versand_vorbereiten.call_args.args[1] == 1
        dienst.versenden.assert_called_once_with(vorbereitet)

    def test_versand_zu_frueh(self, dienst):
        ab = datetime(2027, 1, 5, tzinfo=timezone.utc)
        dienst.versand_vorbereiten.side_effect = ZuFrueh(ab)
        dienst.naechster_versand_ab.return_value = ab
        antwort = _client(dienst).post(
            ADMIN_URL + "/versand", headers=ADMIN, json={**INHALT, "anzahl": 1}
        )
        assert antwort.status_code == 409
        assert antwort.json() == {"detail": "zu_frueh", "ab": ab.isoformat()}
        dienst.versenden.assert_not_called()

    def test_versand_anzahl_geaendert(self, dienst):
        dienst.versand_vorbereiten.side_effect = AnzahlGeaendert(3)
        antwort = _client(dienst).post(
            ADMIN_URL + "/versand", headers=ADMIN, json={**INHALT, "anzahl": 1}
        )
        assert antwort.status_code == 409
        assert antwort.json()["detail"] == "anzahl_geaendert"
        dienst.versenden.assert_not_called()
