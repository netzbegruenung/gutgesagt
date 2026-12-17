"""
DTOs fuer den Fangkorb (Einwuerfe).

Die einzige inhaltliche Pflicht beim Einwerfen ist, dass ueberhaupt etwas
dasteht. Kein Titel, kein Zieltyp - das ist Destillieren und passiert erst im
Destillier-Ablauf (Satz, Status, Ausformuliert in). Optional sind bis zu zwei
Themen aus der festen Liste (domain/themen.py): ein Fingerzeig fuer andere und
beim Ausformulieren die Vorauswahl fuer eine neue Aussage, keine Pflicht.
"""

import datetime
import uuid
from typing import List, Optional

from pydantic import BaseModel, Field, field_validator, model_validator

from domain.cc0_hinweis import Cc0Wortlaut
from domain.models.content_status import ZustandAmEinwurf
from domain.models.content_type import ContentType
from domain.models.einwurf import (
    BraunbrockenWeg,
    EinwurfArt,
    EinwurfStatus,
    EinwurfWeg,
)
from domain.satz_feed import StartseiteWortlaut
from domain.themen import ThemenDesEinwurfs
from dtos.statement import AussageVorabRequest, ThemaDto, themen_dtos
from utils.url_validator import validate_url_security

# Der Satz wird der Titel des Beitrags und hat deshalb dasselbe Limit
# wie der Titel von Kommentar und Hintergrundinfo.
SATZ_LIMIT = 120

# Die Beitragstypen, die aus dem Destillier-Ablauf entstehen koennen.
DESTILLIERBARE_TYPEN = (
    ContentType.COMMENTARY,
    ContentType.GENERIC_TEXT,
    ContentType.POST,
)


def _normalisieren(wert: Optional[str]) -> Optional[str]:
    """Leerraum abschneiden; aus einem leeren Feld wird None, nicht ""."""
    if wert is None:
        return None
    bereinigt = wert.strip()
    return bereinigt or None


def _url_pruefen(url: Optional[str], feldname: str) -> Optional[str]:
    """http/https erzwingen und die Sicherheitspruefung anwenden."""
    if url is None:
        return None
    if not url.lower().startswith(("http://", "https://")):
        raise ValueError(f"{feldname} muss mit http:// oder https:// beginnen")
    ist_gueltig, fehler = validate_url_security(url)
    if not ist_gueltig:
        raise ValueError(f"{feldname}: {fehler}")
    return url


###   Requests   ###


class EinwerfenRequest(BaseModel):
    """
    Ein Einwurf. Mindestens eines von ``content``, ``url``, ``image_url``.

    ``image_url`` verweist auf ein bereits im Netz liegendes Bild - einen
    Datei-Upload gibt es im gesamten Stack nicht (siehe docs/archiv/ROHINPUT.md).
    """

    content: Optional[str] = Field(
        default=None,
        max_length=5000,
        description="Hinweis fuer andere: Freitext zum Link oder der Fund selbst",
    )
    url: Optional[str] = Field(
        default=None, max_length=2000, description="Link auf den Beitrag"
    )
    image_url: Optional[str] = Field(
        default=None,
        max_length=2000,
        description="URL eines bereits erreichbaren Bildes",
    )

    source_channel: Optional[EinwurfWeg] = Field(
        default=None,
        description="Weg, ueber den der Einwurf hereinkam. Ohne Angabe: web",
    )
    # Kennung des CC0-Hinweises, den die Person beim Speichern gesehen hat (#431,
    # domain/cc0_hinweis.py).
    cc0_wortlaut: Cc0Wortlaut = None
    # Bis zu zwei Themen aus der festen Liste; unbekannte, doppelte oder mehr als zwei
    # weist die Pruefung mit 422 ab, bevor etwas gespeichert ist.
    themen: ThemenDesEinwurfs = Field(
        default_factory=list,
        description="Schluessel aus der Themenliste, hoechstens zwei",
    )
    # "Gutes gefunden" oder "Mist gefunden" (Fundstueck-Woche); ohne Angabe Gold, damit
    # eine zwischengespeicherte aeltere App-Version weiter einwerfen kann.
    art: EinwurfArt = EinwurfArt.GOLD

    @field_validator("content", "url", "image_url", mode="before")
    @classmethod
    def leerraum_abschneiden(cls, value):
        return _normalisieren(value) if isinstance(value, str) else value

    @field_validator("url")
    @classmethod
    def url_pruefen(cls, value):
        return _url_pruefen(value, "url")

    @field_validator("image_url")
    @classmethod
    def bild_url_pruefen(cls, value):
        return _url_pruefen(value, "image_url")

    @model_validator(mode="after")
    def mindestens_ein_feld(self):
        if not any([self.content, self.url, self.image_url]):
            raise ValueError(
                "Mindestens eines von content, url oder image_url muss gefuellt sein"
            )
        return self


