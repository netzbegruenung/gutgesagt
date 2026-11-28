"""
Unit-Tests fuer die einmalige Themenzuordnung nach Liste
(services/wartung/themen_zuordnen.py) und ihren Wrapper
mvp/scripts/manual/themen_zuordnen.py.

Der Dienst ist der echte AussageThemenService mit einem Speicher-Repository und
gemocktem StatementService; ergaenzen ist also dieselbe Logik wie im Betrieb.
Geprueft wird auch die mitgelieferte Liste des Startbestands.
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
from domain.themen import NACH_SCHLUESSEL, ThemaUngueltig
from services.aussage_themen_service import AussageThemenService
from services.content.statement_service import StatementService
from services.wartung.themen_zuordnen import (
    Eintrag,
    ZuordnungUngueltig,
    zuordnen,
    zuordnung_laden,
)

pytestmark = pytest.mark.unit

REPO_WURZEL = next(p for p in Path(__file__).parents if (p / "mvp").is_dir())
MANUELL = REPO_WURZEL / "mvp" / "scripts" / "manual"
STARTBESTAND = MANUELL / "themen_zuordnung_startbestand.json"

A = uuid.UUID("11111111-1111-1111-1111-111111111111")
B = uuid.UUID("22222222-2222-2222-2222-222222222222")
C = uuid.UUID("33333333-3333-3333-3333-333333333333")


class SpeicherRepository:
    """Wie AussageThemenRepository, im Arbeitsspeicher."""

    def __init__(self, zeilen=None):
        self.zeilen = {k: list(v) for k, v in (zeilen or {}).items()}
        self.ergaenzt = []

    def setzen(self, statement_id, themen, zuordnungsart):
        self.zeilen[statement_id] = list(themen)

    def ergaenzen(self, statement_id, themen, zuordnungsart):
        self.ergaenzt.append(statement_id)
        if self.zeilen.get(statement_id):
            return list(self.zeilen[statement_id])
        self.zeilen[statement_id] = list(themen)
        return list(themen)

    def themen_von(self, statement_ids):
        return {i: self.zeilen[i] for i in statement_ids if self.zeilen.get(i)}

    def zuordnungen(self, zuordnungsart):
        return dict(self.zeilen)


def _aussage(statement_id, text, status=ContentStatus.VISIBLE):
    return SimpleNamespace(
        id=statement_id,
        text=text,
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
    # aussagen_zum_zuordnen sortiert nach Anlagezeit; die Attrappen haben keine.
    monkeypatch.setattr(
        "services.aussage_themen_service.angelegt_am", lambda a: str(a.id)
    )


# --- Liste laden und pruefen ------------------------------------------------


def test_laden_prueft_themen_und_behaelt_teil():
    eintraege = zuordnung_laden(
        [
            {"wortlaut": "Satz eins.", "themen": ["klima", "klima"], "teil": "A"},
            {"wortlaut": "Satz zwei", "themen": ["verkehr"], "sicherheit": "mittel"},
        ]
    )
    assert eintraege == [
        Eintrag("Satz eins.", ("klima",), "A"),
        Eintrag("Satz zwei", ("verkehr",), None),
    ]


def test_unbekannter_schluessel_bricht_ab():
    with pytest.raises(ThemaUngueltig):
        zuordnung_laden([{"wortlaut": "Satz", "themen": ["klima", "gibts-nicht"]}])


@pytest.mark.parametrize(
    "daten",
    [
        {"wortlaut": "Satz", "themen": ["klima"]},
        [{"wortlaut": "", "themen": ["klima"]}],
        [{"wortlaut": " ... ", "themen": ["klima"]}],
        [{"wortlaut": "Satz", "themen": []}],
        [{"wortlaut": "Satz", "themen": "klima"}],
        [{"wortlaut": "Satz", "themen": ["klima"], "teil": 1}],
        [
            {"wortlaut": "Ein Satz.", "themen": ["klima"]},
            {"wortlaut": "„ein  satz“", "themen": ["verkehr"]},
        ],
    ],
)
def test_kaputte_liste_bricht_ab(daten):
    with pytest.raises(ZuordnungUngueltig):
        zuordnung_laden(daten)


def test_startbestand_ist_gueltig():
    daten = json.loads(STARTBESTAND.read_text(encoding="utf-8"))
    eintraege = zuordnung_laden(daten)
    assert len(eintraege) == 274
    assert {e.teil for e in eintraege} == {"A", "B"}
    assert all(t in NACH_SCHLUESSEL for e in eintraege for t in e.themen)
    assert all(1 <= len(e.themen) <= 2 for e in eintraege)
    assert {e.get("sicherheit") for e in daten} == {None, "mittel"}


# --- Zuordnen ---------------------------------------------------------------


@pytest.mark.asyncio
async def test_matching_nach_normalisiertem_wortlaut():
    repository = SpeicherRepository()
    dienst = _dienst(
        [
            _aussage(A, "Windräder töten   Vögel."),
            _aussage(B, "„Das Klima war schon immer im Wandel“"),
            _aussage(C, "Windräder töten Insekten"),
        ],
        repository,
    )
    bericht = await zuordnen(
        dienst,
        [
            Eintrag("windräder töten Vögel", ("energie-heizen", "natur-umwelt")),
            Eintrag('"Das Klima war schon immer im Wandel."', ("klima",)),
            Eintrag("Windräder töten Insekten?", ("natur-umwelt",)),
        ],
        ausfuehren=True,
    )
    assert repository.zeilen == {
        A: ["energie-heizen", "natur-umwelt"],
        B: ["klima"],
    }
    assert (bericht.gefunden, bericht.gesetzt, bericht.nicht_gefunden) == (2, 2, 1)
    assert bericht.nicht_gefunden_wortlaute == ["Windräder töten Insekten?"]


@pytest.mark.asyncio
async def test_ueberschreibt_nie():
    repository = SpeicherRepository({A: ["verkehr"]})
    dienst = _dienst([_aussage(A, "Satz A"), _aussage(B, "Satz B")], repository)
    bericht = await zuordnen(
        dienst,
        [Eintrag("Satz A", ("klima",)), Eintrag("Satz B", ("klima",))],
        ausfuehren=True,
    )
    assert repository.zeilen == {A: ["verkehr"], B: ["klima"]}
    assert repository.ergaenzt == [B]
    assert (bericht.gesetzt, bericht.schon_mit_thema) == (1, 1)


@pytest.mark.asyncio
async def test_ueberschreibt_nicht_wer_zwischendurch_zuordnet():
    # Beim Lesen noch ohne Thema, beim Setzen schon mit: ergaenzen laesst es stehen.
    repository = SpeicherRepository()
    dienst = _dienst([_aussage(A, "Satz A")], repository)
    liste = await dienst.aussagen_zum_zuordnen()
    dienst.aussagen_zum_zuordnen = AsyncMock(return_value=liste)
    repository.zeilen[A] = ["verkehr"]

    bericht = await zuordnen(dienst, [Eintrag("Satz A", ("klima",))], ausfuehren=True)

    assert repository.zeilen == {A: ["verkehr"]}
    assert (bericht.gesetzt, bericht.schon_mit_thema) == (0, 1)


@pytest.mark.asyncio
async def test_trockenlauf_schreibt_nichts():
    repository = SpeicherRepository({B: ["verkehr"]})
    dienst = _dienst([_aussage(A, "Satz A"), _aussage(B, "Satz B")], repository)
    bericht = await zuordnen(
        dienst,
        [
            Eintrag("Satz A", ("klima",), "A"),
            Eintrag("Satz B", ("klima",), "A"),
            Eintrag("Satz C", ("klima",), "B"),
        ],
        ausfuehren=False,
    )
    assert repository.ergaenzt == []
    assert repository.zeilen == {B: ["verkehr"]}
    assert vars(bericht) == {
        "ausgefuehrt": False,
        "eintraege": 3,
        "gefunden": 2,
        "nicht_gefunden": 1,
        "gesetzt": 1,
        "schon_mit_thema": 1,
        "nicht_mehr_sichtbar": 0,
        "mehrfach": 0,
        "nicht_gefunden_je_teil": {"B": 1},
        "nicht_gefunden_wortlaute": ["Satz C"],
    }


@pytest.mark.asyncio
async def test_zweiter_lauf_setzt_nichts_mehr():
    repository = SpeicherRepository()
    dienst = _dienst([_aussage(A, "Satz A")], repository)
    liste = [Eintrag("Satz A", ("klima",))]
    await zuordnen(dienst, liste, ausfuehren=True)
    bericht = await zuordnen(dienst, liste, ausfuehren=True)
    assert (bericht.gesetzt, bericht.schon_mit_thema) == (0, 1)


@pytest.mark.asyncio
async def test_unsichtbare_aussage_gilt_als_nicht_gefunden():
    repository = SpeicherRepository()
    dienst = _dienst([_aussage(A, "Satz A", status=ContentStatus.BLOCKED)], repository)
    bericht = await zuordnen(dienst, [Eintrag("Satz A", ("klima",))], ausfuehren=True)
    assert repository.zeilen == {}
    assert bericht.nicht_gefunden == 1


@pytest.mark.asyncio
async def test_inzwischen_gesperrte_aussage_bleibt_ohne():
    # Beim Lesen sichtbar, beim Setzen gesperrt: ergaenzen weist ab, nichts gesetzt.
    repository = SpeicherRepository()
    aussage = _aussage(A, "Satz A")
    dienst = _dienst([aussage], repository)
    liste = await dienst.aussagen_zum_zuordnen()
    dienst.aussagen_zum_zuordnen = AsyncMock(return_value=liste)
    aussage.status = ContentStatus.BLOCKED

    bericht = await zuordnen(dienst, [Eintrag("Satz A", ("klima",))], ausfuehren=True)

    assert repository.zeilen == {}
    assert (bericht.gesetzt, bericht.schon_mit_thema, bericht.nicht_mehr_sichtbar) == (
        0,
        0,
        1,
    )


@pytest.mark.asyncio
async def test_mehrfacher_wortlaut_bekommt_alle_ohne_thema():
    repository = SpeicherRepository({B: ["verkehr"]})
    dienst = _dienst([_aussage(A, "Satz"), _aussage(B, "Satz.")], repository)
    bericht = await zuordnen(dienst, [Eintrag("Satz", ("klima",))], ausfuehren=True)
    assert repository.zeilen == {A: ["klima"], B: ["verkehr"]}
    assert (bericht.mehrfach, bericht.gesetzt, bericht.schon_mit_thema) == (1, 1, 1)


# --- Wrapper ----------------------------------------------------------------


@pytest.fixture
def skript(monkeypatch):
    spec = importlib.util.spec_from_file_location(
        "themen_zuordnen_skript", MANUELL / "themen_zuordnen.py"
    )
    modul = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(modul)
    return modul


def test_skript_unbekannter_schluessel_schreibt_nichts(
    skript, monkeypatch, tmp_path, capsys
):
    monkeypatch.setattr(
        skript, "themen_dienst", Mock(side_effect=AssertionError("nicht erreicht"))
    )
    datei = tmp_path / "liste.json"
    datei.write_text(json.dumps([{"wortlaut": "Satz", "themen": ["quatsch"]}]))
    assert skript.main(["--datei", str(datei), "--ausfuehren"]) == 2
    assert "nichts geschrieben" in capsys.readouterr().err


def test_skript_trockenlauf_ist_standard(skript, monkeypatch, tmp_path, capsys):
    repository = SpeicherRepository()

    @contextlib.asynccontextmanager
    async def dienst():
        yield _dienst([_aussage(A, "Satz")], repository)

    monkeypatch.setattr(skript, "themen_dienst", dienst)
    datei = tmp_path / "liste.json"
    datei.write_text(json.dumps([{"wortlaut": "Satz", "themen": ["klima"]}]))

    assert skript.main(["--datei", str(datei)]) == 0
    ausgabe = capsys.readouterr().out
    assert json.loads(ausgabe[: ausgabe.rindex("}") + 1])["gesetzt"] == 1
    assert "Trockenlauf" in ausgabe
    assert repository.zeilen == {}

    assert skript.main(["--datei", str(datei), "--ausfuehren"]) == 0
    assert repository.zeilen == {A: ["klima"]}
