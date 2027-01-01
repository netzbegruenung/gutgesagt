"""
Das Loeschkommando (mvp/scripts/manual/person_loeschen.sql) gegen ein echtes PostgreSQL.

Das Skript ist fuer psql geschrieben; hier laeuft es Anweisung fuer Anweisung ueber
SQLAlchemy auf einer Verbindung, ``:'uid'`` wird zum Bind-Parameter - das ist
dieselbe Ersetzung, die psql mit ``-v uid=...`` vornimmt. Datenbank und Wegwerf-Schema
kommen aus ``conftest.py`` (siehe ``postgres.py``).
"""

import asyncio
from datetime import datetime, timezone
import uuid
from datetime import date
from types import SimpleNamespace
from unittest.mock import AsyncMock, MagicMock, patch

import pytest
from sqlalchemy import text

from api.v1.einwurf import _einwuerfe_fuer_aufrufer
from infrastructure.database.models import (
    BlockierungZeile,
    EinwurfZiel,
    LoeschantragZeile,
    LoeschBestaetigungZeile,
    UpdateMailEinwilligungZeile,
    AbzeichenSichtbarkeitZeile,
    EinstellungZeile,
    OffeneTeamEinladungZeile,
    TeamMitgliedschaftZeile,
    TeamOeffentlichZeile,
    Art9EinwilligungZeile,
    Art9OhneEinwilligungZeile,
    ContentReport,
    GeseheneNutzung,
    HaeppchenGeuebtZeile,
    LoeschauftragZeile,
    MerklisteZeile,
    StartseiteSperre,
    MusterHinweisZeile,
    NutzungsbedingungenZustimmungZeile,
    PunkteEinwilligungZeile,
    RanglisteEinladungZeile,
    RanglisteEinwilligungZeile,
    SpielgefuehlZeile,
    SpickzettelZeile,
    UebungWunschZeile,
    ThemenStimmeZeile,
    UebungEinreichungZeile,
    AuswertungWiderspruchZeile,
    Einwurf,
    AusformuliertIn,
    Satz,
    SchalterInternZeile,
    SchalterWiderspruchZeile,
    SchalterVerlaufZeile,
    SchalterZeile,
    Sperre,
    UsageEvent,
    UsageTracking,
    User,
)
from repositories.einwurf_repository import EinwurfRepository
from repositories.user_repository import UserRepository
from services.anzeigename_service import AnzeigenameService
from services.beitrag_fuer_aufrufer import Aufrufer
from tests.integration import postgres

SKRIPT = postgres.REPO_WURZEL / "mvp" / "scripts" / "manual" / "person_loeschen.sql"

PERSON = "person-die-loescht"
ANDERE = "andere-person"
DRITTE = "dritte-person"

SATZ_DER_PERSON = "Waermepumpen lohnen sich auch im Altbau"
SATZ_DER_ANDEREN = "Die Foerderung macht den Unterschied"

pytestmark = pytest.mark.integration


def _anweisungen(skript: str):
    """
    Die Anweisungen des Skripts, ``:'uid'`` und ``:'pruefung'`` als Bind-Parameter.
    Ohne die psql-Zeilen am Anfang, die nur eine fehlende ``pruefung`` ersetzen.
    """
    ohne_psql = "\n".join(
        z for z in skript.splitlines() if not z.lstrip().startswith("\\")
    )
    for anweisung in postgres.anweisungen(ohne_psql):
        anweisung = anweisung.replace(":'uid'", ":uid")
        anweisung = anweisung.replace(":'pruefung'", ":pruefung")
        # Was nur psql versteht, liefe hier still falsch: andere Variablen,
        # Metakommandos.
        assert ":'" not in anweisung and "\\" not in anweisung, anweisung
        yield anweisung


@pytest.fixture
def datenbank(modell_datenbank):
    """Alle Tabellen des Modells und votes (conftest.py, ``modell_datenbank``)."""
    return modell_datenbank


