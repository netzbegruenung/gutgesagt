import os
import logging
import re
from pathlib import Path
from pydantic_settings import BaseSettings
from pydantic import AliasChoices, Field, field_validator
from typing import Literal, Optional, Tuple

from domain.level import schwellen_lesen
from dotenv import load_dotenv

# Set up logger for module
logger = logging.getLogger(__name__)

# Load .env file if it exists (for local development)
env_file = Path(__file__).parent.parent.parent / ".env"
if env_file.exists():
    load_dotenv(env_file)
    logger.debug(f"Loaded environment from {env_file}")

# Das Einbettungsmodell. Die Aehnlichkeitsschwellen in Settings sind dafuer gemessen;
# das Dockerfile laedt es beim Bauen vor und muss mitgezogen werden.
EMBEDDING_MODELL = "intfloat/multilingual-e5-base"
# Name seines Vektors in der Qdrant-Collection (Named Vector, #395): weitere Modelle
# bekommen daneben einen eigenen Namen, statt die Collection zu ersetzen.
EMBEDDING_VEKTOR = "e5_base"
# Naehe im Netz (domain/netz_naehe.py, GLOSSARY "Naehe"). Kosinus von e5 liegt fast nie
# unter 0,7: Je Paarart wird die Spanne (unten: etwa das 10-%-Quantil zweier beliebiger
# Knoten, oben: fast gleich) auf 0..1 gestreckt. Aussagen sind mit "query: " eingebettet,
# Beitraege mit "passage: " (encoding_fuer), darum liegen die Werte je Art anders.
# Gemessen 09.12.2026 an den Seed-Daten (unten 10-%-Quantil, oben etwas ueber dem 99-%-Quantil,
# damit Antworten auf dieselbe Aussage nicht alle bei 1 landen); haengt am Modell und
# muss mit ihm neu gemessen werden.
NAEHE_KOSINUS_SPANNE = {
    # Schluessel: wie viele der beiden Knoten Aussagen sind (2, 1 oder 0)
    2: (0.76, 0.92),
    1: (0.75, 0.89),
    0: (0.78, 0.93),
}
# Gewichte der Bestandteile; fehlt einer (kein Vektor, keine Themen), zaehlt der andere allein.
NAEHE_GEWICHT_KOSINUS = 0.7
NAEHE_GEWICHT_THEMEN = 0.3
# Zuschlag fuer eine direkte Verknuepfung (antwort, variante), hoechstens bis 1.
NAEHE_BONUS_DIREKT = 0.25
# Starke Paare zwischen Nachbarn: ab dieser Naehe, hoechstens so viele, die staerksten zuerst.
NAEHE_PAAR_AB = 0.6
NAEHE_PAARE_HOECHSTENS = 12
# Das NLI-Modell der NLI-Stufe (#387, services/dieselbe_behauptung): mehrsprachiger
# Cross-Encoder mit XNLI-Training, MIT-Lizenz, nur fp32. Die Schwellen nli_* in Settings
# sind dafuer gemessen (tests/regression/MESSSET.md); das Dockerfile laedt es vor.
NLI_MODELL = "MoritzLaurer/mDeBERTa-v3-base-xnli-multilingual-nli-2mil7"
# Der Bestaetiger (nli_bestaetiger in Settings): zweites NLI-Modell, MIT-Lizenz (Model
# Card), fp32, rund 2,2 GB RAM. Tokenizer aus dem Basismodell (gleiches Vokabular, aber
# als schneller Tokenizer, ohne sentencepiece). Das Dockerfile laedt beide vor.
NLI_BESTAETIGER_MODELL = "joeddav/xlm-roberta-large-xnli"
NLI_BESTAETIGER_TOKENIZER = "FacebookAI/xlm-roberta-large"
# aus: nur die Einbettung entscheidet (Regel vor #387). schatten: Die Einbettung
# entscheidet, die NLI-Stufe urteilt im Hintergrund mit und wird nur gezaehlt.
# an: Die NLI-Stufe entscheidet ueber dieselbe Aussage.
NliModus = Literal["aus", "schatten", "an"]

# Wie der Mailversand mit dem SMTP-Server spricht (infrastructure/mail/versand.py).
# Nur verschluesselt: Adresse und Text der Mail gehen nie lesbar ueber das Netz.
SmtpVerschluesselung = Literal["starttls", "ssl"]


