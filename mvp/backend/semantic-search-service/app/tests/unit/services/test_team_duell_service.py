"""
Duell der Woche im Dienst (services/team_duell_service.py), mit einem Repository im
Speicher: Einwilligung, Paaren je Groessenklasse, wer als "ausserhalb beider Teams"
zaehlt, Deckel je Beitrag, Antwort mit Echo, "Ja, gepostet" nur mit Art. 9, was
Mitglieder sehen (laufend nur Balken, danach Werte, Wimpel, Bestmarke) und die
Quest-Tage fuer Doppelsiege. Schalter aus: nichts gezaehlt, nichts gezeigt.
"""

import asyncio
import uuid
from dataclasses import dataclass, field, replace
from datetime import date, datetime, timedelta, timezone
from typing import Dict, List, Optional, Set

import pytest

from core.config import Settings
from domain.team_duell import DECKEL_OHNE_ANMELDUNG, DUELL_KENNUNG, Wirkung
from domain.teams import UnbekannterWortlaut
from repositories.team_duell_repository import Duell, DuellAntwort, DuellWoche
from services.team_duell_service import (
    BESTMARKE,
    DUELL,
    GLEICHAUF,
    PARTNER,
    WARTET,
    WIR,
    DuellAus,
    KeineEigeneMitgliedschaft,
    TeamDuellService,
)

pytestmark = pytest.mark.unit

AN = Settings(teams_aktiv=True, team_duelle_aktiv=True, team_quests_aktiv=True)
DUELLE_AUS = Settings(teams_aktiv=True)
OHNE_TEAMS = Settings(team_duelle_aktiv=True)
MIT_STARTKONTO = Settings(
    teams_aktiv=True, team_duelle_aktiv=True, startkonten="start-1"
)

SAISON = "Winter 26/27"
# Mittwoch; laufende Woche ab Montag 07.12., vorige ab 30.11.
HEUTE = date(2026, 12, 9)
LAUFENDE = date(2026, 12, 7)
VORIGE = date(2026, 11, 30)
GEDECKT = "team-2026-11-28"


@dataclass
class Mitglied:
    konto: str
    team: str
    duell: Optional[bool] = True
    kennung: str = GEDECKT
    saison: str = SAISON
    id: uuid.UUID = field(default_factory=uuid.uuid4)
    motiv: Optional[str] = "vogel"
    # Zeitpunkt der Duell-Einwilligung; None: lange vor der Woche
    seit: Optional[datetime] = None


def _vor(m: "Mitglied", vor) -> bool:
    return vor is None or m.seit is None or m.seit < vor


