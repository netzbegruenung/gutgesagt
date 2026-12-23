"""
Die Kachel "neue Beitraege" gegen echtes Qdrant: Eigene Beitraege und die blockierter
Personen zaehlen nicht (GLOSSARY.md "Blockieren"); den Filter wertet erst Qdrant aus.
"""

import uuid
from datetime import datetime, timedelta, timezone

import pytest
from qdrant_client.models import PointStruct

from core.config import EMBEDDING_VEKTOR
from domain.models.content_status import ContentStatus
from tests.integration.conftest import requires_qdrant

pytestmark = [pytest.mark.integration, requires_qdrant, pytest.mark.asyncio]

JETZT = datetime.now(timezone.utc)


async def test_neue_beitraege_ohne_eigene_und_blockierte(
    integration_settings, real_repository_factory
):
    repository = real_repository_factory.create_content_repository(integration_settings)
    manager = repository._shared_manager
    sammlung = await manager.async_client.get_collection(manager.collection_name)
    groesse = sammlung.config.params.vectors[EMBEDDING_VEKTOR].size
    # Wer, vor wie vielen Tagen; ohne Autorin zaehlt mit
    beitraege = [("kim", 1), ("anna", 1), ("bert", 1), ("bert", 30), (None, 1)]
    await manager.async_client.upsert(
        collection_name=manager.collection_name,
        points=[
            PointStruct(
                id=str(uuid.uuid4()),
                vector={EMBEDDING_VEKTOR: [0.3] * groesse},
                payload={
                    "content_type": "commentary",
                    "text": "Tempolimit",
                    "status": ContentStatus.VISIBLE.value,
                    "original_author": person,
                    "created": (JETZT - timedelta(days=tage)).isoformat(),
                },
            )
            for person, tage in beitraege
        ],
        wait=True,
    )
    frage = ("kim", JETZT - timedelta(days=7), ("commentary",))

    assert await repository.count_neue_von_anderen(*frage) == 3
    ohne_anna = await repository.count_neue_von_anderen(
        *frage, ohne=frozenset({"anna"})
    )
    assert ohne_anna == 2
