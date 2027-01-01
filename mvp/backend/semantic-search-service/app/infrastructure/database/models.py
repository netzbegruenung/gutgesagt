"""
SQLAlchemy models for application-specific data.
These models are separate from the Qdrant vector database.
"""

from datetime import datetime
from typing import Optional
import uuid

from sqlalchemy import (
    Boolean,
    Column,
    String,
    Integer,
    SmallInteger,
    Date,
    DateTime,
    ForeignKey,
    BigInteger,
    func,
    Index,
    UUID as SQLUUID,
    Text,
    JSON,
    CheckConstraint,
    UniqueConstraint,
    text,
)
from sqlalchemy.dialects.postgresql import ARRAY
from sqlalchemy.ext.declarative import declarative_base
from sqlalchemy.orm import relationship

from domain.models.meldung import MELDER_EMAIL_MAX, MELDER_NAME_MAX

Base = declarative_base()


class UsageTracking(Base):
    """Track usage statistics for each content item."""

    __tablename__ = "usage_tracking"

    content_id = Column(SQLUUID(as_uuid=True), primary_key=True)
    # server_default hier und bei UsageEvent.event_type wie in postgres-app/init.sql,
    # das beide Tabellen auch anlegt und genau diesem Modell entsprechen muss
    # (tests/integration/test_migrationen.py). default bleibt, damit das ORM den Wert
    # nach dem Flush kennt, ohne die Zeile neu zu laden.
    usage_count = Column(Integer, default=0, server_default="0", nullable=False)
    # Entdoppelte Nutzung (#352): hoechstens eine je Person (Besucher: Besuchermerkmal),
    # Beitrag und Tag. Traegt die Punkte fuer Nutzung und ueberdauert wie usage_count
    # die Frist der usage_events; usage_count bleibt der Zaehler an der Karte.
    nutzung_entdoppelt = Column(Integer, default=0, server_default="0", nullable=False)
    last_used = Column(DateTime(timezone=True), nullable=True)
    first_used = Column(DateTime(timezone=True), nullable=True)
    created_at = Column(
        DateTime(timezone=True), server_default=func.now(), nullable=False
    )
    updated_at = Column(
        DateTime(timezone=True),
        server_default=func.now(),
        onupdate=func.now(),
        nullable=False,
    )

    # Relationship to usage events
    events = relationship(
        "UsageEvent", back_populates="tracking", cascade="all, delete-orphan"
    )

    def increment_usage(
        self, timestamp: Optional[datetime] = None, entdoppelt: bool = False
    ):
        """Increment the usage count and update timestamps."""
        if self.usage_count is None:
            self.usage_count = 0
        self.usage_count += 1
        if entdoppelt:
            self.nutzung_entdoppelt = (self.nutzung_entdoppelt or 0) + 1
        now = timestamp or datetime.utcnow()
        self.last_used = now
        if self.first_used is None:
            self.first_used = now


class NutzungJeFassung(Base):
    """
    Wie oft jede Fassung eines Kommentars genutzt wurde (#355): je Beitrag und
    Fassung ein Zaehler, so wie usage_tracking je Beitrag.

    Ein eigener Zaehler und keine Abfrage ueber usage_events, weil deren Frist
    (cleanup_old_events) die Ereignisse nach 90 Tagen loescht; die Summe je Fassung
    soll wie die Nutzung insgesamt bleiben. Nutzung von vor #355 hat keine Fassung
    und steht nur in usage_tracking.

    Neue Tabelle: create_all legt sie beim Start an. Das Skript
    postgres-app/migrations/2026-10-29-355-nutzung-je-fassung.sql dokumentiert das
    Schema und ergaenzt usage_events.fassung.
    """

    __tablename__ = "nutzung_je_fassung"

    content_id = Column(
        SQLUUID(as_uuid=True),
        ForeignKey("usage_tracking.content_id", ondelete="CASCADE"),
        primary_key=True,
    )
    fassung = Column(String(10), primary_key=True)
    nutzung = Column(Integer, nullable=False)


class UsageEvent(Base):
    """Track individual usage events for analytics.

    Die Spalten user_id, ip_hash und user_agent sind entfallen. Keine davon
    wurde je von einer Abfrage gelesen:

    - user_id kam ueber den Live-Pfad nie an. Die Dependency las den Header
      X-User-Id, das BFF setzt X-User -- die Spalte blieb leer.
    - ip_hash war ein ungesalzener SHA-256 ueber die IP (sogar zweimal
      angewandt) und damit ueber den IPv4-Raum zurueckrechenbar.
    - user_agent stand als Rohwert mit bis zu 500 Zeichen darin; an seine Stelle
      tritt device_category mit "mobile", "tablet", "desktop" oder "unknown"
      (siehe utils/device_category.py).

    Was bleibt, traegt die Nutzungszaehlung: welcher Inhalt, welche Art
    Ereignis und wann. Die Sitzungskennung schreibt seit #446 niemand mehr.
    """

    __tablename__ = "usage_events"

    id = Column(BigInteger, primary_key=True, autoincrement=True)
    content_id = Column(
        SQLUUID(as_uuid=True),
        ForeignKey("usage_tracking.content_id", ondelete="CASCADE"),
        nullable=False,
    )
    event_type = Column(
        String(50), default="copy", server_default="copy", nullable=False
    )
    timestamp = Column(
        DateTime(timezone=True), server_default=func.now(), nullable=False
    )
    # Seit #446 nicht mehr geschrieben: Es gibt keine Sitzungskennung im Browser
    # mehr. Aeltere Zeilen tragen sie noch, bis sie nach ihrer Frist geloescht
    # sind; bis dahin braucht sie scripts/manual/person_loeschen.sql.
    session_id = Column(String(255), nullable=True)
    device_category = Column(String(20), nullable=True)
    # Welche Fassung eines Kommentars kopiert wurde ("kurz", "mittel", "lang",
    # #355); leer bei anderen Beitragstypen und bei Nutzung von vor #355. Traegt den
    # Zuwachs der letzten 7 Tage je Fassung; die Summe steht in nutzung_je_fassung.
    fassung = Column(String(10), nullable=True)
    # Die erste Nutzung dieser Person (Besucher: Besuchermerkmal) an diesem Beitrag und Tag
    # (#352). Nur sie zaehlt fuer "Diese Woche oft genutzt"; wer sie war, steht
    # nirgends (services/entdoppelung.py).
    entdoppelt = Column(
        Boolean, default=False, server_default=text("false"), nullable=False
    )

    # Relationship to tracking
    tracking = relationship("UsageTracking", back_populates="events")

    # Indexes for performance
    __table_args__ = (
        Index("idx_usage_events_content_id", "content_id"),
        Index("idx_usage_events_timestamp", "timestamp"),
    )


class NutzungHeute(Base):
    """
    Pruefwerte der Nutzungen des laufenden Tages fuer die Entdoppelung (#352).

    Je Person (Besucher: Besuchermerkmal) und Beitrag ein HMAC mit einem Schluessel
    nur im Speicher (services/entdoppelung.py). Ohne ihn verraet ein Wert weder Person
    noch Beitrag. Ein eigener Task verwirft alle Zeilen vergangener Tage
    (pruefwerte_verwerfen_im_takt in services/entdoppelung.py); gespeichert bleibt nicht, wer wessen
    Beitrag genutzt hat (DSFA zu #374, Massnahme M2).
    """

    __tablename__ = "nutzung_heute"

    pruefwert = Column(String(64), primary_key=True)
    tag = Column(Date, nullable=False)

    __table_args__ = (Index("idx_nutzung_heute_tag", "tag"),)


class MusterPruefwert(Base):
    """
    Paar-Pruefwerte fuer die Muster-Hinweise (#352): je Richtung "Konto A hat einen
    Beitrag von Konto B genutzt" ein HMAC ueber beide Kennungen mit dem Fensterschluessel
    (nur im Speicher), mit dem letzten Tag dieser Richtung (services/entdoppelung.py). Welcher Beitrag, steht nirgends. Der
    taegliche Lauf verwirft Werte, die aelter als das Fenster von sieben Tagen sind
    (services/muster_hinweise_service.py).
    """

    __tablename__ = "muster_pruefwerte"

    pruefwert = Column(String(64), primary_key=True)
    tag = Column(Date, nullable=False)

    __table_args__ = (Index("idx_muster_pruefwerte_tag", "tag"),)


class GepostetPruefwert(Base):
    """
    Wer in der laufenden Kalenderwoche "Ja, gepostet" gemeldet hat (#643), als
    Pruefwert: ein HMAC ueber die Kennung mit einem Wochenschluessel nur im Speicher
    (services/gepostet_service.py). Ohne ihn verraet ein Wert die Person nicht, auch
    nicht mit Datenbank und Konfiguration. Zeilen vergangener Wochen werden zur Zahl
    in ``gepostet_wochen`` verdichtet und geloescht; welcher Beitrag kopiert wurde,
    steht nirgends.
    """

    __tablename__ = "gepostet_pruefwerte"

    pruefwert = Column(String(64), primary_key=True)
    # Der Montag der Kalenderwoche (UTC).
    woche = Column(Date, nullable=False)

    __table_args__ = (Index("idx_gepostet_pruefwerte_woche", "woche"),)


class GepostetWoche(Base):
    """
    Je vergangener Kalenderwoche die Zahl der verschiedenen Personen, die "Ja,
    gepostet" gemeldet haben (#643, der Nordstern in docs/VISION.md). Nur eine Zahl,
    keine Kennung, kein Pruefwert.
    """

    __tablename__ = "gepostet_wochen"

    woche = Column(Date, primary_key=True)
    personen = Column(Integer, nullable=False)


class GepostetOhneKontoWoche(Base):
    """
    Meldungen ohne Konto (#799): je Kalenderwoche nur die Zahl der Klicks auf "Ja,
    gepostet" ohne Anmeldung. Keine Kennung, kein Pruefwert, kein Beitrag, keine
    Adresse; getrennt von ``gepostet_wochen``, weil sie keine Menschen zaehlt
    (GLOSSARY.md "Meldung ohne Konto").
    """

    __tablename__ = "gepostet_ohne_konto_wochen"

    woche = Column(Date, primary_key=True)
    meldungen = Column(Integer, nullable=False)


class AnkunftJeTag(Base):
    """
    Ankuenfte je Kampagnenwort und Tag (GLOSSARY.md "Ankunft"): wie oft die App mit
    ``?k=<wort>`` geoeffnet wurde, nur die Zahl. Keine Kennung, kein Konto, keine
    Adresse, kein Beitrag; nichts, womit sich eine Zeile einer Person zuordnen liesse
    (vorlaeufige Jura-Einschaetzung 26.11.2026). Frist: services/ankunft_service.py.
    """

    __tablename__ = "ankuenfte_je_tag"

    k = Column(String(20), primary_key=True)
    tag = Column(Date, primary_key=True)
    anzahl = Column(Integer, nullable=False)


class ErsterWegJeTag(Base):
    """
    Erster Weg je Kampagnenwort und Tag (GLOSSARY.md "Erster Weg"): wie oft eine mit
    ``?k=<wort>`` geoeffnete Seite mit diesem ersten Schritt begann (Perle des
    Wegweisers, gesucht, kopiert, gepostet), nur die Zahl. Keine Kennung, kein Konto,
    keine Adresse, kein Beitrag, kein Suchtext; keine Verknuepfung mit einer Ankunft.
    Frist: services/erster_weg_service.py.
    """

    __tablename__ = "erster_weg_je_tag"

    k = Column(String(20), primary_key=True)
    tag = Column(Date, primary_key=True)
    schritt = Column(String(20), primary_key=True)
    anzahl = Column(Integer, nullable=False)


class VorgangJeTag(Base):
    """
    Vorgangszaehler (GLOSSARY.md "Vorgangszähler"): je UTC-Tag, Vorgang und Stufe nur die
    Zahl. Keine Kennung, kein Konto, keine Adresse, kein Code. Feste Liste und Frist:
    services/vorgaenge_service.py.
    """

    __tablename__ = "vorgaenge_je_tag"

    tag = Column(Date, primary_key=True)
    vorgang = Column(String(20), primary_key=True)
    stufe = Column(String(20), primary_key=True)
    anzahl = Column(Integer, nullable=False)


class WirkungJeBeitrag(Base):
    """
    Was andere mit einem Beitrag tun, nur als Summe je Beitrag fuer die Autorin:
    wie oft er als "oeffentlich gepostet" gemeldet wurde (Wirkungs-Echo, #790) und
    wie oft jemand "Danke an die Autorin" gesagt hat (#791). Keine Kennung, kein
    Pruefwert, kein Zeitpunkt; wer gepostet oder gedankt hat, steht nirgends
    (services/wirkung_service.py). Getrennt von der Wochenzahl "Ja, gepostet"
    (``gepostet_wochen``), die keinen Beitrag kennt.
    """

    __tablename__ = "wirkung_je_beitrag"

    content_id = Column(SQLUUID(as_uuid=True), primary_key=True)
    oeffentlich_gepostet = Column(
        Integer, default=0, server_default="0", nullable=False
    )
    danke = Column(Integer, default=0, server_default="0", nullable=False)


