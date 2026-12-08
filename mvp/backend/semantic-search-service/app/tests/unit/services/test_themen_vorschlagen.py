"""
Unit-Tests fuer das Wartungsskript "Themen vorschlagen" (Befund 08.12. "Themen-Übersicht
leer", services/wartung/themen_vorschlagen.py) und seinen Wrapper
mvp/scripts/manual/themen_vorschlagen.py.

Der Dienst ist der echte AussageThemenService mit einem Speicher-Repository und
gemocktem StatementService; statt des Einbettungsmodells schlaegt eine Attrappe vor.
Geprueft wird auch, dass die Ausgabe nur Zahlen, IDs und Schluessel traegt, keine Texte.
"""

import contextlib
import importlib.util
import json
import uuid
from pathlib import Path
from types import SimpleNamespace
from unittest.mock import AsyncMock, Mock

import pytest

from domain.models.content_origin import ContentOrigin
from domain.models.content_status import ContentStatus
from domain.themen import Zuordnungsart
from services.aussage_themen_service import AussageThemenService
from services.content.statement_service import StatementService
from services.wartung.themen_vorschlagen import vorschlagen

pytestmark = pytest.mark.unit

REPO_WURZEL = next(p for p in Path(__file__).parents if (p / "mvp").is_dir())
MANUELL = REPO_WURZEL / "mvp" / "scripts" / "manual"

A = uuid.UUID("11111111-1111-1111-1111-111111111111")
B = uuid.UUID("22222222-2222-2222-2222-222222222222")
C = uuid.UUID("33333333-3333-3333-3333-333333333333")
D = uuid.UUID("44444444-4444-4444-4444-444444444444")

# Erfundene Aussagen; was der Vorschlaeger je Text vorschlaegt.
TEXTE = {
    A: "Windräder sind hässlich und laut.",
    B: "Das Tempolimit bringt gar nichts.",
    C: "Ein Satz, zu dem kein Thema passt.",
    D: "Die Heizung wird verboten.",
}
VORSCHLAEGE = {
    TEXTE[A]: ["energie-heizen"],
    TEXTE[B]: ["verkehr", "klima"],
    TEXTE[C]: [],
}


class SpeicherRepository:
    """Wie AussageThemenRepository, im Arbeitsspeicher, mit Zuordnungsart."""

    def __init__(self, zeilen=None):
        self.zeilen = {k: list(v) for k, v in (zeilen or {}).items()}
        self.arten = {}

    def setzen(self, statement_id, themen, zuordnungsart):
        self.zeilen[statement_id] = list(themen)
        self.arten[statement_id] = zuordnungsart

    def ergaenzen(self, statement_id, themen, zuordnungsart):
        if self.zeilen.get(statement_id):
            return list(self.zeilen[statement_id])
        self.zeilen[statement_id] = list(themen)
        self.arten[statement_id] = zuordnungsart
        return list(themen)

    def themen_von(self, statement_ids):
        return {i: self.zeilen[i] for i in statement_ids if self.zeilen.get(i)}

    def zuordnungen(self, zuordnungsart):
        return {
            i: t for i, t in self.zeilen.items() if self.arten.get(i) == zuordnungsart
        }


class Vorschlaeger:
    """Statt ThemenVorschlagService: feste Vorschlaege je Text."""

    def __init__(self, bereit=True):
        self.bereit = bereit
        self.vorbereitet = False
        self.gefragt = []

    async def vorbereiten(self):
        self.vorbereitet = True

    async def vorschlagen(self, text, hoechstens):
        self.gefragt.append(hoechstens)
        return VORSCHLAEGE.get(text, [])[:hoechstens]


def _aussage(statement_id, status=ContentStatus.VISIBLE):
    return SimpleNamespace(
        id=statement_id,
        text=TEXTE[statement_id],
        status=status,
        origin=ContentOrigin.MANUALLY_CREATED,
        created_at=None,
    )


def _dienst(aussagen, repository):
    nach_id = {a.id: a for a in aussagen}
    statement_service = Mock(spec=StatementService)
    statement_service.kuratierte = AsyncMock(
        side_effect=lambda: [a for a in aussagen if a.status == ContentStatus.VISIBLE]
    )
    statement_service.get = AsyncMock(side_effect=lambda i: nach_id[i])
    return AussageThemenService(repository, statement_service)


@pytest.fixture(autouse=True)
def _angelegt_am(monkeypatch):
    monkeypatch.setattr(
        "services.aussage_themen_service.angelegt_am", lambda a: str(a.id)
    )


@pytest.mark.asyncio
async def test_trockenlauf_schlaegt_vor_und_schreibt_nichts():
    repository = SpeicherRepository({D: ["energie-heizen"]})
    vorschlaeger = Vorschlaeger()
    dienst = _dienst([_aussage(i) for i in (A, B, C, D)], repository)

    bericht = await vorschlagen(dienst, vorschlaeger, ausfuehren=False)

    assert vorschlaeger.vorbereitet
    assert (bericht.aussagen, bericht.ohne_thema, bericht.mit_vorschlag) == (4, 3, 2)
    assert bericht.gesetzt == 0
    # Ein Thema je Aussage, das naechste
    assert set(vorschlaeger.gefragt) == {1}
    assert sorted(bericht.vorschlaege, key=lambda v: v["statement_id"]) == [
        {"statement_id": str(A), "thema": "energie-heizen"},
        {"statement_id": str(B), "thema": "verkehr"},
    ]
    assert bericht.je_thema == {"energie-heizen": 1, "verkehr": 1}
    assert bericht.von_hand == [str(C)]
    assert repository.zeilen == {D: ["energie-heizen"]}


