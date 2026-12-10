"""
Rangliste je Saison (#793): nur mit wirksamem Schalter (und damit nur mit Punkten),
nur fuer die angemeldete Person selbst.
"""

import uuid
from datetime import date, datetime, timezone
from unittest.mock import AsyncMock, Mock

import pytest
from fastapi import FastAPI
from fastapi.testclient import TestClient

from api.v1.rangliste import router
from core.config import Settings
from dependencies import get_settings
from domain.rangliste import (
    AKTUELLER_WORTLAUT,
    Fortschritt,
    Platz,
    Rangliste,
    UnbekannterWortlaut,
)
from domain.saisons import Saison
from domain.spielgefuehl import Stufe
from repositories.rangliste_einladung_repository import (
    rangliste_einladung_repository_setzen,
)
from repositories.rangliste_einwilligung_repository import RanglisteAntwort
from services.rangliste_service import (
    RanglisteStand,
    VergangeneSaison,
    rangliste_service_setzen,
)
from services.spielgefuehl_service import SpielgefuehlStand, spielgefuehl_service_setzen

pytestmark = pytest.mark.unit

URL = "/api/v1/rangliste"
KIM = {"X-User": "kim-1"}
SAISON = Saison(uuid.uuid4(), "Winter 26", date(2026, 12, 1), date(2027, 2, 28), 100)


def _stand(**anders) -> RanglisteStand:
    werte = dict(
        antwort=None,
        voraussetzungen=True,
        ranglistenname="Flinke Amsel 42",
        anzeigename="Kim B.",
        saison=SAISON,
        eigene_punkte=None,
        rangliste=None,
        vergangene=[],
    )
    werte.update(anders)
    return RanglisteStand(**werte)


@pytest.fixture
def dienst():
    dienst = Mock()
    dienst.stand = AsyncMock(return_value=_stand())
    rangliste_service_setzen(dienst)
    yield dienst
    rangliste_service_setzen(None)


def _client(
    rangliste: bool = True, punkte: bool = True, fortschritt: bool = False
) -> TestClient:
    app = FastAPI()
    app.include_router(router, prefix=URL)
    app.dependency_overrides[get_settings] = lambda: Settings(
        spielgefuehl_buehne_aktiv=punkte,
        rangliste_fortschritt_aktiv=fortschritt,
    )
    return TestClient(app)


def test_nie_gefragt(dienst):
    antwort = _client().get(URL, headers=KIM)

    assert antwort.status_code == 200
    body = antwort.json()
    assert body["gefragt"] is False
    assert body["teilnehmen"] is None
    assert body["mit_anzeigename"] is False
    assert body["ranglistenname"] == "Flinke Amsel 42"
    assert body["rangliste"] is None
    assert body["min_teilnehmende"] == 10
    assert body["aktueller_wortlaut"]["kennung"] == AKTUELLER_WORTLAUT
    assert body["aktueller_wortlaut"]["text"].startswith("Ich willige ausdrücklich ein")
    dienst.stand.assert_awaited_once_with("kim-1", mit_fortschritt=False)
    assert body["fortschritt"] is None


def test_teilnehmend_mit_rangliste(dienst):
    oben = [Platz(i + 1, f"Name {i}", 100 - i, i == 2) for i in range(10)]
    dienst.stand.return_value = _stand(
        antwort=RanglisteAntwort(
            True, True, AKTUELLER_WORTLAUT, datetime(2026, 12, 1, tzinfo=timezone.utc)
        ),
        eigene_punkte=98,
        rangliste=Rangliste(oben=oben, eigener=None, teilnehmende=12),
        vergangene=[VergangeneSaison("Herbst 26", 40)],
    )

    body = _client().get(URL, headers=KIM).json()

    assert body["teilnehmen"] is True
    assert body["mit_anzeigename"] is True
    assert body["saison"] == {"name": "Winter 26", "ende": "2027-02-28"}
    assert body["eigene_punkte"] == 98
    assert len(body["rangliste"]["oben"]) == 10
    assert body["rangliste"]["oben"][2]["ich"] is True
    assert body["rangliste"]["eigener"] is None
    assert body["vergangene"] == [{"name": "Herbst 26", "punkte": 40}]


