"""
Blockieren (GLOSSARY.md "Blockieren"): welche Kennungen wegfallen, und dass Suche,
Neueste und Fangkorb sie weglassen, bevor die Kennung geleert wird.
"""

from types import SimpleNamespace
from unittest.mock import Mock

import pytest

from repositories import blockierung_repository
from services import blockieren_service
from services.beitrag_fuer_aufrufer import Aufrufer
from services.blockieren_service import blockierte_kennungen, ohne_blockierte
from services.schalter_service import SchalterService, schalter_service_setzen
from services.search.search_orchestrator import SearchOrchestrator

pytestmark = pytest.mark.unit


@pytest.fixture
def repo(monkeypatch):
    r = Mock()
    r.kennungen.return_value = frozenset({"anna-1"})
    monkeypatch.setattr(blockierung_repository, "_repository", r)
    return r


@pytest.fixture
def schalter(monkeypatch):
    def setzen(an: bool):
        schalter_service_setzen(
            SchalterService(
                admin_werte_lesen=lambda: {"blockieren": an},
                admin_wert_setzen=Mock(),
            )
        )
        monkeypatch.setattr(
            blockieren_service,
            "schalter_wirksam",
            lambda name: an and name == "blockieren",
        )

    setzen(True)
    yield setzen
    schalter_service_setzen(None)


def test_kennungen_der_angemeldeten_person(repo, schalter):
    assert blockierte_kennungen(Aufrufer("kim-1")) == {"anna-1"}
    repo.kennungen.assert_called_once_with("kim-1")


def test_admins_sehen_alles_und_keine_abfrage(repo, schalter):
    """An jeder Stelle gleich: Admins moderieren, ihre Blockierungen wirken nicht."""
    assert blockierte_kennungen(Aufrufer("kim-1", admin_kopf=True)) == frozenset()
    repo.kennungen.assert_not_called()


@pytest.mark.parametrize("kennung", [None, "", "anonymous"])
def test_ohne_anmeldung_keine_und_keine_abfrage(repo, schalter, kennung):
    assert blockierte_kennungen(Aufrufer(kennung)) == frozenset()
    repo.kennungen.assert_not_called()


def test_ohne_schalter_keine_und_keine_abfrage(repo, schalter):
    schalter(False)
    assert blockierte_kennungen(Aufrufer("kim-1")) == frozenset()
    repo.kennungen.assert_not_called()


def test_datenbankfehler_zeigt_alles_statt_zu_scheitern(repo, schalter):
    repo.kennungen.side_effect = RuntimeError("weg")
    assert blockierte_kennungen(Aufrufer("kim-1")) == frozenset()


def test_ohne_blockierte_laesst_nur_die_weg():
    objekte = [SimpleNamespace(von=k) for k in ("anna-1", "ben-2", None)]

    uebrig = ohne_blockierte(objekte, frozenset({"anna-1"}), "von")

    assert [o.von for o in uebrig] == ["ben-2", None]
    assert ohne_blockierte(objekte, frozenset(), "von") == objekte


def test_suche_laesst_anonyme_posts_stehen():
    """Posts sind anonym: Fielen sie weg, verriete das die Person dahinter."""
    from domain.models.content_type import ContentType

    spec = SimpleNamespace(content_type=ContentType.POST, result_field="beitrag")
    orchestrator = SearchOrchestrator([spec], None, None, None)
    treffer = [SimpleNamespace(beitrag=SimpleNamespace(original_author="anna-1"))]
    orchestrator._results[ContentType.POST] = list(treffer)

    orchestrator.ohne_personen(frozenset({"anna-1"}))

    assert orchestrator.results_for(ContentType.POST) == treffer


def test_suche_laesst_treffer_blockierter_personen_weg():
    spec = SimpleNamespace(content_type="kommentar", result_field="beitrag")
    orchestrator = SearchOrchestrator([spec], None, None, None)
    treffer = [
        SimpleNamespace(beitrag=SimpleNamespace(original_author=k))
        for k in ("anna-1", "ben-2")
    ]
    orchestrator._results["kommentar"] = list(treffer)

    orchestrator.ohne_personen(frozenset({"anna-1"}))

    assert orchestrator.results_for("kommentar") == [treffer[1]]
