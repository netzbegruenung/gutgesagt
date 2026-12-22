"""
Jede Route, die Texte ausliefert, ist fuer das Blockieren eingeordnet (GLOSSARY.md
"Blockieren", services/blockieren_service.py). Am 22.12.2026 fehlte der Filter an den
Varianten; aufgefallen ist es erst im Review.

Geprueft wird jede Route der App. Von selbst eingeordnet ist sie, wenn sie

- ``blockierte_kennungen`` benutzt, im Handler oder in einer Funktion desselben Moduls,
  die er aufruft,
- nur fuer Admins ist (``require_admin``; Admins sehen alles) oder
- laut Response-Modell keinen freien Text liefert (nur Zahlen, UUIDs, Literale ...) oder
  mit 204 antwortet.

Jede andere steht mit Grund in ``AUSNAHMEN`` oder, wenn dort ein Filter fehlt, in
``LUECKEN``. Eine neue Route ohne Einordnung laesst den Test scheitern. Grenze: Es zaehlt,
dass die Route den Filter ueberhaupt benutzt, nicht, ob sie ihn auf jede ihrer Listen
anwendet. Das pruefen die Tests der Endpunkte.
"""

import ast
import inspect
import textwrap
import typing
from datetime import date, datetime
from enum import Enum
from typing import Any, Callable, Iterator, List, Set
from uuid import UUID

import pytest
from fastapi import Depends, FastAPI
from fastapi.routing import APIRoute
from pydantic import BaseModel

from dependencies import require_admin
from services.blockieren_service import blockierte_kennungen

pytestmark = pytest.mark.unit

FILTER = "blockierte_kennungen"
# Helfer, die nur mit diesem Argument filtern: Ein Aufruf ohne es zaehlt nicht.
NUR_MIT = {"_einwuerfe_fuer_aufrufer": "filtern"}

# Grund -> Routen. Der Grund muss fuer jede Route darunter stimmen; passt keiner, fehlt
# der Filter (dann einbauen, nicht hier eintragen).
AUSNAHMEN = {
    "Beitrag unter seiner eigenen Adresse bleibt (Entscheidung 10.12.2026)": [
        "GET /api/v1/commentary/getById",
        "GET /api/v1/generic_text/getById",
        "GET /api/v1/post/getById",
        "GET /api/v1/image/getById",
    ],
    "Posts und Bilder bleiben, ihr Fehlen verriete die Person (NIE_AUSBLENDEN)": [
        "GET /api/v1/post/getAll",
        "POST /api/v1/post/searchPost",
        "GET /api/v1/anregungen",
        "GET /api/v1/image/getAll",
    ],
    "Aussagen und Themen: Blockieren blendet Kommentare, Texte, Einwuerfe, Saetze aus": [
        "GET /api/v1/search/thema/{schluessel}",
        "GET /api/v1/search/garten",
        "GET /api/v1/statement/getAll",
        "GET /api/v1/statement/getById",
        "GET /api/v1/statement/unbeantwortet",
        "GET /api/v1/statement/themen",
        "GET /api/v1/statement/themen/von",
        "GET /api/v1/statement/themen/sortierrunde",
        "GET /api/v1/statement/getTopics",
        "GET /api/v1/statement/getCategories",
        "POST /api/v1/statement/themen/vorschlaege",
        "PUT /api/v1/statement/themen/zuordnen",
        "POST /api/v1/statement/themen/sortierrunde/zuordnen",
        "POST /api/v1/statement/searchStatements",
        "POST /api/v1/statement/aehnliche",
        "POST /api/v1/statement/getStatementsOfTopic",
        "POST /api/v1/statement/getStatementsOfCategory",
    ],
    "Herkunft: eine Quelle, kein Beitrag einer Person": [
        "GET /api/v1/reference/getById",
        "POST /api/v1/reference/search",
    ],
    "Nur Eigenes der angemeldeten Person": [
        "GET /api/v1/contribution/getContributionsOfUser",
        "GET /api/v1/usage/users/me/usage-stats",
        "GET /api/v1/usage/users/me/meilensteine",
        "GET /api/v1/usage/users/me/naechster-schritt",
        "GET /api/v1/usage/users/me/spielgefuehl",
        "POST /api/v1/usage/users/me/spielgefuehl/ranglistenname",
        "GET /api/v1/usage/users/me/widerrufbar",
        "GET /api/v1/sperren/meine",
        "GET /api/v1/teams/meine",
        "GET /api/v1/teams/meine/{mitgliedschaft_id}/teamlink",
        "GET /api/v1/blockieren",
        "POST /api/v1/blockieren",
    ],
    "Antwort auf das eben selbst Gespeicherte oder Geschickte": [
        "POST /api/v1/post/addPost",
        "POST /api/v1/image/addImage",
        "POST /api/v1/reference/add",
        "POST /api/v1/statement/vorab",
        "POST /api/v1/statement/addStatement",
        "POST /api/v1/rawinput/addRawInput",
        "PUT /api/v1/rawinput/{einwurf_id}/draft",
        "POST /api/v1/usage/content/{content_id}/usage",
        "PUT /api/v1/voting/content/{content_id}/like",
        "DELETE /api/v1/voting/content/{content_id}/like",
        "PUT /api/v1/voting/content/{content_id}/dislike",
        "DELETE /api/v1/voting/content/{content_id}/dislike",
        "POST /api/v1/moderation/report",
        "POST /api/v1/gegenlesen",
        "POST /api/v1/spracherkennung",
        "POST /api/v1/kuerzungsvorschlag",
        "POST /api/v1/haeppchen/geuebt",
    ],
    "Namen von Personen und Teams, keine Inhalte": [
        "GET /api/v1/rangliste",
        "GET /api/v1/saisons/aktuell",
        "POST /api/v1/einladungen/pruefen",
        "POST /api/v1/einladungen/beitreten",
    ],
    "Redaktioneller Text oder Wortlaut einer Einwilligung": [
        "GET /api/v1/haeppchen/woche",
        "GET /api/v1/haeppchen/regeln",
        "GET /api/v1/spickzettel",
        "GET /api/v1/saal-spruch/heute",
        "GET /api/v1/usage/users/me/abzeichen-sichtbarkeit",
        "GET /api/v1/usage/users/me/punkte-einwilligung",
        "GET /api/v1/update-mail/einwilligung",
        "GET /api/v1/update-mail/abbestellen",
        "GET /api/v1/art9-einwilligung",
        "GET /api/v1/nutzungsbedingungen",
    ],
    "Nur Zahlen, IDs, Stimmen oder technischer Zustand": [
        "GET /api/v1/content/recent/fangkorb",
        "GET /api/v1/usage/trending",
        "GET /api/v1/usage/content/{content_id}/usage",
        "GET /api/v1/voting/content/{content_id}",
        "POST /api/v1/voting/votes/batch",
        "GET /api/v1/haeppchen/serie",
        "GET /api/v1/funktionen",
        "GET /api/v1/health",
        "GET /api/v1/stats",
        "GET /metrics",
        "GET /api/v1/usage/cleanup/status",
        "POST /api/v1/usage/cleanup/run",
        "GET /api/v1/seeding/status",
        "GET /api/v1/seeding/health",
        "GET /api/v1/seeding/needs-seeding",
        "GET /api/v1/seeding/files",
        "POST /api/v1/seeding/start",
        "POST /api/v1/seeding/reset",
        "POST /api/v1/seeding/resume",
        "POST /api/v1/seeding/stop",
    ],
    "Ruft nginx fuer die Linkvorschau, ohne angemeldete Person": [
        "GET /api/v1/linkvorschau/beitrag/{beitrag_id}",
        "GET /api/v1/linkvorschau/aussage/{aussage_id}",
        "GET /api/v1/linkvorschau/ergebnis",
    ],
}

