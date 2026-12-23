"""
Fundstueck-Feature gegen ein echtes PostgreSQL: Art, Wege (nur Summen), Herkunft, Sichtbarkeit,
Punkte-Quelle und Loeschen. Wegwerf-Schema aus der Fixture ``datenbank`` von
``test_loeschkommando.py``.
"""

import uuid
from datetime import date, datetime, timedelta, timezone

import pytest
from sqlalchemy import delete, func, select, text

from domain.models.einwurf import (
    LAGEBILD_AB,
    AktionNichtErlaubt,
    BraunbrockenWeg,
    EinwurfArt,
    EinwurfNichtGefunden,
    EinwurfStatus,
    NurFuerBraunbrocken,
)
from infrastructure.database.models import (
    AusformuliertIn,
    BraunbrockenWegSumme,
    Einwurf,
    EinwurfThemaZeile,
    EinwurfZiel,
)
from repositories.einwurf_repository import EinwurfRepository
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


def _summen(datenbank):  # noqa: F811
    with datenbank.get_session() as s:
        return {
            (z.monat, z.weg): z.anzahl
            for z in s.execute(select(BraunbrockenWegSumme)).scalars()
        }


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


def test_ignorieren_setzt_den_status_ohne_person_und_zaehlt_nur_die_summe(
    datenbank,  # noqa: F811
):
    fund = _fund(datenbank)
    repo = _repo(datenbank)

    repo.weg_waehlen(fund, BraunbrockenWeg.IGNORIEREN, "bo")
    ergebnis = repo.weg_waehlen(fund, BraunbrockenWeg.IGNORIEREN, "bo")
    repo.weg_waehlen(fund, BraunbrockenWeg.MELDEN, "kim")

    assert ergebnis["status"] == EinwurfStatus.IGNORED.value
    assert "eigene_wege" not in ergebnis
    assert repo.get_all(current_user="bo", ohne_ignorierte=True) == []
    monat = datetime.now(timezone.utc).date().replace(day=1)
    assert _summen(datenbank) == {(monat, "ignorieren"): 2, (monat, "melden"): 1}
    # Die Summen-Tabelle hat nur Monat, Weg und Anzahl
    assert {c.name for c in BraunbrockenWegSumme.__table__.columns} == {
        "monat",
        "weg",
        "anzahl",
    }


def test_lagebild_zeigt_keine_zellen_unter_zehn(datenbank):  # noqa: F811
    with datenbank.get_session() as s:
        s.add(BraunbrockenWegSumme(monat=date(2026, 11, 1), weg="melden", anzahl=9))
        s.add(
            BraunbrockenWegSumme(
                monat=date(2026, 11, 1), weg="ignorieren", anzahl=LAGEBILD_AB
            )
        )

    assert _repo(datenbank).lagebild(datetime(2026, 12, 18, tzinfo=timezone.utc)) == [
        {"monat": "2026-11", "weg": "ignorieren", "anzahl": LAGEBILD_AB}
    ]


def test_lagebild_zeigt_den_laufenden_monat_nicht(datenbank):  # noqa: F811
    # Jura 18.12.2026, M2: erst wenn der Monat zu Ende ist
    with datenbank.get_session() as s:
        s.add(BraunbrockenWegSumme(monat=date(2026, 12, 1), weg="melden", anzahl=40))

    repo = _repo(datenbank)
    assert repo.lagebild(datetime(2026, 12, 31, 23, 0, tzinfo=timezone.utc)) == []
    assert repo.lagebild(datetime(2027, 1, 1, 0, 5, tzinfo=timezone.utc)) == [
        {"monat": "2026-12", "weg": "melden", "anzahl": 40}
    ]


def test_wege_nur_am_braunbrocken(datenbank):  # noqa: F811
    gold = _fund(datenbank, "gold")

    with pytest.raises(NurFuerBraunbrocken):
        _repo(datenbank).weg_waehlen(gold, BraunbrockenWeg.MELDEN, "bo")
    assert _summen(datenbank) == {}


def test_antworten_zaehlt_nur_die_summe_und_legt_nichts_an(datenbank):  # noqa: F811
    """Sebastian 18.12.2026: Die Aussage entsteht im Beitragsformular, hier nur die Summe."""
    fund = _fund(datenbank)
    repo = _repo(datenbank)

    ergebnis = repo.weg_waehlen(fund, BraunbrockenWeg.ANTWORTEN, "bo")

    assert ergebnis["status"] == EinwurfStatus.OPEN.value
    assert "aussage_ids" not in ergebnis
    assert list(_summen(datenbank).values()) == [1]
    with datenbank.get_session() as s:
        tabellen = {
            r[0]
            for r in s.execute(
                text(
                    "SELECT tablename FROM pg_tables WHERE schemaname = current_schema()"
                )
            )
        }
    assert "fund_aussagen" not in tabellen
    assert "braunbrocken_wege" not in tabellen


