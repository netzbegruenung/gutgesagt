"""
Gemeinsame Hilfen fuer Integrationstests gegen ein echtes PostgreSQL.

Die Datenbank kommt aus ``POSTGRES_TEST_DATABASE_URL`` oder, ohne die Variable,
aus einem Wegwerf-Container: dasselbe Basis-Image wie ``mvp/backend/postgres-app``,
nur an 127.0.0.1 auf einem freien Port, nach dem Lauf entfernt. Ohne Variable und
ohne Docker werden die Tests uebersprungen, ausser in der CI (``CI`` gesetzt): Dort
waere ein Ueberspringen ein falsches Gruen. Die Fixtures dazu stehen in
``conftest.py`` (``postgres_url``, ``wegwerf_schema``).

Jeder Test arbeitet in einem eigenen Schema (``search_path``) und raeumt es wieder
ab; die Daten der Datenbank bleiben unberuehrt. Das gilt auch, wenn die Variable
auf den Dev-Stack zeigt. Ausnahme: Tests im vollen Schema des Modells teilen sich eines
je Testprozess, das zwischen ihnen geleert wird (``GeteiltesSchema``).
"""

import re
import secrets
import shutil
import subprocess
import time
import uuid
from contextlib import contextmanager
from pathlib import Path
from typing import Iterator, Optional

from sqlalchemy import create_engine, text
from sqlalchemy.exc import OperationalError
from sqlalchemy.orm import sessionmaker
from sqlalchemy.pool import NullPool

from infrastructure.database.migrationen import dateien

URL_VARIABLE = "POSTGRES_TEST_DATABASE_URL"
REPO_WURZEL = next(p for p in Path(__file__).parents if (p / "mvp").is_dir())
POSTGRES_APP = REPO_WURZEL / "mvp" / "backend" / "postgres-app"
MIGRATIONEN = POSTGRES_APP / "migrations"
INIT_SKRIPT = POSTGRES_APP / "init.sql"


# Der Default von search_events.timestamp vor #256: die volle Uhrzeit statt
# Mitternacht UTC. Damit stellen Tests eine Datenbank vor der Migration her.
SUCHEREIGNIS_DEFAULT_VOR_256 = (
    "ALTER TABLE search_events ALTER COLUMN timestamp SET DEFAULT now()"
)


def migrationen() -> list:
    """Die Migrationen in der Reihenfolge, in der der Dienst sie einspielt."""
    return dateien(MIGRATIONEN)


# Benutzer und Datenbank wie in docker-compose.dev.yml, das Passwort nur fuer diesen Lauf.
_BENUTZER = "app_user"
_DATENBANK = "gutgesagt_app"


def basis_image() -> str:
    """Das Image aus ``FROM`` im Dockerfile von postgres-app, damit die Version mitzieht."""
    dockerfile = (POSTGRES_APP / "Dockerfile").read_text(encoding="utf-8")
    return re.search(r"^FROM\s+(\S+)", dockerfile, re.MULTILINE).group(1)


def erreichbar(url: str, timeout: int = 2) -> bool:
    engine = create_engine(
        url, poolclass=NullPool, connect_args={"connect_timeout": timeout}
    )
    try:
        with engine.connect():
            return True
    except OperationalError:
        return False
    finally:
        engine.dispose()


def _docker(*argumente: str, timeout: int = 30) -> str:
    return subprocess.run(
        ["docker", *argumente],
        check=True,
        capture_output=True,
        text=True,
        timeout=timeout,
    ).stdout.strip()


def docker_verfuegbar() -> bool:
    if shutil.which("docker") is None:
        return False
    try:
        # Ohne erreichbaren Daemon endet "docker info" mitunter mit Exit 0 und leerer
        # Version; nur eine Version zeigt einen Daemon an.
        return bool(_docker("info", "--format", "{{.ServerVersion}}"))
    except (subprocess.CalledProcessError, subprocess.TimeoutExpired):
        return False


