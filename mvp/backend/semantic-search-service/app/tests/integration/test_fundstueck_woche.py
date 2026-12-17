"""
Fundstueck-Woche gegen ein echtes PostgreSQL: Art, Wege, Fund -> Aussage, Sichtbarkeit,
Punkte-Quelle und Loeschen. Wegwerf-Schema aus der Fixture ``datenbank`` von
``test_loeschkommando.py``.
"""

import uuid
from datetime import date, datetime, timedelta, timezone
from unittest.mock import AsyncMock, MagicMock

import pytest
from sqlalchemy import delete, func, select, update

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
    BraunbrockenWegSumme,
    Einwurf,
    EinwurfThemaZeile,
    EinwurfZiel,
    FundAussage,
)
from repositories.einwurf_repository import EinwurfRepository
from repositories.fund_aussagen_repository import FundAussagenRepository
from repositories.punkte_repository import PunkteRepository
from services.fund_aussagen_service import FundAussagenService
from tests.integration.test_cc0_wortlaut import _SitzungWieImDienst
from tests.integration.test_loeschkommando import _loeschen, datenbank  # noqa: F401

pytestmark = pytest.mark.integration

EIGENE = "Wärmepumpen lohnen sich im Altbau nicht, wird behauptet."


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


def test_aussage_wartet_und_zaehlt_den_weg_antworten(datenbank):  # noqa: F811
    fund = _fund(datenbank)
    repo = _repo(datenbank)

    ergebnis = repo.aussage_vormerken(fund, "bo", EIGENE, ["klima"])

    assert ergebnis["aussage_wartet"] is True
    assert ergebnis["aussage_ids"] == []
    assert list(_summen(datenbank).values()) == [1]
    with pytest.raises(NurFuerBraunbrocken):
        repo.aussage_vormerken(_fund(datenbank, "gold"), "bo", EIGENE)


@pytest.mark.asyncio
async def test_aussage_erscheint_erst_nach_der_wartezeit(datenbank):  # noqa: F811
    fund = _fund(datenbank)
    repo = _repo(datenbank)
    repo.aussage_vormerken(fund, "bo", EIGENE, ["klima"])
    aussage_id = uuid.uuid4()
    statements = MagicMock(
        vorab_anlegen=AsyncMock(return_value=(True, aussage_id, EIGENE))
    )
    dienst = FundAussagenService(
        FundAussagenRepository(_SitzungWieImDienst(datenbank)),
        statements,
        MagicMock(),
        None,
        wartezeit=lambda: timedelta(hours=24),
        punkte_eingewilligt=lambda user_id: True,
    )
    jetzt = datetime.now(timezone.utc)

    assert await dienst.faellige_anlegen(jetzt) == 0
    statements.vorab_anlegen.assert_not_awaited()

    assert await dienst.faellige_anlegen(jetzt + timedelta(hours=25)) == 1
    statements.vorab_anlegen.assert_awaited_once_with(EIGENE, "bo")
    ergebnis = repo.get_all(current_user="kim", art="braun")[0]
    assert ergebnis["aussage_ids"] == [str(aussage_id)]
    assert ergebnis["aussage_wartet"] is False


@pytest.mark.asyncio
async def test_verworfener_braunbrocken_laesst_die_aussage_nicht_erscheinen(
    datenbank,  # noqa: F811
):
    fund = _fund(datenbank)
    _repo(datenbank).aussage_vormerken(fund, "bo", EIGENE)
    with datenbank.get_session() as s:
        s.execute(update(Einwurf).where(Einwurf.id == fund).values(status="discarded"))
    statements = MagicMock(vorab_anlegen=AsyncMock())
    dienst = FundAussagenService(
        FundAussagenRepository(_SitzungWieImDienst(datenbank)),
        statements,
        MagicMock(),
        wartezeit=lambda: timedelta(hours=24),
        punkte_eingewilligt=lambda user_id: True,
    )

    await dienst.faellige_anlegen(datetime.now(timezone.utc) + timedelta(days=2))

    statements.vorab_anlegen.assert_not_awaited()
    with datenbank.get_session() as s:
        assert s.scalar(select(func.count()).select_from(FundAussage)) == 0


