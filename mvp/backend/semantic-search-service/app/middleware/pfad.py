"""Der Pfad einer Anfrage fuer Entscheidungen in der Middleware."""

from starlette.requests import Request


def anfrage_pfad(request: Request) -> str:
    """
    Der Pfad, nach dem auch der Router entscheidet (ASGI-Scope).

    ``request.url.path`` setzt Starlette aus dem Host-Kopf und dem Pfad neu zusammen;
    ein Host-Kopf mit "/" oder "?" verschiebt dort den Pfad (CVE-2026-48710). Rate-Limit,
    Tagesdeckel und Zaehlung saehen dann einen anderen Pfad als der Router und liessen
    die Anfrage ungezaehlt durch. In der Middleware deshalb nie ``request.url`` lesen.

    Ein letzter Zeilenumbruch faellt weg: Die Routen-Muster enden auf "$", das auch vor
    einem abschliessenden Zeilenumbruch passt; "/addPost%0A" stellt der Router also wie
    "/addPost" zu, und so muss es auch gezaehlt werden.
    """
    return request.scope.get("path", "").removesuffix("\n")
