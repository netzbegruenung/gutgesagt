"""
Zwei Bereiche des Admin-Dashboards der Bilanz, die die vorhandenen Endpunkte nicht
liefern (die uebrigen rechnet das Frontend aus /bilanz, /bilanz/tage, /gepostet und
/suchen-ohne-treffer):

- **Was bringt welcher Link?** Je Einladung Einloesungen und Plaetze, dazu bei
  Teamlinks die Eintritte ins Team je Tag. Welche Einladung genutzt wurde, steht
  nirgends: Der Verlauf gilt fuer das Team, also fuer alle Links desselben Teams.
- **Kommen Leute wieder?** Verschiedene Personen je Woche, die ein Kontern-Haeppchen
  geuebt haben, und wie viele davon in mindestens zwei Wochen des Zeitraums. Gezaehlt
  werden nur Konten mit Punkten (haeppchen_geuebt entsteht erst ab Spielgefuehl "Nur
  fuer mich"); Wochen beginnen montags in Europe/Berlin wie bei den Haeppchen.
  Vergroebert wie die Teamzahlen der Haeppchen (DSFA-Nachtrag Spielgefuehl, V28): nur
  abgeschlossene Wochen, die laufende fehlt, und Werte unter SCHWELLE erscheinen nur als
  "unter der Schwelle", ohne Zahl. Kleine genaue Zahlen je Woche koennten sonst auf
  Einzelne verweisen. Ohne wirksame Haeppchen-Punkte fragt der Dienst nichts ab.

Nur Summen, keine Kennungen; nichts wird neu gespeichert.
"""

from dataclasses import dataclass
from datetime import date, timedelta
from typing import Callable, Dict, Iterable, List, Optional, Protocol, Tuple

from services.einladung_service import Einladung, EinladungZustand
from services.haeppchen_service import heute_berlin, montag
from utils.utc_tag import heute_utc

# Ab so vielen Konten erscheint eine Zahl (wie die Teamzahlen der Haeppchen, V28).
SCHWELLE = 5


@dataclass(frozen=True)
class TeamlinkZeile:
    name: str
    ist_team: bool
    einloesungen: int
    plaetze: int
    aktiv: bool
    # Eintritte ins Team je Tag, aeltester zuerst; bei reinen Kontolinks None
    eintritte: Optional[List[int]]


@dataclass(frozen=True)
class HaeppchenWoche:
    woche: date
    # None, wenn unter_schwelle
    personen: Optional[int]
    unter_schwelle: bool


@dataclass(frozen=True)
class HaeppchenWiederkehr:
    wochen: int
    # False: Haeppchen-Punkte sind aus, es gibt nichts zu zaehlen
    aktiv: bool
    woechentlich: List[HaeppchenWoche]
    mehrfach: Optional[int]
    mehrfach_unter_schwelle: bool


def vergroebern(wert: int) -> Tuple[Optional[int], bool]:
    """(Zahl, unter_schwelle): unter SCHWELLE keine Zahl."""
    return (None, True) if wert < SCHWELLE else (wert, False)


class _Einladungen(Protocol):
    def alle(self) -> List[Einladung]: ...


class _Summen(Protocol):
    def eintritte_je_team_und_tag(
        self, erster: date, letzter: date
    ) -> Dict[Tuple[str, str], Dict[date, int]]: ...

    def haeppchen_personen_je_woche(
        self, erste: date, letzte: date
    ) -> Dict[date, int]: ...

    def haeppchen_mehrfach(self, erste: date, letzte: date) -> int: ...


def teamlinks(
    einladungen: Iterable[Einladung],
    eintritte: Dict[Tuple[str, str], Dict[date, int]],
    heute: date,
    tage: int,
) -> List[TeamlinkZeile]:
    """Aktive Links zuerst, dann nach Einloesungen.

    Inaktive (abgeschaltet, abgelaufen, aufgebraucht) bleiben nur, wenn ihr Team im
    Zeitraum Eintritte hatte; sonst fallen sie weg, reine Kontolinks also immer.
    """
    erster = heute - timedelta(days=tage - 1)
    tage_liste = [erster + timedelta(days=i) for i in range(tage)]
    zeilen = []
    for e in einladungen:
        aktiv = e.zustand(heute) == EinladungZustand.AKTIV
        verlauf = None
        if e.team_name and e.team_saison:
            je_tag = eintritte.get((e.team_name, e.team_saison), {})
            verlauf = [je_tag.get(t, 0) for t in tage_liste]
        if not aktiv and not any(verlauf or []):
            continue
        zeilen.append(
            TeamlinkZeile(
                name=e.team_name or e.notiz,
                ist_team=bool(e.team_name),
                einloesungen=e.einloesungen,
                plaetze=e.erlaubte_einloesungen,
                aktiv=aktiv,
                eintritte=verlauf,
            )
        )
    zeilen.sort(key=lambda z: (not z.aktiv, -z.einloesungen, z.name))
    return zeilen


def haeppchen_wiederkehr(
    personen_je_woche: Dict[date, int],
    mehrfach: int,
    letzte_volle_woche: date,
    wochen: int,
) -> HaeppchenWiederkehr:
    """Die ``wochen`` abgeschlossenen Wochen bis ``letzte_volle_woche``, aelteste zuerst."""
    erste = letzte_volle_woche - timedelta(weeks=wochen - 1)
    woechentlich = []
    for w in (erste + timedelta(weeks=i) for i in range(wochen)):
        personen, unter = vergroebern(personen_je_woche.get(w, 0))
        woechentlich.append(
            HaeppchenWoche(woche=w, personen=personen, unter_schwelle=unter)
        )
    mehrfach_zahl, mehrfach_unter = vergroebern(mehrfach)
    return HaeppchenWiederkehr(
        wochen=wochen,
        aktiv=True,
        woechentlich=woechentlich,
        mehrfach=mehrfach_zahl,
        mehrfach_unter_schwelle=mehrfach_unter,
    )


class DashboardService:
    def __init__(
        self,
        einladungen: _Einladungen,
        summen: _Summen,
        haeppchen_wirksam: Callable[[], bool] = lambda: True,
    ):
        self._einladungen = einladungen
        self._summen = summen
        self._haeppchen_wirksam = haeppchen_wirksam

    def teamlinks(self, tage: int, heute: Optional[date] = None) -> List[TeamlinkZeile]:
        heute = heute or heute_utc()
        erster = heute - timedelta(days=tage - 1)
        return teamlinks(
            self._einladungen.alle(),
            self._summen.eintritte_je_team_und_tag(erster, heute),
            heute=heute,
            tage=tage,
        )

    def haeppchen_wiederkehr(
        self, wochen: int, heute: Optional[date] = None
    ) -> HaeppchenWiederkehr:
        if not self._haeppchen_wirksam():
            return HaeppchenWiederkehr(
                wochen=wochen,
                aktiv=False,
                woechentlich=[],
                mehrfach=None,
                mehrfach_unter_schwelle=False,
            )
        # Nur abgeschlossene Wochen: die laufende fehlt.
        letzte = montag(heute or heute_berlin()) - timedelta(weeks=1)
        erste = letzte - timedelta(weeks=wochen - 1)
        return haeppchen_wiederkehr(
            self._summen.haeppchen_personen_je_woche(erste, letzte),
            self._summen.haeppchen_mehrfach(erste, letzte),
            letzte_volle_woche=letzte,
            wochen=wochen,
        )
