"""
Spickzettel im Konto (spickzettel_konto, Jura 10.12.2026) gegen ein echtes PostgreSQL:
nur freigegebene Haeppchen bis zur Woche, kein zweiter Eintrag, Entfernen, und das
Loeschen beim Widerruf der Art.-9-Einwilligung (in derselben Transaktion) und mit dem
entfernten Haeppchen. Wegwerf-Schema aus der Fixture ``datenbank`` von
``test_loeschkommando.py``; das Loeschkommando selbst prueft dort ``spuren``.
"""

from datetime import date, datetime, timezone

import pytest

from domain.art9_einwilligung import AKTUELLER_WORTLAUT
from infrastructure.database.models import HaeppchenZeile
from repositories.art9_einwilligung_repository import Art9EinwilligungRepository
from repositories.haeppchen_repository import HaeppchenRepository
from repositories.spickzettel_repository import SpickzettelRepository
from services.art9_einwilligung_service import Art9EinwilligungService
from services.haeppchen_service import STARTINHALT
from tests.integration.test_loeschkommando import datenbank  # noqa: F401

pytestmark = pytest.mark.integration

PERSON = "lernt-was"
ANDERE = "andere-person"
VORWOCHE = date(2026, 11, 30)
WOCHE = date(2026, 12, 7)
NAECHSTE = date(2026, 12, 14)
TAG = date(2026, 12, 9)


@pytest.fixture
def spickzettel(datenbank):  # noqa: F811
    with datenbank.get_session() as s:
        for woche, art, frei in (
            (VORWOCHE, "antworten", True),
            (WOCHE, "antworten", True),
            (WOCHE, "einladen", False),
            (NAECHSTE, "antworten", True),
        ):
            s.add(
                HaeppchenZeile(
                    woche=woche,
                    art=art,
                    inhalt=STARTINHALT[art],
                    geaendert_am=datetime.now(timezone.utc),
                    freigegeben=frei,
                )
            )
    return SpickzettelRepository(datenbank)


def _paare(spickzettel, person=PERSON):
    return [(e.woche, e.art) for e in spickzettel.liste(person)]


class TestSpickzettel:
    def test_nur_freigegebene_bis_zur_woche_ohne_doppelte(self, spickzettel):
        gefunden = spickzettel.eintragen(
            PERSON,
            [
                (WOCHE, "antworten"),
                (WOCHE, "einladen"),  # Entwurf
                (NAECHSTE, "antworten"),  # noch nicht dran
                (VORWOCHE, "nachfragen"),  # gibt es nicht
            ],
            WOCHE,
            TAG,
        )
        spickzettel.eintragen(PERSON, [(WOCHE, "antworten")], WOCHE, date(2026, 12, 10))

        assert gefunden == [(WOCHE, "antworten")]
        (eintrag,) = spickzettel.liste(PERSON)
        assert eintrag.tag == TAG
        assert eintrag.inhalt["regel"] == STARTINHALT["antworten"]["regel"]
        assert _paare(spickzettel, ANDERE) == []

    def test_zuletzt_hineingekommen_zuerst_und_entfernen(self, spickzettel):
        spickzettel.eintragen(PERSON, [(VORWOCHE, "antworten")], WOCHE, TAG)
        spickzettel.eintragen(PERSON, [(WOCHE, "antworten")], WOCHE, date(2026, 12, 10))

        assert _paare(spickzettel) == [(WOCHE, "antworten"), (VORWOCHE, "antworten")]
        assert spickzettel.entfernen(PERSON, WOCHE, "antworten") is True
        assert spickzettel.entfernen(PERSON, WOCHE, "antworten") is False
        assert _paare(spickzettel) == [(VORWOCHE, "antworten")]

    def test_mit_dem_haeppchen_weg(self, datenbank, spickzettel):  # noqa: F811
        spickzettel.eintragen(PERSON, [(WOCHE, "antworten")], WOCHE, TAG)
        spickzettel.eintragen(ANDERE, [(WOCHE, "antworten")], WOCHE, TAG)

        HaeppchenRepository(datenbank).loeschen(WOCHE, "antworten")

        assert _paare(spickzettel) == []
        assert _paare(spickzettel, ANDERE) == []
        assert not spickzettel.gibt_eintraege()

    def test_widerruf_loescht_nur_den_eigenen(
        self, datenbank, spickzettel
    ):  # noqa: F811
        spickzettel.eintragen(PERSON, [(WOCHE, "antworten")], WOCHE, TAG)
        spickzettel.eintragen(ANDERE, [(WOCHE, "antworten")], WOCHE, TAG)
        dienst = Art9EinwilligungService(
            Art9EinwilligungRepository(datenbank), spickzettel=spickzettel
        )
        dienst.einwilligen(PERSON, AKTUELLER_WORTLAUT)

        dienst.widerrufen(PERSON)

        assert _paare(spickzettel) == []
        assert _paare(spickzettel, ANDERE) == [(WOCHE, "antworten")]
        assert not dienst.eingewilligt(PERSON)