def _loeschen(datenbank, uid: str = PERSON, pruefung: str = "durchgesehen") -> None:
    skript = SKRIPT.read_text(encoding="utf-8")
    with datenbank.engine.connect().execution_options(
        isolation_level="AUTOCOMMIT"
    ) as c:
        try:
            for anweisung in _anweisungen(skript):
                c.execute(text(anweisung), {"uid": uid, "pruefung": pruefung})
        except Exception:
            # Das BEGIN stammt aus dem Skript, der Treiber weiss davon nichts
            c.exec_driver_sql("ROLLBACK")
            raise


def _einwurf(session, von: str, destilled_by=None) -> uuid.UUID:
    einwurf = Einwurf(
        content="ein Fundstueck",
        submitted_by=von,
        status="in_progress" if destilled_by else "open",
        destilled_by=destilled_by,
    )
    session.add(einwurf)
    session.flush()
    return einwurf.id


def _satz(session, einwurf: uuid.UUID, von: str, satz: str) -> None:
    session.add(Satz(raw_input_id=einwurf, user_id=von, sentence=satz))


def _saetze(datenbank, einwurf: uuid.UUID):
    """Satz -> Kennung an einem Einwurf."""
    with datenbank.get_session() as s:
        return {
            d.sentence: d.user_id for d in s.query(Satz).filter_by(raw_input_id=einwurf)
        }


def _destilled_by(datenbank, einwurf: uuid.UUID):
    with datenbank.get_session() as s:
        return s.get(Einwurf, einwurf).destilled_by


def _anzeigenamen(datenbank, kennungen):
    return UserRepository(datenbank).anzeigenamen(kennungen)


def _im_fangkorb(datenbank, einwurf: uuid.UUID, aufrufer: str = ANDERE):
    """Der Einwurf, wie der Fangkorb ihn einer angemeldeten Person ausliefert."""
    zeile = EinwurfRepository(datenbank).get_by_id(einwurf, current_user=aufrufer)
    dienst = AnzeigenameService(UserRepository(datenbank))
    with patch(
        "services.beitrag_fuer_aufrufer.get_anzeigename_service", return_value=dienst
    ):
        # Der Zustand der Beitraege (#507) kommt aus dem Suchindex; hier ohne Belang.
        suchindex = MagicMock(zustaende_laden=AsyncMock(return_value={}))
        (sicht,) = asyncio.run(
            _einwuerfe_fuer_aufrufer([zeile], Aufrufer(aufrufer), suchindex)
        )
    return sicht.model_dump()


def _kennung_irgendwo(datenbank, uid: str):
    """Jede Text-Spalte jeder Tabelle im Schema, in der die Kennung noch steht."""
    with datenbank.engine.connect() as c:
        spalten = c.execute(
            text(
                "SELECT table_name, column_name FROM information_schema.columns"
                " WHERE table_schema = :schema"
                " AND data_type IN ('character varying', 'text')"
            ),
            {"schema": datenbank.schema},
        ).all()
        return [
            f"{tabelle}.{spalte}"
            for tabelle, spalte in spalten
            if c.execute(
                text(f'SELECT count(*) FROM "{tabelle}" WHERE "{spalte}" = :uid'),
                {"uid": uid},
            ).scalar()
        ]


@pytest.fixture
def einwuerfe(datenbank):
    """
    Ein fremder Einwurf, den die Person als Erste destilliert hat, daneben der Satz
    einer anderen Person; ein eigener Einwurf mit einem fremden Satz daran.
    """
    with datenbank.get_session() as s:
        fremd = _einwurf(s, von=ANDERE, destilled_by=PERSON)
        _satz(s, fremd, PERSON, SATZ_DER_PERSON)
        _satz(s, fremd, ANDERE, SATZ_DER_ANDEREN)
        eigen = _einwurf(s, von=PERSON, destilled_by=ANDERE)
        _satz(s, eigen, ANDERE, "Ein Satz an einem Einwurf der Person")
        s.add(User(user_id=PERSON, anzeigename="Anna B."))
        s.add(User(user_id=ANDERE, anzeigename="Ben C."))
    return SimpleNamespace(fremd=fremd, eigen=eigen)


