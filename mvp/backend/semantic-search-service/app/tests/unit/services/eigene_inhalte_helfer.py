"""
Testdaten der eigenen Texte (services/eigene_inhalte_service.py): Punkte in der Form
der echten Payloads, PostgreSQL durch Attrappen im Speicher.
"""

import json
import uuid
from datetime import datetime, timezone
from unittest.mock import MagicMock

from repositories.eigene_inhalte_repository import (
    Bestaetigung,
    EigenerEinwurf,
    EigenerSatz,
)
from repositories.implementations.qdrant.moderation_repository import (
    QdrantModerationRepository,
)
from repositories.uebung_einreichung_repository import Einreichung
from services.eigene_inhalte_service import EigeneInhalteService
from services.moderation_service import ModerationService
from tests.conftest import create_base_content_fields

PERSON = "person-1"
ANDERE = "person-2"
JETZT = datetime(2026, 12, 24, 12, 0, tzinfo=timezone.utc)


def nr(n: int) -> str:
    return str(uuid.UUID(int=n))


KOMMENTAR, HINTERGRUND, POST, BILD, AUSSAGE, HERKUNFT = (nr(n) for n in range(1, 7))
FREMDER_KOMMENTAR, FREMDE_AUSSAGE = nr(7), nr(8)
SATZ, FREMDER_SATZ, UEBUNG, EINREICHUNG, EINWURF = (nr(n) for n in range(11, 16))


def punkt(speicher, typ: str, punkt_id: str, person: str = PERSON, **felder):
    speicher.add_test_data(
        typ,
        [
            {
                **create_base_content_fields(
                    original_author=person,
                    last_modified_by=person,
                    status="visible",
                    origin="manually_created",
                    created="2026-12-01T10:00:00+00:00",
                ),
                "id": punkt_id,
                **felder,
            }
        ],
    )


def bestand(speicher) -> None:
    """Je Art ein eigener Text und zwei fremde."""
    punkt(
        speicher,
        "commentary",
        KOMMENTAR,
        title="Titel Kommentar",
        text="Mittel",
        short_text="Kurz",
        long_text="Lang",
        references=json.dumps(
            [{"reference_id": HERKUNFT, "description": "meine Notiz"}]
        ),
        references_count=1,
    )
    punkt(
        speicher,
        "generic_text",
        HINTERGRUND,
        title="Titel Hintergrund",
        text="Hintergrundtext",
        references=[],
        status="blocked",
    )
    punkt(
        speicher,
        "post",
        POST,
        title="Titel Post",
        text="Posttext",
        author="@ich",
        platform="mastodon",
        url="https://example.org/1",
        lernpunkte=["Punkt eins"],
        kopiervorlage="Vorlage",
        status="deleted",
    )
    punkt(
        speicher,
        "image",
        BILD,
        title="Titel Bild",
        text="Unterschrift",
        image_url="https://example.org/bild.png",
    )
    punkt(
        speicher,
        "statement",
        AUSSAGE,
        text="Meine Aussage",
        replysuggestions=json.dumps([{"id": FREMDER_KOMMENTAR}]),
        replysuggestions_count=1,
    )
    punkt(
        speicher,
        "reference",
        HERKUNFT,
        text="Notiz an der Herkunft",
        reference_string="https://example.org/quelle",
    )
    punkt(
        speicher,
        "commentary",
        FREMDER_KOMMENTAR,
        ANDERE,
        title="Fremd",
        text="Fremder Text",
        references=[{"reference_id": HERKUNFT, "description": "fremde Notiz"}],
        references_count=1,
    )
    punkt(
        speicher,
        "statement",
        FREMDE_AUSSAGE,
        ANDERE,
        text="Fremde Aussage",
        replysuggestions=json.dumps([{"id": KOMMENTAR}]),
        replysuggestions_count=1,
    )