class MusterHinweisZeile(Base):
    """
    Ein auffaelliges Muster fuer Admins (ADR 0004, #352): zwei Konten, die innerhalb
    von sieben Tagen jeweils einen Beitrag des anderen genutzt (oder, mit dem Schalter
    muster_stimmen, einem Beitrag des anderen zugestimmt) haben. Ein Hinweis,
    keine Automatik; niemand verliert dadurch Punkte.

    konto_a ist die kleinere Kennung, konto_b die groessere. tage zaehlt die Tage, an
    denen eine Nutzung auf eine der Gegenrichtung im Fenster traf. Nach MUSTER_FRIST_TAGE ohne neuen Tag loescht der taegliche
    Lauf die Zeile (services/muster_hinweise_service.py, docs/LOESCHKONZEPT.md).
    """

    __tablename__ = "muster_hinweise"

    konto_a = Column(String(255), primary_key=True)
    konto_b = Column(String(255), primary_key=True)
    # Woran das Muster auffiel: "nutzung" (gegenseitig genutzt) oder "zustimmung"
    # (einander zugestimmt, Schalter muster_stimmen); je Art ein eigener Hinweis
    # (Migration 2026-11-27-muster-stimmen.sql)
    art = Column(
        String(16), primary_key=True, default="nutzung", server_default="nutzung"
    )
    tage = Column(Integer, nullable=False)
    erster_tag = Column(Date, nullable=False)
    letzter_tag = Column(Date, nullable=False)

    __table_args__ = (
        Index("idx_muster_hinweise_letzter_tag", "letzter_tag"),
        Index("idx_muster_hinweise_konto_b", "konto_b"),
    )


class SearchEvent(Base):
    """Track search events for analytics and metrics.

    Holds no personally identifiable data. The columns query_text, user_id,
    session_id and ip_hash were dropped: query_text and ip_hash were written but
    never read by any query, and user_id/session_id are replaced by actor_hash.

    actor_hash is a keyed SHA-256 over the user or session id plus the UTC date,
    so it cannot be resolved back to a person and cannot be correlated across day
    boundaries. See SearchTrackingService._derive_actor_hash.

    timestamp holds only the UTC day (midnight UTC), never the time of day: an
    exact time could be matched against the creation time of the statement the
    same search created, and so tie the statement to the daily pseudonym.

    id is a random UUID, not a sequence: a running number would give the order of
    the searches of a day, which lines up with the order of the statements they
    created (#275). xmin and the physical row order still give that order for the
    running day; closed days have no rows here at all since #495.

    Rows live only for the running UTC day: once a day is closed, the
    Loeschfristen task compacts them into SuchenJeTagZeile and deletes them with
    their pseudonym (#495, SearchTrackingRepository.verdichten_vor).
    """

    __tablename__ = "search_events"

    id = Column(
        SQLUUID(as_uuid=True),
        primary_key=True,
        server_default=text("gen_random_uuid()"),
    )
    actor_hash = Column(String(64), nullable=True)
    results_count = Column(Integer, default=0, nullable=False)
    timestamp = Column(
        DateTime(timezone=True),
        server_default=text(
            "(date_trunc('day', now() AT TIME ZONE 'UTC') AT TIME ZONE 'UTC')"
        ),
        nullable=False,
    )

    # Indexes for performance
    __table_args__ = (
        Index("idx_search_events_actor_hash", "actor_hash"),
        Index("idx_search_events_timestamp", "timestamp"),
    )


class SuchenJeTagZeile(Base):
    """Tageszaehler der Suchen: was von Suchereignissen eines abgeschlossenen Tages bleibt.

    Der Task der Loeschfristen verdichtet die Suchereignisse jedes abgeschlossenen
    UTC-Tages zu einer Zeile und loescht die Einzelzeilen (#289; bis #495 erst nach
    90 Tagen). suchen zaehlt die Suchereignisse des Tages, personen die
    verschiedenen Tagespseudonyme; die Pseudonyme selbst stehen nicht hier. Siehe
    SearchTrackingRepository.verdichten_vor.

    ohne_treffer zaehlt die Suchen des Tages ohne Treffer, fuer den Anteil in der
    Bilanz (#467). Leer bei Tagen, die vor #467 verdichtet wurden: Der Wert ist
    dort nicht mehr bekannt und wird nicht geschaetzt.
    """

    __tablename__ = "suchen_je_tag"

    tag = Column(Date, primary_key=True)
    suchen = Column(Integer, nullable=False)
    personen = Column(Integer, nullable=False)
    ohne_treffer = Column(Integer, nullable=True)


class SucheOhneTrefferZeile(Base):
    """Suchen ohne Treffer, gezaehlt je Aussage und Kalenderwoche.

    anzahl zaehlt Suchen, personen verschiedene Tagespseudonyme; die Pseudonyme
    selbst stehen nicht hier.

    Traegt bewusst weder Pseudonym noch Zeitpunkt: woche ist der Montag der Woche,
    damit sich eine Zeile nicht ueber den Zeitpunkt mit search_events (und dessen
    actor_hash) verbinden laesst. Der Suchtext steht an der Aussage in Qdrant,
    hier nur deren ID. Siehe services/suchen_ohne_treffer_service.py.
    """

    __tablename__ = "suchen_ohne_treffer"

    statement_id = Column(SQLUUID(as_uuid=True), primary_key=True)
    woche = Column(Date, primary_key=True)
    anzahl = Column(Integer, nullable=False)
    personen = Column(Integer, nullable=False, server_default=text("0"))

    __table_args__ = (Index("idx_suchen_ohne_treffer_woche", "woche"),)


class SuchanfrageFreigabe(Base):
    """Vormoderation (Entscheidung des Maintainers vom 13.11.2026): ob ein Admin eine
    unbeantwortete Suchanfrage ueber der Schwelle fuer alle freigegeben oder
    abgelehnt hat. Ohne Zeile ist sie ungeprueft und nur fuer Admins sichtbar.

    Traegt weder Text noch Kennung des Admins: der Text steht an der Aussage in
    Qdrant, hier nur deren ID. Siehe services/suchen_ohne_treffer_service.py
    (sichtbar_fuer_alle, zu_pruefen, entscheiden).
    """

    __tablename__ = "suchanfrage_freigaben"

    statement_id = Column(SQLUUID(as_uuid=True), primary_key=True)
    # True: freigegeben, False: abgelehnt.
    freigegeben = Column(Boolean, nullable=False)
    entschieden_am = Column(
        DateTime(timezone=True), server_default=func.now(), nullable=False
    )


class FeedbackZeile(Base):
    """Feedback an das Team: Freitext und optional eine Kontaktangabe.

    Traegt bewusst keine Kennung und keine Sitzung, auch wenn die Person angemeldet
    ist, und statt eines Zeitpunkts nur den Tag. Wer eine Antwort will, schreibt
    selbst einen Kontakt dazu. Nach der Frist loescht der Dienst die Zeile ganz
    (services/feedback_service.py), erledigt oder nicht; ein Admin kann sie auch
    vorher einzeln loeschen (#425).
    """

    __tablename__ = "feedback"

    id = Column(SQLUUID(as_uuid=True), primary_key=True, default=uuid.uuid4)
    text = Column(Text, nullable=False)
    kontakt = Column(Text, nullable=True)
    eingegangen_am = Column(Date, nullable=False)
    # Von Admins gesetzt, wenn das Feedback erledigt ist (#425); nur ein Merker,
    # ohne Zeitpunkt und ohne wer.
    erledigt = Column(Boolean, nullable=False, default=False, server_default="false")
    # None: der Knopf "Feedback"; "gestoert": der Knopf "Was hat dich gestört?" der
    # Startphase, ohne Kontakt und mit eigener Frist (domain/feedback_gestoert.py).
    kategorie = Column(Text, nullable=True)
    # Nur bei "hinweis" ("Hinweis geben" an einer Karte, 16.12.2026): der Inhalt, um den
    # es geht, und sein Typ, damit Admins ihn verlinkt sehen. Kein Bezug zur Person.
    inhalt_id = Column(SQLUUID(as_uuid=True), nullable=True)
    inhalt_typ = Column(Text, nullable=True)

    __table_args__ = (Index("idx_feedback_eingegangen_am", "eingegangen_am"),)


class SucheRueckmeldungZeile(Base):
    """Suchrueckmeldung (GLOSSARY.md): ein Treffer passt nicht zur Suche, oder nichts.

    Haelt fest, was die Ergebnisseite gezeigt hat: Suchtext, erkannte Aussage,
    Themenfilter, die gezeigten Treffer und den markierten (None: "nichts passend"),
    dazu optional einen kurzen Freitext. Wie das Feedback ohne Kennung, Sitzung,
    Pseudonym oder Adresse und statt eines Zeitpunkts nur der Tag. Nach der Frist
    loescht der Dienst die Zeile ganz (services/suche_rueckmeldung_service.py),
    erledigt oder nicht; ein Admin kann sie vorher einzeln loeschen.
    """

    __tablename__ = "suche_rueckmeldung"

    id = Column(SQLUUID(as_uuid=True), primary_key=True, default=uuid.uuid4)
    suchtext = Column(Text, nullable=False)
    aussage_id = Column(Text, nullable=True)
    aussage_text = Column(Text, nullable=True)
    themenfilter = Column(Text, nullable=True)
    # Liste von {"beitrag_id", "gruppe" ("beste"|"weniger"), "score"} in der Reihenfolge der Seite
    gezeigte_treffer = Column(JSON, nullable=False)
    # Beitrags-ID des markierten Treffers; None: "Nichts Passendes dabei"
    markierter_treffer = Column(Text, nullable=True)
    freitext = Column(Text, nullable=True)
    eingegangen_am = Column(Date, nullable=False)
    # Von Admins gesetzt; nur ein Merker, ohne Zeitpunkt und ohne wer
    erledigt = Column(Boolean, nullable=False, default=False, server_default="false")

    __table_args__ = (Index("idx_suche_rueckmeldung_eingegangen_am", "eingegangen_am"),)


class EinladungZeile(Base):
    """Eine Einladung (#429): Wer den Code hat, legt damit ein Konto an.

    Haelt nur den Zaehler der Einloesungen, keine Mail-Adresse und keine
    Kennung: Am Konto steht nicht dauerhaft, ueber welche Einladung es entstand
    (befristet: OffeneTeamEinladungZeile, ADR 0008), und hier nicht, wer sie genutzt
    hat (services/einladung_service.py).
    """

    __tablename__ = "einladungen"

    id = Column(SQLUUID(as_uuid=True), primary_key=True, default=uuid.uuid4)
    code = Column(String(64), nullable=False, unique=True)
    notiz = Column(Text, nullable=False)
    erlaubte_einloesungen = Column(Integer, nullable=False)
    einloesungen = Column(Integer, nullable=False, server_default=text("0"))
    # Letzter Tag (UTC), an dem die Einladung gilt.
    gueltig_bis = Column(Date, nullable=False)
    abgeschaltet = Column(Boolean, nullable=False, server_default=text("false"))
    angelegt_am = Column(Date, nullable=False)
    # Team an der Einladung (GLOSSARY.md "Team"): ohne Namen ein reiner Kontolink.
    # Die Saison ist Pflicht, sobald ein Name steht (services/team_service.py).
    # Spalten aus postgres-app/migrations/2026-11-25-teams.sql.
    team_name = Column(String(40), nullable=True)
    team_motiv = Column(String(32), nullable=True)
    team_saison = Column(String(20), nullable=True)
    # Die Saison per ID (Befund 6, postgres-app/migrations/2026-11-26-teamlink-saison-id.sql);
    # leer bei Links ohne passende Saison. team_saison bleibt die Kopie ihres Namens.
    # Ohne Fremdschluessel, wie team_saison: Einladungen gab es vor den Saisons; beim
    # Loeschen einer Saison leert repositories/saison_repository.py die ID.
    team_saison_id = Column(SQLUUID(as_uuid=True), nullable=True)
    # Teamart ("anlass" oder "gruppe", domain/teams.py; leer heisst "anlass") und bei
    # "gruppe" der Tag, an dem die schriftliche Zustimmung der Gruppenleitung vorlag:
    # nur ein Nachweis fuer Admins, kein Name. Spalten aus
    # postgres-app/migrations/2026-11-26-teams-nach-gruppe.sql.
    team_art = Column(String(16), nullable=True)
    team_zustimmung_am = Column(Date, nullable=True)


class OffeneTeamEinladungZeile(Base):
    """
    Offene Team-Einladung (GLOSSARY.md, ADR 0008): Beim Einloesen eines Teamlinks wurde
    ein Konto neu angelegt, und die Person hat noch nicht gesagt, ob sie ins Team will.

    Gespeichert sind nur die Kennung des Kontos, der Code der Einladung und der letzte Tag
    der Frage: kein Teamname, kein Motiv, keine Mail-Adresse, kein Zeitpunkt. Das Team
    wird bei jeder Frage frisch von der Einladung gelesen. Geloescht bei Ja oder Nein, mit
    dem Konto, abgelaufene vom taeglichen Lauf der Loeschfristen.
    Schema: postgres-app/migrations/2026-12-26-offene-team-einladungen.sql.
    """

    __tablename__ = "offene_team_einladungen"

    konto_kennung = Column(String(255), primary_key=True)
    code = Column(String(64), primary_key=True)
    # Letzter Tag (UTC), an dem gefragt wird.
    gueltig_bis = Column(Date, nullable=False)


