"""
Test configuration using the new dependency injection architecture.

This module provides clean test fixtures that use dependency injection
instead of complex mocking, making tests simpler and more maintainable.
"""

import datetime
import json
import os
import pytest
import uuid
import threading
from typing import Optional
from unittest.mock import AsyncMock, MagicMock, patch

# Set test environment before any imports
os.environ["TESTING"] = "true"
os.environ["KMP_DUPLICATE_LIB_OK"] = "TRUE"
# Die NLI-Stufe (#387, Standard an) laedt sonst das NLI-Modell (~1,2 GB) im
# Hintergrund. Tests der NLI-Stufe geben ihr eine Attrappe und schalten sie selbst an.
os.environ.setdefault("SEMANTIC_SEARCH_DIESELBE_AUSSAGE_NLI", "aus")

# Patch logging before imports to prevent initialization errors
import logging


def mock_get_logger(name):
    """Mock logger that doesn't require initialization."""
    return logging.getLogger(name)


# Apply the patch globally before importing any modules
patch("core.logging.get_logger", mock_get_logger).start()

# Now import the rest
from core.config import Settings
from domain.models.content_type import ContentType
from domain.models.content_status import ContentStatus
from domain.models.content_origin import ContentOrigin
from domain.interfaces.embeddings_manager import IEmbeddingsManager
from repositories.implementations.qdrant.qdrant_repository_factory import (
    QdrantRepositoryFactory,
)
from tests.fixtures.embeddings_manager import TestEmbeddingsManager


@pytest.fixture(scope="session")
def test_settings():
    """Test settings fixture."""
    return Settings(
        data_path="/tmp/test_data",
        metadata_path="/tmp/test_metadata",
        index_initial_data_path="/tmp/test_initial_data",
        qdrant_url="http://localhost:6333",
        qdrant_collection="test_collection",
        initial_data_author="test_system",
    )


@pytest.fixture
def test_embeddings_manager():
    """
    Create a test embeddings manager for each test.
    This ensures complete test isolation without singleton issues.
    """
    return TestEmbeddingsManager()


@pytest.fixture
def repository_factory(test_embeddings_manager):
    """
    Create a repository factory with injected test embeddings manager.
    """
    return QdrantRepositoryFactory(embeddings_manager=test_embeddings_manager)


@pytest.fixture(autouse=True)
def clean_singleton_state():
    """
    Clean up singleton state before and after each test.
    This ensures tests don't interfere with each other.
    """
    # Clear singleton before test
    from services.embeddings.qdrant_embeddings_manager import QdrantEmbeddingsManager

    QdrantEmbeddingsManager._instance = None
    QdrantEmbeddingsManager._lock = threading.Lock()
    # Das Rate-Limit am Zaehl-Endpunkt zaehlt sonst ueber Tests hinweg mit.
    import dependencies

    dependencies._nutzung_rate_limiter = None

    yield

    # Clear singleton after test
    QdrantEmbeddingsManager._instance = None
    QdrantEmbeddingsManager._lock = threading.Lock()


@pytest.fixture(autouse=True)
def frischer_tagesschluessel(monkeypatch):
    """
    Je Test ein neuer Tagesschluessel der Besucher (utils/besucher_pseudonym.py).

    Der prozessweite kennt sonst schon den Tag eines frueheren Tests: Ein Test mit
    einem frueheren festen Datum bekaeme dann bei jedem Aufruf einen Einmalschluessel.
    """
    import utils.besucher_pseudonym as besucher_pseudonym

    monkeypatch.setattr(
        besucher_pseudonym, "_TAGESSCHLUESSEL", besucher_pseudonym.Tagesschluessel()
    )
    # Ebenso die Schluessel der Pruefwerte (services/entdoppelung.py, #352).
    import services.entdoppelung as entdoppelung

    monkeypatch.setattr(
        entdoppelung, "_NUTZUNG_SCHLUESSEL", besucher_pseudonym.Tagesschluessel()
    )
    monkeypatch.setattr(
        entdoppelung,
        "_PAAR_SCHLUESSEL",
        entdoppelung.Fensterschluessel(tage=entdoppelung.MUSTER_FENSTER_TAGE),
    )


