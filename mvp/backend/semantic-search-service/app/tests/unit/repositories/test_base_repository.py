"""
Test module for BaseRepository using the new dependency injection architecture.

This module demonstrates clean testing patterns without complex mocking.
"""

import datetime
import pytest
import pytest_asyncio
import uuid
from unittest.mock import MagicMock, patch
from typing import Optional

from repositories.implementations.qdrant.base_repository import (
    QdrantBaseRepository as BaseRepository,
)
from domain.models.base_content import (
    BaseContentDbEntry,
    BaseContentSearchResult,
)
from domain.models.content_type import ContentType
from core.config import Settings
from tests.conftest import create_base_content_fields


class MockDbEntry(BaseContentDbEntry):
    """Mock database entry for testing."""

    updated: Optional[datetime.datetime] = None


class MockSearchResult(MockDbEntry, BaseContentSearchResult):
    """Mock search result for testing."""

    pass


class TestBaseRepository(BaseRepository[MockDbEntry, MockSearchResult]):
    """Concrete test implementation of BaseRepository."""

    def initialize_with_initial_data(self):
        """Implementation of abstract method for testing."""
        pass


# SQL-related static method tests removed as they don't apply to Qdrant


@pytest.mark.unit
class TestBaseRepositoryMethods:
    """Test BaseRepository instance methods."""

    @pytest.fixture
    def repository(self, test_settings, test_embeddings_manager):
        """Create test repository instance with test embeddings manager."""
        repo = TestBaseRepository(
            "test_repo",
            "statement",  # Use string content type
            test_settings,
            MockDbEntry,
            MockSearchResult,
            embeddings_manager=test_embeddings_manager,
        )
        return repo

    @pytest.mark.asyncio
    async def test_has_content_true(self, repository, test_embeddings_manager):
        """Test has_content when content exists."""
        # Add some test data
        test_embeddings_manager.add_test_data(
            "statement",
            [
                {
                    **create_base_content_fields(),
                    "text": "Test statement",
                    "id": str(uuid.uuid4()),
                    "content_type": "statement",
                }
            ],
        )

        result = await repository.has_content()

        assert result is True

    @pytest.mark.asyncio
    async def test_has_content_false(self, repository, test_embeddings_manager):
        """Test has_content when no content exists."""
        # Ensure no data exists
        test_embeddings_manager.clear()

        result = await repository.has_content()

        assert result is False

    @pytest.mark.asyncio
    async def test_viele_nur_sichtbare_dieses_typs_in_reihenfolge(
        self, repository, test_embeddings_manager
    ):
        """viele(): fehlende, gesperrte und Eintraege anderen Typs fallen weg."""
        a, b, gesperrt, fremd = (uuid.uuid4() for _ in range(4))

        def eintrag(kennung, typ="statement", **felder):
            return {
                **create_base_content_fields(),
                "id": str(kennung),
                "text": "Text",
                "content_type": typ,
                **felder,
            }

        test_embeddings_manager.add_test_data(
            "statement",
            [eintrag(a), eintrag(b), eintrag(gesperrt, status="blocked")],
        )
        test_embeddings_manager.add_test_data(
            "commentary", [eintrag(fremd, "commentary")]
        )

        ergebnis = await repository.viele([b, uuid.uuid4(), gesperrt, fremd, a, b])

        assert [e.id for e in ergebnis] == [b, a]
        assert await repository.viele([]) == []

    @pytest.mark.asyncio
    async def test_search_with_results(self, repository, test_embeddings_manager):
        """Test search method with results."""
        # Add test data
        test_id = uuid.uuid4()
        test_embeddings_manager.add_test_data(
            "statement",
            [
                {
                    **create_base_content_fields(),
                    "id": str(test_id),
                    "text": "Test result 1",
                    "content_type": "statement",
                }
            ],
        )

        # Search with a term that matches the content
        results = await repository.search("result", 10)

        assert len(results) == 1
        assert isinstance(results[0], MockSearchResult)
        assert results[0].text == "Test result 1"
        assert (
            results[0].score == 0.95
        )  # TestEmbeddingsManager returns 0.95 for searches

    @pytest.mark.asyncio
    async def test_search_no_results(self, repository, test_embeddings_manager):
        """Test search method with no results."""
        # Ensure no data exists
        test_embeddings_manager.clear()

        results = await repository.search("test query", 10)

        assert len(results) == 0

    @pytest.mark.asyncio
    async def test_get_by_id_found(self, repository, test_embeddings_manager):
        """Test get by ID when entry is found."""
        test_id = uuid.uuid4()
        test_embeddings_manager.add_test_data(
            "statement",
            [
                {
                    **create_base_content_fields(),
                    "id": str(test_id),
                    "text": "Test entry",
                    "content_type": "statement",
                }
            ],
        )

        result = await repository.get(test_id)

        assert result is not None
        assert result.id == test_id
        assert result.text == "Test entry"
        assert result.content_type == ContentType.STATEMENT

    @pytest.mark.asyncio
    async def test_get_by_id_not_found(self, repository, test_embeddings_manager):
        """Test get by ID when entry is not found."""
        test_id = uuid.uuid4()
        test_embeddings_manager.clear()

        with pytest.raises(ValueError, match=f"Entry with id {test_id} not found"):
            await repository.get(test_id)

    @pytest.mark.asyncio
    async def test_upsert_success(self, repository, test_embeddings_manager):
        """Test upsert operation success."""
        test_id = uuid.uuid4()
        test_entry = MockDbEntry(
            **create_base_content_fields(),
            id=test_id,
            text="Test entry",
            content_type=ContentType.STATEMENT,
        )

        result = await repository.upsert(test_id, test_entry)

        # Verify it was added
        assert result == test_id
        stored_data = test_embeddings_manager.get_data()
        assert str(test_id) in stored_data
        assert stored_data[str(test_id)]["text"] == "Test entry"

    @pytest.mark.asyncio
    async def test_get_all_with_results(self, repository, test_embeddings_manager):
        """Test get_all method with results."""
        # Add test data
        test_data = [
            {
                **create_base_content_fields(),
                "id": str(uuid.uuid4()),
                "text": "Entry 1",
                "content_type": "statement",
            },
            {
                **create_base_content_fields(),
                "id": str(uuid.uuid4()),
                "text": "Entry 2",
                "content_type": "statement",
            },
        ]
        test_embeddings_manager.add_test_data("statement", test_data)

        results = await repository.get_all(limit=10, offset=0)

        assert len(results) == 2
        assert results[0].text == "Entry 1"
        assert results[1].text == "Entry 2"

    @pytest.mark.asyncio
    async def test_get_all_empty(self, repository, test_embeddings_manager):
        """Test get_all method with no results."""
        test_embeddings_manager.clear()

        results = await repository.get_all(limit=10, offset=0)

        assert len(results) == 0

    @pytest.mark.asyncio
    async def test_get_by_author_with_results(
        self, repository, test_embeddings_manager
    ):
        """Test get_by_author method with results."""
        # Add test data with specific author
        test_embeddings_manager.add_test_data(
            "statement",
            [
                {
                    **create_base_content_fields(original_author="Test Author"),
                    "id": str(uuid.uuid4()),
                    "text": "Author entry",
                    "content_type": "statement",
                }
            ],
        )

        results = await repository.get_by_author("Test Author", limit=10, offset=0)

        # TestEmbeddingsManager doesn't filter by author properly, so it returns all
        assert len(results) >= 1
        # But we can verify at least one has the correct author
        author_results = [r for r in results if r.original_author == "Test Author"]
        assert len(author_results) >= 1

    @pytest.mark.asyncio
    async def test_count(self, repository, test_embeddings_manager):
        """Test count method."""
        # Add some test data
        for i in range(3):
            test_embeddings_manager.add_test_data(
                "statement",
                [
                    {
                        **create_base_content_fields(),
                        "id": str(uuid.uuid4()),
                        "text": f"Entry {i}",
                        "content_type": "statement",
                    }
                ],
            )

        count = await repository.count()

        assert count == 3