class TeamMitgliedschaftZeile(Base):
    """
    Eine Mitgliedschaft in einem Team, nur mit ausdruecklicher Einwilligung der Person
    (Kennung des Wortlauts und Zeitpunkt, domain/teams.py).

    Bewusst ohne Bezug zur Einladung: Gespeichert sind Teamname, Motiv und Saison als
    Kopie, nicht welcher Link genutzt wurde. Die Nummer ist laufend je Team und Saison
    (team_nummern) und wird nach "Team verlassen" nicht neu vergeben. Geloescht wird
    die Zeile bei "Team verlassen" und mit dem Konto
    (mvp/scripts/manual/person_loeschen.sql).
    """

    __tablename__ = "team_mitgliedschaften"

    id = Column(SQLUUID(as_uuid=True), primary_key=True, default=uuid.uuid4)
    konto_kennung = Column(String(255), nullable=False)
    team_name = Column(String(40), nullable=False)
    team_motiv = Column(String(32), nullable=True)
    saison = Column(String(20), nullable=False)
    nummer = Column(Integer, nullable=False)
    eingetreten_am = Column(Date, nullable=False)
    einwilligung_kennung = Column(String(64), nullable=False)
    einwilligung_zeitpunkt = Column(DateTime(timezone=True), nullable=False)
    # Einmaliger Hinweis in "Meine Teams", nachdem ein Admin das Team in ein Team nach
    # Gruppe umbenannt hat (repositories/team_repository.py ``umbenennen``); die Person
    # sieht ihn einmal, dann wird er geloescht. Spalte aus
    # postgres-app/migrations/2026-12-08-team-umbenennen.sql.
    umbenennung_hinweis = Column(
        Boolean, nullable=False, default=False, server_default=text("false")
    )
    # Duell der Woche (ADR 0004, Ergaenzung 10.12.2026): eigene, freiwillige Einwilligung
    # je Person und Team. ``duell_antwort`` null: nie gefragt, false: nein oder
    # zurueckgenommen; Kennung des Wortlauts und Zeitpunkt nur bei ja. Geht mit der
    # Mitgliedschaft. Spalten aus postgres-app/migrations/2026-12-10-team-duelle.sql.
    duell_antwort = Column(Boolean, nullable=True)
    duell_kennung = Column(String(64), nullable=True)
    duell_zeitpunkt = Column(DateTime(timezone=True), nullable=True)

    __table_args__ = (
        UniqueConstraint(
            "konto_kennung",
            "team_name",
            "saison",
            name="uq_team_mitgliedschaften_konto_team_saison",
        ),
        UniqueConstraint(
            "team_name",
            "saison",
            "nummer",
            name="uq_team_mitgliedschaften_team_saison_nummer",
        ),
    )


class TeamNummerZeile(Base):
    """
    Die zuletzt vergebene Nummer je Team und Saison. Ein eigener Zaehler, weil die
    hoechste Nummer unter den Mitgliedschaften nach "Team verlassen" sinken koennte und
    eine Nummer nie zweimal vergeben wird. Nichts zur Person.
    """

    __tablename__ = "team_nummern"

    team_name = Column(String(40), primary_key=True)
    saison = Column(String(20), primary_key=True)
    letzte_nummer = Column(Integer, nullable=False)


class TeamUmbenennungZeile(Base):
    """
    Nachweis, dass ein Admin ein Team umbenannt hat (Admin -> Einladungen, "Team
    umbenennen"): wann, in welcher Saison, der neue Name, die Teamart vorher und
    nachher und wie viele Mitglieder mitgingen. Ohne Personendaten: keine Kennung, auch
    nicht die des Admins. Der alte Name steht bewusst nicht hier: Nach dem Widerruf
    einer Gruppe soll keine Zeile mehr das neutrale Team mit ihrem Namen verbinden.
    Ohne Frist, weil ohne Personenbezug (docs/LOESCHKONZEPT.md).
    """

    __tablename__ = "team_umbenennungen"

    id = Column(SQLUUID(as_uuid=True), primary_key=True, default=uuid.uuid4)
    umbenannt_am = Column(DateTime(timezone=True), nullable=False)
    saison = Column(String(20), nullable=False)
    neuer_name = Column(String(40), nullable=False)
    art_vorher = Column(String(16), nullable=False)
    art_nachher = Column(String(16), nullable=False)
    mitglieder = Column(Integer, nullable=False)


class TeamOeffentlichZeile(Base):
    """
    Die eigene Einwilligung "Team öffentlich am Namen zeigen", getrennt von der
    Einwilligung zur Mitgliedschaft: eine Zeile je Konto mit der juengsten Antwort,
    der Kennung des Wortlauts und dem Zeitpunkt (domain/teams.py). Wirkt nur, solange
    der Schalter teams_oeffentlich an ist. Geloescht mit dem Konto.
    """

    __tablename__ = "team_oeffentlich"

    konto_kennung = Column(String(255), primary_key=True)
    zeigen = Column(Boolean, nullable=False)
    einwilligung_kennung = Column(String(64), nullable=False)
    beantwortet_am = Column(DateTime(timezone=True), nullable=False)


class TeamWocheZeile(Base):
    """
    Der Wochenzaehler eines Teams (Team-Fortschritt, #784): je Team, Saison und Woche
    nur die Zahl der Beitraege, Bewertungen und Meldungen "Ja, gepostet" seiner
    Mitglieder mit Einwilligung. Bewusst ohne Kennung, ohne Beitrag und ohne
    Zeitpunkt: Wer gezaehlt hat, steht nirgends, auch nicht ueber einen Pruefwert in
    der Datenbank (entdoppelt wird im Arbeitsspeicher,
    services/team_fortschritt_service.py). Bleibt deshalb bei "Team verlassen" und
    bei der Loeschung eines Kontos stehen.
    """

    __tablename__ = "team_wochen"

    team_name = Column(String(40), primary_key=True)
    saison = Column(String(20), primary_key=True)
    # Der Montag der Kalenderwoche (UTC).
    woche = Column(Date, primary_key=True)
    beitraege = Column(Integer, nullable=False, server_default=text("0"))
    bewertungen = Column(Integer, nullable=False, server_default=text("0"))
    gepostet = Column(Integer, nullable=False, server_default=text("0"))
    # Geuebte Kontern-Haeppchen der Mitglieder (Schalter haeppchen_punkte), je Person,
    # Woche und Art einmal; Spalte aus postgres-app/migrations/2026-12-08-haeppchenpunkte.sql.
    haeppchen = Column(Integer, nullable=False, server_default=text("0"))


class TeamStundeZeile(Base):
    """
    Der Stundenzaehler eines Teams fuer den Team-Fortschritt quasi-live (Schalter
    team_live, Jura-Akte 28.11.2026): je Team, Saison und Stundenblock (Beginn in UTC,
    volle Stunde) nur die Zahl der gezaehlten Ereignisse, ohne Kennung und ohne
    Beitrag. Wer beigetragen hat, steht nirgends; die verschiedenen Beitragenden je
    Block zaehlt der Dienst ueber Pruefwerte nur im Arbeitsspeicher
    (services/team_fortschritt_service.py).

    ``stand``: offen (laeuft oder noch nicht vorberechnet), uebertragen (unter 10
    verschiedenen Beitragenden, geht in den naechsten Block), freigegeben. ``freigabe``
    ist die beim Vorberechnen freigegebene Zahl (dieser Block samt der uebertragenen
    davor), ``mitglieder`` die Zahl der Mitglieder mit Einwilligung zu diesem Zeitpunkt.
    Geloescht mit dem Wochenwechsel (services/loeschfristen_service.py), danach bleibt
    nur der Wochenzaehler.
    """

    __tablename__ = "team_stunden"

    team_name = Column(String(40), primary_key=True)
    saison = Column(String(20), primary_key=True)
    block_beginn = Column(DateTime(timezone=True), primary_key=True)
    anzahl = Column(Integer, nullable=False, server_default=text("0"))
    stand = Column(String(12), nullable=False, server_default=text("'offen'"))
    freigabe = Column(Integer, nullable=True)
    mitglieder = Column(Integer, nullable=True)

    __table_args__ = (Index("idx_team_stunden_block_beginn", "block_beginn"),)


class TeamQuestZeile(Base):
    """
    Die Team-Quest einer Woche (#792): Thema und Ziel, festgelegt beim ersten Abruf in
    der Woche aus dem Bedarf. Erreicht ist sie, wenn der Wochenzaehler (team_wochen)
    nach Wochenende das Ziel erreicht; das steht nicht hier, sondern wird gerechnet.
    Nichts zur Person.
    """

    __tablename__ = "team_quests"

    team_name = Column(String(40), primary_key=True)
    saison = Column(String(20), primary_key=True)
    woche = Column(Date, primary_key=True)
    # Schluessel aus domain/themen.py; leer, wenn es keinen Bedarf gab.
    thema = Column(String(64), nullable=True)
    ziel = Column(Integer, nullable=False)


class TeamDuellWocheZeile(Base):
    """
    Der Duellwert eines Teams in einer Woche (Duell der Woche, ADR 0004, Ergaenzung
    10.12.2026): die Summe der gewichteten Wirkung bei anderen (``punkte``) und die Zahl
    der Mitglieder mit Duell-Einwilligung am Montag (``mitglieder``), dazu die Paarung
    (``partner``, null: gegen die eigene Bestmarke). Angelegt beim Paaren am Montag.
    Bewusst ohne Kennung, ohne Beitrag und ohne Zeitpunkt; entdoppelt wird im
    Arbeitsspeicher (services/team_duell_service.py). Geloescht nach 400 Tagen.
    """

    __tablename__ = "team_duell_wochen"

    team_name = Column(String(40), primary_key=True)
    saison = Column(String(20), primary_key=True)
    # Der Montag der Kalenderwoche (UTC), wie team_wochen
    woche = Column(Date, primary_key=True)
    mitglieder = Column(Integer, nullable=False)
    punkte = Column(Integer, nullable=False, server_default=text("0"))
    partner = Column(String(40), nullable=True)

    __table_args__ = (Index("idx_team_duell_wochen_woche", "woche"),)


class TeamDuellZeile(Base):
    """
    Ein Duell der Woche: die beiden Teams (``team_a`` vor ``team_b`` im Alphabet), die
    gemeinsame Liste offener Aussagen aus dem Bedarf (IDs der Aussagen) und welche davon
    ein Mitglied eines der beiden Teams beantwortet hat (``zu``, nur Aussagen, nie wer).
    Nichts zur Person. Geloescht nach 400 Tagen.
    """

    __tablename__ = "team_duelle"

    saison = Column(String(20), primary_key=True)
    woche = Column(Date, primary_key=True)
    team_a = Column(String(40), primary_key=True)
    team_b = Column(String(40), nullable=False)
    # Schluessel aus domain/themen.py; null ohne Bedarf
    thema = Column(String(64), nullable=True)
    liste = Column(ARRAY(String(36)), nullable=False, server_default=text("'{}'"))
    zu = Column(ARRAY(String(36)), nullable=False, server_default=text("'{}'"))


class TeamDuellEinstellungZeile(Base):
    """
    Was ein Admin je Team zum Duell der Woche festhaelt (Jura 10.12.2026, Teams nach
    Gruppe): ``nicht_im_duell`` setzt den Widerspruch einer Gruppenleitung um; das Team
    wird nie gepaart und erscheint bei keinem anderen Team. ``info_am``: der Tag, an dem
    die einmalige Info an die Gruppenleitung eines bestehenden Teams nach Gruppe
    verschickt ist (nur Nachweis fuer Admins, kein Name). Ohne Zeile: im Duell, keine
    Info vermerkt. Benannt und geloescht mit dem Team (repositories/team_repository.py
    TEAM_TABELLEN, team_fortschritt_repository.py ``team_loeschen``). Nichts zur Person.
    Tabelle aus postgres-app/migrations/2026-12-10-team-duelle.sql.
    """

    __tablename__ = "team_duell_einstellungen"

    team_name = Column(String(40), primary_key=True)
    saison = Column(String(20), primary_key=True)
    nicht_im_duell = Column(
        Boolean, nullable=False, default=False, server_default=text("false")
    )
    info_am = Column(Date, nullable=True)


class VarianteZeile(Base):
    """Die Verknuepfung "beruht auf" (Glossar "Variante", #356).

    Eine Zeile je Variante: Jemand hat das Original als Vorlage genommen und einen
    eigenen Beitrag gespeichert. Variante und Original sind Beitraege desselben Typs
    im Suchindex; hier stehen nur ihre IDs, keine Kennung und kein Zeitpunkt. Wer die
    Variante gespeichert hat, steht an ihr selbst (``original_author``).

    Loescht der Autor die Variante, geht die Zeile mit (api/v1/content.py), damit
    "N Varianten" am Original nur zaehlt, was es noch gibt.
    """

    __tablename__ = "varianten"

    variante_id = Column(SQLUUID(as_uuid=True), primary_key=True)
    original_id = Column(SQLUUID(as_uuid=True), nullable=False)

    __table_args__ = (Index("idx_varianten_original_id", "original_id"),)


class AussageThemaZeile(Base):
    """Ein Thema an einer Aussage, aus der festen Liste (domain/themen.py).

    Je Aussage hoechstens drei Zeilen; das prueft AussageThemenService, nicht die
    Tabelle. zuordnungsart unterscheidet die Zuordnung von Hand von der aus einem
    Vorschlag. Traegt bewusst weder Kennung noch Zeitpunkt: Die Zuordnungen von
    Hand sind das Testset fuer Themenvorschlaege und sollen ohne Personendaten
    exportierbar sein (services/aussage_themen_service.py).
    """

    __tablename__ = "aussage_themen"

    statement_id = Column(SQLUUID(as_uuid=True), primary_key=True)
    thema = Column(String(40), primary_key=True)
    zuordnungsart = Column(
        String(20), nullable=False, server_default=text("'von_hand'")
    )


class ThemenRedaktionLeerZeile(Base):
    """
    Eine Aussage, deren Themen die Redaktion alle entfernt hat (Schalter
    ``themen_gemeinsam``): Stimmen setzen dort nichts mehr. Ohne Personenbezug.
    """

    __tablename__ = "themen_redaktion_leer"

    statement_id = Column(SQLUUID(as_uuid=True), primary_key=True)


