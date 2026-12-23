"""
Einstiegs-Auswertung „Wie weit kommen Leute?“ (GLOSSARY.md "Einstiegs-Auswertung"),
Vorgaben Jura 23.12.2026. Nur gerundete Summen fuer Admins, beim Abruf gerechnet,
nichts gespeichert, keine Kennung in Antwort oder Log.

- Eintrittswoche (Montag, Europe/Berlin): die erste Zustimmung zu den
  Nutzungsbedingungen. Nur abgeschlossene Wochen, die nach dem Einschalten des Schalters
  beginnen; rueckwirkend wird nichts ausgewertet.
- Es zaehlen nicht: Startkonten, Widerspruch (auswertung_widerspruch), Konten, deren
  juengste Art.-9-Einwilligung widerrufen ist, und Konten mit Einwilligung, Beitrag,
  Einwurf, Satz, "ohne Einwilligung weiter" oder geuebtem Haeppchen (Woche) vor der
  ersten Zustimmung.
- Die Stufen, die Beitraege auswerten (beigetragen, an verschiedenen Tagen, Woche 3
  oder 4, Median), zaehlen nur Konten mit dem Wortlaut ``AUSWERTUNG_WORTLAUT``, und
  nur, was nach dieser Einwilligung liegt.
- Median erst, wenn die gerundete Zahl der Beitragenden mindestens ``MEDIAN_AB`` ist.
- Eine Zeile erst ab ``MINDESTENS`` Konten, sonst mit der folgenden Woche zusammen.
  Jede Zahl auf 5 gerundet, unter 5 ohne Zahl. Keine Quoten, keine Differenzen.
"""

import asyncio
from dataclasses import dataclass, field
from datetime import date, datetime, time, timedelta
from typing import Awaitable, Callable, Iterable, List, Optional, Tuple
from zoneinfo import ZoneInfo

from domain.art9_einwilligung import AUSWERTUNG_WORTLAUT
from repositories.einstiegs_auswertung_repository import Zeitpunkte

SCHALTER = "mehr_auswertung"
MINDESTENS = 10
# Gemessen an der angezeigten, gerundeten Zahl
MEDIAN_AB = 15
BERLIN = ZoneInfo("Europe/Berlin")


@dataclass
class Konto:
    woche: date
    zugestimmt: date
    eingewilligt: bool
    neuer_wortlaut: bool
    tage: List[date] = field(default_factory=list)
    geuebt: Iterable[date] = ()


@dataclass(frozen=True)
class Einstiegszeile:
    von: date
    bis: date
    # None: unter 5
    zugestimmt: Optional[int]
    eingewilligt: Optional[int]
    beigetragen: Optional[int]
    mehrtaegig: Optional[int]
    wieder: Optional[int]
    # "Woche 3 oder 4" ist noch nicht fuer alle vorbei
    wieder_offen: bool
    median_tage: Optional[int]


def gerundet(zahl: int) -> Optional[int]:
    """Kaufmaennisch auf das naechste Vielfache von 5; 0 bis 4: None."""
    return None if zahl < 5 else (zahl + 2) // 5 * 5


def _berlin(zeit: datetime) -> date:
    return zeit.astimezone(BERLIN).date()


def _montag(tag: date) -> date:
    return tag - timedelta(days=tag.weekday())


def konten(daten: Zeitpunkte, beitraege: Iterable[Tuple[str, datetime]]) -> List[Konto]:
    """Aus den Zeitpunkten die Konten, die zaehlen."""
    eintraege = {k: list(v) for k, v in daten.eintraege.items()}
    for kennung, zeit in beitraege:
        eintraege.setdefault(kennung, []).append(zeit)
    ergebnis = []
    for kennung, erste in daten.zugestimmt.items():
        if kennung in daten.widerspruch:
            continue
        zeilen_art9 = daten.art9.get(kennung, [])
        juengste = max(zeilen_art9, key=lambda z: z[1], default=None)
        if juengste is not None and juengste[2] is not None:
            continue
        eigene = eintraege.get(kennung, [])
        # Konto aus der Zeit davor: etwas vor der ersten Zustimmung.
        woche = _montag(_berlin(erste))
        ohne = daten.ohne.get(kennung)
        if (
            any(z[1] < erste for z in zeilen_art9)
            or any(z < erste for z in eigene)
            or (ohne is not None and ohne < erste)
            or any(w < woche for w in daten.geuebt.get(kennung, ()))
        ):
            continue
        neuer_wortlaut = juengste is not None and juengste[0] == AUSWERTUNG_WORTLAUT
        geuebt = daten.geuebt.get(kennung, ())
        if neuer_wortlaut:
            # Erst ab der Einwilligung, die diese Zahlen nennt
            eigene = [z for z in eigene if z >= juengste[1]]
            ab_woche = _montag(_berlin(juengste[1]))
            geuebt = {w for w in geuebt if w >= ab_woche}
        ergebnis.append(
            Konto(
                woche=woche,
                zugestimmt=_berlin(erste),
                eingewilligt=juengste is not None,
                neuer_wortlaut=neuer_wortlaut,
                tage=sorted({_berlin(z) for z in eigene}),
                geuebt=geuebt,
            )
        )
    return ergebnis


