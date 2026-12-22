"""
Rangliste miteinander (services/miteinander_service.py): wer wen sieht. Die Datenbank
ist ersetzt; das Repository gegen PostgreSQL prueft tests/integration/test_miteinander.py.
"""

import uuid
from datetime import date, datetime, timedelta, timezone
from types import SimpleNamespace
from unittest.mock import MagicMock

import pytest

from domain.miteinander import AKTUELL, Freigabe
from domain.rangliste import UnbekannterWortlaut
from repositories.miteinander_repository import (
    EigenesTeam,
    Herausforderung,
    NichtMoeglich,
)
from services.miteinander_service import (
    CACHE_SEKUNDEN,
    MiteinanderService,
    NichtGefunden,
    zuruecknehmen,
)

pytestmark = pytest.mark.unit

MITTWOCH = date(2026, 12, 23)
MONTAG = datetime(2026, 12, 21, tzinfo=timezone.utc)
TEAM = uuid.UUID("11111111-1111-4111-8111-111111111111")
RUF = uuid.UUID("22222222-2222-4222-8222-222222222222")
FRAGEN = ("f1", "f2", "f3", "f4")


class _Welt:
    def __init__(self):
        self.punkte = {"ich": 45, "amsel": 55, "eule": 20}
        self.namen = {k: f"Name {k}" for k in self.punkte}
        self.blockiert = set()
        self.beitraege = {}
        self.zu = {}
        self.offen = ("energie", list(FRAGEN))
        self.ja = {k: {f: "w" for f in Freigabe} for k in self.punkte}
        self.team = list(self.punkte)
        self.team_ja = True
        self.herausforderungen = []
        self.jetzt = 0.0
        r = self.repository = MagicMock()
        r.eigene_ja.side_effect = lambda k: self.ja.get(k, {})
        r.freigegeben.side_effect = lambda art: {
            k: f"adresse-{k}" for k, ja in self.ja.items() if art in ja
        }
        r.eigene_teams.side_effect = lambda k: [
            EigenesTeam(TEAM, "BDK", "2026", self.team_ja, "w"),
            EigenesTeam(uuid.uuid4(), "Alt", "2025", True, "w"),
        ]
        r.team_freigegeben.side_effect = lambda name, saison: list(self.team)
        r.der_woche.side_effect = lambda k, woche: [
            h for h in self.herausforderungen if k in (h.von, h.an)
        ]

    def antwort(self, kennung, frage=None, am=MONTAG, typ="commentary"):
        beitrag = SimpleNamespace(id=uuid.uuid4(), created=am, content_type=typ)
        self.beitraege.setdefault(kennung, []).append(beitrag)
        if frage:
            self.zu[beitrag.id] = [frage]

    def ruf(self, von, an, angenommen=None, abgelehnt=None):
        h = Herausforderung(RUF, von, an, "energie", FRAGEN, angenommen, abgelehnt)
        self.herausforderungen.append(h)

    def dienst(self):
        async def mitspielende(kennung):
            if kennung not in self.namen:
                return None
            return object(), dict(self.punkte), dict(self.namen)

        async def beitraege(kennung):
            return self.beitraege.get(kennung, [])

        async def beantwortet(ids):
            return {i: self.zu[i] for i in ids if i in self.zu}

        async def offen():
            return self.offen

        return MiteinanderService(
            self.repository,
            mitspielende,
            lambda kennung: frozenset(self.blockiert),
            beitraege,
            beantwortet,
            offen,
            lambda: "2026",
            heute=lambda: MITTWOCH,
            uhr=lambda: self.jetzt,
        )


@pytest.fixture
def welt():
    return _Welt()


def _namen(liste):
    return [p.name for p in liste.rangliste.oben]


@pytest.mark.asyncio
async def test_wer_nicht_mitspielt_sieht_nichts(welt):
    stand = await welt.dienst().stand("draussen")

    assert stand.spielt_mit is False
    assert stand.klein is None and stand.teams == []
    welt.repository.eigene_ja.assert_not_called()


