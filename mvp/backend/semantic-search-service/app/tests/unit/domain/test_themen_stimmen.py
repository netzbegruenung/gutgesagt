"""Regeln "Themen gemeinsam zuordnen" (domain/themen_stimmen.py)."""

from datetime import date

from domain.themen import Zuordnungsart
from domain.themen_stimmen import (
    verbleibende_themen,
    Punktezeile,
    Stimme,
    geltende_themen,
    punkte_je_tag,
    zaehlen,
)

E, N, S, D = "energie-heizen", "natur-umwelt", "soziales", "demokratie-freiheit"
HAND = Zuordnungsart.VON_HAND
GEMEINSAM = Zuordnungsart.GEMEINSAM


def stimmen(*wahlen):
    return [Stimme(f"p{i}", tuple(w)) for i, w in enumerate(wahlen)]


def gelten(wahlen, bisher=(), art=None, **kw):
    return geltende_themen(list(bisher), art, stimmen(*wahlen), **kw)


class TestOhneZuordnung:
    def test_eine_person_genuegt_nicht(self):
        assert gelten([[E]]) is None

    def test_zwei_gleiche_gelten(self):
        assert gelten([[E], [E]]) == [E]

    def test_nur_das_gemeinsame_thema_gilt(self):
        assert gelten([[E, S], [E, N]]) == [E]

    def test_uneinig_gilt_nichts(self):
        assert gelten([[E], [N], [S]]) is None

    def test_die_haeufigsten_hoechstens_drei(self):
        wahlen = [[E, N, S], [E, N, S], [D, E, N], [D, E]]
        # energie 4, natur 3, demokratie 2, soziales 2: drei gelten, die haeufigsten
        ergebnis = gelten(wahlen)
        assert len(ergebnis) == 3 and {E, N} <= set(ergebnis)

    def test_reihenfolge_ist_die_der_liste(self):
        from domain.themen import THEMEN

        ergebnis = gelten([[S, E], [E, S]])
        liste = [t.schluessel for t in THEMEN]
        assert ergebnis == sorted(ergebnis, key=liste.index)


class TestVorhandeneZuordnung:
    """Vorhandene Zuordnungen tragen keine Person: drei muessen etwas anderes waehlen."""

    def test_zwei_andere_aendern_nichts(self):
        assert gelten([[E], [E]], bisher=[S], art=HAND) is None

    def test_drei_andere_ersetzen(self):
        assert gelten([[E], [E], [N]], bisher=[S], art=HAND) == [E]

    def test_drei_voellig_uneinige_lassen_sie_stehen(self):
        assert gelten([[E], [N], [D]], bisher=[S], art=HAND) is None

    def test_zustimmende_zaehlen_nicht_als_andere(self):
        assert gelten([[S], [S], [E], [E]], bisher=[S], art=HAND) is None

    def test_vorschlag_des_wartungsskripts_gilt_wie_von_hand(self):
        art = Zuordnungsart.VORSCHLAG
        assert gelten([[E], [E]], bisher=[S], art=art) is None

    def test_gemeinsame_zuordnung_folgt_den_stimmen(self):
        assert gelten([[N], [N]], bisher=[E], art=GEMEINSAM) == [N]

    def test_gemeinsame_bleibt_wenn_nichts_mehr_die_schwelle_erreicht(self):
        assert gelten([[N]], bisher=[E], art=GEMEINSAM) is None

    def test_unveraendert_ist_keine_aenderung(self):
        assert gelten([[E], [E]], bisher=[E], art=GEMEINSAM) is None

    def test_redaktion_aendert_nur_die_redaktion(self):
        wahlen = [[E]] * 5
        assert gelten(wahlen, bisher=[S], art=Zuordnungsart.REDAKTION) is None


class TestWerZaehlt:
    def test_geaenderte_wahl_ersetzt_die_alte(self):
        # je Konto gibt es nur eine Stimme; die letzte zaehlt
        assert geltende_themen([], None, [Stimme("a", (E,)), Stimme("a", (E,))]) is None

    def test_zurueckgenommene_wahl_zaehlt_nicht(self):
        assert gelten([[E], []]) is None

    def test_startkonten_und_gesperrte_zaehlen_nicht(self):
        assert gelten([[E], [E]], ausgenommen={"p0"}) is None

    def test_die_eigene_aussage_zaehlt_nicht(self):
        assert gelten([[E], [E]], autor="p1") is None

    def test_zaehlen_je_thema_ohne_die_eigene(self):
        alle = stimmen([E, N], [E], [S])
        assert zaehlen(alle, ausgenommen={"p0"}) == {E: 1, S: 1}


def zeile(tag, erste=(E,), geltend=(E,), blind=True):
    return Punktezeile(tag, tuple(erste), tuple(geltend), blind)


class TestPunkte:
    MO = date(2026, 12, 21)

    def test_nur_bei_uebereinstimmung(self):
        assert punkte_je_tag([zeile(self.MO, geltend=[N])]) == {}
        assert punkte_je_tag([zeile(self.MO, geltend=[])]) == {}
        assert punkte_je_tag([zeile(self.MO, geltend=[E, N])]) == {self.MO: 1}

    def test_nicht_wenn_die_aussage_schon_themen_zeigte(self):
        assert punkte_je_tag([zeile(self.MO, blind=False)]) == {}

    def test_wochendeckel(self):
        so = date(2026, 12, 27)
        naechste = date(2026, 12, 28)
        zeilen = [zeile(self.MO)] * 8 + [zeile(so)] * 8 + [zeile(naechste)]
        je_tag = punkte_je_tag(zeilen)
        assert je_tag == {self.MO: 8, so: 2, naechste: 1}


def test_ohne_das_gesperrte_konto_bleibt_nur_was_noch_die_schwelle_erreicht():
    uebrige = [
        Stimme("b", ("klima",)),
        Stimme("c", ("klima",)),
        Stimme("d", ("verkehr",)),
    ]
    bisher = ["klima", "verkehr", "soziales"]

    assert verbleibende_themen(bisher, {"klima", "verkehr"}, uebrige) == [
        "klima",
        "soziales",
    ]
