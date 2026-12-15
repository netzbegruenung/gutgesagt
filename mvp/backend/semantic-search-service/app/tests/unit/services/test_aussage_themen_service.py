"""
Unit-Tests fuer die Themen an Aussagen: von Hand zuordnen, lesen und als Testset
exportieren.

Das Repository ist durch einen Speicher im Arbeitsspeicher ersetzt (gleiche
Schnittstelle wie AussageThemenRepository), die Aussagen durch einen gemockten
StatementService. Dass das Repository in PostgreSQL dasselbe tut, prueft
tests/integration/test_aussage_themen.py.
"""

import uuid
from datetime import datetime, timezone
from types import SimpleNamespace
from unittest.mock import AsyncMock, Mock

import pytest

from domain.models.content_origin import ContentOrigin
from domain.models.content_status import ContentStatus
from domain.themen import ThemaUngueltig, Zuordnungsart
from services.aussage_themen_service import (
    VON_HAND,
    AussageThemenService,
    ThemenZuordnung,
)
from services.content.statement_service import AussageNichtGefunden, StatementService

pytestmark = [pytest.mark.unit, pytest.mark.asyncio]

A = uuid.UUID("11111111-1111-1111-1111-111111111111")
B = uuid.UUID("22222222-2222-2222-2222-222222222222")
C = uuid.UUID("33333333-3333-3333-3333-333333333333")


class SpeicherRepository:
    def __init__(self):
        self.zeilen = {}

    def setzen(self, statement_id, themen, zuordnungsart):
        self.zeilen[statement_id] = [(t, zuordnungsart) for t in themen]

    def ergaenzen(self, statement_id, themen, zuordnungsart):
        # Wie AussageThemenRepository.ergaenzen, dort unter der Sperre der Aussage.
        if self.zeilen.get(statement_id):
            return [t for t, _ in self.zeilen[statement_id]]
        if themen:
            self.setzen(statement_id, themen, zuordnungsart)
        return list(themen)

    def themen_von(self, statement_ids):
        return {
            i: [t for t, _ in self.zeilen[i]]
            for i in statement_ids
            if self.zeilen.get(i)
        }

    def zuordnungen(self, zuordnungsart):
        return {
            i: [t for t, q in zeilen if q == zuordnungsart]
            for i, zeilen in self.zeilen.items()
            if any(q == zuordnungsart for _, q in zeilen)
        }


def _aussage(
    statement_id,
    text,
    status=ContentStatus.VISIBLE,
    origin=ContentOrigin.MANUALLY_CREATED,
    **mehr,
):
    return SimpleNamespace(
        id=statement_id,
        text=text,
        status=status,
        origin=origin,
        original_author="kennung",
        **mehr,
    )


def _service(aussagen=(), repository=None):
    nach_id = {a.id: a for a in aussagen}

    async def holen(statement_id):
        if statement_id not in nach_id:
            raise AussageNichtGefunden(str(statement_id))
        return nach_id[statement_id]

    statement_service = Mock(spec=StatementService)
    statement_service.get = AsyncMock(side_effect=holen)
    statement_service.kuratierte = AsyncMock(return_value=list(aussagen))
    repository = repository or SpeicherRepository()
    return AussageThemenService(repository, statement_service), repository


async def test_zuordnen_speichert_themen_von_hand():
    service, repository = _service([_aussage(A, "Windräder töten Vögel")])

    themen = await service.zuordnen(A, ["natur-umwelt", "energie-heizen", "klima"])

    assert themen == ["natur-umwelt", "energie-heizen", "klima"]
    assert repository.zeilen[A] == [
        ("natur-umwelt", VON_HAND),
        ("energie-heizen", VON_HAND),
        ("klima", VON_HAND),
    ]


async def test_zuordnen_ersetzt_die_bisherigen_themen():
    service, _ = _service([_aussage(A, "Windräder töten Vögel")])
    await service.zuordnen(A, ["natur-umwelt", "energie-heizen"])

    await service.zuordnen(A, ["klima"])

    assert service.themen_von([A]) == {A: ["klima"]}


async def test_zuordnen_mit_leerer_liste_entfernt_alle_themen():
    service, _ = _service([_aussage(A, "Windräder töten Vögel")])
    await service.zuordnen(A, ["klima"])

    await service.zuordnen(A, [])

    assert service.themen_von([A]) == {}


