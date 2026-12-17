"""
Repository fuer den Fangkorb (Einwuerfe).

Datenzugriff auf ``raw_inputs``, ``raw_input_drafts``,
``raw_input_content_links`` und ``einwurf_themen``: anlegen, auflisten, einzeln lesen, Satz speichern,
Status setzen. Eine Zuweisung ("ich nehm das") gibt es bewusst nicht - mehrere
Personen duerfen denselben Einwurf gleichzeitig destillieren, und ihre Saetze
sind fuer alle Angemeldeten sichtbar.
"""

import logging
import re
import uuid
from collections import defaultdict
from datetime import datetime, timedelta, timezone
from typing import Any, Dict, List, Optional, Sequence

from sqlalchemy import case, delete, desc, exists, func, or_, select
from sqlalchemy.dialects.postgresql import insert

from domain.link_vergleich import gleicher_link, vorfilter_teile
from domain.models.einwurf import (
    AktionNichtErlaubt,
    BraunbrockenWeg,
    EinwurfArt,
    LAGEBILD_AB,
    EinwurfNichtGefunden,
    NurFuerBraunbrocken,
    EinwurfWeg,
    EinwurfStatus,
    SatzNichtGefunden,
    UebergangNichtErlaubt,
    status_nach_satz,
    status_ohne_saetze,
    uebergang_erlaubt,
)
from domain.satz_feed import (
    MELDE_TYP,
    Freigabe,
    FreigegebenerSatz,
    Kandidat,
    uebernimmt_hinweis,
)
from domain.themen import THEMEN
from infrastructure.database.connection import AppDatabase, get_app_database
from infrastructure.database.models import (
    BraunbrockenWegSumme,
    ContentReport,
    Einwurf,
    EinwurfZiel,
    FundAussage,
    EinwurfThemaZeile,
    AusformuliertIn,
    Satz,
    StartseiteSperre,
    User,
)

logger = logging.getLogger(__name__)

# Hoechstens so viele Einwuerfe mit gleichem Link zeigt das Einwurf-Formular.
GLEICHER_LINK_TREFFER = 5
# So viele Kandidaten aus dem groben Vorfilter je Abfrage, neueste zuerst. Mehr
# als die echten Treffer kommen fast nur bei einem nackten Host
# ("https://example.org").
GLEICHER_LINK_SEITE = 200

# Die Themen eines Einwurfs stehen in der Reihenfolge der Themenliste, nicht der Wahl:
# So steht dasselbe Thema auf allen Karten an derselben Stelle.
_THEMEN_RANG = {thema.schluessel: rang for rang, thema in enumerate(THEMEN)}


def _themen_sortiert(schluessel: Sequence[str]) -> List[str]:
    """Nach der Themenliste; was dort nicht (mehr) steht, hinten."""
    return sorted(schluessel, key=lambda s: _THEMEN_RANG.get(s, len(_THEMEN_RANG)))


# Art eines Ziels (EinwurfZiel.art): Goldnugget als "Dazu passt ein Fundstueck"
ZIEL_HERKUNFT = "herkunft"


def _monat(zeit: Optional[datetime] = None):
    """Erster Tag des Monats (UTC): die feinste Zeit im Lagebild der Wege."""
    zeit = zeit or datetime.now(timezone.utc)
    return zeit.astimezone(timezone.utc).date().replace(day=1)


def _gold(art: Optional[str]) -> bool:
    """Ohne Angabe (Zeilen von vor der Fundstueck-Woche im Speicher) ist ein Fund Gold."""
    return (art or EinwurfArt.GOLD.value) == EinwurfArt.GOLD.value


# So lange nach dem Anlegen gilt eine Verknuepfung der Autorin als die, aus der der
# Beitrag entstanden ist (Ausformulieren speichert den Beitrag und verknuepft gleich).
NEU_VERKNUEPFT_FRIST = timedelta(hours=1)


def beim_anlegen_verknuepft(
    verknuepft_von: Optional[str],
    verknuepft_um: Optional[datetime],
    autor: Optional[str],
    angelegt_um: Optional[datetime],
) -> bool:
    """
    Ob eine Verknuepfung die ist, aus der der Beitrag entstand: von seiner Autorin,
    hoechstens NEU_VERKNUEPFT_FRIST nach dem Anlegen. Ohne Autor und Zeitpunkt jede.
    """
    if autor is None or angelegt_um is None:
        return True
    if verknuepft_von != autor or verknuepft_um is None:
        return False

    def utc(zeit: datetime) -> datetime:
        return zeit if zeit.tzinfo else zeit.replace(tzinfo=timezone.utc)

    return utc(verknuepft_um) - utc(angelegt_um) <= NEU_VERKNUEPFT_FRIST