# Hier fehlt der Filter. Kein Freibrief: Wer ihn einbaut (oder das Fehlen als Produkt-
# entscheidung mit Datum bekommt), nimmt die Route heraus; der Test verlangt es.
_DUBLETTE = (
    "Bei einer Dublette Titel und ID des vorhandenen Beitrags, auch eines fremden"
)
_SAETZE = "Der Einwurf bleibt (sonst fehlte die Antwort), aber mit Saetzen Blockierter"
LUECKEN = {
    "POST /api/v1/commentary/addCommentary": _DUBLETTE,
    "POST /api/v1/generic_text/addGenericText": _DUBLETTE,
    "GET /api/v1/rawinput/{einwurf_id}": _SAETZE,
    "POST /api/v1/rawinput/weg": _SAETZE,
    "PUT /api/v1/rawinput/{einwurf_id}/themen": _SAETZE,
    "PATCH /api/v1/rawinput/{einwurf_id}/status": _SAETZE,
    "PUT /api/v1/rawinput/{einwurf_id}/art": _SAETZE,
    "POST /api/v1/rawinput/{einwurf_id}/herkunft": _SAETZE,
    "DELETE /api/v1/rawinput/{einwurf_id}/herkunft/{content_id}": _SAETZE,
    "GET /api/v1/usage/users/me/aussagen": "Titel der Antworten anderer auf eigene "
    "Aussagen, auch der blockierter Personen",
    "POST /api/v1/rawinput/gleicherLink": "Einwuerfe und Saetze anderer mit demselben "
    "Link, auch die blockierter Personen",
}


TEXTFREI = (int, float, UUID, date, datetime, Enum, type(None))


def _aufrufe(funktion: Callable) -> Iterator[str]:
    """Namen, die die Funktion benutzt; Helfer aus NUR_MIT nur mit ihrem Argument."""
    baum = ast.parse(textwrap.dedent(inspect.getsource(funktion)))
    ohne_argument = {
        id(knoten.func)
        for knoten in ast.walk(baum)
        if isinstance(knoten, ast.Call)
        and isinstance(knoten.func, ast.Name)
        and knoten.func.id in NUR_MIT
        and not any(
            k.arg == NUR_MIT[knoten.func.id]
            and isinstance(k.value, ast.Constant)
            and k.value.value is True
            for k in knoten.keywords
        )
    }
    for knoten in ast.walk(baum):
        if isinstance(knoten, ast.Name) and id(knoten) not in ohne_argument:
            yield knoten.id


