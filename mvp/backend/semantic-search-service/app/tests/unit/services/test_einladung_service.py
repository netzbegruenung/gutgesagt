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

from domain.interfaces.konten_im_realm import KontoErgebnis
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
    konten.konto_anlegen.return_value = KontoErgebnis.ANGELEGT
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
        konten.konto_anlegen.return_value = KontoErgebnis.VORHANDEN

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
    """Ein Link nach Gruppe macht ein bestehendes Team nach Anlass nicht still zur
    Gruppe; dafuer gibt es "Team umbenennen" (Jura 08.12.2026). Geprueft wird in der
    schreibenden Transaktion (``vorher``), unter der Sperre des Teamnamens."""

    GRUPPE = Team(
        "Initiative Sonnenfeld",
        "🌱",
        "2026",
        art="gruppe",
        zustimmung_am=date(2026, 10, 1),
    )

    ANLASS = Team("Initiative Sonnenfeld", "🌱", "2026")

    def _service(self, repository, bisher):
        teams = Mock()
        teams.wirksam.return_value = True
        teams.bisherige_art.return_value = bisher
        return EinladungService(repository, None, teams), teams

    @pytest.mark.parametrize("bisher", [None, "gruppe"])
    def test_neues_team_oder_schon_gruppe_geht(self, repository, bisher):
        repository.anlegen.side_effect = lambda **w: _zeile(
            **{k: v for k, v in w.items() if k != "vorher"}, einloesungen=0
        )
        service, teams = self._service(repository, bisher)

        service.anlegen("Gruppe", 30, date(2026, 11, 13), heute=HEUTE, team=self.GRUPPE)

        sitzung = object()
        repository.anlegen.call_args.kwargs["vorher"](sitzung)
        teams.bisherige_art.assert_called_once_with(
            "Initiative Sonnenfeld", "2026", session=sitzung
        )

    def test_anlegen_ueber_anlass_wird_abgewiesen(self, repository):
        repository.anlegen.side_effect = lambda **w: _zeile(
            **{k: v for k, v in w.items() if k != "vorher"}, einloesungen=0
        )
        service, _ = self._service(repository, "anlass")

        service.anlegen("Gruppe", 30, date(2026, 11, 13), heute=HEUTE, team=self.GRUPPE)

        with pytest.raises(AenderungUngueltig, match="Team umbenennen"):
            repository.anlegen.call_args.kwargs["vorher"](object())

    def test_team_setzen_ueber_anlass_wird_abgewiesen(self, repository):
        service, _ = self._service(repository, "anlass")

        service.aendern(uuid.uuid4(), team=self.GRUPPE, heute=HEUTE)

        with pytest.raises(AenderungUngueltig, match="in dieser Saison"):
            repository.aendern.call_args.kwargs["vorher"](object())

    @pytest.mark.parametrize("bisher", [None, "anlass"])
    def test_link_nach_anlass_geht_neben_anlass(self, repository, bisher):
        repository.anlegen.side_effect = lambda **w: _zeile(
            **{k: v for k, v in w.items() if k != "vorher"}, einloesungen=0
        )
        service, _ = self._service(repository, bisher)

        service.anlegen("Anlass", 30, date(2026, 11, 13), heute=HEUTE, team=self.ANLASS)

        repository.anlegen.call_args.kwargs["vorher"](object())

    def test_link_nach_anlass_ueber_gruppe_wird_abgewiesen(self, repository):
        repository.anlegen.side_effect = lambda **w: _zeile(
            **{k: v for k, v in w.items() if k != "vorher"}, einloesungen=0
        )
        service, _ = self._service(repository, "gruppe")

        service.anlegen("Anlass", 30, date(2026, 11, 13), heute=HEUTE, team=self.ANLASS)

        with pytest.raises(AenderungUngueltig, match="Team umbenennen"):
            repository.anlegen.call_args.kwargs["vorher"](object())

    def test_ohne_team_keine_pruefung(self, repository):
        repository.anlegen.side_effect = lambda **w: _zeile(**w, einloesungen=0)
        service, teams = self._service(repository, "gruppe")

        service.anlegen("Ohne", 30, date(2026, 11, 13), heute=HEUTE)

        assert "vorher" not in repository.anlegen.call_args.kwargs
        teams.bisherige_art.assert_not_called()

    def test_ohne_schalter_teams_keine_pruefung(self, repository):
        repository.anlegen.side_effect = lambda **w: _zeile(**w, einloesungen=0)
        service, teams = self._service(repository, "anlass")
        teams.wirksam.return_value = False

        service.anlegen("Gruppe", 30, date(2026, 11, 13), heute=HEUTE, team=self.GRUPPE)

        assert "vorher" not in repository.anlegen.call_args.kwargs
        teams.bisherige_art.assert_not_called()
