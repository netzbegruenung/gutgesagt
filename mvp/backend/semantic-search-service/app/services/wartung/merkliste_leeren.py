"""
Merklisten leeren, wenn der Schalter ``merkliste`` laenger als drei Monate aus ist
(docs/LOESCHKONZEPT.md, Jura 09.12.2026). Bei einem kurzen Aus bleiben die Eintraege.
Der Admin ruft es von Hand auf (mvp/scripts/manual/merkliste_leeren.py); solange der
Schalter wirkt, schreibt es nichts.
"""

from dataclasses import dataclass


@dataclass(frozen=True)
class Bericht:
    eintraege: int
    geloescht: int
    # True: Schalter wirkt, nichts geloescht
    schalter_an: bool


def merkliste_leeren(repository, schalter_an: bool, ausfuehren: bool) -> Bericht:
    """Zaehlen, mit ``ausfuehren`` und ausgeschaltetem Schalter alle Eintraege loeschen."""
    eintraege = repository.anzahl()
    if schalter_an or not ausfuehren:
        return Bericht(eintraege, 0, schalter_an)
    return Bericht(eintraege, repository.alle_loeschen(), False)