@pytest.mark.parametrize("rangliste,punkte", [(False, False)])
def test_ohne_schalter_oder_ohne_punkte_lesen_aus_ja_409(dienst, rangliste, punkte):
    client = _client(rangliste=rangliste, punkte=punkte)

    # Lesen laedt die Seite selbst nach: 200 mit aktiv false statt 404 (Gateway-fail2ban)
    stand = client.get(URL, headers=KIM)
    assert stand.status_code == 200
    body = stand.json()
    assert body["aktiv"] is False
    assert body["gefragt"] is False
    assert body["voraussetzungen"] is False
    assert body["rangliste"] is None
    dienst.stand.assert_not_called()
    antwort = client.put(
        f"{URL}/einwilligung",
        json={"teilnehmen": True, "wortlaut": AKTUELLER_WORTLAUT},
        headers=KIM,
    )
    assert antwort.status_code == 409
    dienst.antworten.assert_not_called()


@pytest.mark.parametrize(
    "rangliste,punkte,buehne",
    [
        (False, True, False),
        (True, False, False),
        (True, True, True),
        (True, True, False),
    ],
)
def test_nein_immer_speicherbar(
    dienst,
    rangliste_ohne_datenbank,
    spielgefuehl_ohne_datenbank,
    rangliste,
    punkte,
    buehne,
):
    """Widerruf so einfach wie die Einwilligung, auch nach Not-Aus und im neuen Modell."""
    from domain.spielgefuehl import AKTUELLER_WORTLAUT as SPIELGEFUEHL_WORTLAUT
    from domain.spielgefuehl import Stufe
    from repositories.spielgefuehl_repository import SpielgefuehlAntwort

    spielgefuehl_ohne_datenbank.lesen.return_value = SpielgefuehlAntwort(
        Stufe.RANGLISTE,
        True,
        SPIELGEFUEHL_WORTLAUT,
        datetime(2026, 12, 1, tzinfo=timezone.utc),
        "Kluge Eule 11",
    )
    app = FastAPI()
    app.include_router(router, prefix=URL)
    app.dependency_overrides[get_settings] = lambda: Settings(
        spielgefuehl_buehne_aktiv=punkte,
    )

    antwort = TestClient(app).put(
        f"{URL}/einwilligung",
        json={"teilnehmen": False, "wortlaut": AKTUELLER_WORTLAUT},
        headers=KIM,
    )

    assert antwort.status_code == 204
    rangliste_ohne_datenbank.antworten.assert_called_once_with(
        "kim-1", False, False, AKTUELLER_WORTLAUT
    )
    # Auch im Spielgefuehl: rangliste -> fuer_mich, sonst gaelte das Ja nach dem
    # Umschalten weiter.
    spielgefuehl_ohne_datenbank.antworten.assert_called_once_with(
        "kim-1", Stufe.FUER_MICH, False, SPIELGEFUEHL_WORTLAUT
    )
    dienst.antworten.assert_not_called()


def test_nein_nimmt_die_abzeichen_nach_herabstufen_sofort(
    dienst, spielgefuehl_ohne_datenbank, monkeypatch
):
    from domain.spielgefuehl import AKTUELLER_WORTLAUT as SPIELGEFUEHL_WORTLAUT
    from domain.spielgefuehl import Stufe
    from repositories.spielgefuehl_repository import SpielgefuehlAntwort

    vergessen = Mock()
    monkeypatch.setattr("services.spielgefuehl_service._abzeichen_vergessen", vergessen)
    body = {"teilnehmen": False, "wortlaut": AKTUELLER_WORTLAUT}

    _client().put(f"{URL}/einwilligung", json=body, headers=KIM)
    vergessen.assert_not_called()

    spielgefuehl_ohne_datenbank.lesen.return_value = SpielgefuehlAntwort(
        Stufe.RANGLISTE,
        False,
        SPIELGEFUEHL_WORTLAUT,
        datetime(2026, 12, 1, tzinfo=timezone.utc),
    )
    _client().put(f"{URL}/einwilligung", json=body, headers=KIM)
    vergessen.assert_called_once_with("kim-1")


def test_nein_unbekannter_wortlaut_422(dienst, rangliste_ohne_datenbank):
    antwort = _client(rangliste=False).put(
        f"{URL}/einwilligung",
        json={"teilnehmen": False, "wortlaut": "1999"},
        headers=KIM,
    )

    assert antwort.status_code == 422
    rangliste_ohne_datenbank.antworten.assert_not_called()


