"""
Teams ueber Einladungen gegen ein echtes PostgreSQL.

Service und Repositories bis in die Tabellen, Keycloak als Attrappe: Nummern laufen
je Team und Saison ohne Luecke und ohne Doppel, auch bei gleichzeitigen Beitritten;
derselbe Beitritt zweimal zaehlt einmal; der Deckel der Einladung gilt; ohne
Schalter und ohne Einwilligung entsteht nichts; "Team verlassen" und das
Loeschkommando loeschen; Admins bekommen nur Zahlen; die Mitgliedschaft traegt
keinen Bezug zur Einladung; "Team umbenennen" stellt alle Zeilen des Teams in einer
Transaktion um.
"""

import threading
from concurrent.futures import ThreadPoolExecutor
from datetime import date, datetime, timedelta, timezone
from unittest.mock import patch

import pytest
from sqlalchemy import inspect, text

from core.config import Settings
from domain.interfaces.konten_im_realm import AngelegtesKonto, KontoErgebnis
from domain.teams import EINWILLIGUNG_KENNUNG, OEFFENTLICH_KENNUNG
from infrastructure.database.models import (
    TeamDuellEinstellungZeile,
    TeamDuellWocheZeile,
    TeamDuellZeile,
    Base,
    EinladungZeile,
    EinstellungZeile,
    OffeneTeamEinladungZeile,
    SaisonZeile,
    TeamMitgliedschaftZeile,
    TeamNummerZeile,
    TeamOeffentlichZeile,
    TeamQuestZeile,
    TeamStundeZeile,
    TeamUmbenennungZeile,
    TeamWocheZeile,
)
from repositories.einladung_repository import EinladungRepository
from repositories.einstellung_repository import EinstellungRepository
from repositories.team_repository import TeamRepository
from services.einladung_service import (
    AenderungUngueltig,
    EinladungService,
    EinladungUngueltig,
    KeinEigenesTeam,
)
from services.team_service import (
    AndereGruppe,
    GruppeNichtImNamen,
    NeutralerNameNoetig,
    NichtEinloesbar,
    NichtsZuAendern,
    SchreibweiseBestaetigen,
    Team,
    TeamNameVergeben,
    TeamNichtGefunden,
    TeamService,
)
from tests.integration import postgres

pytestmark = pytest.mark.integration

HEUTE = date(2026, 11, 25)
LETZTER_TAG = date(2026, 12, 31)
TEAM = Team("BDK 26 Berlin", "vogel", "2026")
AN = Settings()
LOESCHSKRIPT = (
    postgres.REPO_WURZEL / "mvp" / "scripts" / "manual" / "person_loeschen.sql"
)
MIGRATION = postgres.MIGRATIONEN / "2026-11-25-teams.sql"
MIGRATION_UMBENENNEN = postgres.MIGRATIONEN / "2026-12-08-team-umbenennen.sql"
MIGRATION_DUELLE = postgres.MIGRATIONEN / "2026-12-10-team-duelle.sql"
MIGRATION_NACH_GRUPPE = postgres.MIGRATIONEN / "2026-11-26-teams-nach-gruppe.sql"
MIGRATION_SAISON_ID = postgres.MIGRATIONEN / "2026-11-26-teamlink-saison-id.sql"
GRUPPE = Team(
    "Netzfeuerwehr",
    "handschlag",
    "2026",
    art="gruppe",
    zustimmung_am=date(2026, 11, 20),
)

TABELLEN = [
    EinladungZeile.__table__,
    OffeneTeamEinladungZeile.__table__,
    TeamMitgliedschaftZeile.__table__,
    TeamNummerZeile.__table__,
    TeamOeffentlichZeile.__table__,
    EinstellungZeile.__table__,
    TeamWocheZeile.__table__,
    TeamStundeZeile.__table__,
    TeamQuestZeile.__table__,
    TeamUmbenennungZeile.__table__,
    TeamDuellWocheZeile.__table__,
    TeamDuellEinstellungZeile.__table__,
    TeamDuellZeile.__table__,
]


class KontenAttrappe:
    """Legt "Konten" an wie KeycloakKonten; die Kennung ist "konto-<Adresse>"."""

    def __init__(self, ergebnis=KontoErgebnis.ANGELEGT):
        self.ergebnis = ergebnis
        self.angelegt = []

    def konto_anlegen(self, email, vorname=None, nachname=None):
        if self.ergebnis is KontoErgebnis.VORHANDEN:
            return AngelegtesKonto(self.ergebnis)
        kennung = f"konto-{email}"
        self.angelegt.append(kennung)
        return AngelegtesKonto(self.ergebnis, kennung)


@pytest.fixture
def db(wegwerf_schema):
    Base.metadata.create_all(wegwerf_schema.engine, tables=TABELLEN)
    return wegwerf_schema


def _dienste(db, settings=AN, konten=None):
    teams = TeamService(TeamRepository(db), settings, saison=lambda: "2026")
    with patch("repositories.einladung_repository.get_app_database", return_value=db):
        einladungen = EinladungService(EinladungRepository(), konten, teams)
    return einladungen, teams


def _teamlink(service, erlaubt=50, team=TEAM) -> str:
    return service.anlegen(
        "Teamlink", erlaubt, LETZTER_TAG, heute=HEUTE, team=team
    ).code


def _einloesungen(service) -> int:
    [einladung] = service.alle()
    return einladung.einloesungen


def test_gleichzeitige_beitritte_bekommen_jede_nummer_genau_einmal(db):
    einladungen, _ = _dienste(db)
    code = _teamlink(einladungen)

    with ThreadPoolExecutor(max_workers=10) as pool:
        ergebnisse = list(
            pool.map(
                lambda i: einladungen.beitreten(code, f"konto-{i}", heute=HEUTE),
                range(20),
            )
        )

    nummern = sorted(m.nummer for _, m, neu in ergebnisse)
    assert nummern == list(range(1, 21))
    assert all(neu for _, _, neu in ergebnisse)
    assert _einloesungen(einladungen) == 20


def test_derselbe_beitritt_gleichzeitig_zaehlt_einmal(db):
    einladungen, teams = _dienste(db)
    code = _teamlink(einladungen)

    with ThreadPoolExecutor(max_workers=8) as pool:
        ergebnisse = list(
            pool.map(
                lambda _: einladungen.beitreten(code, "konto-a", heute=HEUTE), range(8)
            )
        )

    assert [neu for _, _, neu in ergebnisse].count(True) == 1
    assert {m.nummer for _, m, _ in ergebnisse} == {1}
    assert _einloesungen(einladungen) == 1
    # Der Zaehler der Nummern ist mit zurueckgerollt: die naechste ist 2
    _, m, _ = einladungen.beitreten(code, "konto-b", heute=HEUTE)
    assert m.nummer == 2


def test_schon_dabei_zaehlt_nicht(db):
    einladungen, _ = _dienste(db)
    code = _teamlink(einladungen)

    _, erste, neu = einladungen.beitreten(code, "konto-a", heute=HEUTE)
    _, zweite, nochmal = einladungen.beitreten(code, "konto-a", heute=HEUTE)

    assert neu is True and nochmal is False
    assert erste.nummer == zweite.nummer == 1
    assert _einloesungen(einladungen) == 1


def test_deckel_der_einladung_gilt(db):
    einladungen, _ = _dienste(db)
    code = _teamlink(einladungen, erlaubt=2)

    einladungen.beitreten(code, "konto-a", heute=HEUTE)
    einladungen.beitreten(code, "konto-b", heute=HEUTE)
    with pytest.raises(EinladungUngueltig):
        einladungen.beitreten(code, "konto-c", heute=HEUTE)

    # Wer schon dabei ist, bekommt seine Nummer auch bei voller Einladung
    _, m, neu = einladungen.beitreten(code, "konto-b", heute=HEUTE)
    assert neu is False and m.nummer == 2
    assert _einloesungen(einladungen) == 2