class Speicher:
    """TeamDuellRepository im Speicher."""

    def __init__(self, mitglieder: List[Mitglied]):
        self.mitglieder = mitglieder
        self.zeilen: Dict[tuple, DuellWoche] = {}
        self.duelle_: Dict[tuple, Duell] = {}
        # Teams mit "nicht ins Duell" (Admin)
        self.aus: Set[str] = set()

    # Einwilligung
    def eigene_antworten(self, konto, kennungen):
        return [
            DuellAntwort(
                m.id,
                m.team,
                m.saison,
                m.duell,
                DUELL_KENNUNG if m.duell else None,
            )
            for m in self.mitglieder
            if m.konto == konto and m.kennung in kennungen
        ]

    def gespeicherte_ja(self, konto):
        return [
            DuellAntwort(m.id, m.team, m.saison, True, DUELL_KENNUNG)
            for m in self.mitglieder
            if m.konto == konto and m.duell
        ]

    def antworten(self, konto, mid, ja, kennung, zeitpunkt):
        for m in self.mitglieder:
            if m.konto == konto and m.id == mid:
                m.duell = ja
                m.seit = zeitpunkt
                return (m.team, m.saison)
        return None

    def duell_teams(self, konto, saison, team_kennungen, duell_kennungen, vor=None):
        return [
            m.team
            for m in self.mitglieder
            if m.konto == konto
            and m.saison == saison
            and m.kennung in team_kennungen
            and m.duell
            and _vor(m, vor)
        ]

    def alle_teams(self, konto, saison):
        return {
            m.team for m in self.mitglieder if m.konto == konto and m.saison == saison
        }

    def einwilligende_der_saison(
        self, saison, team_kennungen, duell_kennungen, vor=None
    ):
        n: Dict[str, int] = {}
        for m in self.mitglieder:
            if (
                m.saison == saison
                and m.kennung in team_kennungen
                and m.duell
                and _vor(m, vor)
                and m.team not in self.aus
            ):
                n[m.team] = n.get(m.team, 0) + 1
        return n

    def nicht_im_duell(self, saison):
        return set(self.aus)

    def motive(self, saison, teams):
        return {m.team: m.motiv for m in self.mitglieder if m.team in set(teams)}

    # Woche
    def woche_angelegt(self, saison, woche):
        return any(k[1] == saison and k[2] == woche for k in self.zeilen)

    def woche_anlegen(self, saison, woche, zeilen, duelle):
        if self.woche_angelegt(saison, woche):
            return False
        for team, n, partner in zeilen:
            self.zeilen[(team, saison, woche)] = DuellWoche(team, woche, n, 0, partner)
        for a, b, thema, liste in duelle:
            self.duelle_[(saison, woche, a)] = Duell(
                a, b, woche, thema, tuple(liste), ()
            )
        return True

    def wochen(self, saison, teams, von, bis):
        teams = set(teams)
        return sorted(
            (
                z
                for (t, s, w), z in self.zeilen.items()
                if s == saison and t in teams and von <= w <= bis
            ),
            key=lambda z: z.woche,
        )

    def duelle(self, saison, teams, von, bis):
        teams = set(teams)
        return [
            d
            for (s, w, _), d in self.duelle_.items()
            if s == saison and von <= w <= bis and ({d.team_a, d.team_b} & teams)
        ]

    def punkte_erhoehen(self, saison, woche, teams, punkte):
        for t in teams:
            z = self.zeilen.get((t, saison, woche))
            if z is not None:
                self.zeilen[(t, saison, woche)] = replace(z, punkte=z.punkte + punkte)

    def beantwortet_vermerken(self, saison, woche, team, aussage):
        for k, d in self.duelle_.items():
            if (
                k[0] == saison
                and k[1] == woche
                and team in (d.team_a, d.team_b)
                and aussage in d.liste
                and aussage not in d.zu
            ):
                self.duelle_[k] = replace(d, zu=d.zu + (aussage,))
                return True
        return False


def _team(name, n, prefix=None, **kw):
    prefix = prefix or name.lower()
    return [Mitglied(f"{prefix}-{i}", name, **kw) for i in range(n)]


def _dienst(speicher, settings=AN, aussagen=None, art9=True, heute=HEUTE, jetzt=None):
    aussagen = aussagen if aussagen is not None else [f"a{i}" for i in range(20)]

    async def liste():
        return "klima", list(aussagen)

    return TeamDuellService(
        speicher,
        settings=settings,
        liste=liste,
        heute=lambda: heute,
        saison=lambda: SAISON,
        art9=lambda k: art9,
        jetzt=jetzt or (lambda: datetime(2026, 12, 9, 12, tzinfo=timezone.utc)),
    )


def _sichern(dienst):
    return asyncio.run(dienst.woche_sichern())


def _standard():
    return Speicher(
        _team("Fuchs", 6)
        + _team("Eule", 7)
        + _team("Klein", 3)
        + _team("Zwei", 2)
        + [Mitglied("dritte", "Dritte"), Mitglied("ohne-ja", "Fuchs", duell=None)]
    )


# --- Einwilligung -------------------------------------------------------------


def test_einwilligen_nur_mit_schalter_und_geltendem_wortlaut():
    s = _standard()
    m = s.mitglieder[0]
    with pytest.raises(DuellAus):
        _dienst(s, DUELLE_AUS).antworten(m.konto, m.id, True, DUELL_KENNUNG)
    with pytest.raises(DuellAus):
        _dienst(s, OHNE_TEAMS).antworten(m.konto, m.id, True, DUELL_KENNUNG)
    with pytest.raises(UnbekannterWortlaut):
        _dienst(s).antworten(m.konto, m.id, True, "team-duell-alt")
    assert _dienst(s).antworten(m.konto, m.id, True, DUELL_KENNUNG) == ("Fuchs", SAISON)


def test_zuruecknehmen_geht_auch_ohne_schalter():
    s = _standard()
    m = s.mitglieder[0]
    _dienst(s, DUELLE_AUS).antworten(m.konto, m.id, False, "")
    assert m.duell is False