async def test_zuordnen_weist_unbekannte_und_zu_viele_themen_ab():
    service, repository = _service([_aussage(A, "Windräder töten Vögel")])

    with pytest.raises(ThemaUngueltig):
        await service.zuordnen(A, ["windkraft"])
    with pytest.raises(ThemaUngueltig):
        await service.zuordnen(A, ["klima", "verkehr", "europa", "soziales"])
    assert repository.zeilen == {}


async def test_zuordnen_zu_einer_unbekannten_aussage_scheitert():
    service, repository = _service([])

    with pytest.raises(AussageNichtGefunden):
        await service.zuordnen(A, ["klima"])
    assert repository.zeilen == {}


async def test_ergaenzen_gibt_einer_aussage_ohne_themen_die_gewaehlten():
    service, repository = _service([_aussage(A, "Windräder töten Vögel")])

    themen = await service.ergaenzen(A, ["natur-umwelt", "klima"])

    assert themen == ["klima", "natur-umwelt"]
    assert repository.zeilen[A] == [("natur-umwelt", VON_HAND), ("klima", VON_HAND)]


async def test_ergaenzen_laesst_vorhandene_themen_stehen():
    service, repository = _service([_aussage(A, "Windräder töten Vögel")])
    await service.zuordnen(A, ["energie-heizen"])

    themen = await service.ergaenzen(A, ["klima"])

    assert themen == ["energie-heizen"]
    assert service.themen_von([A]) == {A: ["energie-heizen"]}


async def test_ergaenzen_ohne_wahl_nennt_die_vorhandenen_auch_einer_gesperrten_aussage():
    """Ohne Wahl wird nichts gesetzt; dann zaehlt auch nicht, ob die Aussage sichtbar ist."""
    repository = SpeicherRepository()
    repository.setzen(A, ["klima"], VON_HAND)
    service, _ = _service([_aussage(A, "x", status=ContentStatus.BLOCKED)], repository)

    assert await service.ergaenzen(A, []) == ["klima"]


async def test_ergaenzen_weist_ungueltige_themen_und_gesperrte_aussagen_ab():
    service, repository = _service([_aussage(A, "x", status=ContentStatus.BLOCKED)])

    with pytest.raises(ThemaUngueltig):
        await service.ergaenzen(A, ["windkraft"])
    with pytest.raises(AussageNichtGefunden):
        await service.ergaenzen(A, ["klima"])
    assert repository.zeilen == {}


async def test_themen_von_blendet_schluessel_aus_die_nicht_mehr_in_der_liste_stehen():
    repository = SpeicherRepository()
    repository.setzen(A, ["gestrichen", "klima"], VON_HAND)
    service, _ = _service([], repository)

    assert service.themen_von([A, B]) == {A: ["klima"]}


async def test_themen_von_ordnet_in_der_reihenfolge_der_liste():
    repository = SpeicherRepository()
    repository.setzen(A, ["verkehr", "klima"], VON_HAND)
    service, _ = _service([], repository)

    assert service.themen_von([A]) == {A: ["klima", "verkehr"]}


async def test_testset_enthaelt_text_und_themen_aber_keine_person():
    service, _ = _service(
        [
            _aussage(A, "Windräder töten Vögel"),
            _aussage(B, "Tempolimit bringt nichts"),
        ]
    )
    await service.zuordnen(A, ["natur-umwelt"])
    await service.zuordnen(B, ["verkehr", "klima"])

    testset = await service.testset()

    assert sorted(testset, key=lambda z: z.text) == [
        ThemenZuordnung(B, "Tempolimit bringt nichts", ["klima", "verkehr"], VON_HAND),
        ThemenZuordnung(A, "Windräder töten Vögel", ["natur-umwelt"], VON_HAND),
    ]
    assert set(ThemenZuordnung.__dataclass_fields__) == {
        "statement_id",
        "text",
        "themen",
        "zuordnungsart",
    }


async def test_testset_laesst_gesperrte_und_verschwundene_aussagen_weg():
    repository = SpeicherRepository()
    repository.setzen(A, ["klima"], VON_HAND)
    repository.setzen(B, ["klima"], VON_HAND)
    service, _ = _service(
        [_aussage(A, "Gesperrt", status=ContentStatus.BLOCKED)], repository
    )

    assert await service.testset() == []


