"""
Spielgefuehl als eine Einstellung (api/v1/spielgefuehl.py): nur mit den Schaltern
spielgefuehl_buehne und punkte, nur fuer die angemeldete Person selbst.
"""

from unittest.mock import MagicMock

import pytest
from fastapi import FastAPI
from fastapi.testclient import TestClient

from api.v1.spielgefuehl import router
from core.config import Settings
from dependencies import get_settings
from domain.spielgefuehl import (
    AKTUELLER_WORTLAUT,
    HINWEIS_ABZEICHEN_NUR_RANGLISTE,
    WORTLAUTE,
    NamenswahlFehlt,
    Stufe,
    UnbekannterWortlaut,
)
from services.spielgefuehl_service import (
    NichtInRangliste,
    SpielgefuehlStand,
    spielgefuehl_service_setzen,
)

pytestmark = pytest.mark.unit

URL = "/api/v1/usage/users/me/spielgefuehl"
KIM = {"X-User": "kim-1"}


@pytest.fixture
def dienst():
    dienst = MagicMock()
    dienst.stand.return_value = SpielgefuehlStand(None, None, None, False)
    spielgefuehl_service_setzen(dienst)
    yield dienst
    spielgefuehl_service_setzen(None)


def _client(buehne=True, punkte=True) -> TestClient:
    app = FastAPI()
    app.include_router(router, prefix="/api/v1/usage")
    app.dependency_overrides[get_settings] = lambda: Settings()
    return TestClient(app)


def test_mit_schalter_ohne_pruefung_der_herabstufung(dienst):
    _client().put(
        URL, json={"stufe": "fuer_mich", "wortlaut": AKTUELLER_WORTLAUT}, headers=KIM
    )

    dienst.herabstufung.assert_not_called()
    dienst.antworten.assert_called_once()


def test_ohne_anmeldung_401(dienst):
    assert _client().get(URL).status_code == 401


def test_frage_mit_wortlaut_in_der_reihenfolge_gemeinschaft_zuerst(
    dienst, anzeigenamen_ohne_datenbank
):
    anzeigenamen_ohne_datenbank.anzeigenamen.return_value = {"kim-1": "Kim B."}
    dienst.stand.return_value = SpielgefuehlStand(None, None, None, True)

    daten = _client().get(URL, headers=KIM).json()

    assert daten["aktiv"] is True
    assert daten["stufe"] is None
    assert daten["anzeigename"] == "Kim B."
    assert daten["abzeichen_hinweis"] == HINWEIS_ABZEICHEN_NUR_RANGLISTE
    wortlaut = daten["aktueller_wortlaut"]
    assert wortlaut["kennung"] == AKTUELLER_WORTLAUT
    assert [s["stufe"] for s in wortlaut["stufen"]] == [
        "rangliste",
        "fuer_mich",
        "aus",
    ]
    assert wortlaut["namenswahl"]["vorbelegung_anzeigename"] is None
    assert "Absprachen" in wortlaut["absprachen"]
    # Ab -12-18 Teil des Wortlauts (Jura 17.12., J2 und J10)
    assert wortlaut["speichern_satz"] == WORTLAUTE[AKTUELLER_WORTLAUT].speichern_satz
    assert wortlaut["namenswahl"]["warnung"] == (
        WORTLAUTE[AKTUELLER_WORTLAUT].namenswahl_warnung
    )
    assert daten["neu_fragen"] is False
    assert daten["bisheriger_wortlaut"] is None
    # J7: die Kurzzeilen je Stufe aus dem Wortlaut, in Reihenfolge
    assert [s["kurz"] for s in wortlaut["stufen"]] == [
        list(WORTLAUTE[AKTUELLER_WORTLAUT].kurzzeilen[Stufe(s["stufe"])])
        for s in wortlaut["stufen"]
    ]
    assert wortlaut["stufen"][2]["kurz"] == ["Nichts wird berechnet"]


def test_stand_in_der_wartezeit_mit_stufe_und_neu_fragen(dienst):
    # Jura 17.12. (b1): Die bisherige Stufe wirkt und steht im Stand, dazu neu_fragen.
    dienst.stand.return_value = SpielgefuehlStand(
        Stufe.FUER_MICH,
        None,
        None,
        False,
        neu_fragen=True,
        bisheriger_wortlaut="spielgefuehl-2026-12-18",
    )

    daten = _client().get(URL, headers=KIM).json()

    assert daten["stufe"] == "fuer_mich"
    assert daten["neu_fragen"] is True
    assert daten["bisheriger_wortlaut"] == "spielgefuehl-2026-12-18"


def test_alter_wortlaut_422(dienst):
    dienst.antworten.side_effect = UnbekannterWortlaut("spielgefuehl-2026-12-09")

    antwort = _client().put(
        URL,
        json={"stufe": "fuer_mich", "wortlaut": "spielgefuehl-2026-12-09"},
        headers=KIM,
    )

    assert antwort.status_code == 422
    assert antwort.json()["detail"] == "Unbekannter Wortlaut"


def test_stand_mit_stufe(dienst):
    dienst.stand.return_value = SpielgefuehlStand(
        Stufe.RANGLISTE, False, "Kluge Eule 11", False
    )

    daten = _client().get(URL, headers=KIM).json()

    assert daten["stufe"] == "rangliste"
    assert daten["mit_anzeigename"] is False
    assert daten["ranglistenname"] == "Kluge Eule 11"
    assert daten["abzeichen_hinweis"] is None


def test_waehlen(dienst):
    antwort = _client().put(
        URL,
        json={
            "stufe": "rangliste",
            "mit_anzeigename": True,
            "wortlaut": AKTUELLER_WORTLAUT,
        },
        headers=KIM,
    )

    assert antwort.status_code == 204
    dienst.antworten.assert_called_once_with(
        "kim-1", Stufe.RANGLISTE, True, AKTUELLER_WORTLAUT, False
    )


def test_ohne_namenswahl_422(dienst):
    dienst.antworten.side_effect = NamenswahlFehlt()

    antwort = _client().put(
        URL, json={"stufe": "rangliste", "wortlaut": AKTUELLER_WORTLAUT}, headers=KIM
    )

    assert antwort.status_code == 422


def test_unbekannte_stufe_422(dienst):
    antwort = _client().put(
        URL, json={"stufe": "alles", "wortlaut": AKTUELLER_WORTLAUT}, headers=KIM
    )

    assert antwort.status_code == 422
    dienst.antworten.assert_not_called()


def test_neu_wuerfeln(dienst):
    dienst.neu_wuerfeln.return_value = "Kluge Eule 11"

    antwort = _client().post(URL + "/ranglistenname", headers=KIM)

    assert antwort.status_code == 200
    assert antwort.json() == {"ranglistenname": "Kluge Eule 11"}


def test_neu_wuerfeln_ausserhalb_der_rangliste_409(dienst):
    dienst.neu_wuerfeln.side_effect = NichtInRangliste()

    assert _client().post(URL + "/ranglistenname", headers=KIM).status_code == 409


def _client_ohne_rangliste() -> TestClient:
    app = FastAPI()
    app.include_router(router, prefix="/api/v1/usage")
    app.dependency_overrides[get_settings] = lambda: Settings()
    return TestClient(app)


def test_neu_wuerfeln_zu_oft_429(dienst):
    from services.spielgefuehl_service import ZuOftGewuerfelt

    dienst.neu_wuerfeln.side_effect = ZuOftGewuerfelt()

    assert _client().post(URL + "/ranglistenname", headers=KIM).status_code == 429
