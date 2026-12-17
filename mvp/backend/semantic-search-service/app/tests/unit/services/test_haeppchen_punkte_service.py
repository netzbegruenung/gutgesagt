"""
Punkte fuers Kontern-Haeppchen (services/haeppchen_punkte_service.py, #931): 15 fuer
die beste Wahl, 5 fuers Dranbleiben, je Woche und Art einmal; Team zaehlt auch ohne
Punkte; nur ab Spielgefuehl "Nur fuer mich", nie fuer Startkonten. Speicher als Attrappe.
"""

import asyncio
from datetime import date, datetime, timezone

import pytest

from core.config import Settings
from domain.team_fortschritt import Art
from services.haeppchen_punkte_service import HaeppchenPunkteService
from services.haeppchen_service import HaeppchenUngueltig

pytestmark = [pytest.mark.unit]

MONTAG = date(2026, 12, 7)


class Speicher:
    def __init__(self):
        self.zeilen = {}

    def eintragen(self, user_id, woche, art, punkte):
        if (user_id, woche, art) in self.zeilen:
            return False
        self.zeilen[(user_id, woche, art)] = punkte
        return True

    def von(self, user_id):
        return [(w, a, p) for (u, w, a), p in self.zeilen.items() if u == user_id]


def _dienst(speicher, eingewilligt=True, settings=None, wirksam=True, art9=True):
    team = []

    async def team_zaehlen(user_id, art, gegenstand):
        team.append((user_id, art, gegenstand))

    async def punkte_woche(user_id, von, bis):
        return sum(p for (u, w, _a), p in speicher.zeilen.items() if u == user_id)

    dienst = HaeppchenPunkteService(
        speicher,
        settings=settings or Settings(),
        diese_woche=lambda: MONTAG,
        arten_der_woche=lambda: ["antworten", "nachfragen", "einladen"],
        eingewilligt=(lambda k: eingewilligt) if eingewilligt is not None else None,
        art9=lambda k: art9,
        team_zaehlen=team_zaehlen,
        punkte_woche=punkte_woche,
        wirksam=lambda: wirksam,
    )
    return dienst, team


def _lauf(coro):
    return asyncio.run(coro)


def test_beste_wahl_15_dranbleiben_5_je_woche_und_art_einmal():
    speicher = Speicher()
    dienst, team = _dienst(speicher)

    beste = _lauf(dienst.erledigt("kim", MONTAG, "antworten", beste=True))
    dran = _lauf(dienst.erledigt("kim", MONTAG, "nachfragen", beste=False))
    nochmal = _lauf(dienst.erledigt("kim", MONTAG, "antworten", beste=True))

    assert beste.punkte_dazu == 15
    assert dran.punkte_dazu == 5
    assert nochmal.punkte_dazu == 0
    assert nochmal.punkte_woche == 20
    assert dienst.punkte_je_tag("kim") == {MONTAG: 20}
    # Gespeichert sind Woche, Art und Punkte, kein Tipp
    assert speicher.zeilen == {
        ("kim", MONTAG, "antworten"): 15,
        ("kim", MONTAG, "nachfragen"): 5,
    }
    assert [t[1] for t in team] == [Art.HAEPPCHEN] * 3


def test_meilenstein_beim_dritten():
    speicher = Speicher()
    dienst, _ = _dienst(speicher)
    _lauf(dienst.erledigt("kim", MONTAG, "antworten"))
    _lauf(dienst.erledigt("kim", MONTAG, "nachfragen"))

    dritte = _lauf(dienst.erledigt("kim", MONTAG, "einladen"))

    assert dritte.meilenstein_neu is True
    assert dritte.haeppchen_gesamt == 3
    assert dritte.erledigt_diese_woche == ["antworten", "nachfragen", "einladen"]


def test_ohne_einwilligung_keine_punkte_aber_team():
    speicher = Speicher()
    dienst, team = _dienst(speicher, eingewilligt=False)

    stand = _lauf(dienst.erledigt("kim", MONTAG, "antworten", beste=True))

    assert stand.sammelt is False
    assert stand.punkte_dazu == 0
    assert speicher.zeilen == {}
    assert len(team) == 1