@pytest.fixture(autouse=True)
def schalter_admin_alle_an():
    """
    Admin-Werte der Schalter ohne Datenbank (#708): alle an, damit die bisherigen Tests
    weiter nur die Obergrenze aus ihren Settings pruefen. Die Verknuepfung aus
    Obergrenze und Admin-Wert (ohne Eintrag aus) pruefen tests/unit/services/
    test_schalter_service.py und tests/unit/api/test_schalter_api.py mit eigenem Dienst;
    dass keine Stelle an den Admin-Werten vorbei liest, tests/unit/
    test_schalter_direktzugriff.py (ueberschreibt dieses Fixture ausdruecklich).
    """
    from services.schalter_service import (
        SCHALTER,
        SchalterService,
        schalter_service_setzen,
    )

    werte = {name: True for name in SCHALTER}
    schalter_service_setzen(
        SchalterService(
            admin_werte_lesen=lambda: werte,
            admin_wert_setzen=lambda name, an, admin: werte.__setitem__(name, an),
        )
    )
    yield werte
    schalter_service_setzen(None)


@pytest.fixture(autouse=True)
def gepostet_ohne_konto_ohne_datenbank(monkeypatch):
    """
    Meldungen ohne Konto (#799) ohne Datenbank: keine Zahlen. Tests mit Zahlen stellen
    ``gepostet_ohne_konto_ohne_datenbank.wochen.return_value`` ein.
    """
    import services.gepostet_ohne_konto_service as modul

    repository = MagicMock()
    repository.wochen.return_value = {}
    monkeypatch.setattr(modul, "_service", modul.GepostetOhneKontoService(repository))
    yield repository


@pytest.fixture(autouse=True)
def wirkung_ohne_datenbank(monkeypatch):
    """
    Wirkungs-Echo und Danke (#790, #791) ohne Datenbank: keine Summen. Tests mit
    Summen stellen ``wirkung_ohne_datenbank.je_beitrag.return_value`` ein.
    """
    import services.wirkung_service as modul

    repository = MagicMock()
    repository.je_beitrag.return_value = {}
    repository.danke_zaehlen.return_value = True
    monkeypatch.setattr(modul, "_service", modul.WirkungService(repository))
    yield repository


@pytest.fixture(autouse=True)
def einstellungen_ohne_datenbank():
    """
    Admin-Einstellungen mit Textwert (services/einstellungen_service.py) ohne
    Datenbank: keine gespeicherten Werte, es gilt der Standard. Tests setzen Werte
    ueber das zurueckgegebene Dict.
    """
    from services.einstellungen_service import (
        EinstellungenService,
        einstellungen_service_setzen,
    )

    werte: dict = {}
    einstellungen_service_setzen(
        EinstellungenService(
            lesen=lambda: werte,
            setzen=lambda name, wert, admin: werte.__setitem__(name, wert),
        )
    )
    yield werte
    einstellungen_service_setzen(None)


@pytest.fixture(autouse=True)
def saisons_ohne_datenbank():
    """
    Saisons (services/saison_service.py, #782) ohne Datenbank: keine Saison, keine
    Wochenzahlen. Die aktuelle Saison der Teams fragt sie bei wirksamem Schalter;
    Tests mit Saisons setzen einen eigenen Dienst (saison_service_setzen).
    """
    from services.saison_service import SaisonService, saison_service_setzen

    repository = MagicMock()
    repository.alle.return_value = []
    saison_service_setzen(SaisonService(repository, lambda von, laufende: {}))
    yield repository
    saison_service_setzen(None)


@pytest.fixture(autouse=True)
def rangliste_ohne_datenbank(monkeypatch):
    """
    Die Einwilligung zur Rangliste (#793) ohne Datenbank: niemand hat geantwortet.
    Der Widerruf der Art.-9-Einwilligung fragt sie; Tests mit Antworten stellen
    ``rangliste_ohne_datenbank.lesen.return_value`` ein.
    """
    import repositories.rangliste_einwilligung_repository as modul
    from services.rangliste_service import rangliste_service_setzen

    repository = MagicMock()
    repository.lesen.return_value = None
    repository.teilnehmende.return_value = {}
    monkeypatch.setattr(modul, "_repository", repository)
    yield repository
    rangliste_service_setzen(None)