class Settings(BaseSettings):

    # Qdrant configuration
    qdrant_url: str = "http://localhost:6333"
    qdrant_collection: str = "content_collection"

    # Threads, die Torch fuer Einbettungen nutzt (#480). Ohne Angabe so viele wie
    # Kerne sichtbar sind. Auf einem ausgelasteten Host bremsen sich viele Threads
    # gegenseitig aus; in #478 dauerte eine kurze Einbettung mit 8 Threads Sekunden,
    # mit 2 Zehntelsekunden. Gilt fuer den ganzen Prozess.
    embedding_threads: Optional[int] = Field(default=None, ge=1)

    # Application database configuration (PostgreSQL for usage tracking, votes, etc.)
    app_database_url: str = (
        "postgresql+psycopg2://app_user:changeme@localhost:5433/gutgesagt_app"
    )

    def _get_project_root(self) -> str:
        """Get the project root directory path."""
        config_file_dir = os.path.dirname(os.path.abspath(__file__))
        # Go up from core -> app -> semantic-search-service -> backend -> mvp
        return os.path.abspath(os.path.join(config_file_dir, "..", "..", "..", ".."))

    def __init__(self, **kwargs):
        super().__init__(**kwargs)
        # Trim any whitespace from the qdrant_url
        if self.qdrant_url:
            self.qdrant_url = self.qdrant_url.strip()

        # Set up paths based on environment (Docker vs Local)
        if os.getenv("DOCKER_CONTAINER") == "true":
            # Running in Docker - paths MUST be provided via environment variables
            if not self.data_path:
                self.data_path = os.getenv(
                    "SEMANTIC_SEARCH_DATA_PATH", "/data/seed/v1.0"
                )
            if not self.metadata_path:
                self.metadata_path = os.getenv(
                    "SEMANTIC_SEARCH_METADATA_PATH", "/metadata"
                )
            if not self.migrations_path:
                self.migrations_path = "/migrations"
        else:
            # Running locally - use relative paths from project root
            project_root = self._get_project_root()
            if not self.data_path:
                self.data_path = os.path.join(project_root, "data", "seed", "v1.0")
            if not self.metadata_path:
                self.metadata_path = os.path.join(project_root, "temp_data", "metadata")
            if not self.migrations_path:
                self.migrations_path = os.path.join(
                    project_root, "backend", "postgres-app", "migrations"
                )

        # Legacy compatibility - will be removed in future version
        self.initial_data_path = self.data_path
        self.index_initial_data_path = os.path.join(self.data_path, "index_data")

        # Validate paths at startup
        self._validate_paths()

        # Log configuration
        logger = logging.getLogger(__name__)
        logger.debug(f"Data path: {self.data_path}")
        logger.debug(f"Metadata path: {self.metadata_path}")

    initial_data_author: str = "Gut gesagt Team"

    # Logging configuration
    log_level: str = "INFO"
    log_file: Optional[str] = None

    def get_logging_config(self):
        """Get logging configuration object."""
        from core.logging import LoggingConfig
        import os

        # Show logger names only if explicitly requested
        show_names = (
            os.getenv("SEMANTIC_SEARCH_SHOW_LOGGER_NAMES", "").lower() == "true"
        )

        return LoggingConfig(
            level=self.log_level, file_path=self.log_file, show_logger_name=show_names
        )

    # Business logic configuration

    # Dublettenpruefung. Die Schwellen gelten nur fuer EMBEDDING_MODELL - bei einem
    # Modellwechsel neu messen (tests/regression/test_aehnlichkeit_messset.py).
    # Normalisiert gleicher Text zaehlt immer als dasselbe, unabhaengig vom Score
    # (utils/text_normalisierung.py).
    #
    # Aussage still wiederverwenden: query/query-Einbettung, >= Schwelle.
    # Modell: intfloat/multilingual-e5-base. Gesetzt an 77 Paaren (hoechster
    # D-Wert 0,969), in Stufe 2 mit echten Formularentscheidungen ueberpruefen.
    # Das Messset mit Paar-Labels (tests/regression/MESSSET.md) zeigt: Verneinungen,
    # Gegenteile und Fragen liegen auch ueber 0,98 - das faengt erst #387 ab.
    # Inhaltlich aehnliche Aussagen werden nicht still uebernommen, sondern im
    # Formular vorgeschlagen (aussage_vorschlag_schwelle).
    statement_similarity_threshold: float = 0.98
    # NLI-Stufe (#387): zweite Stufe der Pruefung auf dieselbe Aussage. Gilt in
    # StatementService fuer alle Wege (Formular, Suche, Seeding). Ohne verfuegbares
    # Modell gilt die Schwelle oben. Gemessen am Messset (tests/regression/MESSSET.md,
    # Abschnitt NLI-Stufe): tau und kappa am Train-Teil, Ergebnis am Test-Teil.
    # Standard an wie auf Test und Produktion seit 09.11.2026 (#575); der naechtliche
    # Lauf misst damit (tests/regression/SUCHTESTSET.md).
    dieselbe_aussage_nli: NliModus = "an"
    # Kandidaten: Vektortreffer ab dieser query/query-Aehnlichkeit, hoechstens so viele.
    # Das niedrigste gleich-Paar der Aussagen liegt bei 0,887.
    nli_kandidaten_ab: float = Field(default=0.85, ge=0.0, le=1.0)
    nli_kandidaten_hoechstens: int = Field(default=5, ge=1, le=10)
    # tau: beide Richtungen folgern mindestens so sicher. kappa: keine Richtung
    # widerspricht mit dieser Wahrscheinlichkeit oder mehr.
    nli_folgerung_ab: float = Field(default=0.95, ge=0.0, le=1.0)
    nli_widerspruch_unter: float = Field(default=0.05, ge=0.0, le=1.0)
    # Bestaetiger: Ein Kandidat wird auch dann dieselbe Aussage, wenn das zweite Modell
    # (NLI_BESTAETIGER_MODELL) mit tau und kappa dieselbe Behauptung sieht und das erste
    # nicht widerspricht (kappa) und beidseitig mindestens nli_bestaetiger_veto_ab
    # folgert (regel.bestaetigt). Gerechnet wird nur in diesem Band. Aus, solange die
    # Ziel-VM die rund 2,2 GB zusaetzlich nicht nachweislich hat; wirkt nur, wenn die
    # NLI-Stufe nicht aus ist. Gemessen in tests/regression/MESSSET.md und SUCHTESTSET.md.
    nli_bestaetiger: bool = False
    nli_bestaetiger_veto_ab: float = Field(default=0.1, ge=0.0, le=1.0)
    # CPU-Threads: wie die Einbettung (embedding_threads); torch.set_num_threads gilt
    # prozessweit, ein eigener Wert fuer das NLI-Modell braeche die Einbettung.
    # Kommentar-Dublette: passage/passage-Einbettung, >= Schwelle.
    # Modell: intfloat/multilingual-e5-base. Umformulierungen hoechstens 0,972,
    # trivial abweichende Kopien und Kopien mit angehaengter Herkunft ab 0,996, andere
    # Kommentare zur selben Aussage hoechstens 0,899. Nur klein geschrieben erreicht
    # 0,955 - das faengt die Normalform. Der Abstand der Umformulierungen zur Schwelle
    # (0,003) ist kleiner als die Toleranz des Messsets in tests/regression (0,005):
    # Wer Schwelle oder Modell aendert, misst die Kommentar-Paare neu.
    commentary_similarity_threshold: float = 0.975
    # Hintergrundinfo-Dublette: dieselbe Einbettung und Schwelle wie beim Kommentar.
    # Gemessen an Hintergrundinfo-Paaren (Zahlen in tests/regression/MESSSET.md):
    # Derselbe Text mit anderer Zahl liegt darueber und gilt als Dublette,
    # Umformulierungen zum Teil darunter. Die Schwelle trennt das nicht; siehe #387.
    generic_text_similarity_threshold: float = 0.975
    # Stimmenverfall bei geaendertem Text (#636): Stimmen verfallen, wenn die
    # passage/passage-Aehnlichkeit von altem und neuem Text darunter liegt
    # (fassung.gleicher_text). Nutzt nur die Einbettung, kein NLI-Modell; wirkt (seit dem
    # Schalter-Umbau ohne Schalter) wie der Titel-Fall nur mit dieselbe_aussage_nli = an.
    # Gemessen am Messset "Geaenderter Text" (tests/regression/MESSSET.md): Korrekturen,
    # Ergaenzungen, Kuerzungen, Links und Umformulierungen ab 0,915, ganz andere Texte
    # hoechstens 0,840. Ein ausgetauschter Text zum selben Thema kann darueber liegen
    # (verwandte Kommentare 0,817-0,899, oben) und behaelt dann die Stimmen.
    text_verfall_aehnlichkeit_unter: float = Field(default=0.88, ge=0.0, le=1.0)
    # Vorschlaege im Feld "Antwort auf" (#387, frueher Konstante im Frontend):
    # Aussagen ab dieser query/query-Aehnlichkeit. Gemessen fuer EMBEDDING_MODELL
    # (passende Aussagen 0,892-0,940). Widerspricht eine Aussage dem Getippten in einer
    # Richtung mindestens so wahrscheinlich, schlaegt das Feld sie nicht vor. Der Filter
    # wirkt schon im Schattenbetrieb (#387: zuerst als Filter der Vorschlaege), nur bei
    # dieselbe_aussage_nli = aus nicht.
    aussage_vorschlag_schwelle: float = Field(default=0.885, ge=0.0, le=1.0)
    aussage_vorschlag_widerspruch_ab: float = Field(default=0.5, ge=0.0, le=1.0)
    default_search_limit: int = 10
    max_reply_suggestions: int = 50
    statement_search_limit: int = 5
    min_reply_suggestions_for_search: int = 1

    # Konten im Realm von Gut gesagt anlegen, wenn jemand eine Einladung einloest (#429).
    # Ohne URL, Client und Secret lassen sich Einladungen nur verwalten, nicht einloesen.
    # Einrichten: docs/KEYCLOAK_REALM.md. keycloak_url ist die Basis ohne /realms/...
    keycloak_url: Optional[str] = None
    keycloak_realm: str = "gutgesagt"
    keycloak_admin_client_id: Optional[str] = None
    keycloak_admin_client_secret: Optional[str] = None
    # Wohin der Link in der Mail "Passwort festlegen" danach fuehrt: Client der App und
    # ihre Adresse; der Link zeigt auf <app_url>/einladung/anmelden, die Seite startet
    # gleich die Anmeldung (ANMELDEN_PFAD in infrastructure/keycloak_konten.py). Ohne
    # beide endet er auf der Kontoseite von Keycloak.
    keycloak_app_client_id: Optional[str] = None
    app_url: Optional[str] = None

    # Mailversand an meldende Personen (#493): Eingangsbestaetigung und Entscheidung
    # nach Art. 16 Abs. 4 und 5 DSA (infrastructure/mail/versand.py). Ohne Host und
    # Absender geht keine Mail hinaus; die Entscheidung teilt dann ein Admin per Hand
    # mit. Einrichten: docs/DEPLOYMENT.md, "Mail".
    smtp_host: Optional[str] = None
    smtp_port: int = Field(default=587, ge=1, le=65535)
    smtp_benutzer: Optional[str] = None
    smtp_passwort: Optional[str] = None
    # starttls (Port 587) oder ssl (Port 465); unverschluesselt verschickt der Dienst nicht
    smtp_verschluesselung: SmtpVerschluesselung = "starttls"
    mail_absender: Optional[str] = None
    # Wohin Antworten gehen; ohne Angabe an den Absender. Die Mail der Entscheidung
    # nennt die Antwort als Weg, gegen sie vorzugehen: keine Adresse, die nichts annimmt.
    mail_antwort_an: Optional[str] = None
    # Update-Mail (domain/update_mail.py, Schalter update_mail): Schluessel der
    # Abmelde-Tokens (mindestens 32 Zeichen; wer ihn wechselt, macht die Abmeldelinks
    # verschickter Mails ungueltig) und die Anschrift des Vereins fuer den Fuss, Zeilen
    # durch "|" getrennt (wie im Impressum). Fehlt eins, verschickt die Admin-Seite nichts.
    update_mail_geheimnis: Optional[str] = None
    update_mail_anschrift: Optional[str] = None

    # Admin users (comma-separated list)
    admin_users: str = ""

    def is_admin_user(self, user_id: Optional[str]) -> bool:
        """Check if a user is an admin.

        Args:
            user_id: User identifier to check

        Returns:
            True if user is admin, False otherwise
        """
        if not user_id or not self.admin_users:
            return False
        admin_list = [u.strip() for u in self.admin_users.split(",") if u.strip()]
        return user_id in admin_list

    # Startkonten (GLOSSARY.md "Startkonto", #352): Kennungen von Beta-Zugaengen,
    # unter denen das Gruendungsteam den Startbestand schreibt, kommagetrennt wie
    # admin_users. Ein Startkonto vergibt keine Nutzung und keine Stimmen, die andere
    # sehen oder die Punkte bringen, und sammelt selbst keine Punkte. Nutzung durch ein
    # Startkonto wird gar nicht erst gezaehlt; Nutzung von davor ist nicht mehr
    # zuzuordnen (usage_events traegt keine Kennung).
    startkonten: str = ""

    def startkonto_kennungen(self) -> frozenset:
        return frozenset(u.strip() for u in self.startkonten.split(",") if u.strip())

    def ist_startkonto(self, user_id: Optional[str]) -> bool:
        return bool(user_id) and user_id in self.startkonto_kennungen()

    # Schalter (services/schalter_service.py, #708, Schalter-Umbau 27.11.2026): Die
    # Felder der vier Pakete und der Einzelschalter sind nur die Obergrenze; wirksam
    # sind sie erst, wenn zusaetzlich ein Admin sie auf der Seite "Schalter"
    # einschaltet (schalter_wirksam). Im Code nicht direkt abfragen. Alle von Haus aus
    # aus.
    #
    # Paket Teams (services/team_service.py, team_fortschritt_service.py): Teams ueber
    # Einladungen und Team-Fortschritt.
    teams_aktiv: bool = False
    # Paket Spielgefuehl (domain/spielgefuehl.py, ADR 0004): Punkte und Meilensteine,
    # das Spielgefuehl als eine Frage in drei Stufen und die Rangliste je Saison. Der
    # Name bleibt der des frueheren Schalters spielgefuehl_buehne.
    spielgefuehl_buehne_aktiv: bool = False
    # Paket Wirkungs-Echo (#790, #791): Summen "oeffentlich gepostet" und "Danke" je
    # Beitrag fuer die Autorin, dazu der Danke-Knopf.
    wirkungs_echo_aktiv: bool = False
    # Paket BDK-Begruessung (GLOSSARY.md "Kampagnenwort", services/saal_spruch_service.py):
    # Begruessung nach ?k= und die Karte mit dem Saal-Spruch; nur Anzeige.
    k_begruessung_aktiv: bool = False
    # Einzelschalter. team_quests wirkt nur mit teams (Quest-Punkte nur mit dem Paket
    # Spielgefuehl), team_live und teams_oeffentlich nur mit teams, muster_stimmen nur mit
    # spielgefuehl_buehne, danke_ohne_konto nur mit wirkungs_echo.
    team_quests_aktiv: bool = False
    # Team-Fortschritt quasi-live (Jura-Akte 28.11.2026): Stundenbloecke ab 10
    # Beitragenden in Teams ab 20 Mitgliedern; nur fuer Veranstaltungen wie die BDK
    # einschalten, danach wieder aus. Wirkt nur mit teams.
    team_live_aktiv: bool = False
    # Team-Stand (Jura-Linie 08.12.2026): Satz statt dreimal "weniger als 10", Hinweis
    # zum Stand der Quest und "zaehlt auch fuer dein Team" nach "Ja, gepostet"; nur
    # Wortlaute, keine neuen Zahlen. Wartet auf die Jura-Pruefung; wirkt nur mit teams.
    team_stand_aktiv: bool = False
    # Duell der Woche (ADR 0004, Ergaenzung 10.12.2026): eigene Duell-Einwilligung je
    # Person und Team, Duellwert aus Wirkung bei anderen, Bestmarke, Wimpel. Wortlaut
    # vorlaeufig, Jura prueft; wirkt nur mit teams.
    team_duelle_aktiv: bool = False
    muster_stimmen_aktiv: bool = False
    # Teams oeffentlich am Namen (eigene Einwilligung, domain/teams.py): Jura 09.12.2026
    # frei mit der Kennung team-oeffentlich-2026-12-09.
    teams_oeffentlich_aktiv: bool = False
    # Merkliste (#758): Jura 09.12.2026 frei, gedeckt von der Art.-9-Einwilligung; die DSE
    # zeigt ihren Satz.
    merkliste_aktiv: bool = False
    # Seitenaufrufe je Seite und Tag, ohne Besucher (#761, services/aufrufe_service.py;
    # Jura 09.12.2026).
    aufrufe_zaehlen_aktiv: bool = False
    danke_ohne_konto_aktiv: bool = False
    # Ankuenfte je Kampagnenwort und Tag (services/ankunft_service.py)
    k_ankuenfte_aktiv: bool = False
    # Gruss zur Sticker-Aktion (GLOSSARY.md "Kampagnenwort"): eine Zeile auf der Startseite
    # fuer Woerter mit dem Praefix der Aktion; nur Anzeige im Browser.
    k_gruss_aktiv: bool = False
    # Themen-Runde (services/aussage_themen_service.py zum_sortieren):
    # Angemeldete ordnen drei Aussagen ohne Thema Themen zu; gespeichert wird nur die
    # Zuordnung, nicht, wer sie gewaehlt hat. Ohne Punkte (Entscheidung Maintainer 01.12.).
    sortierrunde_aktiv: bool = False
    # Satz-Feed (domain/satz_feed.py): Saetze, die ihre Autorin freigegeben hat, ohne
    # Namen auf der Startseite. Aus, bis Jura den Diff geprueft hat.
    satz_feed_aktiv: bool = False
    # Gegenlesen: Regeln zum Ton (#897, services/gegenlesen/gegenlesen_service.py
    # TON_ARTEN): "Fragen statt Argument" und "Urteil ueber das Gegenueber". Aendert
    # die Guete auf Karten; nichts wird gespeichert.
    gegenlesen_ton_aktiv: bool = False
    # Kontern-Haeppchen der Woche (services/haeppchen_service.py): Uebung in drei
    # Schritten, Inhalt je Woche und Art vom Admin; Tipp und Fortschritt nur im Browser.
    haeppchen_aktiv: bool = False
    # Netz auf Aussage- und Beitragsseite (services/nachbarn_service.py): Nachbarn aus
    # vorhandenen Verknuepfungen und Merkmale; nichts wird erhoben oder gespeichert.
    detail_netz_aktiv: bool = False
    # Merkmal "rund N-mal ohne Antwort gesucht" auf der Aussageseite; wirkt nur mit detail_netz
    # und dem Not-Aus null_treffer_anzahl.
    detail_netz_gesucht_aktiv: bool = False
    haeppchen_punkte_aktiv: bool = False
    # Wochen-Serie der Kontern-Haeppchen (ADR 0004, Ergaenzung 09.12.2026, Jura 09.12.2026):
    # gerechnet aus den Zeilen von haeppchen_punkte, nichts zusaetzlich gespeichert; wirkt
    # nur mit haeppchen_punkte.
    wochen_serie_aktiv: bool = False
    # Spickzettel im Konto (api/v1/spickzettel.py, Jura 10.12.2026): nur mit
    # Art.-9-Einwilligung, Haeppchen und Tag, kein Text; wirkt nur mit haeppchen.
    spickzettel_konto_aktiv: bool = False
    # Punkteflug und Level (domain/level.py, GLOSSARY.md "Level", #564): Nach einer
    # Punkte-Aktion fliegen Sternchen zum Setzling am Rand; das Level wird aus den
    # Gesamtpunkten gerechnet, nichts gespeichert. Wirkt nur mit spielgefuehl_buehne; aus,
    # bis Jura den Einwilligungswortlaut bestaetigt hat.
    punkteflug_aktiv: bool = False
    # Fortschritt bis zur Rangliste (unter 10 die Zahl ab 6 fuer alle Angemeldeten, Einladung);
    # wirkt nur mit spielgefuehl_buehne.
    rangliste_fortschritt_aktiv: bool = False
    # Einladungskarte zur Rangliste (10.12.2026): einmal nach der ersten Punkte-Aktion fuer
    # alle, die nicht mitspielen, ein Wegweiser zur Spielgefuehl-Wahl; wirkt nur mit
    # spielgefuehl_buehne. Aus, bis Jura die Karte als Wegweiser bestaetigt hat.
    rangliste_einladung_karte_aktiv: bool = False
    # Anregungen Stufe 1 (#804, domain/anregung.py): Posts als Anregung mit Kniff und
    # Lernpunkten; ohne den Schalter speichert der Server die neuen Felder nicht.
    anregungen_aktiv: bool = False
    # Update-Mail (domain/update_mail.py, Jura-Akte 09.12.2026): eigenes Haekchen in den
    # Datenschutz-Einstellungen und die Admin-Seite "Update-Mail"; Widerruf und Abmeldelink
    # wirken auch ohne den Schalter.
    update_mail_aktiv: bool = False
    # Probiermodus "Ausprobieren" (Jura-Akte 09.12.2026): Besucher probieren Kommentar und
    # Einwurf ohne Konto, nur im sessionStorage des Tabs, auf Beispieldaten; der Server
    # bekommt dabei nichts. Jura 09.12.2026: frei (geprueft mit #966, b07aff8b).
    probiermodus_aktiv: bool = False
    # Blockieren (App-Stores 09.12.2026, Apple 1.2, Play UGC): Wer eine Person blockiert,
    # sieht ihre Kommentare, Hintergrundinfos, Einwuerfe und Saetze nicht mehr (Posts und
    # Bilder bleiben, sie sind anonym); die Liste steht unter
    # "Meine Beitraege". Aus, bis Jura die neue Liste je Konto geprueft hat.
    blockieren_aktiv: bool = False
    # Fangkorb als Stapel (Startseiten-Check 13.12.2026): eine Karte nach der anderen statt
    # der Liste, nur im Browser; der Satz geht mit dem CC0-Wortlaut "formular" an denselben
    # Endpunkt wie in der Destillier-Ansicht. Jura 13.12.2026: frei.
    fangkorb_stapel_aktiv: bool = False
    # Startseite einfach (Startseiten-Check 13.12.2026, Frontend start-einfach/): ein Ziel,
    # Weg-Zeile, Karte "Deins". Nur Anzeige; der Browser merkt sich nur den Ausblende-
    # Vermerk, wenn jemand die Weg-Zeile mit "×" schliesst, keinen Besuchszaehler.
    # Jura 13.12.2026: frei.
    start_einfach_aktiv: bool = False
    #
    # Not-Aus (services/schalter_service.py NOTAUS, Entscheidung Maintainer 27.11.):
    # Basisfunktionen ohne Admin-Wert. Standard an; SEMANTIC_SEARCH_<NAME>_AKTIV=false
    # schaltet sie ab. Abfragen ueber notaus_wirksam, nicht direkt.
    #
    # Knopf "Was hat dich gestört?" (domain/feedback_gestoert.py); ab dem 31.12.2026
    # nimmt er unabhaengig davon nichts mehr an.
    feedback_gestoert_aktiv: bool = True
    # "Ja, gepostet" ohne Konto (#799, services/gepostet_ohne_konto_service.py)
    gepostet_ohne_konto_aktiv: bool = True
    # "Danach wurde schon N-mal gesucht" (#362, services/suchen_ohne_treffer_service.py)
    null_treffer_anzahl_aktiv: bool = True
    # Herkunft pruefen (#759, services/herkunft_pruefen.py): ruft nachts fremde Server ab.
    herkunft_pruefen_aktiv: bool = True
    # "Passt nicht zu meiner Suche" (services/suche_rueckmeldung_service.py)
    suche_rueckmeldung_aktiv: bool = True

    # Drosselung von POST /api/v1/ereignis (#799): hoechstens so viele Meldungen je
    # Sekunde fuer alle zusammen, nur im Arbeitsspeicher, ohne Adresse.
    ereignis_je_sekunde: int = Field(default=10, ge=1)
    # Kampagnenwort ?k= (GLOSSARY.md "Kampagnenwort"): Gezaehlt werden nur Woerter aus
    # k_woerter (kommagetrennt, klein); andere zaehlen nicht.
    k_woerter: str = "vorhut,g1,g2,g3,g4,bdk,sticker,karte,technik"
    # Woerter des Grusses zur Sticker-Aktion (Schalter k_gruss), kommagetrennt, klein; ein
    # Eintrag mit "*" am Ende gilt als Praefix ("m1-*"). Nur Konfiguration, kein Wort im
    # Code. Oeffentlich (GET /api/v1/funktionen), solange k_gruss wirkt.
    k_gruss_woerter: str = ""
    # Drosselung von POST /api/v1/ankunft: hoechstens so viele Ankuenfte je Sekunde fuer
    # alle zusammen, nur im Arbeitsspeicher, ohne Adresse (wie ereignis_je_sekunde).
    ankunft_je_sekunde: int = Field(default=20, ge=1)
    # Drosselung von POST /api/v1/haeppchen/gezaehlt (#935): niedrig, weil die Zahl eine
    # Erfolgsgrenze traegt; fuer alle zusammen, nur im Arbeitsspeicher, ohne Adresse.
    haeppchen_zaehlen_je_sekunde: int = Field(default=2, ge=1)

    def kampagnenwoerter(self) -> frozenset:
        """Die erlaubten Kampagnenwoerter, klein geschrieben; laengere als 20 Zeichen
        (Spalte ``ankuenfte_je_tag.k``) fallen weg."""
        return frozenset(
            w.strip().lower()
            for w in self.k_woerter.split(",")
            if w.strip() and len(w.strip()) <= 20
        )

    def k_gruss_woerter_liste(self) -> frozenset:
        """Die Woerter des Grusses: wie ein Kampagnenwort ([a-z0-9-], 1 bis 20 Zeichen),
        als Praefix mit "*" am Ende; alles andere faellt weg."""
        return frozenset(
            w
            for w in (e.strip().lower() for e in self.k_gruss_woerter.split(","))
            if re.fullmatch(r"[a-z0-9][a-z0-9-]{0,19}\*?", w)
        )

    # Saison und Gemeinschaftsziel (#782, domain/saisons.py): Den Balken sehen alle erst,
    # wenn es einmal so viele abgeschlossene Wochen hintereinander mit je mindestens so
    # vielen verschiedenen Menschen gab, die "Ja, gepostet" gemeldet haben; vorher nur
    # Admins. Die Datenschutzerklaerung nennt beide Zahlen: wer sie aendert, zieht den
    # Satz in datenschutz.component.html ("Rueckmeldung 'Ja, gepostet'") nach.
    saison_ziel_schwelle_menschen: int = Field(default=25, ge=0)
    saison_ziel_schwelle_wochen: int = Field(default=3, ge=0)
    # Gewichte und Deckel der drei Stufen (domain/punkte.py): Tun klein und je Tag
    # gedeckelt, Quests mehr, Wirkung bei anderen am meisten.
    punkte_nutzung: int = Field(default=10, ge=0)
    punkte_zustimmung: int = Field(default=5, ge=0)
    punkte_beitrag: int = Field(default=1, ge=0)
    punkte_einwurf_ausformuliert: int = Field(default=1, ge=0)
    punkte_deckel_tun_je_tag: int = Field(default=3, ge=0)
    punkte_quest: int = Field(default=4, ge=0)
    punkte_deckel_quests_je_tag: int = Field(default=8, ge=0)
    # Bewerten (Entscheidung Maintainer 20.11.2026): ein kleiner Punkt je Stimme zu
    # einem fremden Beitrag, je Tag eigens gedeckelt gegen Massenklicks und getrennt vom
    # Deckel fuers Tun, damit Abstimmen das Schreiben nicht verdraengt.
    punkte_bewertung: int = Field(default=1, ge=0)
    punkte_deckel_bewertungen_je_tag: int = Field(default=3, ge=0)
    # Kontern-Haeppchen (Schalter haeppchen_punkte, #931, Entscheidung 08.12.2026): je
    # Woche und Art hoechstens eines; die beste Wahl beim ersten Tipp bringt mehr als das
    # Dranbleiben nach einem Tipp daneben oder ohne Tipp.
    punkte_haeppchen_beste: int = Field(default=15, ge=0)
    punkte_haeppchen_dranbleiben: int = Field(default=5, ge=0)
    # Nutzung ohne Anmeldung (Gamification-Check 26.11., Befund 9, Entscheidung
    # Maintainer): je Beitrag und UTC-Tag zaehlen hoechstens so viele entdoppelt, global
    # und ohne Merkmal der Besuchenden. Die Datenschutzerklaerung nennt die Zahl
    # ("hoechstens dreimal je Beitrag und Tag"): wer sie aendert, zieht den Satz nach.
    punkte_nutzung_ohne_anmeldung_je_tag: int = Field(default=3, ge=0)
    # Level (Schalter punkteflug, domain/level.py): Gesamtpunkte, ab denen Level 2, 3, ...
    # beginnen, kommagetrennt und steigend; nach der letzten waechst jedes Level um den
    # letzten Abstand. Eine kaputte Liste faellt beim Start auf, nicht erst beim Abruf.
    punkteflug_level_schwellen: str = "30,80,150,250,400,600,850,1150,1500"

    @field_validator("punkteflug_level_schwellen")
    @classmethod
    def _level_schwellen_pruefen(cls, wert: str) -> str:
        schwellen_lesen(wert)
        return wert

    def level_schwellen(self) -> Tuple[int, ...]:
        return schwellen_lesen(self.punkteflug_level_schwellen)

    # Guete eines Beitrags (#427, domain/guete.py): Stimmen anderer zaehlen erst ab
    # so vielen verschiedenen Stimmenden (DSFA, Massnahme M5), ihr Gewicht waechst mit
    # ihrer Zahl bis hoechstens zum Anteil ``guete_stimmen_gewicht_max``; beim
    # Halbwert ist die Haelfte davon erreicht. Der Rest kommt aus dem Gegenlesen.
    guete_stimmen_ab: int = Field(default=3, ge=1)
    guete_stimmen_gewicht_max: float = Field(default=0.6, ge=0, le=1)
    guete_stimmen_halbwert: int = Field(default=5, ge=1)

    # "Diese Woche oft genutzt" (services/oft_genutzt_service.py): Ein Beitrag gilt ab so
    # vielen entdoppelten Nutzungen in sieben Tagen als oft genutzt, und den Bereich gibt
    # es erst ab so vielen solchen Beitraegen. Entdoppelt wird je Person und Tag, nicht je
    # Woche: Eine Person allein kann den Bereich ausloesen, wenn sie die noetigen Beitraege
    # an zwei Tagen kopiert (ohne Anmeldung auch ueber wechselnde Anschluesse). Das galt
    # auch bei 3 und ist fuer die Startphase in Kauf genommen; wer was kopiert hat, zeigt
    # der Bereich nicht. Die Mindestnutzung bleibt mindestens 2: eine einzelne Kopie ist
    # Zufall, kein "oft". Startphase zur BDK (Maintainer 25.11.2026: bei kleinen Zahlen
    # frueher zeigen): Standard 2 Beitraege; mit mehr Nutzung hebt der Betrieb ihn an.
    # Hoechstens 5, so viele zeigt der Bereich (ANZAHL dort).
    oft_genutzt_mindest_nutzungen: int = Field(default=2, ge=2)
    oft_genutzt_mindest_beitraege: int = Field(default=2, ge=1, le=5)

    # Rate-Limit am Zaehl-Endpunkt (POST /usage/content/{id}/usage, #352): so viele
    # Kopien je Person (Besucher: je Adresse) im Fenster. Die Entdoppelung schuetzt
    # Punkte und "oft genutzt", nicht den Zaehler der Karte, der jede Kopie zaehlt.
    # 60 in 10 Minuten liegt weit ueber dem, was eine Person kopiert, und laesst
    # Raum fuer mehrere Besucher hinter einer Adresse.
    nutzung_rate_limit_anfragen: int = Field(default=60, ge=1)
    nutzung_rate_limit_minuten: int = Field(default=10, ge=1)

    # Tagesdeckel (GLOSSARY.md, middleware/tagesdeckel.py): so viele Beitraege,
    # Aussagen und Einwuerfe darf eine Person je UTC-Tag anlegen. Admins und
    # Startkonten sind ausgenommen (Redaktion, Import).
    tagesdeckel_beitraege: int = Field(default=20, ge=1)

    # Rate-Limit an den Anlege-Routen (middleware/rate_limit.py): so viele Anfragen
    # je Person und Minute bzw. Stunde. Startkonten sind ausgenommen (Import des
    # Startbestands), Admins nicht.
    anlege_rate_limit_je_minute: int = Field(default=10, ge=1)
    anlege_rate_limit_je_stunde: int = Field(default=100, ge=1)

    # Anfragen je Fenster der Rate-Limiter ohne Anmeldung (utils/rate_limiter.py).
    # Sie zaehlen je Anschluss; im Saal-WLAN eines Parteitags teilen sich alle eine
    # Adresse, dort hebt der Betrieb die Zahl an. Einstellbar ist nur die Zahl, nicht
    # das Fenster: Die Datenschutzerklaerung nennt die Fristen, die aus den Fenstern
    # folgen (test_rate_limiter_cleanup.py).
    aehnliche_aussagen_rate_limit_anfragen: int = Field(default=60, ge=1)
    suchaussage_rate_limit_anfragen: int = Field(default=60, ge=1)
    feedback_rate_limit_anfragen: int = Field(default=5, ge=1)
    # Suchrueckmeldung (services/suche_rueckmeldung_service.py): je Adresse in 10 Minuten.
    # Grosszuegig, weil im Saal-WLAN alle Telefone eine Adresse teilen.
    suche_rueckmeldung_rate_limit_anfragen: int = Field(default=60, ge=1)
    meldung_rate_limit_anfragen: int = Field(default=5, ge=1)
    einladung_rate_limit_anfragen: int = Field(default=30, ge=1)
    einladung_pruefen_rate_limit_anfragen: int = Field(default=60, ge=1)
    # Angemeldet einem Team beitreten (POST /einladungen/beitreten): je Person, nicht je
    # Anschluss, damit Beitritte im Saal-WLAN nicht das Budget fuers Einloesen aufbrauchen.
    team_beitreten_rate_limit_anfragen: int = Field(default=20, ge=1)

    # Secret key for the daily search-actor pseudonym (see SearchTrackingService).
    # Set SEMANTIC_SEARCH_ACTOR_HASH_SECRET in production so the daily-active-user
    # count stays correct across service restarts. If it is left unset a random
    # secret is generated per process: privacy-safe, but every restart starts a new
    # pseudonym space and inflates the DAU count for that day.
    actor_hash_secret: Optional[str] = None

    # Der taegliche Bereinigungsjob (services/cleanup/bereinigungsjob.py) mit der
    # Frist der Nutzungsereignisse. Suchereignisse verdichtet er nicht mehr: Das
    # geschieht am Tagesende ohne Schalter (services/loeschfristen_service.py, #495).
    # Der fruehere Name ENABLE_USAGE_CLEANUP gilt
    # weiter, damit ein abgeschalteter Job nach dem Umbenennen nicht still wieder
    # loescht; der neue Name geht vor.
    enable_bereinigungsjob: bool = Field(
        default=True,
        validation_alias=AliasChoices(
            "SEMANTIC_SEARCH_ENABLE_BEREINIGUNGSJOB",
            "SEMANTIC_SEARCH_ENABLE_USAGE_CLEANUP",
        ),
    )
    usage_retention_days: int = 90
    cleanup_hour: int = 2  # 2 AM
    cleanup_minute: int = 0

    # Polarity filtering configuration
    enable_polarity_filtering: bool = (
        True  # Enable negation detection and polarity filtering
    )
    # Polaritaetsstrafe der Suche mit dem NLI-Modell statt der Wortlisten (#574,
    # services/search/polaritaet_nli.py). aus: Wortlisten. schatten: Wortlisten
    # entscheiden, das Modell urteilt im Hintergrund mit und wird gezaehlt. an: Das Modell
    # straft Aussagen, die der Suchanfrage in beiden Richtungen mit mindestens
    # suche_polaritaet_widerspruch_ab widersprechen, und laesst ihre Antworten auch
    # direkt nicht zu; Fragen, Schlagwoerter und ohne Modell: die Wortlisten.
    # Dasselbe Modell wie die NLI-Stufe (NLI_MODELL), kein zweites im Speicher.
    # Gemessen in tests/regression/SUCHTESTSET.md (Abschnitt Polaritaet mit NLI).
    suche_polaritaet_nli: NliModus = "schatten"
    suche_polaritaet_widerspruch_ab: float = Field(default=0.9, ge=0.0, le=1.0)
    # Bezug (services/search/bezug.py), fuer Suchanfragen ab drei Woertern, an der
    # Aehnlichkeit der Einbettung: Eine Aussage unter suche_bezug_ab zaehlt nicht als
    # Aussagetreffer. Gegen "Erkannt als" mit einer fremden Aussage, die nur ein
    # Schlagwort teilt ("Open Source ist unsicher!" zu "Migranten machen unsere Staedte
    # unsicher.", 0,862). Bei einer Behauptung (keine Frage) zaehlt eine Aussage bis
    # suche_bezug_sicher_ab zudem nur, wenn das NLI-Modell (NLI_MODELL) in einer Richtung
    # mindestens suche_bezug_folgerung_ab Folgerung sieht (ohne Modell: zaehlt); das
    # haelt auch gleich gebaute Saetze fern. suche_bezug_nli = false laesst nur die
    # Untergrenze. Gemessen in tests/regression/SUCHTESTSET.md (Abschnitt Bezug).
    suche_bezug_nli: bool = True
    suche_bezug_ab: float = Field(default=0.87, ge=0.0, le=1.0)
    suche_bezug_sicher_ab: float = Field(default=0.92, ge=0.0, le=1.0)
    suche_bezug_folgerung_ab: float = Field(default=0.2, ge=0.0, le=1.0)
    # Antworten einer Aussage ohne Bezug kommen auch ueber den direkten Weg nur, wenn
    # ihr eigener Rohscore zur Suchanfrage mindestens so hoch ist. Gemessen am
    # Startbestand (SUCHTESTSET.md, Abschnitt Bezug): unpassende solche Antworten bis
    # 0,872, passende ab 0,82; eine Schwelle trennt beides nicht. 0,86 haelt den Befund
    # von Produktion 0.9.2 (0,83) und zwei weitere fremde Faelle fern und laesst Recall@10 am Seed
    # ueber dem Tor; ganz ohne Ausnahme fiele er darunter.
    suche_bezug_direkt_ab: float = Field(default=0.86, ge=0.0, le=1.01)
    # Inhaltstor (services/search/inhaltstor.py), nur fuer Suchanfragen ab drei Woertern:
    # Ein Aussagetreffer mit Aehnlichkeit von suche_inhaltstor_ab bis unter
    # suche_inhaltstor_aussage_bis und ein direkter Treffer mit Rohscore ueber
    # suche_inhaltstor_ab bis unter suche_inhaltstor_direkt_bis zaehlen nur, wenn
    # Suchanfrage und Treffer ein Inhaltswort teilen (Lemma eines Nomens oder
    # Eigennamens der Suchanfrage). Gegen eine fremde Antwort, deren Aussage nicht unter
    # den Aussagetreffern ist ("Open Source ist unsicher!", 0,821 auf Produktion 0.9.3).
    # Gemessen in tests/regression/SUCHTESTSET.md (Abschnitt Inhaltstor).
    suche_inhaltstor: bool = True
    suche_inhaltstor_ab: float = Field(default=0.82, ge=0.0, le=1.0)
    suche_inhaltstor_aussage_bis: float = Field(default=0.92, ge=0.0, le=1.01)
    suche_inhaltstor_direkt_bis: float = Field(default=0.90, ge=0.0, le=1.01)
    # Naechstbeste (GLOSSARY): Kommt kein Treffer ueber eine Aussage und kein direkter
    # Treffer mit Rohscore ab diesem Wert, zeigt die Ergebnisseite keine "Beste Antwort",
    # sondern "nichts genau Passendes, das kommt am naechsten", und die Suche zaehlt als
    # Suche ohne Treffer. Am Seed (30.11.2026) liegen passende direkte Treffer roh bei
    # 0,829 bis 0,884, unpassende bei 0,821 bis 0,845; ab 0,84 bleiben 30 von 32
    # Treffern "Beste Antwort" (SUCHTESTSET.md, Abschnitt Naechstbeste). Entscheidung
    # des Maintainers 30.11.: 0,84, nachjustierbar.
    suche_naechstbeste_direkt_ab: float = Field(default=0.84, ge=0.0, le=1.01)
    # Themenvorschlaege (#401, services/themen_vorschlag.py): ein Thema wird
    # vorgeschlagen ab dieser Aehnlichkeit zu seinem Prototyp (um die Mitte verschoben,
    # daher Werte um 0 bis 0,5) und hoechstens so weit hinter dem naechsten Thema. Mit
    # themen_vorschlag_nli streicht das NLI-Modell Kandidaten unter
    # themen_vorschlag_folgerung_ab; aus, weil es in der Messung mehr Treffer strich
    # als Fehler. Standard aus, bis es etwa 200 Zuordnungen von Hand gibt (Maintainer,
    # 22.11.2026): Dann meldet /themen vorschlaege = false, das Frontend fragt nicht,
    # und der Endpunkt liefert eine leere Liste. Einschalten mit
    # SEMANTIC_SEARCH_THEMEN_VORSCHLAEGE=true. Gemessen in tests/regression/THEMEN.md.
    themen_vorschlaege: bool = False
    themen_vorschlag_ab: float = Field(default=0.10, ge=-1.0, le=1.0)
    themen_vorschlag_abstand_hoechstens: float = Field(default=0.05, ge=0.0, le=2.0)
    themen_vorschlag_nli: bool = False
    themen_vorschlag_folgerung_ab: float = Field(default=0.5, ge=0.0, le=1.0)
    # Karte "Dein naechster Schritt" (#789, services/naechster_schritt.py): unter so
    # vielen eigenen Stimmen schlaegt sie Bewerten vor, wenn es so viele frische
    # Antworten anderer gibt; der Satz nennt die Zahl.
    naechster_schritt_stimmen: int = Field(default=3, ge=1, le=20)

    # Keyword overlap boosting configuration
    enable_keyword_overlap_boost: bool = (
        True  # Enable keyword overlap boosting for search results
    )
    keyword_overlap_boost_strength: float = (
        0.15  # Strength of keyword overlap boost/penalty (0.0-1.0)
    )

    # Path configuration
    # Override with SEMANTIC_SEARCH_DATA_PATH and SEMANTIC_SEARCH_METADATA_PATH env vars
    data_path: str = ""  # Path to seed data (e.g., /data/seed/v1.0)
    metadata_path: str = ""  # Path to persistent metadata storage
    # SQL-Migrationen, die der Dienst beim Start einspielt
    # (infrastructure/database/migrationen.py). Im Image /migrations.
    migrations_path: str = ""

    # Legacy fields - deprecated, use data_path instead
    initial_data_path: str = ""  # Deprecated: use data_path
    index_initial_data_path: str = ""  # Deprecated: for backward compatibility only

    class Config:
        # Loads all env variables starting with the prefix
        env_prefix = "SEMANTIC_SEARCH_"
        # Also load standard environment variables for logging
        env_ignore_empty = True
        # Felder mit validation_alias (enable_bereinigungsjob) auch per Feldname
        # setzbar, etwa Settings(enable_bereinigungsjob=False); aus der Umgebung
        # gelten nur die Aliase mit Praefix.
        populate_by_name = True

    def _validate_paths(self):
        """Validate that required paths exist or can be created."""
        logger = logging.getLogger(__name__)

        # Data path validation
        if not os.path.exists(self.data_path):
            if os.getenv("DOCKER_CONTAINER") == "true":
                # In Docker, missing data path is critical
                raise ValueError(
                    f"Data path does not exist: {self.data_path}\n"
                    f"Please ensure the data volume is mounted correctly in docker-compose.yml"
                )
            else:
                # For local development, warn but continue
                logger.warning(
                    f"Data path not found at {self.data_path}. "
                    f"Seeding will not be available until path exists."
                )
        else:
            # Verify expected structure exists
            expected_dirs = [
                "statements_with_commentaries",
                "statements_with_generictexts",
            ]
            missing_dirs = [
                d
                for d in expected_dirs
                if not os.path.exists(os.path.join(self.data_path, d))
            ]
            if missing_dirs and os.listdir(
                self.data_path
            ):  # Only warn if directory is not empty
                logger.debug(
                    f"Expected directories not found in {self.data_path}: {missing_dirs}"
                )

        # Create metadata directory if it doesn't exist
        os.makedirs(self.metadata_path, exist_ok=True)
        logger.debug(f"Metadata directory ensured at: {self.metadata_path}")


