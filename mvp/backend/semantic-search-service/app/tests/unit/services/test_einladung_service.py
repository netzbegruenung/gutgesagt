"""
Unit-Tests fuer Einladungen (#429).

Repository und Keycloak sind gemockt. Geprueft wird, wann eine Einladung ein Konto
anlegen laesst, dass der Zaehler nur angelegte Konten zaehlt und dass nirgends ein
Bezug zwischen Einladung und Konto entsteht.
"""

import uuid
from datetime import date, timedelta
from types import SimpleNamespace
from unittest.mock import Mock

import pytest

from domain.interfaces.konten_im_realm import AngelegtesKonto, KontoErgebnis
from services.einladung_service import (
    AenderungUngueltig,
    Einladung,
    EinladungZustand,
    EinladungService,
    EinladungUngueltig,
    KontoAnlegenFehlgeschlagen,
    EinloesenNichtEingerichtet,
)
from services.team_service import Team

pytestmark = pytest.mark.unit

HEUTE = date(2026, 10, 30)
CODE = "Ab3dEf6hIj9kLm2n"


def _zeile(**werte):
    standard = dict(
        id=uuid.UUID("22222222-2222-2222-2222-222222222222"),
        code=CODE,
        notiz="Kreisverband, Herbsttreffen",
        erlaubte_einloesungen=50,
        einloesungen=3,
        gueltig_bis=date(2026, 11, 27),
        abgeschaltet=False,
        angelegt_am=HEUTE,
    )
    standard.update(werte)
    return SimpleNamespace(**standard)


@pytest.fixture
def repository():
    repository = Mock()
    repository.einloesung_zaehlen.return_value = True
    return repository


@pytest.fixture
def konten():
    konten = Mock()
    konten.konto_anlegen.return_value = AngelegtesKonto(
        KontoErgebnis.ANGELEGT, "konto-neu"
    )
    return konten


class TestAnlegen:
    def test_neue_einladung_bekommt_einen_zufaelligen_code(self, repository):
        repository.anlegen.side_effect = lambda **w: _zeile(**w, einloesungen=0)

        einladung = EinladungService(repository, None).anlegen(
            "Persoenlicher Link", 1, date(2026, 11, 13), heute=HEUTE
        )

        assert len(einladung.code) >= 16
        assert einladung.erlaubte_einloesungen == 1
        assert einladung.einloesungen == 0
        assert einladung.angelegt_am == HEUTE

    def test_zwei_einladungen_haben_verschiedene_codes(self, repository):
        repository.anlegen.side_effect = lambda **w: _zeile(**w, einloesungen=0)
        service = EinladungService(repository, None)

        a = service.anlegen("a", 1, date(2026, 11, 13), heute=HEUTE)
        b = service.anlegen("b", 1, date(2026, 11, 13), heute=HEUTE)

        assert a.code != b.code


class TestZustand:
    @pytest.mark.parametrize(
        "werte, zustand",
        [
            ({}, "aktiv"),
            ({"abgeschaltet": True}, "abgeschaltet"),
            ({"gueltig_bis": date(2026, 10, 29)}, "abgelaufen"),
            ({"einloesungen": 50}, "aufgebraucht"),
            # Am letzten Tag gilt sie noch.
            ({"gueltig_bis": HEUTE}, "aktiv"),
            # Abgeschaltet geht vor abgelaufen: das hat jemand bewusst getan.
            ({"abgeschaltet": True, "gueltig_bis": date(2026, 1, 1)}, "abgeschaltet"),
        ],
    )
    def test_zustand(self, werte, zustand):
        assert Einladung.aus_zeile(_zeile(**werte)).zustand(HEUTE) is EinladungZustand(
            zustand
        )


