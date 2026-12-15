"""
Punkteflug (services/punkteflug_service.py, Schalter ``punkteflug``): vorher und nachher
einer Aktion aus den Gesamtpunkten; ohne Schalter, ohne Sammeln oder bei unvollstaendigem
Stand gibt es keinen Flug, und ein Fehler beim Rechnen kostet die Aktion nichts.
"""

from dataclasses import replace

import pytest

from core.config import Settings
from domain.punkte import Punktestand
from services.punkte_service import KEINE_PUNKTE
from services.punkteflug_service import PunkteflugMesser

pytestmark = [pytest.mark.unit, pytest.mark.asyncio]

EINSTELLUNGEN = Settings(punkteflug_level_schwellen="30,80,150")


class FalschePunkte:
    """Liefert der Reihe nach die gegebenen Staende."""

    def __init__(self, *staende):
        self.staende = list(staende)
        self.abrufe = 0

    async def punkte(self, user_id):
        self.abrufe += 1
        stand = self.staende.pop(0)
        if isinstance(stand, Exception):
            raise stand
        return stand


def stand(gesamt: int) -> Punktestand:
    return Punktestand(tun=0, quests=0, wirkung=gesamt)


def messer(punkte, wirksam=True) -> PunkteflugMesser:
    return PunkteflugMesser(lambda: punkte, EINSTELLUNGEN, wirksam=lambda: wirksam)


async def test_vorher_und_nachher_ergeben_flug_mit_level_up():
    m = messer(FalschePunkte(stand(25), stand(40)))
    vorher = await m.vorher("p1")
    flug = await m.nachher("p1", vorher)
    assert (flug.punkte_dazu, flug.level_vorher, flug.stand.level) == (15, 1, 2)


async def test_ohne_schalter_kein_abruf_und_kein_flug():
    punkte = FalschePunkte()
    m = messer(punkte, wirksam=False)
    assert await m.vorher("p1") is None
    assert await m.nachher("p1", None) is None
    assert await m.nach_gutschrift("p1", 15) is None
    assert m.level(stand(100)) is None
    assert punkte.abrufe == 0


async def test_wer_nicht_sammelt_bekommt_keinen_flug():
    m = messer(FalschePunkte(KEINE_PUNKTE, KEINE_PUNKTE))
    assert await m.vorher("p1") is None
    assert await m.nach_gutschrift("p1", 15) is None
    assert m.level(KEINE_PUNKTE) is None


async def test_unvollstaendiger_stand_fliegt_nicht():
    # Fehlt eine Quelle, waere die Summe zu niedrig: kein falscher Sprung im Level
    m = messer(FalschePunkte(stand(25), replace(stand(40), vollstaendig=False)))
    vorher = await m.vorher("p1")
    assert await m.nachher("p1", vorher) is None


async def test_ohne_vorher_kein_nachher_abruf():
    punkte = FalschePunkte()
    assert await messer(punkte).nachher("p1", None) is None
    assert punkte.abrufe == 0


async def test_fehler_beim_rechnen_kostet_die_aktion_nichts():
    m = messer(
        FalschePunkte(RuntimeError("weg"), RuntimeError("weg"), RuntimeError("x"))
    )
    assert await m.vorher("p1") is None
    assert await m.nachher("p1", 10) is None
    assert await m.nach_gutschrift("p1", 5) is None


async def test_nach_gutschrift_rechnet_vorher_aus_dem_neuen_stand():
    # Haeppchen: Der Dienst kennt die Gutschrift, ein Abruf genuegt
    punkte = FalschePunkte(stand(35))
    flug = await messer(punkte).nach_gutschrift("p1", 15)
    assert (flug.punkte_dazu, flug.level_vorher, flug.stand.level) == (15, 1, 2)
    assert punkte.abrufe == 1


async def test_nach_gutschrift_ohne_neue_punkte_zeigt_nur_den_stand():
    flug = await messer(FalschePunkte(stand(35))).nach_gutschrift("p1", 0)
    assert (flug.punkte_dazu, flug.level_up) == (0, False)


def test_level_fuer_den_eigenen_punktestand():
    lvl = messer(FalschePunkte()).level(stand(100))
    assert (lvl.level, lvl.im_level, lvl.spanne) == (3, 20, 70)