class GleicherLinkRequest(BaseModel):
    """Der Link aus dem Einwurf-Formular, bevor er eingeworfen ist."""

    url: str = Field(min_length=1, max_length=2000)


class EinwurfThemenRequest(BaseModel):
    """
    Die Themen eines Einwurfs nachtraeglich setzen: ersetzt die bisherigen, eine leere
    Liste entfernt alle. Dieselbe Pruefung wie beim Einwerfen (hoechstens zwei, nur aus
    der Liste, keins doppelt), sonst 422.
    """

    themen: ThemenDesEinwurfs = Field(
        default_factory=list,
        description="Schluessel aus der Themenliste, hoechstens zwei",
    )


class SatzSpeichernRequest(BaseModel):
    """
    Der Satz: "Was ist der Punkt? Ein Satz."

    Leer (oder nur Leerraum) loescht den eigenen Satz.
    """

    sentence: Optional[str] = Field(
        default=None,
        max_length=SATZ_LIMIT,
        description="Der Satz, der spaeter der Titel des Beitrags wird",
    )
    # Kennung des CC0-Hinweises, den die Person beim Speichern gesehen hat (#431,
    # domain/cc0_hinweis.py).
    cc0_wortlaut: Cc0Wortlaut = None

    @field_validator("sentence", mode="before")
    @classmethod
    def leerraum_abschneiden(cls, value):
        return _normalisieren(value) if isinstance(value, str) else value


class StartseiteFreigebenRequest(BaseModel):
    """
    Satz-Feed: "Ja, ohne Namen auf die Startseite" am eigenen Satz. ``wortlaut`` ist die
    Kennung des Erklaerungstexts, den die Person ueber dem Knopf gesehen hat
    (domain/satz_feed.py); eine unbekannte gibt 422. ``sentence`` ist der Satz, den sie
    dabei gesehen hat: Freigegeben wird nur, wenn genau er gespeichert ist (sonst 409).
    """

    wortlaut: StartseiteWortlaut
    sentence: str = Field(min_length=1, max_length=SATZ_LIMIT)

    @field_validator("sentence", mode="before")
    @classmethod
    def leerraum_abschneiden(cls, value):
        return _normalisieren(value) if isinstance(value, str) else value


class StartseiteResponse(BaseModel):
    """Ob der eigene Satz jetzt fuer die Startseite freigegeben ist."""

    freigegeben: bool


class EinwurfStatusRequest(BaseModel):
    """
    Statuswechsel aus dem Destillier-Ablauf.

    Nur zwei Ziele: ``discarded`` (ohne content_id) und ``processed`` (nur mit
    content_id - der Beitrag, mit dem der Einwurf verknuepft wird, neu oder
    vorhanden). ``in_progress`` wird hier nicht
    vergeben: das setzt der erste gespeicherte Satz.

    ``content_type`` ist bei processed optional, damit eine noch zwischengespeicherte
    aeltere App-Version nicht scheitert; ohne ihn bleibt die Karte ungefaerbt.
    """

    status: EinwurfStatus
    content_id: Optional[uuid.UUID] = Field(
        default=None,
        description="Der verknuepfte Beitrag (neu oder vorhanden); Pflicht bei processed",
    )
    content_type: Optional[ContentType] = Field(
        default=None,
        description="Typ des verknuepften Beitrags (commentary, generic_text oder post)",
    )
    draft_id: Optional[uuid.UUID] = Field(
        default=None,
        description=(
            "Der ausformulierte Satz, auch ein fremder zu diesem Einwurf; nur bei "
            "processed. Ohne Angabe der eigene Satz der Person, sofern gespeichert."
        ),
    )

    @model_validator(mode="after")
    def ziel_und_beitrag_passen(self):
        if self.status not in (EinwurfStatus.DISCARDED, EinwurfStatus.PROCESSED):
            raise ValueError("status muss discarded oder processed sein")
        if self.status == EinwurfStatus.PROCESSED and self.content_id is None:
            raise ValueError("processed braucht die content_id des Beitrags")
        if self.status == EinwurfStatus.DISCARDED and (
            self.content_id is not None
            or self.content_type is not None
            or self.draft_id is not None
        ):
            raise ValueError(
                "discarded nimmt keine content_id, keinen content_type und keine draft_id an"
            )
        if (
            self.content_type is not None
            and self.content_type not in DESTILLIERBARE_TYPEN
        ):
            erlaubt = ", ".join(typ.value for typ in DESTILLIERBARE_TYPEN)
            raise ValueError(f"content_type muss einer von {erlaubt} sein")
        return self