def test_fremde_mitgliedschaft_404():
    s = _standard()
    with pytest.raises(KeineEigeneMitgliedschaft):
        _dienst(s).antworten("jemand", s.mitglieder[0].id, False, "")


# --- Paaren -------------------------------------------------------------------


def test_paaren_je_klasse_klein_gegen_bestmarke_zweier_gar_nicht():
    s = _standard()
    assert _sichern(_dienst(s))
    zeilen = {k[0]: z for k, z in s.zeilen.items()}
    assert zeilen["Fuchs"].partner == "Eule" and zeilen["Eule"].partner == "Fuchs"
    assert zeilen["Fuchs"].mitglieder == 6  # ohne die Person ohne Duell-Ja
    assert zeilen["Klein"].partner is None
    assert "Zwei" not in zeilen and "Dritte" not in zeilen
    (duell,) = s.duelle_.values()
    assert (duell.team_a, duell.team_b) == ("Eule", "Fuchs")
    assert duell.liste == ("a0", "a1", "a2")


def test_nicht_ins_duell_wird_nie_gepaart_und_zeigt_nichts():
    s = _standard()
    s.mitglieder += _team("Dachs", 6)
    s.aus = {"Fuchs"}
    d = _dienst(s)
    assert _sichern(d)
    zeilen = {k[0]: z for k, z in s.zeilen.items()}
    assert "Fuchs" not in zeilen
    assert {zeilen["Eule"].partner, zeilen["Dachs"].partner} == {"Dachs", "Eule"}
    assert all("Fuchs" not in (x.team_a, x.team_b) for x in s.duelle_.values())
    # Die eigenen Mitglieder sehen nichts vom Duell, auch nicht die Frage
    assert asyncio.run(d.staende("fuchs-0")) == {}
    assert ("Eule", SAISON) in asyncio.run(d.staende("eule-0"))


def test_nicht_ins_duell_erscheint_nicht_im_ergebnis_der_vorwoche():
    s = _standard()
    s.zeilen[("Fuchs", SAISON, VORIGE)] = DuellWoche("Fuchs", VORIGE, 6, 23, "Eule")
    s.zeilen[("Eule", SAISON, VORIGE)] = DuellWoche("Eule", VORIGE, 7, 13, "Fuchs")
    d = _dienst(s)
    assert asyncio.run(d.staende("eule-0"))[("Eule", SAISON)].ergebnis is not None
    s.aus = {"Fuchs"}
    assert asyncio.run(d.staende("eule-0"))[("Eule", SAISON)].ergebnis is None


def test_partner_mit_nicht_ins_duell_in_der_laufenden_woche_zeigt_bestmarke():
    """Faellt der Partner der laufenden Woche heraus, spielt das Team gegen die Bestmarke."""
    s = _standard()
    s.zeilen[("Fuchs", SAISON, LAUFENDE)] = DuellWoche("Fuchs", LAUFENDE, 6, 3, "Eule")
    s.zeilen[("Eule", SAISON, LAUFENDE)] = DuellWoche("Eule", LAUFENDE, 7, 2, "Fuchs")
    d = _dienst(s)
    assert asyncio.run(d.staende("eule-0"))[("Eule", SAISON)].laufend.teilnahme == DUELL
    s.aus = {"Fuchs"}
    laufend = asyncio.run(d.staende("eule-0"))[("Eule", SAISON)].laufend
    assert laufend.teilnahme == BESTMARKE and laufend.partner is None


def test_paaren_einmal_je_woche():
    s = _standard()
    d = _dienst(s)
    _sichern(d)
    s.mitglieder += _team("Neu", 5)
    _sichern(_dienst(s))
    assert "Neu" not in {k[0] for k in s.zeilen}


def test_ohne_bedarf_noch_keine_woche():
    s = _standard()

    async def kaputt():
        raise RuntimeError("weg")

    d = TeamDuellService(
        s, settings=AN, liste=kaputt, heute=lambda: HEUTE, saison=lambda: SAISON
    )
    assert asyncio.run(d.woche_sichern()) is False
    assert s.zeilen == {}


# --- Zaehlen ------------------------------------------------------------------


def _punkte(s, team, woche=LAUFENDE):
    return s.zeilen[(team, SAISON, woche)].punkte