def test_zwei_links_fuer_dasselbe_team_zaehlen_gemeinsam(db):
    einladungen, teams = _dienste(db)
    erster = _teamlink(einladungen)
    zweiter = _teamlink(einladungen)

    einladungen.beitreten(erster, "konto-a", heute=HEUTE)
    _, m, neu = einladungen.beitreten(zweiter, "konto-a", heute=HEUTE)
    _, b, _ = einladungen.beitreten(zweiter, "konto-b", heute=HEUTE)

    assert neu is False and m.nummer == 1
    assert b.nummer == 2
    assert teams.mitglieder([TEAM]) == {(TEAM.name, TEAM.saison): 2}


def test_verlassen_loescht_sofort_und_die_nummer_bleibt_vergeben(db):
    einladungen, teams = _dienste(db)
    code = _teamlink(einladungen)
    _, a, _ = einladungen.beitreten(code, "konto-a", heute=HEUTE)
    _, b, _ = einladungen.beitreten(code, "konto-b", heute=HEUTE)

    # Fremde Mitgliedschaft: nichts passiert
    assert teams.verlassen("konto-a", b.id) is False
    assert teams.verlassen("konto-b", b.id) is True

    assert [m.team_name for m in teams.meine("konto-b")] == []
    _, c, _ = einladungen.beitreten(code, "konto-c", heute=HEUTE)
    assert c.nummer == 3
    assert teams.info(TEAM).mitglieder == 2


def _anzahl(db, tabelle: str) -> int:
    with db.engine.connect() as c:
        return c.execute(text(f"SELECT count(*) FROM {tabelle}")).scalar()


NEU = "konto-neu@example.org"


def _eingeloest(db, erlaubt=1, ergebnis=KontoErgebnis.ANGELEGT):
    """Ein Teamlink, einmal eingeloest: Dienste und Code; das neue Konto ist NEU."""
    einladungen, teams = _dienste(db, konten=KontenAttrappe(ergebnis))
    code = _teamlink(einladungen, erlaubt=erlaubt)
    einladungen.einloesen(code, "neu@example.org", heute=HEUTE)
    return einladungen, teams, code


def _offen(db) -> list:
    with db.engine.connect() as c:
        return [
            z._asdict()
            for z in c.execute(
                text("SELECT * FROM offene_team_einladungen ORDER BY code")
            )
        ]


def test_einloesen_neues_konto_bekommt_nur_die_offene_einladung(db):
    einladungen, _, code = _eingeloest(db)

    assert _anzahl(db, "team_mitgliedschaften") == 0
    assert _anzahl(db, "team_oeffentlich") == 0
    assert _einloesungen(einladungen) == 1
    # Nur Kennung, Code und letzter Tag: kein Teamname, keine Adresse, kein Zeitpunkt
    assert _offen(db) == [
        {"konto_kennung": NEU, "code": code, "gueltig_bis": date(2026, 12, 9)}
    ]


def test_einloesen_vorhandenes_konto_bekommt_nichts(db):
    einladungen, _, _ = _eingeloest(db, ergebnis=KontoErgebnis.VORHANDEN)

    assert _offen(db) == []
    assert _einloesungen(einladungen) == 1


def test_einloesen_bei_gescheiterter_zeile_bleibt_gelungen(db):
    with db.engine.begin() as c:
        c.execute(text("DROP TABLE offene_team_einladungen"))

    einladungen, _, _ = _eingeloest(db)

    assert _einloesungen(einladungen) == 1


def test_je_code_eine_zeile_derselbe_erneuert_den_tag(db):
    einladungen, _ = _dienste(db)
    erster, zweiter = _teamlink(einladungen), _teamlink(einladungen)
    with patch("repositories.einladung_repository.get_app_database", return_value=db):
        repository = EinladungRepository()

    repository.offene_einladung_anlegen(NEU, erster, date(2026, 12, 9))
    repository.offene_einladung_anlegen(NEU, zweiter, date(2026, 12, 10))
    repository.offene_einladung_anlegen(NEU, erster, date(2026, 12, 11))

    assert repository.offene_codes(NEU, HEUTE) == [zweiter, erster]
    assert _anzahl(db, "offene_team_einladungen") == 2


@pytest.mark.parametrize("tag", [HEUTE, date(2026, 12, 9)])
def test_ja_mit_offener_einladung_zaehlt_nicht_noch_einmal(db, tag):
    # Die Einladung ist mit einer Einloesung aufgebraucht.
    einladungen, _, code = _eingeloest(db)

    [offen] = einladungen.offene_einladungen(NEU, heute=tag)
    assert offen.code == code and offen.info.team.name == TEAM.name
    _, m, neu = einladungen.beitreten(code, NEU, heute=tag)

    assert neu is True and m.nummer == 1
    assert _einloesungen(einladungen) == 1
    assert _offen(db) == []


def test_ja_nach_dem_letzten_tag_der_einladung(db):
    einladungen, _ = _dienste(db, konten=KontenAttrappe())
    code = _teamlink(einladungen)
    einladungen.einloesen(code, "neu@example.org", heute=LETZTER_TAG)
    spaeter = date(2027, 1, 2)

    assert [o.code for o in einladungen.offene_einladungen(NEU, heute=spaeter)] == [
        code
    ]
    _, _, neu = einladungen.beitreten(code, NEU, heute=spaeter)

    assert neu is True
    assert _einloesungen(einladungen) == 1


def test_zeile_gilt_nur_fuer_ihr_konto(db):
    einladungen, _, code = _eingeloest(db)

    with pytest.raises(EinladungUngueltig):
        einladungen.beitreten(code, "konto-fremd", heute=HEUTE)

    assert len(_offen(db)) == 1


@pytest.mark.parametrize("fall", ["abgelaufen", "fremder_code"])
def test_ohne_passende_zeile_wird_gezaehlt(db, fall):
    einladungen, _, code = _eingeloest(db, erlaubt=2)
    tag = HEUTE
    if fall == "abgelaufen":
        tag = date(2026, 12, 10)
        assert einladungen.offene_einladungen(NEU, heute=tag) == []
    else:
        code = _teamlink(einladungen, erlaubt=2)

    einladungen.beitreten(code, NEU, heute=tag)

    zaehler = {e.code: e.einloesungen for e in einladungen.alle()}
    assert zaehler[code] == (1 if fall == "fremder_code" else 2)


def test_nein_loescht_und_speichert_sonst_nichts(db):
    einladungen, _, code = _eingeloest(db)

    einladungen.offene_einladung_ablehnen("konto-fremd", code)
    assert len(_offen(db)) == 1
    einladungen.offene_einladung_ablehnen(NEU, code)

    assert _offen(db) == []
    assert _anzahl(db, "team_mitgliedschaften") == 0
    assert _einloesungen(einladungen) == 1


def test_abgeschaltete_einladung_sperrt_und_die_zeile_geht(db):
    einladungen, _, code = _eingeloest(db)
    [e] = einladungen.alle()
    einladungen.schalten(e.id, True)

    with pytest.raises(EinladungUngueltig):
        einladungen.beitreten(code, NEU, heute=HEUTE)
    assert _anzahl(db, "team_mitgliedschaften") == 0
    assert len(_offen(db)) == 1

    assert einladungen.offene_einladungen(NEU, heute=HEUTE) == []
    assert _offen(db) == []


def test_schon_mitglied_die_zeile_geht_beim_abruf(db):
    einladungen, _, _ = _eingeloest(db, erlaubt=5)
    zweiter = _teamlink(einladungen)
    einladungen.beitreten(zweiter, NEU, heute=HEUTE)

    assert einladungen.offene_einladungen(NEU, heute=HEUTE) == []
    assert _offen(db) == []


def test_schon_mitglied_ja_loescht_die_zeile_ohne_zu_zaehlen(db):
    einladungen, _, code = _eingeloest(db, erlaubt=5)
    zweiter = _teamlink(einladungen)
    einladungen.beitreten(zweiter, NEU, heute=HEUTE)

    _, _, neu = einladungen.beitreten(code, NEU, heute=HEUTE)

    assert neu is False
    assert _offen(db) == []
    assert {e.code: e.einloesungen for e in einladungen.alle()}[code] == 1