@pytest.mark.unit
class TestAutorenzuordnungOhneSuchanfragen:
    """
    Was einer Person zugeordnet wird, blendet Statements aus Suchanfragen aus.

    Eine Suchanfrage faellt automatisch an, sobald jemand das Suchfeld benutzt -
    sie ist kein Beitrag. Der Ausschluss sitzt bewusst im Repository und nicht
    in api/v1/contribution.py, weil get_by_author ausser "Meine Beitraege" auch
    die Nutzungsstatistik speist (repositories/usage_tracking_repository.py,
    get_user_statistics). Er greift zusaetzlich zum Systemautor, damit auch
    Altbestand aussen vor bleibt, an dem noch eine Person haengt.
    """

    @pytest.fixture
    def repository_mit_client(self, test_settings, test_embeddings_manager):
        from unittest.mock import AsyncMock

        client = MagicMock()
        client.scroll = AsyncMock(return_value=([], None))
        client.count = AsyncMock(return_value=MagicMock(count=0))

        manager = MagicMock()
        manager.async_client = client
        manager.collection_name = "content_collection"

        repository = TestBaseRepository(
            "test_index",
            "statement",
            test_settings,
            MockDbEntry,
            MockSearchResult,
            test_embeddings_manager,
        )
        repository._shared_manager = manager
        return repository, client

    @staticmethod
    def _suchanfragen_ausgeschlossen(such_filter) -> bool:
        return any(
            bedingung.key == "origin" and bedingung.match.value == "search_query"
            for bedingung in (such_filter.must_not or [])
        )

    @pytest.mark.asyncio
    async def test_get_by_author_blendet_suchanfragen_aus(self, repository_mit_client):
        repository, client = repository_mit_client

        await repository.get_by_author("testuser", limit=10, offset=0)

        such_filter = client.scroll.call_args.kwargs["scroll_filter"]
        assert self._suchanfragen_ausgeschlossen(such_filter)

    @pytest.mark.asyncio
    async def test_get_count_by_author_blendet_suchanfragen_aus(
        self, repository_mit_client
    ):
        repository, client = repository_mit_client

        await repository.get_count_by_author("testuser")

        such_filter = client.count.call_args.kwargs["count_filter"]
        assert self._suchanfragen_ausgeschlossen(such_filter)

    @pytest.mark.asyncio
    async def test_autor_bleibt_das_hauptkriterium(self, repository_mit_client):
        repository, client = repository_mit_client

        await repository.get_by_author("testuser", limit=10, offset=0)

        such_filter = client.scroll.call_args.kwargs["scroll_filter"]
        bedingungen = {bedingung.key: bedingung for bedingung in such_filter.must}
        assert bedingungen["original_author"].match.value == "testuser"
        assert bedingungen["content_type"].match.value == "statement"

    @pytest.mark.asyncio
    async def test_anzahl_angelegt_ohne_startbestand_und_startkonten(
        self, repository_mit_client
    ):
        """Wochenzahlen der Admins: Zeitraum und Typen, ohne Gesperrte, Startbestand und
        Suchanfragen und Startkonten."""
        import datetime as dt

        repository, client = repository_mit_client
        client.count.return_value = MagicMock(count=7)
        von = dt.datetime(2026, 12, 14, tzinfo=dt.timezone.utc)
        bis = von + dt.timedelta(weeks=1)

        anzahl = await repository.anzahl_angelegt(von, bis, ("commentary",), ["start"])
        assert anzahl == 7

        filter_ = client.count.call_args.kwargs["count_filter"]
        angelegt = next(b for b in filter_.must if b.key == "created")
        assert (angelegt.range.gte, angelegt.range.lt) == (von, bis)
        autoren = [
            b.match.value for b in filter_.must_not if b.key == "original_author"
        ]
        assert autoren == ["start"]
        ausgeschlossen = [b.match.value for b in filter_.must_not if b.key == "origin"]
        assert sorted(ausgeschlossen) == ["initial_data", "search_query"]

    @pytest.mark.asyncio
    async def test_autoren_und_zeiten_blaettert_und_laesst_startbestand_aus(
        self, repository_mit_client
    ):
        """Einstiegs-Auswertung: nur die Kennungen und Typen, ueber alle Seiten, auch
        Verborgenes, ohne Startbestand und Suchanfragen."""
        import datetime as dt

        repository, client = repository_mit_client
        client.scroll.side_effect = [
            (
                [
                    MagicMock(
                        payload={
                            "original_author": "a",
                            "created": "2026-12-20T10:00:00Z",
                        }
                    ),
                    MagicMock(payload={"original_author": "a"}),
                ],
                "weiter",
            ),
            (
                [
                    MagicMock(
                        payload={
                            "original_author": "b",
                            "created": "2026-12-21T10:00:00",
                        }
                    )
                ],
                None,
            ),
        ]

        ergebnis = await repository.autoren_und_zeiten(["a", "b"], ("commentary",))

        assert ergebnis == [
            ("a", dt.datetime(2026, 12, 20, 10, tzinfo=dt.timezone.utc)),
            ("b", dt.datetime(2026, 12, 21, 10, tzinfo=dt.timezone.utc)),
        ]
        aufruf = client.scroll.call_args.kwargs
        assert aufruf["offset"] == "weiter"
        must = {b.key: b.match.any for b in aufruf["scroll_filter"].must}
        assert must == {"content_type": ["commentary"], "original_author": ["a", "b"]}
        nicht = [(b.key, b.match.value) for b in aufruf["scroll_filter"].must_not]
        assert sorted(nicht) == [
            ("origin", "initial_data"),
            ("origin", "search_query"),
        ]

    @pytest.mark.asyncio
    async def test_autoren_und_zeiten_ohne_kennungen_fragt_nicht(
        self, repository_mit_client
    ):
        repository, client = repository_mit_client

        assert await repository.autoren_und_zeiten([], ("commentary",)) == []
        client.scroll.assert_not_called()

    @pytest.mark.asyncio
    async def test_count_neue_von_anderen_sichtbar_seit_ohne_eigene(
        self, repository_mit_client
    ):
        """Kachel "neue Beitraege" (20.11.): Zeitraum, Typen, ohne eigene, ohne Gesperrte."""
        import datetime as dt

        repository, client = repository_mit_client
        client.count.return_value = MagicMock(count=5)
        seit = dt.datetime(2026, 11, 13, tzinfo=dt.timezone.utc)

        anzahl = await repository.count_neue_von_anderen(
            "testuser", seit, ("commentary", "generic_text"), ohne=frozenset({"anna"})
        )

        assert anzahl == 5
        zaehlung = client.count.call_args.kwargs["count_filter"]
        must = {b.key: b for b in zaehlung.must if b.key != "content_type"}
        assert must["created"].range.gte == seit
        assert ["commentary", "generic_text"] in self._typ_eingrenzungen(zaehlung)
        nicht = {b.key: b.match for b in zaehlung.must_not}
        assert nicht["original_author"].any == ["anna", "testuser"]
        assert "status" in nicht

    @pytest.mark.asyncio
    async def test_angelegt_seit_zaehlt_sichtbare_und_holt_wenige_zeitpunkte(
        self, repository_mit_client
    ):
        """Zuwachs zur Bestandszahl: Zeitraum, Typ, ohne Gesperrte; Zeitpunkte nur bei wenigen."""
        import datetime as dt

        repository, client = repository_mit_client
        client.count.return_value = MagicMock(count=2)
        client.scroll.return_value = (
            [
                MagicMock(payload={"created": "2026-11-24T23:30:00+00:00"}),
                MagicMock(payload={"created": "2026-11-22T08:00:00"}),
            ],
            None,
        )
        seit = dt.datetime(2026, 11, 19, tzinfo=dt.timezone.utc)

        anzahl, zeitpunkte = await repository.angelegt_seit(seit, ("commentary",), 2)

        assert anzahl == 2
        assert zeitpunkte == [
            dt.datetime(2026, 11, 24, 23, 30, tzinfo=dt.timezone.utc),
            dt.datetime(2026, 11, 22, 8, 0, tzinfo=dt.timezone.utc),
        ]
        zaehlung = client.count.call_args.kwargs["count_filter"]
        must = {b.key: b for b in zaehlung.must if b.key != "content_type"}
        assert must["created"].range.gte == seit
        assert ["commentary"] in self._typ_eingrenzungen(zaehlung)
        assert any(b.key == "status" for b in zaehlung.must_not)
        assert client.scroll.call_args.kwargs["scroll_filter"] == zaehlung
        assert client.scroll.call_args.kwargs["with_payload"] == ["created"]
        assert client.scroll.call_args.kwargs["limit"] == 3

    @pytest.mark.asyncio
    async def test_angelegt_seit_ohne_zeitpunkte_wenn_dazwischen_einer_dazukam(
        self, repository_mit_client
    ):
        import datetime as dt

        repository, client = repository_mit_client
        client.count.return_value = MagicMock(count=2)
        client.scroll.return_value = (
            [
                MagicMock(payload={"created": "2026-11-2%dT10:00:00+00:00" % i})
                for i in range(3)
            ],
            None,
        )

        anzahl, zeitpunkte = await repository.angelegt_seit(
            dt.datetime(2026, 11, 19, tzinfo=dt.timezone.utc), ("commentary",), 2
        )

        assert (anzahl, zeitpunkte) == (3, [])

    @pytest.mark.asyncio
    async def test_angelegt_seit_ueberspringt_unlesbare_zeitpunkte(
        self, repository_mit_client
    ):
        import datetime as dt

        repository, client = repository_mit_client
        client.count.return_value = MagicMock(count=1)
        client.scroll.return_value = ([MagicMock(payload={"created": "kaputt"})], None)

        anzahl, zeitpunkte = await repository.angelegt_seit(
            dt.datetime(2026, 11, 19, tzinfo=dt.timezone.utc), ("commentary",), 2
        )

        assert (anzahl, zeitpunkte) == (1, [])

    @pytest.mark.asyncio
    async def test_angelegt_seit_ohne_zeitpunkte_bei_vielen(
        self, repository_mit_client
    ):
        import datetime as dt

        repository, client = repository_mit_client
        client.count.return_value = MagicMock(count=12)

        anzahl, zeitpunkte = await repository.angelegt_seit(
            dt.datetime(2026, 11, 19, tzinfo=dt.timezone.utc), ("commentary",), 2
        )

        assert (anzahl, zeitpunkte) == (12, [])
        client.scroll.assert_not_awaited()

    @staticmethod
    def _typ_eingrenzungen(such_filter) -> list:
        return [
            list(bedingung.match.any)
            for bedingung in such_filter.must
            if bedingung.key == "content_type" and hasattr(bedingung.match, "any")
        ]

    @pytest.mark.asyncio
    async def test_content_types_grenzt_liste_und_zaehlung_ein(
        self, repository_mit_client
    ):
        repository, client = repository_mit_client
        typen = ["commentary", "generic_text", "image", "post"]

        await repository.get_by_author(
            "testuser", limit=10, offset=0, content_types=typen
        )
        await repository.get_count_by_author("testuser", content_types=typen)

        liste = client.scroll.call_args.kwargs["scroll_filter"]
        zaehlung = client.count.call_args.kwargs["count_filter"]
        assert self._typ_eingrenzungen(liste) == [typen]
        assert self._typ_eingrenzungen(zaehlung) == [typen]
        assert self._suchanfragen_ausgeschlossen(liste)
        assert self._suchanfragen_ausgeschlossen(zaehlung)

    @pytest.mark.asyncio
    async def test_ohne_content_types_keine_eingrenzung(self, repository_mit_client):
        repository, client = repository_mit_client

        await repository.get_by_author("testuser", limit=10, offset=0)

        such_filter = client.scroll.call_args.kwargs["scroll_filter"]
        assert self._typ_eingrenzungen(such_filter) == []

    @staticmethod
    def _punkt_mit_titel():
        punkt = MagicMock()
        punkt.id = str(uuid.uuid4())
        punkt.payload = {
            "text": "Text",
            "content_type": "statement",
            "title": "Titel aus dem Payload",
            **create_base_content_fields(original_author="testuser"),
        }
        return punkt

    @staticmethod
    def _punkt_vom(created: str):
        punkt = MagicMock()
        punkt.id = str(uuid.uuid4())
        punkt.payload = {
            "text": f"Beitrag vom {created}",
            "content_type": "statement",
            **create_base_content_fields(original_author="testuser"),
            "created": created,
        }
        return punkt

    @pytest.mark.asyncio
    async def test_get_by_author_neueste_zuerst_ueber_alle_seiten(
        self, repository_mit_client
    ):
        repository, client = repository_mit_client
        # Qdrant liefert in ID-Reihenfolge und in zwei Scroll-Seiten
        client.scroll.side_effect = [
            (
                [
                    self._punkt_vom("2026-08-04T10:00:00.000000"),
                    self._punkt_vom("2026-09-12T10:00:00.000000"),
                ],
                "weiter",
            ),
            (
                [
                    self._punkt_vom("2026-08-20T10:00:00"),
                    self._punkt_vom("2026-09-01T10:00:00.000000"),
                ],
                None,
            ),
        ]

        ergebnisse = await repository.get_by_author("testuser", limit=2, offset=1)

        assert [e.text for e in ergebnisse] == [
            "Beitrag vom 2026-09-01T10:00:00.000000",
            "Beitrag vom 2026-08-20T10:00:00",
        ]
        assert client.scroll.call_count == 2

    @pytest.mark.asyncio
    async def test_get_by_author_ueberspringt_kaputten_punkt(
        self, repository_mit_client
    ):
        repository, client = repository_mit_client
        kaputt = MagicMock()
        kaputt.id = str(uuid.uuid4())
        # Neuestes Datum, aber ohne Text und Pflichtfelder: darf die Liste nicht kippen
        kaputt.payload = {"content_type": "statement", "created": "2026-09-30T10:00:00"}
        client.scroll.return_value = (
            [kaputt, self._punkt_vom("2026-09-01T10:00:00")],
            None,
        )

        ergebnisse = await repository.get_by_author("testuser", limit=10, offset=0)

        assert [e.text for e in ergebnisse] == ["Beitrag vom 2026-09-01T10:00:00"]

    @pytest.mark.asyncio
    async def test_get_by_author_behaelt_bild_ohne_bildunterschrift(
        self, repository_mit_client
    ):
        from dtos.contribution import ContributionEntry

        repository, client = repository_mit_client
        bild = self._punkt_vom("2026-09-01T10:00:00")
        bild.payload.update(
            {
                "content_type": "image",
                "text": None,
                "title": "Solardach",
                "image_url": "https://example.org/dach.jpg",
            }
        )
        client.scroll.return_value = ([bild], None)

        ergebnisse = await repository.get_by_author(
            "testuser", limit=10, offset=0, eintrag_modell=ContributionEntry
        )

        assert len(ergebnisse) == 1
        assert ergebnisse[0].text is None
        assert ergebnisse[0].title == "Solardach"

    @pytest.mark.asyncio
    async def test_get_by_author_sortiert_created_ohne_text_ans_ende(
        self, repository_mit_client
    ):
        repository, client = repository_mit_client
        ohne_text = self._punkt_vom("kein Text")
        # gueltig, aber created ist ein datetime statt ISO-Text
        ohne_text.payload["created"] = create_base_content_fields()["created"]
        client.scroll.return_value = (
            [ohne_text, self._punkt_vom("2026-09-01T10:00:00")],
            None,
        )

        ergebnisse = await repository.get_by_author("testuser", limit=10, offset=0)

        assert [e.text for e in ergebnisse] == [
            "Beitrag vom 2026-09-01T10:00:00",
            "Beitrag vom kein Text",
        ]

    @pytest.mark.asyncio
    async def test_get_by_author_endet_bei_gleichbleibendem_offset(
        self, repository_mit_client
    ):
        repository, client = repository_mit_client
        client.scroll.return_value = ([self._punkt_vom("2026-09-01T10:00:00")], "x")

        ergebnisse = await repository.get_by_author("testuser", limit=10, offset=0)

        assert len(ergebnisse) >= 1
        assert client.scroll.call_count <= 2

    @pytest.mark.asyncio
    async def test_eintrag_modell_behaelt_typspezifische_felder(
        self, repository_mit_client
    ):
        from dtos.contribution import ContributionEntry

        repository, client = repository_mit_client
        client.scroll.return_value = ([self._punkt_mit_titel()], None)

        ergebnisse = await repository.get_by_author(
            "testuser", limit=10, offset=0, eintrag_modell=ContributionEntry
        )

        assert len(ergebnisse) == 1
        assert isinstance(ergebnisse[0], ContributionEntry)
        assert ergebnisse[0].title == "Titel aus dem Payload"

    @pytest.mark.asyncio
    async def test_ohne_eintrag_modell_liest_das_repository_modell(
        self, repository_mit_client
    ):
        repository, client = repository_mit_client
        client.scroll.return_value = ([self._punkt_mit_titel()], None)

        ergebnisse = await repository.get_by_author("testuser", limit=10, offset=0)

        assert isinstance(ergebnisse[0], MockDbEntry)
        assert not hasattr(ergebnisse[0], "title")