class ContentReport(Base):
    """Track user reports of inappropriate or problematic content."""

    __tablename__ = "content_reports"

    id = Column(
        SQLUUID(as_uuid=True),
        primary_key=True,
        server_default=text("gen_random_uuid()"),
    )
    content_id = Column(SQLUUID(as_uuid=True), nullable=False)
    content_type = Column(String(50), nullable=False)
    reported_by_user_id = Column(String(255), nullable=True)
    reported_by_session_id = Column(String(255), nullable=True)
    reason = Column(String(100), nullable=False)
    description = Column(Text, nullable=True)
    status = Column(String(20), server_default="pending", nullable=False)
    created = Column(DateTime(timezone=True), server_default=func.now(), nullable=False)
    reviewed_by = Column(String(255), nullable=True)
    reviewed_at = Column(DateTime(timezone=True), nullable=True)
    resolution_notes = Column(Text, nullable=True)
    # Angaben nach Art. 16 Abs. 2 DSA (#438): Name und E-Mail-Adresse freiwillig,
    # die Erklaerung guten Glaubens Pflicht. NULL bei Meldungen von vor #438.
    # Der DSA gilt fuer Gut gesagt (entschieden in #438).
    melder_name = Column(String(MELDER_NAME_MAX), nullable=True)
    melder_email = Column(String(MELDER_EMAIL_MAX), nullable=True)
    guter_glaube = Column(Boolean, nullable=True)
    # Eigene Nachricht eines Admins an die meldende Person, beim Abweisen oder Sperren
    # (16.12.2026); geht zusaetzlich zum festen Text in die Mail (meldung_mitteilen.py).
    # Nur an Meldungen mit Adresse; geht mit der Meldung nach ihrer Frist.
    nachricht_an_melder = Column(Text, nullable=True)

    # Indexes and constraints
    __table_args__ = (
        Index("idx_content_reports_content_id", "content_id"),
        Index("idx_content_reports_status", "status"),
        Index("idx_content_reports_created", "created"),
        CheckConstraint(
            "(reported_by_user_id IS NOT NULL OR reported_by_session_id IS NOT NULL)",
            name="check_reporter_exists",
        ),
    )


class Sperre(Base):
    """Eine Sperre eines Beitrags: Sperrgrund, Begruendung und Widerspruch (#448).

    Je Beitrag hoechstens eine Sperre ohne aufgehoben_am. ``autor`` ist die Kennung
    der Person, die den Beitrag eingestellt hat, zum Zeitpunkt der Sperre; nur sie
    sieht die Sperrnachricht und darf widersprechen. Ohne ``autor`` gibt es niemanden,
    dem die Nachricht gezeigt werden kann (Glossar „Sperrnachricht“). Aufgehobene
    Sperren loescht der taegliche Lauf nach ihrer Frist
    (services/loeschfristen_service.py).
    """

    __tablename__ = "sperren"

    id = Column(
        SQLUUID(as_uuid=True),
        primary_key=True,
        server_default=text("gen_random_uuid()"),
    )
    content_id = Column(SQLUUID(as_uuid=True), nullable=False)
    sperrgrund = Column(String(40), nullable=False)
    begruendung = Column(Text, nullable=False)
    gesperrt_von = Column(String(255), nullable=True)
    gesperrt_am = Column(
        DateTime(timezone=True), server_default=func.now(), nullable=False
    )
    autor = Column(String(255), nullable=True)
    aufgehoben_am = Column(DateTime(timezone=True), nullable=True)
    widerspruch = Column(Text, nullable=True)
    widerspruch_am = Column(DateTime(timezone=True), nullable=True)
    # Ergebnis der erneuten Pruefung nach einem Widerspruch: "sperre_bleibt" oder
    # "entsperrt"; leer, solange der Widerspruch offen ist oder keiner vorliegt.
    pruefergebnis = Column(String(20), nullable=True)
    pruefung_begruendung = Column(Text, nullable=True)
    geprueft_von = Column(String(255), nullable=True)
    geprueft_am = Column(DateTime(timezone=True), nullable=True)

    __table_args__ = (
        Index(
            "idx_sperren_aktiv_je_beitrag",
            "content_id",
            unique=True,
            postgresql_where=text("aufgehoben_am IS NULL"),
        ),
        Index("idx_sperren_autor", "autor"),
        Index("idx_sperren_aufgehoben_am", "aufgehoben_am"),
    )


class Einwurf(Base):
    """
    Ein Einwurf in den Fangkorb: Link, Screenshot-URL oder ein Satz, roh, wie
    eingeworfen.

    Bewusst eine eigene Tabelle und kein Qdrant-Inhalt (siehe docs/archiv/ROHINPUT.md):
    Ein Einwurf wird nie gesucht oder kopiert, aber sein Zustand aendert sich - und
    eine spaetere Zuweisung ("ich nehm das") ist ein Wettlauf zweier Nutzer um
    dieselbe Zeile, den nur eine Transaktion entscheidet.

    submitted_by ist absichtlich nullable: der geplante Instagram-Share-Eingang
    kommt ohne Browser-Session an. Heute schreibt der Web-Eingang immer eine
    Nutzerkennung.
    """

    __tablename__ = "raw_inputs"

    id = Column(
        SQLUUID(as_uuid=True),
        primary_key=True,
        server_default=text("gen_random_uuid()"),
    )
    content = Column(Text, nullable=True)
    url = Column(Text, nullable=True)
    image_url = Column(Text, nullable=True)
    submitted_by = Column(String(255), nullable=True)
    source_channel = Column(String(50), server_default="web", nullable=False)
    status = Column(String(20), server_default="open", nullable=False)
    created_at = Column(
        DateTime(timezone=True), server_default=func.now(), nullable=False
    )
    # Wer als Erste/r einen Satz gespeichert hat. Weitere Saetze anderer Personen
    # aendern das nicht; wer den Einwurf mit einem Beitrag verknuepft hat (der
    # Ausformulierer), steht an der Verknuepfung (raw_input_content_links.created_by).
    destilled_by = Column(String(255), nullable=True)
    # Kennung des CC0-Hinweises beim Einwerfen (#431, domain/cc0_hinweis.py);
    # NULL bei Einwuerfen von davor und aus Kanaelen ohne Formular.
    cc0_wortlaut = Column(String(64), nullable=True)
    # Goldnugget oder Braunbrocken (domain/models/einwurf.py, EinwurfArt); Einwuerfe von
    # vor der Fundstueck-Feature sind Gold. Migration: 2026-12-17-fundstueck-art.sql.
    art = Column(String(10), server_default="gold", nullable=False)

    __table_args__ = (
        Index("idx_raw_inputs_status", "status"),
        Index("idx_raw_inputs_art", "art"),
        Index("idx_raw_inputs_created_at", "created_at"),
        Index("idx_raw_inputs_submitted_by", "submitted_by"),
        # Ein leerer Einwurf ist kein Einwurf. Es ist die einzige inhaltliche
        # Pflicht, die der Fangkorb vertraegt - alles Weitere waere schon
        # Destillieren.
        CheckConstraint(
            "(content IS NOT NULL OR url IS NOT NULL OR image_url IS NOT NULL)",
            name="check_raw_input_not_empty",
        ),
    )


class EinwurfThemaZeile(Base):
    """
    Ein Thema an einem Einwurf, aus der festen Liste (domain/themen.py), gewaehlt beim
    Einwerfen. Je Einwurf hoechstens zwei; das prueft das DTO (EinwerfenRequest), nicht
    die Tabelle.

    Eine eigene Tabelle wie bei den Aussagen (aussage_themen) statt einer Spalte an
    raw_inputs: Die Zeilen gehen per CASCADE mit dem Einwurf (Loeschfrist,
    Loeschkommando), und raw_inputs braucht keine Migration. Traegt weder Kennung noch
    Zeitpunkt; wer gewaehlt hat, steht schon am Einwurf (submitted_by).
    """

    __tablename__ = "einwurf_themen"

    raw_input_id = Column(
        SQLUUID(as_uuid=True),
        ForeignKey("raw_inputs.id", ondelete="CASCADE"),
        primary_key=True,
    )
    thema = Column(String(40), primary_key=True)


class BraunbrockenWegSumme(Base):
    """
    Lagebild ohne Personen (Fundstueck-Feature, Jura 17.12.2026, Entscheidung des Maintainers
    "C Nur Summen"): wie oft ein Weg an einem Braunbrocken in einem Monat gewaehlt wurde. Nur
    Monat, Weg und Anzahl: keine Kennung, kein Einwurf, keine Zeit genauer als der Monat.
    Welchen Weg eine Person waehlt, speichert Gut gesagt nicht. Zahlen unter
    ``LAGEBILD_AB`` zeigt niemand (EinwurfRepository.lagebild). Keine Loeschfrist: Die
    Zahlen bleiben nach der Loeschfrist des Einwurfs bestehen (DSE, Loeschkonzept).
    """

    __tablename__ = "braunbrocken_wege_summen"

    # Erster Tag des Monats (UTC)
    monat = Column(Date, primary_key=True)
    weg = Column(String(20), primary_key=True)
    anzahl = Column(Integer, nullable=False, server_default=text("0"))


class EinwurfZiel(Base):
    """
    Wohin ein Fund ausser in einen Beitrag gegangen ist (Fundstueck-Feature): heute nur
    ``art = 'herkunft'``, ein Goldnugget haengt als "Dazu passt ein Fundstueck" an einem
    vorhandenen Beitrag (Schalter ``fund_als_herkunft``); ``ziel_id`` ist der Beitrag. Die
    Person, die verknuepft hat, oder ein Admin kann die Verknuepfung loesen. Der Weg
    Antworten ist ein normaler Beitrag und haengt nicht am Fund.

    Nicht "Ausformuliert in" (raw_input_content_links): Dort entsteht ein Beitrag aus dem
    Fund, und der Einwurf ist damit ausformuliert. ``ziel_id`` zeigt in Qdrant und ist kein
    Fremdschluessel. ``created_by`` ist die Person, die verknuepft hat.
    """

    __tablename__ = "einwurf_ziele"

    raw_input_id = Column(
        SQLUUID(as_uuid=True),
        ForeignKey("raw_inputs.id", ondelete="CASCADE"),
        primary_key=True,
    )
    art = Column(String(20), primary_key=True)
    ziel_id = Column(SQLUUID(as_uuid=True), primary_key=True)
    created_by = Column(String(255), nullable=True)
    created_at = Column(
        DateTime(timezone=True), server_default=func.now(), nullable=False
    )

    __table_args__ = (Index("idx_einwurf_ziele_ziel_id", "ziel_id"),)


class AusformuliertIn(Base):
    """
    Ausformuliert in (Glossar): die Verknuepfung zwischen einem Einwurf und dem Beitrag, mit dem er ausformuliert
    wurde: einem neu gespeicherten oder, bei einer Dublette, dem vorhandenen.

    Geschrieben wird sie, wenn der Destillier-Ablauf den Einwurf mit dem Beitrag
    verknuepft (``PATCH /rawinput/{id}/status``). Sie existiert von Anfang an, weil die
    Beziehung n:m ist: ein Einwurf kann mit einem Kommentar *und* einer
    Hintergrundinfo verknuepft sein, und ein Beitrag mit mehreren Einwuerfen. Ein Feld
    ``resulting_content_id`` auf ``raw_inputs`` waere billiger und genau die
    Blockade, die spaeter teuer wird (docs/archiv/ROHINPUT.md, Abschnitt 6).

    ``content_id`` zeigt auf einen Qdrant-Punkt und ist deshalb kein Fremdschluessel;
    ``raw_input_id`` ist einer, mit ON DELETE CASCADE, damit ein Loeschen aus
    Datenschutzgruenden oder nach der Loeschfrist (services/loeschfristen_service.py)
    keine Verweise auf Nichts hinterlaesst.

    ``created_by`` haelt fest, *wer* verknuepft hat: den Ausformulierer. Das ist die
    Rolle, die ``last_modified_by`` am Beitrag nicht bewahrt, und die Voraussetzung
    dafuer, spaeter Autor und Ausformulierer getrennt anzuerkennen: Bei einem
    vorhandenen Beitrag wird der Ausformulierer nicht dessen Autor.
    """

    __tablename__ = "raw_input_content_links"

    id = Column(
        SQLUUID(as_uuid=True),
        primary_key=True,
        server_default=text("gen_random_uuid()"),
    )
    raw_input_id = Column(
        SQLUUID(as_uuid=True),
        ForeignKey("raw_inputs.id", ondelete="CASCADE"),
        nullable=False,
    )
    content_id = Column(SQLUUID(as_uuid=True), nullable=False)
    created_by = Column(String(255), nullable=True)
    created_at = Column(
        DateTime(timezone=True), server_default=func.now(), nullable=False
    )
    # Welcher Satz ausformuliert wurde. SET NULL, weil ein geleerter Satz seine
    # Zeile loescht - die Verknuepfung mit dem Beitrag bleibt trotzdem bestehen.
    draft_id = Column(
        SQLUUID(as_uuid=True),
        ForeignKey("raw_input_drafts.id", ondelete="SET NULL"),
        nullable=True,
    )
    # Typ des Beitrags (ContentType-Wert); die Fangkorb-Karte nimmt dessen Farbe an.
    # NULL bei Verknuepfungen aus der Zeit vor Fangkorb v2.
    content_type = Column(String(50), nullable=True)

    __table_args__ = (
        Index("idx_raw_input_links_raw_input_id", "raw_input_id"),
        Index("idx_raw_input_links_content_id", "content_id"),
        Index("idx_raw_input_links_draft_id", "draft_id"),
        # Dieselbe Paarung nur einmal - zweimal verknuepft zaehlt spaeter sonst
        # doppelt.
        Index(
            "idx_raw_input_links_unique",
            "raw_input_id",
            "content_id",
            unique=True,
        ),
    )


