"""
Einordnung der auffaelligen Links aus "Herkunft pruefen" (#759) fuer die Admin-Seite
"Links": Was muss ein Admin ansehen, was ist kein echter Fall?

Viele auffaellige Links sind Fehlalarme (Prod 01.12.2026: 153 auffaellig): Bot-Schutz
antwortet mit 400 (oft nach Weiterleitung auf eine Fehlerseite wie
``/error_path/400.html?al_req_id=...``), Drosselung mit 429; und
Weiterleitungen, die nur die Form der Adresse aendern (Gross-/Kleinschreibung,
Schraegstrich, http zu https, ``www.``) oder von doi.org zum Verlag fuehren, sind
kein Umzug, um den sich jemand kuemmern muss.

Abgeleitet beim Lesen aus dem gespeicherten Ergebnis, Status und Ziel; nichts davon
wird zusaetzlich gespeichert. Reihenfolge der Gruppen: KAPUTT zuerst, dann UMGEZOGEN,
dann die beiden, die die Seite zugeklappt zeigt.
"""

from typing import Optional
from urllib.parse import unquote, urlsplit

from utils import sicherer_abruf

# Nicht erreichbar, 404, 410, 5xx, sonstige Fehler, nicht erlaubte Adresse
KAPUTT = "kaputt"
# Echt umgezogen: der Link sollte auf das neue Ziel zeigen
UMGEZOGEN = "umgezogen"
# Nur die Form der Adresse geaendert oder doi.org zum Verlag
HARMLOS = "harmlos"
# Bot-Schutz oder Drosselung: der Server laesst die Pruefung nicht zu
NICHT_PRUEFBAR = "nicht_pruefbar"

GRUPPEN = (KAPUTT, UMGEZOGEN, HARMLOS, NICHT_PRUEFBAR)

# 400 kommt bei Bot-Schutz (etwa bund.de, oft nach Weiterleitung auf eine
# Fehlerseite) statt einer Seite; 429 drosselt. 401, 403 und 999 bewusst nicht: Sie
# koennen auch eine echt gesperrte oder entfernte Seite sein und bleiben echte Faelle.
SCHUTZ_STATUS = frozenset({400, 429})

# --- Zustand fuer alle in der Auswertung (#1094, GLOSSARY.md "Zustand einer Herkunft") ---
# Strenger als die Gruppen oben: "tot" steht oeffentlich an einem Beitrag, darum erst nach
# mehreren Fehltagen und nie bei 401, 403, 429 oder Zeitueberschreitung.
GEHT = "geht"
ZUSTAND_TOT = "tot"
# So viele verschiedene Tage mit Fehlschlag, ohne dass der Link dazwischen ging
TOT_AB_FEHLTAGEN = 3
# Aeltere Ergebnisse zeigt die Auswertung nicht mehr
ZUSTAND_GILT_TAGE = 7

ERGEBNIS_GEHT = frozenset({sicherer_abruf.OK, sicherer_abruf.UMGEZOGEN})
# 404/410, Name unbekannt, Verbindung abgelehnt. 5xx nicht: Bot-Schutz antwortet oft so.
ERGEBNIS_FEHLSCHLAG = frozenset({sicherer_abruf.TOT, sicherer_abruf.NICHT_ERREICHBAR})


def zustand(ergebnis: str, fehltage: int) -> Optional[str]:
    """GEHT, ZUSTAND_TOT oder NICHT_PRUEFBAR; None, solange ein Fehlschlag zu frisch ist."""
    if ergebnis in ERGEBNIS_GEHT:
        return GEHT
    if ergebnis in ERGEBNIS_FEHLSCHLAG:
        return ZUSTAND_TOT if fehltage >= TOT_AB_FEHLTAGEN else None
    return NICHT_PRUEFBAR


DOI_HOSTS = frozenset({"doi.org", "dx.doi.org"})


def _form(url: str) -> tuple:
    teile = urlsplit(url.strip())
    host = (teile.hostname or "").lower().removeprefix("www.")
    pfad = unquote(teile.path).rstrip("/").lower() or "/"
    return host, pfad, teile.query


def harmlos_umgezogen(adresse: str, ziel: Optional[str]) -> bool:
    """
    Ob eine Weiterleitung nur die Form aendert (Schema, ``www.``, Gross-/Kleinschreibung
    im Pfad, Schraegstrich am Ende, Prozent-Kodierung) oder von doi.org weiterfuehrt:
    Ein DOI leitet immer zum Verlag weiter, das ist sein Zweck.
    """
    if not ziel:
        return False
    host = (urlsplit(adresse.strip()).hostname or "").lower()
    if host in DOI_HOSTS:
        return True
    return _form(adresse) == _form(ziel)


def gruppe(
    ergebnis: str, http_status: Optional[int], adresse: str, ziel: Optional[str]
) -> str:
    """Die Gruppe eines auffaelligen Links (siehe GRUPPEN)."""
    if ergebnis == sicherer_abruf.UMGEZOGEN:
        return HARMLOS if harmlos_umgezogen(adresse, ziel) else UMGEZOGEN
    if ergebnis in (sicherer_abruf.ROBOTS, sicherer_abruf.AUSGELASSEN):
        return NICHT_PRUEFBAR
    if ergebnis == sicherer_abruf.FEHLER and http_status in SCHUTZ_STATUS:
        return NICHT_PRUEFBAR
    return KAPUTT