def test_umbenanntes_team_sperrt_trotz_offener_zeile(db):
    """Das Team stand vor der Transaktion fest; inzwischen heisst es anders."""
    einladungen, teams, code = _eingeloest(db)
    teams.umbenennen("2026", TEAM.name, "Team Winter 26", "anlass")

    with pytest.raises(NichtEinloesbar):
        teams.beitreten(NEU, TEAM, code=code, heute=HEUTE)

    assert _anzahl(db, "team_mitgliedschaften") == 0
    assert len(_offen(db)) == 1


def test_zwei_gleichzeitige_ja_bei_aufgebrauchter_einladung(db):
    """Die Einladung ist voll, und beide sehen das Konto noch nicht im Team."""
    einladungen, _, code = _eingeloest(db)
    lesen = TeamRepository._mitgliedschaft
    beide_gelesen = threading.Barrier(2, timeout=10)
    erstes_lesen = threading.local()

    def gemeinsam_lesen(*args):
        ergebnis = lesen(*args)
        if not getattr(erstes_lesen, "vorbei", False):
            erstes_lesen.vorbei = True
            beide_gelesen.wait()
        return ergebnis

    with patch.object(TeamRepository, "_mitgliedschaft", side_effect=gemeinsam_lesen):
        with ThreadPoolExecutor(max_workers=2) as pool:
            ergebnisse = list(
                pool.map(
                    lambda _: einladungen.beitreten(code, NEU, heute=HEUTE), range(2)
                )
            )

    assert sorted(neu for _, _, neu in ergebnisse) == [False, True]
    assert {m.nummer for _, m, _ in ergebnisse} == {1}
    assert _einloesungen(einladungen) == 1
    assert _anzahl(db, "team_mitgliedschaften") == 1
    assert _offen(db) == []


def test_beendete_einladung_laesst_mit_offener_zeile_noch_beitreten(db):
    """„Jetzt beenden“ setzt nur den letzten Tag auf gestern."""
    einladungen, _, code = _eingeloest(db, erlaubt=5)
    [e] = einladungen.alle()
    einladungen.aendern(e.id, gueltig_bis=HEUTE - timedelta(days=1), heute=HEUTE)
    with pytest.raises(EinladungUngueltig):
        einladungen.beitreten(code, "konto-ohne-zeile", heute=HEUTE)

    assert [o.code for o in einladungen.offene_einladungen(NEU, heute=HEUTE)] == [code]
    _, _, neu = einladungen.beitreten(code, NEU, heute=HEUTE)

    assert neu is True
    assert _einloesungen(einladungen) == 1


def test_umbenennen_und_danach_nach_dem_neuen_namen_gefragt(db):
    einladungen, teams, code = _eingeloest(db)
    teams.umbenennen("2026", TEAM.name, "Team Winter 26", "anlass")

    [offen] = einladungen.offene_einladungen(NEU, heute=HEUTE)
    assert offen.info.team.name == "Team Winter 26"
    team, m, neu = einladungen.beitreten(code, NEU, heute=HEUTE)

    assert neu is True
    assert team.name == m.team_name == "Team Winter 26"
    assert _einloesungen(einladungen) == 1


def test_fremdes_konto_kann_die_zeile_weder_ablehnen_noch_nutzen(db):
    einladungen, _, code = _eingeloest(db, erlaubt=2)

    einladungen.offene_einladung_ablehnen("konto-b", code)
    assert einladungen.offene_einladungen("konto-b", heute=HEUTE) == []
    einladungen.beitreten(code, "konto-b", heute=HEUTE)

    # B wurde normal gezaehlt, die Zeile von A steht noch
    assert _einloesungen(einladungen) == 2
    assert [z["konto_kennung"] for z in _offen(db)] == [NEU]


def test_nein_dann_ja_wird_normal_gezaehlt(db):
    einladungen, _, code = _eingeloest(db, erlaubt=2)

    einladungen.offene_einladung_ablehnen(NEU, code)
    einladungen.beitreten(code, NEU, heute=HEUTE)

    assert _einloesungen(einladungen) == 2


def test_nach_team_verlassen_zaehlt_das_zweite_ja(db):
    einladungen, teams, code = _eingeloest(db, erlaubt=2)
    einladungen.beitreten(code, NEU, heute=HEUTE)
    assert _einloesungen(einladungen) == 1
    [meine] = teams.meine(NEU)
    teams.verlassen(NEU, meine.id)

    einladungen.beitreten(code, NEU, heute=HEUTE)

    assert _einloesungen(einladungen) == 2


@pytest.mark.parametrize("erlaubt", [1, 5])
def test_ja_und_nein_gleichzeitig(db, erlaubt):
    """Hoechstens eine Mitgliedschaft, hoechstens einmal gezaehlt, kein anderer Fehler."""
    einladungen, _, code = _eingeloest(db, erlaubt=erlaubt)
    start = threading.Barrier(2, timeout=10)

    def ja():
        start.wait()
        try:
            einladungen.beitreten(code, NEU, heute=HEUTE)
            return True
        except EinladungUngueltig:
            # Nein war schneller und die Einladung ist aufgebraucht
            return False

    def nein():
        start.wait()
        einladungen.offene_einladung_ablehnen(NEU, code)

    with ThreadPoolExecutor(max_workers=2) as pool:
        beitritt, ablehnen = pool.submit(ja), pool.submit(nein)
        beigetreten = beitritt.result()
        ablehnen.result()

    assert _anzahl(db, "team_mitgliedschaften") == int(beigetreten)
    assert _einloesungen(einladungen) in ((1,) if erlaubt == 1 else (1, 2))
    assert _offen(db) == []


def test_ja_mit_abgelaufener_zeile_scheitert_bei_aufgebrauchter_einladung(db):
    einladungen, _, code = _eingeloest(db)

    with pytest.raises(EinladungUngueltig):
        einladungen.beitreten(code, NEU, heute=date(2026, 12, 10))

    assert _anzahl(db, "team_mitgliedschaften") == 0


def test_ja_mit_abgelaufener_zeile_zaehlt_normal(db):
    einladungen, _, code = _eingeloest(db, erlaubt=2)

    einladungen.beitreten(code, NEU, heute=date(2026, 12, 10))

    assert _einloesungen(einladungen) == 2
    assert _offen(db) == []


def test_abgelaufene_offene_einladungen_werden_geloescht(db):
    _eingeloest(db)
    with patch("repositories.einladung_repository.get_app_database", return_value=db):
        repository = EinladungRepository()

    # Am letzten Tag bleibt sie, am Tag danach geht sie.
    assert repository.offene_einladungen_loeschen_vor(date(2026, 12, 9)) == 0
    assert repository.offene_einladungen_loeschen_vor(date(2026, 12, 10)) == 1
    assert _offen(db) == []


def test_admin_sieht_nur_zahlen_und_mitgliedschaft_kennt_die_einladung_nicht(db):
    einladungen, teams = _dienste(db)
    code = _teamlink(einladungen)
    einladungen.beitreten(code, "konto-a", heute=HEUTE)
    einladungen.beitreten(code, "konto-b", heute=HEUTE)

    assert teams.mitglieder([TEAM, Team("Bayreuth", "waage", "2026")]) == {
        (TEAM.name, TEAM.saison): 2,
        ("Bayreuth", "2026"): 0,
    }
    spalten = {
        s["name"]
        for s in inspect(db.engine).get_columns(
            "team_mitgliedschaften", schema=db.schema
        )
    }
    assert spalten == {
        "id",
        "konto_kennung",
        "team_name",
        "team_motiv",
        "saison",
        "nummer",
        "eingetreten_am",
        "einwilligung_kennung",
        "einwilligung_zeitpunkt",
        # nur der Merker fuer den einmaligen Hinweis nach einer Umbenennung
        "umbenennung_hinweis",
        # die eigene Duell-Einwilligung (Duell der Woche), ohne Bezug zur Einladung
        "duell_antwort",
        "duell_kennung",
        "duell_zeitpunkt",
    }
    # Keine Spalte und kein Wert verweist auf die Einladung
    with db.engine.connect() as c:
        inhalt = c.execute(text("SELECT * FROM team_mitgliedschaften")).all()
    assert code not in repr(inhalt)