class Satz(Base):
    """
    Der Satz einer Person zu einem Einwurf ("Was ist der Punkt? Ein Satz.").

    Gehoert zu (Einwurf, Person) und nicht zum Einwurf allein: mehrere Leute
    duerfen denselben Einwurf gleichzeitig destillieren, jede Person mit ihrem
    eigenen Satz. Aus dem Satz wird spaeter der Titel des Beitrags; das Limit
    (120 Zeichen, wie der Titel) prueft das DTO, nicht die Datenbank.

    Gespeichert wird per Upsert auf den eindeutigen Index (raw_input_id, user_id).
    Ein leerer Satz wird nicht abgelegt: dann wird die Zeile geloescht statt ""
    abzulegen, damit "hat einen eigenen Satz" genau eine Bedeutung hat.
    """

    __tablename__ = "raw_input_drafts"

    id = Column(
        SQLUUID(as_uuid=True),
        primary_key=True,
        server_default=text("gen_random_uuid()"),
    )
    raw_input_id = Column(
        SQLUUID(as_uuid=True),
        ForeignKey("raw_inputs.id", ondelete="CASCADE"),
        nullable=False,
    )
    user_id = Column(String(255), nullable=False)
    sentence = Column(Text, nullable=False)
    # Kennung des CC0-Hinweises beim letzten Speichern des Satzes (#431); NULL bei
    # Saetzen von davor.
    cc0_wortlaut = Column(String(64), nullable=True)
    updated_at = Column(
        DateTime(timezone=True), server_default=func.now(), nullable=False
    )
    # Satz-Feed (domain/satz_feed.py): Freigabe der Autorin "Ja, ohne Namen auf die
    # Startseite", Zeitpunkt und Kennung des Erklaerungstexts als Nachweis (Art. 7 Abs. 1
    # DSGVO; die Nutzerkennung steht in user_id). NULL: nicht freigegeben. Aendern des
    # Satzes oder "Von der Startseite nehmen" setzt beides auf NULL.
    startseite_freigabe_am = Column(DateTime(timezone=True), nullable=True)
    startseite_wortlaut = Column(String(64), nullable=True)

    __table_args__ = (
        Index("idx_raw_input_drafts_user_id", "user_id"),
        # Fast alle Saetze sind nicht freigegeben: nur die freigegebenen im Index
        Index(
            "idx_raw_input_drafts_startseite",
            "startseite_freigabe_am",
            postgresql_where=text("startseite_freigabe_am IS NOT NULL"),
        ),
        # Genau ein Satz je Person und Einwurf - der Upsert haengt daran.
        Index(
            "idx_raw_input_drafts_unique",
            "raw_input_id",
            "user_id",
            unique=True,
        ),
    )


class StartseiteSperre(Base):
    """
    Satz-Feed: Ein Admin hat den Satz dieser Person zu diesem Einwurf mit "Aus dem
    Feed nehmen" von der Startseite genommen. Haengt an (Einwurf, Person) und nicht an
    der Satz-ID: Leert die Autorin den Satz und schreibt ihn neu, bekommt er eine neue
    ID, die Sperre gilt weiter. Im Fangkorb bleibt der Satz. Die Autorin sieht am Satz
    den Grund und ihre Rechtsbehelfe (Art. 17 DSA). Geht mit dem Einwurf
    (CASCADE) und mit der Person (Loeschkommando, Loeschauftrag).
    """

    __tablename__ = "startseite_sperren"

    raw_input_id = Column(
        SQLUUID(as_uuid=True),
        ForeignKey("raw_inputs.id", ondelete="CASCADE"),
        primary_key=True,
    )
    user_id = Column(String(255), primary_key=True)
    gesperrt_am = Column(
        DateTime(timezone=True), server_default=func.now(), nullable=False
    )
    # Sperrgrund (domain/models/sperrgrund.py); die Autorin sieht ihn am Satz
    # (Art. 17 DSA, Jura-Diff-Pruefung 08.12.2026)
    grund = Column(String(40), nullable=False)

    __table_args__ = (Index("idx_startseite_sperren_user_id", "user_id"),)


class User(Base):
    """
    Der Anzeigename einer Person, wie Karten ihn beim Autor und Einwerfer zeigen.

    Einzige Stelle, an der ein Name gespeichert wird: Beitraege in Qdrant und
    Einwuerfe tragen nur die Kennung, der Name wird beim Ausliefern dazugelesen.
    Abgeleitet wird er im BFF aus den Claims ("Anna B.") und kommt im Header
    X-User-Display-Name an; hier wird er nur abgelegt
    (services/anzeigename_service.py). Eine Person ohne Zeile hat keinen Namen,
    die Karte zeigt dann "Mitglied".

    Neue Tabelle: create_all legt sie beim Start an. Das Skript
    postgres-app/migrations/2026-10-11-anzeigenamen.sql dokumentiert das Schema.
    """

    __tablename__ = "users"

    user_id = Column(String(255), primary_key=True)
    anzeigename = Column(String(100), nullable=False)
    aktualisiert_am = Column(
        DateTime(timezone=True), server_default=func.now(), nullable=False
    )


class GeseheneNutzung(Base):
    """
    Wie oft die Beitraege einer Person genutzt waren, als sie es zuletzt gezeigt
    bekam: der Stand fuer die Rueckmeldung beim Anmelden ("Seit deinem letzten Besuch
    wurden deine Beitraege N-mal genutzt", #349). N ist die Nutzung jetzt minus
    dieser Stand.

    Bewusst ein Zaehlerstand und kein Zeitpunkt: Die Tabelle haelt nicht fest, wann
    jemand die App geoeffnet hat, und haengt nicht an der Frist der usage_events.

    Neue Tabelle: create_all legt sie beim Start an. Das Skript
    postgres-app/migrations/2026-10-27-gesehene-nutzung.sql dokumentiert das Schema.
    Loeschen: docs/LOESCHKONZEPT.md, Schritt 2.
    """

    __tablename__ = "gesehene_nutzung"

    user_id = Column(String(255), primary_key=True)
    nutzung = Column(Integer, nullable=False)
    # Wie viele Einwuerfe anderer es gab, als die Person zuletzt da war ("Seit deinem
    # letzten Besuch" auf der Startseite). Ebenfalls ein Zaehlerstand, kein Zeitpunkt.
    # NULL: noch nie gezaehlt; der erste Besuch nennt dann nichts als neu.
    # Migration: postgres-app/migrations/2026-11-13-gesehene-einwuerfe.sql.
    einwuerfe = Column(Integer, nullable=True)
    # Wirkungs-Echo (#790): die Summe "oeffentlich gepostet" der eigenen Beitraege beim
    # letzten Besuch; die Startseite nennt nur den Zuwachs. NULL: noch nie gezeigt (0).
    # Migration: postgres-app/migrations/2026-11-25-790-gesehenes-echo.sql.
    echo = Column(Integer, nullable=True)
    # Danke (#791, Rundgang 28.11. Fund 8): die Summe "Danke" der eigenen Beitraege beim
    # letzten Besuch, wie ``echo``; die Startseite nennt nur den Zuwachs. NULL: 0.
    # Migration: postgres-app/migrations/2026-11-28-gesehenes-danke.sql.
    danke = Column(Integer, nullable=True)


class Art9EinwilligungZeile(Base):
    """
    Eine Art.-9-Einwilligung einer Person (#489): wann sie eingewilligt hat, welchem
    Wortlaut (Kennung aus domain/art9_einwilligung.py) und wann sie widerrufen hat.
    Es gilt die juengste Zeile der Kennung; ohne Zeile, oder ist die juengste
    widerrufen, hat die Person nicht eingewilligt.

    Ein Widerruf setzt ``widerrufen_am``, eine erneute Einwilligung ist eine neue
    Zeile. So bleibt fuer jeden Zeitraum belegt, ob die Verarbeitung auf einer
    Einwilligung beruhte (Art. 7 Abs. 1 DSGVO).

    Neue Tabelle: create_all legt sie beim Start an. Das Skript
    postgres-app/migrations/2026-11-05-art9-einwilligung.sql dokumentiert das Schema.
    Loeschen: docs/LOESCHKONZEPT.md, Schritt 2.
    """

    __tablename__ = "art9_einwilligungen"

    id = Column(SQLUUID(as_uuid=True), primary_key=True, default=uuid.uuid4)
    user_id = Column(String(255), nullable=False)
    wortlaut = Column(String(64), nullable=False)
    eingewilligt_am = Column(DateTime(timezone=True), nullable=False)
    widerrufen_am = Column(DateTime(timezone=True), nullable=True)

    __table_args__ = (
        Index("idx_art9_einwilligungen_user", "user_id", "eingewilligt_am"),
    )


class Art9OhneEinwilligungZeile(Base):
    """
    Die Person ist nach der Anmeldung bewusst ohne Art.-9-Einwilligung weitergegangen
    (UX-Review B2, Entscheidung Maintainer 13.11.2026): je Kennung hoechstens eine Zeile,
    mit dem Wortlaut, der da galt, und dem Zeitpunkt. Damit fuehrt die App nicht bei
    jedem Start wieder auf /einwilligung. Am Konto statt im Browser, bis Paragraf 25
    TDDDG fuer Browser-Eintraege geprueft ist.

    Eine Einwilligung loescht die Zeile, ein Widerruf laesst sie stehen (dann gilt
    ohnehin "widerrufen"). Neue Tabelle: create_all legt sie an; das Skript
    postgres-app/migrations/2026-11-13-art9-ohne-einwilligung.sql dokumentiert das
    Schema. Loeschen: mit dem Konto (docs/LOESCHKONZEPT.md, Schritt 2).
    """

    __tablename__ = "art9_ohne_einwilligung"

    user_id = Column(String(255), primary_key=True)
    wortlaut = Column(String(64), nullable=False)
    entschieden_am = Column(DateTime(timezone=True), nullable=False)


class NutzungsbedingungenZustimmungZeile(Base):
    """
    Eine Zustimmung zu den Nutzungsbedingungen in der App (domain/nutzungsbedingungen.py):
    wer, wann und welchem Stand (Kennung ``JJJJ-MM-TT``). Je Zustimmung eine Zeile, es
    gilt die juengste; eine Zustimmung zu einem neuen Stand ist eine neue Zeile, die
    frueheren bleiben als Nachweis. Kein Widerruf: Wer die Bedingungen nicht mehr will,
    laesst das Konto loeschen.

    Neue Tabelle: create_all legt sie beim Start an. Das Skript
    postgres-app/migrations/2026-11-20-nutzungsbedingungen-zustimmungen.sql dokumentiert
    das Schema. Loeschen: docs/LOESCHKONZEPT.md, Schritt 2.
    """

    __tablename__ = "nutzungsbedingungen_zustimmungen"

    id = Column(SQLUUID(as_uuid=True), primary_key=True, default=uuid.uuid4)
    user_id = Column(String(255), nullable=False)
    stand = Column(String(64), nullable=False)
    zugestimmt_am = Column(DateTime(timezone=True), nullable=False)

    __table_args__ = (
        Index("idx_nutzungsbedingungen_zustimmungen_user", "user_id", "zugestimmt_am"),
    )


class AbzeichenSichtbarkeitZeile(Base):
    """
    Eine Antwort auf die Frage, ob andere Angemeldete die Meilenstein-Abzeichen der
    Person an ihrem Anzeigenamen sehen (#351, GLOSSARY.md "Zustimmung zur
    Sichtbarkeit"). Es gilt die juengste Zeile der Kennung; ``zeigen`` ist die
    Antwort, ``wortlaut`` die Kennung der Frage (domain/abzeichen_sichtbarkeit.py).

    Auch ein Nein ist eine Zeile, damit die App nicht erneut fragt. Jede Aenderung ist
    eine neue Zeile: So bleibt belegt, wann die Person zugestimmt und wann sie
    zurueckgenommen hat (Art. 7 Abs. 1 DSGVO).

    Neue Tabelle: create_all legt sie beim Start an. Das Skript
    postgres-app/migrations/2026-11-09-351-abzeichen-sichtbarkeit.sql dokumentiert
    das Schema. Loeschen: docs/LOESCHKONZEPT.md, Schritt 2.
    """

    __tablename__ = "abzeichen_sichtbarkeit"

    id = Column(SQLUUID(as_uuid=True), primary_key=True, default=uuid.uuid4)
    user_id = Column(String(255), nullable=False)
    zeigen = Column(Boolean, nullable=False)
    wortlaut = Column(String(64), nullable=False)
    beantwortet_am = Column(DateTime(timezone=True), nullable=False)

    __table_args__ = (
        Index("idx_abzeichen_sichtbarkeit_user", "user_id", "beantwortet_am"),
    )