class EinwurfArtRequest(BaseModel):
    """Die Art eines Funds aendern: der Einwerfer oder ein Admin."""

    art: EinwurfArt


class WegRequest(BaseModel):
    """
    Einen Weg an einem Braunbrocken waehlen. Antworten geht ueber ``.../aussage``.

    Die Einwurf-ID steht im Body, nicht in der Adresse (Jura 18.12.2026, M3): Das
    Zugriffsprotokoll des Webservers haelt Adresse und Zeit fest, und mit der ID dort
    liesse sich bei Ignorieren ablesen, wer welchen Braunbrocken ignoriert hat.
    """

    einwurf_id: uuid.UUID
    weg: BraunbrockenWeg

    @field_validator("weg")
    @classmethod
    def nicht_antworten(cls, wert: BraunbrockenWeg) -> BraunbrockenWeg:
        if wert == BraunbrockenWeg.ANTWORTEN:
            raise ValueError("Antworten legt eine Aussage an: POST .../aussage")
        return wert


class FundZuAussageRequest(AussageVorabRequest):
    """
    Weg Antworten: Aus dem Braunbrocken wird eine Aussage, die eine Antwort braucht.
    Den Text schreibt die Person in eigenen Worten, ohne Vorbelegung und ohne Namen
    (Jura 17.12.2026); dieselben Grenzen und Themen wie "Aussage vorab", wie dort ohne
    CC0-Wortlaut. Den Hinweis wortgleich zu uebernehmen lehnt der Server ab (422).
    """


class FundAlsHerkunftRequest(BaseModel):
    """Ein Goldnugget als Herkunft an einen vorhandenen Beitrag haengen (Schalter)."""

    content_id: uuid.UUID
    content_type: Optional[ContentType] = None


###   Responses   ###


class SatzAmEinwurfResponse(BaseModel):
    """
    Ein Satz zu einem Einwurf, mit Person und Zeitpunkt der letzten Aenderung.

    ``user_id`` sehen nur Admins; die anderen bekommen ``user_name`` und
    ``ist_eigener_satz`` (services/beitrag_fuer_aufrufer.py, ``SATZ``, #385).
    """

    id: str
    user_id: Optional[str] = None
    # Anzeigename zu user_id; None ohne gespeicherten Namen.
    user_name: Optional[str] = None
    # Ob die aufrufende Person den Satz gespeichert hat; nur angemeldet, sonst None.
    ist_eigener_satz: Optional[bool] = None
    sentence: str
    updated_at: datetime.datetime


class AusformuliertInResponse(BaseModel):
    """
    Ausformuliert in (Glossar): ein Beitrag, mit dem der Einwurf verknuepft ist, neu entstanden oder vorhanden.

    ``processed_by`` ist der Ausformulierer, nicht zwingend der Autor des Beitrags;
    die Kennung sehen nur Admins (#385).
    ``draft_id`` ist der ausformulierte Satz, der eigene oder der einer anderen Person
    zum selben Einwurf; None, wenn dessen Person ihn spaeter geleert hat. ``content_type`` ist None bei Verknuepfungen aus der Zeit
    vor Fangkorb v2.
    ``zustand`` ist der Zustand des Beitrags (#507); None, wenn der Suchindex ihn
    nicht liefern konnte.
    """

    content_id: str
    content_type: Optional[str] = None
    draft_id: Optional[str] = None
    processed_by: Optional[str] = None
    processed_at: datetime.datetime
    zustand: Optional[ZustandAmEinwurf] = None


