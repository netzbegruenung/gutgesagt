"""
Nach dem Ausbau eines Schalters setzt eine Betriebs-Konfiguration seine Variable noch eine
Weile weiter. Der Dienst muss damit starten: Settings liest nur die Variablen seiner Felder.
"""

import pytest

from core.config import Settings

pytestmark = pytest.mark.unit


@pytest.mark.parametrize(
    "variable",
    [
        "SEMANTIC_SEARCH_UEBUNG_WUNSCH_AKTIV",
        "SEMANTIC_SEARCH_START_EINFACH_AKTIV",
        "SEMANTIC_SEARCH_PUNKTEFLUG_AKTIV",
        "SEMANTIC_SEARCH_HAEPPCHEN_PUNKTE_AKTIV",
        "SEMANTIC_SEARCH_GEGENLESEN_TON_AKTIV",
        "SEMANTIC_SEARCH_GIBT_ES_NICHT",
    ],
)
@pytest.mark.parametrize("wert", ["true", "false", "kein Wahrheitswert"])
def test_unbekannte_variable_bricht_den_start_nicht(monkeypatch, variable, wert):
    monkeypatch.setenv(variable, wert)

    einstellungen = Settings()

    feld = variable.removeprefix("SEMANTIC_SEARCH_").lower()
    assert not hasattr(einstellungen, feld)
