"""Vorgangszaehler gegen ein echtes PostgreSQL: hochzaehlen, lesen, Frist."""

from datetime import date, datetime, timezone

import pytest

from infrastructure.database.models import Base, VorgangJeTag
from repositories.vorgaenge_repository import VorgaengeRepository

pytestmark = pytest.mark.integration


def test_zaehlen_lesen_loeschen(wegwerf_schema):
    Base.metadata.create_all(wegwerf_schema.engine, tables=[VorgangJeTag.__table__])
    repository = VorgaengeRepository(wegwerf_schema)
    alt, neu = date(2025, 12, 1), date(2026, 12, 23)

    for tag in (alt, neu, neu):
        repository.zaehlen(tag, "anmeldung", "angefangen")

    assert repository.ab(neu) == [(neu, "anmeldung", "angefangen", 2)]
    assert repository.loeschen_vor(datetime(2026, 1, 1, tzinfo=timezone.utc)) == 1
    assert repository.ab(alt) == [(neu, "anmeldung", "angefangen", 2)]
