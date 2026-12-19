"""
Person der laufenden Anfrage fuer die Stufen der Schalter (Anteils-Schalter, #1097).

Setzt ``services.schalter_service.PERSON_JETZT`` aus X-User und X-Is-Admin, damit jede
Stelle, die ``schalter_wirksam`` fragt, die Stufe fuer diese Person auswertet: Auf
"intern" oder "50/50" sieht dieselbe Person im Frontend (GET /api/v1/funktionen) und an
jedem Endpunkt dasselbe (Vergleichsgruppe). Beide Header setzt allein das BFF, aus Client-Anfragen
entfernt es sie vorher (IdentityHeaderTransform). Gespeichert wird nichts.

Reine ASGI-Middleware statt BaseHTTPMiddleware: Der Wert gilt so in der ganzen Anfrage,
auch in Abhaengigkeiten und synchronen Endpunkten im Threadpool (die den Kontext
kopieren), und ist nach der Antwort wieder weg.
"""

from typing import Optional

from services.schalter_service import PERSON_JETZT, Person


def _kopf(scope, name: bytes) -> Optional[str]:
    for schluessel, wert in scope.get("headers") or ():
        if schluessel.lower() == name:
            return wert.decode("latin-1")
    return None


def person_aus_scope(scope) -> Person:
    kennung = _kopf(scope, b"x-user")
    admin = (_kopf(scope, b"x-is-admin") or "").lower() == "true"
    person = Person(kennung=kennung, admin=admin)
    # Den Admin-Kopf setzt das BFF nur fuer Angemeldete
    return person if person.angemeldet else Person()


class SchalterPersonMiddleware:
    def __init__(self, app):
        self.app = app

    async def __call__(self, scope, receive, send):
        if scope.get("type") != "http":
            await self.app(scope, receive, send)
            return
        marke = PERSON_JETZT.set(person_aus_scope(scope))
        try:
            await self.app(scope, receive, send)
        finally:
            PERSON_JETZT.reset(marke)