class TestEinloesen:
    def test_gueltiger_code_legt_ein_konto_an(self, repository, konten):
        EinladungService(repository, konten).einloesen(
            CODE, "neu@example.org", heute=HEUTE
        )

        repository.einloesung_zaehlen.assert_called_once_with(CODE, HEUTE)
        konten.konto_anlegen.assert_called_once_with("neu@example.org", None, None)
        repository.einloesung_zuruecknehmen.assert_not_called()

    def test_name_geht_mit_ans_konto(self, repository, konten):
        EinladungService(repository, konten).einloesen(
            CODE, "neu@example.org", heute=HEUTE, vorname="Anna", nachname="Beispiel"
        )

        konten.konto_anlegen.assert_called_once_with(
            "neu@example.org", "Anna", "Beispiel"
        )

    def test_ungueltiger_code_legt_kein_konto_an(self, repository, konten):
        repository.einloesung_zaehlen.return_value = False

        with pytest.raises(EinladungUngueltig):
            EinladungService(repository, konten).einloesen(
                CODE, "neu@example.org", heute=HEUTE
            )

        konten.konto_anlegen.assert_not_called()

    def test_vorhandenes_konto_zaehlt_wie_ein_neues(self, repository, konten):
        # Sonst verriete /pruefen danach, dass die Adresse ein Konto hat.
        konten.konto_anlegen.return_value = AngelegtesKonto(KontoErgebnis.VORHANDEN)

        EinladungService(repository, konten).einloesen(
            CODE, "alt@example.org", heute=HEUTE
        )

        repository.einloesung_zuruecknehmen.assert_not_called()

    def test_fehler_bei_keycloak_nimmt_die_einloesung_zurueck(self, repository, konten):
        konten.konto_anlegen.side_effect = RuntimeError("Keycloak weg")

        with pytest.raises(KontoAnlegenFehlgeschlagen):
            EinladungService(repository, konten).einloesen(
                CODE, "neu@example.org", heute=HEUTE
            )

        repository.einloesung_zuruecknehmen.assert_called_once_with(CODE)

    def test_ohne_keycloak_ist_registrierung_nicht_eingerichtet(self, repository):
        with pytest.raises(EinloesenNichtEingerichtet):
            EinladungService(repository, None).einloesen(
                CODE, "neu@example.org", heute=HEUTE
            )

        repository.einloesung_zaehlen.assert_not_called()

    def test_kein_bezug_zwischen_einladung_und_konto(self, repository, konten):
        EinladungService(repository, konten).einloesen(
            CODE, "neu@example.org", heute=HEUTE
        )

        # Keycloak erfaehrt den Code nicht, die Datenbank die Mail-Adresse nicht.
        for aufruf in konten.method_calls:
            assert CODE not in repr(aufruf)
        for aufruf in repository.method_calls:
            assert "neu@example.org" not in repr(aufruf)


class TestPruefen:
    def test_einloesbar_nur_wenn_aktiv(self, repository):
        repository.nach_code.return_value = _zeile(einloesungen=50)
        service = EinladungService(repository, None)

        assert service.ist_einloesbar(CODE, heute=HEUTE) is False

        repository.nach_code.return_value = _zeile()
        assert service.ist_einloesbar(CODE, heute=HEUTE) is True

    def test_unbekannter_code_ist_nicht_einloesbar(self, repository):
        repository.nach_code.return_value = None

        assert EinladungService(repository, None).ist_einloesbar(CODE) is False


class TestAbschalten:
    def test_abschalten_und_wieder_einschalten(self, repository):
        repository.aendern.return_value = _zeile(abgeschaltet=True)
        service = EinladungService(repository, None)

        einladung = service.schalten(uuid.uuid4(), True)

        assert einladung is not None and einladung.abgeschaltet is True

    def test_unbekannte_einladung(self, repository):
        repository.aendern.return_value = None

        assert EinladungService(repository, None).schalten(uuid.uuid4(), True) is None


