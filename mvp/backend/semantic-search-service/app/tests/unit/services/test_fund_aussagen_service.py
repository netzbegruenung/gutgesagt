"""
Aussagen aus dem Weg Antworten (services/fund_aussagen_service.py): erscheinen erst nach
der Wartezeit des Satz-Feeds und gehen ohne Antwort 365 Tage nach dem Anlegen.
"""

import uuid
from datetime import date, datetime, timedelta, timezone
from unittest.mock import AsyncMock, MagicMock

import pytest

from repositories.fund_aussagen_repository import WartendeAussage
from services.fund_aussagen_service import (
    FUND_AUSSAGE_OHNE_ANTWORT_TAGE,
    FundAussagenService,
)

pytestmark = [pytest.mark.unit, pytest.mark.asyncio]

JETZT = datetime(2026, 12, 18, 12, 0, tzinfo=timezone.utc)
WARTEZEIT = timedelta(hours=24)


def _wartend(erscheint=True, themen=()):
    return WartendeAussage(
        id=uuid.uuid4(),
        user_id="kim",
        text="Wärmepumpen lohnen sich im Altbau nicht.",
        themen=tuple(themen),
        erscheint=erscheint,
    )


def _service(repo, statements=None, moderation=None, themen=None, punkte=True):
    return FundAussagenService(
        repo,
        statements or MagicMock(),
        moderation or MagicMock(delete_content=AsyncMock(return_value=True)),
        themen,
        wartezeit=lambda: WARTEZEIT,
        punkte_eingewilligt=lambda user_id: punkte,
    )


class TestFaelligeAnlegen:
    async def test_fragt_nur_nach_der_wartezeit_des_satz_feeds(self):
        repo = MagicMock(faellige=MagicMock(return_value=[]))

        await _service(repo).faellige_anlegen(JETZT)

        repo.faellige.assert_called_once_with(JETZT - WARTEZEIT)

    async def test_legt_faellige_an_und_vermerkt_sie(self):
        aussage = _wartend()
        aussage_id = uuid.uuid4()
        repo = MagicMock(faellige=MagicMock(return_value=[aussage]))
        statements = MagicMock(
            vorab_anlegen=AsyncMock(return_value=(True, aussage_id, aussage.text))
        )

        n = await _service(repo, statements).faellige_anlegen(JETZT)

        assert n == 1
        statements.vorab_anlegen.assert_awaited_once_with(aussage.text, "kim")
        repo.erschienen.assert_called_once_with(aussage.id, aussage_id, True)

    async def test_vorhandene_aussage_wird_nur_verknuepft(self):
        aussage = _wartend()
        vorhanden = uuid.uuid4()
        repo = MagicMock(faellige=MagicMock(return_value=[aussage]))
        statements = MagicMock(
            vorab_anlegen=AsyncMock(return_value=(False, vorhanden, "alt"))
        )

        await _service(repo, statements).faellige_anlegen(JETZT)

        repo.erschienen.assert_called_once_with(aussage.id, vorhanden, False)

    async def test_verworfener_braunbrocken_erscheint_nicht(self):
        weg = _wartend(erscheint=False)
        repo = MagicMock(faellige=MagicMock(return_value=[weg]))
        statements = MagicMock(vorab_anlegen=AsyncMock())

        n = await _service(repo, statements).faellige_anlegen(JETZT)

        assert n == 0
        statements.vorab_anlegen.assert_not_awaited()
        repo.entfernen.assert_called_once_with([weg.id])

    async def test_ein_fehler_haelt_die_anderen_nicht_auf(self):
        erste, zweite = _wartend(), _wartend()
        repo = MagicMock(faellige=MagicMock(return_value=[erste, zweite]))
        statements = MagicMock(
            vorab_anlegen=AsyncMock(
                side_effect=[RuntimeError("qdrant"), (True, uuid.uuid4(), "x")]
            )
        )

        n = await _service(repo, statements).faellige_anlegen(JETZT)

        assert n == 1
        assert repo.erschienen.call_args.args[0] == zweite.id