def test_ohne_anmeldung_401(dienst):
    assert _client().get(URL).status_code == 401
    assert (
        _client()
        .put(
            f"{URL}/einwilligung",
            json={"teilnehmen": True, "wortlaut": AKTUELLER_WORTLAUT},
        )
        .status_code
        == 401
    )


def test_fehler_500_ohne_details(dienst):
    dienst.stand.side_effect = RuntimeError("geheim")

    antwort = TestClient(_client().app, raise_server_exceptions=False).get(
        URL, headers=KIM
    )

    assert antwort.status_code == 500
    assert "geheim" not in antwort.text


def _client_buehne() -> TestClient:
    app = FastAPI()
    app.include_router(router, prefix=URL)
    app.dependency_overrides[get_settings] = lambda: Settings(
        spielgefuehl_buehne_aktiv=True,
    )
    return TestClient(app)


def test_spielgefuehl_modell_liste_mit_abzeichen_ohne_eigene_frage(dienst):
    oben = [Platz(i + 1, f"Name {i}", 100 - i, i == 0, i) for i in range(10)]
    dienst.stand.return_value = _stand(
        antwort=RanglisteAntwort(
            True,
            False,
            "spielgefuehl-2026-11-26",
            datetime(2026, 12, 1, tzinfo=timezone.utc),
        ),
        rangliste=Rangliste(oben=oben, eigener=None, teilnehmende=10),
    )
    client = _client_buehne()

    body = client.get(URL, headers=KIM).json()

    assert body["buehne"] is True
    assert body["rangliste"]["oben"][3]["abzeichen"] == 3
    # Teilnahme und Name waehlt die Person im Spielgefuehl, nicht hier.
    antwort = client.put(
        URL + "/einwilligung",
        json={"teilnehmen": True, "wortlaut": AKTUELLER_WORTLAUT},
        headers=KIM,
    )
    assert antwort.status_code == 409
    dienst.antworten.assert_not_called()


# --- Fortschritt bis zur Rangliste (Schalter rangliste_fortschritt, 08.12.2026) ----


@pytest.mark.parametrize("zahl", [None, 6, 9])
def test_fortschritt_mit_schalter_fuer_alle_angemeldeten(dienst, zahl):
    dienst.stand.return_value = _stand(fortschritt=Fortschritt(zahl))

    body = _client(fortschritt=True).get(URL, headers=KIM).json()

    dienst.stand.assert_awaited_once_with("kim-1", mit_fortschritt=True)
    assert body["fortschritt"] == {"teilnehmende": zahl, "ab": 6}
    assert body["rangliste"] is None


def test_fortschritt_ohne_paket_spielgefuehl_nicht(dienst):
    body = _client(punkte=False, fortschritt=True).get(URL, headers=KIM).json()

    assert body["aktiv"] is False
    assert body["fortschritt"] is None
    dienst.stand.assert_not_called()


# --- Einladungskarte (Schalter rangliste_einladung_karte, 10.12.2026) --------------

EINLADUNG = URL + "/einladung"


@pytest.fixture
def einladung():
    """Spielgefuehl ohne Wahl und noch keine Karte gezeigt; beides je Test aenderbar."""
    spiel = Mock()
    spiel.stand.return_value = SpielgefuehlStand(
        stufe=None, mit_anzeigename=None, ranglistenname=None, abzeichen_hinweis=False
    )
    merker = Mock()
    merker.schon_gezeigt.return_value = False
    merker.merken.return_value = True
    spielgefuehl_service_setzen(spiel)
    rangliste_einladung_repository_setzen(merker)
    yield spiel, merker
    spielgefuehl_service_setzen(None)
    rangliste_einladung_repository_setzen(None)


def _client_karte(karte: bool = True, punkte: bool = True) -> TestClient:
    app = FastAPI()
    app.include_router(router, prefix=URL)
    app.dependency_overrides[get_settings] = lambda: Settings(
        spielgefuehl_buehne_aktiv=punkte,
        rangliste_einladung_karte_aktiv=karte,
    )
    return TestClient(app)


def _stufe(spiel, stufe):
    spiel.stand.return_value = SpielgefuehlStand(
        stufe=stufe, mit_anzeigename=None, ranglistenname=None, abzeichen_hinweis=False
    )


