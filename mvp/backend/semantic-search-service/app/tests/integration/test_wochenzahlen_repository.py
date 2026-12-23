"""Wochenzahlen gegen ein echtes PostgreSQL: Eintraege je Zeitraum, Grenzen halboffen."""

from datetime import datetime, timedelta, timezone

import pytest

from infrastructure.database.models import Base, Einwurf, Satz
from repositories.wochenzahlen_repository import WochenzahlenRepository

pytestmark = pytest.mark.integration

VON = datetime(2026, 12, 14, tzinfo=timezone.utc)
BIS = VON + timedelta(weeks=1)


@pytest.fixture
def db(wegwerf_schema):
    Base.metadata.create_all(
        wegwerf_schema.engine, tables=[Einwurf.__table__, Satz.__table__]
    )
    return wegwerf_schema


def test_einwuerfe_und_saetze_im_zeitraum(db):
    zeiten = (VON - timedelta(seconds=1), VON, BIS - timedelta(seconds=1), BIS)
    with db.get_session() as s:
        for i, zeit in enumerate(zeiten):
            einwurf = Einwurf(content="x", submitted_by="a", created_at=zeit)
            s.add(einwurf)
            s.flush()
            s.add(
                Satz(
                    raw_input_id=einwurf.id,
                    user_id=f"p{i}",
                    sentence="y",
                    updated_at=zeit,
                )
            )

    repository = WochenzahlenRepository(db)

    assert repository.einwuerfe(VON, BIS) == 2
    assert repository.saetze(VON, BIS) == 2
    # Startkonten zaehlen nicht (im Zeitraum liegen "p1" und "p2")
    assert repository.saetze(VON, BIS, ["p1"]) == 1
    assert repository.einwuerfe(VON, BIS, ["a"]) == 0