def test_oeffentliche_teams_nur_mit_einwilligung_und_aktueller_saison(db):
    einladungen, teams = _dienste(db)
    jetzt = _teamlink(einladungen)
    frueher = _teamlink(einladungen, team=Team("BDK 25 Hamburg", "waage", "2025"))
    for konto in ("konto-a", "konto-b"):
        einladungen.beitreten(jetzt, konto, heute=HEUTE)
        einladungen.beitreten(frueher, konto, heute=HEUTE)

    teams.oeffentlich_antworten("konto-a", True, OEFFENTLICH_KENNUNG)
    assert teams.pillen(["konto-a", "konto-b"]) == {"konto-a": [(TEAM.name, "vogel")]}

    teams.oeffentlich_antworten("konto-a", False, OEFFENTLICH_KENNUNG)
    assert teams.pillen(["konto-a", "konto-b"]) == {}
    assert teams.oeffentlich_stand("konto-a").zeigen is False


def _offene_anlegen(db, code, *konten):
    with db.get_session() as session:
        for konto in konten:
            session.add(
                OffeneTeamEinladungZeile(
                    konto_kennung=konto, code=code, gueltig_bis=LETZTER_TAG
                )
            )


def test_loeschkommando_loescht_mitgliedschaften_und_einwilligung(db):
    einladungen, teams = _dienste(db)
    code = _teamlink(einladungen)
    einladungen.beitreten(code, "person-die-loescht", heute=HEUTE)
    einladungen.beitreten(code, "andere-person", heute=HEUTE)
    teams.oeffentlich_antworten("person-die-loescht", True, OEFFENTLICH_KENNUNG)
    _offene_anlegen(db, code, "person-die-loescht", "andere-person")
    EinstellungRepository(db).setzen("aktuelle_saison", "2026", "person-die-loescht")

    # Nur die Anweisungen fuer die Team-Tabellen und einstellungen: Die uebrigen
    # Tabellen des Kommandos prueft tests/integration/test_loeschkommando.py.
    skript = LOESCHSKRIPT.read_text(encoding="utf-8")
    eigene = [
        a.replace(":'uid'", ":uid")
        for a in postgres.anweisungen(skript)
        if any(t in a for t in ("team_", "einstellungen"))
    ]
    assert len(eigene) == 4
    with db.engine.begin() as c:
        for anweisung in eigene:
            c.execute(text(anweisung), {"uid": "person-die-loescht"})

    assert teams.meine("person-die-loescht") == []
    assert len(teams.meine("andere-person")) == 1
    assert teams.oeffentlich_stand("person-die-loescht") is None
    assert [z["konto_kennung"] for z in _offen(db)] == ["andere-person"]
    with db.engine.connect() as c:
        assert (
            c.execute(text("SELECT geaendert_von FROM einstellungen")).scalar() is None
        )


def test_migration_auf_bestehender_einladungstabelle(postgres_url):
    with postgres.schema(postgres_url, "itest_teams") as db:
        postgres.migration(db, postgres.MIGRATIONEN / "2026-10-30-429-einladungen.sql")
        postgres.migration(db, MIGRATION)
        postgres.migration(db, MIGRATION)
        postgres.migration(db, MIGRATION_NACH_GRUPPE)
        # saisons legt create_all vor den Migrationen an
        Base.metadata.create_all(db.engine, tables=[SaisonZeile.__table__])
        postgres.migration(db, MIGRATION_SAISON_ID)
        postgres.migration(db, MIGRATION_UMBENENNEN)
        # Duell-Einwilligung an der Mitgliedschaft und die Duell-Tabellen
        postgres.migration(db, MIGRATION_DUELLE)
        postgres.migration(db, MIGRATION_DUELLE)
        # Die Zaehler des Team-Fortschritts (eigene Migrationen); die Pruefung der
        # Teamart liest sie beim Anlegen eines Teamlinks mit
        Base.metadata.create_all(
            db.engine,
            tables=[
                TeamWocheZeile.__table__,
                TeamStundeZeile.__table__,
                TeamQuestZeile.__table__,
                OffeneTeamEinladungZeile.__table__,
            ],
        )

        einladungen, teams = _dienste(db)
        code = _teamlink(einladungen)
        _, m, _ = einladungen.beitreten(code, "konto-a", heute=HEUTE)

        assert m.nummer == 1
        assert einladungen.alle()[0].team == TEAM


def test_nie_benutztes_konto_nimmt_seine_teamdaten_mit(db):
    """
    Loescht die Frist ein nie benutztes Konto mit Mitgliedschaft (entstanden beim
    Anlegen, bis 26.12.2026) im Realm (loeschfristen_service), gehen auch seine Teamdaten.
    """
    einladungen, teams = _dienste(db)
    code = _teamlink(einladungen)
    einladungen.beitreten(code, "nie-benutzt", heute=HEUTE)
    einladungen.beitreten(code, "andere-person", heute=HEUTE)
    teams.oeffentlich_antworten("nie-benutzt", True, OEFFENTLICH_KENNUNG)
    _offene_anlegen(db, code, "nie-benutzt", "andere-person")

    assert TeamRepository(db).konten_loeschen(["nie-benutzt"]) == 1

    assert teams.meine("nie-benutzt") == []
    assert teams.oeffentlich_stand("nie-benutzt") is None
    assert [z["konto_kennung"] for z in _offen(db)] == ["andere-person"]
    assert len(teams.meine("andere-person")) == 1
    assert TeamRepository(db).konten_loeschen([]) == 0


def test_teamart_und_zustimmung_stehen_an_der_einladung(db):
    einladungen, teams = _dienste(db)
    anlass = _teamlink(einladungen)
    gruppe = _teamlink(einladungen, team=GRUPPE)

    nach_code = {e.code: e for e in einladungen.alle()}
    assert nach_code[anlass].team_art == "anlass"
    assert nach_code[anlass].team_zustimmung_am is None
    assert nach_code[gruppe].team_art == "gruppe"
    assert nach_code[gruppe].team_zustimmung_am == date(2026, 11, 20)
    assert nach_code[gruppe].team.art == "gruppe"
    assert einladungen.team_info(gruppe, heute=HEUTE).team.art == "gruppe"

    # Die Mitgliedschaft traegt weder Art noch Datum: nur Name, Motiv, Saison
    _, m, _ = einladungen.beitreten(gruppe, "konto-a", heute=HEUTE)
    assert (m.team_name, m.saison) == ("Netzfeuerwehr", "2026")
    with db.engine.connect() as c:
        spalten = {s["name"] for s in inspect(c).get_columns("team_mitgliedschaften")}
    assert "team_art" not in spalten and "team_zustimmung_am" not in spalten


def test_teamart_zurueck_auf_anlass_nur_ueber_umbenennen(db):
    """Per "Team setzen" wechselt ein Link nicht von Gruppe zu Anlass: Das ginge am
    neutralen Namen vorbei (NeutralerNameNoetig beim Umbenennen)."""
    einladungen, _ = _dienste(db)
    code = _teamlink(einladungen, team=GRUPPE)
    [e] = einladungen.alle()

    with pytest.raises(AenderungUngueltig, match="Team umbenennen"):
        einladungen.aendern(e.id, team=Team("Netzfeuerwehr", "handschlag", "2026"))

    assert einladungen.nach_code(code).team.art == "gruppe"