class Repository:
    """EigeneInhalteRepository im Speicher."""

    def __init__(self):
        self.satz_liste = {
            SATZ: (PERSON, "Mein Satz am fremden Einwurf"),
            FREMDER_SATZ: (ANDERE, "Fremder Satz"),
        }
        self.bestaetigungen = {}
        self.zaehler = {}
        self.vermerke = []
        self.reste = []

    def saetze(self, user_id):
        return [
            EigenerSatz(uuid.UUID(k), text, JETZT, "https://example.org/einwurf", False)
            for k, (person, text) in self.satz_liste.items()
            if person == user_id
        ]

    def einwuerfe(self, user_id):
        if user_id != PERSON:
            return []
        return [EigenerEinwurf(uuid.UUID(EINWURF), "Mein Einwurf", None, None, JETZT)]

    def satz_von(self, satz_id):
        return self.satz_liste.get(str(satz_id), (None,))[0]

    def satz_loeschen(self, satz_id, user_id):
        if self.satz_von(satz_id) != user_id:
            return False
        del self.satz_liste[str(satz_id)]
        return True

    def beitrag_reste(self, content_id):
        self.reste.append(("beitrag", str(content_id)))

    def aussage_reste(self, statement_id):
        self.reste.append(("aussage", str(statement_id)))

    def herkunft_reste(self, herkunft_id):
        self.reste.append(("herkunft", str(herkunft_id)))

    def bestaetigung(self, user_id, anlass):
        return self.bestaetigungen.get((user_id, anlass))

    def merken(
        self,
        user_id,
        anlass,
        geloescht,
        fassung=None,
        bestaetigt_am=None,
        behalten=0,
        stand=None,
    ):
        alt = self.bestaetigungen.get((user_id, anlass))
        self.bestaetigungen[(user_id, anlass)] = Bestaetigung(
            user_id,
            anlass,
            fassung,
            bestaetigt_am,
            geloescht + (alt.geloescht if alt else 0),
            behalten,
            stand,
        )

    def bestaetigung_loeschen(self, user_id, anlass):
        self.bestaetigungen.pop((user_id, anlass), None)

    def stand_leeren(self, user_id, anlass):
        pass

    def admin_zaehlen(self, auftrag_id):
        self.zaehler[auftrag_id] = self.zaehler.get(auftrag_id, 0) + 1

    def admin_zahl(self, auftrag_id):
        return self.zaehler.get(auftrag_id, 0)

    def vermerken(self, anlass, art, geloescht, auftrag_id):
        self.vermerke.append((anlass, art, geloescht))


class Einreichungen:
    def __init__(self):
        inhalt = {
            "aussage": "Aussage der Übung",
            "antworten": [{"text": "Antwort A", "urteil": "gut"}],
            "regel": "Meine Regel",
        }
        self.zeilen = {
            kennung: Einreichung(
                kennung,
                PERSON,
                "antworten",
                inhalt,
                status,
                None,
                JETZT,
                None,
                False,
                None,
            )
            for kennung, status in ((UEBUNG, "erschienen"), (EINREICHUNG, "offen"))
        }

    def von(self, user_id):
        return [e for e in self.zeilen.values() if e.user_id == user_id]

    def holen(self, kennung):
        return self.zeilen.get(kennung)

    def loeschen_ganz(self, kennung, user_id):
        return self.zeilen.pop(kennung, None) is not None


class Aufbau:
    def __init__(self, speicher):
        bestand(speicher)
        self.speicher = speicher
        self.repository = Repository()
        self.einreichungen = Einreichungen()
        self.merkliste = MagicMock()
        self.meldungen = MagicMock()
        self.mitteilung = MagicMock()
        self.moderation = ModerationService(
            report_repo=self.meldungen,
            mitteilung=self.mitteilung,
            moderation_repo=QdrantModerationRepository(embeddings_manager=speicher),
            vote_repo=MagicMock(),
            einwurf_repo=MagicMock(),
            sperre_repo=MagicMock(),
            merkliste_repo=self.merkliste,
            varianten_repo=MagicMock(),
        )
        self.dienst = EigeneInhalteService(
            speicher,
            self.repository,
            self.einreichungen,
            self.moderation.delete_content,
        )

    def daten(self):
        return self.speicher.get_data()