def test_nutzung_von_aussen_zaehlt_gedeckelt_und_entdoppelt():
    s = _standard()
    d = _dienst(s)
    _sichern(d)
    assert d.echo("dritte", None, "b1", "fuchs-0", Wirkung.NUTZUNG) == 1
    # dieselbe Person, derselbe Beitrag: einmal je Woche
    assert d.echo("dritte", None, "b1", "fuchs-0", Wirkung.NUTZUNG) == 0
    for i in range(10):
        d.echo(None, f"besuch-{i}", "b1", "fuchs-0", Wirkung.NUTZUNG)
    assert _punkte(s, "Fuchs") == 5  # Deckel 5 je Beitrag und Woche
    assert _punkte(s, "Eule") == 0


def test_innerhalb_beider_teams_zaehlt_nichts():
    s = _standard()
    d = _dienst(s)
    _sichern(d)
    # eigenes Team, auch ohne Duell-Ja, und das Partner-Team
    assert d.echo("fuchs-1", None, "b1", "fuchs-0", Wirkung.ZUSTIMMUNG) == 0
    assert d.echo("ohne-ja", None, "b1", "fuchs-0", Wirkung.ZUSTIMMUNG) == 0
    assert d.echo("eule-1", None, "b1", "fuchs-0", Wirkung.ZUSTIMMUNG) == 0
    # eigene Nutzung
    assert d.echo("fuchs-0", None, "b1", "fuchs-0", Wirkung.NUTZUNG) == 0
    assert _punkte(s, "Fuchs") == 0


def test_ohne_duell_ja_zaehlt_die_autorin_nicht():
    s = _standard()
    d = _dienst(s)
    _sichern(d)
    assert d.echo("dritte", None, "b1", "ohne-ja", Wirkung.NUTZUNG) == 0


def test_startkonten_zaehlen_nie():
    s = _standard()
    s.mitglieder.append(Mitglied("start-1", "Fuchs"))
    d = _dienst(s, MIT_STARTKONTO)
    _sichern(d)
    assert d.echo("start-1", None, "b1", "fuchs-0", Wirkung.NUTZUNG) == 0
    assert d.echo("dritte", None, "b1", "start-1", Wirkung.NUTZUNG) == 0


def test_zustimmung_gedeckelt_auf_drei():
    s = _standard()
    s.mitglieder += [Mitglied(f"x{i}", "Andere") for i in range(5)]
    d = _dienst(s)
    _sichern(d)
    for i in range(5):
        d.echo(f"x{i}", None, "b1", "fuchs-0", Wirkung.ZUSTIMMUNG)
    assert _punkte(s, "Fuchs") == 3


def test_antwort_mit_echo_einmal_je_aussage_und_team():
    s = _standard()
    d = _dienst(s)
    _sichern(d)
    assert d.beantwortet("fuchs-0", "b1", "a1") == 1
    assert d.beantwortet("fuchs-1", "b2", "a1") == 1
    assert d.beantwortet("fuchs-0", "b3", "nicht-auf-der-liste") == 0
    (duell,) = s.duelle_.values()
    assert duell.zu == ("a1",)
    d.echo("dritte", None, "b1", "fuchs-0", Wirkung.NUTZUNG)
    assert _punkte(s, "Fuchs") == 1 + 3
    # zweite Antwort auf dieselbe Aussage: kein zweites Echo
    d.echo("dritte", None, "b2", "fuchs-1", Wirkung.NUTZUNG)
    assert _punkte(s, "Fuchs") == 1 + 3 + 1


def test_gepostet_nur_mit_art9_einmal_je_woche():
    s = _standard()
    d = _dienst(s)
    _sichern(d)
    assert d.gepostet("fuchs-0") == 1
    assert d.gepostet("fuchs-0") == 0
    assert _punkte(s, "Fuchs") == 2
    d2 = _dienst(s, art9=False)
    assert d2.gepostet("fuchs-1") == 0


def test_schalter_aus_zaehlt_nichts_und_zeigt_nichts():
    s = _standard()
    _sichern(_dienst(s))
    for settings in (DUELLE_AUS, OHNE_TEAMS):
        d = _dienst(s, settings)
        assert d.echo("dritte", None, "b1", "fuchs-0", Wirkung.NUTZUNG) == 0
        assert d.gepostet("fuchs-0") == 0
        assert asyncio.run(d.staende("fuchs-0")) == {}


def test_vor_dem_paaren_zaehlt_nichts():
    s = _standard()
    d = _dienst(s)
    assert d.echo("dritte", None, "b1", "fuchs-0", Wirkung.NUTZUNG) == 0