@pytest.mark.asyncio
async def test_widerruf_der_anderen_wirkt_beim_naechsten_abruf(welt):
    dienst = welt.dienst()
    assert len((await dienst.stand("ich")).klein.rangliste.oben) == 3

    welt.ja["amsel"] = {}
    welt.team.remove("amsel")
    stand = await dienst.stand("ich")

    assert _namen(stand.klein) == ["Name ich", "Name eule"]
    assert "Name amsel" not in _namen(stand.teams[0].liste)
    assert "Name amsel" not in [n for _, n in stand.herausforderung.kandidaten]


@pytest.mark.asyncio
async def test_ohne_eigenes_ja_gar_keine_zahlen_anderer(welt):
    welt.ja["ich"] = {}
    welt.team_ja = False

    stand = await welt.dienst().stand("ich")

    assert stand.spielt_mit and stand.klein_moeglich
    assert stand.klein is None
    assert stand.teams[0].liste is None
    assert stand.herausforderung.kandidaten == []
    welt.repository.team_freigegeben.assert_not_called()


@pytest.mark.asyncio
async def test_team_zaehlt_nur_die_laufende_woche_ohne_posts_und_bilder(welt):
    welt.antwort("ich")
    welt.antwort("ich", am=MONTAG - timedelta(seconds=1))
    welt.antwort("ich", typ="post")
    welt.antwort("ich", typ=SimpleNamespace(value="image"))
    welt.antwort("eule")
    welt.antwort("eule", am=(MONTAG + timedelta(days=1)).replace(tzinfo=None))

    liste = (await welt.dienst().stand("ich")).teams[0].liste

    assert {p.name: p.punkte for p in liste.rangliste.oben} == {
        "Name ich": 1,
        "Name eule": 2,
        "Name amsel": 0,
    }
    assert (liste.gemeinsam, liste.ziel) == (3, 15)


@pytest.mark.asyncio
async def test_nur_teams_der_aktuellen_saison(welt):
    assert [t.team_name for t in (await welt.dienst().stand("ich")).teams] == ["BDK"]


@pytest.mark.asyncio
async def test_team_ohne_rangliste_fehlt_auch_mit_ja(welt):
    # Eule hat zugestimmt, spielt aber nicht mehr mit
    del welt.namen["eule"]

    liste = (await welt.dienst().stand("ich")).teams[0].liste

    assert "Name eule" not in _namen(liste)


@pytest.mark.asyncio
async def test_blockierte_fehlen_im_team_und_bei_herausforderungen(welt):
    welt.blockiert = {"eule"}
    welt.ruf("eule", "ich")

    stand = await welt.dienst().stand("ich")

    assert "Name eule" not in _namen(stand.teams[0].liste)
    assert stand.teams[0].liste.ziel == 10
    assert stand.herausforderung.einladungen == []
    assert [n for _, n in stand.herausforderung.kandidaten] == ["Name amsel"]


@pytest.mark.asyncio
async def test_blockierung_laesst_eine_laufende_verschwinden(welt):
    welt.ruf("ich", "eule", angenommen=MONTAG)
    dienst = welt.dienst()
    assert len((await dienst.stand("ich")).herausforderung.laufend) == 1

    welt.blockiert = {"eule"}

    assert (await dienst.stand("ich")).herausforderung.laufend == []


@pytest.mark.asyncio
async def test_ohne_blockierliste_scheitert_der_abruf(welt):
    dienst = welt.dienst()
    dienst._blockiert = MagicMock(side_effect=RuntimeError("Datenbank weg"))

    with pytest.raises(RuntimeError):
        await dienst.stand("ich")


@pytest.mark.asyncio
async def test_laufende_zaehlt_antworten_auf_die_fragen_seit_dem_annehmen(welt):
    ab = MONTAG + timedelta(days=1)
    welt.ruf("eule", "ich", angenommen=ab)
    welt.antwort("ich", "f1", am=ab - timedelta(hours=1))
    welt.antwort("ich", "f2", am=ab)
    welt.antwort("ich", "fremd", am=ab)
    welt.antwort("ich", "f3", am=ab, typ="post")
    for frage in FRAGEN:
        welt.antwort("eule", frage, am=ab)

    stand = (await welt.dienst().stand("ich")).herausforderung

    assert (stand.laufend[0].ich, stand.laufend[0].gegenueber) == (1, 3)
    # Solange eine laeuft, keine weitere
    assert stand.kandidaten == []