class EinwurfRepository:
    """Repository fuer Einwuerfe im Fangkorb."""

    def __init__(self, db: Optional[AppDatabase] = None):
        """``db``: eine AppDatabase; ohne Angabe die globale."""
        self.db = db if db is not None else get_app_database()

    @staticmethod
    def _to_dict(
        einwurf: Einwurf,
        saetze: Sequence[Satz] = (),
        ausformuliert_in: Sequence[AusformuliertIn] = (),
        current_user: Optional[str] = None,
        themen: Sequence[str] = (),
        ziele: Sequence[EinwurfZiel] = (),
        fund_aussagen: Sequence[FundAussage] = (),
    ) -> Dict[str, Any]:
        """
        In ein Dict uebersetzen, solange die Session noch offen ist.

        ``saetze`` und ``ausformuliert_in`` kommen aelteste zuerst; der erste Eintrag
        liefert die processed-Felder. ``themen`` sind Schluessel.
        """
        eigene = next(
            (
                satz
                for satz in saetze
                if current_user is not None and satz.user_id == current_user
            ),
            None,
        )
        eigener_satz = eigene.sentence if eigene is not None else None
        erste = ausformuliert_in[0] if ausformuliert_in else None
        return {
            "id": str(einwurf.id),
            "content": einwurf.content,
            "url": einwurf.url,
            "image_url": einwurf.image_url,
            "submitted_by": einwurf.submitted_by,
            "source_channel": einwurf.source_channel,
            "status": einwurf.status,
            "created_at": einwurf.created_at,
            "destilled_by": einwurf.destilled_by,
            "own_draft": eigener_satz,
            # Satz-Feed: ob die Person ihren eigenen Satz fuer die Startseite freigegeben
            # hat. Nur fuer den eigenen Satz; fremde Freigaben verraet die Antwort nicht.
            "own_startseite": bool(
                eigene is not None and eigene.startseite_freigabe_am is not None
            ),
            # Der erste Ausformuliert-in-Eintrag: in der Tabelle created_by/created_at, nach aussen
            # processed_*.
            "processed_content_id": str(erste.content_id) if erste else None,
            "processed_by": erste.created_by if erste else None,
            "processed_at": erste.created_at if erste else None,
            "drafts": [
                {
                    "id": str(satz.id),
                    "user_id": satz.user_id,
                    "sentence": satz.sentence,
                    "updated_at": satz.updated_at,
                }
                for satz in saetze
            ],
            "links": [
                {
                    "content_id": str(eintrag.content_id),
                    "content_type": eintrag.content_type,
                    "draft_id": (str(eintrag.draft_id) if eintrag.draft_id else None),
                    "processed_by": eintrag.created_by,
                    "processed_at": eintrag.created_at,
                }
                for eintrag in ausformuliert_in
            ],
            "themen": _themen_sortiert(themen),
            "art": einwurf.art or EinwurfArt.GOLD.value,
            # Weg Antworten: erschienene Aussagen, aelteste zuerst, und ob noch eine in
            # der Wartezeit ist. Wer sie geschrieben hat, sagt die Antwort nicht.
            "aussage_ids": list(
                dict.fromkeys(
                    str(f.aussage_id) for f in fund_aussagen if f.aussage_id is not None
                )
            ),
            "aussage_wartet": any(f.aussage_id is None for f in fund_aussagen),
            # Goldnugget -> "Dazu passt ein Fundstueck" an Beitraegen, aelteste zuerst
            "herkunft_ids": [str(z.ziel_id) for z in ziele if z.art == ZIEL_HERKUNFT],
        }

    def create(
        self,
        content: Optional[str] = None,
        url: Optional[str] = None,
        image_url: Optional[str] = None,
        submitted_by: Optional[str] = None,
        source_channel: str = EinwurfWeg.WEB.value,
        cc0_wortlaut: Optional[str] = None,
        themen: Sequence[str] = (),
        art: str = EinwurfArt.GOLD.value,
    ) -> Dict[str, Any]:
        """
        Einen Einwurf anlegen, mit seinen Themen in derselben Transaktion.

        Args:
            content: Hinweis fuer andere, oder der Fund selbst als Text
            url: Link auf den Beitrag draussen
            image_url: Bild-URL (kein Upload, siehe docs/archiv/ROHINPUT.md)
            submitted_by: Wer eingeworfen hat; None fuer Kanaele ohne Sitzung
            source_channel: Weg ("web", "share" oder "import")
            cc0_wortlaut: Kennung des CC0-Hinweises im Formular (domain/cc0_hinweis.py)
            themen: Schluessel aus der Themenliste, schon geprueft (EinwerfenRequest)
            art: Goldnugget oder Braunbrocken (EinwurfArt)

        Returns:
            Dict[str, Any]: der angelegte Einwurf
        """
        try:
            with self.db.get_session() as session:
                einwurf = Einwurf(
                    content=content,
                    url=url,
                    image_url=image_url,
                    submitted_by=submitted_by,
                    source_channel=source_channel,
                    status=EinwurfStatus.OPEN.value,
                    cc0_wortlaut=cc0_wortlaut,
                    art=art,
                )
                session.add(einwurf)
                if themen:
                    # Die ID vergibt die Datenbank: erst einfuegen, dann die Themen daran.
                    session.flush()
                    session.add_all(
                        EinwurfThemaZeile(raw_input_id=einwurf.id, thema=thema)
                        for thema in themen
                    )
                session.commit()
                session.refresh(einwurf)
                logger.info(
                    f"Einwurf {einwurf.id} angelegt (Kanal: {source_channel}, "
                    f"Art: {art}, Themen: {len(themen)})"
                )
                return self._to_dict(einwurf, themen=themen)
        except Exception as e:
            logger.error(
                f"Fehler beim Anlegen eines Einwurfs: {type(e).__name__}",
                exc_info=True,
            )
            raise

    def get_all(
        self,
        limit: int = 20,
        offset: int = 0,
        status: Optional[str] = None,
        current_user: Optional[str] = None,
        submitted_by: Optional[str] = None,
        art: Optional[str] = None,
        themen: Sequence[str] = (),
        ohne_ignorierte: bool = False,
    ) -> List[Dict[str, Any]]:
        """
        Einwuerfe auflisten: eigene zuerst, dann neueste zuerst.

        Der Fangkorb fragt ohne ``submitted_by``: er ist ein gemeinsamer Vorrat.
        ``current_user`` bestimmt nur die Reihenfolge und welcher Satz als
        ``own_draft`` mitkommt. Nur "Meine Einwuerfe" filtert auf den Einwerfer.
        Sortiert und gefiltert wird in der Datenbank, weil die Liste paginiert ist.

        Args:
            limit: maximale Anzahl
            offset: zu ueberspringende Eintraege
            status: optionaler Filter auf einen Bearbeitungsstand
            current_user: die anfragende Person, oder None
            submitted_by: nur die Einwuerfe dieses Einwerfers, oder alle
            art: nur Goldnuggets oder nur Braunbrocken, oder beide
            themen: nur Einwuerfe mit mindestens einem dieser Themen (Themenfilter
                "Ich kenne mich aus bei"), leer: alle
            ohne_ignorierte: ignorierte Braunbrocken weglassen (Stapel und Liste)

        Ohne ``current_user`` nie Braunbrocken: Sie sind nur fuer Angemeldete da.

        Returns:
            List[Dict[str, Any]]: die Einwuerfe mit Bearbeitungsstand
        """
        try:
            with self.db.get_session() as session:
                query = self._gefiltert(
                    session.query(Einwurf),
                    status=status,
                    submitted_by=submitted_by,
                    art=art,
                    themen=themen,
                    ohne_ignorierte=ohne_ignorierte,
                    angemeldet=current_user is not None,
                )

                reihenfolge = [desc(Einwurf.created_at)]
                if current_user is not None:
                    reihenfolge.insert(
                        0, case((Einwurf.submitted_by == current_user, 0), else_=1)
                    )

                rows = query.order_by(*reihenfolge).limit(limit).offset(offset).all()
                return self._mit_saetzen_und_ausformuliert_in(
                    session, rows, current_user
                )
        except Exception as e:
            logger.error(
                f"Fehler beim Lesen der Einwürfe: {type(e).__name__}", exc_info=True
            )
            raise

    def get_by_id(
        self, raw_input_id: uuid.UUID, current_user: Optional[str] = None
    ) -> Optional[Dict[str, Any]]:
        """Einen Einwurf mit allen Saetzen und Ausformuliert-in-Eintraegen, oder None."""
        try:
            with self.db.get_session() as session:
                row = (
                    session.query(Einwurf)
                    .filter(Einwurf.id == raw_input_id)
                    .one_or_none()
                )
                if row is None:
                    return None
                ergebnis = self._mit_saetzen_und_ausformuliert_in(
                    session, [row], current_user
                )[0]
                if current_user is not None:
                    ergebnis.update(
                        self._startseite_stand(session, raw_input_id, current_user)
                    )
                return ergebnis
        except Exception as e:
            logger.error(
                f"Fehler beim Lesen eines Einwurfs: {type(e).__name__}", exc_info=True
            )
            raise

    def startseite_sperrgrund(
        self, raw_input_id: uuid.UUID, user_id: str
    ) -> Optional[str]:
        """Der Sperrgrund am Satz dieser Person zu diesem Einwurf; None ohne Sperre."""
        with self.db.get_session() as session:
            return self._startseite_stand(session, raw_input_id, user_id)[
                "own_startseite_gesperrt"
            ]

    @staticmethod
    def _startseite_stand(
        session, raw_input_id: uuid.UUID, user_id: str
    ) -> Dict[str, Any]:
        """
        Satz-Feed, nur fuer die Autorin selbst: der Sperrgrund, wenn ein Admin ihren Satz
        aus dem Feed genommen hat (Art. 17 DSA), und ob ihr Satz gerade gemeldet ist.
        """
        grund = (
            session.query(StartseiteSperre.grund)
            .filter(
                StartseiteSperre.raw_input_id == raw_input_id,
                StartseiteSperre.user_id == user_id,
            )
            .scalar()
        )
        gemeldet = (
            session.query(ContentReport.id)
            .join(Satz, ContentReport.content_id == Satz.id)
            .filter(
                Satz.raw_input_id == raw_input_id,
                Satz.user_id == user_id,
                ContentReport.content_type == MELDE_TYP,
                # Nur offene: eine bearbeitete feed_satz-Meldung entsteht beim
                # Herausnehmen, dann gilt die Sperre mit Grund
                ContentReport.status == "pending",
            )
            .first()
            is not None
        )
        return {
            "own_startseite_gesperrt": grund,
            "own_startseite_gemeldet": gemeldet,
        }

    def zu_beitrag(
        self,
        content_id: uuid.UUID,
        current_user: Optional[str] = None,
        autor: Optional[str] = None,
        angelegt_um: Optional[datetime] = None,
    ) -> List[Dict[str, Any]]:
        """
        Die Einwuerfe, aus denen dieser Beitrag entstanden ist, aelteste Verknuepfung
        zuerst, mit allen Saetzen und Ausformuliert-in-Eintraegen. Fuer die Kette an der
        Beitragsseite; leer, wenn der Beitrag nicht aus dem Fangkorb kommt.

        Mit ``autor`` und ``angelegt_um`` zaehlen nur Verknuepfungen, die die Autorin
        selbst binnen NEU_VERKNUEPFT_FRIST nach dem Anlegen gesetzt hat: Wer einen
        vorhandenen Beitrag als Dublette mit einem Einwurf verknuepft, macht Finderin und
        Satz-Autorin nicht zu dessen Vorarbeit (Review #889).
        """
        try:
            with self.db.get_session() as session:
                verknuepft = (
                    session.query(
                        AusformuliertIn.raw_input_id,
                        AusformuliertIn.created_by,
                        AusformuliertIn.created_at,
                    )
                    .filter(AusformuliertIn.content_id == content_id)
                    .order_by(AusformuliertIn.created_at)
                    .all()
                )
                ids = list(
                    dict.fromkeys(
                        eintrag[0]
                        for eintrag in verknuepft
                        if beim_anlegen_verknuepft(
                            eintrag[1], eintrag[2], autor, angelegt_um
                        )
                    )
                )
                if not ids:
                    return []
                rows = session.query(Einwurf).filter(Einwurf.id.in_(ids)).all()
                reihenfolge = {einwurf_id: i for i, einwurf_id in enumerate(ids)}
                rows.sort(key=lambda row: reihenfolge[row.id])
                return self._mit_saetzen_und_ausformuliert_in(
                    session, rows, current_user
                )
        except Exception as e:
            logger.error(
                f"Fehler beim Lesen der Einwuerfe zu einem Beitrag: {type(e).__name__}",
                exc_info=True,
            )
            raise

    def mit_gleichem_link(
        self, url: str, current_user: Optional[str] = None
    ) -> List[Dict[str, Any]]:
        """
        Einwuerfe, deren Link als gleich gilt (``domain.link_vergleich``), neueste
        zuerst, hoechstens ``GLEICHER_LINK_TREFFER``.

        Die Datenbank filtert grob nach den ``vorfilter_teile`` vor; ob ein Link
        wirklich gleich ist, entscheidet danach ``gleicher_link``. Die Kandidaten
        kommen seitenweise, bis genug Treffer da sind - ohne feste Grenze, damit
        auch ein alter Einwurf gefunden wird, wenn viele andere den Vorfilter
        passieren (nackter Host). Eine eigene Spalte fuer die Vergleichsform
        braeuchte eine Migration samt Nachtrag fuer alle vorhandenen Einwuerfe.
        """
        teile = vorfilter_teile(url)
        if teile is None:
            return []
        vorfilter = [
            Einwurf.url.ilike(
                "%" + re.sub(r"([\\%_])", r"\\\1", teil) + "%", escape="\\"
            )
            for teil in teile
        ]
        try:
            with self.db.get_session() as session:
                query = (
                    session.query(Einwurf)
                    .filter(*vorfilter)
                    .order_by(desc(Einwurf.created_at), desc(Einwurf.id))
                )
                treffer: List[Einwurf] = []
                seite = 0
                while len(treffer) < GLEICHER_LINK_TREFFER:
                    kandidaten = (
                        query.offset(seite * GLEICHER_LINK_SEITE)
                        .limit(GLEICHER_LINK_SEITE)
                        .all()
                    )
                    treffer += [r for r in kandidaten if gleicher_link(url, r.url)]
                    if len(kandidaten) < GLEICHER_LINK_SEITE:
                        break
                    seite += 1
                return self._mit_saetzen_und_ausformuliert_in(
                    session, treffer[:GLEICHER_LINK_TREFFER], current_user
                )
        except Exception as e:
            logger.error(
                f"Fehler bei der Suche nach gleichem Link: {type(e).__name__}",
                exc_info=True,
            )
            raise

    def count_von_anderen(self, user_id: str, nur_offene: bool = False) -> int:
        """
        Anzahl der Einwuerfe, die nicht von ``user_id`` stammen, auch die ohne
        Einwerfer (Kanaele ohne Sitzung). Ohne ``nur_offene`` in jedem Stand: der
        Zaehlerstand fuer "neue Einwuerfe im Fangkorb" (GeseheneNutzungRepository).
        Mit ``nur_offene`` nur offene und destillierte, die Obergrenze der Anzeige.
        """
        with self.db.get_session() as session:
            query = session.query(Einwurf).filter(
                or_(Einwurf.submitted_by.is_(None), Einwurf.submitted_by != user_id)
            )
            if nur_offene:
                query = query.filter(
                    Einwurf.status.in_(
                        [EinwurfStatus.OPEN.value, EinwurfStatus.IN_PROGRESS.value]
                    )
                )
            return query.count()

    def count_ausformuliert_von_anderen(self, user_id: str, seit: datetime) -> int:
        """
        Wie viele Einwuerfe von ``user_id`` andere seit ``seit`` ausformuliert haben:
        die Kachel "Einwuerfe von dir ausformuliert" auf der Startseite. Jeder
        Einwurf zaehlt einmal, auch wenn er in mehreren Beitraegen ausformuliert
        wurde. Was die Person selbst ausformuliert hat, zaehlt nicht; eine
        Verknuepfung ohne Ausformulierer (aus der Zeit vor ``created_by``) auch nicht.

        Liest nur, was "Meine Einwuerfe" schon zeigt, und speichert nichts.
        """
        with self.db.get_session() as session:
            return (
                session.query(func.count(func.distinct(AusformuliertIn.raw_input_id)))
                .join(Einwurf, Einwurf.id == AusformuliertIn.raw_input_id)
                .filter(
                    Einwurf.submitted_by == user_id,
                    AusformuliertIn.created_by.is_not(None),
                    AusformuliertIn.created_by != user_id,
                    AusformuliertIn.created_at >= seit,
                )
                .scalar()
                or 0
            )

    def count(
        self,
        status: Optional[str] = None,
        submitted_by: Optional[str] = None,
        art: Optional[str] = None,
        themen: Sequence[str] = (),
        ohne_ignorierte: bool = False,
        angemeldet: bool = True,
    ) -> int:
        """Anzahl der Einwuerfe, mit denselben Filtern wie ``get_all``."""
        try:
            with self.db.get_session() as session:
                return self._gefiltert(
                    session.query(Einwurf),
                    status=status,
                    submitted_by=submitted_by,
                    art=art,
                    themen=themen,
                    ohne_ignorierte=ohne_ignorierte,
                    angemeldet=angemeldet,
                ).count()
        except Exception as e:
            logger.error(
                f"Fehler beim Zaehlen der Einwürfe: {type(e).__name__}", exc_info=True
            )
            raise

    @staticmethod
    def _gefiltert(
        query,
        *,
        status: Optional[str] = None,
        submitted_by: Optional[str] = None,
        art: Optional[str] = None,
        themen: Sequence[str] = (),
        ohne_ignorierte: bool = False,
        angemeldet: bool = True,
    ):
        """Die Filter von ``get_all`` und ``count`` an einer Stelle."""
        if status is not None:
            query = query.filter(Einwurf.status == status)
        if submitted_by is not None:
            query = query.filter(Einwurf.submitted_by == submitted_by)
        if not angemeldet:
            # Braunbrocken nur fuer Angemeldete (Sebastian 17.12.2026); das BFF laesst den
            # Fangkorb ohne Anmeldung ohnehin nicht durch, das hier ist die zweite Wand.
            art = EinwurfArt.GOLD.value
        if art is not None:
            query = query.filter(Einwurf.art == art)
        if themen:
            query = query.filter(
                exists().where(
                    EinwurfThemaZeile.raw_input_id == Einwurf.id,
                    EinwurfThemaZeile.thema.in_(list(themen)),
                )
            )
        if ohne_ignorierte:
            query = query.filter(Einwurf.status != EinwurfStatus.IGNORED.value)
        return query

    def seit_zaehlen(self, seit: datetime) -> tuple[int, int, Dict[str, int]]:
        """
        Die genauen Zahlen fuer "Fangkorb diese Woche" (domain/fangkorb_woche.py): wie
        viele Einwuerfe seit ``seit`` eingeworfen wurden, wie viele davon noch offen oder
        destilliert sind (warten auf einen Beitrag) und wie viele je Thema.

        Verworfene (``discarded``: angeschaut und fuer unpassend befunden, etwa Spam)
        zaehlen nirgends mit: Sie sollen weder "gefangen" groesser wirken lassen noch
        allein einen Themen-Chip ergeben.

        Liest nur Zaehler, keine Inhalte und keine Personen. Grob macht sie erst
        ``fangkorb_woche``; die genauen Zahlen gehen nie nach aussen.

        Nur Goldnuggets: Der Kasten steht oeffentlich auf der Startseite, Braunbrocken
        erscheinen auf keiner oeffentlichen Seite, auch nicht als Zahl oder Themen-Chip.
        """
        wartend = [EinwurfStatus.OPEN.value, EinwurfStatus.IN_PROGRESS.value]
        verworfen = EinwurfStatus.DISCARDED.value
        gold = EinwurfArt.GOLD.value
        with self.db.get_session() as session:
            gefangen, warten = (
                session.query(
                    func.count(Einwurf.id),
                    func.count(case((Einwurf.status.in_(wartend), Einwurf.id))),
                )
                .filter(
                    Einwurf.created_at >= seit,
                    Einwurf.status != verworfen,
                    Einwurf.art == gold,
                )
                .one()
            )
            je_thema = (
                session.query(EinwurfThemaZeile.thema, func.count())
                .join(Einwurf, Einwurf.id == EinwurfThemaZeile.raw_input_id)
                .filter(
                    Einwurf.created_at >= seit,
                    Einwurf.status != verworfen,
                    Einwurf.art == gold,
                )
                .group_by(EinwurfThemaZeile.thema)
                .all()
            )
        return gefangen or 0, warten or 0, {thema: n for thema, n in je_thema}

    def satz_speichern(
        self,
        raw_input_id: uuid.UUID,
        user_id: str,
        sentence: Optional[str],
        cc0_wortlaut: Optional[str] = None,
    ) -> Dict[str, Any]:
        """
        Den eigenen Satz speichern (Upsert) oder, wenn leer, loeschen - und den
        Stand des Einwurfs nachziehen.

        Ein nicht-leerer Satz macht einen offenen Einwurf zu ``in_progress`` und
        traegt die Person als ``destilled_by`` ein, falls dort noch niemand steht.
        Wird der letzte verbliebene Satz geloescht, faellt ein destillierter
        Einwurf auf ``open`` zurueck und ``destilled_by`` wird geleert. Die
        Einwurf-Zeile ist dabei gesperrt (FOR UPDATE), damit zwei gleichzeitige
        Speichervorgaenge sich den Stand nicht gegenseitig ueberschreiben.

        ``cc0_wortlaut`` ist die Kennung des CC0-Hinweises beim Satz; jedes Speichern
        ueberschreibt sie, denn der Satz steht danach in diesem Wortlaut da.

        Raises:
            EinwurfNichtGefunden: den Einwurf gibt es nicht
        """
        try:
            with self.db.get_session() as session:
                row = (
                    session.query(Einwurf)
                    .filter(Einwurf.id == raw_input_id)
                    .with_for_update()
                    .one_or_none()
                )
                if row is None:
                    raise EinwurfNichtGefunden(raw_input_id)
                aktuell = EinwurfStatus(row.status)

                if not sentence:
                    session.query(Satz).filter(
                        Satz.raw_input_id == raw_input_id,
                        Satz.user_id == user_id,
                    ).delete(synchronize_session=False)
                    zurueck = status_ohne_saetze(aktuell)
                    if zurueck != aktuell and not self._hat_saetze(
                        session, raw_input_id
                    ):
                        row.status = zurueck.value
                        row.destilled_by = None
                        logger.info(
                            f"Einwurf {raw_input_id}: letzter Satz geloescht, "
                            f"{aktuell.value} -> {zurueck.value}"
                        )
                    session.commit()
                    return {
                        "raw_input_id": str(raw_input_id),
                        "sentence": None,
                        "updated_at": None,
                    }

                updated_at = session.execute(
                    self._satz_upsert(raw_input_id, user_id, sentence, cc0_wortlaut)
                ).scalar_one()
                neu = status_nach_satz(aktuell)
                if neu != aktuell:
                    row.status = neu.value
                    logger.info(
                        f"Einwurf {raw_input_id}: {aktuell.value} -> {neu.value}"
                    )
                if row.destilled_by is None:
                    row.destilled_by = user_id
                session.commit()
                return {
                    "raw_input_id": str(raw_input_id),
                    "sentence": sentence,
                    "updated_at": updated_at,
                }
        except EinwurfNichtGefunden:
            raise
        except Exception as e:
            logger.error(
                f"Fehler beim Speichern eines Satzes: {type(e).__name__}",
                exc_info=True,
            )
            raise

    def startseite_freigeben(
        self, raw_input_id: uuid.UUID, user_id: str, wortlaut: str, satz: str
    ) -> Freigabe:
        """
        Satz-Feed: den eigenen Satz zu diesem Einwurf fuer die Startseite freigeben
        (``wortlaut``: Kennung des Erklaerungstexts, domain/satz_feed.py). Nur, wenn
        der gespeicherte Satz genau ``satz`` ist, den die Person ueber dem Knopf
        gesehen hat; die Zeile ist dabei gesperrt (FOR UPDATE), damit kein
        gleichzeitiges Speichern dazwischenkommt. Freigeben setzt den Zeitpunkt neu.
        """
        with self.db.get_session() as session:
            zeile = (
                session.query(Satz)
                .filter(Satz.raw_input_id == raw_input_id, Satz.user_id == user_id)
                .with_for_update()
                .first()
            )
            if zeile is None:
                return Freigabe.KEIN_SATZ
            if session.get(StartseiteSperre, (raw_input_id, user_id)) is not None:
                return Freigabe.GESPERRT
            if zeile.sentence != satz:
                return Freigabe.ANDERER_TEXT
            einwurf = (
                session.query(Einwurf.content, Einwurf.art)
                .filter(Einwurf.id == raw_input_id)
                .one()
            )
            # Braunbrocken sind nie oeffentlich, auch nicht als Satz ohne Namen
            if not _gold(einwurf.art):
                return Freigabe.BRAUNBROCKEN
            hinweis = einwurf.content
            if uebernimmt_hinweis(zeile.sentence, hinweis):
                return Freigabe.AUS_DEM_HINWEIS
            zeile.startseite_freigabe_am = func.now()
            zeile.startseite_wortlaut = wortlaut
            session.commit()
        return Freigabe.FREIGEGEBEN

    def startseite_zuruecknehmen(self, raw_input_id: uuid.UUID, user_id: str) -> bool:
        """
        "Von der Startseite nehmen": die Freigabe des eigenen Satzes zu diesem
        Einwurf aufheben. False, wenn die Person dort keinen Satz hat.
        """
        with self.db.get_session() as session:
            geaendert = (
                session.query(Satz)
                .filter(Satz.raw_input_id == raw_input_id, Satz.user_id == user_id)
                .update(
                    {"startseite_freigabe_am": None, "startseite_wortlaut": None},
                    synchronize_session=False,
                )
            )
            session.commit()
        return bool(geaendert)

    def startseite_sperren(self, satz_id: uuid.UUID, grund: str) -> Optional[str]:
        """
        "Aus dem Feed nehmen" (Admin): Freigabe aufheben und den Satz dieser Person zu
        diesem Einwurf fuer die Startseite sperren (StartseiteSperre), auch ohne
        Meldung, mit dem Sperrgrund, den die Autorin am Satz sieht. Ist er schon
        gesperrt, gilt der neue Grund. Gibt den Text des Satzes zurueck, None ohne Satz.
        """
        with self.db.get_session() as session:
            zeile = session.query(Satz).filter(Satz.id == satz_id).first()
            if zeile is None:
                return None
            text_ = zeile.sentence
            zeile.startseite_freigabe_am = None
            zeile.startseite_wortlaut = None
            einfuegen = insert(StartseiteSperre).values(
                raw_input_id=zeile.raw_input_id, user_id=zeile.user_id, grund=grund
            )
            session.execute(
                einfuegen.on_conflict_do_update(
                    index_elements=["raw_input_id", "user_id"],
                    set_={"grund": einfuegen.excluded.grund},
                )
            )
            session.commit()
        return text_

    def freigegebene_saetze(self) -> List[FreigegebenerSatz]:
        """
        Satz-Feed fuer Admins: alle freigegebenen Saetze, neueste Freigabe zuerst,
        auch die noch in der Wartezeit, damit Admins sie vor dem Erscheinen pruefen
        und herausnehmen koennen. Ohne Kennung der Autorin.
        """
        with self.db.get_session() as session:
            zeilen = (
                session.query(Satz.id, Satz.sentence, Satz.startseite_freigabe_am)
                .filter(Satz.startseite_freigabe_am.isnot(None))
                .order_by(Satz.startseite_freigabe_am.desc())
                .limit(200)
                .all()
            )
        return [
            FreigegebenerSatz(
                satz_id=str(z.id),
                satz=z.sentence,
                freigegeben_am=z.startseite_freigabe_am,
            )
            for z in zeilen
        ]

    def satz_freigegeben(self, satz_id: uuid.UUID) -> bool:
        """Fuer Meldungen zum Satz-Feed: ist der Satz fuer die Startseite freigegeben?"""
        with self.db.get_session() as session:
            return (
                session.query(Satz.id)
                .filter(Satz.id == satz_id, Satz.startseite_freigabe_am.isnot(None))
                .first()
                is not None
            )

    def feed_kandidaten(self, von: datetime, bis: datetime) -> List[Kandidat]:
        """
        Satz-Feed: freigegebene Saetze mit Freigabe zwischen ``von`` und ``bis``, ohne
        Saetze an verworfenen Einwuerfen, ohne Saetze mit einer offenen oder
        bearbeiteten Meldung (abgewiesene zaehlen nicht) und ohne Saetze, die ein
        Admin aus dem Feed genommen hat (StartseiteSperre). Die uebrigen Regeln
        (Einwilligung, Filter, ein Satz je Einwurf) prueft ``domain.satz_feed``.

        Liest den Link des Einwurfs nur fuer das Netzwerk als Wort; er verlaesst den
        Server nicht.
        """
        gemeldet = exists().where(
            ContentReport.content_id == Satz.id,
            ContentReport.content_type == MELDE_TYP,
            ContentReport.status.in_(["pending", "reviewed"]),
        )
        gesperrt = exists().where(
            StartseiteSperre.raw_input_id == Satz.raw_input_id,
            StartseiteSperre.user_id == Satz.user_id,
        )
        with self.db.get_session() as session:
            zeilen = (
                session.query(
                    Satz.id,
                    Satz.raw_input_id,
                    Satz.sentence,
                    Satz.user_id,
                    Satz.startseite_freigabe_am,
                    Einwurf.url,
                    Einwurf.content,
                )
                .join(Einwurf, Einwurf.id == Satz.raw_input_id)
                .filter(
                    Satz.startseite_freigabe_am.isnot(None),
                    Satz.startseite_wortlaut.isnot(None),
                    Satz.startseite_freigabe_am >= von,
                    Satz.startseite_freigabe_am <= bis,
                    Einwurf.status != EinwurfStatus.DISCARDED.value,
                    # Braunbrocken nie auf der Startseite (zweite Wand: das Freigeben
                    # weist sie schon ab; die Art kann sich danach noch aendern)
                    Einwurf.art == EinwurfArt.GOLD.value,
                    ~gemeldet,
                    ~gesperrt,
                )
                .all()
            )
            if not zeilen:
                return []
            themen = self._themen(session, list({z.raw_input_id for z in zeilen}))
        return [
            Kandidat(
                satz_id=str(z.id),
                einwurf_id=str(z.raw_input_id),
                satz=z.sentence,
                user_id=z.user_id,
                freigegeben_am=z.startseite_freigabe_am,
                url=z.url,
                themen=_themen_sortiert(themen.get(z.raw_input_id, [])),
                hinweis=z.content,
            )
            for z in zeilen
        ]

    def satz_text(self, satz_id: uuid.UUID) -> Optional[str]:
        """Der Text eines Satzes (Meldung zum Satz-Feed, Admin-Liste); None ohne Satz."""
        with self.db.get_session() as session:
            return session.query(Satz.sentence).filter(Satz.id == satz_id).scalar()

    def themen_setzen(
        self,
        raw_input_id: uuid.UUID,
        themen: Sequence[str],
        current_user: Optional[str] = None,
    ) -> Dict[str, Any]:
        """
        Die Themen eines Einwurfs ersetzen; eine leere Liste entfernt alle.

        Gleich in welcher Stufe: Destillieren darf jede angemeldete Person auch einen
        ausformulierten oder verworfenen Einwurf, und die Themen sind die Vorauswahl
        fuer die Aussage dabei. Die Einwurf-Zeile ist gesperrt (FOR UPDATE), damit zwei
        gleichzeitige Aenderungen nicht beide stehen bleiben und mehr als zwei ergeben.
        Wer geaendert hat, wird nicht gespeichert, wie beim Einwerfen.

        Args:
            themen: Schluessel aus der Themenliste, schon geprueft (EinwurfThemenRequest)
            current_user: fuer ``own_draft`` in der Antwort

        Raises:
            EinwurfNichtGefunden: den Einwurf gibt es nicht
        """
        try:
            with self.db.get_session() as session:
                row = (
                    session.query(Einwurf)
                    .filter(Einwurf.id == raw_input_id)
                    .with_for_update()
                    .one_or_none()
                )
                if row is None:
                    raise EinwurfNichtGefunden(raw_input_id)
                session.execute(
                    delete(EinwurfThemaZeile).where(
                        EinwurfThemaZeile.raw_input_id == raw_input_id
                    )
                )
                session.add_all(
                    EinwurfThemaZeile(raw_input_id=raw_input_id, thema=thema)
                    for thema in themen
                )
                session.commit()
                logger.info(
                    f"Einwurf {raw_input_id}: Themen geaendert (jetzt {len(themen)})"
                )
                return self._mit_saetzen_und_ausformuliert_in(
                    session, [row], current_user
                )[0]
        except EinwurfNichtGefunden:
            raise
        except Exception as e:
            logger.error(
                f"Fehler beim Aendern der Themen eines Einwurfs: {type(e).__name__}",
                exc_info=True,
            )
            raise

    def set_status(
        self,
        raw_input_id: uuid.UUID,
        neuer_status: EinwurfStatus,
        user_id: str,
        content_id: Optional[uuid.UUID] = None,
        content_type: Optional[str] = None,
        *,
        ist_admin: bool = False,
        draft_id: Optional[uuid.UUID] = None,
    ) -> Dict[str, Any]:
        """
        Status setzen; bei processed zugleich den Ausformuliert-in-Eintrag schreiben.

        Verwerfen duerfen der Einwerfer und Admins (``ist_admin``), Admins auch
        einen Einwurf ohne Einwerfer.

        Der Ausformuliert-in-Eintrag haelt fest, wer verknuepft hat (der Ausformulierer), welchen
        Beitragstyp der Beitrag hat und welcher Satz ausformuliert wurde (``draft_id``):
        der gewaehlte, auch ein fremder Satz zu diesem Einwurf (Entscheidung
        28.11.2026); ohne Angabe der des Ausformulierers, sofern er einen gespeichert
        hat. Gespeichert wird nur die vorhandene Satz-ID, kein neues Personenfeld.

        Alles in einer Transaktion, die Zeile ist dabei gesperrt (FOR UPDATE),
        damit zwei gleichzeitige Wechsel sich nicht ueberschreiben. Der
        Eintrag ist idempotent (ON CONFLICT DO NOTHING): ein wiederholter
        Aufruf nach verlorener Antwort schadet nicht.

        Raises:
            EinwurfNichtGefunden: den Einwurf gibt es nicht
            SatzNichtGefunden: den gewaehlten Satz gibt es zu diesem Einwurf nicht
            AktionNichtErlaubt: verwerfen will weder der Einwerfer noch ein Admin
            UebergangNichtErlaubt: der Wechsel ist aus dem aktuellen Status nicht erlaubt
        """
        if neuer_status == EinwurfStatus.PROCESSED and content_id is None:
            raise ValueError("processed braucht eine content_id")

        try:
            with self.db.get_session() as session:
                row = (
                    session.query(Einwurf)
                    .filter(Einwurf.id == raw_input_id)
                    .with_for_update()
                    .one_or_none()
                )
                aktuell = self._statuswechsel_pruefen(
                    row, raw_input_id, neuer_status, user_id, ist_admin
                )

                row.status = neuer_status.value
                if neuer_status == EinwurfStatus.PROCESSED:
                    satz_id = (
                        self._satz_des_einwurfs_id(session, raw_input_id, draft_id)
                        if draft_id is not None
                        else self._eigener_satz_id(session, raw_input_id, user_id)
                    )
                    session.execute(
                        self._ausformuliert_in_einfuegen(
                            raw_input_id, content_id, user_id, satz_id, content_type
                        )
                    )
                session.commit()
                logger.info(
                    f"Einwurf {raw_input_id}: {aktuell.value} -> {neuer_status.value}"
                )
                return self._mit_saetzen_und_ausformuliert_in(session, [row], user_id)[
                    0
                ]
        except (
            EinwurfNichtGefunden,
            SatzNichtGefunden,
            AktionNichtErlaubt,
            UebergangNichtErlaubt,
        ):
            raise
        except Exception as e:
            logger.error(
                f"Fehler beim Statuswechsel: {type(e).__name__}", exc_info=True
            )
            raise

    def statuswechsel_vorpruefen(
        self,
        raw_input_id: uuid.UUID,
        neuer_status: EinwurfStatus,
        user_id: str,
        content_id: Optional[uuid.UUID] = None,
    ) -> bool:
        """
        Dieselben Pruefungen wie set_status, nur lesend und ohne Sperre.

        Der Router ruft das vor der Beitragspruefung, damit ein unbekannter
        Einwurf 404 bleibt und ein unerlaubter Wechsel 409, egal was hinter
        ``content_id`` steht. set_status prueft unter der Sperre erneut.

        Returns:
            True, wenn der Einwurf mit genau dieser ``content_id`` schon
            verknuepft ist - eine Wiederholung, deren Beitrag nicht noch einmal
            geprueft werden muss (er kann inzwischen geloescht sein).

        Raises:
            EinwurfNichtGefunden, AktionNichtErlaubt, UebergangNichtErlaubt
        """
        with self.db.get_session() as session:
            row = (
                session.query(Einwurf).filter(Einwurf.id == raw_input_id).one_or_none()
            )
            # Nur der processed-Pfad ruft das; die Admin-Ausnahme gilt allein fuers
            # Verwerfen, das set_status unter der Sperre prueft.
            self._statuswechsel_pruefen(
                row, raw_input_id, neuer_status, user_id, ist_admin=False
            )
            if content_id is None:
                return False
            return (
                session.query(AusformuliertIn.content_id)
                .filter(
                    AusformuliertIn.raw_input_id == raw_input_id,
                    AusformuliertIn.content_id == content_id,
                )
                .first()
                is not None
            )

    def art_setzen(
        self,
        raw_input_id: uuid.UUID,
        art: EinwurfArt,
        user_id: str,
        *,
        ist_admin: bool = False,
    ) -> Dict[str, Any]:
        """
        Die Art eines Funds aendern ("Spaeter laesst sich die Art noch aendern",
        Sebastian 17.12.2026). Duerfen der Einwerfer und Admins, wie beim Verwerfen.

        Wird ein ignorierter Braunbrocken zum Goldnugget, ist er wieder offen bzw.
        destilliert: "ignoriert" gibt es nur fuer Braunbrocken. Wird ein Goldnugget zum
        Braunbrocken, fallen Freigaben seiner Saetze fuer die Startseite weg.

        Raises:
            EinwurfNichtGefunden, AktionNichtErlaubt
        """
        with self.db.get_session() as session:
            row = (
                session.query(Einwurf)
                .filter(Einwurf.id == raw_input_id)
                .with_for_update()
                .one_or_none()
            )
            if row is None:
                raise EinwurfNichtGefunden(raw_input_id)
            if not ist_admin and (
                row.submitted_by is None or row.submitted_by != user_id
            ):
                raise AktionNichtErlaubt(raw_input_id)
            row.art = art.value
            if art == EinwurfArt.GOLD and row.status == EinwurfStatus.IGNORED.value:
                row.status = (
                    EinwurfStatus.IN_PROGRESS.value
                    if self._hat_saetze(session, raw_input_id)
                    else EinwurfStatus.OPEN.value
                )
            if art == EinwurfArt.BRAUN:
                session.execute(
                    Satz.__table__.update()
                    .where(
                        Satz.raw_input_id == raw_input_id,
                        Satz.startseite_freigabe_am.isnot(None),
                    )
                    .values(startseite_freigabe_am=None, startseite_wortlaut=None)
                )
            session.commit()
            logger.info(f"Einwurf {raw_input_id}: Art jetzt {art.value}")
            return self._mit_saetzen_und_ausformuliert_in(session, [row], user_id)[0]

    def weg_waehlen(
        self,
        raw_input_id: uuid.UUID,
        weg: BraunbrockenWeg,
        current_user: Optional[str] = None,
    ) -> Dict[str, Any]:
        """
        Einen Weg an einem Braunbrocken zaehlen, ohne Person (Jura 17.12.2026, "C Nur
        Summen"): nur ``anzahl + 1`` in der Zeile (Monat, Weg). ``ignorieren`` nimmt den
        Braunbrocken zugleich fuer alle aus dem Stapel (Status ``ignored``), solange er
        offen oder destilliert ist; einen verworfenen oder ausformulierten laesst es, wie
        er ist. Wer ignoriert hat, steht nirgends, auch nicht im Log.

        ``current_user`` nur fuer die Antwort (eigener Satz), gespeichert wird er nicht.

        Raises:
            EinwurfNichtGefunden, NurFuerBraunbrocken
        """
        with self.db.get_session() as session:
            row = (
                session.query(Einwurf)
                .filter(Einwurf.id == raw_input_id)
                .with_for_update()
                .one_or_none()
            )
            if row is None:
                raise EinwurfNichtGefunden(raw_input_id)
            if _gold(row.art):
                raise NurFuerBraunbrocken()
            self._weg_zaehlen(session, weg)
            if weg == BraunbrockenWeg.IGNORIEREN and uebergang_erlaubt(
                EinwurfStatus(row.status), EinwurfStatus.IGNORED
            ):
                row.status = EinwurfStatus.IGNORED.value
            session.commit()
            # Ohne Einwurf und ohne Person: Das Log ist kein Weg-Protokoll.
            logger.info(f"Braunbrocken-Weg gezaehlt: {weg.value}")
            return self._mit_saetzen_und_ausformuliert_in(session, [row], current_user)[
                0
            ]

    @staticmethod
    def _weg_zaehlen(session, weg: BraunbrockenWeg) -> None:
        """Die Summe des laufenden Monats fuer diesen Weg um eins erhoehen."""
        tabelle = BraunbrockenWegSumme.__table__
        session.execute(
            insert(BraunbrockenWegSumme)
            .values(monat=_monat(), weg=weg.value, anzahl=1)
            .on_conflict_do_update(
                index_elements=[tabelle.c.monat, tabelle.c.weg],
                set_={"anzahl": tabelle.c.anzahl + 1},
            )
        )

    def lagebild(self, jetzt: Optional[datetime] = None) -> List[Dict[str, Any]]:
        """
        Das Lagebild der Wege: je Monat und Weg die Anzahl, neueste Monate zuerst. Zellen
        unter ``LAGEBILD_AB`` fallen weg (Jura 17.12.2026, Frage 6). Nur abgeschlossene
        Monate (Jura 18.12.2026, M2): Der laufende zaehlt noch, und wer ihn mehrmals
        abruft, saehe jeden einzelnen Schritt und koennte ihn mit dem Zeitpunkt einer
        Handlung verbinden.
        """
        laufender = _monat(jetzt)
        with self.db.get_session() as session:
            zeilen = (
                session.query(
                    BraunbrockenWegSumme.monat,
                    BraunbrockenWegSumme.weg,
                    BraunbrockenWegSumme.anzahl,
                )
                .filter(
                    BraunbrockenWegSumme.anzahl >= LAGEBILD_AB,
                    BraunbrockenWegSumme.monat < laufender,
                )
                .order_by(desc(BraunbrockenWegSumme.monat), BraunbrockenWegSumme.weg)
                .all()
            )
        return [
            {"monat": monat.strftime("%Y-%m"), "weg": weg, "anzahl": anzahl}
            for monat, weg, anzahl in zeilen
        ]

    def aussage_vormerken(
        self,
        raw_input_id: uuid.UUID,
        user_id: str,
        text: str,
        themen: Sequence[str] = (),
    ) -> Dict[str, Any]:
        """
        Weg Antworten: die Aussage in eigenen Worten vormerken. Sie erscheint erst nach
        der Wartezeit des Satz-Feeds (``FundAussagenService.faellige_anlegen``), nicht
        sofort. Zaehlt den Weg ohne Person im Lagebild.

        Raises:
            EinwurfNichtGefunden, NurFuerBraunbrocken
        """
        with self.db.get_session() as session:
            row = (
                session.query(Einwurf)
                .filter(Einwurf.id == raw_input_id)
                .with_for_update()
                .one_or_none()
            )
            if row is None:
                raise EinwurfNichtGefunden(raw_input_id)
            if _gold(row.art):
                raise NurFuerBraunbrocken()
            session.add(
                FundAussage(
                    id=uuid.uuid4(),
                    raw_input_id=raw_input_id,
                    user_id=user_id,
                    text=text,
                    themen=list(themen) or None,
                )
            )
            self._weg_zaehlen(session, BraunbrockenWeg.ANTWORTEN)
            session.commit()
            logger.info("Braunbrocken-Weg gezaehlt: antworten (Aussage wartet)")
            return self._mit_saetzen_und_ausformuliert_in(session, [row], user_id)[0]

    def herkunft_anhaengen(
        self,
        raw_input_id: uuid.UUID,
        content_id: uuid.UUID,
        user_id: str,
    ) -> Dict[str, Any]:
        """
        Einen Goldnugget als "Dazu passt ein Fundstueck" an einen vorhandenen Beitrag
        haengen. Wiederholbar (ON CONFLICT DO NOTHING).

        Raises:
            EinwurfNichtGefunden, NurFuerBraunbrocken
        """
        with self.db.get_session() as session:
            row = (
                session.query(Einwurf)
                .filter(Einwurf.id == raw_input_id)
                .with_for_update()
                .one_or_none()
            )
            if row is None:
                raise EinwurfNichtGefunden(raw_input_id)
            if not _gold(row.art):
                raise NurFuerBraunbrocken(
                    "Als Herkunft anhängen geht nur mit einem Goldnugget."
                )
            session.execute(
                insert(EinwurfZiel)
                .values(
                    raw_input_id=raw_input_id,
                    art=ZIEL_HERKUNFT,
                    ziel_id=content_id,
                    created_by=user_id,
                )
                .on_conflict_do_nothing()
            )
            session.commit()
            logger.info(f"Einwurf {raw_input_id}: Herkunft verknuepft")
            return self._mit_saetzen_und_ausformuliert_in(session, [row], user_id)[0]

    def herkunft_loesen(
        self,
        raw_input_id: uuid.UUID,
        content_id: uuid.UUID,
        user_id: str,
        *,
        ist_admin: bool = False,
    ) -> Dict[str, Any]:
        """
        "Dazu passt ein Fundstueck" loesen (Jura 17.12.2026, Frage 7): die Person, die
        verknuepft hat, oder ein Admin. Geht unabhaengig vom Schalter, damit sich eine
        Verknuepfung auch nach dem Abschalten loesen laesst.

        Raises:
            EinwurfNichtGefunden: Einwurf oder Verknuepfung gibt es nicht
            AktionNichtErlaubt: weder verknuepft noch Admin
        """
        with self.db.get_session() as session:
            row = (
                session.query(Einwurf).filter(Einwurf.id == raw_input_id).one_or_none()
            )
            ziel = (
                session.query(EinwurfZiel)
                .filter(
                    EinwurfZiel.raw_input_id == raw_input_id,
                    EinwurfZiel.art == ZIEL_HERKUNFT,
                    EinwurfZiel.ziel_id == content_id,
                )
                .with_for_update()
                .one_or_none()
            )
            if row is None or ziel is None:
                raise EinwurfNichtGefunden(raw_input_id)
            if not ist_admin and (
                ziel.created_by is None or ziel.created_by != user_id
            ):
                raise AktionNichtErlaubt(raw_input_id)
            session.delete(ziel)
            session.commit()
            logger.info(f"Einwurf {raw_input_id}: Herkunft geloest")
            return self._mit_saetzen_und_ausformuliert_in(session, [row], user_id)[0]

    def text_und_art(
        self, raw_input_id: uuid.UUID
    ) -> Optional[tuple[Optional[str], str]]:
        """Text (Hinweis) und Art eines Funds, fuer Empfehlung und Uebertoenen; None ohne."""
        with self.db.get_session() as session:
            zeile = (
                session.query(Einwurf.content, Einwurf.art)
                .filter(Einwurf.id == raw_input_id)
                .one_or_none()
            )
        if zeile is None:
            return None
        return zeile.content, zeile.art or EinwurfArt.GOLD.value

    # Hilfsfunktionen

    @staticmethod
    def _statuswechsel_pruefen(
        row: Optional[Einwurf],
        raw_input_id: uuid.UUID,
        neuer_status: EinwurfStatus,
        user_id: str,
        ist_admin: bool,
    ) -> EinwurfStatus:
        """Existenz, Berechtigung und Uebergang; gibt den aktuellen Status zurueck."""
        if row is None:
            raise EinwurfNichtGefunden(raw_input_id)

        if (
            neuer_status == EinwurfStatus.DISCARDED
            and row.submitted_by != user_id
            and not ist_admin
        ):
            raise AktionNichtErlaubt("Verwerfen duerfen nur der Einwerfer und Admins")

        aktuell = EinwurfStatus(row.status)
        if not uebergang_erlaubt(aktuell, neuer_status):
            raise UebergangNichtErlaubt(aktuell, neuer_status)
        return aktuell

    @staticmethod
    def _satz_upsert(
        raw_input_id: uuid.UUID,
        user_id: str,
        sentence: str,
        cc0_wortlaut: Optional[str] = None,
    ):
        """INSERT ... ON CONFLICT (raw_input_id, user_id) DO UPDATE."""
        stmt = insert(Satz).values(
            raw_input_id=raw_input_id,
            user_id=user_id,
            sentence=sentence,
            cc0_wortlaut=cc0_wortlaut,
        )
        return stmt.on_conflict_do_update(
            index_elements=[Satz.raw_input_id, Satz.user_id],
            set_={
                "sentence": stmt.excluded.sentence,
                "cc0_wortlaut": stmt.excluded.cc0_wortlaut,
                "updated_at": func.now(),
                # Satz-Feed: Ein geaenderter Satz faellt von der Startseite, bis die
                # Autorin ihn neu freigibt (Jura-Akte 08.12.2026); derselbe Text (etwa
                # erneutes Sichern beim Verlassen der Ansicht) laesst die Freigabe stehen.
                "startseite_freigabe_am": case(
                    (
                        Satz.sentence == stmt.excluded.sentence,
                        Satz.startseite_freigabe_am,
                    ),
                    else_=None,
                ),
                "startseite_wortlaut": case(
                    (
                        Satz.sentence == stmt.excluded.sentence,
                        Satz.startseite_wortlaut,
                    ),
                    else_=None,
                ),
            },
        ).returning(Satz.updated_at)

    @staticmethod
    def _ausformuliert_in_einfuegen(
        raw_input_id: uuid.UUID,
        content_id: uuid.UUID,
        user_id: str,
        draft_id: Optional[uuid.UUID] = None,
        content_type: Optional[str] = None,
    ):
        """INSERT ... ON CONFLICT (raw_input_id, content_id) DO NOTHING."""
        return (
            insert(AusformuliertIn)
            .values(
                raw_input_id=raw_input_id,
                content_id=content_id,
                created_by=user_id,
                draft_id=draft_id,
                content_type=content_type,
            )
            .on_conflict_do_nothing(
                index_elements=[
                    AusformuliertIn.raw_input_id,
                    AusformuliertIn.content_id,
                ]
            )
        )

    @staticmethod
    def _hat_saetze(session, raw_input_id: uuid.UUID) -> bool:
        """Ob zu dem Einwurf noch irgendein Satz gespeichert ist, von wem auch immer."""
        return (
            session.query(Satz.id).filter(Satz.raw_input_id == raw_input_id).first()
            is not None
        )

    @staticmethod
    def _eigener_satz_id(
        session, raw_input_id: uuid.UUID, user_id: str
    ) -> Optional[uuid.UUID]:
        """Die Zeile des Satzes, den diese Person zu dem Einwurf gespeichert hat."""
        return (
            session.query(Satz.id)
            .filter(
                Satz.raw_input_id == raw_input_id,
                Satz.user_id == user_id,
            )
            .scalar()
        )

    @staticmethod
    def _satz_des_einwurfs_id(
        session, raw_input_id: uuid.UUID, draft_id: uuid.UUID
    ) -> uuid.UUID:
        """
        Die gewaehlte Satz-ID, wenn der Satz zu genau diesem Einwurf gehoert und noch
        existiert; von wem er ist, spielt keine Rolle. Saetze kennen kein Sperren oder
        Verwerfen: Ein geleerter oder mit dem Konto geloeschter Satz hat keine Zeile mehr.

        Raises:
            SatzNichtGefunden: kein solcher Satz an diesem Einwurf
        """
        satz_id = (
            session.query(Satz.id)
            .filter(Satz.id == draft_id, Satz.raw_input_id == raw_input_id)
            .scalar()
        )
        if satz_id is None:
            raise SatzNichtGefunden(draft_id)
        return satz_id

    def _mit_saetzen_und_ausformuliert_in(
        self, session, rows: Sequence[Einwurf], current_user: Optional[str]
    ) -> List[Dict[str, Any]]:
        """Alle Saetze und Ausformuliert-in-Eintraege an die Zeilen haengen."""
        if not rows:
            return []
        ids = [row.id for row in rows]
        saetze = self._saetze(session, ids)
        ausformuliert_in = self._ausformuliert_in(session, ids)
        themen = self._themen(session, ids)
        ziele = self._ziele(session, ids)
        braun = [row.id for row in rows if not _gold(row.art)]
        fund_aussagen = self._fund_aussagen(session, braun) if braun else {}
        return [
            self._to_dict(
                row,
                saetze.get(row.id, []),
                ausformuliert_in.get(row.id, []),
                current_user,
                themen.get(row.id, []),
                ziele.get(row.id, []),
                fund_aussagen.get(row.id, []),
            )
            for row in rows
        ]

    @staticmethod
    def _ziele(session, ids: List[uuid.UUID]) -> Dict[uuid.UUID, List[EinwurfZiel]]:
        """Aussagen und Herkuenfte zu den Einwuerfen, aelteste zuerst."""
        zeilen = (
            session.query(EinwurfZiel)
            .filter(EinwurfZiel.raw_input_id.in_(ids))
            .order_by(EinwurfZiel.created_at)
            .all()
        )
        gruppiert: Dict[uuid.UUID, List[EinwurfZiel]] = defaultdict(list)
        for zeile in zeilen:
            gruppiert[zeile.raw_input_id].append(zeile)
        return gruppiert

    @staticmethod
    def _fund_aussagen(
        session, ids: List[uuid.UUID]
    ) -> Dict[uuid.UUID, List[FundAussage]]:
        """Die Aussagen aus dem Weg Antworten zu den Braunbrocken, aelteste zuerst."""
        zeilen = (
            session.query(FundAussage)
            .filter(FundAussage.raw_input_id.in_(ids))
            .order_by(FundAussage.angelegt_am)
            .all()
        )
        gruppiert: Dict[uuid.UUID, List[FundAussage]] = defaultdict(list)
        for zeile in zeilen:
            gruppiert[zeile.raw_input_id].append(zeile)
        return gruppiert

    @staticmethod
    def _themen(session, ids: List[uuid.UUID]) -> Dict[uuid.UUID, List[str]]:
        """Die Themen der Einwuerfe als Schluessel, eine Abfrage fuer die ganze Seite."""
        zeilen = (
            session.query(EinwurfThemaZeile)
            .filter(EinwurfThemaZeile.raw_input_id.in_(ids))
            .all()
        )
        gruppiert: Dict[uuid.UUID, List[str]] = defaultdict(list)
        for zeile in zeilen:
            gruppiert[zeile.raw_input_id].append(zeile.thema)
        return gruppiert

    @staticmethod
    def _saetze(session, ids: List[uuid.UUID]) -> Dict[uuid.UUID, List[Satz]]:
        """Die Saetze aller Personen zu den Einwuerfen, aelteste Aenderung zuerst."""
        saetze = (
            session.query(Satz)
            .filter(Satz.raw_input_id.in_(ids))
            .order_by(Satz.updated_at)
            .all()
        )
        gruppiert: Dict[uuid.UUID, List[Satz]] = defaultdict(list)
        for satz in saetze:
            gruppiert[satz.raw_input_id].append(satz)
        return gruppiert

    def ohne_beitrag_loeschen_vor(self, grenze: datetime) -> int:
        """
        Einwuerfe, die in keinem Beitrag ausformuliert sind, loeschen, an denen seit
        ``grenze`` niemand gearbeitet hat: weder eingeworfen noch einen Satz gespeichert
        (services/loeschfristen_service.py). Die Saetze daran gehen per CASCADE mit,
        ebenso die Platzhalter ehemaliger Personen in ``users``, deren Satz damit
        weg ist (wie in mvp/scripts/manual/person_loeschen.sql).

        Returns:
            int: Zahl der geloeschten Einwuerfe
        """
        letzter_satz = (
            select(func.max(Satz.updated_at))
            .where(Satz.raw_input_id == Einwurf.id)
            .scalar_subquery()
        )
        with self.db.get_session() as session:
            geloescht = (
                session.query(Einwurf)
                .filter(
                    ~exists().where(AusformuliertIn.raw_input_id == Einwurf.id),
                    Einwurf.created_at < grenze,
                    or_(letzter_satz.is_(None), letzter_satz < grenze),
                )
                .delete(synchronize_session=False)
            )
            session.execute(
                delete(User).where(
                    User.user_id.like("ehemalige-person-%"),
                    ~exists().where(Satz.user_id == User.user_id),
                )
            )
            return geloescht

    def ausformuliert_in_loeschen(self, content_id: uuid.UUID) -> int:
        """
        "Ausformuliert in" zu einem Beitrag loeschen, der endgueltig entfernt wird;
        die Einwuerfe selbst bleiben.
        """
        with self.db.get_session() as session:
            return (
                session.query(AusformuliertIn)
                .filter(AusformuliertIn.content_id == content_id)
                .delete(synchronize_session=False)
            )

    @staticmethod
    def _ausformuliert_in(
        session, ids: List[uuid.UUID]
    ) -> Dict[uuid.UUID, List[AusformuliertIn]]:
        """Die Ausformuliert-in-Eintraege zu den Einwuerfen, aelteste zuerst."""
        ausformuliert_in = (
            session.query(AusformuliertIn)
            .filter(AusformuliertIn.raw_input_id.in_(ids))
            .order_by(AusformuliertIn.created_at)
            .all()
        )
        gruppiert: Dict[uuid.UUID, List[AusformuliertIn]] = defaultdict(list)
        for eintrag in ausformuliert_in:
            gruppiert[eintrag.raw_input_id].append(eintrag)
        return gruppiert


# Globale Repository-Instanz
_einwurf_repository: Optional[EinwurfRepository] = None


def get_einwurf_repository() -> EinwurfRepository:
    """Die globale EinwurfRepository-Instanz holen oder anlegen."""
    global _einwurf_repository
    if _einwurf_repository is None:
        _einwurf_repository = EinwurfRepository()
    return _einwurf_repository


def startseite_freigaben_entfernen(session, user_id: str) -> None:
    """
    Satz-Feed: alle Freigaben einer Person fuer die Startseite aufheben, in der
    Transaktion des Aufrufers (Widerruf der Art.-9-Einwilligung). Willigt sie spaeter
    neu ein, erscheint kein Satz ohne neuen Klick.
    """
    session.execute(
        Satz.__table__.update()
        .where(Satz.user_id == user_id, Satz.startseite_freigabe_am.isnot(None))
        .values(startseite_freigabe_am=None, startseite_wortlaut=None)
    )
