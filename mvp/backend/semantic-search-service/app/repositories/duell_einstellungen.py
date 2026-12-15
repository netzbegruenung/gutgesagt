"""
Duell der Woche: was ein Admin je Team festhaelt (team_duell_einstellungen) und wie es
ueber Saisons gilt (ADR 0004, Ergaenzung 10.12.2026; Glossar "Duell der Woche").

Ein Team ist (Name, Saison). Hat es in seiner Saison keine eigene Zeile, gilt die Zeile
desselben Namens aus der juengsten frueheren Saison, die eine hat (frueher nach dem
Beginn in der Tabelle saisons). So traegt sich ein Widerspruch der Gruppenleitung in
spaetere Saisons weiter, und eine spaetere eigene Zeile (etwa Haekchen wieder aus) gilt
ab dann auch fuer die Saisons danach. Saisons ohne Zeile in saisons erben nicht und
vererben nicht.

Nur Funktionen auf einer offenen Session: TeamRepository (Admin-Seite, Umbenennen) und
TeamDuellRepository (Paaren, Stand) lesen dieselbe Regel.
"""

from dataclasses import dataclass
from datetime import date
from typing import Dict, Iterable, Optional, Set

from sqlalchemy import select
from sqlalchemy.dialects.postgresql import insert as pg_insert

from infrastructure.database.models import (
    EinladungZeile,
    SaisonZeile,
    TeamDuellEinstellungZeile,
    TeamMitgliedschaftZeile,
)


@dataclass(frozen=True)
class DuellEinstellung:
    """Was ein Admin je Team zum Duell festhaelt (team_duell_einstellungen)."""

    nicht_im_duell: bool = False
    # Tag, an dem die einmalige Info an die Gruppenleitung verschickt ist
    info_am: Optional[date] = None


JeSaison = Dict[str, DuellEinstellung]


def beginne(session) -> Dict[str, date]:
    """Saisonname -> erster Tag."""
    return dict(session.execute(select(SaisonZeile.name, SaisonZeile.beginn)).all())


def zeilen(session, namen: Optional[Iterable[str]] = None) -> Dict[str, JeSaison]:
    """Name -> Saison -> eigene Zeile; ohne ``namen`` alle."""
    e = TeamDuellEinstellungZeile
    abfrage = select(e.team_name, e.saison, e.nicht_im_duell, e.info_am)
    if namen is not None:
        abfrage = abfrage.where(e.team_name.in_(list(set(namen))))
    ergebnis: Dict[str, JeSaison] = {}
    for n, s, aus, am in session.execute(abfrage).all():
        ergebnis.setdefault(n, {})[s] = DuellEinstellung(bool(aus), am)
    return ergebnis


def wirksam(
    je_saison: JeSaison, saison: str, beginn_je: Dict[str, date]
) -> Optional[DuellEinstellung]:
    """
    Die eigene Zeile der Saison; sonst die der juengsten frueheren Saison mit Zeile.
    None ohne beides.
    """
    if saison in je_saison:
        return je_saison[saison]
    beginn = beginn_je.get(saison)
    if beginn is None:
        return None
    frueher = [
        (beginn_je[s], e)
        for s, e in je_saison.items()
        if s in beginn_je and beginn_je[s] < beginn
    ]
    if not frueher:
        return None
    return max(frueher, key=lambda paar: paar[0])[1]


def nicht_im_duell(session, saison: str) -> Set[str]:
    """Die Namen, fuer die in der Saison "nicht ins Duell" gilt (eigen oder geerbt)."""
    beginn_je = beginne(session)
    return {
        name
        for name, je_saison in zeilen(session).items()
        if (e := wirksam(je_saison, saison, beginn_je)) is not None and e.nicht_im_duell
    }


def team_saisons(session, name: str) -> Set[str]:
    """Die Saisons, in denen es ein Team dieses Namens gibt (Teamlink oder Mitglied)."""
    links = session.execute(
        select(EinladungZeile.team_saison).where(
            EinladungZeile.team_name == name, EinladungZeile.team_saison.is_not(None)
        )
    ).scalars()
    mitglieder = session.execute(
        select(TeamMitgliedschaftZeile.saison).where(
            TeamMitgliedschaftZeile.team_name == name
        )
    ).scalars()
    return set(links) | set(mitglieder)


def festschreiben(session, name: str) -> None:
    """
    Vor Umbenennen oder Loeschen eines Teams dieses Namens: In jeder Saison mit einem
    Team des Namens, die ihre Einstellung nur erbt, wird sie zur eigenen Zeile. Sonst
    verloere ein umbenanntes Team das geerbte Haekchen, oder spaetere Saisons verloeren
    es, wenn die Zeile der frueheren Saison mit dem Team geht.
    """
    je_saison = zeilen(session, [name]).get(name, {})
    if not je_saison:
        return
    beginn_je = beginne(session)
    for saison in team_saisons(session, name) - set(je_saison):
        e = wirksam(je_saison, saison, beginn_je)
        if e is None:
            continue
        session.execute(
            pg_insert(TeamDuellEinstellungZeile)
            .values(
                team_name=name,
                saison=saison,
                nicht_im_duell=e.nicht_im_duell,
                info_am=e.info_am,
            )
            .on_conflict_do_nothing()
        )