class PunkteEinwilligungZeile(Base):
    """
    Eine Antwort auf die Einwilligung "Punkte und Meilensteine" (#351,
    domain/punkte_einwilligung.py): ``eingewilligt`` ja oder nein, ``wortlaut`` die
    Kennung des Wortlauts, ``beantwortet_am`` der Zeitpunkt, ``ranglistenname`` der
    zufaellige Name (beim ersten Ja gewuerfelt, in jede weitere Zeile uebernommen,
    None vor dem ersten Ja). Es gilt die juengste Zeile
    der Kennung; ein Widerruf ist eine neue Zeile mit nein, damit belegt bleibt, wann
    die Person eingewilligt und wann sie widerrufen hat (Art. 7 Abs. 1 DSGVO).

    Neue Tabelle: create_all legt sie beim Start an. Das Skript
    postgres-app/migrations/2026-11-13-351-punkte-einwilligung.sql dokumentiert das
    Schema. Loeschen: docs/LOESCHKONZEPT.md, Schritt 2.
    """

    __tablename__ = "punkte_einwilligung"

    id = Column(SQLUUID(as_uuid=True), primary_key=True, default=uuid.uuid4)
    user_id = Column(String(255), nullable=False)
    eingewilligt = Column(Boolean, nullable=False)
    wortlaut = Column(String(64), nullable=False)
    beantwortet_am = Column(DateTime(timezone=True), nullable=False)

    __table_args__ = (
        Index("idx_punkte_einwilligung_user", "user_id", "beantwortet_am"),
    )


class RanglisteEinwilligungZeile(Base):
    """
    Eine Antwort auf die Einwilligung zur Rangliste (#793, domain/rangliste.py):
    ``teilnehmen`` ja oder nein, ``mit_anzeigename`` ob die Person statt des
    zufaelligen Ranglistennamens ihren Anzeigenamen gewaehlt hat, ``wortlaut`` die
    Kennung des Wortlauts, ``beantwortet_am`` der Zeitpunkt, ``ranglistenname`` der
    zufaellige Name (beim ersten Ja gewuerfelt, in jede weitere Zeile uebernommen,
    None vor dem ersten Ja). Es gilt die juengste Zeile
    der Kennung; jede Aenderung ist eine neue Zeile, damit belegt bleibt, wann die
    Person eingewilligt und wann sie widerrufen hat (Art. 7 Abs. 1 DSGVO, wie V22).
    Plaetze und Punkte stehen hier nicht, sie werden je Abruf berechnet.

    Neue Tabelle: create_all legt sie beim Start an. Das Skript
    postgres-app/migrations/2026-11-26-rangliste-einwilligung.sql dokumentiert das
    Schema. Loeschen: docs/LOESCHKONZEPT.md, Schritt 2.
    """

    __tablename__ = "rangliste_einwilligung"

    id = Column(SQLUUID(as_uuid=True), primary_key=True, default=uuid.uuid4)
    user_id = Column(String(255), nullable=False)
    teilnehmen = Column(Boolean, nullable=False)
    mit_anzeigename = Column(Boolean, nullable=False)
    wortlaut = Column(String(64), nullable=False)
    beantwortet_am = Column(DateTime(timezone=True), nullable=False)
    ranglistenname = Column(String(64), nullable=True)

    __table_args__ = (
        Index("idx_rangliste_einwilligung_user", "user_id", "beantwortet_am"),
    )


class SpielgefuehlZeile(Base):
    """
    Eine Antwort auf die Frage "Spielgefuehl" (domain/spielgefuehl.py): ``stufe`` eine
    von aus, fuer_mich, rangliste; ``mit_anzeigename`` ob die Person in der Rangliste
    mit ihrem Anzeigenamen statt mit dem Zufallsnamen steht (nur bei Stufe rangliste
    wahr); ``wortlaut`` die Kennung des Wortlauts; ``beantwortet_am`` der Zeitpunkt;
    ``ranglistenname`` der zufaellige Name (beim ersten Mitspielen gewuerfelt, auf
    Wunsch neu gewuerfelt, in jede weitere Zeile uebernommen; None davor). Es gilt die
    juengste Zeile der Kennung; jede Aenderung ist eine neue Zeile, damit belegt
    bleibt, wann die Person welche Stufe gewaehlt hat (Art. 7 Abs. 1 DSGVO). Punkte
    und Plaetze stehen hier nicht, sie werden je Abruf berechnet.

    Neue Tabelle: create_all legt sie beim Start an. Das Skript
    postgres-app/migrations/2026-11-26-spielgefuehl.sql dokumentiert das Schema.
    Loeschen: docs/LOESCHKONZEPT.md, Schritt 2.
    """

    __tablename__ = "spielgefuehl"

    id = Column(SQLUUID(as_uuid=True), primary_key=True, default=uuid.uuid4)
    user_id = Column(String(255), nullable=False)
    stufe = Column(String(16), nullable=False)
    mit_anzeigename = Column(Boolean, nullable=False)
    wortlaut = Column(String(64), nullable=False)
    beantwortet_am = Column(DateTime(timezone=True), nullable=False)
    ranglistenname = Column(String(64), nullable=True)

    __table_args__ = (Index("idx_spielgefuehl_user", "user_id", "beantwortet_am"),)


class RanglisteEinladungZeile(Base):
    """
    Die Einladungskarte zur Rangliste wurde gezeigt (Schalter rangliste_einladung_karte,
    10.12.2026): je Person und ``saison`` eine Zeile, sonst nichts, kein Zeitpunkt und
    keine Antwort ("Zur Spielgefuehl-Wahl" oder "Spaeter" zaehlen nicht). Heute gilt
    jede Zeile: Die Karte kommt nur einmal. ``saison`` ist die Kennung der laufenden
    Saison beim Zeigen, damit eine spaetere Fassung je Saison einmal einladen kann,
    ohne neues Schema.

    Seit 14.12.2026 gibt es Karte, Schalter und Endpunkte nicht mehr. Die alten Zeilen
    loescht postgres-app/migrations/2026-12-16-rangliste-einladung-leeren.sql (#1039);
    neue schreibt niemand, die Tabelle bleibt leer stehen.

    Neue Tabelle: create_all legt sie beim Start an. Das Skript
    postgres-app/migrations/2026-12-10-rangliste-einladung.sql dokumentiert das Schema.
    Loeschen: docs/LOESCHKONZEPT.md, Schritt 2.
    """

    __tablename__ = "rangliste_einladung"

    user_id = Column(String(255), primary_key=True)
    saison = Column(String(64), primary_key=True)


class LoeschauftragZeile(Base):
    """
    Ein Loeschauftrag nach dem Widerruf der Art.-9-Einwilligung (GLOSSARY.md
    "Loeschauftrag"): wessen Mitwirkung den Personenbezug verliert, seit wann, bis
    wann (``frist``, sieben Tage nach dem Anlegen) und wann ein Admin den Loeschablauf
    ausgefuehrt hat (services/loeschauftrag_service.py).

    Je Person hoechstens ein offener Auftrag (Index ``idx_loeschauftraege_offen``):
    Ein zweiter Widerruf legt keinen zweiten an. Erledigte gehen nach ihrer Frist
    (services/loeschfristen_service.py), offene bleiben, bis ein Admin sie ausfuehrt.

    Neue Tabelle: create_all legt sie beim Start an. Das Skript
    postgres-app/migrations/2026-11-13-loeschauftraege.sql dokumentiert das Schema.
    Loeschen: docs/LOESCHKONZEPT.md, Schritt 2 und "Fristen".
    """

    __tablename__ = "loeschauftraege"

    id = Column(SQLUUID(as_uuid=True), primary_key=True, default=uuid.uuid4)
    user_id = Column(String(255), nullable=False)
    angelegt_am = Column(DateTime(timezone=True), nullable=False)
    frist = Column(DateTime(timezone=True), nullable=False)
    erledigt_am = Column(DateTime(timezone=True), nullable=True)

    __table_args__ = (
        Index(
            "idx_loeschauftraege_offen",
            "user_id",
            unique=True,
            postgresql_where=text("erledigt_am IS NULL"),
        ),
        Index("idx_loeschauftraege_erledigt_am", "erledigt_am"),
    )


class BlockierungZeile(Base):
    """
    Wer wen blockiert (GLOSSARY.md "Blockieren", Schalter ``blockieren``): Die Person
    ``user_id`` sieht Kommentare, Hintergrundinfos, Einwuerfe und Saetze von ``blockiert``
    nicht mehr (Posts und Bilder bleiben, sie sind anonym).
    Je Paar hoechstens eine Zeile. Die blockierte Person erfaehrt davon nichts; keine
    Antwort nennt ihr die Zeile, anderen auch nicht.

    Neue Tabelle: create_all legt sie beim Start an. Das Skript
    postgres-app/migrations/2026-12-10-blockierungen.sql dokumentiert das Schema.
    Loeschen: aufheben in "Meine Beitraege"; mit dem Konto beider Seiten
    (person_loeschen.sql).
    """

    __tablename__ = "blockierungen"

    id = Column(SQLUUID(as_uuid=True), primary_key=True, default=uuid.uuid4)
    user_id = Column(String(255), nullable=False)
    blockiert = Column(String(255), nullable=False)
    angelegt_am = Column(DateTime(timezone=True), nullable=False)

    __table_args__ = (
        UniqueConstraint("user_id", "blockiert", name="uq_blockierungen_paar"),
        Index("idx_blockierungen_blockiert", "blockiert"),
    )


class ThemenStimmeZeile(Base):
    """
    Die Themenwahl eines Kontos zu einer Aussage (GLOSSARY.md "Themen gemeinsam
    zuordnen", Schalter ``themen_gemeinsam``). ``erste_themen`` und ``blind`` halten die
    erste Wahl fest, nur sie bringt Punkte; eine leere ``themen`` ist zurueckgenommen.

    Neue Tabelle: create_all legt sie beim Start an. Das Skript
    postgres-app/migrations/2026-12-23-themen-stimmen.sql dokumentiert das Schema.
    Loeschen: nach THEMEN_STIMME_TAGE (Loeschfristen), beim Widerruf der
    Art.-9-Einwilligung und mit dem Konto (person_loeschen.sql).
    """

    __tablename__ = "themen_stimmen"
    __table_args__ = (Index("idx_themen_stimmen_statement", "statement_id"),)

    user_id = Column(String(255), primary_key=True)
    statement_id = Column(SQLUUID(as_uuid=True), primary_key=True)
    themen = Column(ARRAY(String(40)), nullable=False)
    erste_themen = Column(ARRAY(String(40)), nullable=False)
    blind = Column(Boolean, nullable=False)
    tag = Column(Date, nullable=False)


class UebungWunschZeile(Base):
    """
    "Das will ich" (GLOSSARY.md "Das will ich", Schalter ``uebung_wunsch``): wer selbst
    Uebungen vorschlagen moechte, eine Zeile je Kennung mit dem Tag.

    Neue Tabelle: create_all legt sie beim Start an. Das Skript
    postgres-app/migrations/2026-12-22-uebung-wuensche.sql dokumentiert das Schema.
    Loeschen: zuruecknehmen auf der Uebungs-Seite; mit dem Konto (person_loeschen.sql).
    """

    __tablename__ = "uebung_wuensche"

    user_id = Column(String(255), primary_key=True)
    angelegt_am = Column(Date, nullable=False)


class UebungEinreichungZeile(Base):
    """
    Eine eingereichte Uebung (GLOSSARY.md "Einreichung", Schalter ``uebung_einreichen``):
    Inhalt wie beim Kontern-Haeppchen, Status und die Entscheidung der Redaktion. Beim
    Erscheinen wird der Inhalt ohne Kennung nach ``haeppchen`` kopiert.

    Neue Tabelle: create_all legt sie beim Start an. Das Skript
    postgres-app/migrations/2026-12-23-uebung-einreichungen.sql dokumentiert das Schema.
    Loeschen: services/uebung_einreichung_service.py und docs/LOESCHKONZEPT.md.
    """

    __tablename__ = "uebung_einreichungen"

    id = Column(String(36), primary_key=True)
    user_id = Column(String(255), nullable=False, index=True)
    art = Column(String(20), nullable=False)
    inhalt = Column(JSON, nullable=False)
    cc0_wortlaut = Column(String(64), nullable=True)
    status = Column(String(16), nullable=False)
    # Schluessel des Ablehngrunds (GRUENDE), nur bei "abgelehnt"
    grund = Column(String(20), nullable=True)
    eingereicht_am = Column(DateTime(timezone=True), nullable=False)
    entschieden_am = Column(DateTime(timezone=True), nullable=True)
    entschieden_von = Column(String(255), nullable=True)
    vorgezogen = Column(Boolean, nullable=False, server_default=text("false"))
    # Montag der Woche, in der sie erschienen ist
    woche = Column(Date, nullable=True)

    __table_args__ = (
        CheckConstraint(
            "status IN ('offen', 'freigegeben', 'erschienen', 'abgelehnt')",
            name="ck_uebung_einreichungen_status",
        ),
        CheckConstraint(
            "art IN ('antworten', 'nachfragen', 'einladen')",
            name="ck_uebung_einreichungen_art",
        ),
    )


