"""
Wochen-Serie der Kontern-Haeppchen (domain/wochen_serie.py, ADR 0004, Ergaenzung
09.12.2026): Eine Woche zaehlt mit mindestens einem Haeppchen; je Kalendermonat ueberbrueckt
eine Pause eine fehlende Woche; danach beginnt die Zahl neu, der Rekord bleibt; die laufende
Woche gilt nie als verpasst.
"""

from datetime import date, timedelta

import pytest

from domain.wochen_serie import WOCHEN_GEZEIGT, serie_berechnen

pytestmark = [pytest.mark.unit]

# Montag, 07.12.2026; die Wochen davor: 30.11., 23.11., 16.11., 09.11., 02.11., 26.10. ...
DIESE = date(2026, 12, 7)


def montag(vorher: int) -> date:
    """Der Montag ``vorher`` Wochen vor dieser Woche."""
    return DIESE - timedelta(weeks=vorher)


def test_ohne_zeilen_keine_serie():
    s = serie_berechnen([], DIESE)
    assert (s.zahl, s.rekord, s.pause_genutzt) == (0, 0, False)
    # Wochen vor dem ersten Haeppchen zeigen keine Punkte: niemand hat da etwas verpasst
    assert s.wochen == ["offen"]


def test_wochen_vor_dem_ersten_haeppchen_fehlen_in_der_anzeige():
    s = serie_berechnen([montag(2), montag(1)], DIESE)
    assert s.wochen == ["ja", "ja", "offen"]
    s = serie_berechnen([montag(12), DIESE], DIESE)
    assert len(s.wochen) == WOCHEN_GEZEIGT


def test_laufende_woche_zaehlt_erst_wenn_gespielt():
    # Drei Wochen in Folge bis letzte Woche, diese noch offen: 3, nicht verpasst
    s = serie_berechnen([montag(3), montag(2), montag(1)], DIESE)
    assert (s.zahl, s.rekord) == (3, 3)
    assert s.wochen[-1] == "offen"
    s = serie_berechnen([montag(3), montag(2), montag(1), DIESE], DIESE)
    assert (s.zahl, s.rekord) == (4, 4)
    assert s.wochen[-4:] == ["ja", "ja", "ja", "ja"]


def test_mehrere_haeppchen_einer_woche_zaehlen_einmal():
    s = serie_berechnen([DIESE, DIESE, DIESE], DIESE)
    assert (s.zahl, s.rekord) == (1, 1)


def test_eine_pause_je_monat_ueberbrueckt():
    # 16.11. gespielt, 23.11. fehlt (Pause im November), 30.11. und 07.12. gespielt
    s = serie_berechnen([montag(3), montag(1), DIESE], DIESE)
    assert s.zahl == 3
    assert s.wochen[-4:] == ["ja", "pause", "ja", "ja"]
    # Die Pause liegt im November, diese Woche im Dezember: hier nicht „genutzt“
    assert s.pause_genutzt is False


def test_zweite_fehlende_woche_im_selben_monat_beginnt_neu_rekord_bleibt():
    # 02.11., 09.11. gespielt; 16.11. fehlt (Pause), 23.11. fehlt (keine Pause mehr)
    s = serie_berechnen([montag(5), montag(4), montag(1)], DIESE)
    assert s.zahl == 1
    assert s.rekord == 2
    assert s.wochen[-6:] == ["ja", "ja", "pause", "nein", "ja", "offen"]


def test_pausen_in_zwei_monaten():
    # Pause im Oktober (26.10.) und im November (23.11.), dazwischen gespielt
    zeilen = [montag(7), montag(5), montag(4), montag(3), montag(1), DIESE]
    s = serie_berechnen(zeilen, DIESE)
    assert s.wochen[-8:] == ["ja", "pause", "ja", "ja", "ja", "pause", "ja", "ja"]
    assert s.zahl == 6