# --- Zeigen -------------------------------------------------------------------


def _vorige_woche(s, fuchs, eule, zu=("a0", "a1", "a2")):
    s.zeilen[("Fuchs", SAISON, VORIGE)] = DuellWoche("Fuchs", VORIGE, 6, fuchs, "Eule")
    s.zeilen[("Eule", SAISON, VORIGE)] = DuellWoche("Eule", VORIGE, 7, eule, "Fuchs")
    s.duelle_[(SAISON, VORIGE, "Eule")] = Duell(
        "Eule", "Fuchs", VORIGE, "klima", ("a0", "a1", "a2"), tuple(zu)
    )


def test_laufende_woche_nur_partner_und_gemeinsamer_balken():
    s = _standard()
    d = _dienst(s)
    _sichern(d)
    d.beantwortet("eule-0", "b9", "a2")
    staende = asyncio.run(d.staende("fuchs-0"))
    stand = staende[("Fuchs", SAISON)]
    assert stand.eingewilligt is True
    assert stand.laufend.teilnahme == DUELL
    assert stand.laufend.partner.name == "Eule"
    assert stand.laufend.partner.klasse == "5–9"
    assert (stand.laufend.beantwortet, stand.laufend.liste) == (1, 3)
    assert stand.ergebnis is None
    klein = asyncio.run(d.staende("klein-0"))[("Klein", SAISON)]
    assert klein.laufend.teilnahme == BESTMARKE and klein.laufend.partner is None
    zwei = asyncio.run(d.staende("zwei-0"))[("Zwei", SAISON)]
    assert zwei.laufend.teilnahme == WARTET


def test_ergebnis_wer_vorn_lag_und_wimpel():
    s = _standard()
    _vorige_woche(s, fuchs=18, eule=7, zu=("a0",))
    d = _dienst(s)
    fuchs = asyncio.run(d.staende("fuchs-0"))[("Fuchs", SAISON)]
    assert fuchs.ergebnis.eigener_wert == 3.0
    assert fuchs.ergebnis.partner_wert == 1.0
    assert fuchs.ergebnis.vorn == WIR
    assert fuchs.ergebnis.abstand == "deutlich"
    assert not fuchs.ergebnis.doppelsieg
    assert fuchs.wimpel == 1
    assert fuchs.bestmarke_stufe == 3 and fuchs.bestmarke_neu
    eule = asyncio.run(d.staende("eule-0"))[("Eule", SAISON)]
    assert eule.ergebnis.vorn == PARTNER
    assert eule.wimpel == 0


def test_gleichauf_und_doppelsieg_fuer_beide():
    s = _standard()
    _vorige_woche(s, fuchs=6, eule=7)
    d = _dienst(s)
    fuchs = asyncio.run(d.staende("fuchs-0"))[("Fuchs", SAISON)]
    eule = asyncio.run(d.staende("eule-0"))[("Eule", SAISON)]
    assert fuchs.ergebnis.vorn == GLEICHAUF and fuchs.ergebnis.abstand is None
    assert fuchs.ergebnis.doppelsieg and eule.ergebnis.doppelsieg
    assert fuchs.wimpel == 1 and eule.wimpel == 1


def test_nur_eigene_teams_der_aktuellen_saison():
    s = _standard()
    s.mitglieder.append(Mitglied("fuchs-0", "Alt", saison="Herbst 26"))
    d = _dienst(s)
    assert set(asyncio.run(d.staende("fuchs-0"))) == {("Fuchs", SAISON)}
    assert asyncio.run(d.staende("niemand")) == {}


# --- Quest-Punkte -------------------------------------------------------------


def test_doppelsieg_zaehlt_wie_quest_mit_beitrag_in_der_woche():
    s = _standard()
    _vorige_woche(s, fuchs=6, eule=7)
    d = _dienst(s)
    in_der_woche = [datetime(2026, 12, 2, 10, tzinfo=timezone.utc)]
    assert d.doppelsieg_tage("fuchs-0", in_der_woche) == {LAUFENDE: 1}
    assert d.doppelsieg_tage("fuchs-0", []) == {}
    assert d.doppelsieg_tage("ohne-ja", in_der_woche) == {}