@pytest.fixture(autouse=True)
def miteinander_ohne_datenbank(monkeypatch):
    """
    Wer die Rangliste verlaesst, nimmt auch kleine Rangliste, Team-Rangliste und
    Herausforderungen zurueck, und die Datenschutz-Einstellungen fragen sie. Ohne diesen
    Ersatz verbaende sich ``get_miteinander_repository()`` mit dem PostgreSQL aus den
    Settings (siehe anzeigenamen_ohne_datenbank).
    """
    import repositories.miteinander_repository as modul
    from services.miteinander_service import miteinander_service_setzen

    repository = MagicMock()
    repository.eigene_ja.return_value = {}
    repository.eigene_teams.return_value = []
    monkeypatch.setattr(modul, "_repository", repository)
    yield repository
    miteinander_service_setzen(None)


@pytest.fixture(autouse=True)
def spielgefuehl_ohne_datenbank(monkeypatch):
    """
    Die Antworten auf die Frage "Spielgefuehl" (services/spielgefuehl_service.py) ohne
    Datenbank: niemand hat geantwortet. Der Widerruf der Art.-9-Einwilligung fragt
    sie auch bei ausgeschaltetem Schalter; Tests mit Antworten stellen
    ``spielgefuehl_ohne_datenbank.lesen.return_value`` ein.
    """
    import repositories.spielgefuehl_repository as modul
    from services.spielgefuehl_service import spielgefuehl_service_setzen

    repository = MagicMock()
    repository.lesen.return_value = None
    repository.teilnehmende.return_value = {}
    repository.wirksame_stufen.return_value = {}
    repository.stimmen_eingewilligte.return_value = set()
    repository.quest_einwilligung_seit.return_value = None
    repository.vergebene_namen.return_value = set()
    monkeypatch.setattr(modul, "_repository", repository)
    spielgefuehl_service_setzen(None)
    yield repository
    spielgefuehl_service_setzen(None)


@pytest.fixture(autouse=True)
def teams_ohne_datenbank():
    """
    Der TeamService haengt an Antworten mit Anzeigenamen (Teams am Namen). Ohne Ersatz
    baute er bei wirksamem Schalter das echte Repository; der Ersatz kennt keine
    Teams. Tests mit Teams setzen einen eigenen Dienst (team_service_setzen).
    """
    from services.team_service import TeamService, team_service_setzen

    repository = MagicMock()
    repository.oeffentliche_teams.return_value = {}
    team_service_setzen(TeamService(repository))
    yield repository
    team_service_setzen(None)


@pytest.fixture(autouse=True)
def team_duell_ohne_datenbank(monkeypatch):
    """
    GET /teams/meine und /users/me/widerrufbar lesen gespeicherte Duell-Ja auch ohne
    Schalter (Widerruf jederzeit). Ohne Ersatz oeffnete das das echte Repository. Der
    Ersatz kennt keine Antworten; Tests mit Duell setzen einen eigenen Dienst
    (dependency_overrides) bzw. ``team_duell_ohne_datenbank.gespeicherte_ja``.
    """
    from services.team_duell_service import TeamDuellService, team_duell_service_setzen

    repository = MagicMock()
    repository.gespeicherte_ja.return_value = []
    monkeypatch.setattr("repositories.team_duell_repository._repository", repository)
    team_duell_service_setzen(TeamDuellService(repository))
    yield repository
    team_duell_service_setzen(None)


@pytest.fixture(autouse=True)
def team_fortschritt_ohne_datenbank():
    """
    Der Wochenzaehler der Teams (services/team_fortschritt_service.py) haengt an den
    Endpunkten fuer Beitraege, Stimmen und "Ja, gepostet". Ohne Ersatz baute er bei
    wirksamem Schalter das echte Repository. Der Ersatz kennt keine Teams; Tests mit
    Teams setzen einen eigenen Dienst (team_fortschritt_service_setzen).
    """
    from services.team_fortschritt_service import (
        TeamFortschrittService,
        team_fortschritt_service_setzen,
    )

    repository = MagicMock()
    repository.eigene_teams.return_value = []
    team_fortschritt_service_setzen(TeamFortschrittService(repository))
    yield repository
    team_fortschritt_service_setzen(None)