@pytest.mark.asyncio
async def test_loeschfrist_ohne_antwort_nach_365_tagen(datenbank):  # noqa: F811
    fund = _fund(datenbank)
    ohne, mit = uuid.uuid4(), uuid.uuid4()
    alt = datetime.now(timezone.utc) - timedelta(days=400)
    with datenbank.get_session() as s:
        for aussage_id in (ohne, mit):
            s.add(
                FundAussage(
                    id=uuid.uuid4(),
                    raw_input_id=fund,
                    user_id="bo",
                    text=EIGENE,
                    angelegt_am=alt,
                    aussage_id=aussage_id,
                    neu=True,
                )
            )
        # Juenger als die Frist: bleibt
        s.add(
            FundAussage(
                id=uuid.uuid4(),
                raw_input_id=fund,
                user_id="bo",
                text=EIGENE,
                aussage_id=uuid.uuid4(),
                neu=True,
            )
        )
    moderation = MagicMock(delete_content=AsyncMock(return_value=True))
    dienst = FundAussagenService(
        FundAussagenRepository(_SitzungWieImDienst(datenbank)),
        MagicMock(mit_kommentar=AsyncMock(return_value={mit})),
        moderation,
        wartezeit=lambda: timedelta(hours=24),
    )

    assert await dienst.ohne_antwort_loeschen(datetime.now(timezone.utc).date()) == 1

    moderation.delete_content.assert_awaited_once_with(str(ohne), "statement", None)
    with datenbank.get_session() as s:
        zeilen = {
            z.aussage_id: z
            for z in s.execute(
                select(
                    FundAussage.aussage_id,
                    FundAussage.beantwortet,
                    FundAussage.text,
                    FundAussage.themen,
                    FundAussage.raw_input_id,
                    FundAussage.user_id,
                )
            )
        }
    # Die juengere und die beantwortete bleiben; die beantwortete ohne Text, Themen und
    # Einwurf, nur fuer die Punkte (Jura 18.12.2026, S7)
    assert ohne not in zeilen and len(zeilen) == 2
    behalten = zeilen[mit]
    assert behalten.beantwortet is True
    assert (behalten.text, behalten.themen, behalten.raw_input_id) == (None, None, None)
    assert behalten.user_id == "bo"
    assert PunkteRepository(_SitzungWieImDienst(datenbank)).braunbrocken_je_tag("bo")
    # Ein zweiter Lauf fragt sie nicht noch einmal
    moderation.delete_content.reset_mock()
    assert await dienst.ohne_antwort_loeschen(datetime.now(timezone.utc).date()) == 0
    moderation.delete_content.assert_not_awaited()


def test_punkte_fuers_ablegen_und_die_erschienene_aussage_nicht_je_weg(
    datenbank,  # noqa: F811
):
    eigener = _fund(datenbank, von="kim")
    _fund(datenbank, "gold", von="kim")
    _fund(datenbank, von="kim", status="discarded")
    fremder = _fund(datenbank, von="bo")
    repo = _repo(datenbank)
    repo.weg_waehlen(fremder, BraunbrockenWeg.MELDEN, "kim")
    repo.weg_waehlen(eigener, BraunbrockenWeg.IGNORIEREN, "kim")
    repo.aussage_vormerken(fremder, "kim", EIGENE)
    repo.aussage_vormerken(fremder, "kim", EIGENE + " Zweitens.")
    with datenbank.get_session() as s:
        # Eine erschienen (neu), eine wartet noch
        zeile = s.execute(select(FundAussage).limit(1)).scalar_one()
        zeile.aussage_id, zeile.neu = uuid.uuid4(), True

    je_tag = PunkteRepository(_SitzungWieImDienst(datenbank)).braunbrocken_je_tag("kim")

    # ein abgelegter (ohne verworfenen, ohne Gold) und eine erschienene Aussage
    assert sum(je_tag.values()) == 2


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


def test_ziele_gehen_mit_dem_einwurf_erschienene_aussagen_bleiben(
    datenbank,  # noqa: F811
):
    fund = _fund(datenbank, "gold")
    braun = _fund(datenbank)
    repo = _repo(datenbank)
    repo.herkunft_anhaengen(fund, uuid.uuid4(), "bo")
    repo.aussage_vormerken(braun, "bo", EIGENE)

    with datenbank.get_session() as s:
        s.execute(delete(Einwurf).where(Einwurf.id.in_([fund, braun])))
    with datenbank.get_session() as s:
        assert s.scalar(select(func.count()).select_from(EinwurfZiel)) == 0
        # Die Zeile bleibt fuer die Frist, ohne Einwurf; wartend erscheint sie nicht
        assert s.scalar(select(FundAussage.raw_input_id)) is None


def test_loeschkommando_nimmt_wartende_aussagen_und_kennungen(
    datenbank,  # noqa: F811
):
    fund = _fund(datenbank, von="kim")
    repo = _repo(datenbank)
    repo.herkunft_anhaengen(_fund(datenbank, "gold"), uuid.uuid4(), "person-1")
    repo.aussage_vormerken(fund, "person-1", EIGENE)
    repo.aussage_vormerken(fund, "person-1", EIGENE + " Zweitens.")
    with datenbank.get_session() as s:
        zeile = s.execute(select(FundAussage).limit(1)).scalar_one()
        zeile.aussage_id, zeile.neu = uuid.uuid4(), True

    _loeschen(datenbank, "person-1")

    with datenbank.get_session() as s:
        assert s.scalar(select(EinwurfZiel.created_by)) is None
        zeilen = s.execute(select(FundAussage)).scalars().all()
        assert [(z.user_id, z.aussage_id is not None) for z in zeilen] == [(None, True)]


