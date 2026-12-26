"""
Teams ueber Einladungen: TeamService und die Teamwege im EinladungService, mit
gemocktem Repository. Geprueft wird, dass nichts ohne Schalter und ohne Einwilligung
gespeichert wird, dass beim Einloesen nichts zum Team entsteht (nur eine
Beitrittsmarke) und dass Teams am Namen nur mit eigenem Schalter und eigener Einwilligung erscheinen.
"""

import uuid
from datetime import date, datetime, timezone
from types import SimpleNamespace
from unittest.mock import Mock

import pytest

from core.config import Settings
from domain.interfaces.konten_im_realm import KontoErgebnis
from domain.teams import (
    EINWILLIGUNG_KENNUNG,
    EINWILLIGUNG_WORTLAUTE,
    OEFFENTLICH_KENNUNG,
    UnbekannterWortlaut,
)
from repositories.team_repository import Mitgliedschaft, NichtEinloesbar
from services.einladung_service import (
    EinladungOhneTeam,
    EinladungService,
    EinladungUngueltig,
    marke_hashen,
)
from services.einstellungen_service import (
    EinstellungenService,
    UngueltigerWert,
    wert_bereinigen,
)
from services.team_service import (
    OeffentlichAus,
    SaisonUnbekannt,
    Team,
    TeamService,
    TeamsAus,
)
from utils.utc_tag import heute_utc

pytestmark = pytest.mark.unit

HEUTE = date(2026, 11, 25)
JETZT = datetime(2026, 11, 25, 12, 0, tzinfo=timezone.utc)
CODE = "Ab3dEf6hIj9kLm2n"
TEAM = Team("BDK 26 Berlin", "vogel", "2026")
AN = Settings()
NUR_TEAMS = Settings()
AUS = Settings()


def _mitgliedschaft(nummer=37):
    return Mitgliedschaft(
        id=uuid.UUID("44444444-4444-4444-4444-444444444444"),
        team_name=TEAM.name,
        team_motiv=TEAM.motiv,
        saison=TEAM.saison,
        nummer=nummer,
        eingetreten_am=HEUTE,
    )


def _zeile(**werte):
    standard = dict(
        id=uuid.UUID("22222222-2222-2222-2222-222222222222"),
        code=CODE,
        notiz="Teamlink",
        erlaubte_einloesungen=50,
        einloesungen=3,
        gueltig_bis=date(2026, 12, 31),
        abgeschaltet=False,
        angelegt_am=HEUTE,
        team_name=TEAM.name,
        team_motiv=TEAM.motiv,
        team_saison=TEAM.saison,
    )
    standard.update(werte)
    return SimpleNamespace(**standard)


@pytest.fixture
def team_repo():
    repo = Mock()
    repo.beitreten.return_value = (_mitgliedschaft(), True)
    repo.mitglieder_je_team.return_value = {(TEAM.name, TEAM.saison): 36}
    repo.letzte_nummer.return_value = 36
    repo.mitgliedschaft.return_value = None
    repo.oeffentliche_teams.return_value = {}
    return repo


def _teams(repo, settings=AN):
    return TeamService(repo, settings, saison=lambda: "2026", uhr=lambda: JETZT)


@pytest.fixture
def einladung_repo():
    repo = Mock()
    repo.einloesung_zaehlen.return_value = True
    repo.nach_code.return_value = _zeile()
    repo.anlegen.side_effect = lambda **w: _zeile(**w)
    return repo


@pytest.fixture
def konten():
    konten = Mock()
    konten.konto_anlegen.return_value = KontoErgebnis.ANGELEGT
    return konten


class TestSchalter:
    def test_teams_oeffentlich_wirkt_nur_mit_teams(self, team_repo):
        assert _teams(team_repo, AN).oeffentlich_wirksam() is True
        # Seit der Schalter-Diaet (14.12.2026) Basisfunktion: immer an
        assert _teams(team_repo, AUS).oeffentlich_wirksam() is True

    def test_eigene_teams_auch_ohne_schalter(self, team_repo):
        # Zum Verlassen (Widerruf) bleiben sie sichtbar.
        team_repo.meine.return_value = ["eine"]

        assert _teams(team_repo, AUS).meine("konto-1") == ["eine"]

    def test_verlassen_geht_auch_ohne_schalter(self, team_repo):
        team_repo.verlassen.return_value = True
        mid = uuid.uuid4()

        assert _teams(team_repo, AUS).verlassen("konto-1", mid) is True
        team_repo.verlassen.assert_called_once_with("konto-1", mid)