@pytest.fixture(autouse=True)
def anzeigenamen_ohne_datenbank(monkeypatch):
    """
    Der AnzeigenameService haengt an jeder angemeldeten Antwort. Ohne diesen Ersatz
    baute der erste Aufruf das echte UserRepository, und get_app_database() verbaende
    sich mit dem PostgreSQL aus den Settings - auf der Dev-VM ist das der laufende
    Dev-Stack. Der Ersatz kennt keine Namen; Tests, die welche brauchen, stellen sie
    ueber ``anzeigenamen_ohne_datenbank.anzeigenamen.return_value`` ein.
    """
    import services.anzeigename_service as modul

    repository = MagicMock()
    repository.anzeigenamen.return_value = {}
    monkeypatch.setattr(
        modul, "_anzeigename_service", modul.AnzeigenameService(repository)
    )
    yield repository


@pytest.fixture(autouse=True)
def merkliste_ohne_datenbank(monkeypatch):
    """
    Das endgueltige Entfernen eines Beitrags und der Widerruf raeumen die Merkliste mit
    auf (#758). Ohne diesen Ersatz verbaende sich ``get_merkliste_repository()`` mit dem
    PostgreSQL aus den Settings (siehe anzeigenamen_ohne_datenbank). Tests gegen
    PostgreSQL bauen ihr eigenes ``MerklisteRepository(datenbank)``.
    """
    import repositories.merkliste_repository as modul

    repository = MagicMock()
    repository.liste.return_value = []
    monkeypatch.setattr(modul, "_repository", repository)
    yield repository


@pytest.fixture(autouse=True)
def spickzettel_ohne_datenbank(monkeypatch):
    """
    Der Widerruf loescht den Spickzettel im Konto mit (spickzettel_konto). Ohne diesen
    Ersatz verbaende sich ``get_spickzettel_repository()`` mit dem PostgreSQL aus den
    Settings (siehe anzeigenamen_ohne_datenbank).
    """
    import repositories.spickzettel_repository as modul

    repository = MagicMock()
    repository.liste.return_value = []
    repository.eintragen.return_value = []
    repository.gibt_eintraege.return_value = False
    monkeypatch.setattr(modul, "_repository", repository)
    yield repository


@pytest.fixture(autouse=True)
def haeppchen_geuebt_ohne_datenbank(monkeypatch):
    """
    Spielgefuehl "Aus" loescht die geuebten Kontern-Haeppchen mit (haeppchen_punkte).
    Ohne diesen Ersatz verbaende sich ``get_haeppchen_geuebt_repository()`` mit dem
    PostgreSQL aus den Settings (siehe anzeigenamen_ohne_datenbank).
    """
    import repositories.haeppchen_geuebt_repository as modul

    repository = MagicMock()
    repository.von.return_value = []
    monkeypatch.setattr(modul, "_repository", repository)
    yield repository


@pytest.fixture(autouse=True)
def punkteflug_ohne_datenbank(monkeypatch):
    """
    Der Punkteflug ist seit dem 19.12.2026 Basisfunktion: Jede Stimme, jeder Beitrag und
    jedes Haeppchen rechnet die Gesamtpunkte vorher und nachher. Ohne diesen Ersatz
    verbaende sich der Punktedienst mit dem PostgreSQL aus den Settings (siehe
    anzeigenamen_ohne_datenbank). Der Ersatz sammelt keine Punkte, also fliegt nichts;
    Tests des Flugs setzen ``get_punkteflug_messer`` selbst (test_punkteflug_api.py).
    """
    import dependencies
    from domain.punkte import Punktestand

    dienst = MagicMock()
    dienst.punkte = AsyncMock(
        return_value=Punktestand(tun=0, quests=0, wirkung=0, sammelt=False)
    )
    monkeypatch.setattr(dependencies, "punkte_fuer_den_flug", lambda settings: dienst)
    yield dienst