# Create global settings instance
settings = Settings()


# Die eigene, freiwillige Einwilligung "Punkte und Meilensteine" ist gebaut (#668:
# domain/punkte_einwilligung.py, repositories/punkte_einwilligung_repository.py,
# GET/PUT /api/v1/usage/users/me/punkte-einwilligung). Bleibt als Sicherung stehen:
# Auf False verhindert punkte_schalter_pruefen, dass jemand das Paket Spielgefuehl
# (spielgefuehl_buehne_aktiv, enthaelt die Punkte) einschaltet
# (Review zu #670).
PUNKTE_EINWILLIGUNG_GEBAUT = True


def punkte_schalter_pruefen(einstellungen: "Settings") -> None:
    """
    Beim Start: Punkte nur mit eigener Einwilligung (#668); sonst startet der Dienst nicht.
    Prueft nur die Obergrenze aus der Umgebung, nicht den Admin-Wert (#708).
    """
    if einstellungen.spielgefuehl_buehne_aktiv and not PUNKTE_EINWILLIGUNG_GEBAUT:
        raise RuntimeError(
            "SEMANTIC_SEARCH_SPIELGEFUEHL_BUEHNE_AKTIV ist an, aber die eigene Einwilligung "
            "'Punkte und Meilensteine' (#668) ist noch nicht gebaut. Erst nach dem "
            "Merge von #668 einschalten."
        )
