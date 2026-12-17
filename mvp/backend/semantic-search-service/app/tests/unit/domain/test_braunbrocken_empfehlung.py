"""Die Regel hinter "Empfohlen" am Braunbrocken (domain/braunbrocken_empfehlung.py)."""

import pytest

from domain.braunbrocken_empfehlung import (
    GRUND,
    UEBERTOENEN_AB,
    Empfehlung,
    Empfehlungsquelle,
    FundFuerEmpfehlung,
    RegelEmpfehlung,
    standard_quelle,
)
from domain.models.einwurf import BraunbrockenWeg

pytestmark = pytest.mark.unit

REGEL = RegelEmpfehlung()
BEHAUPTUNG = "Wärmepumpen funktionieren in alten Häusern grundsätzlich nicht."


def _weg(text, antworten=None):
    return REGEL.empfehlen(FundFuerEmpfehlung(text, antworten)).weg


def test_drohung_geht_vor_allem():
    assert (
        _weg("Dich sollte man umbringen, du Arschloch", 5) == BraunbrockenWeg.ANZEIGEN
    )


def test_wir_wissen_wo_du_wohnst_ist_drohung():
    assert _weg("Wir wissen, wo du wohnst. Pass auf.") == BraunbrockenWeg.ANZEIGEN


def test_beleidigung_melden():
    assert _weg("Was für ein Vollidiot schreibt sowas", 5) == BraunbrockenWeg.MELDEN


def test_wortanfang_nicht_mitten_im_wort():
    # "spast" und "hure" nur am Wortanfang: "Spaß" und "Abitur ehrlich" bleiben harmlos
    assert _weg("Ganz ehrlich, Spaß macht das Abitur hier keinem", 0) == (
        BraunbrockenWeg.ANTWORTEN
    )


@pytest.mark.parametrize("text", [None, "", "lol", "Opfer!!", "haha 😂 ja"])
def test_ohne_inhalt_ignorieren(text):
    assert _weg(text, 10) == BraunbrockenWeg.IGNORIEREN


def test_genug_antworten_uebertoenen():
    assert _weg(BEHAUPTUNG, UEBERTOENEN_AB) == BraunbrockenWeg.UEBERTOENEN


@pytest.mark.parametrize("antworten", [None, 0, UEBERTOENEN_AB - 1])
def test_zu_wenige_antworten_antworten(antworten):
    assert _weg(BEHAUPTUNG, antworten) == BraunbrockenWeg.ANTWORTEN


def test_empfehlung_traegt_grund_und_quelle_regel():
    empfehlung = REGEL.empfehlen(FundFuerEmpfehlung(BEHAUPTUNG, 3))
    assert empfehlung == Empfehlung(
        BraunbrockenWeg.UEBERTOENEN, GRUND[BraunbrockenWeg.UEBERTOENEN], "regel"
    )


def test_jeder_weg_hat_einen_kurzen_grund():
    for weg in BraunbrockenWeg:
        assert weg in GRUND
        assert len(GRUND[weg].split()) <= 12


def test_naht_fuer_ein_eigenes_modell():
    class Modell:
        def empfehlen(self, fund):
            return Empfehlung(BraunbrockenWeg.MELDEN, "x", quelle="modell")

    quelle: Empfehlungsquelle = Modell()
    assert quelle.empfehlen(FundFuerEmpfehlung("egal")).quelle == "modell"
    assert isinstance(standard_quelle(), RegelEmpfehlung)