@contextmanager
def wegwerf_container(warten_s: int = 60) -> Iterator[str]:
    """PostgreSQL in einem Container starten, die URL liefern, danach entfernen."""
    name = f"gutgesagt-itest-postgres-{uuid.uuid4().hex[:8]}"
    passwort = secrets.token_hex(16)
    # Schon der Start steht im try: Laeuft "docker run" in den Timeout, kann der
    # Container trotzdem angelegt sein. Reste eines harten Abbruchs findet
    # "docker ps --filter label=gutgesagt-itest".
    try:
        _docker(
            "run",
            "--detach",
            "--rm",
            "--name",
            name,
            "--label",
            "gutgesagt-itest",
            "--env",
            f"POSTGRES_USER={_BENUTZER}",
            "--env",
            f"POSTGRES_PASSWORD={passwort}",
            "--env",
            f"POSTGRES_DB={_DATENBANK}",
            "--publish",
            "127.0.0.1::5432",
            basis_image(),
            # Der erste Lauf laedt das Image.
            timeout=300,
        )
        # "127.0.0.1:49153"; bei mehreren Zeilen (IPv4/IPv6) gilt die erste.
        adresse = _docker("port", name, "5432/tcp").splitlines()[0]
        url = f"postgresql+psycopg2://{_BENUTZER}:{passwort}@{adresse}/{_DATENBANK}"
        # Waehrend initdb lauscht der Server nur am Unix-Socket; TCP antwortet erst
        # der endgueltige Server.
        frist = time.monotonic() + warten_s
        while not erreichbar(url, timeout=1):
            if time.monotonic() > frist:
                raise RuntimeError(f"PostgreSQL im Container {name} startet nicht")
            time.sleep(0.5)
        yield url
    finally:
        # --volumes: das Postgres-Image legt ein anonymes Datenvolume an, das
        # "rm --force" sonst liegen laesst (je Lauf eines).
        subprocess.run(
            ["docker", "rm", "--force", "--volumes", name],
            capture_output=True,
            timeout=60,
        )


# Obergrenzen fuer jede Testsitzung: Wartet ein Test auf eine Sperre, die nie frei wird,
# scheitert er mit "canceling statement due to lock timeout" und der Anweisung, statt
# den CI-Schritt bis zum Abbruch anzuhalten (main, Pipeline 1257: 46 min still). Was
# laenger warten soll, setzt es selbst (SET LOCAL, migrationen.einspielen).
GRENZEN = "-clock_timeout=60s -cstatement_timeout=120s"


class Datenbank:
    """
    Ein Schema in der Testdatenbank; ``get_session`` wie bei AppDatabase, damit
    die Repositories es statt der App-Datenbank nehmen koennen.
    """

    def __init__(self, url: str, schema: str, zeitzone: Optional[str] = None):
        self.url = url
        self.schema = schema
        optionen = f"-csearch_path={schema} {GRENZEN}"
        if zeitzone:
            optionen += f" -ctimezone={zeitzone}"
        # NullPool: jede Verbindung ist eine eigene Sitzung, wie bei psql.
        self.engine = create_engine(
            url, poolclass=NullPool, connect_args={"options": optionen}
        )
        self.sessions = sessionmaker(bind=self.engine)

    @contextmanager
    def get_session(self):
        with self.sessions.begin() as session:
            yield session

    @contextmanager
    def mit_zeitzone(self, zeitzone: str) -> Iterator["Datenbank"]:
        """Dasselbe Schema, Sitzungen aber in einer anderen Zeitzone."""
        db = Datenbank(self.url, self.schema, zeitzone)
        try:
            yield db
        finally:
            db.engine.dispose()