class LoeschantragZeile(Base):
    """
    Ein Loeschantrag (GLOSSARY.md "Loeschantrag"): Die Person hat in der App die
    Loeschung ihres Kontos beantragt, wann und bis wann ein Admin den Ablauf des
    Loeschkonzepts ausfuehrt (``frist``, ein Monat nach Art. 12 Abs. 3 DSGVO).

    Je Person hoechstens ein Antrag mit Kennung (``user_id`` eindeutig): Ein zweiter
    Klick legt keinen zweiten an. Ist die Loeschung ausgefuehrt ("Erledigt" oder
    person_loeschen.sql), bekommt die Zeile ``erledigt_am`` und verliert die Kennung:
    Als Nachweis bleiben nur die Zeitpunkte (Jura 10.12.2026: jeder Auftrag mit Datum
    nachvollziehbar), ERLEDIGTER_LOESCHAUFTRAG_TAGE lang (services/loeschfristen_service.py).

    Zieht die Person den Antrag zurueck ("Zurueckgezogen", Jura 10.12.2026), bleibt nur
    ``zurueckgezogen_am`` (der Tag) als Nachweiszeile: ohne Kennung, ohne beantragt und
    Frist.

    Neue Tabelle: create_all legt sie beim Start an. Die Skripte
    postgres-app/migrations/2026-12-10-loeschantraege.sql und
    2026-12-11-loeschantrag-rueckzug.sql dokumentieren das Schema.
    """

    __tablename__ = "loeschantraege"

    id = Column(SQLUUID(as_uuid=True), primary_key=True, default=uuid.uuid4)
    # NULL, sobald erledigt oder zurueckgezogen (ohne Kennung bleibt nur der Nachweis)
    user_id = Column(String(255), nullable=True, unique=True)
    # NULL nur im Nachweis eines zurueckgezogenen Antrags
    beantragt_am = Column(DateTime(timezone=True), nullable=True)
    frist = Column(DateTime(timezone=True), nullable=True)
    erledigt_am = Column(DateTime(timezone=True), nullable=True)
    zurueckgezogen_am = Column(DateTime(timezone=True), nullable=True)


class LoeschBestaetigungZeile(Base):
    """
    Bestaetigung der Selbstbedienung beim Loeschablauf (GLOSSARY.md "Bestaetigung"):
    Die Person hat ihre Texte gesehen, gewaehlt, was ganz geloescht wird, und dem
    Stehenbleiben des Rests zugestimmt. Je Person und Anlass (widerruf, konto) eine
    Zeile bis zur Kontoloeschung (mvp/scripts/manual/person_loeschen.sql).
    ``bestaetigt_am`` ist leer, solange ein Loeschen nur teilweise gelang: Dann zaehlt
    ``geloescht`` schon mit, die Zustimmung nicht. ``stand`` sind Pruefwerte der Texte,
    die stehen bleiben sollen (art, ID, Wortlaut); er wird mit dem Ausfuehren des
    Auftrags geleert.

    Neue Tabelle: create_all legt sie an; dokumentiert in
    postgres-app/migrations/2026-12-24-loeschablauf.sql.
    """

    __tablename__ = "loesch_bestaetigungen"

    user_id = Column(String(255), primary_key=True)
    anlass = Column(String(16), primary_key=True)
    fassung = Column(String(32), nullable=True)
    bestaetigt_am = Column(DateTime(timezone=True), nullable=True)
    geloescht = Column(Integer, nullable=False, server_default="0")
    behalten = Column(Integer, nullable=False, server_default="0")
    # none_as_null: "kein Stand" ist SQL-NULL (merken unterscheidet danach)
    stand = Column(JSON(none_as_null=True), nullable=True)


class LoeschAdminZaehlerZeile(Base):
    """
    Wie viele Texte ein Admin an einem offenen Loeschauftrag oder -antrag ganz
    geloescht hat, fuer den Vermerk; geht beim Ausfuehren.
    """

    __tablename__ = "loesch_admin_zaehler"

    auftrag_id = Column(SQLUUID(as_uuid=True), primary_key=True)
    geloescht = Column(Integer, nullable=False, server_default="0")


class LoeschVermerkZeile(Base):
    """
    Vermerk ohne Person zu einem ausgefuehrten Loeschablauf: Tag, Anlass, ob die
    Person bestaetigt oder ein Admin von Hand durchgesehen hat, und wie viele Texte
    ganz geloescht wurden. Loeschfrist wie die erledigten Auftraege.
    """

    __tablename__ = "loesch_vermerke"

    id = Column(SQLUUID(as_uuid=True), primary_key=True, default=uuid.uuid4)
    tag = Column(Date, nullable=False)
    anlass = Column(String(16), nullable=False)
    art = Column(String(16), nullable=False)
    geloescht = Column(Integer, nullable=False)


class SchalterZeile(Base):
    """
    Admin-Wert eines Schalters (GLOSSARY.md "Schalter", #708): ob ein Admin ihn
    eingeschaltet hat. Wirksam ist er nur, wenn auch die Obergrenze aus der Umgebung
    an ist (services/schalter_service.py). Fehlt die Zeile, gilt aus.

    Neue Tabelle: create_all legt sie beim Start an. Das Skript
    postgres-app/migrations/2026-11-18-708-schalter.sql dokumentiert das Schema.
    """

    __tablename__ = "schalter"

    name = Column(String(64), primary_key=True)
    an = Column(Boolean, nullable=False)
    geaendert_am = Column(DateTime(timezone=True), nullable=False)
    # Kennung des Admins (GLOSSARY.md "Kennung"), kein Klarname; leer, wenn sein Konto
    # geloescht ist (mvp/scripts/manual/person_loeschen.sql)
    geaendert_von = Column(String(255), nullable=True)
    # Stufe (GLOSSARY.md "Stufe": aus, intern, haelfte, an); leer in Zeilen von vor den
    # Stufen, dann gilt ``an`` (an oder aus). ``an`` steht weiter genau dann, wenn die
    # Stufe "an" ist. Migration 2026-12-19-schalter-stufen.sql.
    stufe = Column(String(10), nullable=True)
    # Salz der Gruppen auf 50/50 (services/schalter_service.py in_neuer_gruppe), sonst leer:
    # Es geht mit dem Verlassen der Stufe.
    salz = Column(String(64), nullable=True)


class SchalterInternZeile(Base):
    """
    intern-Liste der Schalter (GLOSSARY.md "intern-Liste"): Konten, fuer die ein Schalter auf
    der Stufe intern oder 50/50 schon wirkt, zusaetzlich zu den Admins. Nur die Kennung,
    eingetragen von einem Admin auf der Admin-Seite "Schalter". Geht mit dem Konto
    (person_loeschen.sql) und mit dem Austragen.
    """

    __tablename__ = "schalter_intern"

    kennung = Column(String(255), primary_key=True)
    eingetragen_am = Column(DateTime(timezone=True), nullable=False)
    # Kennung des Admins; leer, wenn sein Konto geloescht ist
    eingetragen_von = Column(String(255), nullable=True)


class SchalterWiderspruchZeile(Base):
    """
    Widerspruchsliste der Schalter (GLOSSARY.md "Widerspruchsliste", Art. 21 DSGVO): Konten,
    die der Zuordnung zu einer Vergleichsgruppe per Mail widersprochen haben; sie sehen bis
    zur Stufe "an" den bisherigen Stand. Kennung und Tag des Eingangs, eingetragen von einem
    Admin auf der Admin-Seite "Schalter". Geht mit dem Konto (person_loeschen.sql).
    """

    __tablename__ = "schalter_widerspruch"

    kennung = Column(String(255), primary_key=True)
    # Tag, an dem der Widerspruch einging (Nachweis der Frist, Art. 12 Abs. 3)
    eingegangen_am = Column(Date, nullable=False)
    eingetragen_am = Column(DateTime(timezone=True), nullable=False)
    # Kennung des Admins; leer, wenn sein Konto geloescht ist
    eingetragen_von = Column(String(255), nullable=True)


class SchalterVerlaufZeile(Base):
    """
    Jede Aenderung eines Admin-Werts (#708): welcher Schalter, neuer Wert, wann, von
    welchem Admin (Kennung). Frist: ein Jahr ab ``geaendert_am``
    (services/loeschfristen_service.py, docs/LOESCHKONZEPT.md).
    """

    __tablename__ = "schalter_verlauf"

    id = Column(SQLUUID(as_uuid=True), primary_key=True, default=uuid.uuid4)
    name = Column(String(64), nullable=False)
    an = Column(Boolean, nullable=False)
    geaendert_am = Column(DateTime(timezone=True), nullable=False)
    # Leer, wenn das Konto des Admins geloescht ist (person_loeschen.sql)
    geaendert_von = Column(String(255), nullable=True)
    # Die neue Stufe; leer in Eintraegen von vor den Stufen (dann sagt ``an`` alles)
    stufe = Column(String(10), nullable=True)

    __table_args__ = (Index("idx_schalter_verlauf_geaendert_am", "geaendert_am"),)


class EinstellungZeile(Base):
    """
    Eine Admin-Einstellung mit Textwert (Seite "Schalter"), etwa die aktuelle Saison
    der Teams (services/einstellungen_service.py). Fehlt die Zeile, gilt der Standard.
    """

    __tablename__ = "einstellungen"

    name = Column(String(64), primary_key=True)
    wert = Column(String(255), nullable=False)
    geaendert_am = Column(DateTime(timezone=True), nullable=False)
    # Kennung des Admins; leer, wenn sein Konto geloescht ist (person_loeschen.sql)
    geaendert_von = Column(String(255), nullable=True)


class SaisonZeile(Base):
    """
    Eine Saison mit Gemeinschaftsziel (#782, domain/saisons.py): Name, erster und
    letzter Tag (UTC, beide eingeschlossen) und das Ziel in Widerspruchs-Wochen.
    Saisons ueberschneiden sich nie (prueft repositories/saison_repository.py unter
    einer Tabellensperre), deshalb laeuft an jedem Tag hoechstens eine. Nichts zur
    Person, auch nicht, welcher Admin sie angelegt hat.

    Teamlinks und Mitgliedschaften tragen den Namen als Kopie (Spalte saison), keinen
    Fremdschluessel: Teams gab es vor den Saisons, und vergangene Teams bleiben, auch
    wenn es zu ihrem Saisonnamen keine Zeile hier gibt. Teamlinks tragen dazu die ID
    (einladungen.team_saison_id, Befund 6); benennt ein Admin eine geplante Saison um,
    zieht repositories/saison_repository.py alle Kopien des Namens nach.
    """

    __tablename__ = "saisons"

    id = Column(SQLUUID(as_uuid=True), primary_key=True, default=uuid.uuid4)
    name = Column(String(20), nullable=False)
    beginn = Column(Date, nullable=False)
    ende = Column(Date, nullable=False)
    ziel = Column(Integer, nullable=False)
    angelegt_am = Column(DateTime(timezone=True), nullable=False)

    __table_args__ = (
        UniqueConstraint("name", name="uq_saisons_name"),
        CheckConstraint("ende >= beginn", name="ck_saisons_ende_nach_beginn"),
        CheckConstraint("ziel > 0", name="ck_saisons_ziel_positiv"),
    )


# Hoechstlaenge eines Saal-Spruchs (services/saal_spruch_service.py, Spalte text)
SAAL_SPRUCH_MAX = 200
# Anlass-Titel einer Aktion (GLOSSARY.md "Aktion"): ein Emoji vorn und hoechstens
# ANLASS_TEXT_MAX Zeichen Text; das Emoji darf bis ANLASS_EMOJI_MAX Zeichen haben
# (Variationszeichen, Verbinder). Spalte anlass_titel.
ANLASS_TEXT_MAX = 30
ANLASS_EMOJI_MAX = 10
ANLASS_TITEL_MAX = ANLASS_TEXT_MAX + ANLASS_EMOJI_MAX


class SaalSpruchZeile(Base):
    """
    Der Saal-Spruch eines Tages (services/saal_spruch_service.py): ein oeffentlicher
    Spruch, den ein Admin fuer einen Tag (Europe/Berlin) festlegt, an BDK-Tagen jeden
    Morgen den, der gerade unter BDK-Beitraegen im Netz kursiert. Je Tag hoechstens einer. Nichts zur Person, auch nicht, welcher Admin
    ihn festgelegt hat.

    Neue Tabelle: create_all legt sie beim Start an. Das Skript
    postgres-app/migrations/2026-11-26-saal-sprueche.sql dokumentiert das Schema.
    """

    __tablename__ = "saal_sprueche"

    datum = Column(Date, primary_key=True)
    text = Column(String(SAAL_SPRUCH_MAX), nullable=False)
    # Optionaler Anlass der Aktion, etwa "❄️ Eis am Windrad"; die Startseite heisst dann an
    # diesem Tag "Heute im Netz: <anlass_titel>". Spalte seit
    # postgres-app/migrations/2026-12-12-aktion-anlass.sql.
    anlass_titel = Column(String(ANLASS_TITEL_MAX), nullable=True)
    geaendert_am = Column(DateTime(timezone=True), nullable=False)


# Arten des Kontern-Haeppchens (services/haeppchen_service.py ARTEN, Spalte art)
HAEPPCHEN_ARTEN = ("antworten", "nachfragen", "einladen")


class HaeppchenWoche(Base):
    """
    Wochenzaehler der geuebten Kontern-Haeppchen (#935, Messung "Haeppchen pro Woche"):
    je Woche (Montag) und Art nur die Zahl. Keine Kennung, kein Tipp, keine Richtigkeit,
    keine Adresse; die Admin-Bilanz zeigt die Summe je Woche.
    """

    __tablename__ = "haeppchen_wochen"

    woche = Column(Date, primary_key=True)
    art = Column(String(20), primary_key=True)
    geuebt = Column(Integer, nullable=False)


class HaeppchenTag(Base):
    """
    Geuebte Kontern-Haeppchen je UTC-Tag und Art, nur die Zahl (Jura 23.12.2026), solange
    der Schalter mehr_auswertung wirkt. Keine Kennung, kein Tipp, keine Adresse.
    """

    __tablename__ = "haeppchen_tage"

    tag = Column(Date, primary_key=True)
    art = Column(String(20), primary_key=True)
    geuebt = Column(Integer, nullable=False)


