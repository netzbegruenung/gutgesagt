"""Einstiegs-Auswertung: wer zaehlt, Runden, Zusammenfassen, nur Wochen nach dem Einschalten."""

from datetime import date, datetime, timedelta, timezone
from unittest.mock import AsyncMock, Mock

import pytest

from repositories.einstiegs_auswertung_repository import Zeitpunkte
from services.einstiegs_auswertung_service import (
    EinstiegsAuswertungService,
    erste_woche,
    gerundet,
    konten,
    zeilen,
)

pytestmark = pytest.mark.unit

# Montag
AB = date(2027, 1, 4)
NEU = "2026-12-23"


def um(tag: date, stunde: int = 12) -> datetime:
    return datetime(tag.year, tag.month, tag.day, stunde, tzinfo=timezone.utc)


def daten(anzahl: int, wortlaut: str = NEU, ab: date = AB) -> Zeitpunkte:
    d = Zeitpunkte()
    for i in range(anzahl):
        k = f"{ab}-{i}"
        d.zugestimmt[k] = um(ab, 9)
        d.art9[k] = [(wortlaut, um(ab, 10), None)]
        d.eintraege[k] = [um(ab + timedelta(days=2)), um(ab + timedelta(days=15))]
    return d


@pytest.mark.parametrize(
    "zahl,erwartet", [(0, None), (4, None), (5, 5), (7, 5), (8, 10), (12, 10), (13, 15)]
)
def test_gerundet(zahl, erwartet):
    assert gerundet(zahl) == erwartet


def test_erste_woche_beginnt_nach_dem_einschalten():
    assert erste_woche(date(2027, 1, 4)) == date(2027, 1, 11)
    assert erste_woche(date(2027, 1, 3)) == date(2027, 1, 4)


def test_wer_nicht_zaehlt():
    d = daten(5)
    namen = list(d.zugestimmt)
    d.widerspruch.add(namen[0])
    d.art9[namen[1]].append((NEU, um(AB, 11), um(AB, 12)))
    d.eintraege[namen[2]].append(um(AB, 8))
    d.art9[namen[3]].insert(0, ("2026-11-19", um(AB, 8), um(AB, 8)))

    assert len(konten(d, [])) == 1
    # Ein Beitrag vor der ersten Zustimmung schliesst ebenfalls aus.
    assert konten(d, [(namen[4], um(AB - timedelta(days=1)))]) == []


def test_alter_wortlaut_zaehlt_nur_in_den_ersten_beiden_stufen():
    zeile = zeilen(konten(daten(10, "2026-11-19"), []), AB, AB + timedelta(weeks=5))[-1]

    assert (zeile.zugestimmt, zeile.eingewilligt) == (10, 10)
    assert (zeile.beigetragen, zeile.mehrtaegig, zeile.wieder) == (None, None, None)
    assert zeile.median_tage is None


@pytest.mark.parametrize("alt", ["2026-11-13", "2026-11-19"])
def test_konten_mit_altem_wortlaut_aendern_keine_beitragsstufe(alt):
    """Zusage der Datenschutzerklaerung: Ein weiterer Zweck nutzt die Mitwirkung erst
    nach Zustimmung zum neuen Wortlaut (Jura 23.12.2026)."""
    neue = daten(10)
    alle, alte = daten(10), daten(10, alt, ab=AB + timedelta(days=1))
    beitraege = []
    for kennung in alte.zugestimmt:
        alte.geuebt[kennung] = {AB + timedelta(weeks=2)}
        beitraege.append((kennung, um(AB + timedelta(days=20))))
    for feld in ("zugestimmt", "art9", "eintraege", "geuebt"):
        getattr(alle, feld).update(getattr(alte, feld))
    heute = AB + timedelta(weeks=4)

    ohne = zeilen(konten(neue, []), AB, heute)[-1]
    mit = zeilen(konten(alle, beitraege), AB, heute)[-1]

    assert (mit.zugestimmt, mit.eingewilligt) == (20, 20)
    for stufe in ("beigetragen", "mehrtaegig", "wieder", "median_tage"):
        assert getattr(mit, stufe) == getattr(ohne, stufe), stufe


def test_neuer_wortlaut_zaehlt_in_allen_stufen():
    zeile = zeilen(konten(daten(12), []), AB, AB + timedelta(weeks=4))[-1]

    assert (zeile.beigetragen, zeile.mehrtaegig, zeile.wieder) == (10, 10, 10)
    assert zeile.median_tage is None
    assert not zeile.wieder_offen


@pytest.mark.parametrize("anzahl,median", [(12, None), (13, 2)])
def test_median_erst_wenn_die_gezeigte_zahl_15_ist(anzahl, median):
    zeile = zeilen(konten(daten(anzahl), []), AB, AB + timedelta(weeks=4))[-1]

    assert zeile.median_tage == median


def test_beitraege_vor_der_einwilligung_mit_dem_neuen_wortlaut_zaehlen_nicht():
    d = daten(10)
    for kennung in d.zugestimmt:
        d.art9[kennung] = [(NEU, um(AB + timedelta(days=5)), None)]

    zeile = zeilen(konten(d, []), AB, AB + timedelta(weeks=4))[-1]

    # Nur der Eintrag an Tag 15 liegt nach der Einwilligung, der an Tag 2 nicht.
    assert (zeile.beigetragen, zeile.mehrtaegig, zeile.wieder) == (10, None, 10)


def test_woche_3_oder_4_erst_nach_tag_28():
    zeile = zeilen(konten(daten(10), []), AB, AB + timedelta(days=27))[0]

    assert zeile.wieder_offen and zeile.wieder is None


def test_kleine_wochen_werden_mit_der_folgenden_zusammengefasst():
    erste, zweite = daten(6), daten(6, ab=AB + timedelta(weeks=1))
    for feld in ("zugestimmt", "art9", "eintraege"):
        getattr(erste, feld).update(getattr(zweite, feld))

    ergebnis = zeilen(konten(erste, []), AB, AB + timedelta(weeks=3))

    assert [(z.von, z.bis, z.zugestimmt) for z in ergebnis] == [
        (AB, AB + timedelta(days=13), 10)
    ]
    # Allein bleibt die erste Woche verborgen.
    assert zeilen(konten(daten(6), []), AB, AB + timedelta(weeks=3)) == []


@pytest.mark.asyncio
async def test_ohne_einschalten_wird_nichts_gelesen():
    zeitpunkte, beitraege = Mock(), AsyncMock()

    ergebnis = await EinstiegsAuswertungService(
        zeitpunkte, beitraege, lambda _: None
    ).auswerten()

    assert ergebnis == (None, [])
    zeitpunkte.assert_not_called()
    beitraege.assert_not_awaited()


def test_ohne_einwilligung_oder_geuebt_vor_der_zustimmung_zaehlt_nicht():
    d = daten(2)
    namen = list(d.zugestimmt)
    d.ohne[namen[0]] = um(AB - timedelta(days=60))
    d.geuebt[namen[1]] = {AB - timedelta(weeks=8)}

    assert konten(d, []) == []
