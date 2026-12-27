"""
Einladungen (#429) gegen ein echtes PostgreSQL.

Service und Repository zusammen bis in die Tabelle, Keycloak als Attrappe: Eine
Einladung laesst genau so viele Konten anlegen, wie sie erlaubt, auch wenn Anfragen
gleichzeitig kommen; abgeschaltet oder abgelaufen keines. Die Tabelle traegt keine
Mail-Adresse, und eine Einloesung zaehlt auch fuer eine Adresse mit Konto. Dazu laeuft die Migration auf einer Datenbank ohne die Tabelle.

Jeder Test bekommt ein eigenes Schema und raeumt es wieder ab; Datenbank und
Schema kommen aus ``conftest.py`` (siehe ``postgres.py``).
"""

from concurrent.futures import ThreadPoolExecutor
from datetime import date
from unittest.mock import Mock, patch

import pytest
from sqlalchemy import inspect, text

from infrastructure.database.models import Base, EinladungZeile, SaisonZeile
from repositories.einladung_repository import EinladungRepository
from domain.interfaces.konten_im_realm import AngelegtesKonto, KontoErgebnis
from services.einladung_service import (
    EinladungSchonEingeloest,
    AenderungUngueltig,
    EinladungService,
    EinladungUngueltig,
    EinladungZustand,
    KontoAnlegenFehlgeschlagen,
)
from services.team_service import Team
from tests.integration import postgres
from tests.integration.postgres import Datenbank

MIGRATION = postgres.MIGRATIONEN / "2026-10-30-429-einladungen.sql"
TEAMS = postgres.MIGRATIONEN / "2026-11-25-teams.sql"
TEAMS_NACH_GRUPPE = postgres.MIGRATIONEN / "2026-11-26-teams-nach-gruppe.sql"
SAISON_ID = postgres.MIGRATIONEN / "2026-11-26-teamlink-saison-id.sql"

HEUTE = date(2026, 10, 30)
LETZTER_TAG = date(2026, 11, 13)

pytestmark = pytest.mark.integration


class KontenAttrappe:
    def __init__(self, ergebnis=KontoErgebnis.ANGELEGT, fehler=False):
        self.ergebnis = ergebnis
        self.fehler = fehler
        self.adressen = []
        self.namen = []

    def konto_anlegen(self, email, vorname=None, nachname=None):
        if self.fehler:
            raise RuntimeError("Keycloak nicht erreichbar")
        self.adressen.append(email)
        self.namen.append((vorname, nachname))
        neu = self.ergebnis is KontoErgebnis.ANGELEGT
        return AngelegtesKonto(
            self.ergebnis, f"konto-{len(self.adressen)}" if neu else None
        )


@pytest.fixture
def neue_datenbank(postgres_url):
    with postgres.schema(postgres_url, "itest_einl") as db:
        Base.metadata.create_all(db.engine, tables=[EinladungZeile.__table__])
        yield db


def _repository(db: Datenbank) -> EinladungRepository:
    with patch(
        "repositories.einladung_repository.get_app_database",
        return_value=db,
    ):
        return EinladungRepository()


def _service(db: Datenbank, konten=None) -> EinladungService:
    return EinladungService(_repository(db), konten)


def test_einladung_laesst_genau_so_viele_konten_anlegen_wie_erlaubt(neue_datenbank):
    konten = KontenAttrappe()
    service = _service(neue_datenbank, konten)
    code = service.anlegen("Zwei Plaetze", 2, LETZTER_TAG, heute=HEUTE).code

    service.einloesen(code, "a@example.org", heute=HEUTE)
    service.einloesen(code, "b@example.org", heute=HEUTE)
    with pytest.raises(EinladungUngueltig):
        service.einloesen(code, "c@example.org", heute=HEUTE)

    assert konten.adressen == ["a@example.org", "b@example.org"]
    [einladung] = service.alle()
    assert einladung.einloesungen == 2
    assert einladung.zustand(HEUTE) is EinladungZustand.AUFGEBRAUCHT


def test_gleichzeitige_anfragen_bekommen_die_letzte_einloesung_nur_einmal(
    neue_datenbank,
):
    repository = _repository(neue_datenbank)
    service = EinladungService(repository, KontenAttrappe())
    code = service.anlegen("Eine Einloesung", 1, LETZTER_TAG, heute=HEUTE).code

    with ThreadPoolExecutor(max_workers=8) as pool:
        belegt = list(
            pool.map(lambda _: repository.einloesung_zaehlen(code, HEUTE), range(8))
        )

    assert belegt.count(True) == 1
    assert service.alle()[0].einloesungen == 1


