"""
QdrantEmbeddingsManager.vektoren(): die Vektoren gezeigter Knoten fuer die Naehe im Netz,
ein Abruf, ohne Gesperrte und Geloeschte, benannter und (im Uebergang) unbenannter Vektor.
"""

import uuid
from types import SimpleNamespace
from unittest.mock import AsyncMock, MagicMock

import pytest

from core.config import EMBEDDING_VEKTOR
from services.embeddings.qdrant_embeddings_manager import QdrantEmbeddingsManager

pytestmark = [pytest.mark.unit, pytest.mark.asyncio]

A = uuid.UUID("00000000-0000-4000-8000-0000000000a1")
B = uuid.UUID("00000000-0000-4000-8000-0000000000b1")
C = uuid.UUID("00000000-0000-4000-8000-0000000000c1")


def _manager(test_settings, punkte, vektorname=EMBEDDING_VEKTOR):
    manager = QdrantEmbeddingsManager(test_settings)
    manager._async_client = MagicMock()
    manager._async_client.retrieve = AsyncMock(return_value=punkte)
    manager._vektorname = vektorname
    manager._is_started = True
    return manager


async def test_ein_abruf_ohne_ausgeblendete(test_settings):
    manager = _manager(
        test_settings,
        [
            SimpleNamespace(
                id=str(A),
                payload={"status": "visible"},
                vector={EMBEDDING_VEKTOR: [1.0, 0.0]},
            ),
            SimpleNamespace(
                id=str(B),
                payload={"status": "blocked"},
                vector={EMBEDDING_VEKTOR: [0.0, 1.0]},
            ),
            SimpleNamespace(id=str(C), payload={}, vector={}),
        ],
    )

    vektoren = await manager.vektoren([A, B, C])

    assert vektoren == {A: [1.0, 0.0]}
    manager._async_client.retrieve.assert_awaited_once()
    aufruf = manager._async_client.retrieve.await_args.kwargs
    assert aufruf["with_vectors"] == [EMBEDDING_VEKTOR]
    assert aufruf["ids"] == [str(A), str(B), str(C)]


async def test_unbenannter_vektor_im_uebergang(test_settings):
    manager = _manager(
        test_settings,
        [SimpleNamespace(id=str(A), payload={}, vector=[0.5, 0.5])],
        vektorname=None,
    )
    assert await manager.vektoren([A]) == {A: [0.5, 0.5]}
    assert manager._async_client.retrieve.await_args.kwargs["with_vectors"] is True


async def test_ohne_ids_kein_abruf(test_settings):
    manager = _manager(test_settings, [])
    assert await manager.vektoren([]) == {}
    manager._async_client.retrieve.assert_not_awaited()