class TestGrenzenAendern:
    """Erlaubte Einloesungen und letzten Tag nachtraeglich aendern (Wunsch 28.11.)."""

    def _pruefen(self, repository, zeile):
        """Ruft die Pruefung, die der Service dem Repository mitgibt, mit ``zeile`` auf."""
        _, kwargs = repository.aendern.call_args
        kwargs["pruefen"](zeile)

    def test_erlaubte_einloesungen_und_letzter_tag_gehen_ans_repository(
        self, repository
    ):
        repository.aendern.return_value = _zeile(erlaubte_einloesungen=80)
        service = EinladungService(repository, None)

        einladung = service.aendern(
            uuid.uuid4(),
            erlaubte_einloesungen=80,
            gueltig_bis=date(2026, 12, 24),
            heute=HEUTE,
        )

        assert einladung.erlaubte_einloesungen == 80
        _, kwargs = repository.aendern.call_args
        assert kwargs["erlaubte_einloesungen"] == 80
        assert kwargs["gueltig_bis"] == date(2026, 12, 24)
        assert "abgeschaltet" not in kwargs
        self._pruefen(repository, _zeile(einloesungen=3))

    def test_genau_so_viele_wie_schon_eingeloest_geht(self, repository):
        service = EinladungService(repository, None)

        service.aendern(uuid.uuid4(), erlaubte_einloesungen=3, heute=HEUTE)

        self._pruefen(repository, _zeile(einloesungen=3))

    def test_nicht_weniger_als_schon_eingeloest(self, repository):
        service = EinladungService(repository, None)

        service.aendern(uuid.uuid4(), erlaubte_einloesungen=2, heute=HEUTE)

        with pytest.raises(AenderungUngueltig, match="Schon 3-mal"):
            self._pruefen(repository, _zeile(einloesungen=3))

    def test_gestern_beendet_die_einladung(self, repository):
        repository.aendern.return_value = _zeile(gueltig_bis=date(2026, 10, 29))
        service = EinladungService(repository, None)

        einladung = service.aendern(
            uuid.uuid4(), gueltig_bis=date(2026, 10, 29), heute=HEUTE
        )

        assert einladung.zustand(HEUTE) is EinladungZustand.ABGELAUFEN

    def test_vor_gestern_wird_abgewiesen(self, repository):
        service = EinladungService(repository, None)

        with pytest.raises(AenderungUngueltig, match="Vergangenheit"):
            service.aendern(uuid.uuid4(), gueltig_bis=date(2026, 10, 28), heute=HEUTE)
        repository.aendern.assert_not_called()

    def test_hoechstens_ein_jahr_ab_dem_anlegen(self, repository):
        service = EinladungService(repository, None)
        angelegt = date(2026, 1, 10)

        service.aendern(uuid.uuid4(), gueltig_bis=date(2027, 1, 11), heute=HEUTE)
        self._pruefen(repository, _zeile(angelegt_am=angelegt))

        service.aendern(uuid.uuid4(), gueltig_bis=date(2027, 1, 12), heute=HEUTE)
        with pytest.raises(AenderungUngueltig, match="366 Tage"):
            self._pruefen(repository, _zeile(angelegt_am=angelegt))

    def test_beenden_setzt_gestern_nach_der_uhr_des_servers(self, repository):
        service = EinladungService(repository, None)

        service.aendern(uuid.uuid4(), beenden=True, heute=HEUTE)

        _, kwargs = repository.aendern.call_args
        assert kwargs["gueltig_bis"] == HEUTE - timedelta(days=1)
        self._pruefen(repository, _zeile(angelegt_am=HEUTE))

    def test_beenden_und_tag_zugleich_geht_nicht(self, repository):
        service = EinladungService(repository, None)

        with pytest.raises(ValueError):
            service.aendern(uuid.uuid4(), beenden=True, gueltig_bis=HEUTE, heute=HEUTE)
        repository.aendern.assert_not_called()