@contextmanager
def schema(url: str, praefix: str = "itest") -> Iterator[Datenbank]:
    """Ein leeres Wegwerf-Schema anlegen und nach dem Block mit allem Inhalt loeschen."""
    name = f"{praefix}_{uuid.uuid4().hex[:8]}"
    verwaltung = create_engine(
        url,
        poolclass=NullPool,
        isolation_level="AUTOCOMMIT",
        connect_args={"options": GRENZEN},
    )
    try:
        with verwaltung.connect() as c:
            c.execute(text(f"CREATE SCHEMA {name}"))
        db = Datenbank(url, name)
        try:
            yield db
        finally:
            db.engine.dispose()
            with verwaltung.connect() as c:
                c.execute(text(f"DROP SCHEMA {name} CASCADE"))
    finally:
        verwaltung.dispose()


# Was im Schema steht, mit OIDs: Jede DDL (Tabelle, Spalte, Default, Index, Constraint,
# Trigger, Funktion, Typ angelegt, geaendert oder entfernt) aendert den Abdruck, TRUNCATE
# und Daten nicht.
_KATALOG = """
SELECT md5(coalesce(string_agg(eintrag, ',' ORDER BY eintrag), '')) FROM (
    SELECT 'c' || oid || relkind::text || relname FROM pg_class
    WHERE relnamespace = current_schema()::regnamespace
  UNION ALL
    SELECT 'a' || a.attrelid || ':' || a.attnum || a.attname || a.atttypid || ':'
           || a.atttypmod || a.attnotnull || a.attisdropped
    FROM pg_attribute a JOIN pg_class c ON c.oid = a.attrelid
    WHERE c.relnamespace = current_schema()::regnamespace AND a.attnum > 0
  UNION ALL
    SELECT 'd' || d.oid FROM pg_attrdef d JOIN pg_class c ON c.oid = d.adrelid
    WHERE c.relnamespace = current_schema()::regnamespace
  UNION ALL
    SELECT 'k' || oid || conname FROM pg_constraint
    WHERE connamespace = current_schema()::regnamespace
  UNION ALL
    SELECT 't' || t.oid || t.tgname || t.tgenabled::text
    FROM pg_trigger t JOIN pg_class c ON c.oid = t.tgrelid
    WHERE c.relnamespace = current_schema()::regnamespace
  UNION ALL
    SELECT 'p' || oid || proname FROM pg_proc
    WHERE pronamespace = current_schema()::regnamespace
  UNION ALL
    SELECT 'y' || oid || typname FROM pg_type
    WHERE typnamespace = current_schema()::regnamespace
) AS katalog(eintrag)
"""


def katalog_abdruck(db: Datenbank) -> str:
    """Pruefsumme ueber die Struktur des Schemas, siehe ``_KATALOG``."""
    with db.engine.connect() as c:
        return c.execute(text(_KATALOG)).scalar_one()


def leeren(db: Datenbank) -> None:
    """
    Die Tabellen des Schemas leeren, die Zeilen haben, und benutzte Sequenzen auf den
    Anfang setzen. TRUNCATE aller Tabellen des Modells kostete 0,4 s je Test, fast so viel
    wie create_all (0,5 s); die meisten Tests fuellen nur wenige.
    """
    with db.engine.begin() as c:
        tabellen = (
            c.execute(
                text(
                    "SELECT tablename FROM pg_tables WHERE schemaname = current_schema()"
                )
            )
            .scalars()
            .all()
        )
        if tabellen:
            mit_zeilen = (
                c.execute(
                    text(
                        " UNION ALL ".join(
                            f"SELECT '{t}' WHERE EXISTS (SELECT 1 FROM \"{t}\")"
                            for t in tabellen
                        )
                    )
                )
                .scalars()
                .all()
            )
            if mit_zeilen:
                namen = ", ".join(f'"{t}"' for t in mit_zeilen)
                c.execute(text(f"TRUNCATE {namen} CASCADE"))
        benutzt = c.execute(
            text(
                "SELECT sequencename, start_value FROM pg_sequences"
                " WHERE schemaname = current_schema() AND last_value IS NOT NULL"
            )
        ).all()
        for sequenz, anfang in benutzt:
            c.execute(
                text("SELECT setval(:s, :anfang, false)"),
                {"s": f'"{sequenz}"', "anfang": anfang},
            )