def test_loeschauftrag_nimmt_wartende_aussagen_vor_qdrant(datenbank):  # noqa: F811
    """Jura 18.12.2026, S6: vor dem Anonymisieren, sonst legt der Lauf eine dazwischen an."""
    from repositories.loeschauftrag_repository import (
        Loeschauftrag,
        LoeschauftragRepository,
    )

    fund = _fund(datenbank, von="kim")
    repo = _repo(datenbank)
    repo.aussage_vormerken(fund, "person-1", EIGENE)
    repo.aussage_vormerken(fund, "person-2", EIGENE)
    jetzt = datetime.now(timezone.utc)
    auftrag = Loeschauftrag(
        id=uuid.uuid4(),
        user_id="person-1",
        angelegt_am=jetzt,
        frist=jetzt + timedelta(days=7),
        erledigt_am=None,
    )

    n = LoeschauftragRepository(
        _SitzungWieImDienst(datenbank)
    ).wartende_fund_aussagen_loeschen(auftrag)

    assert n == 1
    with datenbank.get_session() as s:
        assert s.scalars(select(FundAussage.user_id)).all() == ["person-2"]


def test_widerruf_der_punkte_nimmt_die_kennung_an_erschienenen(datenbank):  # noqa: F811
    """Jura 18.12.2026, A4: wartende behalten sie (Autorin), erschienene verlieren sie."""
    fund = _fund(datenbank, von="kim")
    repo = _repo(datenbank)
    repo.aussage_vormerken(fund, "bo", EIGENE)
    repo.aussage_vormerken(fund, "bo", EIGENE + " Zweitens.")
    repo.aussage_vormerken(fund, "ida", EIGENE)
    with datenbank.get_session() as s:
        zeile = s.execute(
            select(FundAussage).where(FundAussage.user_id == "bo").limit(1)
        ).scalar_one()
        zeile.aussage_id, zeile.neu = uuid.uuid4(), True

    n = FundAussagenRepository(_SitzungWieImDienst(datenbank)).punkte_vergessen("bo")

    assert n == 1
    with datenbank.get_session() as s:
        zeilen = s.execute(
            select(FundAussage.user_id, FundAussage.aussage_id.isnot(None))
        ).all()
    assert sorted(zeilen, key=str) == sorted(
        [(None, True), ("bo", False), ("ida", False)], key=str
    )
    assert (
        PunkteRepository(_SitzungWieImDienst(datenbank)).braunbrocken_je_tag("bo") == {}
    )


@pytest.mark.asyncio
async def test_widerruf_vor_dem_erscheinen_laesst_keine_kennung_zurueck(
    datenbank,  # noqa: F811
):
    """
    Jura 18.12.2026, A4: Erst Widerruf der Punkte, dann erscheint die wartende Aussage.
    Die Person bleibt Autorin, an der Zeile steht keine Kennung, Punkte gibt es keine.
    """
    from domain.punkte_einwilligung import AKTUELLER_WORTLAUT
    from repositories.punkte_einwilligung_repository import (
        PunkteEinwilligungRepository,
    )

    einwilligung = PunkteEinwilligungRepository(_SitzungWieImDienst(datenbank))
    einwilligung.antworten("bo", True, AKTUELLER_WORTLAUT)
    fund = _fund(datenbank, von="kim")
    _repo(datenbank).aussage_vormerken(fund, "bo", EIGENE)
    fund_aussagen = FundAussagenRepository(_SitzungWieImDienst(datenbank))

    # Widerruf, waehrend die Aussage wartet (wie spielgefuehl_service.zuruecknehmen)
    einwilligung.antworten("bo", False, AKTUELLER_WORTLAUT)
    fund_aussagen.punkte_vergessen("bo")
    with datenbank.get_session() as s:
        assert s.scalar(select(FundAussage.user_id)) == "bo"

    statements = MagicMock(
        vorab_anlegen=AsyncMock(return_value=(True, uuid.uuid4(), EIGENE))
    )
    dienst = FundAussagenService(
        fund_aussagen,
        statements,
        MagicMock(),
        wartezeit=lambda: timedelta(hours=24),
        punkte_eingewilligt=einwilligung.eingewilligt,
    )

    assert (
        await dienst.faellige_anlegen(datetime.now(timezone.utc) + timedelta(days=2))
        == 1
    )

    statements.vorab_anlegen.assert_awaited_once_with(EIGENE, "bo")
    with datenbank.get_session() as s:
        zeile = s.execute(select(FundAussage.user_id, FundAussage.aussage_id)).one()
    assert zeile.user_id is None and zeile.aussage_id is not None
    assert (
        PunkteRepository(_SitzungWieImDienst(datenbank)).braunbrocken_je_tag("bo") == {}
    )
