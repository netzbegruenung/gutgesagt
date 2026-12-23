"""Einstiegs-Auswertung gegen ein echtes PostgreSQL: nur Konten ab dem Tag."""

from datetime import datetime, timedelta, timezone

import pytest

from infrastructure.database.models import (
    Art9EinwilligungZeile,
    Art9OhneEinwilligungZeile,
    AuswertungWiderspruchZeile,
    Base,
    Einwurf,
    HaeppchenGeuebtZeile,
    HaeppchenTag,
    NutzungsbedingungenZustimmungZeile,
    Satz,
)
from repositories.einstiegs_auswertung_repository import EinstiegsAuswertungRepository
from repositories.haeppchen_zaehler_repository import HaeppchenZaehlerRepository

pytestmark = pytest.mark.integration

AB = datetime(2027, 1, 4, tzinfo=timezone.utc)


def test_nur_konten_mit_erster_zustimmung_ab_dem_tag(wegwerf_schema):
    Base.metadata.create_all(
        wegwerf_schema.engine,
        tables=[
            m.__table__
            for m in (
                Art9EinwilligungZeile,
                Art9OhneEinwilligungZeile,
                AuswertungWiderspruchZeile,
                Einwurf,
                HaeppchenGeuebtZeile,
                NutzungsbedingungenZustimmungZeile,
                Satz,
            )
        ],
    )
    nach = AB + timedelta(days=1)
    with wegwerf_schema.get_session() as s:
        for kennung, zeit in (
            ("alt", AB - timedelta(days=1)),
            ("alt", nach),
            ("neu", nach),
            ("start", nach),
        ):
            s.add(
                NutzungsbedingungenZustimmungZeile(
                    user_id=kennung, stand=str(zeit), zugestimmt_am=zeit
                )
            )
        s.add(
            Art9EinwilligungZeile(
                user_id="neu", wortlaut="2026-12-23", eingewilligt_am=nach
            )
        )
        s.add(Einwurf(content="x", submitted_by="neu", created_at=nach))

    daten = EinstiegsAuswertungRepository(wegwerf_schema).zeitpunkte(AB, ["start"])

    assert list(daten.zugestimmt) == ["neu"]
    assert daten.art9["neu"][0][0] == "2026-12-23"
    assert daten.eintraege == {"neu": [nach]}


def test_haeppchen_je_tag_zaehlen_lesen_loeschen(wegwerf_schema):
    Base.metadata.create_all(wegwerf_schema.engine, tables=[HaeppchenTag.__table__])
    repository = HaeppchenZaehlerRepository(wegwerf_schema)
    for art in ("a", "a", "b"):
        repository.zaehlen_tag(AB.date(), art)

    assert repository.tage(AB.date()) == {AB.date(): 3}
    assert repository.tage_loeschen_vor(AB + timedelta(days=1)) == 2