def test_startkonto_sammelt_nie():
    speicher = Speicher()
    dienst, _ = _dienst(speicher, settings=Settings(startkonten="start-1"))

    assert _lauf(dienst.erledigt("start-1", MONTAG, "antworten", True)).sammelt is False
    assert speicher.zeilen == {}


@pytest.mark.parametrize(
    "woche, art",
    [(date(2026, 11, 30), "antworten"), (MONTAG, "quatsch")],
)
def test_nur_diese_woche_und_bekannte_art(woche, art):
    dienst, team = _dienst(Speicher())
    with pytest.raises(HaeppchenUngueltig):
        _lauf(dienst.erledigt("kim", woche, art))
    assert team == []


def test_schalter_aus_keine_punkte_im_punktestand():
    speicher = Speicher()
    speicher.zeilen[("kim", MONTAG, "antworten")] = 15
    dienst, _ = _dienst(speicher, wirksam=False)
    assert dienst.punkte_je_tag("kim") == {}


# --- Wochen-Serie (Schalter wochen_serie, ADR 0004, Ergaenzung 09.12.2026) -------------


def test_serie_aus_den_vorhandenen_zeilen():
    speicher = Speicher()
    for woche, art in [
        (date(2026, 11, 23), "antworten"),
        (date(2026, 11, 30), "antworten"),
        (date(2026, 11, 30), "nachfragen"),
        (MONTAG, "einladen"),
    ]:
        speicher.zeilen[("kim", woche, art)] = 5
    speicher.zeilen[("anna", date(2026, 11, 16), "antworten")] = 5
    dienst, _ = _dienst(speicher)

    serie = _lauf(dienst.serie("kim"))

    assert (serie.zahl, serie.rekord) == (3, 3)
    assert serie.wochen[-3:] == ["ja", "ja", "ja"]


def test_serie_nur_ab_nur_fuer_mich_und_nie_fuer_startkonten():
    speicher = Speicher()
    speicher.zeilen[("kim", MONTAG, "antworten")] = 5
    speicher.zeilen[("start-1", MONTAG, "antworten")] = 5
    dienst, _ = _dienst(speicher, eingewilligt=False)
    assert _lauf(dienst.serie("kim")) is None
    dienst, _ = _dienst(speicher, settings=Settings(startkonten="start-1"))
    assert _lauf(dienst.serie("start-1")) is None


def test_serie_none_bei_stufe_aus_und_ohne_art9(spielgefuehl_ohne_datenbank):
    """Jura 09.12.2026: Stufe "Aus" oder keine Art.-9-Einwilligung, keine Serie."""
    from datetime import datetime, timezone
    from unittest.mock import patch

    from domain.spielgefuehl import AKTUELLER_WORTLAUT, Stufe
    from repositories.spielgefuehl_repository import SpielgefuehlAntwort
    from services import spielgefuehl_service

    speicher = Speicher()
    speicher.zeilen[("kim", MONTAG, "antworten")] = 15

    def antwort(stufe):
        return SpielgefuehlAntwort(
            stufe,
            False,
            AKTUELLER_WORTLAUT,
            datetime.now(timezone.utc),
        )

    # Die echte Pruefung der Stufe (services/spielgefuehl_service.py), nicht die Attrappe
    with patch.object(spielgefuehl_service, "buehne_aktiv", return_value=True):
        dienst, _ = _dienst(speicher, eingewilligt=None)
        spielgefuehl_ohne_datenbank.lesen.return_value = antwort(Stufe.AUS)
        assert _lauf(dienst.serie("kim")) is None
        spielgefuehl_ohne_datenbank.lesen.return_value = antwort(Stufe.FUER_MICH)
        assert _lauf(dienst.serie("kim")).zahl == 1

    # "Nur fuer mich" bleibt nach dem Art.-9-Widerruf stehen; die Serie fragt selbst
    dienst, _ = _dienst(speicher, art9=False)
    assert _lauf(dienst.serie("kim")) is None