def filtert(funktion: Callable, gesehen: Set[Callable] = None) -> bool:
    gesehen = set() if gesehen is None else gesehen
    funktion = inspect.unwrap(funktion)
    if funktion in gesehen:
        return False
    gesehen.add(funktion)
    for name in set(_aufrufe(funktion)):
        if name == FILTER:
            return True
        ziel = funktion.__globals__.get(name)
        if (
            inspect.isfunction(ziel)
            and ziel.__module__ == funktion.__module__
            and filtert(ziel, gesehen)
        ):
            return True
    return False


def liefert_text(typ: Any, gesehen: Set[type] = None) -> bool:
    """Ob ein Response-Modell freien Text enthalten kann; was nicht bekannt textfrei ist: ja."""
    gesehen = set() if gesehen is None else gesehen
    if typing.get_origin(typ) is typing.Literal:
        return False
    argumente = [a for a in typing.get_args(typ) if a is not type(None)]
    if argumente:
        return any(liefert_text(a, gesehen) for a in argumente)
    if not inspect.isclass(typ):
        return True
    if issubclass(typ, BaseModel):
        if typ in gesehen:
            return False
        gesehen.add(typ)
        return any(
            liefert_text(feld.annotation, gesehen) for feld in typ.model_fields.values()
        )
    return not issubclass(typ, TEXTFREI)


def _nur_admin(abhaengigkeit) -> bool:
    return any(
        d.call is require_admin or _nur_admin(d) for d in abhaengigkeit.dependencies
    )


def offene_routen(app: FastAPI) -> Set[str]:
    """Die Routen mit freiem Text, ohne Filter und nicht nur fuer Admins."""
    return {
        f"{methode} {route.path}"
        for route in app.routes
        if isinstance(route, APIRoute)
        and route.status_code != 204
        and not _nur_admin(route.dependant)
        and liefert_text(route.response_model)
        and not filtert(route.endpoint)
        for methode in route.methods
    }


@pytest.fixture(scope="module")
def offen() -> Set[str]:
    from main import app

    return offene_routen(app)


def test_jede_route_ist_eingeordnet(offen):
    eingeordnet = {r for routen in AUSNAHMEN.values() for r in routen} | set(LUECKEN)
    neu = sorted(offen - eingeordnet)
    assert not neu, (
        "Routen mit Text ohne blockierte_kennungen (services/blockieren_service.py). "
        f"Filter einbauen oder mit Grund in AUSNAHMEN: {neu}"
    )


def test_keine_veralteten_eintraege(offen):
    """Entfallene, umbenannte und inzwischen gefilterte Routen verlassen die Listen."""
    eintraege = [r for routen in AUSNAHMEN.values() for r in routen] + list(LUECKEN)
    assert len(eintraege) == len(set(eintraege)), "Route doppelt eingeordnet"
    veraltet = sorted(set(eintraege) - offen)
    assert not veraltet, f"Aus AUSNAHMEN oder LUECKEN streichen: {veraltet}"


class _Text(BaseModel):
    titel: str


class _Zahl(BaseModel):
    anzahl: int


async def _einwuerfe_fuer_aufrufer(aufrufer, filtern: bool = False):
    return blockierte_kennungen(aufrufer) if filtern else []


async def _seite(aufrufer):
    return await _einwuerfe_fuer_aufrufer(aufrufer, filtern=True)


@pytest.mark.parametrize(
    "typ, text",
    [
        (_Text, True),
        (List[_Text], True),
        (List, True),
        (dict, True),
        (Any, True),
        (None, True),
        (bytes, True),
        (_Zahl, False),
        (List[UUID], False),
        (typing.Optional[datetime], False),
        (typing.Literal["a", "b"], False),
        (bool, False),
    ],
)
def test_liefert_text(typ, text):
    assert liefert_text(typ) is text


def test_der_test_erkennt_fehlende_filter():
    app = FastAPI(openapi_url=None)

    @app.get("/ohne", response_model=_Text)
    async def ohne():
        return None

    @app.get("/ohne-modell", response_model=None)
    async def ohne_modell():
        return None

    @app.get("/helfer-ohne-filter", response_model=_Text)
    async def helfer_ohne_filter():
        return await _einwuerfe_fuer_aufrufer(None)

    @app.get("/helfer-mit-filter", response_model=_Text)
    async def helfer_mit_filter():
        return await _seite(None)

    @app.get("/direkt", response_model=_Text)
    async def direkt():
        return blockierte_kennungen(None)

    @app.get("/zahl", response_model=_Zahl)
    async def zahl():
        return None

    @app.get("/admin", response_model=_Text, dependencies=[Depends(require_admin)])
    async def admin():
        return None

    assert offene_routen(app) == {
        "GET /ohne",
        "GET /ohne-modell",
        "GET /helfer-ohne-filter",
    }