def test_punkte_nur_fuers_ablegen_nicht_je_weg(
    datenbank,  # noqa: F811
):
    eigener = _fund(datenbank, von="kim")
    _fund(datenbank, "gold", von="kim")
    _fund(datenbank, von="kim", status="discarded")
    fremder = _fund(datenbank, von="bo")
    repo = _repo(datenbank)
    repo.weg_waehlen(fremder, BraunbrockenWeg.MELDEN, "kim")
    repo.weg_waehlen(eigener, BraunbrockenWeg.IGNORIEREN, "kim")
    repo.weg_waehlen(fremder, BraunbrockenWeg.ANTWORTEN, "kim")

    je_tag = PunkteRepository(_SitzungWieImDienst(datenbank)).braunbrocken_je_tag("kim")

    # ein abgelegter (ohne verworfenen, ohne Gold); die Aussage aus Antworten ist ein
    # normaler Beitrag und zaehlt dort
    assert sum(je_tag.values()) == 1


def test_weiterer_tipp_ignoriert_ohne_zu_zaehlen(datenbank):  # noqa: F811
    """#1148: Nur der erste Tipp je Ansicht zaehlt, Ignorieren wirkt trotzdem."""
    fund = _fund(datenbank)

    ergebnis = _repo(datenbank).weg_waehlen(
        fund, BraunbrockenWeg.IGNORIEREN, "bo", zaehlen=False
    )

    assert ergebnis["status"] == EinwurfStatus.IGNORED.value
    assert _summen(datenbank) == {}


def test_ausformulierter_braunbrocken_bringt_punkte_nur_einmal(
    datenbank,  # noqa: F811
):
    """#1148: Ein Braunbrocken zaehlt beim Ablegen, ein Goldnugget beim Ausformulieren."""
    with datenbank.get_session() as s:
        for fund in (
            _fund(datenbank, "braun", status="processed"),
            _fund(datenbank, "gold", status="processed"),
        ):
            s.add(
                AusformuliertIn(
                    raw_input_id=fund,
                    content_id=uuid.uuid4(),
                    content_type="commentary",
                    created_by="bo",
                )
            )
    punkte = PunkteRepository(_SitzungWieImDienst(datenbank))
    bis = datetime.now(timezone.utc) + timedelta(days=1)

    ausformuliert = punkte.einwuerfe_ausformuliert_je_tag("kim", bis=bis)

    assert sum(punkte.braunbrocken_je_tag("kim").values()) == 1
    assert sum(ausformuliert.values()) == 1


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


def test_herkunft_anhaengen_und_loesen(datenbank):  # noqa: F811
    gold = _fund(datenbank, "gold")
    beitrag = uuid.uuid4()
    repo = _repo(datenbank)

    assert repo.herkunft_anhaengen(gold, beitrag, "bo")["herkunft_ids"] == [
        str(beitrag)
    ]
    with pytest.raises(AktionNichtErlaubt):
        repo.herkunft_loesen(gold, beitrag, "kim")
    assert repo.herkunft_loesen(gold, beitrag, "bo")["herkunft_ids"] == []
    with pytest.raises(EinwurfNichtGefunden):
        repo.herkunft_loesen(gold, beitrag, "bo")

    repo.herkunft_anhaengen(gold, beitrag, "bo")
    assert (
        repo.herkunft_loesen(gold, beitrag, "kim", ist_admin=True)["herkunft_ids"] == []
    )
    with pytest.raises(NurFuerBraunbrocken):
        repo.herkunft_anhaengen(_fund(datenbank), beitrag, "bo")


def test_ziele_gehen_mit_dem_einwurf(
    datenbank,  # noqa: F811
):
    fund = _fund(datenbank, "gold")
    repo = _repo(datenbank)
    repo.herkunft_anhaengen(fund, uuid.uuid4(), "bo")

    with datenbank.get_session() as s:
        s.execute(delete(Einwurf).where(Einwurf.id == fund))
    with datenbank.get_session() as s:
        assert s.scalar(select(func.count()).select_from(EinwurfZiel)) == 0
