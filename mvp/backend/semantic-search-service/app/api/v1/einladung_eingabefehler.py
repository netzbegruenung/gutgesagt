"""
Abgelehnte Eingaben der Einladungsverwaltung als ein deutscher Satz (422 mit Text).

FastAPI antwortet auf eine ungueltige Eingabe mit 422 und einer Liste je Feld. Die
Admin-Seite zeigte dazu nur "Die Einladung konnte nicht angelegt werden." ohne Grund,
und der Suchdienst schreibt kein Zugriffsprotokoll: Weder die Admin noch das Log sagten,
welches Feld es war. Fuer die Verwaltungsrouten (anlegen, aendern, Team umbenennen)
wird die Liste deshalb hier zu einem Satz, und eine Logzeile nennt die Felder.

Nur Feldnamen, feste Texte und der ``antworttext`` eines ``Eingabefehler`` (die
Validatoren der Anfragen in api/v1/einladungen.py), nie der eingegebene Wert und nie der
Text eines beliebigen ValueError (core/fehler.py, #486): Notiz und Teamname sind
Freitext. Pruefen und Einloesen behalten die Liste, die Einloese-Seite liest daraus das
Feld (einladung/einladung.component.ts).
"""

from typing import Any, Callable, Dict, Iterable, List

from fastapi import HTTPException, Request
from fastapi.exceptions import RequestValidationError
from fastapi.routing import APIRoute

from core.fehler import Validierungsfehler
from core.logging import get_logger
from services.einladung_service import (
    EINLOESUNGEN_MAX,
    GUELTIG_TAGE_MAX,
    NOTIZ_MAX,
)

logger = get_logger(__name__)


class Eingabefehler(Validierungsfehler):
    """Ein Validator einer Anfrage lehnt ab; der Text ist fuer die Admin formuliert."""


# Markiert einen Endpunkt, dessen abgelehnte Eingaben als Text zurueckgehen.
_MIT_TEXT = "_einladung_eingabefehler_als_text"

FELDNAMEN: Dict[str, str] = {
    "notiz": "Notiz",
    "erlaubte_einloesungen": "Erlaubte Einlösungen",
    "gueltig_bis": "Gültig bis",
    "abgeschaltet": "Abgeschaltet",
    "beenden": "Jetzt beenden",
    "team_name": "Teamname",
    "team_motiv": "Motiv",
    "team_saison": "Saison",
    "team_art": "Teamart",
    "team_zustimmung_am": "Tag der Zustimmung",
    "team_zustimmung_nachtragen": "Tag der Zustimmung",
    "saison": "Saison",
    "alter_name": "Bisheriger Teamname",
    "neuer_name": "Neuer Teamname",
    "art": "Teamart",
    "zustimmung_am": "Tag der Zustimmung",
    "nur_schreibweise": "Nur Schreibweise",
}

# Felder mit einem festen Satz, gleich welche Regel verletzt ist (fehlt, kein Datum,
# zu frueh, zu spaet): Der Satz nennt den erlaubten Bereich.
FESTE_SAETZE: Dict[str, str] = {
    "erlaubte_einloesungen": (
        f"Erlaubte Einlösungen: eine ganze Zahl von 1 bis {EINLOESUNGEN_MAX}."
    ),
    "gueltig_bis": (
        "Gültig bis: ein Tag von heute bis höchstens "
        f"{GUELTIG_TAGE_MAX} Tage voraus (nach UTC)."
    ),
    "notiz": f"Notiz: nicht leer, höchstens {NOTIZ_MAX} Zeichen.",
}

# Beim Aendern zaehlt das Jahr ab dem Anlegen, nicht ab heute (EinladungService.aendern).
FESTE_SAETZE_AENDERN: Dict[str, str] = {
    **FESTE_SAETZE,
    "gueltig_bis": "Gültig bis: ein Datum, höchstens ein Jahr ab dem Anlegen.",
}

UNBEKANNT = "Die Eingabe ist ungültig."


def _feld(loc: Iterable[Any]) -> str:
    """Das Feld der Anfrage aus ``loc`` ("body", feld, ...); leer fuer das ganze Modell."""
    teile = [t for t in loc if isinstance(t, str) and t != "body"]
    return teile[0] if teile else ""


def _eigener_text(fehler: Dict[str, Any]) -> str:
    """Der Text eines Eingabefehler aus den Validatoren; jeder andere bleibt draussen."""
    ausnahme = (fehler.get("ctx") or {}).get("error")
    if not isinstance(ausnahme, Validierungsfehler):
        return ""
    text = ausnahme.antworttext.strip()
    if text and not text.endswith((".", "!", "?")):
        text += "."
    return text


def eingabefehler_als_satz(fehler: List[Dict[str, Any]], route: str) -> str:
    """
    Die Fehlerliste von pydantic als ein Satz, je Grund einmal, ohne Eingabewerte.
    ``route`` ist Methode und Pfadmuster, etwa "PATCH /api/v1/einladungen/{einladung_id}".
    Die Logzeile nennt nur Route und Felder: Der Suchdienst schreibt kein
    Zugriffsprotokoll.
    """
    felder = sorted({_feld(f.get("loc", ())) or "-" for f in fehler})
    logger.info(f"Invitation input rejected: {route} fields {', '.join(felder)}")
    feste = FESTE_SAETZE_AENDERN if route.startswith("PATCH") else FESTE_SAETZE
    saetze: List[str] = []
    for f in fehler:
        feld = _feld(f.get("loc", ()))
        satz = feste.get(feld)
        if satz is None:
            text = _eigener_text(f)
            name = FELDNAMEN.get(feld)
            # Die Texte der Validatoren nennen das Feld selbst ("Der Teamname ...").
            if text:
                satz = text
            elif name:
                satz = f"{name}: ungültige Angabe."
            else:
                satz = UNBEKANNT
        if satz not in saetze:
            saetze.append(satz)
    return " ".join(saetze) or UNBEKANNT


def eingabefehler_als_text(endpunkt: Callable) -> Callable:
    """Unter ``@router.…`` setzen: abgelehnte Eingaben gehen als 422 mit Text zurueck."""
    setattr(endpunkt, _MIT_TEXT, True)
    return endpunkt


class EinladungRoute(APIRoute):
    """Route der Einladungen: markierte Endpunkte antworten auf 422 mit einem Satz."""

    def get_route_handler(self) -> Callable:
        handler = super().get_route_handler()
        if not getattr(self.endpoint, _MIT_TEXT, False):
            return handler

        route = f"{','.join(sorted(self.methods or ()))} {self.path_format}"

        async def mit_text(request: Request):
            try:
                return await handler(request)
            except RequestValidationError as fehler:
                satz = eingabefehler_als_satz(fehler.errors(), route)
                raise HTTPException(status_code=422, detail=satz) from fehler

        return mit_text
