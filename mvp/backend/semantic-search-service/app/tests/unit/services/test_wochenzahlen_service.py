"""Wochenzahlen der Admins: je Kalenderwoche nur Zahlen, die laufende zuerst."""

from datetime import date, datetime, timezone
from unittest.mock import AsyncMock, Mock

import pytest

from services.wochenzahlen_service import WOCHEN, Tageszahl, WochenzahlenService

pytestmark = pytest.mark.unit

# Mittwoch
HEUTE = date(2026, 12, 23)


@pytest.mark.asyncio
async def test_wochen_ab_montag_die_laufende_zuerst():
    beitraege = AsyncMock(return_value=3)
    bestand = Mock()
    bestand.einwuerfe.return_value = 4
    bestand.saetze.return_value = 5
    haeppchen = Mock()
    haeppchen.wochen.return_value = {date(2026, 12, 14): 9}

    zeilen = await WochenzahlenService(beitraege, bestand, haeppchen, {"start"}).wochen(
        heute=HEUTE
    )

    assert len(zeilen) == WOCHEN
    assert [(z.woche_ab, z.laeuft, z.haeppchen) for z in zeilen[:2]] == [
        (date(2026, 12, 21), True, 0),
        (date(2026, 12, 14), False, 9),
    ]
    assert (zeilen[0].beitraege, zeilen[0].einwuerfe, zeilen[0].saetze) == (3, 4, 5)
    assert beitraege.await_args_list[1].args == (
        datetime(2026, 12, 14, tzinfo=timezone.utc),
        datetime(2026, 12, 21, tzinfo=timezone.utc),
        ["start"],
    )
    assert bestand.einwuerfe.call_args.args[2] == ["start"]
    assert bestand.saetze.call_args.args[2] == ["start"]
    haeppchen.wochen.assert_called_once_with(date(2026, 11, 2), date(2026, 12, 21))


@pytest.mark.asyncio
async def test_tage_ohne_haeppchen_der_heutige_zuerst():
    beitraege = AsyncMock(return_value=1)
    bestand = Mock()
    bestand.einwuerfe.return_value = 2
    bestand.saetze.return_value = 0

    zeilen = await WochenzahlenService(beitraege, bestand, Mock(), {"start"}).tage(
        3, HEUTE
    )

    assert zeilen == [
        Tageszahl(date(2026, 12, 23), True, 1, 2, 0),
        Tageszahl(date(2026, 12, 22), False, 1, 2, 0),
        Tageszahl(date(2026, 12, 21), False, 1, 2, 0),
    ]
    assert bestand.saetze.call_args.args == (
        datetime(2026, 12, 21, tzinfo=timezone.utc),
        datetime(2026, 12, 22, tzinfo=timezone.utc),
        ["start"],
    )


@pytest.mark.asyncio
async def test_haeppchen_je_tag_erst_ab_dem_einschalten():
    bestand = Mock()
    bestand.einwuerfe.return_value = 0
    bestand.saetze.return_value = 0
    je_tag = Mock(return_value=(date(2026, 12, 22), {date(2026, 12, 23): 4}))

    zeilen = await WochenzahlenService(
        AsyncMock(return_value=0), bestand, Mock(), haeppchen_tage=je_tag
    ).tage(3, HEUTE)

    assert [z.haeppchen for z in zeilen] == [4, 0, None]
    je_tag.assert_called_once_with(date(2026, 12, 21))
