"""
Admin-Dashboard der Bilanz (services/dashboard_service.py): Teamlinks mit Eintritten je
Tag und Wiederkehr beim Haeppchen-Ueben, nur Summen.
"""

import uuid
from datetime import date

import pytest

from services.dashboard_service import (
    DashboardService,
    haeppchen_wiederkehr,
    teamlinks,
)
from services.einladung_service import Einladung

pytestmark = pytest.mark.unit

HEUTE = date(2026, 12, 12)


def _link(notiz="Link", team=None, saison="Winter", einloesungen=0, plaetze=10, **k):
    return Einladung(
        id=uuid.uuid4(),
        code=uuid.uuid4().hex,
        notiz=notiz,
        erlaubte_einloesungen=plaetze,
        einloesungen=einloesungen,
        gueltig_bis=k.pop("gueltig_bis", date(2026, 12, 31)),
        abgeschaltet=k.pop("abgeschaltet", False),
        angelegt_am=date(2026, 11, 1),
        team_name=team,
        team_saison=saison if team else None,
    )


class TestTeamlinks:
    def test_eintritte_je_tag_aeltester_zuerst_ohne_tag_null(self):
        zeilen = teamlinks(
            [_link(team="Erste Entdecker", einloesungen=3)],
            {("Erste Entdecker", "Winter"): {date(2026, 12, 10): 2, HEUTE: 1}},
            heute=HEUTE,
            tage=7,
        )

        assert zeilen[0].name == "Erste Entdecker"
        assert zeilen[0].eintritte == [0, 0, 0, 0, 2, 0, 1]

    def test_kontolink_ohne_verlauf_mit_notiz_als_name(self):
        zeilen = teamlinks([_link(notiz="Presse")], {}, heute=HEUTE, tage=7)

        assert zeilen[0].name == "Presse"
        assert zeilen[0].ist_team is False
        assert zeilen[0].eintritte is None

    def test_andere_saison_zaehlt_nicht(self):
        zeilen = teamlinks(
            [_link(team="A", saison="Winter")],
            {("A", "Sommer"): {HEUTE: 5}},
            heute=HEUTE,
            tage=7,
        )

        assert zeilen[0].eintritte == [0] * 7

    def test_aktive_zuerst_dann_nach_einloesungen(self):
        zeilen = teamlinks(
            [
                _link(team="aus", abgeschaltet=True, einloesungen=50),
                _link(notiz="wenig", einloesungen=1),
                _link(notiz="viel", einloesungen=9),
            ],
            {("aus", "Winter"): {HEUTE: 1}},
            heute=HEUTE,
            tage=7,
        )

        assert [(z.name, z.aktiv) for z in zeilen] == [
            ("viel", True),
            ("wenig", True),
            ("aus", False),
        ]

    def test_inaktiv_ohne_eintritte_faellt_weg(self):
        alt = _link(notiz="alt", gueltig_bis=date(2026, 11, 1))
        aus = _link(team="Aus", abgeschaltet=True)
        voll = _link(team="Voll", einloesungen=10, plaetze=10)
        alt_mit_team = _link(team="T", gueltig_bis=date(2026, 11, 1))

        zeilen = teamlinks(
            [alt, aus, voll, alt_mit_team],
            {("T", "Winter"): {HEUTE: 1}},
            heute=HEUTE,
            tage=7,
        )

        assert [z.name for z in zeilen] == ["T"]

    def test_aufgebraucht_ist_nicht_aktiv(self):
        zeilen = teamlinks(
            [_link(team="T", einloesungen=10, plaetze=10)],
            {("T", "Winter"): {HEUTE: 2}},
            heute=HEUTE,
            tage=7,
        )

        assert zeilen[0].aktiv is False


class TestHaeppchenWiederkehr:
    def test_nur_abgeschlossene_wochen_aelteste_zuerst(self):
        ergebnis = haeppchen_wiederkehr(
            {date(2026, 11, 30): 9, date(2026, 12, 7): 12},
            mehrfach=6,
            letzte_volle_woche=date(2026, 12, 7),
            wochen=3,
        )

        assert [(w.woche, w.personen) for w in ergebnis.woechentlich] == [
            (date(2026, 11, 23), None),
            (date(2026, 11, 30), 9),
            (date(2026, 12, 7), 12),
        ]
        assert ergebnis.aktiv is True
        assert ergebnis.mehrfach == 6
        assert ergebnis.mehrfach_unter_schwelle is False

    @pytest.mark.parametrize("wert", [0, 1, 4])
    def test_unter_fuenf_ohne_zahl(self, wert):
        ergebnis = haeppchen_wiederkehr(
            {date(2026, 12, 7): wert},
            mehrfach=wert,
            letzte_volle_woche=date(2026, 12, 7),
            wochen=2,
        )

        woche = ergebnis.woechentlich[-1]
        assert woche.personen is None and woche.unter_schwelle is True
        assert ergebnis.mehrfach is None and ergebnis.mehrfach_unter_schwelle is True

    def test_ab_fuenf_die_zahl(self):
        ergebnis = haeppchen_wiederkehr(
            {date(2026, 12, 7): 5},
            mehrfach=5,
            letzte_volle_woche=date(2026, 12, 7),
            wochen=1,
        )

        assert ergebnis.woechentlich[0].personen == 5
        assert ergebnis.woechentlich[0].unter_schwelle is False
        assert ergebnis.mehrfach == 5


class _Summen:
    def __init__(self):
        self.gefragt = []

    def eintritte_je_team_und_tag(self, erster, letzter):
        self.gefragt.append(("eintritte", erster, letzter))
        return {}

    def haeppchen_personen_je_woche(self, erste, letzte):
        self.gefragt.append(("personen", erste, letzte))
        return {}

    def haeppchen_mehrfach(self, erste, letzte):
        self.gefragt.append(("mehrfach", erste, letzte))
        return 0


class _Einladungen:
    def alle(self):
        return []


class TestDashboardService:
    def test_zeitraeume(self):
        summen = _Summen()
        dienst = DashboardService(_Einladungen(), summen)

        dienst.teamlinks(15, heute=HEUTE)
        # Samstag: die Woche beginnt am Montag davor
        dienst.haeppchen_wiederkehr(6, heute=HEUTE)

        # Die laufende Woche (ab 07.12.) fehlt: sechs abgeschlossene bis 30.11.
        assert summen.gefragt == [
            ("eintritte", date(2026, 11, 28), HEUTE),
            ("personen", date(2026, 10, 26), date(2026, 11, 30)),
            ("mehrfach", date(2026, 10, 26), date(2026, 11, 30)),
        ]

    def test_ohne_haeppchen_punkte_nichts_abfragen(self):
        summen = _Summen()
        dienst = DashboardService(_Einladungen(), summen, lambda: False)

        ergebnis = dienst.haeppchen_wiederkehr(6, heute=HEUTE)

        assert ergebnis.aktiv is False
        assert ergebnis.woechentlich == []
        assert ergebnis.mehrfach is None
        assert summen.gefragt == []