def test_monat_der_pause_ist_der_des_montags():
    # Die Woche ab Montag 30.11. gehoert zum November. 16.11. fehlt (November-Pause), 30.11.
    # fehlt ebenfalls: keine zweite Pause im November, die Serie beginnt neu.
    s = serie_berechnen([montag(4), montag(2), DIESE], DIESE)
    assert s.wochen[-5:] == ["ja", "pause", "ja", "nein", "ja"]
    assert (s.zahl, s.rekord) == (1, 2)


def test_pause_genutzt_im_monat_dieser_woche():
    # Dezember-Woche fehlt? Die laufende nie. Mit einer Dezember-Woche als Pause:
    diese = date(2026, 12, 21)
    zeilen = [date(2026, 11, 30), date(2026, 12, 7), diese]  # 14.12. fehlt
    s = serie_berechnen(zeilen, diese)
    assert s.wochen[-4:] == ["ja", "ja", "pause", "ja"]
    assert s.pause_genutzt is True
    assert s.zahl == 3


def test_nach_abbruch_verbraucht_warten_keine_pause():
    # 05.10. gespielt, dann lange nichts: Abbruch im Oktober; im November wieder gespielt
    # (16.11.), 23.11. fehlt: die November-Pause steht noch zur Verfuegung
    zeilen = [date(2026, 10, 5), date(2026, 11, 16), date(2026, 11, 30)]
    s = serie_berechnen(zeilen, DIESE)
    assert s.wochen[-4:] == ["ja", "pause", "ja", "offen"]
    assert (s.zahl, s.rekord) == (2, 2)


def test_neue_serie_nach_langer_pause():
    s = serie_berechnen([montag(20), montag(19), montag(18), montag(17)], DIESE)
    assert s.zahl == 0
    assert s.rekord == 4
    assert s.pause_genutzt is False


def test_zeilen_aus_der_zukunft_zaehlen_nicht():
    s = serie_berechnen([DIESE + timedelta(weeks=1)], DIESE)
    assert (s.zahl, s.rekord) == (0, 0)


def test_tag_statt_montag_wird_auf_den_montag_gelegt():
    # Robust gegen einen Mittwoch in den Zeilen: zaehlt fuer seine Woche
    s = serie_berechnen([DIESE + timedelta(days=2)], DIESE)
    assert s.zahl == 1


def test_zwei_fehlende_wochen_ueber_die_monatsgrenze_beginnen_neu():
    # Review 09.12.: gespielt 12.10. und 19.10., nichts am 26.10. (Oktober) und 02.11.
    # (November), dann 09.11. Direkt nach einer Pause gibt es keine zweite.
    tage = [date(2026, 10, 12), date(2026, 10, 19), date(2026, 11, 9)]
    s = serie_berechnen(tage, date(2026, 11, 9))
    assert s.wochen[-5:] == ["ja", "ja", "pause", "nein", "ja"]
    assert (s.zahl, s.rekord) == (1, 2)


def test_jahreswechsel():
    # Dezember-Pause am 21.12., 28.12. fehlt auch: neu; Januar-Pause dann wieder frei
    tage = [date(2026, 12, 7), date(2026, 12, 14), date(2027, 1, 4), date(2027, 1, 11)]
    s = serie_berechnen(tage, date(2027, 1, 18))
    assert s.wochen[-7:] == ["ja", "ja", "pause", "nein", "ja", "ja", "offen"]
    assert (s.zahl, s.rekord) == (2, 2)
    tage = [date(2026, 12, 21), date(2027, 1, 4)]
    s = serie_berechnen(tage, date(2027, 1, 11))
    assert s.wochen[-4:] == ["ja", "pause", "ja", "offen"]
    assert s.zahl == 2


def test_400_tage_grenze_die_serie_reicht_nur_so_weit_wie_die_zeilen():
    # Die Zeilen gehen nach 400 Tagen: Was davor lag, zaehlt nicht mehr mit (GLOSSARY)
    behalten = [DIESE - timedelta(weeks=w) for w in range(0, 57)]
    s = serie_berechnen(behalten, DIESE)
    assert (s.zahl, s.rekord) == (57, 57)