class TestSaetzeAnFremdenEinwuerfen:
    def test_satz_bleibt_ohne_kennung_der_person(self, datenbank, einwuerfe):
        _loeschen(datenbank)

        saetze = _saetze(datenbank, einwuerfe.fremd)
        assert set(saetze) == {SATZ_DER_PERSON, SATZ_DER_ANDEREN}
        assert PERSON not in saetze.values()
        assert saetze[SATZ_DER_ANDEREN] == ANDERE

    def test_fangkorb_zeigt_ehemalige_person(self, datenbank, einwuerfe):
        _loeschen(datenbank)

        einwurf = _im_fangkorb(datenbank, einwuerfe.fremd)
        namen = {d["sentence"]: d["user_name"] for d in einwurf["drafts"]}
        assert namen == {
            SATZ_DER_PERSON: "ehemalige Person",
            SATZ_DER_ANDEREN: "Ben C.",
        }
        assert einwurf["own_draft"] == SATZ_DER_ANDEREN

    def test_destillierer_ist_der_platzhalter_des_satzes(self, datenbank, einwuerfe):
        _loeschen(datenbank)

        destilled_by = _destilled_by(datenbank, einwuerfe.fremd)
        assert destilled_by != PERSON
        assert destilled_by == _saetze(datenbank, einwuerfe.fremd)[SATZ_DER_PERSON]

    def test_destillierer_ohne_eigenen_satz_wird_ersetzt(self, datenbank):
        """Wer den ersten Satz spaeter geleert hat, bleibt trotzdem Destillierer."""
        with datenbank.get_session() as s:
            einwurf = _einwurf(s, von=ANDERE, destilled_by=PERSON)
            _satz(s, einwurf, ANDERE, "Nur noch dieser Satz steht da")

        _loeschen(datenbank)

        destilled_by = _destilled_by(datenbank, einwurf)
        assert destilled_by.startswith("ehemalige-person-")
        # Kein Codepfad zeigt einen Namen zu destilled_by, also keine Zeile in users.
        assert _anzeigenamen(datenbank, [destilled_by]) == {}

    def test_zwei_geloeschte_personen_am_selben_einwurf(self, datenbank, einwuerfe):
        """Der eindeutige Index (Einwurf, Person) laesst keinen gemeinsamen Platzhalter zu."""
        with datenbank.get_session() as s:
            _satz(s, einwuerfe.fremd, DRITTE, "Ein dritter Satz")

        _loeschen(datenbank, PERSON)
        _loeschen(datenbank, DRITTE)

        saetze = _saetze(datenbank, einwuerfe.fremd)
        assert len(saetze) == 3
        assert PERSON not in saetze.values() and DRITTE not in saetze.values()
        ersatz = {saetze[SATZ_DER_PERSON], saetze["Ein dritter Satz"]}
        assert len(ersatz) == 2
        assert set(_anzeigenamen(datenbank, ersatz).values()) == {"ehemalige Person"}

    def test_platzhalter_am_geloeschten_einwurf_verschwindet(self, datenbank):
        """Loescht spaeter der Einwerfer, geht mit dem Satz auch sein Platzhalter."""
        with datenbank.get_session() as s:
            einwurf = _einwurf(s, von=ANDERE, destilled_by=PERSON)
            _satz(s, einwurf, PERSON, SATZ_DER_PERSON)
        _loeschen(datenbank, PERSON)
        platzhalter = _saetze(datenbank, einwurf)[SATZ_DER_PERSON]

        _loeschen(datenbank, ANDERE)

        assert _anzeigenamen(datenbank, [platzhalter]) == {}