def test_serie_schreibt_nichts():
    speicher = Speicher()
    speicher.zeilen[("kim", MONTAG, "antworten")] = 15
    vorher = dict(speicher.zeilen)
    dienst, team = _dienst(speicher)
    _lauf(dienst.serie("kim"))
    assert speicher.zeilen == vorher
    assert team == []


def test_punkte_woche_kommt_verdrahtet_aus_dem_punktestand(monkeypatch):
    """Wie in der App verdrahtet (ohne Attrappe fuer punkte_woche): Die Woche ist lesbar."""
    import dependencies
    from domain.punkte import Punktestand
    from services import haeppchen_punkte_service as modul

    abrufe = []

    class Punkte:
        async def punkte(self, user_id, zeitraum):
            abrufe.append((user_id, zeitraum))
            return Punktestand(tun=3, quests=15, wirkung=2)

    monkeypatch.setattr(dependencies, "get_punkte_service", lambda settings: Punkte())
    dienst = HaeppchenPunkteService(
        Speicher(),
        settings=Settings(),
        diese_woche=lambda: MONTAG,
        eingewilligt=lambda k: True,
        punkte_woche=modul._punkte_woche,
        jetzt=lambda: datetime(2026, 12, 9, 12, tzinfo=timezone.utc),
    )

    assert _lauf(dienst.stand("kim")).punkte_woche == 20
    assert abrufe == [("kim", (MONTAG, date(2026, 12, 9)))]


def test_montag_nach_mitternacht_berlin_fragt_keinen_leeren_zeitraum():
    """Montag 00:30 in Berlin ist noch Sonntag 23:30 UTC: der Zeitraum darf nicht vor der Woche enden."""
    gefragt = []

    async def punkte_woche(user_id, von, bis):
        gefragt.append((von, bis))
        return 0

    dienst = HaeppchenPunkteService(
        Speicher(),
        settings=Settings(),
        diese_woche=lambda: MONTAG,
        arten_der_woche=lambda: ["antworten"],
        eingewilligt=lambda k: True,
        art9=lambda k: True,
        team_zaehlen=lambda *a: asyncio.sleep(0),
        punkte_woche=punkte_woche,
        wirksam=lambda: True,
        jetzt=lambda: datetime(2026, 12, 6, 23, 30, tzinfo=timezone.utc),
    )
    _lauf(dienst.stand("kim"))

    assert gefragt and gefragt[0][0] <= gefragt[0][1]


def test_letztes_haeppchen_zaehlt_als_haeppchen_dieser_woche_auch_in_der_serie():
    """Maintainer 17.12.2026 ("Letztes Haeppchen"): Erledigen und Serie wie bei einem neuen."""
    from services.haeppchen_service import STARTINHALT, HaeppchenService

    vorwoche = date(2026, 11, 30)
    daten = {(vorwoche, "antworten"): STARTINHALT["antworten"]}
    haeppchen = HaeppchenService(
        fuer_woche=lambda w: {a: i for (x, a), i in daten.items() if x == w},
        ab=lambda w: [],
        regeln_bis=lambda w: [i for (x, _a), i in daten.items() if x <= w],
        setzen=lambda w, a, i: None,
        loeschen=lambda w, a: None,
        heute=lambda: date(2026, 12, 9),
        freigegebene_bis=lambda w: [(x, a, i) for (x, a), i in daten.items() if x <= w],
    )
    speicher = Speicher()
    speicher.zeilen[("kim", vorwoche, "antworten")] = 15
    dienst, team = _dienst(speicher)
    dienst._diese_woche = haeppchen.diese_woche
    dienst._arten_der_woche = lambda: [h.art for h in haeppchen.aktuelle()[0]]

    stand = _lauf(dienst.erledigt("kim", MONTAG, "antworten", beste=True))
    serie = _lauf(dienst.serie("kim"))

    assert stand.punkte_dazu == 15
    assert ("kim", MONTAG, "antworten") in speicher.zeilen
    assert team == [("kim", Art.HAEPPCHEN, f"{MONTAG}:antworten")]
    # Vorwoche und diese Woche: Serie 2
    assert serie.zahl == 2
    with pytest.raises(HaeppchenUngueltig):
        _lauf(dienst.erledigt("kim", vorwoche, "antworten"))