class TestKeineGruppeUeberAnlass:
    """Die Teamart eines bestehenden Teams aendert nur "Team umbenennen" (Jura
    08.12.2026). Geprueft wird in der schreibenden Transaktion (``vorher``) ueber
    TeamService.teamart_konflikt, unter der Sperre der Teamnamen."""

    GRUPPE = Team(
        "Initiative Sonnenfeld",
        "🌱",
        "2026",
        art="gruppe",
        zustimmung_am=date(2026, 10, 1),
    )
    ANLASS = Team("Initiative Sonnenfeld", "🌱", "2026")

    def _service(self, repository, konflikt=None):
        teams = Mock()
        teams.wirksam.return_value = True
        teams.teamart_konflikt.return_value = konflikt
        repository.anlegen.side_effect = lambda **w: _zeile(
            **{k: v for k, v in w.items() if k != "vorher"}, einloesungen=0
        )
        return EinladungService(repository, None, teams), teams

    def test_ohne_konflikt_geht_es(self, repository):
        service, teams = self._service(repository)

        service.anlegen("Gruppe", 30, date(2026, 11, 13), heute=HEUTE, team=self.GRUPPE)

        sitzung = object()
        repository.anlegen.call_args.kwargs["vorher"](sitzung)
        teams.teamart_konflikt.assert_called_once_with(sitzung, self.GRUPPE, None)

    @pytest.mark.parametrize(
        "art, text",
        [
            ("gruppe_ueber_anlass", "nach Anlass, Ort oder Saison gibt es"),
            (
                "anlass_ueber_gruppe",
                "gehört in dieser Saison zu einem Team nach Gruppe",
            ),
            ("letzter_gruppenlink", "letzte Link des Teams"),
        ],
    )
    def test_konflikt_gibt_den_passenden_text(self, repository, art, text):
        service, _ = self._service(repository, (art, "Initiative Sonnenfeld"))

        service.anlegen("Gruppe", 30, date(2026, 11, 13), heute=HEUTE, team=self.GRUPPE)

        with pytest.raises(AenderungUngueltig, match=text):
            repository.anlegen.call_args.kwargs["vorher"](object())

    @pytest.mark.parametrize("team", [GRUPPE, ANLASS, None])
    def test_team_setzen_prueft_mit_dem_eigenen_link(self, repository, team):
        service, teams = self._service(repository, ("letzter_gruppenlink", "X"))
        link = uuid.uuid4()

        service.aendern(link, team=team, heute=HEUTE)

        sitzung = object()
        with pytest.raises(AenderungUngueltig, match="Team umbenennen|abschalten"):
            repository.aendern.call_args.kwargs["vorher"](sitzung)
        teams.teamart_konflikt.assert_called_once_with(sitzung, team, link)

    def test_ohne_team_beim_anlegen_keine_pruefung(self, repository):
        service, teams = self._service(repository, ("gruppe_ueber_anlass", "X"))

        service.anlegen("Ohne", 30, date(2026, 11, 13), heute=HEUTE)

        assert "vorher" not in repository.anlegen.call_args.kwargs
        teams.teamart_konflikt.assert_not_called()

    def test_ohne_schalter_teams_keine_pruefung(self, repository):
        service, teams = self._service(repository, ("gruppe_ueber_anlass", "X"))
        teams.wirksam.return_value = False

        service.anlegen("Gruppe", 30, date(2026, 11, 13), heute=HEUTE, team=self.GRUPPE)
        service.aendern(uuid.uuid4(), team=self.GRUPPE, heute=HEUTE)

        assert "vorher" not in repository.anlegen.call_args.kwargs
        assert "vorher" not in repository.aendern.call_args.kwargs
        teams.teamart_konflikt.assert_not_called()


