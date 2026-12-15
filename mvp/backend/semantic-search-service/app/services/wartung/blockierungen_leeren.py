"""
Blockierungen leeren, wenn der Schalter ``blockieren`` laenger als drei Monate aus ist
(docs/LOESCHKONZEPT.md, Jura 10.12.2026: ohne Funktion kein Zweck). Bei einem kurzen Aus
bleiben die Eintraege. Wie merkliste_leeren: Der Admin ruft es von Hand auf
(mvp/scripts/manual/blockierungen_leeren.py); solange der Schalter wirkt, schreibt es
nichts.
"""

from services.wartung.merkliste_leeren import Bericht

__all__ = ["Bericht", "blockierungen_leeren"]


def blockierungen_leeren(repository, schalter_an: bool, ausfuehren: bool) -> Bericht:
    """Zaehlen, mit ``ausfuehren`` und ausgeschaltetem Schalter alle Eintraege loeschen."""
    eintraege = repository.anzahl()
    if schalter_an or not ausfuehren:
        return Bericht(eintraege, 0, schalter_an)
    return Bericht(eintraege, repository.alle_loeschen(), False)