def test_doppelsieg_ohne_team_quests_keine_punkte():
    s = _standard()
    _vorige_woche(s, fuchs=6, eule=7)
    d = _dienst(s, Settings(teams_aktiv=True, team_duelle_aktiv=True))
    beitrag = [datetime(2026, 12, 2, 10, tzinfo=timezone.utc)]
    assert d.doppelsieg_tage("fuchs-0", beitrag) == {}


def test_kein_doppelsieg_ohne_ganze_liste():
    s = _standard()
    _vorige_woche(s, fuchs=6, eule=7, zu=("a0", "a1"))
    d = _dienst(s)
    beitrag = [datetime(2026, 12, 2, 10, tzinfo=timezone.utc)]
    assert d.doppelsieg_tage("fuchs-0", beitrag) == {}


def test_neue_woche_vergisst_entdoppelung():
    s = _standard()
    d = _dienst(s)
    _sichern(d)
    d.gepostet("fuchs-0")
    naechste = LAUFENDE + timedelta(days=7)
    d2 = TeamDuellService(
        s,
        settings=AN,
        liste=d._liste,
        heute=lambda: naechste + timedelta(days=1),
        saison=lambda: SAISON,
        art9=lambda k: True,
        speicher=d._speicher,
    )
    asyncio.run(d2.woche_sichern())
    assert d2.gepostet("fuchs-0") == 1


# --- Review 10.12. --------------------------------------------------------------


def test_bestmarke_nur_als_stufe_nie_als_wochenwert():
    s = _standard()
    s.zeilen[("Klein", SAISON, VORIGE)] = DuellWoche("Klein", VORIGE, 3, 6, None)
    d = _dienst(s)
    klein = asyncio.run(d.staende("klein-0"))[("Klein", SAISON)]
    assert klein.ergebnis is None
    assert klein.bestmarke_stufe == 3 and klein.bestmarke_neu
    assert klein.wimpel == 0


def test_ohne_teilnehmer_kurz_kein_neuer_versuch():
    s = Speicher(_team("Zwei", 2))
    aufrufe = []
    original = s.einwilligende_der_saison

    def gezaehlt(*args, **kw):
        aufrufe.append(1)
        return original(*args, **kw)

    s.einwilligende_der_saison = gezaehlt
    uhr = [datetime(2026, 12, 9, 12, tzinfo=timezone.utc)]
    d = _dienst(s, jetzt=lambda: uhr[0])
    assert _sichern(d) is False
    assert _sichern(d) is False
    assert len(aufrufe) == 1
    uhr[0] += timedelta(minutes=11)
    s.mitglieder += _team("Fuchs", 5)
    assert _sichern(d) is True
    assert len(aufrufe) == 2


def test_einwilligung_in_der_woche_zaehlt_ab_der_naechsten():
    s = _standard()
    mittwoch = datetime(2026, 12, 9, 10, tzinfo=timezone.utc)
    s.mitglieder += _team("Spaet", 5, seit=mittwoch)
    d = _dienst(s)
    assert _sichern(d)
    assert "Spaet" not in {k[0] for k in s.zeilen}
    assert d.echo("dritte", None, "b1", "spaet-0", Wirkung.NUTZUNG) == 0


def test_nutzung_ohne_anmeldung_je_autorin_gedeckelt():
    s = _standard()
    d = _dienst(s)
    _sichern(d)
    for beitrag in range(5):
        for anschluss in range(5):
            d.echo(
                None,
                f"anschluss-{anschluss}",
                f"b{beitrag}",
                "fuchs-0",
                Wirkung.NUTZUNG,
            )
    assert _punkte(s, "Fuchs") == DECKEL_OHNE_ANMELDUNG
    # Angemeldete von aussen zaehlen weiter, nur der Deckel je Beitrag gilt
    assert d.echo("dritte", None, "b9", "fuchs-0", Wirkung.NUTZUNG) == 1


def test_person_in_beiden_teams():
    s = _standard()
    s.mitglieder.append(Mitglied("eule-0", "Fuchs"))
    d = _dienst(s)
    _sichern(d)
    # Als Gebende ist sie in beiden Teams: zaehlt fuer keins
    assert d.echo("eule-0", None, "b1", "fuchs-1", Wirkung.NUTZUNG) == 0
    # Als Autorin zaehlt Wirkung von aussen fuer beide ihrer Teams (gewollt, je Team)
    assert d.echo("dritte", None, "b2", "eule-0", Wirkung.NUTZUNG) == 2