class TestVorbereiten:
    """
    Abgeschaltet anlegen (Folge zu #924): Ein Admin bereitet einen Teamlink vor, bevor
    die Gruppe zugestimmt hat. Ein Team nach Gruppe ohne Tag der Zustimmung bleibt
    abgeschaltet; eingeschaltet wird erst mit dem Tag (Jura 08.12.: Verteilen erst nach
    Zustimmung, Tag an der Einladung).
    """

    GRUPPE_OHNE_TAG = Team("Die grüne Welle", "🌱", "Winter 26/27", art="gruppe")

    def _service(self, repository):
        teams = Mock()
        teams.wirksam.return_value = True
        return EinladungService(repository, None, teams)

    def _pruefen(self, repository, zeile):
        _, kwargs = repository.aendern.call_args
        kwargs["pruefen"](zeile)

    def test_abgeschaltet_anlegen(self, repository):
        repository.anlegen.side_effect = lambda **w: _zeile(**w, einloesungen=0)

        einladung = EinladungService(repository, None).anlegen(
            "Vorbereitet", 30, date(2026, 11, 13), heute=HEUTE, abgeschaltet=True
        )

        assert einladung.abgeschaltet is True
        assert repository.anlegen.call_args.kwargs["abgeschaltet"] is True

    def test_standard_bleibt_eingeschaltet(self, repository):
        repository.anlegen.side_effect = lambda **w: _zeile(**w, einloesungen=0)

        EinladungService(repository, None).anlegen(
            "Sofort", 1, date(2026, 11, 13), heute=HEUTE
        )

        assert repository.anlegen.call_args.kwargs["abgeschaltet"] is False

    def test_gruppe_ohne_tag_nur_abgeschaltet(self, repository):
        repository.anlegen.side_effect = lambda **w: _zeile(**w, einloesungen=0)
        service = self._service(repository)

        with pytest.raises(AenderungUngueltig, match="abgeschaltet"):
            service.anlegen(
                "Gruppe", 30, date(2026, 11, 13), heute=HEUTE, team=self.GRUPPE_OHNE_TAG
            )
        repository.anlegen.assert_not_called()

        einladung = service.anlegen(
            "Gruppe",
            30,
            date(2026, 11, 13),
            heute=HEUTE,
            team=self.GRUPPE_OHNE_TAG,
            abgeschaltet=True,
        )
        assert einladung.abgeschaltet is True
        assert repository.anlegen.call_args.kwargs["team_art"] == "gruppe"
        assert repository.anlegen.call_args.kwargs["team_zustimmung_am"] is None

    def test_einschalten_ohne_tag_wird_abgewiesen(self, repository):
        service = self._service(repository)

        service.aendern(uuid.uuid4(), abgeschaltet=False, heute=HEUTE)

        with pytest.raises(AenderungUngueltig, match="Zustimmung"):
            self._pruefen(
                repository,
                _zeile(abgeschaltet=True, team_art="gruppe", team_zustimmung_am=None),
            )
        # Mit Tag, ohne Team oder nach Anlass geht es
        for zeile in (
            _zeile(team_art="gruppe", team_zustimmung_am=date(2026, 10, 29)),
            _zeile(team_art="anlass", team_zustimmung_am=None),
            _zeile(),
        ):
            self._pruefen(repository, zeile)

    def test_einschalten_ohne_tag_auch_bei_ausgeschalteten_teams(self, repository):
        # Schalter teams aus: Die gespeicherte Zeile zaehlt trotzdem.
        teams = Mock()
        teams.wirksam.return_value = False
        service = EinladungService(repository, None, teams)

        service.aendern(uuid.uuid4(), abgeschaltet=False, heute=HEUTE)

        with pytest.raises(AenderungUngueltig, match="Zustimmung"):
            self._pruefen(
                repository,
                _zeile(abgeschaltet=True, team_art="gruppe", team_zustimmung_am=None),
            )

    def test_einschalten_mit_nachgetragenem_tag_geht(self, repository):
        service = self._service(repository)

        service.aendern(
            uuid.uuid4(), abgeschaltet=False, zustimmung_am=HEUTE, heute=HEUTE
        )

        _, kwargs = repository.aendern.call_args
        assert kwargs["team_zustimmung_am"] == HEUTE
        assert kwargs["abgeschaltet"] is False
        self._pruefen(
            repository,
            _zeile(abgeschaltet=True, team_art="gruppe", team_zustimmung_am=None),
        )

    def test_tag_nachtragen_nur_bei_gruppe_ohne_tag(self, repository):
        service = self._service(repository)

        service.aendern(uuid.uuid4(), zustimmung_am=HEUTE, heute=HEUTE)

        with pytest.raises(AenderungUngueltig, match="nach Gruppe"):
            self._pruefen(repository, _zeile(team_art="anlass"))
        with pytest.raises(AenderungUngueltig, match="schon eingetragen"):
            self._pruefen(
                repository,
                _zeile(team_art="gruppe", team_zustimmung_am=date(2026, 10, 1)),
            )
        self._pruefen(
            repository,
            _zeile(abgeschaltet=True, team_art="gruppe", team_zustimmung_am=None),
        )

    def test_tag_in_der_zukunft_wird_abgewiesen(self, repository):
        service = self._service(repository)

        with pytest.raises(AenderungUngueltig, match="Zukunft"):
            service.aendern(
                uuid.uuid4(), zustimmung_am=HEUTE + timedelta(days=1), heute=HEUTE
            )
        repository.aendern.assert_not_called()

    def test_gruppe_ohne_tag_an_eingeschalteter_einladung_wird_abgewiesen(
        self, repository
    ):
        service = self._service(repository)

        service.aendern(uuid.uuid4(), team=self.GRUPPE_OHNE_TAG, heute=HEUTE)

        with pytest.raises(AenderungUngueltig, match="abgeschaltet"):
            self._pruefen(repository, _zeile(abgeschaltet=False))
        self._pruefen(repository, _zeile(abgeschaltet=True))

    def test_abschalten_braucht_keine_pruefung(self, repository):
        EinladungService(repository, None).aendern(uuid.uuid4(), abgeschaltet=True)

        assert repository.aendern.call_args.kwargs == {"abgeschaltet": True}
