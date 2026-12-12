"""
Saal-Sprueche (Aktionen) gegen ein echtes PostgreSQL: festlegen, ersetzen, ab einem Tag
lesen und entfernen; je Tag hoechstens einer, mit optionalem Anlass-Titel.
"""

from datetime import date

import pytest

from infrastructure.database.models import Base, SaalSpruchZeile
from repositories.saal_spruch_repository import SaalSpruchRepository
from services.saal_spruch_service import Inhalt

pytestmark = pytest.mark.integration

FREITAG = date(2026, 12, 4)
SAMSTAG = date(2026, 12, 5)


@pytest.fixture
def repository(wegwerf_schema):
    Base.metadata.create_all(wegwerf_schema.engine, tables=[SaalSpruchZeile.__table__])
    return SaalSpruchRepository(wegwerf_schema)


def test_festlegen_ersetzen_lesen_entfernen(repository):
    assert repository.fuer_tag(FREITAG) is None

    repository.setzen(FREITAG, "Das bringt doch nichts")
    repository.setzen(SAMSTAG, "Klimaschutz kostet nur")
    repository.setzen(FREITAG, "Ersetzt")

    assert repository.fuer_tag(FREITAG) == Inhalt("Ersetzt")
    assert repository.ab(FREITAG) == {
        FREITAG: Inhalt("Ersetzt"),
        SAMSTAG: Inhalt("Klimaschutz kostet nur"),
    }
    assert repository.ab(SAMSTAG) == {SAMSTAG: Inhalt("Klimaschutz kostet nur")}

    repository.loeschen(FREITAG)
    repository.loeschen(FREITAG)  # ohne Spruch passiert nichts

    assert repository.fuer_tag(FREITAG) is None
    assert repository.ab(FREITAG) == {SAMSTAG: Inhalt("Klimaschutz kostet nur")}


def test_anlass_titel_speichern_ersetzen_und_wegnehmen(repository):
    repository.setzen(
        FREITAG, "Im Winter fliegt doch Eis vom Windrad!", "❄️ Eis am Windrad"
    )

    assert repository.fuer_tag(FREITAG) == Inhalt(
        "Im Winter fliegt doch Eis vom Windrad!", "❄️ Eis am Windrad"
    )

    # Emoji mit Verbinder und 30 Zeichen Text passen in die Spalte (40)
    lang = "👩🏽‍🔧 " + "x" * 30
    repository.setzen(FREITAG, "anders", lang)
    assert repository.ab(FREITAG) == {FREITAG: Inhalt("anders", lang)}

    # Ersetzen ohne Anlass nimmt ihn weg
    repository.setzen(FREITAG, "ohne")
    assert repository.fuer_tag(FREITAG) == Inhalt("ohne", None)