@pytest.fixture(autouse=True)
def art9_einwilligung_ohne_datenbank(monkeypatch):
    """
    Die schreibenden Endpunkte pruefen die Art.-9-Einwilligung (#489,
    ``require_art9_einwilligung``). Ohne diesen Ersatz verbaende sich der erste
    Aufruf mit dem PostgreSQL aus den Settings (siehe anzeigenamen_ohne_datenbank).
    Der Ersatz laesst jede Person als eingewilligt durch; Tests ohne Einwilligung
    setzen ``art9_einwilligung_ohne_datenbank.lesen.return_value = None``.
    """
    import services.art9_einwilligung_service as modul
    from domain.art9_einwilligung import AKTUELLER_WORTLAUT
    from repositories.art9_einwilligung_repository import Art9Einwilligung

    repository = MagicMock()
    repository.lesen.return_value = Art9Einwilligung(
        wortlaut=AKTUELLER_WORTLAUT,
        eingewilligt_am=datetime.datetime(2026, 11, 5, tzinfo=datetime.timezone.utc),
        widerrufen_am=None,
    )
    repository.ohne_lesen.return_value = None
    # Wie lesen: alle eingewilligt (eine Abfrage fuer viele Kennungen)
    repository.zaehlende.side_effect = lambda kennungen: set(kennungen)
    monkeypatch.setattr(modul, "_service", modul.Art9EinwilligungService(repository))
    yield repository


@pytest.fixture(autouse=True)
def nutzungsbedingungen_ohne_datenbank(monkeypatch):
    """
    Die gesperrten Endpunkte pruefen vor der Art.-9-Einwilligung die Zustimmung zu den
    Nutzungsbedingungen (``require_art9_einwilligung``). Der Ersatz laesst jede Person
    als zugestimmt durch, ohne PostgreSQL; Tests ohne Zustimmung setzen
    ``nutzungsbedingungen_ohne_datenbank.lesen.return_value = None``.
    """
    import services.nutzungsbedingungen_service as modul
    from domain.nutzungsbedingungen import AKTUELLER_STAND
    from repositories.nutzungsbedingungen_repository import NbZustimmung

    repository = MagicMock()
    repository.lesen.return_value = NbZustimmung(
        stand=AKTUELLER_STAND,
        zugestimmt_am=datetime.datetime(2026, 11, 20, tzinfo=datetime.timezone.utc),
    )
    monkeypatch.setattr(modul, "_service", modul.NutzungsbedingungenService(repository))
    yield repository


@pytest.fixture(autouse=True)
def punkte_einwilligung_ohne_datenbank(monkeypatch):
    """
    Punkte, Meilensteine und Muster-Hinweise pruefen die Einwilligung "Punkte und
    Meilensteine" (#351). Der Ersatz laesst jede Person als eingewilligt durch, ohne
    PostgreSQL; Tests ohne Einwilligung setzen
    ``punkte_einwilligung_ohne_datenbank.eingewilligt.return_value = False``.
    """
    import repositories.punkte_einwilligung_repository as modul

    repository = MagicMock()
    repository.eingewilligt.return_value = True
    repository.eingewilligte.side_effect = lambda kennungen: set(kennungen)
    repository.lesen.return_value = None
    monkeypatch.setattr(modul, "_repository", repository)
    yield repository


@pytest.fixture(autouse=True)
def muster_hinweise_ohne_datenbank(monkeypatch):
    """
    Muster-Hinweise (services/muster_hinweise_service.py) ohne Datenbank: keine
    Hinweise. Ein Widerruf ("Punkte und Meilensteine" Nein, Spielgefuehl aus) loescht
    die Hinweise der Person; Tests pruefen das ueber
    ``muster_hinweise_ohne_datenbank.vergessen``.
    """
    import repositories.muster_hinweis_repository as modul

    repository = MagicMock()
    repository.hinweise.return_value = []
    repository.vergessen.return_value = 0
    monkeypatch.setattr(modul, "_repository", repository)
    yield repository