class EinwurfResponse(BaseModel):
    """
    Ein Einwurf, wie ihn der Fangkorb ausliefert.

    ``drafts`` sind alle Saetze aller Personen, aelteste Aenderung zuerst - sie sind
    fuer alle Angemeldeten sichtbar. ``own_draft`` ist daraus der Satz der
    anfragenden Person. ``links`` sind alle verknuepften Beitraege, aelteste
    zuerst; die processed-Felder beschreiben davon den ersten.

    Kennungen (``submitted_by``, ``destilled_by``, ``processed_by``) sehen nur
    Admins; die anderen bekommen ``submitted_by_name`` und ``ist_eigener_einwurf``
    (services/beitrag_fuer_aufrufer.py, ``EINWURF``, #385).
    """

    id: str
    content: Optional[str] = None
    url: Optional[str] = None
    image_url: Optional[str] = None
    submitted_by: Optional[str] = None
    # Anzeigename zu submitted_by; None ohne gespeicherten Namen.
    submitted_by_name: Optional[str] = None
    # Ob die aufrufende Person den Einwurf eingeworfen hat; nur angemeldet, sonst None.
    ist_eigener_einwurf: Optional[bool] = None
    source_channel: str
    status: EinwurfStatus
    created_at: datetime.datetime
    destilled_by: Optional[str] = None
    own_draft: Optional[str] = None
    # Satz-Feed: eigener Satz fuer die Startseite freigegeben (nur der eigene)
    own_startseite: bool = False
    # Satz-Feed, nur fuer die Autorin: Sperrgrund, wenn die Moderation ihren Satz von der
    # Startseite genommen hat (Art. 17 DSA), und ob er gerade gemeldet ist
    own_startseite_gesperrt: Optional[str] = None
    own_startseite_gemeldet: bool = False
    processed_content_id: Optional[str] = None
    processed_by: Optional[str] = None
    processed_at: Optional[datetime.datetime] = None
    drafts: List[SatzAmEinwurfResponse] = Field(default_factory=list)
    links: List[AusformuliertInResponse] = Field(default_factory=list)
    # Die beim Einwerfen gewaehlten Themen in der Reihenfolge der Themenliste; leer
    # ohne. Schluessel, die nicht mehr in der Liste stehen, fallen weg.
    themen: List[ThemaDto] = Field(default_factory=list)
    # Goldnugget oder Braunbrocken
    art: EinwurfArt = EinwurfArt.GOLD
    # Aussagen, die aus dem Braunbrocken erschienen sind (Weg Antworten), aelteste zuerst.
    # Welche Wege jemand gewaehlt hat, sagt die Antwort nicht: Gut gesagt speichert es
    # nicht (Jura 17.12.2026, "C Nur Summen").
    aussage_ids: List[str] = Field(default_factory=list)
    # Eine Aussage aus dem Weg Antworten wartet noch (Wartezeit des Satz-Feeds)
    aussage_wartet: bool = False
    # Beitraege, an denen der Goldnugget als "Dazu passt ein Fundstueck" haengt (Schalter
    # fund_als_herkunft); nie "Entstanden aus"
    herkunft_ids: List[str] = Field(default_factory=list)

    @field_validator("themen", mode="before")
    @classmethod
    def themen_aus_schluesseln(cls, value):
        """Das Repository liefert Schluessel; nach aussen gehen Name und Motiv mit."""
        if isinstance(value, list) and all(isinstance(v, str) for v in value):
            return themen_dtos(value)
        return value


class EinwerfenResponse(BaseModel):
    id: str


class EinwurfSeiteResponse(BaseModel):
    results_count: int
    results: List[EinwurfResponse]
    total_records_count: int


class GleicherLinkResponse(BaseModel):
    """
    Einwuerfe, deren Link als gleich gilt, neueste zuerst. Daraus zeigt das
    Einwurf-Formular die Stufe und, falls ausformuliert, die Beitraege.
    """

    results: List[EinwurfResponse]


class SatzResponse(BaseModel):
    """Der gespeicherte Satz; ``sentence`` ist None, wenn er geloescht wurde."""

    raw_input_id: str
    sentence: Optional[str] = None
    updated_at: Optional[datetime.datetime] = None


class EmpfehlungResponse(BaseModel):
    """Der empfohlene Weg: ein Vorschlag mit einem Satz Grund und seiner Quelle."""

    weg: BraunbrockenWeg
    grund: str
    # "regel" heute, spaeter "modell" (domain/braunbrocken_empfehlung.py)
    quelle: str


class UebertoenenAntwort(BaseModel):
    """Eine passende Antwort aus Gut gesagt zum Kopieren (Weg Uebertoenen)."""

    id: uuid.UUID
    content_type: ContentType
    title: Optional[str] = None
    text: str


class WegeResponse(BaseModel):
    """
    Was die Ansicht "Welcher Weg passt?" braucht: die Empfehlung und bis zu drei
    passende Antworten fuer Uebertoenen, gesucht ohne Spuren (kein Suchereignis, keine
    Suche ohne Treffer, keine neue Aussage).
    """

    empfehlung: EmpfehlungResponse
    antworten: List[UebertoenenAntwort] = Field(default_factory=list)


class LagebildZeile(BaseModel):
    """Lagebild der Wege: Monat (JJJJ-MM), Weg, Anzahl; nur Zellen ab LAGEBILD_AB."""

    monat: str
    weg: BraunbrockenWeg
    anzahl: int
