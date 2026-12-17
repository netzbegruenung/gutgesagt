"""
Fundstueck-Woche gegen ein echtes PostgreSQL: Art, Wege, Fund -> Aussage, Sichtbarkeit,
Punkte-Quelle und Loeschen. Wegwerf-Schema aus der Fixture ``datenbank`` von
``test_loeschkommando.py``.
"""

import uuid

import pytest
from sqlalchemy import delete, func, select

from domain.models.einwurf import (
    AktionNichtErlaubt,
    BraunbrockenWeg,
    EinwurfArt,
    EinwurfStatus,
    NurFuerBraunbrocken,
)
from infrastructure.database.models import (
    BraunbrockenWegZeile,
    Einwurf,
    EinwurfThemaZeile,
    EinwurfZiel,
)
from repositories.einwurf_repository import (
    ZIEL_AUSSAGE,
    ZIEL_HERKUNFT,
    EinwurfRepository,
)
from repositories.punkte_repository import PunkteRepository
from tests.integration.test_cc0_wortlaut import _SitzungWieImDienst
from tests.integration.test_loeschkommando import _loeschen, datenbank  # noqa: F401

pytestmark = pytest.mark.integration


def _repo(datenbank):  # noqa: F811
    return EinwurfRepository(_SitzungWieImDienst(datenbank))


def _fund(datenbank, art="braun", von="kim", themen=(), status="open"):  # noqa: F811
    with datenbank.get_session() as s:
        einwurf = Einwurf(
            content=f"Fund {art}", submitted_by=von, status=status, art=art
        )
        s.add(einwurf)
        s.flush()
        s.add_all(EinwurfThemaZeile(raw_input_id=einwurf.id, thema=t) for t in themen)
        return einwurf.id


def test_neuer_einwurf_ist_ohne_angabe_gold(datenbank):  # noqa: F811
    with datenbank.get_session() as s:
        einwurf = Einwurf(content="alt", status="open")
        s.add(einwurf)
        s.flush()
        s.refresh(einwurf)
        assert einwurf.art == "gold"


def test_braunbrocken_nur_fuer_angemeldete(datenbank):  # noqa: F811
    _fund(datenbank, "gold")
    _fund(datenbank, "braun")
    repo = _repo(datenbank)

    assert {e["art"] for e in repo.get_all()} == {"gold"}
    assert repo.count(angemeldet=False) == 1
    assert {e["art"] for e in repo.get_all(current_user="bo")} == {"gold", "braun"}
    assert repo.count() == 2
    assert [e["art"] for e in repo.get_all(current_user="bo", art="braun")] == ["braun"]


def test_themenfilter_und_ignorierte(datenbank):  # noqa: F811
    klima = _fund(datenbank, themen=["klima"])
    _fund(datenbank, themen=["verkehr"])
    _fund(datenbank, themen=["klima"], status="ignored")
    repo = _repo(datenbank)

    treffer = repo.get_all(current_user="bo", themen=["klima"], ohne_ignorierte=True)

    assert [e["id"] for e in treffer] == [str(klima)]


def test_ignorieren_nimmt_aus_dem_stapel_und_zaehlt_einmal(datenbank):  # noqa: F811
    fund = _fund(datenbank)
    repo = _repo(datenbank)

    repo.weg_waehlen(fund, "bo", BraunbrockenWeg.IGNORIEREN)
    ergebnis = repo.weg_waehlen(fund, "bo", BraunbrockenWeg.IGNORIEREN)

    assert ergebnis["status"] == EinwurfStatus.IGNORED.value
    assert ergebnis["eigene_wege"] == ["ignorieren"]
    assert repo.get_all(current_user="bo", ohne_ignorierte=True) == []
    with datenbank.get_session() as s:
        assert s.scalar(select(func.count()).select_from(BraunbrockenWegZeile)) == 1


def test_wege_nur_am_braunbrocken(datenbank):  # noqa: F811
    gold = _fund(datenbank, "gold")

    with pytest.raises(NurFuerBraunbrocken):
        _repo(datenbank).weg_waehlen(gold, "bo", BraunbrockenWeg.MELDEN)


def test_fund_zu_aussage_haelt_den_weg_antworten_fest(datenbank):  # noqa: F811
    fund = _fund(datenbank)
    aussage = uuid.uuid4()
    repo = _repo(datenbank)

    ergebnis = repo.ziel_verknuepfen(fund, ZIEL_AUSSAGE, aussage, "bo")
    repo.ziel_verknuepfen(fund, ZIEL_AUSSAGE, aussage, "bo")

    assert ergebnis["aussage_ids"] == [str(aussage)]
    assert ergebnis["eigene_wege"] == ["antworten"]
    with pytest.raises(NurFuerBraunbrocken):
        repo.ziel_verknuepfen(fund, ZIEL_HERKUNFT, uuid.uuid4(), "bo")


def test_art_aendern_nur_einwerfer_und_ignoriert_wird_wieder_offen(
    datenbank,  # noqa: F811
):
    fund = _fund(datenbank, status="ignored")
    repo = _repo(datenbank)

    with pytest.raises(AktionNichtErlaubt):
        repo.art_setzen(fund, EinwurfArt.GOLD, "bo")
    ergebnis = repo.art_setzen(fund, EinwurfArt.GOLD, "kim")

    assert ergebnis["art"] == "gold"
    assert ergebnis["status"] == EinwurfStatus.OPEN.value


def test_braunbrocken_zaehlen_fuer_punkte(datenbank):  # noqa: F811
    eigener = _fund(datenbank, von="kim")
    _fund(datenbank, "gold", von="kim")
    _fund(datenbank, von="kim", status="discarded")
    fremder = _fund(datenbank, von="bo")
    repo = _repo(datenbank)
    repo.weg_waehlen(fremder, "kim", BraunbrockenWeg.MELDEN)
    repo.weg_waehlen(eigener, "kim", BraunbrockenWeg.IGNORIEREN)

    je_tag = PunkteRepository(_SitzungWieImDienst(datenbank)).braunbrocken_je_tag("kim")

    # ein abgelegter (ohne verworfenen, ohne Gold) und zwei Wege
    assert sum(je_tag.values()) == 3


def test_wege_und_ziele_gehen_mit_dem_einwurf(datenbank):  # noqa: F811
    fund = _fund(datenbank)
    repo = _repo(datenbank)
    repo.ziel_verknuepfen(fund, ZIEL_AUSSAGE, uuid.uuid4(), "bo")

    with datenbank.get_session() as s:
        s.execute(delete(Einwurf).where(Einwurf.id == fund))
    with datenbank.get_session() as s:
        assert s.scalar(select(func.count()).select_from(BraunbrockenWegZeile)) == 0
        assert s.scalar(select(func.count()).select_from(EinwurfZiel)) == 0


def test_loeschkommando_nimmt_wege_und_kennung_am_ziel(datenbank):  # noqa: F811
    fund = _fund(datenbank, von="kim")
    _repo(datenbank).ziel_verknuepfen(fund, ZIEL_AUSSAGE, uuid.uuid4(), "person-1")

    _loeschen(datenbank, "person-1")

    with datenbank.get_session() as s:
        assert s.scalar(select(func.count()).select_from(BraunbrockenWegZeile)) == 0
        assert s.scalar(select(EinwurfZiel.created_by)) is None