@pytest.fixture(autouse=True)
def guete_ohne_datenbank(monkeypatch):
    """
    Lesende Antworten ergaenzen an Beitraegen die Guete (#427). Ohne diesen Ersatz
    baute der erste Aufruf das echte VoteRepository (siehe
    anzeigenamen_ohne_datenbank) und luede das Sprachmodell. Der Ersatz kennt keine
    Stimmen und keinen Kriterienanteil: Karten sind "neu". Tests, die mehr brauchen,
    stellen ``guete_ohne_datenbank.stimmen_je_beitrag.return_value`` ein.
    """
    import dependencies
    from services.gegenlesen.gegenlesen_service import Gegengelesen
    from services.guete_service import GueteService

    gegenlesen = MagicMock()
    gegenlesen.gegenlesen.return_value = Gegengelesen(guete=None, anmerkungen=[])
    repository = MagicMock()
    repository.stimmen_je_beitrag.return_value = {}
    monkeypatch.setattr(
        dependencies, "_guete_service", GueteService(gegenlesen, repository)
    )
    yield repository


@pytest.fixture(autouse=True)
def suchen_ohne_treffer_ohne_datenbank(monkeypatch):
    """
    Jede Suche meldet sich bei der Kennzahl "Suchen ohne Treffer", und ein
    Hintergrund-Task loescht alte Wochen. Ohne diesen Ersatz baute der erste
    Aufruf das echte Repository und verbaende sich mit dem PostgreSQL aus den
    Settings (siehe anzeigenamen_ohne_datenbank).
    """
    import repositories.suchen_ohne_treffer_repository as modul

    repository = MagicMock()
    repository.haeufigste.return_value = []
    # Keine Suchanfrage ueber der Schwelle (und damit keine fuer alle sichtbar).
    repository.ueber_der_schwelle.return_value = []
    # Niemand hat schon ohne Treffer gesucht (#362, schon_gesucht).
    repository.personen.return_value = 0
    monkeypatch.setattr(modul, "_repository", repository)
    yield repository


@pytest.fixture(autouse=True)
def suchanfrage_freigaben_ohne_datenbank(monkeypatch):
    """
    Wer Aussagen fuer Nicht-Admins liest, fragt die Freigaben der Vormoderation ab
    (SuchenOhneTrefferService.sichtbar_fuer_alle). Ohne diesen Ersatz baute der erste
    Aufruf das echte Repository (siehe anzeigenamen_ohne_datenbank). Der Ersatz
    kennt keine Entscheidung: Keine Suchanfrage ist freigegeben.
    """
    import repositories.suchanfrage_freigabe_repository as modul

    repository = MagicMock()
    repository.entscheidungen.return_value = {}
    monkeypatch.setattr(modul, "_repository", repository)
    yield repository


@pytest.fixture
def sichtbare_suchanfragen(suchen_ohne_treffer_ohne_datenbank):
    """
    Die unbeantworteten Suchanfragen, die als ueber der Schwelle und freigegeben
    gelten (Vormoderation): Ein Test legt IDs hinein. Ohne diese Fixture ist keine
    sichtbar.
    """
    sichtbar = set()
    suchen_ohne_treffer_ohne_datenbank.ueber_der_schwelle.side_effect = (
        lambda seit_woche, mindestanzahl, freigabe=None: list(sichtbar)
    )
    return sichtbar


@pytest.fixture(autouse=True)
def varianten_ohne_datenbank(monkeypatch):
    """
    Suche, /content/recent, "Oft genutzt" und das Loeschen fragen die Varianten ab
    (#356, ``get_varianten_repository``). Ohne diesen Ersatz baute der erste Aufruf
    das echte Repository und verbaende sich mit dem PostgreSQL aus den Settings
    (siehe anzeigenamen_ohne_datenbank). Der Ersatz kennt keine Varianten.
    """
    import repositories.varianten_repository as modul

    repository = MagicMock()
    repository.anzahl_je_original.return_value = {}
    repository.varianten_von.return_value = []
    monkeypatch.setattr(modul, "_repository", repository)
    yield repository