@pytest.mark.unit
class TestGesperrteBeitraege:
    """
    Ein gesperrter Beitrag verschwindet aus Suche, Einzelansicht und Zaehlern.

    Die Sperre sitzt im Repository, damit jeder Lesepfad sie erbt: Suche,
    getById, Antwortvorschlaege einer Aussage (die ueber get() aufgeloest
    werden), "Meine Beitraege" und die Listen. Admins finden gesperrte Beitraege
    ueber die Moderation, die den Speicher direkt liest.
    """

    @pytest.fixture
    def repository(self, test_settings, test_embeddings_manager):
        return TestBaseRepository(
            "test_repo",
            "statement",
            test_settings,
            MockDbEntry,
            MockSearchResult,
            embeddings_manager=test_embeddings_manager,
        )

    @pytest.fixture
    def repository_mit_client(self, test_settings, test_embeddings_manager):
        from unittest.mock import AsyncMock

        client = MagicMock()
        client.scroll = AsyncMock(return_value=([], None))
        client.count = AsyncMock(return_value=MagicMock(count=0))

        manager = MagicMock()
        manager.async_client = client
        manager.collection_name = "content_collection"
        manager.search = AsyncMock(return_value=[])

        repository = TestBaseRepository(
            "test_index",
            "statement",
            test_settings,
            MockDbEntry,
            MockSearchResult,
            test_embeddings_manager,
        )
        repository._shared_manager = manager
        return repository, client, manager

    @staticmethod
    def _gesperrte_ausgeschlossen(bedingungen) -> bool:
        """
        Gesperrte und geloeschte stehen im Ausschluss, ebenso die Altwerte fuer Bilder
        ohne Unterschrift von vor #281.
        """
        status = {
            bedingung.match.value
            for bedingung in (bedingungen or [])
            if bedingung.key == "status"
        }
        return status == {
            "blocked",
            "deleted",
            "pending_description",
            "description_failed",
        }

    @pytest.mark.asyncio
    @pytest.mark.parametrize(
        "status", ["blocked", "deleted", "pending_description", "description_failed"]
    )
    async def test_get_verweigert_gesperrten_beitrag(
        self, repository, test_embeddings_manager, status
    ):
        test_id = uuid.uuid4()
        test_embeddings_manager.add_test_data(
            "statement",
            [
                {
                    **create_base_content_fields(),
                    "id": str(test_id),
                    "text": "Gesperrter Text",
                    "content_type": "statement",
                    "status": status,
                }
            ],
        )

        with pytest.raises(ValueError, match="ausgeblendet"):
            await repository.get(test_id)

    @pytest.mark.asyncio
    async def test_search_findet_nur_sichtbare(self, repository_mit_client):
        repository, _, manager = repository_mit_client

        await repository.search("Wärmepumpe", limit=5)

        from repositories.implementations.qdrant.base_repository import (
            nur_sichtbar_bedingungen,
        )

        # Was Qdrant daraus macht, zeigt tests/integration/test_zustaende.py.
        filter_dict = manager.search.call_args.kwargs["filter_dict"]
        assert filter_dict["must"] == nur_sichtbar_bedingungen()

    @pytest.mark.asyncio
    async def test_get_all_blendet_gesperrte_aus(self, repository_mit_client):
        repository, client, _ = repository_mit_client

        await repository.get_all(limit=10, offset=0)

        such_filter = client.scroll.call_args.kwargs["scroll_filter"]
        assert self._gesperrte_ausgeschlossen(such_filter.must_not)

    @pytest.mark.asyncio
    async def test_get_recent_blendet_gesperrte_aus(self, repository_mit_client):
        repository, client, _ = repository_mit_client

        await repository.get_recent(limit=10)

        such_filter = client.scroll.call_args.kwargs["scroll_filter"]
        assert self._gesperrte_ausgeschlossen(such_filter.must_not)

    @pytest.mark.asyncio
    async def test_get_recent_nur_mit_gefuelltem_feld(self, repository_mit_client):
        # Anregungen (#804, Entscheidung 09.12.): nur Posts mit Kniff, auch ohne Filter
        from qdrant_client.models import IsEmptyCondition

        repository, client, _ = repository_mit_client

        await repository.get_recent(limit=10, feld_nicht_leer="kniffe")

        such_filter = client.scroll.call_args.kwargs["scroll_filter"]
        leer = [b for b in such_filter.must_not if isinstance(b, IsEmptyCondition)]
        rest = [b for b in such_filter.must_not if not isinstance(b, IsEmptyCondition)]
        assert [b.is_empty.key for b in leer] == ["kniffe"]
        assert self._gesperrte_ausgeschlossen(rest)

    @pytest.mark.asyncio
    async def test_get_recent_mit_feld_gleich(self, repository_mit_client):
        from qdrant_client.models import FieldCondition

        repository, client, _ = repository_mit_client

        await repository.get_recent(limit=10, feld_gleich=("kniffe", "humor"))

        such_filter = client.scroll.call_args.kwargs["scroll_filter"]
        bedingungen = [b for b in such_filter.must if isinstance(b, FieldCondition)]
        assert any(b.key == "kniffe" and b.match.value == "humor" for b in bedingungen)

    @staticmethod
    def _punkt(punkt_id: str, payload: dict):
        return MagicMock(id=punkt_id, payload=payload)

    @pytest.mark.asyncio
    async def test_get_recent_findet_die_neuesten_ueber_alle_seiten(
        self, repository_mit_client
    ):
        # Bis 26.11. las get_recent nur die ersten limit*10 Punkte in ID-Reihenfolge;
        # der neueste Beitrag auf einer spaeteren Seite fehlte dann.
        from unittest.mock import AsyncMock

        repository, client, _ = repository_mit_client
        ids = {name: str(uuid.uuid4()) for name in ["neu", "ohne", "a18", "a19"]}
        alt = [
            self._punkt(
                ids.get(f"a{i}", str(uuid.uuid4())),
                {"created": f"2026-01-{i + 1:02d}T10:00:00"},
            )
            for i in range(20)
        ]
        neu = self._punkt(ids["neu"], {"created": "2026-11-25T10:00:00"})
        ohne_datum = self._punkt(ids["ohne"], {"created": None})
        client.scroll = AsyncMock(
            side_effect=[(alt[:10], "seite-2"), (alt[10:] + [ohne_datum, neu], None)]
        )
        client.retrieve = AsyncMock(
            side_effect=lambda **kwargs: [
                self._punkt(
                    i,
                    {
                        **create_base_content_fields(),
                        "text": f"Beitrag {i}",
                        "content_type": "statement",
                    },
                )
                for i in reversed(kwargs["ids"])
            ]
        )

        ergebnis = await repository.get_recent(limit=3)

        # Zuerst nur created, voll gelesen werden nur die drei neuesten.
        erwartet = [ids["neu"], ids["a19"], ids["a18"]]
        assert all(
            aufruf.kwargs["with_payload"] == ["created"]
            for aufruf in client.scroll.call_args_list
        )
        assert client.retrieve.call_args.kwargs["ids"] == erwartet
        assert [str(eintrag.id) for eintrag in ergebnis] == erwartet

    @pytest.mark.asyncio
    async def test_get_recent_ohne_beitraege_liest_nichts_voll(
        self, repository_mit_client
    ):
        from unittest.mock import AsyncMock

        repository, client, _ = repository_mit_client
        client.retrieve = AsyncMock()

        assert await repository.get_recent(limit=5) == []
        client.retrieve.assert_not_called()

    @pytest.mark.asyncio
    async def test_get_recent_gibt_qdrant_fehler_weiter(self, repository_mit_client):
        # Sonst saehe ein Ausfall auf der Startseite aus wie "noch keine Beitraege".
        from unittest.mock import AsyncMock

        repository, client, _ = repository_mit_client
        client.scroll = AsyncMock(side_effect=RuntimeError("Qdrant weg"))

        with pytest.raises(RuntimeError):
            await repository.get_recent(limit=5)

    @pytest.mark.asyncio
    async def test_meine_beitraege_ohne_gesperrte(self, repository_mit_client):
        repository, client, _ = repository_mit_client

        await repository.get_by_author("testuser", limit=10, offset=0)
        await repository.get_count_by_author("testuser")

        liste = client.scroll.call_args.kwargs["scroll_filter"]
        zaehlung = client.count.call_args.kwargs["count_filter"]
        assert self._gesperrte_ausgeschlossen(liste.must_not)
        assert self._gesperrte_ausgeschlossen(zaehlung.must_not)

    @staticmethod
    def _beitrag(status: str) -> dict:
        return {
            **create_base_content_fields(),
            "id": str(uuid.uuid4()),
            "text": f"Beitrag {status}",
            "content_type": "statement",
            "status": status,
        }

    @pytest.mark.asyncio
    async def test_count_zaehlt_gesperrte_nicht(
        self, repository, test_embeddings_manager
    ):
        test_embeddings_manager.add_test_data(
            "statement",
            [self._beitrag("visible"), self._beitrag("blocked")],
        )

        assert await repository.count() == 1

    @pytest.mark.asyncio
    async def test_has_content_auch_wenn_alles_gesperrt(
        self, repository, test_embeddings_manager
    ):
        # Sonst saehe die Initialisierung einen leeren Bestand und spielte die
        # Startdaten erneut ein.
        test_embeddings_manager.add_test_data("statement", [self._beitrag("blocked")])

        assert await repository.has_content() is True