def test_migration_nach_gruppe_setzt_vorhandene_teams_auf_anlass(postgres_url):
    with postgres.schema(postgres_url, "itest_teams") as db:
        postgres.migration(db, postgres.MIGRATIONEN / "2026-10-30-429-einladungen.sql")
        postgres.migration(db, MIGRATION)
        with db.engine.begin() as c:
            c.execute(
                text(
                    "INSERT INTO einladungen (id, code, notiz, erlaubte_einloesungen,"
                    " einloesungen, gueltig_bis, abgeschaltet, angelegt_am, team_name,"
                    " team_motiv, team_saison) VALUES (gen_random_uuid(), 'mit-team',"
                    " 'alt', 5, 0, '2026-12-31', false, '2026-11-25', 'Bayreuth',"
                    " 'vogel', '2026'), (gen_random_uuid(), 'ohne-team', 'alt', 5, 0,"
                    " '2026-12-31', false, '2026-11-25', NULL, NULL, NULL)"
                )
            )
        postgres.migration(db, MIGRATION_NACH_GRUPPE)
        postgres.migration(db, MIGRATION_NACH_GRUPPE)

        with db.engine.connect() as c:
            zeilen = dict(
                c.execute(
                    text("SELECT code, team_art FROM einladungen ORDER BY code")
                ).all()
            )
        assert zeilen == {"mit-team": "anlass", "ohne-team": None}


# --- Team umbenennen (Admin -> Einladungen) -------------------------------------
# Erfundene Namen; "Initiative Sonnenfeld Sommer 26" steht fuer ein Team nach Anlass mit dem Namen
# einer Gruppe darin, "Initiative Sonnenfeld" fuer den oeffentlichen Gruppennamen.

ANLASS = Team("Initiative Sonnenfeld Sommer 26", "vogel", "2026")
ZUSTIMMUNG = date(2026, 11, 30)
UHR = datetime(2026, 12, 8, 9, 0, tzinfo=timezone.utc)


def _zeilen(db, tabelle: str, name: str) -> int:
    with db.engine.connect() as c:
        return c.execute(
            text(f"SELECT count(*) FROM {tabelle} WHERE team_name = :n"), {"n": name}
        ).scalar()


def _zaehler_fuellen(db, name: str, saison: str = "2026") -> None:
    """Wochen- und Stundenzaehler und eine Quest, wie sie der Team-Fortschritt anlegt."""
    with db.engine.begin() as c:
        werte = {"n": name, "s": saison}
        c.execute(
            text(
                "INSERT INTO team_wochen (team_name, saison, woche, beitraege, "
                "bewertungen, gepostet, haeppchen) "
                "VALUES (:n, :s, '2026-11-30', 3, 2, 1, 4)"
            ),
            werte,
        )
        c.execute(
            text(
                "INSERT INTO team_stunden (team_name, saison, block_beginn, anzahl, "
                "stand) VALUES (:n, :s, '2026-12-08 09:00+00', 4, 'offen')"
            ),
            werte,
        )
        c.execute(
            text(
                "INSERT INTO team_quests (team_name, saison, woche, thema, ziel) "
                "VALUES (:n, :s, '2026-12-07', NULL, 3)"
            ),
            werte,
        )


def test_umbenennen_in_gruppe_stellt_alle_zeilen_um_und_nummern_bleiben(db):
    einladungen, _ = _dienste(db)
    teams = TeamService(TeamRepository(db), AN, saison=lambda: "2026", uhr=lambda: UHR)
    code = _teamlink(einladungen, team=ANLASS)
    zweiter = _teamlink(einladungen, team=ANLASS)
    anderes = _teamlink(einladungen)
    for konto in ("konto-a", "konto-b"):
        einladungen.beitreten(code, konto, heute=HEUTE)
    einladungen.beitreten(anderes, "konto-a", heute=HEUTE)
    _zaehler_fuellen(db, "Initiative Sonnenfeld Sommer 26")
    # Dasselbe Team in einer anderen Saison bleibt, wie es ist
    _zaehler_fuellen(db, "Initiative Sonnenfeld Sommer 26", saison="2025")

    ergebnis = teams.umbenennen(
        "2026",
        "Initiative Sonnenfeld Sommer 26",
        "Initiative Sonnenfeld",
        "gruppe",
        ZUSTIMMUNG,
    )

    assert (ergebnis.art_vorher, ergebnis.mitglieder) == ("anlass", 2)
    for c in (code, zweiter):
        e = einladungen.nach_code(c)
        assert (e.team_name, e.team_art, e.team_zustimmung_am) == (
            "Initiative Sonnenfeld",
            "gruppe",
            ZUSTIMMUNG,
        )
    [b] = teams.meine("konto-b")
    assert (b.team_name, b.nummer, b.umbenennung_hinweis) == (
        "Initiative Sonnenfeld",
        2,
        True,
    )
    for tabelle in ("team_mitgliedschaften", "team_nummern"):
        assert _zeilen(db, tabelle, "Initiative Sonnenfeld Sommer 26") == 0
    for tabelle in ("team_wochen", "team_stunden", "team_quests"):
        assert _zeilen(db, tabelle, "Initiative Sonnenfeld") == 1
        # nur die Zeile der Saison 2025 bleibt unter dem alten Namen
        assert _zeilen(db, tabelle, "Initiative Sonnenfeld Sommer 26") == 1
    # Die Haeppchen-Zahl der Woche (#936) zieht mit der Zeile um; haeppchen_geuebt
    # traegt keinen Teamnamen
    with db.engine.connect() as c:
        assert (
            c.execute(
                text(
                    "SELECT haeppchen FROM team_wochen WHERE team_name = :n "
                    "AND saison = '2026'"
                ),
                {"n": "Initiative Sonnenfeld"},
            ).scalar_one()
            == 4
        )
    # Das andere Team bleibt unberuehrt
    assert einladungen.nach_code(anderes).team_name == "BDK 26 Berlin"
    # Nachweis ohne Personendaten und ohne alten Namen
    with db.engine.connect() as c:
        zeile = c.execute(text("SELECT * FROM team_umbenennungen")).mappings().one()
    assert dict(zeile, id=None) == {
        "id": None,
        "umbenannt_am": UHR,
        "saison": "2026",
        "neuer_name": "Initiative Sonnenfeld",
        "art_vorher": "anlass",
        "art_nachher": "gruppe",
        "mitglieder": 2,
    }


def test_nach_dem_umbenennen_landen_neue_beitritte_im_umbenannten_team(db):
    einladungen, teams = _dienste(db)
    code = _teamlink(einladungen, team=ANLASS)
    einladungen.beitreten(code, "konto-a", heute=HEUTE)
    einladungen.beitreten(code, "konto-b", heute=HEUTE)

    teams.umbenennen(
        "2026",
        "Initiative Sonnenfeld Sommer 26",
        "Initiative Sonnenfeld",
        "gruppe",
        ZUSTIMMUNG,
    )
    _, neu, ist_neu = einladungen.beitreten(code, "konto-c", heute=HEUTE)

    assert ist_neu
    # Der Zaehler zieht mit: die naechste Nummer setzt fort, nichts wird neu vergeben
    assert (neu.team_name, neu.nummer) == ("Initiative Sonnenfeld", 3)
    assert teams.mitglieder([Team("Initiative Sonnenfeld", None, "2026")]) == {
        ("Initiative Sonnenfeld", "2026"): 3
    }
    # Wer neu beitritt, hat dem Gruppennamen selbst zugestimmt: kein Hinweis
    [c] = teams.meine("konto-c")
    assert c.umbenennung_hinweis is False


def test_hinweis_einmal_und_nur_an_der_eigenen_mitgliedschaft(db):
    einladungen, teams = _dienste(db)
    code = _teamlink(einladungen, team=ANLASS)
    einladungen.beitreten(code, "konto-a", heute=HEUTE)
    einladungen.beitreten(code, "konto-b", heute=HEUTE)
    teams.umbenennen(
        "2026",
        "Initiative Sonnenfeld Sommer 26",
        "Initiative Sonnenfeld",
        "gruppe",
        ZUSTIMMUNG,
    )
    [a] = teams.meine("konto-a")

    teams.umbenennung_hinweis_gesehen("konto-b", a.id)  # fremde: nichts
    assert teams.meine("konto-a")[0].umbenennung_hinweis is True
    teams.umbenennung_hinweis_gesehen("konto-a", a.id)
    assert teams.meine("konto-a")[0].umbenennung_hinweis is False
    assert teams.meine("konto-b")[0].umbenennung_hinweis is True


