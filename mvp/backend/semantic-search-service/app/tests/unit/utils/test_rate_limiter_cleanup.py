"""
Aufraeumen der Rate-Limiter im Hintergrund.

Die Datenschutzerklaerung sagt fuer die Suchaussage: Der Adress-Hash wird nach
spaetestens elf Minuten verworfen - zehn Minuten Fenster plus ein Aufraeumtakt.
Frueher lief der Task stuendlich und rief cleanup() ohne await; abgelaufene
Schluessel blieben bis zum Neustart im Speicher.
"""

import asyncio
from datetime import datetime, timedelta
from types import SimpleNamespace

import pytest

from utils import rate_limiter as modul
from utils.rate_limiter import (
    RateLimiter,
    aufraeumen,
    aufraeumen_im_takt,
    report_rate_limiter,
    search_query_statement_rate_limiter,
    suche_rueckmeldung_rate_limiter,
)


def test_frist_der_datenschutzerklaerung_haelt():
    """Fenster plus Takt ergibt die elf Minuten, die die Erklaerung nennt."""
    fenster = search_query_statement_rate_limiter.window
    takt = timedelta(seconds=modul.AUFRAEUM_TAKT_SEKUNDEN)

    assert fenster + takt <= timedelta(minutes=11)


def test_frist_der_suchrueckmeldung_haelt():
    """Rueckmeldung zur Suche: die DSE nennt ebenfalls hoechstens elf Minuten (Jura 30.11.)."""
    fenster = suche_rueckmeldung_rate_limiter.window
    takt = timedelta(seconds=modul.AUFRAEUM_TAKT_SEKUNDEN)

    assert fenster + takt <= timedelta(minutes=11)


@pytest.mark.asyncio
async def test_aufraeumen_entfernt_abgelaufene_schluessel_und_behaelt_frische():
    limiter = RateLimiter(max_requests=5, window_minutes=10)
    await limiter.is_rate_limited("ip:alt")
    await limiter.is_rate_limited("ip:frisch")
    limiter._requests["ip:alt"] = [datetime.utcnow() - timedelta(minutes=10, seconds=1)]

    await aufraeumen([limiter])

    assert "ip:alt" not in limiter._requests
    assert "ip:frisch" in limiter._requests


@pytest.mark.asyncio
async def test_aufraeumen_laeuft_bei_fehler_eines_limiters_weiter():
    class Kaputt(RateLimiter):
        async def cleanup(self):
            raise RuntimeError("kaputt")

    heil = RateLimiter(max_requests=5, window_minutes=10)
    heil._requests["ip:alt"] = [datetime.utcnow() - timedelta(minutes=11)]

    await aufraeumen([Kaputt(max_requests=1, window_minutes=1), heil])

    assert "ip:alt" not in heil._requests


@pytest.mark.asyncio
async def test_aufraeumen_im_takt_raeumt_wiederholt_auf(monkeypatch):
    """Ohne echte Wartezeit: frueher 0,05 s Uhrzeit fuer zwei Takte zu 0,01 s, auf einem
    ausgelasteten CI-Runner kam dann kein Takt an (``assert 0 >= 2``). Jetzt ersetzt ein
    Spion das Warten im Modul, und der Test wartet auf den zweiten Aufruf selbst."""
    aufrufe = []
    takte = []
    zweimal = asyncio.Event()
    echtes_warten = asyncio.sleep

    async def warten(sekunden):
        takte.append(sekunden)
        await echtes_warten(0)  # nur die Schleife weiterlassen, keine Uhrzeit

    async def zaehlen(limiters):
        aufrufe.append(list(limiters))
        if len(aufrufe) == 2:
            zweimal.set()

    monkeypatch.setattr(modul, "aufraeumen", zaehlen)
    # Nur das asyncio, das das Modul sieht; der Test selbst wartet weiter echt
    monkeypatch.setattr(
        modul, "asyncio", SimpleNamespace(**{**vars(asyncio), "sleep": warten})
    )
    task = asyncio.create_task(aufraeumen_im_takt([report_rate_limiter], 600))
    # Schutz gegen Haengen, kein Zeitfenster: zwei Takte brauchen nur wenige Durchlaeufe der Schleife
    await asyncio.wait_for(zweimal.wait(), timeout=5)
    task.cancel()
    with pytest.raises(asyncio.CancelledError):
        await task

    assert len(aufrufe) >= 2
    assert aufrufe[0] == [report_rate_limiter]
    assert takte[:2] == [600, 600]


def test_main_raeumt_alle_limiter_im_takt_auf():
    """Der Start in main.py nennt alle Limiter - nicht nur den fuer Meldungen."""
    import inspect
    import main

    quelle = inspect.getsource(main.lifespan)
    assert "aufraeumen_im_takt" in quelle
    assert "report_rate_limiter" in quelle
    assert "search_query_statement_rate_limiter" in quelle
    assert "feedback_rate_limiter" in quelle
    assert "suche_rueckmeldung_rate_limiter" in quelle
    assert "wege_laden_rate_limiter" in quelle
    assert "ignorieren_rate_limiter" in quelle
    assert "wege_monatsdeckel" in quelle


def test_main_haelt_den_task_und_bricht_ihn_beim_shutdown_ab():
    import inspect
    import main

    quelle = inspect.getsource(main.lifespan)
    assert "app.state.rate_limiter_aufraeumen = asyncio.create_task(" in quelle
    assert "rate_limiter_aufraeumen" in quelle.split("finally:", 1)[1]
    assert ".cancel()" in quelle.split("finally:", 1)[1]