@pytest.fixture(autouse=True)
def aussage_themen_ohne_datenbank(monkeypatch):
    """
    Die Suche haengt die Themen an ihre Aussagen (``get_aussage_themen_service``).
    Ohne diesen Ersatz baute der erste Aufruf das echte Repository und verbaende
    sich mit dem PostgreSQL aus den Settings (siehe anzeigenamen_ohne_datenbank);
    in der CI gibt es dort keins (#460). Der Ersatz kennt keine Themen.

    Gilt auch unter ``tests/integration/``: Eine Suche dort sieht keine echten Themen.
    Wer sie braucht, setzt ``modul._repository`` im Test selbst (oder baut das
    Repository direkt wie ``test_aussage_themen.py``).
    """
    import repositories.aussage_themen_repository as modul

    repository = MagicMock(spec=modul.AussageThemenRepository)
    repository.themen_von.return_value = {}
    repository.zuordnungen.return_value = {}
    repository.aussagen_mit_thema.return_value = []
    monkeypatch.setattr(modul, "_repository", repository)
    # "Alles zum Thema" (#754) haelt Ranglisten je Thema; jeder Test beginnt ohne.
    from services.themen_aussagen_service import zwischenspeicher_leeren

    zwischenspeicher_leeren()
    yield repository


# Sperrgrund und Begruendung fuer Tests, die nur sperren muessen (#448).
GRUND_FUER_SPERRE = {"sperrgrund": "ohne_bezug", "begruendung": "Kein Bezug zum Zweck."}


def create_base_content_fields(**overrides):
    """
    Create base content fields with all required attributes.

    This is a helper function, not a fixture, so it can accept parameters.
    """
    now = datetime.datetime.now()
    base_fields = {
        "created": now,
        "last_modified": now,
        "updated": now,  # Some models expect this field
        "original_author": "test_user",
        "last_modified_by": "test_user",
        "authors": [],
        "edit_history": [],
        "status": ContentStatus.VISIBLE,
        "origin": ContentOrigin.INITIAL_DATA,
        "most_similar_similarity_score": None,
        "most_similar_content_id": None,
        "report_count": 0,
    }
    base_fields.update(overrides)
    return base_fields


def add_aussage_mit_verweis(speicher, beitrag_id: str) -> str:
    """
    Eine Aussage im TestEmbeddingsManager anlegen, deren einziger Antwortvorschlag
    beitrag_id ist; gibt ihre Kennung zurueck.
    """
    aussage_id = str(uuid.uuid4())
    speicher.add_test_data(
        "statement",
        [
            {
                **create_base_content_fields(),
                "id": aussage_id,
                "replysuggestions": json.dumps([{"id": beitrag_id}]),
                "replysuggestions_count": 1,
            }
        ],
    )
    return aussage_id


# Test data factories for common content types
def create_statement_data(**overrides):
    """Create test data for a statement."""
    data = {
        "text": "Climate change requires immediate action",
        "title": "Climate Action Statement",
        "party": "Green Party",
        "author": "Test Author",
        "references": [],
        "sources": [],
        "replySuggestions": [],
        "replysuggestions": [],  # Alternative spelling
        "replysuggestions_count": 0,
    }
    data.update(overrides)
    return data


def create_commentary_data(**overrides):
    """Create test data for a commentary."""
    data = {
        "text": "This is a comprehensive analysis of the climate situation",
        "title": "Climate Analysis",
        "short_text": "Climate analysis",
        "long_text": "This is a comprehensive analysis of the climate situation",
        "references": [],
        "references_count": 0,
    }
    data.update(overrides)
    return data


def create_reference_data(**overrides):
    """Create test data for a reference."""
    data = {
        "text": "Scientific study on climate change impacts",
        "reference_string": "https://example.com/study",
    }
    data.update(overrides)
    return data


def create_generic_text_data(**overrides):
    """Create test data for generic text."""
    data = {
        "text": "General information about environmental policies",
        "title": "Environmental Policy Info",
        "references": [],
        "references_count": 0,
    }
    data.update(overrides)
    return data


def create_image_data(**overrides):
    """Create test data for an image."""
    data = {
        "title": "Test Image Title",
        "image_url": "https://example.com/test-image.jpg",
        "text": "Protesters holding signs at a climate rally",
        "description_model": None,
    }
    data.update(overrides)
    return data