class TestBeitreten:
    def test_speichert_kennung_des_wortlauts_und_zeitpunkt(self, team_repo):
        mitgliedschaft, neu = _teams(team_repo).beitreten(
            "konto-1", TEAM, code=CODE, heute=HEUTE
        )

        assert neu is True and mitgliedschaft.nummer == 37
        team_repo.beitreten.assert_called_once_with(
            konto="konto-1",
            team_name=TEAM.name,
            team_motiv=TEAM.motiv,
            saison=TEAM.saison,
            einwilligung_kennung=EINWILLIGUNG_KENNUNG,
            zeitpunkt=JETZT,
            heute=HEUTE,
            code=CODE,
            marke_hash=None,
        )

    def test_speichert_die_gezeigte_kennung(self, team_repo):
        _teams(team_repo).beitreten(
            "konto-1", TEAM, einwilligung_kennung="team-2026-11-26"
        )

        kw = team_repo.beitreten.call_args.kwargs
        assert kw["einwilligung_kennung"] == "team-2026-11-26"

    def test_fruehere_kennung_gilt_nicht_fuer_neue_einwilligungen(self, team_repo):
        # Neuer Wortlaut, alte Seite noch offen: Die fruehere Kennung steht noch in
        # EINWILLIGUNG_WORTLAUTE (vorhandene Nachweise), traegt aber keine neue
        # Einwilligung; die Person sieht beim naechsten Versuch den neuen Wortlaut.
        assert "team-2026-11-25" in EINWILLIGUNG_WORTLAUTE
        with pytest.raises(UnbekannterWortlaut):
            _teams(team_repo).beitreten(
                "konto-1", TEAM, einwilligung_kennung="team-2026-11-25"
            )
        team_repo.beitreten.assert_not_called()

    def test_unbekannte_kennung_speichert_nichts(self, team_repo):
        with pytest.raises(UnbekannterWortlaut):
            _teams(team_repo).beitreten(
                "konto-1", TEAM, einwilligung_kennung="erfunden"
            )
        team_repo.beitreten.assert_not_called()

    def test_info_zeigt_mitglieder_und_naechste_nummer(self, team_repo):
        info = _teams(team_repo).info(TEAM)

        assert info.mitglieder == 36
        assert info.naechste_nummer == 37
        assert info.eigene_nummer is None
        team_repo.mitgliedschaft.assert_not_called()

    def test_info_kennt_die_eigene_nummer(self, team_repo):
        team_repo.mitgliedschaft.return_value = _mitgliedschaft(12)

        assert _teams(team_repo).info(TEAM, "konto-1").eigene_nummer == 12


class TestOeffentlich:
    def test_nein_geht_immer(self, team_repo):
        _teams(team_repo, AUS).oeffentlich_antworten(
            "konto-1", False, OEFFENTLICH_KENNUNG
        )

        team_repo.oeffentlich_setzen.assert_called_once_with(
            "konto-1", False, OEFFENTLICH_KENNUNG, JETZT
        )

    def test_unbekannter_wortlaut(self, team_repo):
        with pytest.raises(UnbekannterWortlaut):
            _teams(team_repo).oeffentlich_antworten("konto-1", True, "erfunden")

    def test_pillen_nur_aktuelle_saison(self, team_repo):
        team_repo.oeffentliche_teams.return_value = {"konto-1": [(TEAM.name, "vogel")]}

        pillen = _teams(team_repo).pillen(["konto-1", None, "konto-1"])

        assert pillen == {"konto-1": [(TEAM.name, "vogel")]}
        team_repo.oeffentliche_teams.assert_called_once_with(["konto-1"], "2026")

    def test_pillen_bei_fehler_leer(self, team_repo):
        team_repo.oeffentliche_teams.side_effect = RuntimeError("weg")

        assert _teams(team_repo).pillen(["konto-1"]) == {}