async def test_aussagen_zum_zuordnen_zuerst_ohne_thema_dann_neueste():
    def am(tag):
        return datetime(2026, 10, tag, tzinfo=timezone.utc)

    service, _ = _service(
        [
            _aussage(A, "Alt, ohne Thema", created=am(1)),
            _aussage(B, "Neu, mit Thema", created=am(20)),
            _aussage(C, "Neu, ohne Thema", created=am(10)),
        ]
    )
    await service.zuordnen(B, ["klima"])

    liste = await service.aussagen_zum_zuordnen()

    assert [(a.statement_id, a.text, a.themen) for a in liste] == [
        (C, "Neu, ohne Thema", ()),
        (A, "Alt, ohne Thema", ()),
        (B, "Neu, mit Thema", ("klima",)),
    ]


async def test_testset_laesst_aussagen_aus_suchanfragen_weg():
    """Ihr Text ist, was eine Person eingetippt hat; er verlaesst die App nicht."""
    service, _ = _service(
        [
            _aussage(
                A, "wärmepumpe meine nachbarin sagt", origin=ContentOrigin.SEARCH_QUERY
            ),
            _aussage(B, "Tempolimit bringt nichts"),
        ]
    )
    await service.zuordnen(A, ["energie-heizen"])
    await service.zuordnen(B, ["verkehr"])

    assert [z.statement_id for z in await service.testset()] == [B]


async def test_zuordnen_zu_einer_gesperrten_aussage_scheitert():
    service, repository = _service(
        [_aussage(A, "Gesperrt", status=ContentStatus.BLOCKED)]
    )

    with pytest.raises(AussageNichtGefunden):
        await service.zuordnen(A, ["klima"])
    assert repository.zeilen == {}


async def test_aussagen_zum_zuordnen_sagen_ob_sie_ins_testset_gehen():
    """Damit der Zaehler der Admin-Seite zum Testset passt."""
    service, _ = _service(
        [
            _aussage(A, "Tempolimit bringt nichts"),
            _aussage(B, "tempolimit warum", origin=ContentOrigin.SEARCH_QUERY),
        ]
    )

    liste = await service.aussagen_zum_zuordnen()

    assert {a.statement_id: a.im_testset for a in liste} == {A: True, B: False}


async def test_aussagen_zum_zuordnen_kennzeichnen_vorgeschlagene_themen():
    """Vom Wartungsskript gesetzt: nicht im Testset, bis jemand sie von Hand setzt."""
    service, _ = _service([_aussage(A, "Tempolimit"), _aussage(B, "Windräder")])
    await service.ergaenzen(A, ["verkehr"], Zuordnungsart.VORSCHLAG)
    await service.zuordnen(B, ["klima"])

    async def vorgeschlagen():
        liste = await service.aussagen_zum_zuordnen()
        return {a.statement_id: a.vorgeschlagen for a in liste}

    assert await vorgeschlagen() == {A: True, B: False}
    await service.zuordnen(A, ["verkehr"])
    assert await vorgeschlagen() == {A: False, B: False}


# --- Themen-Runde ----------------------------------------------------------------

D = uuid.UUID("44444444-4444-4444-4444-444444444444")


def _am(tag):
    return datetime(2026, 11, tag, tzinfo=timezone.utc)


async def test_aussagen_zum_zuordnen_ohne_thema_nach_antworten():
    """Admin-Liste: ohne Thema zuerst, darin die mit den meisten Antworten (Themen-Runde)."""
    service, _ = _service(
        [
            _aussage(
                A, "Neu, keine Antwort", created=_am(20), replysuggestions_count=0
            ),
            _aussage(
                B, "Alt, viele Antworten", created=_am(1), replysuggestions_count=5
            ),
            _aussage(C, "Mit Thema", created=_am(2), replysuggestions_count=9),
        ]
    )
    await service.zuordnen(C, ["klima"])

    liste = await service.aussagen_zum_zuordnen()

    assert [(a.statement_id, a.antworten) for a in liste] == [(B, 5), (A, 0), (C, 9)]


async def test_zum_sortieren_nur_ohne_thema_meiste_antworten_zuerst():
    service, _ = _service(
        [
            _aussage(A, "Zwei Antworten", created=_am(1), replysuggestions_count=2),
            _aussage(B, "Hat ein Thema", created=_am(2), replysuggestions_count=9),
            _aussage(
                C, "Zwei Antworten, neuer", created=_am(5), replysuggestions_count=2
            ),
            _aussage(D, "Sieben Antworten", created=_am(3), replysuggestions_count=7),
        ]
    )
    await service.zuordnen(B, ["verkehr"])

    liste, weitere = await service.zum_sortieren("andere-person")

    assert [(a.statement_id, a.antworten) for a in liste] == [(D, 7), (C, 2), (A, 2)]
    assert weitere is False