@pytest.mark.asyncio
async def test_nicht_jetzt_erfaehrt_die_einladende_person_nicht(welt):
    welt.ruf("ich", "eule", abgelehnt=MONTAG)
    dienst = welt.dienst()

    assert (await dienst.stand("ich")).herausforderung.eingeladen == ["Name eule"]
    assert (await dienst.stand("eule")).herausforderung.einladungen == []


@pytest.mark.asyncio
async def test_einladen_ueber_die_adresse(welt):
    await welt.dienst().einladen("ich", "adresse-eule")

    welt.repository.einladen.assert_called_once_with(
        "ich", "eule", MONTAG.date(), "energie", list(FRAGEN), frozenset()
    )


@pytest.mark.asyncio
@pytest.mark.parametrize("adresse", ["adresse-ich", "eule", "gibt-es-nicht"])
async def test_einladen_nur_erreichbare(welt, adresse):
    with pytest.raises(NichtGefunden):
        await welt.dienst().einladen("ich", adresse)


@pytest.mark.asyncio
async def test_einladen_nicht_bei_blockierung_und_ohne_eigenes_ja(welt):
    welt.blockiert = {"eule"}
    with pytest.raises(NichtGefunden):
        await welt.dienst().einladen("ich", "adresse-eule")
    welt.ja["ich"] = {}
    with pytest.raises(NichtGefunden):
        await welt.dienst().einladen("ich", "adresse-amsel")


@pytest.mark.asyncio
async def test_einladen_nicht_ohne_genug_offene_fragen(welt):
    welt.offen = ("energie", ["f1", "f2"])

    with pytest.raises(NichtMoeglich):
        await welt.dienst().einladen("ich", "adresse-eule")


@pytest.mark.asyncio
async def test_annehmen_schliesst_unerreichbare_aus(welt):
    welt.ruf("eule", "ich")
    welt.ja["eule"] = {}
    welt.repository.beantworten.return_value = False

    with pytest.raises(NichtGefunden):
        await welt.dienst().beantworten("ich", RUF, True)

    assert welt.repository.beantworten.call_args.args[-1] == {"eule"}


@pytest.mark.asyncio
async def test_antworten_der_woche_nur_kurz_gemerkt(welt):
    dienst = welt.dienst()
    await dienst.stand("ich")
    welt.antwort("ich")

    assert (await dienst.stand("ich")).teams[0].liste.gemeinsam == 0
    welt.jetzt = CACHE_SEKUNDEN
    assert (await dienst.stand("ich")).teams[0].liste.gemeinsam == 1


def test_ja_und_nein(welt):
    dienst = welt.dienst()
    klein, team = AKTUELL[Freigabe.KLEIN], AKTUELL[Freigabe.TEAM]
    dienst.antworten("ich", Freigabe.KLEIN, True, klein)
    dienst.antworten("ich", Freigabe.KLEIN, False, klein)
    dienst.antworten("ich", Freigabe.TEAM, True, team, TEAM)

    welt.repository.zustimmen.assert_called_once_with("ich", Freigabe.KLEIN, klein)
    welt.repository.zuruecknehmen.assert_called_once_with("ich", Freigabe.KLEIN)
    welt.repository.team_antworten.assert_called_once_with("ich", TEAM, True, team)
    with pytest.raises(UnbekannterWortlaut):
        dienst.antworten("ich", Freigabe.KLEIN, True, team)
    welt.repository.team_antworten.return_value = False
    with pytest.raises(NichtGefunden):
        dienst.antworten("ich", Freigabe.TEAM, False, team, TEAM)


def test_raus_aus_der_rangliste_nimmt_alle_drei_zurueck(
    miteinander_ohne_datenbank, rangliste_ohne_datenbank
):
    from domain.rangliste import AKTUELLER_WORTLAUT
    from services import rangliste_service

    zuruecknehmen("ich")
    rangliste_service.zuruecknehmen("ich")
    rangliste_service.nein("ich", AKTUELLER_WORTLAUT)

    assert miteinander_ohne_datenbank.alles_zuruecknehmen.call_count == 3