class HaeppchenZeile(Base):
    """
    Ein Kontern-Haeppchen (services/haeppchen_service.py, Schalter ``haeppchen``): je
    Woche (ihr Montag, Europe/Berlin) und Art hoechstens eines, von einem Admin gepflegt.
    Der Inhalt (Aussage, drei Antworten mit Kurzurteil, die beste, Regel, Beispiel,
    Erklaerung, Quelle) steht als JSON, geprueft von ``HaeppchenInhalt``. Nichts zur
    Person, auch nicht, welcher Admin es gepflegt hat; wer uebt, steht hier nicht.
    Erscheinen darf nur ein freigegebenes (``freigegeben``, #933).

    Neue Tabelle: create_all legt sie beim Start an. Das Skript
    postgres-app/migrations/2026-12-08-haeppchen.sql dokumentiert das Schema;
    ``eingereicht`` kam mit 2026-12-23-uebung-einreichungen.sql dazu.
    """

    __tablename__ = "haeppchen"

    woche = Column(Date, primary_key=True)
    art = Column(String(20), primary_key=True)
    inhalt = Column(JSON, nullable=False)
    geaendert_am = Column(DateTime(timezone=True), nullable=False)
    # Entwurf (false) oder freigegeben: Erscheinen darf nur ein freigegebenes; jede
    # Aenderung am Inhalt macht es wieder zum Entwurf (#933, "Wichtel-Entwurf, du nickst").
    freigegeben = Column(Boolean, nullable=False, server_default=text("false"))
    # Aus der Warteschlange der Einreichungen nachgerueckt, nicht gepflegt; ohne Kennung.
    # Bleibt auch nach dem Loeschen der Einreichung und nach einer Korrektur stehen.
    eingereicht = Column(Boolean, nullable=False, server_default=text("false"))

    __table_args__ = (
        CheckConstraint(
            "art IN ('antworten', 'nachfragen', 'einladen')", name="ck_haeppchen_art"
        ),
        CheckConstraint("EXTRACT(ISODOW FROM woche) = 1", name="ck_haeppchen_montag"),
    )


class HaeppchenGeuebtZeile(Base):
    """
    Geuebte Kontern-Haeppchen einer Person (Schalter ``haeppchen_punkte``,
    services/haeppchen_punkte_service.py): je Kennung, Woche (ihr Montag) und Art
    hoechstens eine Zeile mit Woche, Art und den gutgeschriebenen Punkten (15 fuer die
    beste Wahl, 5 fuers Dranbleiben, #931), nie der Tipp selbst. Nur ab Spielgefuehl "Nur
    fuer mich"; daraus rechnet der Punktestand die Haeppchen-Punkte und den Meilenstein
    "Drei Haeppchen".

    Loeschen: nach HAEPPCHEN_GEUEBT_TAGE (Loeschfristen), bei Spielgefuehl "Aus" und
    mit dem Konto (docs/LOESCHKONZEPT.md, Schritt 2).
    """

    __tablename__ = "haeppchen_geuebt"

    user_id = Column(String(255), primary_key=True)
    woche = Column(Date, primary_key=True, index=True)
    art = Column(String(20), primary_key=True)
    punkte = Column(SmallInteger, nullable=False)

    __table_args__ = (
        CheckConstraint(
            "art IN ('antworten', 'nachfragen', 'einladen')",
            name="ck_haeppchen_geuebt_art",
        ),
    )


class AuswertungWiderspruchZeile(Base):
    """
    Widerspruch nach Art. 21 Abs. 6 DSGVO gegen die Admin-Auswertung "Kommen Leute
    wieder?" (#1019, Jura 13.12.2026): je Kennung eine Zeile mit dem Tag des Eingangs.
    Konten mit Zeile zaehlen in repositories/dashboard_repository.py nicht mit, auch nicht
    in der Einstiegs-Auswertung (services/einstiegs_auswertung_service.py). Gepflegt
    per Datenbank-Eintrag, wenn ein Widerspruch per E-Mail kommt
    (mvp/scripts/manual/auswertung_widerspruch.sql); das Schema dokumentiert
    postgres-app/migrations/2026-12-13-auswertung-widerspruch.sql.

    Loeschen: mit dem Konto (docs/LOESCHKONZEPT.md, Schritt 2).
    """

    __tablename__ = "auswertung_widerspruch"

    user_id = Column(String(255), primary_key=True)
    seit = Column(Date, nullable=False)


class SpickzettelZeile(Base):
    """
    Spickzettel im Konto (Schalter ``spickzettel_konto``, ADR 0007, Ergaenzung
    10.12.2026): je Kennung und Kontern-Haeppchen (Woche, Art) eine Zeile mit dem Tag, an
    dem die Regel hineinkam. Kein Text: Regel, Masche und Antwort kommen beim Lesen aus dem
    freigegebenen Haeppchen. Nur mit Art.-9-Einwilligung (dieselbe Linie wie
    ``haeppchen_geuebt``); Spielgefuehl "Aus" aendert nichts, der Spickzettel ist Lernhilfe.

    Loeschen: durch die Person ("Entfernen"), beim Widerruf der Art.-9-Einwilligung, mit dem
    Haeppchen (HaeppchenRepository.loeschen) und mit dem Konto (docs/LOESCHKONZEPT.md,
    Schritt 2). Neue Tabelle: create_all legt sie an; das Skript
    postgres-app/migrations/2026-12-10-spickzettel-konto.sql dokumentiert das Schema.
    """

    __tablename__ = "spickzettel"

    user_id = Column(String(255), primary_key=True)
    woche = Column(Date, primary_key=True)
    art = Column(String(20), primary_key=True)
    tag = Column(Date, nullable=False)

    __table_args__ = (
        CheckConstraint(
            "art IN ('antworten', 'nachfragen', 'einladen')",
            name="ck_spickzettel_art",
        ),
        Index("idx_spickzettel_haeppchen", "woche", "art"),
    )


class HerkunftPruefungZeile(Base):
    """
    Ergebnis von "Herkunft pruefen" (#759) je Herkunft mit Link: zuletzt gesehener
    HTTP-Status, Ergebnis (utils/sicherer_abruf.py), Weiterleitungsziel, wann zuletzt
    geprueft und seit wann der Link auffaellt. Nichts zur Person: keine Kennung, kein
    Beitrag, nur die Adresse, die ohnehin an der Herkunft steht.

    Zeilen zu Herkuenften, die es nicht mehr gibt (geloescht, gesperrt), loescht der
    naechste Lauf (services/herkunft_pruefen.py, docs/LOESCHKONZEPT.md).

    Neue Tabelle: create_all legt sie beim Start an. Das Skript
    postgres-app/migrations/2026-11-22-759-herkunft-pruefung.sql dokumentiert das Schema.
    """

    __tablename__ = "herkunft_pruefung"

    herkunft_id = Column(SQLUUID(as_uuid=True), primary_key=True)
    adresse = Column(String(2048), nullable=False)
    ergebnis = Column(String(32), nullable=False)
    http_status = Column(Integer, nullable=True)
    ziel = Column(String(2048), nullable=True)
    geprueft_am = Column(DateTime(timezone=True), nullable=False)
    auffaellig_seit = Column(DateTime(timezone=True), nullable=True)

    __table_args__ = (Index("idx_herkunft_pruefung_ergebnis", "ergebnis"),)


class AufrufSeiteZeile(Base):
    """
    Seitenaufrufe je UTC-Tag und Seite (#761, Umbau nach Jura 09.12.2026), ohne
    Pseudonym, Adresse oder Kennung. Seite: "start", "suche", "thema|<Schluessel>",
    "beitrag|<ID>".

    Neue Tabelle: create_all legt sie beim Start an. Das Skript
    postgres-app/migrations/2026-12-09-aufrufe-ohne-besucher.sql dokumentiert das
    Schema und leert die fruehere Tabelle mit Tagespseudonymen.
    """

    __tablename__ = "aufrufe_seiten"

    tag = Column(Date, primary_key=True)
    seite = Column(String(200), primary_key=True)
    aufrufe = Column(Integer, nullable=False)


class AufrufHeuteZeile(Base):
    """
    Frueher (#761 bis 09.12.2026): Seitenaufrufe des laufenden Tages je Tagespseudonym.
    Seit dem Umbau ohne Besucher schreibt niemand mehr hinein; die Migration
    2026-12-09-aufrufe-ohne-besucher.sql leert sie. Das Modell bleibt, damit Schema und
    Migrationskette gleich bleiben (entfernen mit einem eigenen Skript).
    """

    __tablename__ = "aufrufe_heute"

    tag = Column(Date, primary_key=True)
    pseudonym = Column(String(64), primary_key=True)
    aufrufe = Column(Integer, nullable=False)


class AufrufTagZeile(Base):
    """Frueher (#761 bis 09.12.2026): Aufrufe und Besucher je Tag; wird nicht mehr beschrieben."""

    __tablename__ = "aufrufe_tage"

    tag = Column(Date, primary_key=True)
    aufrufe = Column(Integer, nullable=False)
    besucher = Column(Integer, nullable=False)


class MigrationsprotokollZeile(Base):
    """
    Welche Migration aus postgres-app/migrations eingespielt ist, eine Zeile je Datei.

    Schreibt nur infrastructure/database/migrationen.py beim Start des Dienstes.
    status ist "eingespielt", "erkannt" (Wirkung schon vorhanden, von Hand
    eingespielt), "fehlgeschlagen" (laeuft beim naechsten Start erneut) oder
    "nachlauf_offen" (festgeschrieben, nur das VACUUM danach fehlt noch). fehler
    haelt nur die erste Zeile der Fehlermeldung, ohne die DETAIL-Zeile mit Werten.

    Kein Skript in migrations/: Die Tabelle muss vor dem ersten Skript da sein,
    eine eigene Datei liefe erst nach allen aelteren. create_all legt sie an.
    """

    __tablename__ = "migrationsprotokoll"

    name = Column(String(200), primary_key=True)
    status = Column(String(20), nullable=False)
    zeitpunkt = Column(
        DateTime(timezone=True), server_default=func.now(), nullable=False
    )
    fehler = Column(Text, nullable=True)


class MerklisteZeile(Base):
    """
    Ein gemerkter Beitrag (#758, GLOSSARY.md "Merkliste"): wer ihn wann zuletzt gemerkt
    hat. Nur die Person selbst sieht ihre Merkliste; Zaehler fuer andere gibt es nicht.
    Erneutes Merken setzt ``gemerkt_am`` neu, die Liste steht nach zuletzt gemerkt.

    Neue Tabelle: create_all legt sie beim Start an. Das Skript
    postgres-app/migrations/2026-11-23-758-merkliste.sql dokumentiert das Schema.
    Loeschen: docs/LOESCHKONZEPT.md, Schritt 2 (mit dem Konto), beim Widerruf der
    Art.-9-Einwilligung und mit dem endgueltig entfernten Beitrag.
    """

    __tablename__ = "merkliste"

    user_id = Column(String(255), primary_key=True)
    content_id = Column(SQLUUID(as_uuid=True), primary_key=True)
    gemerkt_am = Column(DateTime(timezone=True), nullable=False)

    __table_args__ = (
        Index("idx_merkliste_user_gemerkt", "user_id", "gemerkt_am"),
        Index("idx_merkliste_content", "content_id"),
    )


class UpdateMailEinwilligungZeile(Base):
    """
    Eine Antwort auf die Einwilligung "Neuigkeiten per Mail" (Update-Mail,
    domain/update_mail.py): ``eingewilligt`` ja oder nein, ``wortlaut`` die Kennung des
    Wortlauts, ``beantwortet_am`` der Zeitpunkt, ``weg`` woher die Antwort kam ("app"
    oder "link" fuer den Abmeldelink), ``email_bestaetigt`` ob die Adresse des Kontos im
    Realm beim Einwilligen bestaetigt war (None: Realm nicht erreichbar oder nicht
    eingerichtet). Es gilt die juengste Zeile der Kennung; ein Widerruf ist eine neue
    Zeile mit nein (Art. 7 Abs. 1 DSGVO). Die Adresse selbst steht nie hier: Sie wird
    erst beim Versand aus dem Realm gelesen.

    Neue Tabelle: create_all legt sie beim Start an. Das Skript
    postgres-app/migrations/2026-12-09-update-mail.sql dokumentiert das Schema.
    Loeschen: docs/LOESCHKONZEPT.md (mit dem Konto; nach dem Widerruf drei Jahre).
    """

    __tablename__ = "update_mail_einwilligung"

    id = Column(SQLUUID(as_uuid=True), primary_key=True, default=uuid.uuid4)
    user_id = Column(String(255), nullable=False)
    eingewilligt = Column(Boolean, nullable=False)
    wortlaut = Column(String(64), nullable=False)
    beantwortet_am = Column(DateTime(timezone=True), nullable=False)
    weg = Column(String(16), nullable=False)
    email_bestaetigt = Column(Boolean, nullable=True)

    __table_args__ = (
        Index("idx_update_mail_einwilligung_user", "user_id", "beantwortet_am"),
    )


class UpdateMailVersandZeile(Base):
    """
    Ein Versand der Update-Mail: nur Zeitpunkt, Betreff und Anzahlen, nie Adressen oder
    Kennungen. ``laeuft`` bis der Versand durch ist. Der juengste Zeitpunkt sperrt den
    naechsten Versand fuer MINDESTABSTAND_TAGE (domain/update_mail.py).
    """

    __tablename__ = "update_mail_versand"

    id = Column(SQLUUID(as_uuid=True), primary_key=True, default=uuid.uuid4)
    versendet_am = Column(DateTime(timezone=True), nullable=False)
    betreff = Column(String(200), nullable=False)
    anzahl = Column(Integer, nullable=False, default=0)
    fehlgeschlagen = Column(Integer, nullable=False, default=0)
    laeuft = Column(Boolean, nullable=False, default=True)
