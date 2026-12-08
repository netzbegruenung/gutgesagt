"""
Satz-Feed gegen ein echtes PostgreSQL (domain/satz_feed.py): Freigabe am eigenen Satz,
Aendern nimmt sie zurueck, Bestand erscheint nie, Gemeldetes und Verworfenes nicht.
Wegwerf-Schema aus der Fixture ``datenbank`` von ``test_loeschkommando.py``.
"""

import uuid
from datetime import datetime, timedelta, timezone

import pytest

from domain.satz_feed import MELDE_TYP
from infrastructure.database.models import ContentReport, Einwurf, Satz
from repositories.einwurf_repository import EinwurfRepository
from tests.integration.test_cc0_wortlaut import _SitzungWieImDienst
from tests.integration.test_loeschkommando import datenbank  # noqa: F401

pytestmark = pytest.mark.integration

WORTLAUT = "startseite-satz-2026-12-08"


@pytest.fixture
def repository(datenbank):  # noqa: F811
    return EinwurfRepository(_SitzungWieImDienst(datenbank))


def _einwurf(datenbank, status="open", url=None) -> uuid.UUID:  # noqa: F811
    with datenbank.get_session() as s:
        einwurf = Einwurf(content="Fund mit Name", url=url, status=status)
        s.add(einwurf)
        s.flush()
        return einwurf.id


def _fenster():
    jetzt = datetime.now(timezone.utc)
    return jetzt - timedelta(days=1), jetzt + timedelta(minutes=1)


def _satz_id(datenbank, einwurf_id, person):  # noqa: F811
    with datenbank.get_session() as s:
        return (
            s.query(Satz.id)
            .filter(Satz.raw_input_id == einwurf_id, Satz.user_id == person)
            .scalar()
        )


def test_bestand_ohne_freigabe_erscheint_nie(datenbank, repository):  # noqa: F811
    einwurf = _einwurf(datenbank)
    repository.satz_speichern(einwurf, "alice", "Ein alter Satz ohne Freigabe")

    assert repository.feed_kandidaten(*_fenster()) == []


def test_freigabe_mit_nachweis_und_ohne_link(datenbank, repository):  # noqa: F811
    einwurf = _einwurf(datenbank, url="https://www.instagram.com/p/abc/")
    repository.satz_speichern(einwurf, "alice", "Windkraft schafft Jobs vor Ort")

    assert repository.startseite_setzen(einwurf, "alice", WORTLAUT) is True

    with datenbank.get_session() as s:
        zeile = s.query(Satz).filter(Satz.raw_input_id == einwurf).one()
        # Nachweis: Kennung (user_id), Zeitpunkt, Kennung des Erklaerungstexts
        assert (zeile.user_id, zeile.startseite_wortlaut) == ("alice", WORTLAUT)
        assert zeile.startseite_freigabe_am is not None
    [kandidat] = repository.feed_kandidaten(*_fenster())
    assert kandidat.satz == "Windkraft schafft Jobs vor Ort"
    assert repository.get_by_id(einwurf, "alice")["own_startseite"] is True
    # Fremde sehen nicht, ob ein anderer Satz freigegeben ist
    assert repository.get_by_id(einwurf, "bob")["own_startseite"] is False


def test_nur_der_eigene_satz(datenbank, repository):  # noqa: F811
    einwurf = _einwurf(datenbank)
    repository.satz_speichern(einwurf, "alice", "Satz von Alice")

    assert repository.startseite_setzen(einwurf, "bob", WORTLAUT) is False
    assert repository.feed_kandidaten(*_fenster()) == []


def test_aendern_nimmt_die_freigabe_zurueck(datenbank, repository):  # noqa: F811
    einwurf = _einwurf(datenbank)
    repository.satz_speichern(einwurf, "alice", "Erste Fassung")
    repository.startseite_setzen(einwurf, "alice", WORTLAUT)

    # Gleicher Text (erneutes Sichern) laesst sie stehen
    repository.satz_speichern(einwurf, "alice", "Erste Fassung")
    assert len(repository.feed_kandidaten(*_fenster())) == 1

    repository.satz_speichern(einwurf, "alice", "Zweite Fassung")
    assert repository.feed_kandidaten(*_fenster()) == []
    assert repository.get_by_id(einwurf, "alice")["own_startseite"] is False


def test_von_der_startseite_nehmen(datenbank, repository):  # noqa: F811
    einwurf = _einwurf(datenbank)
    repository.satz_speichern(einwurf, "alice", "Ein Satz")
    repository.startseite_setzen(einwurf, "alice", WORTLAUT)

    repository.startseite_setzen(einwurf, "alice", None)

    assert repository.feed_kandidaten(*_fenster()) == []


@pytest.mark.parametrize(
    "status, sichtbar",
    [("pending", False), ("reviewed", False), ("dismissed", True)],
)
def test_gemeldet_unsichtbar_bis_abgewiesen(
    datenbank, repository, status, sichtbar  # noqa: F811
):
    einwurf = _einwurf(datenbank)
    repository.satz_speichern(einwurf, "alice", "Ein gemeldeter Satz")
    repository.startseite_setzen(einwurf, "alice", WORTLAUT)
    with datenbank.get_session() as s:
        s.add(
            ContentReport(
                content_id=_satz_id(datenbank, einwurf, "alice"),
                content_type=MELDE_TYP,
                reported_by_session_id="besuch",
                reason="spam",
                status=status,
            )
        )

    assert bool(repository.feed_kandidaten(*_fenster())) is sichtbar


def test_verworfener_einwurf_nicht(datenbank, repository):  # noqa: F811
    einwurf = _einwurf(datenbank)
    repository.satz_speichern(einwurf, "alice", "Ein Satz")
    repository.startseite_setzen(einwurf, "alice", WORTLAUT)
    with datenbank.get_session() as s:
        s.query(Einwurf).filter(Einwurf.id == einwurf).update({"status": "discarded"})

    assert repository.feed_kandidaten(*_fenster()) == []


def test_satz_text(datenbank, repository):  # noqa: F811
    einwurf = _einwurf(datenbank)
    repository.satz_speichern(einwurf, "alice", "Text zum Melden")

    assert (
        repository.satz_text(_satz_id(datenbank, einwurf, "alice")) == "Text zum Melden"
    )
    assert repository.satz_text(uuid.uuid4()) is None
