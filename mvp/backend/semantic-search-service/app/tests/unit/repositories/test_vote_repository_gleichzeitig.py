"""Ein Doppelklick auf den Daumen: gleichzeitige Schreibzugriffe duerfen keinen Fehler geben."""

import uuid
from contextlib import contextmanager
from datetime import datetime
from types import SimpleNamespace
from unittest.mock import MagicMock

import pytest
from sqlalchemy.exc import OperationalError

from repositories.vote_repository import VoteRepository, ist_serialisierungsfehler

pytestmark = [pytest.mark.unit]

INHALT = uuid.UUID("11111111-1111-4111-8111-111111111111")


class SerialisierungKaputt(Exception):
    pgcode = "40001"


def _repo(ergebnisse):
    """Ein Repository, dessen Sitzungen nacheinander ``ergebnisse`` liefern (Ausnahme oder Zeile)."""
    sitzungen = []

    @contextmanager
    def get_session():
        sitzung = MagicMock()
        ergebnis = ergebnisse[len(sitzungen)]
        sitzungen.append(sitzung)
        if isinstance(ergebnis, Exception):
            sitzung.execute.side_effect = [None, ergebnis]
        else:
            sitzung.execute.side_effect = [
                None,
                SimpleNamespace(fetchone=lambda: ergebnis),
            ]
        yield sitzung

    return VoteRepository(db=SimpleNamespace(get_session=get_session)), sitzungen


def _zeile():
    return SimpleNamespace(
        id=uuid.uuid4(),
        user_id="k1",
        content_id=INHALT,
        vote_type="like",
        created=datetime(2026, 12, 16),
    )


def _serialisierung():
    return OperationalError("INSERT", {}, SerialisierungKaputt())


def test_serialisierungsfehler_wird_einmal_wiederholt():
    repo, sitzungen = _repo([_serialisierung(), _zeile()])

    vote = repo.upsert_vote("k1", INHALT, "like")

    assert vote.vote_type == "like"
    assert len(sitzungen) == 2


def test_anderer_fehler_wird_nicht_wiederholt():
    repo, sitzungen = _repo([OperationalError("INSERT", {}, Exception("weg"))])

    with pytest.raises(OperationalError):
        repo.upsert_vote("k1", INHALT, "like")

    assert len(sitzungen) == 1


def test_zweiter_serialisierungsfehler_geht_weiter():
    repo, sitzungen = _repo([_serialisierung(), _serialisierung()])

    with pytest.raises(OperationalError):
        repo.upsert_vote("k1", INHALT, "like")

    assert len(sitzungen) == 2


def test_erkennung():
    assert ist_serialisierungsfehler(_serialisierung())
    assert not ist_serialisierungsfehler(ValueError("x"))