def test_widerruf_benennt_neutral_um_und_nimmt_den_hinweis_zurueck(db):
    einladungen, teams = _dienste(db)
    code = _teamlink(einladungen, team=ANLASS)
    einladungen.beitreten(code, "konto-a", heute=HEUTE)
    teams.umbenennen(
        "2026",
        "Initiative Sonnenfeld Sommer 26",
        "Initiative Sonnenfeld",
        "gruppe",
        ZUSTIMMUNG,
    )

    ergebnis = teams.umbenennen(
        "2026", "Initiative Sonnenfeld", "Team Winter 26", "anlass", None
    )

    assert (ergebnis.art_vorher, ergebnis.mitglieder) == ("gruppe", 1)
    e = einladungen.nach_code(code)
    assert (e.team_name, e.team_art, e.team_zustimmung_am) == (
        "Team Winter 26",
        "anlass",
        None,
    )
    [a] = teams.meine("konto-a")
    assert (a.team_name, a.nummer, a.umbenennung_hinweis) == (
        "Team Winter 26",
        1,
        False,
    )


def test_umbenennen_in_einen_vergebenen_namen_aendert_nichts(db):
    einladungen, teams = _dienste(db)
    code = _teamlink(einladungen, team=ANLASS)
    einladungen.beitreten(code, "konto-a", heute=HEUTE)
    # "BDK 26 Berlin" gibt es in der Saison nur als Wochenzaehler
    _zaehler_fuellen(db, "BDK 26 Berlin")

    with pytest.raises(TeamNameVergeben):
        teams.umbenennen(
            "2026", "Initiative Sonnenfeld Sommer 26", "BDK 26 Berlin", "anlass"
        )

    assert einladungen.nach_code(code).team_name == "Initiative Sonnenfeld Sommer 26"
    assert [m.team_name for m in teams.meine("konto-a")] == [
        "Initiative Sonnenfeld Sommer 26"
    ]
    with db.engine.connect() as c:
        assert c.execute(text("SELECT count(*) FROM team_umbenennungen")).scalar() == 0


def test_derselbe_name_in_anderer_saison_ist_kein_konflikt(db):
    einladungen, teams = _dienste(db)
    _teamlink(einladungen, team=ANLASS)
    _zaehler_fuellen(db, "Team Winter 26", saison="2025")

    teams.umbenennen(
        "2026", "Initiative Sonnenfeld Sommer 26", "Team Winter 26", "anlass"
    )

    assert _zeilen(db, "team_wochen", "Team Winter 26") == 1


def test_unbekanntes_team_und_nichts_zu_aendern(db):
    einladungen, teams = _dienste(db)
    _teamlink(einladungen, team=ANLASS)

    with pytest.raises(TeamNichtGefunden):
        teams.umbenennen(
            "2025", "Initiative Sonnenfeld Sommer 26", "Team Winter 26", "anlass"
        )
    with pytest.raises(NichtsZuAendern):
        teams.umbenennen(
            "2026",
            "Initiative Sonnenfeld Sommer 26",
            "Initiative Sonnenfeld Sommer 26",
            "anlass",
        )
    # Nur die Teamart wechseln geht ohne neuen Namen
    teams.umbenennen(
        "2026",
        "Initiative Sonnenfeld Sommer 26",
        "Initiative Sonnenfeld Sommer 26",
        "gruppe",
        ZUSTIMMUNG,
    )
    with pytest.raises(NichtsZuAendern):
        teams.umbenennen(
            "2026",
            "Initiative Sonnenfeld Sommer 26",
            "Initiative Sonnenfeld Sommer 26",
            "gruppe",
            ZUSTIMMUNG,
        )


def test_in_eine_gruppe_nur_mit_einem_namen_aus_dem_bisherigen(db):
    """Jura 08.12.: Die Mitglieder stimmten nur dem Namen zu, unter dem sie beitraten."""
    einladungen, teams = _dienste(db)
    code = _teamlink(einladungen, team=ANLASS)

    for fremd in ("Netzfeuerwehr", "Initiative Sonnen", "Sonnenfeld Initiative"):
        with pytest.raises(GruppeNichtImNamen):
            teams.umbenennen(
                "2026", "Initiative Sonnenfeld Sommer 26", fremd, "gruppe", ZUSTIMMUNG
            )
    # Gross/klein, Leerraum und Satzzeichen zaehlen nicht
    teams.umbenennen(
        "2026",
        "Initiative Sonnenfeld Sommer 26",
        "INITIATIVE  Sonnenfeld!",
        "gruppe",
        ZUSTIMMUNG,
    )

    assert einladungen.nach_code(code).team_name == "INITIATIVE  Sonnenfeld!"


def test_schreibkorrektur_einer_gruppe_eng_und_ohne_neuen_hinweis(db):
    einladungen, teams = _dienste(db)
    code = _teamlink(einladungen, team=ANLASS)
    einladungen.beitreten(code, "konto-a", heute=HEUTE)
    teams.umbenennen(
        "2026",
        "Initiative Sonnenfeld Sommer 26",
        "Initiative Sonnenfeld",
        "gruppe",
        ZUSTIMMUNG,
    )
    [a] = teams.meine("konto-a")
    teams.umbenennung_hinweis_gesehen("konto-a", a.id)

    with pytest.raises(SchreibweiseBestaetigen):
        teams.umbenennen(
            "2026",
            "Initiative Sonnenfeld",
            "Initiative Sonnen-Feld",
            "gruppe",
            ZUSTIMMUNG,
        )
    with pytest.raises(AndereGruppe):  # 3 Zeichen: keine Schreibkorrektur mehr
        teams.umbenennen(
            "2026",
            "Initiative Sonnenfeld",
            "Initiative Sonnental",
            "gruppe",
            ZUSTIMMUNG,
            nur_schreibweise=True,
        )
    teams.umbenennen(
        "2026",
        "Initiative Sonnenfeld",
        "Initiative Sonnen-Feld",
        "gruppe",
        ZUSTIMMUNG,
        nur_schreibweise=True,
    )

    [a] = teams.meine("konto-a")
    assert (a.team_name, a.umbenennung_hinweis) == ("Initiative Sonnen-Feld", False)


def test_widerruf_braucht_einen_neuen_namen_und_keine_andere_gruppe(db):
    einladungen, teams = _dienste(db)
    code = _teamlink(einladungen, team=ANLASS)
    einladungen.beitreten(code, "konto-a", heute=HEUTE)
    teams.umbenennen(
        "2026",
        "Initiative Sonnenfeld Sommer 26",
        "Initiative Sonnenfeld",
        "gruppe",
        ZUSTIMMUNG,
    )

    with pytest.raises(NeutralerNameNoetig):
        teams.umbenennen(
            "2026", "Initiative Sonnenfeld", "Initiative Sonnenfeld", "anlass"
        )
    with pytest.raises(AndereGruppe):
        teams.umbenennen(
            "2026", "Initiative Sonnenfeld", "Verein Talblick", "gruppe", ZUSTIMMUNG
        )

    e = einladungen.nach_code(code)
    assert (e.team_name, e.team_art) == ("Initiative Sonnenfeld", "gruppe")


def test_nach_widerruf_nennt_kein_nachweis_mehr_den_gruppennamen(db):
    einladungen, teams = _dienste(db)
    _teamlink(einladungen, team=ANLASS)
    teams.umbenennen(
        "2026",
        "Initiative Sonnenfeld Sommer 26",
        "Initiative Sonnenfeld",
        "gruppe",
        ZUSTIMMUNG,
    )
    teams.umbenennen("2026", "Initiative Sonnenfeld", "Team Winter 26", "anlass")

    with db.engine.connect() as c:
        namen = c.execute(text("SELECT neuer_name FROM team_umbenennungen")).scalars()
        assert set(namen) == {"Team Winter 26"}