def _wieder(k: Konto) -> bool:
    ab, bis = k.woche + timedelta(days=14), k.woche + timedelta(days=28)
    return any(ab <= t < bis for t in k.tage) or any(ab <= w < bis for w in k.geuebt)


def _median(werte: List[int]) -> int:
    werte = sorted(werte)
    mitte = len(werte) // 2
    if len(werte) % 2:
        return werte[mitte]
    return (werte[mitte - 1] + werte[mitte] + 1) // 2


def _zeile(wochen: List[date], gruppe: List[Konto], heute: date) -> Einstiegszeile:
    neu = [k for k in gruppe if k.neuer_wortlaut]
    beigetragen = [k for k in neu if k.tage]
    offen = heute < wochen[-1] + timedelta(days=28)
    return Einstiegszeile(
        von=wochen[0],
        bis=wochen[-1] + timedelta(days=6),
        zugestimmt=gerundet(len(gruppe)),
        eingewilligt=gerundet(sum(k.eingewilligt for k in gruppe)),
        beigetragen=gerundet(len(beigetragen)),
        mehrtaegig=gerundet(sum(len(k.tage) > 1 for k in neu)),
        wieder=None if offen else gerundet(sum(_wieder(k) for k in neu)),
        wieder_offen=offen,
        median_tage=(
            _median([(k.tage[0] - k.zugestimmt).days for k in beigetragen])
            if (gerundet(len(beigetragen)) or 0) >= MEDIAN_AB
            else None
        ),
    )


def erste_woche(eingeschaltet: date) -> date:
    """Der erste Montag nach dem Tag des Einschaltens."""
    return _montag(eingeschaltet) + timedelta(weeks=1)


def zeilen(alle: List[Konto], ab: date, heute: date) -> List[Einstiegszeile]:
    """Abgeschlossene Wochen ab ``ab``, die juengste zuerst; zu kleine zusammengefasst."""
    ergebnis: List[Einstiegszeile] = []
    wochen: List[date] = []
    gruppe: List[Konto] = []
    montag = ab
    while montag + timedelta(weeks=1) <= heute:
        wochen.append(montag)
        gruppe += [k for k in alle if k.woche == montag]
        if len(gruppe) >= MINDESTENS:
            ergebnis.append(_zeile(wochen, gruppe, heute))
            wochen, gruppe = [], []
        montag += timedelta(weeks=1)
    return ergebnis[::-1]


class EinstiegsAuswertungService:
    def __init__(
        self,
        zeitpunkte: Callable[[datetime, List[str]], Zeitpunkte],
        beitraege: Callable[[List[str]], Awaitable[List[Tuple[str, datetime]]]],
        eingeschaltet_am: Callable[[str], Optional[datetime]],
        startkonten: Iterable[str] = (),
    ):
        self._zeitpunkte = zeitpunkte
        self._beitraege = beitraege
        self._eingeschaltet_am = eingeschaltet_am
        self._startkonten = sorted(startkonten)

    async def auswerten(
        self, heute: Optional[date] = None
    ) -> Tuple[Optional[date], List[Einstiegszeile]]:
        """(erster ausgewerteter Montag, Zeilen)."""
        heute = heute or datetime.now(BERLIN).date()
        eingeschaltet = await asyncio.to_thread(self._eingeschaltet_am, SCHALTER)
        if eingeschaltet is None:
            return None, []
        ab = erste_woche(_berlin(eingeschaltet))
        daten = await asyncio.to_thread(
            self._zeitpunkte,
            datetime.combine(ab, time.min, tzinfo=BERLIN),
            self._startkonten,
        )
        beitraege = await self._beitraege(sorted(daten.zugestimmt))
        return ab, zeilen(konten(daten, beitraege), ab, heute)