def test_abgeschaltet_und_abgelaufen_legen_kein_konto_an(neue_datenbank):
    konten = KontenAttrappe()
    service = _service(neue_datenbank, konten)
    einladung = service.anlegen("Aus", 5, LETZTER_TAG, heute=HEUTE)
    service.schalten(einladung.id, True)

    with pytest.raises(EinladungUngueltig):
        service.einloesen(einladung.code, "a@example.org", heute=HEUTE)

    service.schalten(einladung.id, False)
    with pytest.raises(EinladungUngueltig):
        service.einloesen(einladung.code, "a@example.org", heute=date(2026, 11, 14))

    # Am letzten Tag gilt sie noch.
    service.einloesen(einladung.code, "a@example.org", heute=LETZTER_TAG)
    assert konten.adressen == ["a@example.org"]


def test_grenzen_nachtraeglich_aendern(neue_datenbank):
    konten = KontenAttrappe()
    service = _service(neue_datenbank, konten)
    einladung = service.anlegen("Knapp", 1, LETZTER_TAG, heute=HEUTE)
    service.einloesen(einladung.code, "a@example.org", heute=HEUTE)
    assert service.alle()[0].zustand(HEUTE) is EinladungZustand.AUFGEBRAUCHT

    neu = service.aendern(
        einladung.id,
        erlaubte_einloesungen=2,
        gueltig_bis=date(2026, 12, 1),
        heute=HEUTE,
    )
    assert (neu.erlaubte_einloesungen, neu.einloesungen) == (2, 1)
    assert neu.zustand(date(2026, 11, 30)) is EinladungZustand.AKTIV
    service.einloesen(einladung.code, "b@example.org", heute=date(2026, 11, 30))

    # Unter die schon eingeloesten geht es nicht; die Zeile bleibt, wie sie war.
    with pytest.raises(AenderungUngueltig):
        service.aendern(einladung.id, erlaubte_einloesungen=1, heute=HEUTE)
    assert service.alle()[0].erlaubte_einloesungen == 2

    # Mehr als ein Jahr ab dem Anlegen nicht; gestern beendet sie sofort.
    with pytest.raises(AenderungUngueltig):
        service.aendern(einladung.id, gueltig_bis=date(2027, 11, 1), heute=HEUTE)
    beendet = service.aendern(einladung.id, gueltig_bis=date(2026, 10, 29), heute=HEUTE)
    assert beendet.zustand(HEUTE) is EinladungZustand.ABGELAUFEN


def test_teamlink_fuer_eine_gruppe_vorbereiten(neue_datenbank):
    """Abgeschaltet anlegen, ohne Tag nicht einschalten, Tag nachtragen, einschalten."""
    teams = Mock()
    teams.wirksam.return_value = True
    # Die Pruefung der Teamart (TeamService.teamart_konflikt) findet kein Team
    teams.teamart_konflikt.return_value = None
    konten = KontenAttrappe()
    service = EinladungService(_repository(neue_datenbank), konten, teams)
    gruppe = Team("Die grüne Welle", "🌱", "Winter 26/27", art="gruppe")

    einladung = service.anlegen(
        "Gruppe, Zustimmung angefragt",
        30,
        LETZTER_TAG,
        heute=HEUTE,
        team=gruppe,
        abgeschaltet=True,
    )
    assert einladung.zustand(HEUTE) is EinladungZustand.ABGESCHALTET
    with pytest.raises(EinladungUngueltig):
        service.einloesen(einladung.code, "a@example.org", heute=HEUTE)

    # Ohne Tag bleibt sie aus; die Zeile bleibt, wie sie war.
    with pytest.raises(AenderungUngueltig):
        service.aendern(einladung.id, abgeschaltet=False, heute=HEUTE)
    assert service.alle()[0].abgeschaltet is True

    neu = service.aendern(
        einladung.id, abgeschaltet=False, zustimmung_am=HEUTE, heute=HEUTE
    )
    assert neu.zustand(HEUTE) is EinladungZustand.AKTIV
    assert (neu.team_art, neu.team_zustimmung_am) == ("gruppe", HEUTE)
    # Der Tag bleibt als Nachweis stehen
    with pytest.raises(AenderungUngueltig):
        service.aendern(einladung.id, zustimmung_am=HEUTE, heute=HEUTE)


def test_gruppe_ohne_tag_zaehlt_auch_eingeschaltet_nicht(neue_datenbank):
    """Kam eine solche Zeile an EinladungService vorbei in die Tabelle (Handarbeit,
    Wiederherstellung), loest sie trotzdem nichts ein und gilt nicht als offen."""
    repository = _repository(neue_datenbank)
    zeile = repository.anlegen(
        code="VonHandOhneTag00000001",
        notiz="Gruppe ohne Tag",
        erlaubte_einloesungen=30,
        gueltig_bis=LETZTER_TAG,
        angelegt_am=HEUTE,
        team_name="Die grüne Welle",
        team_motiv="🌱",
        team_saison="Winter 26/27",
        team_art="gruppe",
        abgeschaltet=False,
    )

    assert not repository.einloesung_zaehlen(zeile.code, HEUTE)
    assert repository.offener_teamlink("Die grüne Welle", "Winter 26/27", HEUTE) is None


