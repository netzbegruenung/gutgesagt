"""Der kurze Zwischenspeicher je Schluessel (services/kurz_gemerkt.py)."""

import asyncio

import pytest

from services.kurz_gemerkt import KurzGemerkt

pytestmark = [pytest.mark.unit, pytest.mark.asyncio]


async def test_gleichzeitige_rechnen_einmal_und_neu_nach_ablauf():
    jetzt = [0.0]
    gemerkt = KurzGemerkt(120, uhr=lambda: jetzt[0])
    aufrufe = []

    async def berechnen():
        aufrufe.append(1)
        await asyncio.sleep(0)
        return len(aufrufe)

    assert (
        await asyncio.gather(*(gemerkt.holen("klima", berechnen) for _ in range(5)))
        == [1] * 5
    )
    jetzt[0] = 121
    assert await gemerkt.holen("klima", berechnen) == 2


async def test_ein_langsamer_schluessel_haelt_andere_nicht_auf():
    gemerkt = KurzGemerkt(120)
    weiter = asyncio.Event()

    async def langsam():
        await weiter.wait()
        return "klima"

    async def schnell():
        return "verkehr"

    wartet = asyncio.create_task(gemerkt.holen("klima", langsam))
    await asyncio.sleep(0)
    assert await asyncio.wait_for(gemerkt.holen("verkehr", schnell), 1) == "verkehr"
    weiter.set()
    assert await wartet == "klima"


async def test_fehler_wird_nicht_gemerkt():
    gemerkt = KurzGemerkt(120)

    async def kaputt():
        raise RuntimeError("weg")

    async def gut():
        return 1

    with pytest.raises(RuntimeError):
        await gemerkt.holen("klima", kaputt)
    assert await gemerkt.holen("klima", gut) == 1