async def test_zum_sortieren_ohne_eigene_aussagen():
    eigene = _aussage(A, "Von mir", replysuggestions_count=3)
    eigene.original_author = "ich"
    service, _ = _service([eigene, _aussage(B, "Von jemand anderem")])

    liste, _ = await service.zum_sortieren("ich")
    assert [a.statement_id for a in liste] == [B]
    assert await service.ohne_thema_zaehlen("ich") == 1


async def test_zum_sortieren_hoechstens_der_vorrat_und_ob_weitere_kommen():
    aussagen = [
        _aussage(uuid.uuid4(), f"Aussage {i}", replysuggestions_count=20 - i)
        for i in range(20)
    ]
    service, _ = _service(aussagen)

    erste, weitere = await service.zum_sortieren("p", hoechstens=12)
    assert [a.text for a in erste] == [f"Aussage {i}" for i in range(12)]
    assert weitere is True
    assert await service.ohne_thema_zaehlen("p") == 20


async def test_zum_sortieren_ab_ueberspringt_die_zahl_der_uebersprungenen():
    """Die Seite schickt nur die Zahl der uebersprungenen, keine IDs."""
    aussagen = [
        _aussage(uuid.uuid4(), f"Aussage {i}", replysuggestions_count=20 - i)
        for i in range(20)
    ]
    service, _ = _service(aussagen)

    liste, weitere = await service.zum_sortieren("p", hoechstens=12, ab=12)

    assert [a.text for a in liste] == [f"Aussage {i}" for i in range(12, 20)]
    assert weitere is False
    assert await service.zum_sortieren("p", ab=50) == ([], False)


async def test_zum_sortieren_ohne_aussagen_mit_veraltetem_schluessel():
    """Ein Schluessel, der nicht mehr in der Liste steht, liesse sich nicht ergaenzen."""
    repository = SpeicherRepository()
    repository.zeilen[A] = [("gibt-es-nicht-mehr", VON_HAND)]
    service, _ = _service([_aussage(A, "Alt"), _aussage(B, "Neu")], repository)

    liste, _ = await service.zum_sortieren("p")

    assert [a.statement_id for a in liste] == [B]


async def test_in_der_runde_zuordnen_setzt_von_hand():
    service, repository = _service([_aussage(A, "Windräder töten Vögel")])

    themen, uebernommen = await service.in_der_runde_zuordnen(
        A, ["klima", "natur-umwelt"]
    )

    assert uebernommen is True
    assert set(themen) == {"klima", "natur-umwelt"}
    assert {q for _, q in repository.zeilen[A]} == {VON_HAND}


async def test_in_der_runde_ersetzt_keine_vorhandenen_themen():
    """Wer zweiter ist, ersetzt die erste Wahl nicht, sondern erfaehrt sie."""
    service, repository = _service([_aussage(A, "Tempolimit bringt nichts")])
    await service.in_der_runde_zuordnen(A, ["verkehr"])

    themen, uebernommen = await service.in_der_runde_zuordnen(A, ["klima"])

    assert (themen, uebernommen) == (["verkehr"], False)
    assert repository.zeilen[A] == [("verkehr", VON_HAND)]


@pytest.mark.parametrize(
    "themen", [[], ["gibt-es-nicht"], ["klima", "verkehr", "energie-heizen", "europa"]]
)
async def test_in_der_runde_braucht_eins_bis_drei_bekannte_themen(themen):
    service, repository = _service([_aussage(A, "Tempolimit bringt nichts")])

    with pytest.raises(ThemaUngueltig):
        await service.in_der_runde_zuordnen(A, themen)
    assert A not in repository.zeilen


async def test_in_der_runde_nicht_zu_gesperrten_aussagen():
    service, repository = _service(
        [_aussage(A, "Gesperrt", status=ContentStatus.BLOCKED)]
    )

    with pytest.raises(AussageNichtGefunden):
        await service.in_der_runde_zuordnen(A, ["klima"])
    assert A not in repository.zeilen