def test_gemischte_teamart_an_den_links_gilt_als_gruppe(db):
    # Neu entsteht so ein Team nicht mehr (Link nach Gruppe in ein Team nach Anlass
    # gibt 422); vorhandene Daten koennen es noch so haben.
    einladungen, teams = _dienste(db)
    _teamlink(einladungen, team=ANLASS)
    zweiter = _teamlink(einladungen, team=ANLASS)
    with db.engine.begin() as c:
        c.execute(
            text(
                "UPDATE einladungen SET team_art = 'gruppe', team_zustimmung_am = :z "
                "WHERE code = :c"
            ),
            {"z": ZUSTIMMUNG, "c": zweiter},
        )

    ergebnis = teams.umbenennen(
        "2026", "Initiative Sonnenfeld Sommer 26", "Team Winter 26", "anlass"
    )

    assert ergebnis.art_vorher == "gruppe"


def test_gleichzeitige_umbenennungen_auf_denselben_namen_ergeben_ein_409(db):
    einladungen, teams = _dienste(db)
    _teamlink(einladungen, team=ANLASS)
    _teamlink(einladungen, team=Team("Team Talblick 26", "vogel", "2026"))

    def umbenennen(alt):
        try:
            teams.umbenennen("2026", alt, "Team Winter 26", "anlass")
            return "ok"
        except TeamNameVergeben:
            return "409"

    with ThreadPoolExecutor(max_workers=2) as pool:
        ergebnisse = sorted(
            pool.map(
                umbenennen, ["Initiative Sonnenfeld Sommer 26", "Team Talblick 26"]
            )
        )

    assert ergebnisse == ["409", "ok"]


def test_migration_team_umbenennen_auf_bestehender_tabelle(postgres_url):
    """Bestehende Mitgliedschaften bekommen den Merker false; zweimal ohne Wirkung."""
    with postgres.schema(postgres_url) as db:
        with db.engine.begin() as c:
            c.execute(
                text(
                    "CREATE TABLE team_mitgliedschaften (id UUID PRIMARY KEY, "
                    "team_name VARCHAR(40) NOT NULL)"
                )
            )
            c.execute(
                text(
                    "INSERT INTO team_mitgliedschaften VALUES "
                    "('00000000-0000-0000-0000-000000000001', 'Team Winter 26')"
                )
            )
        postgres.migration(db, MIGRATION_UMBENENNEN)
        postgres.migration(db, MIGRATION_UMBENENNEN)
        with db.engine.connect() as c:
            assert c.execute(
                text("SELECT umbenennung_hinweis FROM team_mitgliedschaften")
            ).scalars().all() == [False]
        assert "team_umbenennungen" in inspect(db.engine).get_table_names()


# --- Leute einladen: der Teamlink fuer Mitglieder ---------------------------------


def test_mitglied_bekommt_den_offenen_teamlink_mit_den_meisten_restplaetzen(db):
    einladungen, _ = _dienste(db)
    knapp = _teamlink(einladungen, erlaubt=3)
    weit = _teamlink(einladungen, erlaubt=10)
    _, a, _ = einladungen.beitreten(knapp, "konto-a", heute=HEUTE)
    einladungen.beitreten(weit, "konto-b", heute=HEUTE)
    einladungen.beitreten(weit, "konto-c", heute=HEUTE)
    # Links eines anderen Teams und einer anderen Saison mit mehr Plaetzen zaehlen nicht
    _teamlink(einladungen, erlaubt=500, team=Team("Anderes Team", "vogel", "2026"))
    _teamlink(einladungen, erlaubt=500, team=Team(TEAM.name, "vogel", "2025"))

    link = einladungen.teamlink_fuer_mitglied("konto-a", a.id, heute=HEUTE)

    assert link is not None
    # 8 frei gegen 2 frei: der weitere Link, nach aussen nur als Stufe
    assert link.code == weit and link.plaetze == "wenige"
    # Nur Code und Stufe, keine Zahl, keine Notiz und keine Zaehler
    assert set(vars(link)) == {"code", "plaetze"}


def test_stufe_wechselt_an_der_grenze_von_10_freien_plaetzen(db):
    einladungen, _ = _dienste(db)
    code = _teamlink(einladungen, erlaubt=11)
    _, a, _ = einladungen.beitreten(code, "konto-a", heute=HEUTE)

    # 10 frei
    assert einladungen.teamlink_fuer_mitglied("konto-a", a.id, heute=HEUTE).plaetze == (
        "viele"
    )
    einladungen.beitreten(code, "konto-b", heute=HEUTE)
    # 9 frei
    assert einladungen.teamlink_fuer_mitglied("konto-a", a.id, heute=HEUTE).plaetze == (
        "wenige"
    )


def test_teamlink_nicht_fuer_fremde_mitgliedschaft(db):
    einladungen, _ = _dienste(db)
    code = _teamlink(einladungen)
    _, a, _ = einladungen.beitreten(code, "konto-a", heute=HEUTE)

    with pytest.raises(KeinEigenesTeam):
        einladungen.teamlink_fuer_mitglied("konto-fremd", a.id, heute=HEUTE)


def test_abgeschaltet_abgelaufen_und_aufgebraucht_werden_nie_ausgeliefert(db):
    einladungen, _ = _dienste(db)
    voll = _teamlink(einladungen, erlaubt=1)
    _, a, _ = einladungen.beitreten(voll, "konto-a", heute=HEUTE)
    # aufgebraucht
    assert einladungen.teamlink_fuer_mitglied("konto-a", a.id, heute=HEUTE) is None

    abgeschaltet = einladungen.anlegen(
        "Teamlink", 50, LETZTER_TAG, heute=HEUTE, team=TEAM
    )
    einladungen.schalten(abgeschaltet.id, True)
    assert einladungen.teamlink_fuer_mitglied("konto-a", a.id, heute=HEUTE) is None

    _teamlink(einladungen)
    # abgelaufen: am Tag nach dem letzten gueltigen; am letzten Tag noch offen
    nach_ablauf = date(2027, 1, 1)
    assert (
        einladungen.teamlink_fuer_mitglied("konto-a", a.id, heute=nach_ablauf) is None
    )
    assert (
        einladungen.teamlink_fuer_mitglied("konto-a", a.id, heute=LETZTER_TAG)
        is not None
    )


def test_teamlink_zaehlt_gegen_dasselbe_kontingent(db):
    einladungen, _ = _dienste(db)
    code = _teamlink(einladungen, erlaubt=2)
    _, a, _ = einladungen.beitreten(code, "konto-a", heute=HEUTE)

    link = einladungen.teamlink_fuer_mitglied("konto-a", a.id, heute=HEUTE)
    assert link.code == code and link.plaetze == "wenige"
    einladungen.beitreten(link.code, "konto-b", heute=HEUTE)

    assert einladungen.teamlink_fuer_mitglied("konto-a", a.id, heute=HEUTE) is None
    assert _einloesungen(einladungen) == 2


def test_teamlink_auch_fuer_team_nach_gruppe(db):
    einladungen, _ = _dienste(db)
    code = _teamlink(einladungen, team=GRUPPE)
    _, a, _ = einladungen.beitreten(code, "konto-a", heute=HEUTE)

    link = einladungen.teamlink_fuer_mitglied("konto-a", a.id, heute=HEUTE)

    assert link.code == code and link.plaetze == "viele"


# --- Kein Link nach Gruppe in ein Team nach Anlass ------------------------------


def test_link_nach_gruppe_macht_kein_team_nach_anlass_zur_gruppe(db):
    """
    Ein Link nach Gruppe unter dem Namen eines Teams nach Anlass machte das Team zu
    einem nach Gruppe, ohne Pruefung "Gruppe im Namen" und ohne den Hinweis an die
    Mitglieder. Das geht nur ueber "Team umbenennen".
    """
    einladungen, teams = _dienste(db)
    anlass = _teamlink(einladungen, team=ANLASS)
    einladungen.beitreten(anlass, "konto-a", heute=HEUTE)
    gruppe = Team(
        ANLASS.name, ANLASS.motiv, ANLASS.saison, art="gruppe", zustimmung_am=ZUSTIMMUNG
    )

    with pytest.raises(AenderungUngueltig, match="Team umbenennen"):
        _teamlink(einladungen, team=gruppe)
    # Auch nicht ueber "Team setzen" an einem anderen Link
    andere = einladungen.anlegen("Ohne Team", 5, LETZTER_TAG, heute=HEUTE)
    with pytest.raises(AenderungUngueltig, match="Team umbenennen"):
        einladungen.aendern(andere.id, team=gruppe, heute=HEUTE)
    assert [e.team_art for e in einladungen.alle() if e.team] == ["anlass"]

    # Ein weiterer Link nach Anlass, ein neues Team und ein Team nach Gruppe gehen
    _teamlink(einladungen, team=ANLASS)
    _teamlink(einladungen, team=GRUPPE)
    _teamlink(einladungen, team=GRUPPE)