@pytest.fixture
def spuren(datenbank, einwuerfe):
    """
    Was sonst an der Kennung haengt: Stimme, Meldung samt Sitzung und deren
    Nutzung, eine bearbeitete Meldung, eine Verknuepfung auf den Satz der Person.
    """
    beitrag = uuid.uuid4()
    with datenbank.get_session() as s:
        s.execute(
            text(
                "INSERT INTO votes (user_id, content_id, vote_type)"
                " VALUES (:uid, :beitrag, 'like')"
            ),
            {"uid": PERSON, "beitrag": beitrag},
        )
        s.add(GeseheneNutzung(user_id=PERSON, nutzung=3))
        s.add(
            Art9EinwilligungZeile(
                user_id=PERSON,
                wortlaut="2026-11-05",
                eingewilligt_am=datetime.now(timezone.utc),
            )
        )
        # "Ohne Einwilligung weiter" am Konto (B2): geht mit dem Konto.
        s.add(
            Art9OhneEinwilligungZeile(
                user_id=PERSON,
                wortlaut="2026-11-13",
                entschieden_am=datetime.now(timezone.utc),
            )
        )
        # Satz-Feed: ein Admin hat den Satz der Person aus dem Feed genommen.
        s.add(
            StartseiteSperre(
                raw_input_id=einwuerfe.fremd, user_id=PERSON, grund="rechtswidrig"
            )
        )
        # Ein gemerkter Beitrag (#758).
        s.add(
            MerklisteZeile(
                user_id=PERSON,
                content_id=beitrag,
                gemerkt_am=datetime.now(timezone.utc),
            )
        )
        s.add(
            AbzeichenSichtbarkeitZeile(
                user_id=PERSON,
                zeigen=True,
                wortlaut="2026-11-09",
                beantwortet_am=datetime.now(timezone.utc),
            )
        )
        # Die Einwilligung "Punkte und Meilensteine" (#351).
        s.add(
            PunkteEinwilligungZeile(
                user_id=PERSON,
                eingewilligt=True,
                wortlaut="2026-11-13",
                beantwortet_am=datetime.now(timezone.utc),
            )
        )
        # Die Einwilligung zur Rangliste (#793).
        s.add(
            RanglisteEinwilligungZeile(
                user_id=PERSON,
                teilnehmen=True,
                mit_anzeigename=False,
                wortlaut="rangliste-2026-11-25",
                beantwortet_am=datetime.now(timezone.utc),
            )
        )
        # Die Einladungskarte zur Rangliste wurde gezeigt (10.12.2026).
        s.add(RanglisteEinladungZeile(user_id=PERSON, saison="saison-1"))
        # Das Spielgefuehl (domain/spielgefuehl.py).
        s.add(
            SpielgefuehlZeile(
                user_id=PERSON,
                stufe="rangliste",
                mit_anzeigename=False,
                wortlaut="spielgefuehl-2026-11-26",
                beantwortet_am=datetime.now(timezone.utc),
                ranglistenname="Kluge Eule 11",
            )
        )
        # Ein geuebtes Kontern-Haeppchen (#931).
        s.add(
            HaeppchenGeuebtZeile(
                user_id=PERSON, woche=date(2026, 11, 23), art="antworten", punkte=15
            )
        )
        # Eine Regel im Spickzettel im Konto (spickzettel_konto).
        s.add(
            SpickzettelZeile(
                user_id=PERSON,
                woche=date(2026, 11, 23),
                art="antworten",
                tag=date(2026, 11, 25),
            )
        )
        # Die Stimme "Das will ich".
        s.add(UebungWunschZeile(user_id=PERSON, angelegt_am=date(2026, 12, 22)))
        # Eine Themenwahl ("Themen gemeinsam zuordnen").
        s.add(
            ThemenStimmeZeile(
                user_id=PERSON,
                statement_id=uuid.uuid4(),
                themen=["klima"],
                erste_themen=["klima"],
                blind=True,
                tag=date(2026, 12, 23),
            )
        )
        # Eine eigene Uebung und eine fremde, ueber die die Person entschieden hat.
        for kennung, wer, entschieden_von in (
            ("eigene", PERSON, None),
            ("fremde", "andere-person", PERSON),
        ):
            s.add(
                UebungEinreichungZeile(
                    id=kennung,
                    user_id=wer,
                    art="antworten",
                    inhalt={},
                    status="offen",
                    eingereicht_am=datetime(2026, 12, 23, tzinfo=timezone.utc),
                    entschieden_von=entschieden_von,
                )
            )
        # Ein Widerspruch gegen die Admin-Auswertung (Art. 21 Abs. 6, #1019).
        s.add(AuswertungWiderspruchZeile(user_id=PERSON, seit=date(2026, 12, 13)))
        # Die Einwilligung "Neuigkeiten per Mail" (Update-Mail) samt Nachweis.
        s.add(
            UpdateMailEinwilligungZeile(
                user_id=PERSON,
                eingewilligt=True,
                wortlaut="update-mail-2026-12-09",
                beantwortet_am=datetime.now(timezone.utc),
                weg="app",
                email_bestaetigt=True,
            )
        )
        # Blockieren: die Person blockiert jemanden, und jemand blockiert sie.
        for wer, wen in ((PERSON, ANDERE), (ANDERE, PERSON)):
            s.add(
                BlockierungZeile(
                    id=uuid.uuid4(),
                    user_id=wer,
                    blockiert=wen,
                    angelegt_am=datetime.now(timezone.utc),
                )
            )
        # Ein Loeschantrag aus der App (Konto loeschen).
        s.add(
            LoeschantragZeile(
                user_id=PERSON,
                beantragt_am=datetime.now(timezone.utc),
                frist=datetime.now(timezone.utc),
            )
        )
        # Die bestaetigte Auswahl beim Loeschablauf.
        s.add(
            LoeschBestaetigungZeile(
                user_id=PERSON, anlass="widerruf", geloescht=1, behalten=2
            )
        )
        # Die Zustimmung zu den Nutzungsbedingungen in der App.
        s.add(
            NutzungsbedingungenZustimmungZeile(
                user_id=PERSON,
                stand="2026-11-19",
                zugestimmt_am=datetime.now(timezone.utc),
            )
        )
        # Teams: eine Mitgliedschaft mit Einwilligung, die Einwilligung "Team
        # oeffentlich am Namen zeigen" und eine Admin-Einstellung der Person. Die
        # Mitgliedschaft traegt absichtlich die fruehere Kennung team-2026-11-25: Eine
        # bestehende Mitgliedschaft damit muss weiter mit dem Konto geloescht werden.
        s.add(
            TeamMitgliedschaftZeile(
                konto_kennung=PERSON,
                team_name="BDK 26 Berlin",
                team_motiv="vogel",
                saison="2026",
                nummer=1,
                eingetreten_am=date(2026, 11, 25),
                einwilligung_kennung="team-2026-11-25",
                einwilligung_zeitpunkt=datetime.now(timezone.utc),
            )
        )
        s.add(
            TeamOeffentlichZeile(
                konto_kennung=PERSON,
                zeigen=True,
                einwilligung_kennung="team-oeffentlich-2026-11-25",
                beantwortet_am=datetime.now(timezone.utc),
            )
        )
        s.add(
            OffeneTeamEinladungZeile(
                konto_kennung=PERSON, code="Code123", gueltig_bis=date(2026, 12, 9)
            )
        )
        s.add(
            EinstellungZeile(
                name="aktuelle_saison",
                wert="2026",
                geaendert_am=datetime.now(timezone.utc),
                geaendert_von=PERSON,
            )
        )
        # Ein Loeschauftrag nach einem Widerruf (DSFA R9b).
        s.add(
            LoeschauftragZeile(
                user_id=PERSON,
                angelegt_am=datetime.now(timezone.utc),
                frist=datetime.now(timezone.utc),
            )
        )
        # Muster-Hinweise (#352): einer mit der Person, einer ohne sie.
        for a, b in [(ANDERE, PERSON), (ANDERE, DRITTE)]:
            s.add(
                MusterHinweisZeile(
                    konto_a=a,
                    konto_b=b,
                    tage=1,
                    erster_tag=date(2026, 10, 26),
                    letzter_tag=date(2026, 10, 26),
                )
            )
        s.add(UsageTracking(content_id=beitrag))
        s.flush()
        s.add(UsageEvent(content_id=beitrag, session_id="sitzung-der-person"))
        s.add(UsageEvent(content_id=beitrag, session_id="sitzung-anderer"))
        s.add(
            ContentReport(
                content_id=beitrag,
                content_type="commentary",
                reported_by_user_id=PERSON,
                reported_by_session_id="sitzung-der-person",
                reason="spam",
            )
        )
        bearbeitet = ContentReport(
            content_id=beitrag,
            content_type="commentary",
            reported_by_user_id=ANDERE,
            reason="spam",
            reviewed_by=PERSON,
        )
        s.add(bearbeitet)
        satz = (
            s.query(Satz).filter_by(raw_input_id=einwuerfe.fremd, user_id=PERSON).one()
        )
        link = AusformuliertIn(
            raw_input_id=einwuerfe.fremd,
            content_id=beitrag,
            created_by=PERSON,
            draft_id=satz.id,
        )
        s.add(link)
        # Fundstueck-Feature: ein angehaengter Fund am fremden Einwurf; bleibt ohne Kennung.
        s.add(
            EinwurfZiel(
                raw_input_id=einwuerfe.fremd,
                art="herkunft",
                ziel_id=uuid.uuid4(),
                created_by=PERSON,
            )
        )
        # Eine Sperre am Beitrag der Person mit ihrem Widerspruch, eine von ihr
        # gesperrte und geprueft (#448).
        eigene_sperre = Sperre(
            content_id=uuid.uuid4(),
            sperrgrund="unterstellung",
            begruendung="Unterstellt Bosheit.",
            gesperrt_von=ANDERE,
            autor=PERSON,
            widerspruch="Das ist belegt.",
        )
        fremde_sperre = Sperre(
            content_id=beitrag,
            sperrgrund="ohne_bezug",
            begruendung="Werbung",
            gesperrt_von=PERSON,
            autor=ANDERE,
            geprueft_von=PERSON,
        )
        s.add_all([eigene_sperre, fremde_sperre])
        # Ein Schalter, den die Person als Admin gesetzt hat, samt Verlauf (#708).
        s.add(
            SchalterZeile(
                name="punkte",
                an=True,
                geaendert_am=datetime.now(timezone.utc),
                geaendert_von=PERSON,
            )
        )
        s.add(
            SchalterVerlaufZeile(
                name="punkte",
                an=True,
                geaendert_am=datetime.now(timezone.utc),
                geaendert_von=PERSON,
            )
        )
        # intern-Liste (Anteils-Schalter): die Person steht darauf und hat als Admin
        # eine andere eingetragen.
        s.add_all(
            [
                SchalterInternZeile(
                    kennung=PERSON,
                    eingetragen_am=datetime.now(timezone.utc),
                    eingetragen_von=ANDERE,
                ),
                SchalterInternZeile(
                    kennung=ANDERE,
                    eingetragen_am=datetime.now(timezone.utc),
                    eingetragen_von=PERSON,
                ),
                # Widerspruchsliste (Art. 21): ebenso
                SchalterWiderspruchZeile(
                    kennung=PERSON,
                    eingegangen_am=date(2026, 12, 20),
                    eingetragen_am=datetime.now(timezone.utc),
                    eingetragen_von=ANDERE,
                ),
                SchalterWiderspruchZeile(
                    kennung=ANDERE,
                    eingegangen_am=date(2026, 12, 20),
                    eingetragen_am=datetime.now(timezone.utc),
                    eingetragen_von=PERSON,
                ),
            ]
        )
        s.flush()
        return SimpleNamespace(
            bearbeitet=bearbeitet.id,
            link=link.id,
            satz=satz.id,
            eigene_sperre=eigene_sperre.id,
            fremde_sperre=fremde_sperre.id,
        )