class TestEinladungMitTeam:
    def test_anlegen_mit_schalter_speichert_das_team(self, einladung_repo, team_repo):
        service = EinladungService(einladung_repo, None, _teams(team_repo))

        einladung = service.anlegen(
            "Teamlink", 5, date(2026, 12, 31), heute=HEUTE, team=TEAM
        )

        assert einladung.team == TEAM

    @pytest.mark.parametrize(
        "ergebnis", [KontoErgebnis.ANGELEGT, KontoErgebnis.VORHANDEN]
    )
    def test_einloesen_legt_nichts_zum_team_an_und_gibt_eine_marke(
        self, einladung_repo, team_repo, konten, ergebnis
    ):
        # Bei neuem wie vorhandenem Konto dasselbe: Die Antwort verraet nichts.
        konten.konto_anlegen.return_value = ergebnis
        service = EinladungService(einladung_repo, konten, _teams(team_repo))

        marke = service.einloesen(CODE, "neu@example.org", heute=HEUTE)

        konten.konto_anlegen.assert_called_once_with("neu@example.org", None, None)
        assert team_repo.method_calls == []
        assert len(marke) == 43
        # Gueltig bis einschliesslich Ausstellungstag + 3, gespeichert nur der Hash.
        einladung_repo.beitrittsmarke_anlegen.assert_called_once_with(
            marke_hashen(marke), CODE, date(2026, 11, 28), HEUTE
        )
        assert marke not in repr(einladung_repo.beitrittsmarke_anlegen.call_args)

    def test_einloesen_ohne_team_keine_marke(self, einladung_repo, team_repo, konten):
        einladung_repo.nach_code.return_value = _zeile(
            team_name=None, team_motiv=None, team_saison=None
        )
        service = EinladungService(einladung_repo, konten, _teams(team_repo))

        assert service.einloesen(CODE, "neu@example.org", heute=HEUTE) is None
        einladung_repo.beitrittsmarke_anlegen.assert_not_called()

    def test_einloesen_marke_nicht_speicherbar_ohne_fehler(
        self, einladung_repo, team_repo, konten
    ):
        einladung_repo.beitrittsmarke_anlegen.side_effect = RuntimeError("weg")
        service = EinladungService(einladung_repo, konten, _teams(team_repo))

        assert service.einloesen(CODE, "neu@example.org", heute=HEUTE) is None
        einladung_repo.einloesung_zuruecknehmen.assert_not_called()

    def test_beitreten(self, einladung_repo, team_repo):
        service = EinladungService(einladung_repo, None, _teams(team_repo))

        team, mitgliedschaft, neu = service.beitreten(CODE, "konto-1", heute=HEUTE)

        assert team == TEAM and neu is True and mitgliedschaft.nummer == 37
        assert team_repo.beitreten.call_args.kwargs["code"] == CODE
        assert team_repo.beitreten.call_args.kwargs["marke_hash"] is None

    def test_beitreten_mit_marke_gibt_nur_den_hash_weiter(
        self, einladung_repo, team_repo
    ):
        service = EinladungService(einladung_repo, None, _teams(team_repo))

        service.beitreten(CODE, "konto-1", heute=HEUTE, beitrittsmarke="die-marke")

        kw = team_repo.beitreten.call_args.kwargs
        assert kw["marke_hash"] == marke_hashen("die-marke")

    def test_beitreten_einladung_zaehlt_nicht_mehr(self, einladung_repo, team_repo):
        team_repo.beitreten.side_effect = NichtEinloesbar()
        service = EinladungService(einladung_repo, None, _teams(team_repo))

        with pytest.raises(EinladungUngueltig):
            service.beitreten(CODE, "konto-1", heute=HEUTE)

    def test_beitreten_unbekannter_code(self, einladung_repo, team_repo):
        einladung_repo.nach_code.return_value = None
        service = EinladungService(einladung_repo, None, _teams(team_repo))

        with pytest.raises(EinladungUngueltig):
            service.beitreten("falsch", "konto-1")

    def test_beitreten_ohne_team(self, einladung_repo, team_repo):
        einladung_repo.nach_code.return_value = _zeile(
            team_name=None, team_motiv=None, team_saison=None
        )
        service = EinladungService(einladung_repo, None, _teams(team_repo))

        with pytest.raises(EinladungOhneTeam):
            service.beitreten(CODE, "konto-1")

    def test_team_info_nur_fuer_einloesbare(self, einladung_repo, team_repo):
        einladung_repo.nach_code.return_value = _zeile(abgeschaltet=True)
        service = EinladungService(einladung_repo, None, _teams(team_repo))

        assert service.team_info(CODE, heute=HEUTE) is None
        assert service.team_info(CODE, "konto-1", heute=HEUTE) is None

    def test_team_info_nicht_einloesbar_fuer_mitglied(self, einladung_repo, team_repo):
        # "Schon dabei" auch nach Ablauf, aber nur fuer ein Mitglied.
        einladung_repo.nach_code.return_value = _zeile(abgeschaltet=True)
        team_repo.mitgliedschaft.return_value = SimpleNamespace(nummer=12)
        service = EinladungService(einladung_repo, None, _teams(team_repo))

        assert service.team_info(CODE, "konto-1", heute=HEUTE).eigene_nummer == 12

    def test_team_info_mit_offenem_beitritt(self, einladung_repo, team_repo):
        einladung_repo.nach_code.return_value = _zeile(einloesungen=50)
        service = EinladungService(einladung_repo, None, _teams(team_repo))

        info = service.team_info(CODE, "konto-1", heute=HEUTE, beitritt_offen=True)

        assert info.team == TEAM and info.eigene_nummer is None

    def test_beitritt_offen_liest_nur(self, einladung_repo, team_repo):
        einladung_repo.beitrittsmarke_gilt.return_value = True
        service = EinladungService(einladung_repo, None, _teams(team_repo))

        assert service.beitritt_offen(CODE, "die-marke", heute=HEUTE) is True
        einladung_repo.beitrittsmarke_gilt.assert_called_once_with(
            marke_hashen("die-marke"), CODE, HEUTE
        )
        team_repo.beitreten.assert_not_called()

    @pytest.mark.parametrize(
        "werte",
        [
            {"abgeschaltet": True},
            {"team_name": None, "team_motiv": None, "team_saison": None},
            {"team_art": "gruppe", "team_zustimmung_am": None},
        ],
    )
    def test_beitritt_nicht_offen(self, einladung_repo, team_repo, werte):
        einladung_repo.nach_code.return_value = _zeile(**werte)
        einladung_repo.beitrittsmarke_gilt.return_value = True
        service = EinladungService(einladung_repo, None, _teams(team_repo))

        assert service.beitritt_offen(CODE, "die-marke", heute=HEUTE) is False


