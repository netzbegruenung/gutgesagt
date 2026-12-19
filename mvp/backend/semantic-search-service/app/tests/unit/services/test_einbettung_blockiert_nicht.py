"""
Einbettungen rechnen im Einbettungs-Thread, nicht in der Ereignisschleife.

- Waehrend eine Suche einbettet, kommt eine leichte Anfrage sofort durch.
- Einbettungen laufen nacheinander (ein Thread), nicht parallel.
- einbettungen_teilen() wirkt auch fuer encode_text_async().

Das Modell ist ersetzt: es schlaeft statt zu rechnen.
"""

import asyncio
import threading
import time
from unittest.mock import MagicMock

import httpx
import numpy as np
import pytest
from fastapi import FastAPI

from services.embeddings.qdrant_embeddings_manager import (
    QdrantEmbeddingsManager,
    einbettungen_teilen,
)

RECHENZEIT = 0.3


@pytest.fixture
def manager(test_settings):
    """Gestarteter Manager mit einem Modell, das RECHENZEIT Sekunden blockiert."""
    manager = QdrantEmbeddingsManager(test_settings)
    laufend = {"jetzt": 0, "hoechstens": 0, "begonnen": 0}
    zaehler_sperre = threading.Lock()

    def encode(text, **_):
        with zaehler_sperre:
            laufend["jetzt"] += 1
            laufend["begonnen"] += 1
            laufend["hoechstens"] = max(laufend["hoechstens"], laufend["jetzt"])
        time.sleep(RECHENZEIT)  # blockiert wie die echte Rechnung
        with zaehler_sperre:
            laufend["jetzt"] -= 1
        return np.array([0.1, 0.2])

    manager._model = MagicMock()
    manager._model.encode.side_effect = encode
    manager.laufend = laufend
    manager._is_started = True
    return manager


def _app(manager) -> FastAPI:
    app = FastAPI()

    @app.get("/suche")
    async def suche():
        return {"vektor": await manager.encode_query_async("Tempolimit jetzt")}

    @app.get("/leicht")
    async def leicht():
        return {"ok": True}

    return app


@pytest.mark.unit
class TestEinbettungBlockiertNicht:
    @pytest.mark.asyncio
    async def test_leichte_anfrage_wartet_nicht_auf_laufende_einbettung(self, manager):
        transport = httpx.ASGITransport(app=_app(manager))
        async with httpx.AsyncClient(
            transport=transport, base_url="http://test"
        ) as client:

            async def gemessen(pfad):
                start = time.perf_counter()
                antwort = await client.get(pfad)
                return antwort, time.perf_counter() - start

            suche = asyncio.create_task(gemessen("/suche"))

            async def rechnet():
                while manager.laufend["begonnen"] == 0:
                    await asyncio.sleep(0.005)

            # Die Suche hat zu rechnen begonnen, bevor die leichte Anfrage kommt (mit
            # Frist, damit der Test nie haengt).
            await asyncio.wait_for(rechnet(), RECHENZEIT * 4)
            # Rechnete die Einbettung in der Schleife, kaeme die Schleife erst nach
            # ihrem Ende wieder hierher: Dann laeuft keine Einbettung mehr.
            assert manager.laufend["jetzt"] == 1
            leicht, leicht_dauer = await gemessen("/leicht")
            suche_antwort, _ = await suche

        assert leicht.status_code == 200
        assert suche_antwort.json() == {"vektor": [0.1, 0.2]}
        # Blockierte die Einbettung die Schleife, wartete die leichte Anfrage den Rest
        # der RECHENZEIT ab.
        assert leicht_dauer < RECHENZEIT / 2
        assert not suche.cancelled()

    @pytest.mark.asyncio
    async def test_einbettungen_laufen_nacheinander(self, manager):
        await asyncio.gather(
            manager.encode_text_async("eins"), manager.encode_text_async("zwei")
        )

        assert manager._model.encode.call_count == 2
        assert manager.laufend["hoechstens"] == 1

    @pytest.mark.asyncio
    async def test_geteilte_einbettung_gilt_auch_async(self, manager):
        with einbettungen_teilen():
            erste = await manager.encode_text_async("Tempolimit", "statement")
            erste.append(9.9)
            zweite = await manager.encode_text_async("Tempolimit", "statement")
            # Synchron und asynchron teilen denselben Block.
            dritte = manager.encode_text("Tempolimit", "statement")

        assert manager._model.encode.call_count == 1
        assert zweite == dritte == [0.1, 0.2]

    @pytest.mark.asyncio
    async def test_ohne_modell_fehler_wie_synchron(self, manager):
        manager._model = None

        with pytest.raises(RuntimeError, match="Model not loaded"):
            await manager.encode_text_async("Tempolimit")
