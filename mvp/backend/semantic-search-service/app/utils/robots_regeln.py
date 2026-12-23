"""
Regeln einer robots.txt nach RFC 9309, fuer "Herkunft pruefen" (utils/sicherer_abruf.py).

``urllib.robotparser`` kennt weder ``*`` und ``$`` im Pfad noch die laengste Regel als
Gewinner. Die Datei kommt von einem fremden Server: Muster werden ohne regulaere Ausdruecke
verglichen, und der Aufwand je Adresse ist begrenzt (``AUFWAND_HOECHSTENS``).
"""

import re
from typing import Dict, List, Tuple

# Verglichene Zeichen je Adresse, grob nach oben geschaetzt. Uebliche Dateien brauchen
# einen Bruchteil; darueber gilt die Adresse als nicht erlaubt.
AUFWAND_HOECHSTENS = 50_000_000

_NAME = re.compile(r"[A-Za-z_-]+")
_PROZENT = re.compile(r"%([0-9A-Fa-f]{2})")
_UNRESERVIERT = frozenset(
    "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-._~"
)


class _ZuAufwendig(Exception):
    pass


def _einheitlich(pfad: str) -> str:
    """Eine Schreibweise fuer Pfad und Muster: ``/%7Ea`` ist ``/~a``, ``/ä`` ``/%C3%A4``."""

    def zeichen(treffer: "re.Match[str]") -> str:
        z = chr(int(treffer.group(1), 16))
        return z if z in _UNRESERVIERT else treffer.group(0).upper()

    pfad = _PROZENT.sub(zeichen, pfad)
    if pfad.isascii():
        return pfad
    return "".join(
        z if z.isascii() else "".join(f"%{b:02X}" for b in z.encode("utf-8"))
        for z in pfad
    )


class RobotsRegeln:
    """Die Regeln, die fuer ein Werkzeug gelten; ohne passende Gruppe ist alles erlaubt."""

    def __init__(self, inhalt: bytes, werkzeug: str):
        text = inhalt.decode("utf-8-sig", errors="replace")
        # Laengste zuerst, bei gleicher Laenge Allow vor Disallow: Der erste Treffer gilt
        self._regeln: List[Tuple[str, bool]] = sorted(
            {
                (_einheitlich(muster), erlaubt)
                for muster, erlaubt in _gruppe(text, werkzeug.lower())
            },
            key=lambda r: (-len(r[0]), not r[1]),
        )

    def erlaubt(self, pfad: str) -> bool:
        """Ob ``pfad`` (mit Abfrage, wie er in der Anfrage steht) abgerufen werden darf."""
        pfad = _einheitlich(pfad or "/")
        rest = [AUFWAND_HOECHSTENS]
        try:
            for muster, erlaubt in self._regeln:
                if _passt(muster, pfad, rest):
                    return erlaubt
        except _ZuAufwendig:
            return False
        return True


def _gruppe(text: str, werkzeug: str) -> List[Tuple[str, bool]]:
    """Alle Regeln der Gruppen fuer das Werkzeug, sonst die fuer ``*``."""
    gruppen: Dict[str, List[Tuple[str, bool]]] = {}
    namen: List[str] = []
    in_regeln = False
    for zeile in text.replace("\r", "\n").split("\n"):
        feld, trenner, wert = zeile.split("#", 1)[0].partition(":")
        feld, wert = feld.strip().lower(), wert.strip()
        if not trenner:
            continue
        if feld == "user-agent":
            if in_regeln:
                namen, in_regeln = [], False
            name = _NAME.match(wert)
            if wert.startswith("*"):
                namen.append("*")
            elif name:
                namen.append(name.group(0).lower())
            # Nur die zwei Gruppen merken, die zaehlen koennen
            namen = [n for n in dict.fromkeys(namen) if n in ("*", werkzeug)]
            for n in namen:
                gruppen.setdefault(n, [])
        elif feld in ("allow", "disallow"):
            in_regeln = True
            # Ein leeres Muster ist keine Regel
            if wert:
                for n in namen:
                    gruppen[n].append((wert, feld == "allow"))
    return gruppen.get(werkzeug, gruppen.get("*", []))


def _passt(muster: str, pfad: str, rest: List[int]) -> bool:
    """
    Ob das Muster auf den Anfang des Pfads passt: ``*`` steht fuer beliebig viele Zeichen,
    ``$`` am Ende fuer das Ende. Je Teil zaehlt die frueheste Stelle, ohne Zurueckgehen.
    """
    am_ende = muster.endswith("$")
    teile = (muster[:-1] if am_ende else muster).split("*")
    if not pfad.startswith(teile[0]):
        return False
    stelle = len(teile[0])
    if len(teile) == 1:
        return not am_ende or stelle == len(pfad)
    letzter = teile.pop() if am_ende else ""
    for teil in teile[1:]:
        if not teil:
            continue
        rest[0] -= len(teil) * (len(pfad) - stelle)
        if rest[0] < 0:
            raise _ZuAufwendig()
        gefunden = pfad.find(teil, stelle)
        if gefunden < 0:
            return False
        stelle = gefunden + len(teil)
    return len(pfad) - stelle >= len(letzter) and pfad.endswith(letzter)