class TestPunkteBeimErscheinen:
    """Jura 18.12.2026, A4: ohne Punkte keine Kennung an der erschienenen Zeile."""

    def _faellig(self):
        aussage = _wartend()
        repo = MagicMock(faellige=MagicMock(return_value=[aussage]))
        statements = MagicMock(
            vorab_anlegen=AsyncMock(return_value=(True, uuid.uuid4(), aussage.text))
        )
        return aussage, repo, statements

    async def test_mit_punkten_bleibt_die_kennung(self):
        aussage, repo, statements = self._faellig()

        await _service(repo, statements, punkte=True).faellige_anlegen(JETZT)

        repo.kennung_leeren.assert_not_called()

    async def test_ohne_punkte_geht_die_kennung_beim_erscheinen(self):
        aussage, repo, statements = self._faellig()

        n = await _service(repo, statements, punkte=False).faellige_anlegen(JETZT)

        assert n == 1
        # Autorin der Aussage bleibt die Person
        statements.vorab_anlegen.assert_awaited_once_with(aussage.text, "kim")
        repo.kennung_leeren.assert_called_once_with(aussage.id)

    async def test_laesst_es_sich_nicht_pruefen_geht_die_kennung(self):
        aussage, repo, statements = self._faellig()
        dienst = FundAussagenService(
            repo,
            statements,
            MagicMock(),
            wartezeit=lambda: WARTEZEIT,
            punkte_eingewilligt=MagicMock(side_effect=RuntimeError("db")),
        )

        assert await dienst.faellige_anlegen(JETZT) == 1
        repo.kennung_leeren.assert_called_once_with(aussage.id)


class TestKontoWaehrendDesAnlegens:
    async def test_ist_die_zeile_weg_geht_die_neue_aussage_wieder(self):
        # Jura 18.12.2026, S6: Loeschauftrag oder Konto waehrend des Anlegens
        aussage = _wartend()
        aussage_id = uuid.uuid4()
        repo = MagicMock(
            faellige=MagicMock(return_value=[aussage]),
            erschienen=MagicMock(return_value=False),
        )
        statements = MagicMock(
            vorab_anlegen=AsyncMock(return_value=(True, aussage_id, aussage.text))
        )
        moderation = MagicMock(delete_content=AsyncMock(return_value=True))

        n = await _service(repo, statements, moderation).faellige_anlegen(JETZT)

        assert n == 0
        moderation.delete_content.assert_awaited_once_with(
            str(aussage_id), "statement", None
        )

    async def test_eine_vorhandene_bleibt(self):
        aussage = _wartend()
        repo = MagicMock(
            faellige=MagicMock(return_value=[aussage]),
            erschienen=MagicMock(return_value=False),
        )
        statements = MagicMock(
            vorab_anlegen=AsyncMock(return_value=(False, uuid.uuid4(), aussage.text))
        )
        moderation = MagicMock(delete_content=AsyncMock(return_value=True))

        await _service(repo, statements, moderation).faellige_anlegen(JETZT)

        moderation.delete_content.assert_not_awaited()


class TestLoeschfrist:
    async def test_ohne_antwort_geht_die_aussage_mit_antwort_bleibt_sie(self):
        ohne, mit, vorhanden = uuid.uuid4(), uuid.uuid4(), uuid.uuid4()
        zeilen = [(uuid.uuid4(), ohne, True), (uuid.uuid4(), mit, True)]
        zeilen.append((uuid.uuid4(), vorhanden, False))
        repo = MagicMock(frist_abgelaufen=MagicMock(return_value=zeilen))
        statements = MagicMock(mit_kommentar=AsyncMock(return_value={mit}))
        moderation = MagicMock(delete_content=AsyncMock(return_value=True))

        n = await _service(repo, statements, moderation).ohne_antwort_loeschen(
            date(2027, 12, 20)
        )

        assert n == 1
        moderation.delete_content.assert_awaited_once_with(str(ohne), "statement", None)
        # Eine vorhandene Aussage fragt die Frist gar nicht erst
        statements.mit_kommentar.assert_awaited_once_with([ohne, mit])
        # Ohne Antwort und vorhanden: Zeile geht. Mit Antwort bleibt sie fuer die Punkte
        # (Jura 18.12.2026, S7), ohne Text
        assert sorted(repo.entfernen.call_args.args[0]) == sorted(
            [zeilen[0][0], zeilen[2][0]]
        )
        repo.beantwortet_behalten.assert_called_once_with([zeilen[1][0]])

    async def test_grenze_sind_365_tage(self):
        repo = MagicMock(frist_abgelaufen=MagicMock(return_value=[]))
        heute = date(2027, 12, 20)

        await _service(repo).ohne_antwort_loeschen(heute)

        grenze = repo.frist_abgelaufen.call_args.args[0]
        assert grenze.date() == heute - timedelta(days=FUND_AUSSAGE_OHNE_ANTWORT_TAGE)
        assert FUND_AUSSAGE_OHNE_ANTWORT_TAGE == 365

    async def test_scheitert_das_entfernen_bleibt_die_zeile(self):
        zeile = (uuid.uuid4(), uuid.uuid4(), True)
        repo = MagicMock(frist_abgelaufen=MagicMock(return_value=[zeile]))
        statements = MagicMock(mit_kommentar=AsyncMock(return_value=set()))
        moderation = MagicMock(delete_content=AsyncMock(side_effect=RuntimeError()))

        await _service(repo, statements, moderation).ohne_antwort_loeschen(
            date(2027, 12, 20)
        )

        repo.entfernen.assert_called_once_with([])