class TestLoeschkommando:
    def test_keine_kennung_mehr_in_postgresql(self, datenbank, spuren):
        _loeschen(datenbank)

        assert _kennung_irgendwo(datenbank, PERSON) == []

    def test_loeschantrag_bleibt_als_nachweis_ohne_kennung(self, datenbank, spuren):
        """Jura 10.12.2026: jeder Antrag mit Datum nachvollziehbar."""
        _loeschen(datenbank)
        _loeschen(datenbank)

        with datenbank.get_session() as s:
            [nachweis] = [
                (z.user_id, z.erledigt_am, z.beantragt_am)
                for z in s.query(LoeschantragZeile).all()
            ]
        user_id, erledigt_am, beantragt_am = nachweis
        assert user_id is None
        assert erledigt_am is not None
        assert (beantragt_am.hour, beantragt_am.minute) == (0, 0)

    def test_fremdes_bleibt_ohne_kennung(self, datenbank, spuren):
        _loeschen(datenbank)

        with datenbank.get_session() as s:
            meldungen = s.query(ContentReport).all()
            assert [(m.id, m.reviewed_by) for m in meldungen] == [
                (spuren.bearbeitet, None)
            ]
            link = s.get(AusformuliertIn, spuren.link)
            assert (link.created_by, link.draft_id) == (None, spuren.satz)
            assert s.get(Satz, spuren.satz).sentence == SATZ_DER_PERSON

    def test_muster_hinweise_ohne_die_person_bleiben(self, datenbank, spuren):
        _loeschen(datenbank)

        with datenbank.get_session() as s:
            assert [(h.konto_a, h.konto_b) for h in s.query(MusterHinweisZeile)] == [
                (ANDERE, DRITTE)
            ]

    def test_sperren_bleiben_ohne_kennung_und_ohne_widerspruch(self, datenbank, spuren):
        _loeschen(datenbank)

        with datenbank.get_session() as s:
            eigene = s.get(Sperre, spuren.eigene_sperre)
            assert (eigene.autor, eigene.widerspruch) == (None, None)
            assert eigene.gesperrt_von == ANDERE
            assert eigene.begruendung == "Unterstellt Bosheit."
            fremde = s.get(Sperre, spuren.fremde_sperre)
            assert (fremde.gesperrt_von, fremde.geprueft_von) == (None, None)
            assert fremde.autor == ANDERE

    def test_schalter_bleiben_ohne_kennung_des_admins(self, datenbank, spuren):
        _loeschen(datenbank)

        with datenbank.get_session() as s:
            stand = s.get(SchalterZeile, "punkte")
            assert (stand.an, stand.geaendert_von) == (True, None)
            verlauf = s.query(SchalterVerlaufZeile).all()
            assert [(v.an, v.geaendert_von) for v in verlauf] == [(True, None)]

    def test_intern_liste_ohne_die_person(self, datenbank, spuren):
        _loeschen(datenbank)

        with datenbank.get_session() as s:
            zeilen = s.query(SchalterInternZeile).all()
            assert [(z.kennung, z.eingetragen_von) for z in zeilen] == [(ANDERE, None)]

    def test_widerspruchsliste_ohne_die_person(self, datenbank, spuren):
        _loeschen(datenbank)

        with datenbank.get_session() as s:
            zeilen = s.query(SchalterWiderspruchZeile).all()
            assert [(z.kennung, z.eingetragen_von) for z in zeilen] == [(ANDERE, None)]

    def test_nutzung_der_sitzung_weg(self, datenbank, spuren):
        _loeschen(datenbank)

        with datenbank.get_session() as s:
            sitzungen = [e.session_id for e in s.query(UsageEvent)]
        assert sitzungen == ["sitzung-anderer"]

    def test_eigene_einwuerfe_samt_saetzen_weg(self, datenbank, einwuerfe):
        _loeschen(datenbank)

        assert EinwurfRepository(datenbank).get_by_id(einwuerfe.eigen) is None
        assert _saetze(datenbank, einwuerfe.eigen) == {}

    def test_zweiter_lauf_aendert_nichts(self, datenbank, einwuerfe):
        _loeschen(datenbank)
        vorher = _saetze(datenbank, einwuerfe.fremd)

        _loeschen(datenbank)

        assert _saetze(datenbank, einwuerfe.fremd) == vorher
