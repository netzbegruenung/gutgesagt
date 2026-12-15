"""
Level aus den Gesamtpunkten (domain/level.py, GLOSSARY.md "Level", #564; Schalter
``punkteflug``): nur eine Darstellung der Punkte, nichts gespeichert. Die Schwellen sind
die Gesamtpunkte, ab denen Level 2, 3, ... beginnen; nach der letzten waechst jedes Level
um den letzten Abstand. Sinken die Punkte, sinkt das Level mit.
"""

import pytest

from domain.level import (
    Levelstand,
    Punkteflug,
    level_berechnen,
    punkteflug_berechnen,
    schwellen_lesen,
)

pytestmark = [pytest.mark.unit]

SCHWELLEN = (30, 80, 150)


def test_ohne_punkte_level_eins():
    assert level_berechnen(0, SCHWELLEN) == Levelstand(level=1, im_level=0, spanne=30)


def test_knapp_unter_der_schwelle_noch_im_level():
    stand = level_berechnen(29, SCHWELLEN)
    assert (stand.level, stand.im_level, stand.spanne) == (1, 29, 30)
    assert stand.bis_naechstes == 1


def test_genau_auf_der_schwelle_neues_level_von_vorn():
    assert level_berechnen(30, SCHWELLEN) == Levelstand(level=2, im_level=0, spanne=50)


def test_mitten_in_einem_hoeheren_level():
    assert level_berechnen(100, SCHWELLEN) == Levelstand(
        level=3, im_level=20, spanne=70
    )


def test_nach_der_letzten_schwelle_waechst_jedes_level_um_den_letzten_abstand():
    # Abstand der letzten beiden Schwellen: 150 - 80 = 70
    assert level_berechnen(150, SCHWELLEN) == Levelstand(level=4, im_level=0, spanne=70)
    assert level_berechnen(219, SCHWELLEN) == Levelstand(
        level=4, im_level=69, spanne=70
    )
    assert level_berechnen(220, SCHWELLEN) == Levelstand(level=5, im_level=0, spanne=70)
    assert level_berechnen(150 + 70 * 10 + 5, SCHWELLEN).level == 14


def test_eine_einzige_schwelle_wiederholt_sich():
    assert level_berechnen(25, (10,)) == Levelstand(level=3, im_level=5, spanne=10)


def test_negative_punkte_gelten_als_null():
    assert level_berechnen(-5, SCHWELLEN) == level_berechnen(0, SCHWELLEN)


def test_anteil_fuer_die_anzeige():
    assert level_berechnen(15, SCHWELLEN).anteil == pytest.approx(0.5)
    assert level_berechnen(0, SCHWELLEN).anteil == 0


@pytest.mark.parametrize("schwellen", [(), (0, 10), (10, 10), (20, 10), (-1,)])
def test_ungueltige_schwellen_werden_abgelehnt(schwellen):
    with pytest.raises(ValueError):
        level_berechnen(5, schwellen)


def test_schwellen_aus_der_konfiguration_lesen():
    assert schwellen_lesen(" 30, 80 ,150 ") == (30, 80, 150)


@pytest.mark.parametrize("text", ["", "30,,80", "30,abc", "80,30", "0,10"])
def test_kaputte_konfiguration_faellt_auf(text):
    with pytest.raises(ValueError):
        schwellen_lesen(text)


# --- Punkteflug: vorher und nachher einer Aktion ----------------------------------------


def test_flug_ohne_level_up():
    flug = punkteflug_berechnen(10, 25, SCHWELLEN)
    assert flug == Punkteflug(
        punkte_dazu=15,
        level_vorher=1,
        stand=Levelstand(level=1, im_level=25, spanne=30),
    )
    assert flug.level_up is False


def test_flug_mit_level_up():
    flug = punkteflug_berechnen(25, 40, SCHWELLEN)
    assert (flug.punkte_dazu, flug.level_vorher, flug.stand.level) == (15, 1, 2)
    assert flug.level_up is True


def test_flug_ueber_zwei_level_feiert_einmal():
    flug = punkteflug_berechnen(0, 90, SCHWELLEN)
    assert (flug.level_vorher, flug.stand.level, flug.level_up) == (1, 3, True)


def test_sinkende_punkte_kein_level_up_und_kein_minus():
    # Etwa ein gesperrter Beitrag zwischen vorher und nachher: Das Level sinkt, gefeiert
    # wird nichts, und fliegen tut nichts (punkte_dazu nie unter 0).
    flug = punkteflug_berechnen(35, 20, SCHWELLEN)
    assert (flug.punkte_dazu, flug.level_vorher, flug.stand.level) == (0, 2, 1)
    assert flug.level_up is False


def test_konfiguration_hat_gueltige_schwellen_und_lehnt_kaputte_beim_start_ab():
    from pydantic import ValidationError

    from core.config import Settings

    assert Settings().level_schwellen()[0] > 0
    with pytest.raises(ValidationError):
        Settings(punkteflug_level_schwellen="80,30")
