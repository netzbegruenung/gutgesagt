"""
Antwortteil ``punkteflug`` der Punkte-Aktionen (Schalter ``punkteflug``, domain/level.py).

Haeppchen, Stimme und Beitrag liefern ihn mit, wenn der Schalter wirkt und die Person
Punkte sammelt; sonst fehlt er (null). Aus ``level_vorher`` und ``level`` sieht das
Frontend einen Level-up und feiert ihn genau einmal, ohne etwas zu speichern.
"""

from typing import Optional

from pydantic import BaseModel

from domain.level import Levelstand, Punkteflug


class PunkteflugResponse(BaseModel):
    # Mit dieser Aktion neu dazu (0: nichts dazu, dann fliegt nichts)
    punkte_dazu: int
    level_vorher: int
    level: int
    # Punkte seit Beginn des Levels und Spanne bis zum naechsten
    level_punkte: int
    level_spanne: int

    @classmethod
    def aus(cls, flug: Punkteflug) -> "PunkteflugResponse":
        return cls(
            punkte_dazu=flug.punkte_dazu,
            level_vorher=flug.level_vorher,
            **levelfelder(flug.stand),
        )


def flug_antwort(flug: Optional[Punkteflug]) -> Optional[PunkteflugResponse]:
    return PunkteflugResponse.aus(flug) if flug is not None else None


def levelfelder(stand: Levelstand) -> dict:
    """Die Level-Felder, wie sie auch ``GET /users/me/punkte`` traegt."""
    return {
        "level": stand.level,
        "level_punkte": stand.im_level,
        "level_spanne": stand.spanne,
    }
