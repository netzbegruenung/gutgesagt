"""
Verwandte Posts in der Moderation (Anregungen #804, Jura-Ampel 09.12.2026, Bedingung 2):
Eine Meldung oder ein Widerspruch des Originalkontos erfasst alle sichtbaren Posts mit
demselben Link bzw. demselben "Gepostet von". Die Admin-Liste nennt sie an der Meldung,
und Sperren nimmt auf Wunsch alle mit.
"""

import uuid
from unittest.mock import AsyncMock, MagicMock

import pytest

from repositories.interfaces.moderation_repository import IModerationRepository
from services.moderation_service import ModerationService

pytestmark = [pytest.mark.unit, pytest.mark.asyncio]

GEMELDET = str(uuid.uuid4())
GLEICHER_LINK = str(uuid.uuid4())
GLEICHES_KONTO = str(uuid.uuid4())
FREMD = str(uuid.uuid4())

POSTS = [
    {
        "id": GEMELDET,
        "content_type": "post",
        "title": "Solardach",
        "url": "https://www.instagram.com/p/abc/",
        "author": "@solar",
        "platform": "Instagram",
        "status": "visible",
    },
    {
        "id": GLEICHER_LINK,
        "content_type": "post",
        "title": "Dasselbe Dach",
        "url": "https://instagram.com/p/abc?igsh=1",
        "author": None,
        "platform": "Instagram",
        "status": "visible",
    },
    {
        "id": GLEICHES_KONTO,
        "content_type": "post",
        "title": "Anderes Dach",
        "url": "https://www.instagram.com/p/xyz/",
        "author": "Solar",
        "platform": "Instagram",
        "status": "visible",
    },
    {
        "id": FREMD,
        "content_type": "post",
        "title": "Windrad",
        "url": "https://www.instagram.com/p/wind/",
        "author": "@wind",
        "platform": "Instagram",
        "status": "visible",
    },
]


@pytest.fixture
def repo():
    repo = MagicMock(spec=IModerationRepository)
    repo.posts_laden = AsyncMock(return_value=POSTS)
    repo.laden = AsyncMock(
        side_effect=lambda i: next((p for p in POSTS if p["id"] == i), None)
    )
    return repo


@pytest.fixture
def service(repo):
    return ModerationService(report_repo=MagicMock(), moderation_repo=repo)


async def test_verwandte_mit_grund_ohne_sich_selbst(service):
    verwandte = await service.verwandte_posts(GEMELDET)

    assert verwandte == [
        {"id": GLEICHER_LINK, "title": "Dasselbe Dach", "gruende": ["link"]},
        {"id": GLEICHES_KONTO, "title": "Anderes Dach", "gruende": ["gepostet_von"]},
    ]


async def test_kein_post_keine_verwandten(service, repo):
    repo.laden = AsyncMock(return_value={"id": GEMELDET, "content_type": "commentary"})

    assert await service.verwandte_posts(GEMELDET) == []
    repo.posts_laden.assert_not_awaited()


async def test_unbekannter_beitrag_keine_verwandten(service, repo):
    repo.laden = AsyncMock(return_value=None)

    assert await service.verwandte_posts(GEMELDET) == []


async def test_meldungen_zu_posts_nennen_verwandte(repo):
    report_repo = MagicMock()
    report_repo.get_reports.return_value = [
        {"id": "m1", "content_id": GEMELDET, "content_type": "post"},
        {"id": "m2", "content_id": FREMD, "content_type": "post"},
    ]
    service = ModerationService(report_repo=report_repo, moderation_repo=repo)
    service._namen_anhaengen = AsyncMock()

    meldungen = await service.get_reports()

    assert [v["id"] for v in meldungen[0]["verwandte_posts"]] == [
        GLEICHER_LINK,
        GLEICHES_KONTO,
    ]
    assert meldungen[1]["verwandte_posts"] == []
    # Alle Posts einmal je Liste, nicht je Meldung
    repo.posts_laden.assert_awaited_once()


async def test_verwandte_sperren_nur_wirklich_verwandte(service):
    service.sperren = AsyncMock(return_value=True)

    gesperrt = await service.verwandte_sperren(
        GEMELDET,
        [GLEICHER_LINK, FREMD, GLEICHES_KONTO],
        gesperrt_von="admin-1",
        sperrgrund="rechte_dritter",
        begruendung="Konto widerspricht.",
    )

    assert gesperrt == 2
    assert [c.args[0] for c in service.sperren.await_args_list] == [
        GLEICHER_LINK,
        GLEICHES_KONTO,
    ]
    assert service.sperren.await_args.kwargs == {
        "gesperrt_von": "admin-1",
        "sperrgrund": "rechte_dritter",
        "begruendung": "Konto widerspricht.",
    }


async def test_verwandte_sperren_schon_gesperrt_zaehlt_nicht(service):
    from services.moderation_service import SchonGesperrt

    service.sperren = AsyncMock(side_effect=[SchonGesperrt(), True])

    assert (
        await service.verwandte_sperren(
            GEMELDET,
            [GLEICHER_LINK, GLEICHES_KONTO],
            gesperrt_von="admin-1",
            sperrgrund="rechte_dritter",
            begruendung="Konto widerspricht.",
        )
        == 1
    )