def test_link_nach_anlass_macht_kein_team_nach_gruppe_zum_anlass(db):
    """Die Gegenrichtung: Wer ueber einen Link nach Anlass beitritt, saehe die
    Begruessung ohne den Satz zur Zustimmung der Gruppe, landete aber in ihrem Team."""
    einladungen, _ = _dienste(db)
    gruppe = _teamlink(einladungen, team=GRUPPE)
    anlass = Team(GRUPPE.name, GRUPPE.motiv, GRUPPE.saison)

    with pytest.raises(AenderungUngueltig, match="Team umbenennen"):
        _teamlink(einladungen, team=anlass)
    # Auch nicht der eigene Link per "Team setzen"
    eigene = einladungen.nach_code(gruppe)
    with pytest.raises(AenderungUngueltig, match="Team umbenennen"):
        einladungen.aendern(eigene.id, team=anlass, heute=HEUTE)
    assert [e.team_art for e in einladungen.alle()] == ["gruppe"]


def test_link_nach_gruppe_in_anderer_saison_geht(db):
    einladungen, _ = _dienste(db)
    _teamlink(einladungen, team=ANLASS)
    andere = Team(
        ANLASS.name, ANLASS.motiv, "2025", art="gruppe", zustimmung_am=ZUSTIMMUNG
    )

    _teamlink(einladungen, team=andere)


def test_nur_mitglieder_nach_umbenennung_in_gruppe_nehmen_einen_link_nach_gruppe(db):
    """Ohne Link steht die Teamart nur am Nachweis der Umbenennung."""
    einladungen, _ = _dienste(db)
    teams = TeamService(TeamRepository(db), AN, saison=lambda: "2026", uhr=lambda: UHR)
    code = _teamlink(einladungen, team=ANLASS)
    einladungen.beitreten(code, "konto-a", heute=HEUTE)
    [e] = einladungen.alle()
    einladungen.aendern(e.id, team=None, heute=HEUTE)
    gruppe = Team(
        "Initiative Sonnenfeld", "vogel", "2026", art="gruppe", zustimmung_am=ZUSTIMMUNG
    )
    teams.umbenennen("2026", ANLASS.name, "Initiative Sonnenfeld", "gruppe", ZUSTIMMUNG)

    assert teams.bisherige_art("Initiative Sonnenfeld", "2026") == "gruppe"
    _teamlink(einladungen, team=gruppe)


def test_nur_mitglieder_ohne_link_zaehlen_als_team_nach_anlass(db):
    einladungen, teams = _dienste(db)
    anlass = _teamlink(einladungen, team=ANLASS)
    einladungen.beitreten(anlass, "konto-a", heute=HEUTE)
    [e] = einladungen.alle()
    einladungen.aendern(e.id, team=None, heute=HEUTE)

    assert teams.bisherige_art(ANLASS.name, ANLASS.saison) == "anlass"
    gruppe = Team(
        ANLASS.name, ANLASS.motiv, "2026", art="gruppe", zustimmung_am=ZUSTIMMUNG
    )
    with pytest.raises(AenderungUngueltig, match="Team umbenennen"):
        _teamlink(einladungen, team=gruppe)
    assert teams.bisherige_art("Gibt es nicht", "2026") is None


def test_letzter_link_nach_gruppe_mit_mitgliedern_bleibt(db):
    """Ohne ihn stuende die Teamart nirgends mehr; ein Link nach Anlass unter dem
    Namen ginge dann durch (Review 08.12.)."""
    einladungen, _ = _dienste(db)
    code = _teamlink(einladungen, team=GRUPPE)
    einladungen.beitreten(code, "konto-a", heute=HEUTE)
    link = einladungen.nach_code(code)

    with pytest.raises(AenderungUngueltig, match="letzte Link"):
        einladungen.aendern(link.id, team=None, heute=HEUTE)
    with pytest.raises(AenderungUngueltig, match="letzte Link"):
        einladungen.aendern(link.id, team=TEAM, heute=HEUTE)
    assert einladungen.nach_code(code).team.name == GRUPPE.name

    # Mit einem zweiten Link nach Gruppe darf der erste gehen
    _teamlink(einladungen, team=GRUPPE)
    einladungen.aendern(link.id, team=None, heute=HEUTE)
    anlass = Team(GRUPPE.name, GRUPPE.motiv, GRUPPE.saison)
    with pytest.raises(AenderungUngueltig, match="Team umbenennen"):
        _teamlink(einladungen, team=anlass)


def test_umbenennen_ohne_link_kennt_die_teamart_aus_dem_nachweis(db):
    einladungen, _ = _dienste(db)
    teams = TeamService(TeamRepository(db), AN, saison=lambda: "2026", uhr=lambda: UHR)
    code = _teamlink(einladungen, team=ANLASS)
    einladungen.beitreten(code, "konto-a", heute=HEUTE)
    [e] = einladungen.alle()
    einladungen.aendern(e.id, team=None, heute=HEUTE)
    teams.umbenennen("2026", ANLASS.name, "Initiative Sonnenfeld", "gruppe", ZUSTIMMUNG)

    # Gruppe -> Anlass unter demselben Namen: Widerruf braucht einen neutralen Namen
    with pytest.raises(NeutralerNameNoetig):
        teams.umbenennen(
            "2026", "Initiative Sonnenfeld", "Initiative Sonnenfeld", "anlass"
        )


# --- Loeschen eines nie eingeloesten Links (Jura 08.12.) ----------------------


def test_letzten_link_loeschen_nimmt_die_zaehler_des_teams_mit(db):
    einladungen, _ = _dienste(db)
    einladungen.anlegen("Erster", 5, LETZTER_TAG, heute=HEUTE, team=ANLASS)
    zweiter = einladungen.anlegen("Zweiter", 5, LETZTER_TAG, heute=HEUTE, team=ANLASS)
    _zaehler_fuellen(db, ANLASS.name)
    with db.engine.begin() as c:
        c.execute(
            text(
                "INSERT INTO team_nummern (team_name, saison, letzte_nummer) "
                "VALUES (:n, '2026', 2)"
            ),
            {"n": ANLASS.name},
        )
    erster = next(e for e in einladungen.alle() if e.notiz == "Erster")

    # Es gibt noch einen Link: Das Team bleibt mit seinen Zaehlern
    assert einladungen.loeschen(erster.id) is True
    assert _zeilen(db, "team_wochen", ANLASS.name) == 1

    # Der letzte Link, ohne Mitglieder: Das Team verschwindet samt Zaehlern
    assert einladungen.loeschen(zweiter.id) is True
    for tabelle in ("team_wochen", "team_quests", "team_stunden", "team_nummern"):
        assert _zeilen(db, tabelle, ANLASS.name) == 0


def test_link_loeschen_laesst_ein_team_mit_mitgliedern_stehen(db):
    einladungen, _ = _dienste(db)
    benutzt = _teamlink(einladungen, team=ANLASS)
    einladungen.beitreten(benutzt, "konto-a", heute=HEUTE)
    [e] = einladungen.alle()
    einladungen.aendern(e.id, team=None, heute=HEUTE)
    neu = einladungen.anlegen("Neu", 5, LETZTER_TAG, heute=HEUTE, team=ANLASS)
    _zaehler_fuellen(db, ANLASS.name)

    assert einladungen.loeschen(neu.id) is True
    assert _zeilen(db, "team_wochen", ANLASS.name) == 1