@pytest.mark.asyncio
async def test_ausfuehren_setzt_als_vorschlag_nie_ueber_vorhandenes():
    repository = SpeicherRepository({D: ["energie-heizen"]})
    dienst = _dienst([_aussage(i) for i in (A, B, C, D)], repository)

    bericht = await vorschlagen(dienst, Vorschlaeger(), ausfuehren=True)

    assert bericht.gesetzt == 2
    assert repository.zeilen == {
        A: ["energie-heizen"],
        B: ["verkehr"],
        D: ["energie-heizen"],
    }
    # Nicht von Hand: Die Vorschlaege gehen nicht ins Testset der Themenvorschlaege
    assert repository.arten[A] is Zuordnungsart.VORSCHLAG
    assert await dienst.testset() == []

    zweiter = await vorschlagen(dienst, Vorschlaeger(), ausfuehren=True)
    assert (zweiter.ohne_thema, zweiter.gesetzt, zweiter.von_hand) == (1, 0, [str(C)])


@pytest.mark.asyncio
async def test_wer_zwischendurch_zuordnet_behaelt_seine_wahl():
    repository = SpeicherRepository()
    dienst = _dienst([_aussage(A)], repository)
    vorschlaeger = Vorschlaeger()
    original = vorschlaeger.vorschlagen

    async def mit_zuordnung_dazwischen(text, hoechstens):
        repository.zeilen[A] = ["natur-umwelt"]
        return await original(text, hoechstens)

    vorschlaeger.vorschlagen = mit_zuordnung_dazwischen

    bericht = await vorschlagen(dienst, vorschlaeger, ausfuehren=True)

    assert (bericht.gesetzt, bericht.schon_mit_thema) == (0, 1)
    assert repository.zeilen[A] == ["natur-umwelt"]


@pytest.mark.asyncio
async def test_ohne_vorschlaege_alles_zum_zuordnen_von_hand():
    repository = SpeicherRepository()
    dienst = _dienst([_aussage(A), _aussage(B)], repository)
    vorschlaeger = Vorschlaeger(bereit=False)

    bericht = await vorschlagen(dienst, vorschlaeger, ausfuehren=True)

    assert bericht.vorschlaege_verfuegbar is False
    assert vorschlaeger.gefragt == []
    assert sorted(bericht.von_hand) == sorted([str(A), str(B)])
    assert bericht.gesetzt == 0 and repository.zeilen == {}


@pytest.mark.asyncio
async def test_ausgabe_ohne_texte():
    repository = SpeicherRepository()
    dienst = _dienst([_aussage(i) for i in (A, B, C)], repository)

    bericht = await vorschlagen(dienst, Vorschlaeger(), ausfuehren=False)

    ausgabe = json.dumps(vars(bericht), ensure_ascii=False)
    for text in TEXTE.values():
        assert text not in ausgabe


# --- Wrapper ----------------------------------------------------------------


@pytest.fixture
def skript():
    spec = importlib.util.spec_from_file_location(
        "themen_vorschlagen_skript", MANUELL / "themen_vorschlagen.py"
    )
    modul = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(modul)
    return modul


def _skript_dienste(skript, monkeypatch, repository, vorschlaege_an):
    @contextlib.asynccontextmanager
    async def dienste():
        settings = SimpleNamespace(themen_vorschlaege=vorschlaege_an)
        yield _dienst([_aussage(A), _aussage(C)], repository), Vorschlaeger(), settings

    monkeypatch.setattr(skript, "dienste", dienste)


def test_skript_trockenlauf_ist_standard(skript, monkeypatch, capsys):
    repository = SpeicherRepository()
    _skript_dienste(skript, monkeypatch, repository, vorschlaege_an=True)

    assert skript.main([]) == 0
    ausgabe = capsys.readouterr().out
    bericht = json.loads(ausgabe[: ausgabe.rindex("}") + 1])
    assert (bericht["mit_vorschlag"], bericht["gesetzt"]) == (1, 0)
    assert bericht["von_hand"] == [str(C)]
    assert bericht["beispiele_von_hand"] == 0
    assert "Trockenlauf" in ausgabe
    assert repository.zeilen == {}

    assert skript.main(["--ausfuehren"]) == 0
    assert repository.zeilen == {A: ["energie-heizen"]}


def test_skript_schreibt_bei_ausgeschalteten_vorschlaegen_nur_bewusst(
    skript, monkeypatch, capsys
):
    # Vorschlaege aus, bis es etwa 200 Zuordnungen von Hand gibt (core/config.py)
    repository = SpeicherRepository()
    _skript_dienste(skript, monkeypatch, repository, vorschlaege_an=False)

    assert skript.main(["--ausfuehren"]) == 2
    assert "Nichts geschrieben" in capsys.readouterr().err
    assert repository.zeilen == {}

    assert skript.main(["--ausfuehren", "--trotz-wenig-beispielen"]) == 0
    assert repository.zeilen == {A: ["energie-heizen"]}


@pytest.mark.asyncio
async def test_ohne_kandidaten_fehlt_nichts():
    repository = SpeicherRepository()
    repository.zeilen[A] = ["klima"]
    dienst = _dienst([_aussage(A)], repository)
    vorschlaeger = Vorschlaeger(bereit=False)

    bericht = await vorschlagen(dienst, vorschlaeger, ausfuehren=False)

    assert bericht.ohne_thema == 0
    assert bericht.vorschlaege_verfuegbar
    assert not vorschlaeger.vorbereitet