class TestEinstellungen:
    def test_standard_ist_das_laufende_jahr(self):
        service = EinstellungenService(lesen=lambda: {}, setzen=Mock())

        assert service.wert("aktuelle_saison") == str(heute_utc().year)

    def test_gesetzter_wert_gilt(self):
        werte = {}
        service = EinstellungenService(
            lesen=lambda: dict(werte),
            setzen=lambda n, w, a: werte.__setitem__(n, w),
        )

        assert service.setzen("aktuelle_saison", "  Saison  2027 ", "admin") == (
            "Saison 2027"
        )
        assert service.wert("aktuelle_saison") == "Saison 2027"

    @pytest.mark.parametrize(
        "wert", ["", "   ", "x" * 21, "20\x0026", "<b>26</b>", "A & B"]
    )
    def test_ungueltige_werte(self, wert):
        with pytest.raises(UngueltigerWert):
            wert_bereinigen("aktuelle_saison", wert)

    def test_schraegstrich_wie_bei_den_saisons(self):
        assert wert_bereinigen("aktuelle_saison", "Winter 26/27") == "Winter 26/27"

    def test_datenbank_weg_gilt_standard(self):
        def kaputt():
            raise RuntimeError("weg")

        service = EinstellungenService(lesen=kaputt, setzen=Mock())

        assert service.wert("aktuelle_saison")


class TestTeamFestlegen:
    """Befund 6: Ein Teamlink verweist auf die Saison per ID, wenn es sie gibt."""

    from domain.saisons import Saison as _Saison

    WINTER = _Saison(
        uuid.uuid4(), "Winter 26/27", date(2026, 11, 27), date(2027, 2, 24), 5
    )

    def _dienst(self, saisons):
        return TeamService(
            Mock(),
            saison=lambda: "2026",
            vorschlag=lambda: "Winter 26/27",
            saisons=lambda: saisons,
        )

    def test_vorhandene_saison_bekommt_ihre_id(self):
        team = self._dienst([self.WINTER]).team_festlegen(
            "BDK", "vogel", "Winter 26/27"
        )
        assert (team.saison, team.saison_id) == ("Winter 26/27", self.WINTER.id)

    def test_ohne_angabe_der_vorschlag_mit_id(self):
        team = self._dienst([self.WINTER]).team_festlegen("BDK", "vogel", None)
        assert team.saison_id == self.WINTER.id

    def test_unbekannte_saison_bei_vorhandenen_saisons(self):
        with pytest.raises(SaisonUnbekannt):
            self._dienst([self.WINTER]).team_festlegen("BDK", "vogel", "2026")

    def test_ohne_saisons_gilt_der_name_wie_bisher(self):
        team = self._dienst([]).team_festlegen("BDK", "vogel", "2026")
        assert (team.saison, team.saison_id) == ("2026", None)

    def test_id_zaehlt_nicht_zur_identitaet(self):
        mit = self._dienst([self.WINTER]).team_festlegen("BDK", "vogel", "Winter 26/27")
        assert mit == Team("BDK", "vogel", "Winter 26/27")
