"""Die Rechnung der Güte (#427, domain/guete.py)."""

import pytest

from domain.guete import Guetegewichte, guete_berechnen

pytestmark = pytest.mark.unit

GEWICHTE = Guetegewichte(stimmen_ab=3, stimmen_gewicht_max=0.6, stimmen_halbwert=5)


def test_ohne_kriterien_und_ohne_stimmen_neu():
    guete = guete_berechnen(None, 0, 0, GEWICHTE)
    assert guete.wert is None
    assert guete.stimmen_zaehlen is False


def test_ohne_stimmen_gilt_der_kriterienanteil():
    assert guete_berechnen(7, 0, 0, GEWICHTE).wert == 7


def test_ohne_stimmen_hoechstens_acht():
    # Entscheidung Maintainer 22.12.2026: Mehr als 8 geben nur die Stimmen anderer.
    assert [guete_berechnen(k, 0, 0, GEWICHTE).wert for k in (8, 9, 10)] == [8, 8, 8]
    assert guete_berechnen(10, 2, 0, GEWICHTE).wert == 8


def test_gute_stimmen_heben_ueber_acht():
    assert guete_berechnen(10, 5, 0, GEWICHTE).wert == 10


def test_mit_stimmen_mischt_der_ungedeckelte_kriterienanteil():
    # Gedeckelt (8) blieben es auch mit sehr vielen Stimmen höchstens 9.
    assert guete_berechnen(10, 10_000, 0, GEWICHTE).wert == 10


@pytest.mark.parametrize("kriterien", range(1, 11))
@pytest.mark.parametrize("hilfreich, nicht", [(1, 2), (0, 3), (3, 3), (40, 60)])
def test_nicht_ueberwiegend_hilfreiche_stimmen_heben_nie(kriterien, hilfreich, nicht):
    ohne = guete_berechnen(kriterien, 0, 0, GEWICHTE).wert
    assert guete_berechnen(kriterien, hilfreich, nicht, GEWICHTE).wert <= ohne


def test_unter_der_mindestzahl_aendert_eine_stimme_nichts():
    # M5: Aus der Güte darf sich keine einzelne Stimme ablesen lassen.
    for hilfreich, nicht in [(1, 0), (0, 1), (2, 0), (1, 1), (0, 2)]:
        guete = guete_berechnen(6, hilfreich, nicht, GEWICHTE)
        assert guete.wert == 6
        assert guete.stimmen_zaehlen is False


def test_ab_der_mindestzahl_zaehlen_stimmen():
    guete = guete_berechnen(6, 10, 0, GEWICHTE)
    assert guete.stimmen_zaehlen is True
    assert guete.wert > 6


def test_ablehnung_senkt_aber_nie_unter_eins():
    assert guete_berechnen(6, 0, 20, GEWICHTE).wert < 6
    assert guete_berechnen(1, 0, 1000, GEWICHTE).wert == 1


def test_stimmen_tragen_hoechstens_ihre_obergrenze():
    # Viele Zustimmungen heben einen schwachen Text nicht ganz nach oben.
    assert guete_berechnen(1, 10_000, 0, GEWICHTE).wert <= 7


def test_ohne_kriterienanteil_zaehlen_die_stimmen_allein():
    assert guete_berechnen(None, 3, 0, GEWICHTE).wert == 10
    assert guete_berechnen(None, 2, 0, GEWICHTE).wert is None


def test_kleine_verbesserung_hebt_die_guete_auch_mit_stimmen():
    # Verneinung am Anfang entfernt: Kriterienanteil 5 -> 8 (Gewicht 3).
    vorher = guete_berechnen(5, 4, 1, GEWICHTE).wert
    nachher = guete_berechnen(8, 4, 1, GEWICHTE).wert
    assert nachher - vorher >= 2


@pytest.mark.parametrize("kriterien", range(1, 11))
def test_bleibt_zwischen_eins_und_zehn(kriterien):
    for hilfreich, nicht in [(0, 0), (3, 0), (0, 3), (50, 50), (500, 0)]:
        assert 1 <= guete_berechnen(kriterien, hilfreich, nicht, GEWICHTE).wert <= 10


@pytest.mark.parametrize("kriterien", range(1, 11))
def test_eine_hilfreiche_stimme_mehr_senkt_nie(kriterien):
    for hilfreich in range(30):
        for nicht in range(30):
            if hilfreich + nicht < GEWICHTE.stimmen_ab:
                continue
            vorher = guete_berechnen(kriterien, hilfreich, nicht, GEWICHTE).wert
            # Eine dazu, und eine von „nicht hilfreich“ umgestimmt
            assert (
                guete_berechnen(kriterien, hilfreich + 1, nicht, GEWICHTE).wert
                >= vorher
            )
            if nicht:
                assert (
                    guete_berechnen(kriterien, hilfreich + 1, nicht - 1, GEWICHTE).wert
                    >= vorher
                )


@pytest.mark.parametrize(
    "kriterien, gleichstand, eine_mehr", [(1, 1, 3), (5, 5, 5), (8, 7, 7), (10, 7, 9)]
)
def test_kippt_erst_ueber_dem_gleichstand(kriterien, gleichstand, eine_mehr):
    assert guete_berechnen(kriterien, 3, 3, GEWICHTE).wert == gleichstand
    assert guete_berechnen(kriterien, 4, 3, GEWICHTE).wert == eine_mehr
