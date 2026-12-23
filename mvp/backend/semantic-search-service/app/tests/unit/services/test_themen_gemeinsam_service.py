"""
"Themen gemeinsam zuordnen": AussageThemenService.abstimmen und der Weg beim Anlegen,
mit Speicher im Arbeitsspeicher. Die Regeln selbst: tests/unit/domain/test_themen_stimmen.py.
"""

import uuid
from datetime import date
from types import SimpleNamespace

import pytest

from domain.models.content_status import ContentStatus
from domain.themen import Zuordnungsart
from domain.themen_stimmen import Stimme
from services.aussage_themen_service import AussageThemenService, themen_beim_anlegen
from services.content.statement_service import AussageNichtGefunden

pytestmark = [pytest.mark.unit, pytest.mark.asyncio]

A = uuid.UUID("11111111-1111-1111-1111-111111111111")
E, N = "energie-heizen", "natur-umwelt"


class Speicher:
    """Themen und Stimmen wie die beiden Repositories, ohne Datenbank."""

    def __init__(self):
        self.themen = {}
        self.arten = {}
        self.stimmen = {}
        self.leer = set()

    def redaktionell_leer(self):
        return set(self.leer)

    def setzen(self, sid, themen, art):
        self.themen[sid], self.arten[sid] = list(themen), art

    def ergaenzen(self, sid, themen, art):
        if not self.themen.get(sid):
            self.setzen(sid, themen, art)
        return self.themen[sid]

    def themen_von(self, ids):
        return {i: self.themen[i] for i in ids if self.themen.get(i)}

    def abstimmen(self, sid, user, themen, heute, entscheiden):
        if (sid, user) not in self.stimmen and not themen:
            return
        self.stimmen[(sid, user)] = tuple(themen)
        neu = entscheiden(
            self.themen.get(sid, []), self.arten.get(sid), self.stimmen_von(sid)
        )
        if neu is not None:
            self.setzen(sid, neu, Zuordnungsart.GEMEINSAM)

    def stimmen_von(self, sid):
        return [Stimme(u, t) for (s, u), t in self.stimmen.items() if s == sid]

    def abgestimmt_von(self, user):
        return {s for (s, u), t in self.stimmen.items() if u == user and t}

    def mit_stimmen(self):
        return {s for (s, _), t in self.stimmen.items() if t}


class Aussagen:
    def __init__(self, *aussagen):
        self.aussagen = list(aussagen)

    async def get(self, sid):
        for a in self.aussagen:
            if a.id == sid:
                return a
        raise ValueError("gibt es nicht")

    async def kuratierte(self):
        return list(self.aussagen)


def aussage(sid=A, autor="anna", status=ContentStatus.VISIBLE):
    return SimpleNamespace(
        id=sid,
        text="x",
        original_author=autor,
        status=status,
        replysuggestions_count=0,
        created=None,
    )


def dienst(speicher, *aussagen, an=True, start=()):
    return AussageThemenService(
        speicher,
        Aussagen(*(aussagen or [aussage()])),
        stimmen=speicher,
        gemeinsam=lambda: an,
        ausgenommen=lambda: set(start),
        heute=lambda: date(2026, 12, 23),
    )


async def test_die_wahl_anderer_erst_nach_der_eigenen():
    speicher = Speicher()
    d = dienst(speicher)
    await d.abstimmen(A, "bert", [E])

    vorher = await d.stimme(A, "carl")
    assert vorher.meine == [] and vorher.andere == {}

    nachher = await d.abstimmen(A, "carl", [N])
    assert nachher.meine == [N] and nachher.andere == {E: 1}
    assert nachher.themen == []


async def test_zwei_gleiche_gelten():
    speicher = Speicher()
    d = dienst(speicher)
    await d.abstimmen(A, "bert", [E])
    ergebnis = await d.abstimmen(A, "carl", [E, N])
    assert ergebnis.themen == [E]


async def test_eigene_aussage_wird_nicht_gespeichert():
    speicher = Speicher()
    ergebnis = await dienst(speicher).abstimmen(A, "anna", [E])
    assert ergebnis.eigene and speicher.stimmen == {}


async def test_gesperrte_aussage_nimmt_keine_wahl():
    d = dienst(Speicher(), aussage(status=ContentStatus.BLOCKED))
    with pytest.raises(AussageNichtGefunden):
        await d.abstimmen(A, "bert", [E])


async def test_startkonten_zaehlen_nicht():
    speicher = Speicher()
    d = dienst(speicher, start=["bert"])
    await d.abstimmen(A, "bert", [E])
    assert (await d.abstimmen(A, "carl", [E])).themen == []


async def test_anlegen_an_fremder_aussage_ist_nur_eine_stimme():
    speicher = Speicher()
    assert await themen_beim_anlegen(dienst(speicher), A, [E], "bert", True) == []
    assert speicher.stimmen == {(A, "bert"): (E,)}


async def test_anlegen_ohne_ausdrueckliche_wahl_tut_an_fremder_aussage_nichts():
    speicher = Speicher()
    assert await themen_beim_anlegen(dienst(speicher), A, [E], "bert") == []
    assert speicher.stimmen == {} and speicher.themen == {}


async def test_anlegen_der_eigenen_aussage_setzt_wie_bisher():
    speicher = Speicher()
    assert await themen_beim_anlegen(dienst(speicher), A, [E], "anna") == [E]
    assert speicher.arten[A] == Zuordnungsart.VON_HAND


async def test_ohne_schalter_setzt_das_anlegen_wie_bisher():
    speicher = Speicher()
    assert await themen_beim_anlegen(dienst(speicher, an=False), A, [E], "bert") == [E]
    assert speicher.stimmen == {}


async def test_runde_zeigt_schon_gewaehltes_nicht_noch_einmal():
    b = uuid.UUID("22222222-2222-2222-2222-222222222222")
    speicher = Speicher()
    d = dienst(speicher, aussage(), aussage(b))
    await d.abstimmen(b, "bert", [E])

    fuer_bert, _ = await d.zum_sortieren("bert")
    assert [a.statement_id for a in fuer_bert] == [A]
    # Wozu es schon eine Wahl gibt, zuerst: Aus einer Stimme sollen zwei werden
    fuer_carl, _ = await d.zum_sortieren("carl")
    assert fuer_carl[0].statement_id == b


async def test_runde_zeigt_von_der_redaktion_geleerte_nicht():
    speicher = Speicher()
    speicher.leer = {A}

    aussagen, _ = await dienst(speicher).zum_sortieren("carl")

    assert aussagen == []


async def test_startkonten_speichern_keine_wahl():
    speicher = Speicher()
    d = dienst(speicher, start=["bert"])

    ergebnis = await d.abstimmen(A, "bert", [E])

    assert ergebnis.startkonto and speicher.stimmen == {}
    assert (await d.stimme(A, "bert")).startkonto
    assert (await d.zum_sortieren("bert"))[0] == []
    assert await themen_beim_anlegen(d, A, [E], "bert", True) == []
    assert speicher.stimmen == {}