class GeteiltesSchema:
    """
    Ein Schema je Testprozess, das ``anlegen`` einmal fuellt; zwischen den Tests wird es
    nur geleert. Vorher legte jeder Test sein Schema mit create_all neu an und loeschte es
    wieder, das war der groesste Teil der Laufzeit des Integrationsschritts (20.12.).

    Vor jedem Test: Hat sich die Struktur seit dem Anlegen geaendert (ein Test hat DDL
    ausgefuehrt, ``katalog_abdruck``), kommt ein neues Schema, sonst TRUNCATE aller
    Tabellen. Jeder Test beginnt also im Stand direkt nach ``anlegen``.
    """

    def __init__(self, url: str, anlegen):
        self.url = url
        self._anlegen = anlegen
        self._schema = None
        self._abdruck = None

    def fuer_test(self) -> Datenbank:
        if self._schema is not None:
            db = Datenbank(self.url, self._schema)
            try:
                if katalog_abdruck(db) == self._abdruck:
                    leeren(db)
                    return db
            except Exception:
                db.engine.dispose()
                raise
            db.engine.dispose()
            self._entfernen()
        self._schema = f"itest_geteilt_{uuid.uuid4().hex[:8]}"
        self._verwalten(f"CREATE SCHEMA {self._schema}")
        db = Datenbank(self.url, self._schema)
        self._anlegen(db)
        self._abdruck = katalog_abdruck(db)
        return db

    def schliessen(self) -> None:
        if self._schema is not None:
            self._entfernen()

    def _entfernen(self) -> None:
        schema, self._schema = self._schema, None
        self._verwalten(f"DROP SCHEMA {schema} CASCADE")

    def _verwalten(self, anweisung: str) -> None:
        verwaltung = create_engine(
            self.url,
            poolclass=NullPool,
            isolation_level="AUTOCOMMIT",
            connect_args={"options": GRENZEN},
        )
        try:
            with verwaltung.connect() as c:
                c.execute(text(anweisung))
        finally:
            verwaltung.dispose()


def anweisungen(skript: str) -> Iterator[str]:
    """
    Ein psql-Skript in einzelne Anweisungen zerlegen, ohne Kommentarzeilen.

    Einzeln, weil PostgreSQL ``VACUUM`` in einem Aufruf mit mehreren Anweisungen
    ablehnt. Die Zerlegung an ``;`` traegt, solange weder ein String noch ein
    Kommentar am Zeilenende ein Semikolon enthaelt (das prueft sie nicht) und es
    keine $$-Bloecke gibt (die weist sie ab).
    """
    ohne_kommentare = "\n".join(
        zeile for zeile in skript.splitlines() if not zeile.lstrip().startswith("--")
    )
    assert "$$" not in ohne_kommentare, "$$-Bloecke kann die Zerlegung nicht"
    for anweisung in ohne_kommentare.split(";"):
        if anweisung.strip():
            yield anweisung


def init_skript_anwenden(db: Datenbank, skript: Path) -> None:
    """
    Ein Init-Skript in einem Aufruf anwenden, wie es das Postgres-Image bei leerem
    Volume tut, aber ohne die GRANTs: Die gelten dem Schema public und der Rolle
    app_user, nicht dem Wegwerf-Schema, und aendern kein Schema.
    """
    ohne_grants = re.sub(
        r"^GRANT\b[^;]*;", "", skript.read_text(encoding="utf-8"), flags=re.MULTILINE
    )
    with db.engine.begin() as c:
        c.exec_driver_sql(ohne_grants)


def migration(db: Datenbank, skript: Path) -> None:
    """Eine Migration wie psql mit ON_ERROR_STOP anwenden: BEGIN/COMMIT stehen darin."""
    with db.engine.connect().execution_options(isolation_level="AUTOCOMMIT") as c:
        for anweisung in anweisungen(skript.read_text(encoding="utf-8")):
            c.exec_driver_sql(anweisung)