def test_vorhandenes_konto_zaehlt_wie_ein_neues(neue_datenbank):
    service = _service(neue_datenbank, KontenAttrappe(KontoErgebnis.VORHANDEN))
    code = service.anlegen("Eine Einloesung", 1, LETZTER_TAG, heute=HEUTE).code

    service.einloesen(code, "alt@example.org", heute=HEUTE)

    assert service.alle()[0].einloesungen == 1
    assert not service.ist_einloesbar(code, heute=HEUTE)


def test_gescheitertes_anlegen_nimmt_die_einloesung_zurueck(neue_datenbank):
    service = _service(neue_datenbank, KontenAttrappe(fehler=True))
    code = service.anlegen("Eine Einloesung", 1, LETZTER_TAG, heute=HEUTE).code

    with pytest.raises(KontoAnlegenFehlgeschlagen):
        service.einloesen(code, "neu@example.org", heute=HEUTE)

    assert service.alle()[0].einloesungen == 0
    assert service.ist_einloesbar(code, heute=HEUTE)


def test_tabelle_kennt_keine_mail_adresse_und_keinen_namen(neue_datenbank):
    konten = KontenAttrappe()
    service = _service(neue_datenbank, konten)
    code = service.anlegen("Gruppe", 3, LETZTER_TAG, heute=HEUTE).code
    service.einloesen(
        code, "a@example.org", heute=HEUTE, vorname="Annegret", nachname="Zettelmann"
    )
    assert konten.namen == [("Annegret", "Zettelmann")]

    spalten = {
        s["name"]
        for s in inspect(neue_datenbank.engine).get_columns(
            "einladungen", schema=neue_datenbank.schema
        )
    }
    assert spalten == {
        "id",
        "code",
        "notiz",
        "erlaubte_einloesungen",
        "einloesungen",
        "gueltig_bis",
        "abgeschaltet",
        "angelegt_am",
        # Teams: Name, Motiv und Saison des Teams, keine Person
        "team_name",
        "team_motiv",
        "team_saison",
        # Die Saison per ID (Befund 6), keine Person
        "team_saison_id",
        # Teamart und Tag der Zustimmung der Gruppenleitung, kein Name
        "team_art",
        "team_zustimmung_am",
    }
    with neue_datenbank.engine.connect() as c:
        inhalt = c.execute(text("SELECT * FROM einladungen")).all()
    assert "a@example.org" not in repr(inhalt)
    assert "Annegret" not in repr(inhalt) and "Zettelmann" not in repr(inhalt)


def test_migration_legt_die_tabelle_an_und_darf_zweimal_laufen(postgres_url):
    with postgres.schema(postgres_url, "itest_einl") as db:
        postgres.migration(db, MIGRATION)
        postgres.migration(db, MIGRATION)
        # Spaeter kamen die Teamspalten dazu (2026-11-25-teams.sql)
        postgres.migration(db, TEAMS)
        postgres.migration(db, TEAMS_NACH_GRUPPE)
        # saisons legt create_all vor den Migrationen an
        Base.metadata.create_all(db.engine, tables=[SaisonZeile.__table__])
        postgres.migration(db, SAISON_ID)
        postgres.migration(db, SAISON_ID)

        service = _service(db, KontenAttrappe())
        code = service.anlegen("nach der Migration", 1, LETZTER_TAG, heute=HEUTE).code
        service.einloesen(code, "a@example.org", heute=HEUTE)

        assert service.alle()[0].einloesungen == 1


def test_loeschen_nur_ohne_einloesung(neue_datenbank):
    """Jura 08.12.: Lehnt die Gruppe ab oder antwortet nicht bis zur Frist, loescht ein
    Admin den vorbereiteten Link. Eingeloeste Einladungen bleiben (der Zaehler)."""
    service = _service(neue_datenbank, KontenAttrappe())
    vorbereitet = service.anlegen(
        "Vorbereitet", 30, LETZTER_TAG, heute=HEUTE, abgeschaltet=True
    )
    benutzt = service.anlegen("Benutzt", 3, LETZTER_TAG, heute=HEUTE)
    service.einloesen(benutzt.code, "a@example.org", heute=HEUTE)

    assert service.loeschen(vorbereitet.id) is True
    assert [e.id for e in service.alle()] == [benutzt.id]
    with pytest.raises(EinladungSchonEingeloest):
        service.loeschen(benutzt.id)
    assert service.loeschen(vorbereitet.id) is False
    assert not service.ist_einloesbar(vorbereitet.code, heute=HEUTE)