@pytest.mark.parametrize("stufe", [None, Stufe.AUS, Stufe.FUER_MICH])
def test_einladung_fuer_alle_die_nicht_mitspielen(dienst, einladung, stufe):
    spiel, merker = einladung
    _stufe(spiel, stufe)
    dienst.stand.return_value = _stand(fortschritt=Fortschritt(7))

    body = _client_karte().get(EINLADUNG, headers=KIM).json()

    assert body == {
        "zeigen": True,
        "stufe": stufe.value if stufe else None,
        "fortschritt": {"teilnehmende": 7, "ab": 6},
        "min_teilnehmende": 10,
    }
    # Die Zahl wie beim Fortschritt, auch ohne dessen Schalter
    dienst.stand.assert_awaited_once_with("kim-1", mit_fortschritt=True)
    # Der Abruf allein vermerkt nichts
    merker.merken.assert_not_called()


def test_einladung_unter_sechs_ohne_zahl(dienst, einladung):
    dienst.stand.return_value = _stand(fortschritt=Fortschritt(None))

    body = _client_karte().get(EINLADUNG, headers=KIM).json()

    assert body["zeigen"] is True
    assert body["fortschritt"] == {"teilnehmende": None, "ab": 6}


def test_einladung_nicht_fuer_mitspielende(dienst, einladung):
    spiel, _ = einladung
    _stufe(spiel, Stufe.RANGLISTE)

    body = _client_karte().get(EINLADUNG, headers=KIM).json()

    assert body["zeigen"] is False
    dienst.stand.assert_not_called()


def test_einladung_nur_einmal(dienst, einladung):
    _, merker = einladung
    merker.schon_gezeigt.return_value = True

    body = _client_karte().get(EINLADUNG, headers=KIM).json()

    assert body["zeigen"] is False
    dienst.stand.assert_not_called()


def test_einladung_ohne_laufende_saison_nicht(dienst, einladung):
    dienst.stand.return_value = _stand(saison=None)

    assert _client_karte().get(EINLADUNG, headers=KIM).json()["zeigen"] is False


@pytest.mark.parametrize("karte,punkte", [(False, True), (True, False)])
def test_einladung_ohne_schalter_oder_paket_nicht(dienst, einladung, karte, punkte):
    spiel, merker = einladung
    client = _client_karte(karte=karte, punkte=punkte)

    assert client.get(EINLADUNG, headers=KIM).json()["zeigen"] is False
    assert client.post(EINLADUNG + "/gesehen", headers=KIM).status_code == 204
    spiel.stand.assert_not_called()
    merker.merken.assert_not_called()


def test_einladung_bei_fehler_keine_karte(dienst, einladung):
    spiel, _ = einladung
    spiel.stand.side_effect = RuntimeError("geheim")

    antwort = _client_karte().get(EINLADUNG, headers=KIM)

    assert antwort.status_code == 200
    assert antwort.json()["zeigen"] is False


def test_einladung_gesehen_mit_saison_vermerkt(dienst, einladung):
    _, merker = einladung
    dienst.laufende_saison.return_value = SAISON

    antwort = _client_karte().post(EINLADUNG + "/gesehen", headers=KIM)

    assert antwort.status_code == 204
    merker.merken.assert_called_once_with("kim-1", str(SAISON.id))


def test_einladung_gesehen_ohne_saison_nichts(dienst, einladung):
    _, merker = einladung
    dienst.laufende_saison.return_value = None

    assert _client_karte().post(EINLADUNG + "/gesehen", headers=KIM).status_code == 204
    merker.merken.assert_not_called()


def test_einladung_gesehen_fehler_500_ohne_details(dienst, einladung):
    _, merker = einladung
    dienst.laufende_saison.return_value = SAISON
    merker.merken.side_effect = RuntimeError("geheim")

    antwort = TestClient(_client_karte().app, raise_server_exceptions=False).post(
        EINLADUNG + "/gesehen", headers=KIM
    )

    assert antwort.status_code == 500
    assert "geheim" not in antwort.text


def test_einladung_ohne_anmeldung_401(dienst, einladung):
    client = _client_karte()
    assert client.get(EINLADUNG).status_code == 401
    assert client.post(EINLADUNG + "/gesehen").status_code == 401
