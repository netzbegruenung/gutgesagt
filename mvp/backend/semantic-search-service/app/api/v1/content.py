from fastapi import APIRouter, HTTPException, Depends, Query, Header, Response
from typing import Any, Dict, List, Literal, Optional, Set, Tuple
from collections import Counter
import datetime
import logging
import uuid

from fastapi.concurrency import run_in_threadpool
from pydantic import BaseModel, ValidationError

from domain.fangkorb_woche import WOCHE_TAGE, fangkorb_woche
from domain.satz_feed import feed_auswahl, zeitfenster
from repositories.art9_einwilligung_repository import (
    Art9EinwilligungRepository,
    get_art9_einwilligung_repository,
)
from services.einstellungen_service import (
    satz_feed_wartezeit,
)
from services.schalter_service import schalter_wirksam
from dtos.statement import ThemaDto, themen_dtos
from repositories.einwurf_repository import EinwurfRepository, get_einwurf_repository

from dependencies import (
    require_art9_einwilligung,
    get_aufrufer,
    get_aussage_themen_service,
    get_beitrag_aendern_service,
    get_beitrag_laden,
    get_beitrag_loeschen_service,
    get_commentary_service,
    get_generic_text_service,
    get_image_service,
    get_post_service,
    get_settings,
    get_reference_service,
    get_statement_service,
    get_voting_service,
    require_admin,
)
from dtos.content import (
    ContentGetAllResponse,
)
from repositories.implementations.qdrant.qdrant_repository_factory import (
    QdrantRepositoryFactory,
)
from domain.models.content import ContentDbEntry
from domain.models.content_type import ContentType
from core.config import Settings
from services.usage_tracking_service import get_usage_service
from services.anzeigename_service import angemeldet
from services.blockieren_service import (
    ausblendbar,
    blockierte_kennungen,
    ohne_blockierte,
)
from services.guete_service import als_responses_mit_guete, guete_ergaenzen
from services.beitrag_fuer_aufrufer import Aufrufer, als_responses, fuer_aufrufer
from services.aussage_themen_service import AussageThemenService
from services.beitrag_kontext import (
    BeitragKontext,
    aussagen_fuers_album,
    kontext_laden,
    themen_ergaenzen,
)
from services.beitrag_laden import BeitragLader, BeitragUnlesbar
from services.content.base_content_service import BaseContentService
from dtos.beitrag import (
    BeitragAendernRequest,
    BeitragResponse,
    HintergrundinfoResponse,
    KommentarResponse,
    PostResponse,
)
from dtos.image import BildResponse
from dtos.beitragstypen import ANTWORT_JE_TYP
from services.content.reference_service import ReferenceService
from services.content.statement_service import StatementService
from services.voting_service import VotingService
from services.content.beitrag_loeschen_service import (
    BeitragLoeschenService,
    LoeschErgebnis,
)
from services.content.beitrag_aendern_service import (
    AenderErgebnis,
    Aenderung,
    BeitragAendernService,
    HerkunftAngabe,
)
from services.content.verweise_entfernen import VerweiseNichtEntfernt
from core.fehler import INTERNER_FEHLER, Validierungsfehler
from repositories.varianten_repository import (
    VariantenRepository,
    get_varianten_repository,
)
from services.varianten import varianten_ergaenzen

router = APIRouter()
logger = logging.getLogger(__name__)

# Was /recent liefert, je result_type; ein Typ ohne Eintrag bekommt die allgemeine
# Auswahl (BeitragResponse), statt die Route abzubrechen.
NEUESTE = {
    "commentary": KommentarResponse,
    "generictext": HintergrundinfoResponse,
    "post": PostResponse,
    "image": BildResponse,
}

# So viele der neuesten Beitraege sieht sich /recent mit ``gemischt`` an. Ein Import legt
# seine Aussagen nach Themen geordnet an, rund drei Beitraege je Aussage: In den neuesten
# 20 stecken dann oft nur wenige Themen, manchmal eins.
MISCHEN_AUS = 200
# Typen, die selbst antworten; nur sie zeigt die Startseite als Kachel oder Gespraech
# mit Text (wie ANTWORT_TYPEN in start-einfach/community.ts).
ANTWORT_TYPEN = frozenset({"commentary", "generictext"})

# Typen, die /recent fuer jeden Aufrufer so ausliefert wie die anonyme Suche: ohne
# Anzeigenamen, Kennung und "eigener Beitrag" (Jura-Grenze 07.12.2026).
NUR_ANONYM = frozenset({"post", "image"})
ANONYM = Aufrufer()


def _zeitpunkt(eintrag: Dict[str, Any]) -> datetime.datetime:
    """created als Zeitpunkt in UTC; ohne Zeitzone gilt UTC, ohne Wert ganz alt."""
    erstellt = eintrag.get("created")
    if isinstance(erstellt, str):
        try:
            erstellt = datetime.datetime.fromisoformat(erstellt)
        except ValueError:
            erstellt = None
    if not isinstance(erstellt, datetime.datetime):
        return datetime.datetime.min.replace(tzinfo=datetime.timezone.utc)
    if erstellt.tzinfo is None:
        return erstellt.replace(tzinfo=datetime.timezone.utc)
    return erstellt


def neueste_mischen(
    listen: List[List[Dict[str, Any]]], limit: int
) -> List[Dict[str, Any]]:
    """
    Die neuesten ``limit`` Eintraege aus den Listen je Typ, neueste zuerst.

    Gemischt allein nach created, ohne Quote je Typ: Die Startseite zeigt, was zuletzt
    dazukam. Zeitstempel mit und ohne Zeitzone lassen sich vergleichen (``_zeitpunkt``).
    """
    alle = [eintrag for liste in listen for eintrag in liste]
    alle.sort(key=_zeitpunkt, reverse=True)
    return alle[:limit]


def themen_streuen(
    eintraege: List[Dict[str, Any]],
    aussagen: Dict[str, Dict[str, Any]],
    limit: int,
) -> List[Dict[str, Any]]:
    """
    Hoechstens ``limit`` Eintraege, in denen sich die Themen abwechseln: Ein Thema
    kommt erst wieder, wenn jedes andere so oft da war, darin das Neueste zuerst.

    ``aussagen`` nennt je Beitrags-ID die Aussage mit Themen. Es zaehlt das erste Thema,
    das die Kachel zeigt; ohne Thema ist eine eigene Gruppe. Je Aussage nur eine Antwort;
    reicht das nicht fuer ``limit``, fuellen ihre uebrigen und Posts und Bilder auf, die
    also weder einer Antwort noch einem Thema den Platz nehmen.
    """
    schon_da: Counter[Optional[str]] = Counter()
    gesehen: Set[str] = set()
    reihe: List[Tuple[int, int, Dict[str, Any]]] = []
    uebrig: List[Dict[str, Any]] = []
    for stelle, eintrag in enumerate(eintraege):
        aussage = aussagen.get(str(eintrag["beitrag"].id)) or {}
        if (
            eintrag["result_type"] not in ANTWORT_TYPEN
            or aussage
            and aussage["id"] in gesehen
        ):
            uebrig.append(eintrag)
            continue
        gesehen.add(aussage.get("id", ""))
        themen = aussage.get("themen")
        thema = themen[0]["schluessel"] if themen else None
        # Erst das Neueste jedes Themas, dann das Zweitneueste, ...
        reihe.append((schon_da[thema], stelle, eintrag))
        schon_da[thema] += 1
    reihe.sort(key=lambda platz: platz[:2])
    return ([eintrag for _, _, eintrag in reihe] + uebrig)[:limit]


# Der ganze Inhaltsbestand ueber alle Typen, seitenweise. Nur fuer Admins: Das
# Repository liest ohne Inhaltstyp und blendet nur Gesperrtes und Geloeschtes aus,
# also auch unbeantwortete Suchanfragen unter der Schwelle (#436) und jeden Typ, der
# nicht oeffentlich ist. Frontend und BFF rufen den Endpunkt nicht auf (juristische
# Vorpruefung vom 12.11.2026, P6; test_content_get_all_nur_admins.py).
@router.get("/getAll", dependencies=[Depends(require_admin)])
async def get_all(
    page: int = Query(default=1, ge=1),
    page_size: int = Query(default=20, ge=1, le=100),
    settings: Settings = Depends(get_settings),
    aufrufer: Aufrufer = Depends(get_aufrufer),
) -> ContentGetAllResponse:
    try:
        logger.debug("/getAll was called")

        offset = (page - 1) * page_size
        repository_factory = QdrantRepositoryFactory()
        content_repository = repository_factory.create_content_repository(settings)
        content_index_results: List[ContentDbEntry] = await content_repository.getAll(
            limit=page_size, offset=offset
        )
        total_count = await content_repository.count()

        logger.debug(f"/getAll got {len(content_index_results)} results")

        # Enrich results with usage statistics
        usage_service = get_usage_service()
        results_dict = [item.model_dump() for item in content_index_results]
        enriched_results = usage_service.enrich_content_with_usage(results_dict)

        response: ContentGetAllResponse = ContentGetAllResponse(
            results_count=len(enriched_results),
            results=als_responses(BeitragResponse, enriched_results, aufrufer),
            total_records_count=total_count,
        )

        return response
    except Exception as e:
        logger.error(f"Error in /getAll: {type(e).__name__}", exc_info=True)
        raise HTTPException(status_code=500, detail=INTERNER_FEHLER)


async def _aussagen_zu(
    beitrag_ids: List[Any],
    statement_service: StatementService,
    themen_service: AussageThemenService,
) -> Dict[str, Dict[str, Any]]:
    """Je Beitrags-ID, worauf er antwortet (ID, Text, Themen); bei einem Fehler leer."""
    try:
        aussagen = await aussagen_fuers_album(
            [uuid.UUID(str(i)) for i in beitrag_ids], statement_service, themen_service
        )
        return {str(k): {**v, "id": str(v["id"])} for k, v in aussagen.items()}
    except Exception as e:
        logger.warning(f"Aussagen zu /recent nicht lesbar: {type(e).__name__}")
        return {}


async def _neueste_oder_keine(
    typ: str, dienst: Optional[BaseContentService], limit: int
) -> List[Any]:
    """Die neuesten eines Typs; ohne Dienst oder bei einem Fehler keine (geloggt)."""
    if dienst is None:
        return []
    try:
        return await dienst.get_recent(limit)
    except Exception as e:
        logger.warning(f"/recent ohne {typ}: {type(e).__name__}", exc_info=True)
        return []


# Get recent content
@router.get("/recent")
async def get_recent_content(
    aufrufer: Aufrufer = Depends(get_aufrufer),
    limit: int = Query(default=6, ge=1, le=20),
    gemischt: bool = Query(default=False),
    settings: Settings = Depends(get_settings),
    reference_service: ReferenceService = Depends(get_reference_service),
    varianten: VariantenRepository = Depends(get_varianten_repository),
    statement_service: StatementService = Depends(get_statement_service),
    themen_service: AussageThemenService = Depends(get_aussage_themen_service),
    post_service: BaseContentService = Depends(get_post_service),
    image_service: Optional[BaseContentService] = Depends(get_image_service),
) -> Dict[str, Any]:
    """
    Die neuesten sichtbaren Beitraege aller vier Typen, gemischt nach Zeit (neueste
    zuerst): Kommentare, Hintergrundinfos, Posts und Bilder.

    Posts und Bilder (Startseite lebendig, 07.12.2026) bekommen genau die Felder, die
    die anonyme Suche von ihnen zeigt, auch fuer Angemeldete: kein Anzeigename, keine
    Kennung, kein "eigener Beitrag" (Jura-Grenze, ``ANONYM``). Kommentare und
    Hintergrundinfos bleiben wie bisher (``fuer_aufrufer``).

    Je Eintrag aussage: worauf er antwortet (ID, Text, Themen), dieselbe Wahl wie
    auf der Beitragsseite; ohne Aussage None. Die Karte zeigt sie als "Antwort auf".

    Mit ``gemischt`` (Startseite mit Raster) statt der neuesten ``limit`` eine Auswahl aus
    den neuesten MISCHEN_AUS, in der sich die Themen abwechseln (``themen_streuen``), in
    dieser Reihenfolge. Die neueste Antwort steht weiter vorn.
    """
    try:
        logger.debug(f"/recent: limit={limit}, gemischt={gemischt}")
        vorrat = MISCHEN_AUS if gemischt else limit

        repository_factory = QdrantRepositoryFactory()
        je_typ = {
            "commentary": await repository_factory.create_commentary_repository(
                settings
            ).get_recent(limit=vorrat),
            "generictext": await repository_factory.create_generic_text_repository(
                settings
            ).get_recent(limit=vorrat),
            # Posts und Bilder kamen erst am 07.12.2026 dazu: Faellt einer aus, kommt
            # der Feed ohne ihn, statt ganz zu fehlen.
            "post": await _neueste_oder_keine("post", post_service, limit),
            # None, solange der Suchindex nicht bereit ist (dependencies.py)
            "image": await _neueste_oder_keine("image", image_service, limit),
        }
        logger.info(
            "/recent: " + ", ".join(f"{typ} {len(l)}" for typ, l in je_typ.items())
        )

        # Erst mischen und kuerzen, dann die Herkuenfte nachladen (je Herkunft eine
        # Abfrage): nur fuer die ``limit`` Eintraege, die der Feed zeigt.
        # Blockieren (Schalter blockieren): vor dem Kuerzen, damit der Feed voll bleibt
        blockiert = blockierte_kennungen(aufrufer)
        gewaehlt = neueste_mischen(
            [
                [
                    {
                        "created": getattr(b, "created", None),
                        "beitrag": b,
                        "result_type": typ,
                    }
                    for b in (
                        ohne_blockierte(liste, blockiert, "original_author")
                        if ausblendbar(typ)
                        else liste
                    )
                ]
                for typ, liste in je_typ.items()
            ],
            vorrat,
        )
        # Worauf jeder Beitrag antwortet (Rueckmeldungen zur BDK: ohne die Aussage fehlte
        # der Zusammenhang). Faellt das aus, kommt die Liste ohne, gemischt nach Zeit.
        aussagen = await _aussagen_zu(
            [eintrag["beitrag"].id for eintrag in gewaehlt],
            statement_service,
            themen_service,
        )
        if gemischt:
            gewaehlt = themen_streuen(gewaehlt, aussagen, limit)
        all_recent = []
        for eintrag in gewaehlt:
            await reference_service.herkunft_ergaenzen(eintrag["beitrag"])
            all_recent.append(
                {
                    **eintrag["beitrag"].model_dump(),
                    "result_type": eintrag["result_type"],
                }
            )

        usage_service = get_usage_service()
        angereichert = usage_service.enrich_content_with_usage(all_recent)
        # Je Eintrag das Response-DTO seines Typs; result_type gehoert nicht zum
        # Beitrag und kommt danach wieder dazu.
        # Vor fuer_aufrufer: Die Guete laesst die Stimme des Autors aus (#427).
        antworten = await guete_ergaenzen(
            [
                NEUESTE.get(e["result_type"], BeitragResponse).model_validate(e)
                for e in angereichert
            ]
        )
        fuer_aufrufer(
            [
                a
                for a, e in zip(antworten, angereichert)
                if e["result_type"] not in NUR_ANONYM
            ],
            aufrufer,
        )
        fuer_aufrufer(
            [
                a
                for a, e in zip(antworten, angereichert)
                if e["result_type"] in NUR_ANONYM
            ],
            ANONYM,
        )
        varianten_ergaenzen(antworten, varianten)
        enriched_results = [
            {**antwort.model_dump(mode="json"), "result_type": e["result_type"]}
            for e, antwort in zip(angereichert, antworten)
        ]

        for eintrag in enriched_results:
            eintrag["aussage"] = aussagen.get(str(eintrag["id"]))

        logger.info(f"/recent endpoint returning {len(enriched_results)} results")

        return {"results_count": len(enriched_results), "results": enriched_results}

    except Exception as e:
        logger.error(f"Error in /recent endpoint: {type(e).__name__}", exc_info=True)
        raise HTTPException(status_code=500, detail=INTERNER_FEHLER)


class GrobeZahlDto(BaseModel):
    """Eine grobe Zahl (domain/fangkorb_woche.py): ``zahl`` nur bei "genau" und "rund"."""

    art: Literal["keine", "einige", "genau", "rund"]
    zahl: Optional[int] = None


class FangkorbThemaDto(ThemaDto):
    anzahl: GrobeZahlDto


class FangkorbWocheResponse(BaseModel):
    """Fangkorb diese Woche: nur grobe Zahlen, keine Einwuerfe, keine Personen."""

    gefangen: GrobeZahlDto
    warten: GrobeZahlDto
    themen: List[FangkorbThemaDto] = []


def _grob_dto(zahl) -> GrobeZahlDto:
    return GrobeZahlDto(art=zahl.art, zahl=zahl.zahl)


# Unter /recent, weil das BFF diesen Pfad schon fuer Besucher freigibt (EndpointPolicy.cs),
# wie /usage/trending/woche.
@router.get("/recent/fangkorb", response_model=FangkorbWocheResponse)
async def fangkorb_diese_woche(
    einwuerfe: EinwurfRepository = Depends(get_einwurf_repository),
) -> FangkorbWocheResponse:
    """
    Lebenszeichen des Fangkorbs fuer die Startseite, auch ohne Konto: wie viele Einwuerfe
    in den letzten sieben Tagen dazukamen, wie viele davon noch auf einen Beitrag warten,
    und Themen-Chips ab drei Einwuerfen je Thema. Alle Zahlen grob
    (domain/fangkorb_woche.py); keine Saetze, Zitate, Links oder Namen aus Einwuerfen
    (Jura-Grenze 07.12.2026).

    Die Startseite fragt ohne Zutun: im Normalfall immer 200, ohne Einwuerfe mit "keine".
    """
    seit = datetime.datetime.now(datetime.timezone.utc) - datetime.timedelta(
        days=WOCHE_TAGE
    )
    try:
        gefangen, warten, je_thema = await run_in_threadpool(
            einwuerfe.seit_zaehlen, seit
        )
    except Exception as e:
        logger.error(f"Error in /recent/fangkorb: {type(e).__name__}", exc_info=True)
        raise HTTPException(status_code=500, detail=INTERNER_FEHLER)
    woche = fangkorb_woche(gefangen, warten, je_thema)
    return FangkorbWocheResponse(
        gefangen=_grob_dto(woche.gefangen),
        warten=_grob_dto(woche.warten),
        themen=[
            FangkorbThemaDto(
                **themen_dtos([schluessel])[0].model_dump(), anzahl=_grob_dto(anzahl)
            )
            for schluessel, anzahl in woche.themen
        ],
    )


class FeedSatzDto(BaseModel):
    """Ein Satz im Satz-Feed: nur Satz, Themen, Netzwerk als Wort und grobes Alter."""

    # ID des Satzes, nur fuer "Melden" (content_type feed_satz)
    id: str
    satz: str
    themen: List[ThemaDto] = []
    netzwerk: Optional[str] = None
    # Ganze Tage seit dem Erscheinen; 0 = heute
    alter_tage: int


class SatzFeedResponse(BaseModel):
    """Satz-Feed; bei Schalter aus ``aktiv: false`` und keine Saetze."""

    aktiv: bool
    saetze: List[FeedSatzDto] = []


def get_einwilligungen() -> Art9EinwilligungRepository:
    return get_art9_einwilligung_repository()


@router.get("/recent/fangkorb/saetze", response_model=SatzFeedResponse)
async def satz_feed(
    einwuerfe: EinwurfRepository = Depends(get_einwurf_repository),
    einwilligungen: Art9EinwilligungRepository = Depends(get_einwilligungen),
    settings: Settings = Depends(get_settings),
    aufrufer: Aufrufer = Depends(get_aufrufer),
) -> SatzFeedResponse:
    """
    Satz-Feed fuer den Kasten "Im Fangkorb diese Woche", auch ohne Konto: Saetze, die
    ihre Autorin mit "Ja, ohne Namen auf die Startseite" freigegeben hat, nach der
    Wartezeit hoechstens sieben Tage lang (Regeln: domain/satz_feed.py). Keine Namen,
    Kennungen von Personen, Links, Bild-Links und kein Text aus dem Einwurf.

    Automatisch abgerufen: bei Schalter ``satz_feed`` aus 200 mit ``aktiv: false``, ohne
    die Datenbank zu fragen.

    Blockieren (Schalter ``blockieren``): Saetze blockierter Personen fallen vor der
    Auswahl weg, damit der Feed voll bleibt. Das verraet nichts Neues: Im Fangkorb sehen
    Angemeldete den Namen zu jedem Satz.
    """
    if not schalter_wirksam("satz_feed", settings):
        return SatzFeedResponse(aktiv=False)
    jetzt = datetime.datetime.now(datetime.timezone.utc)
    wartezeit = satz_feed_wartezeit()
    von, bis = zeitfenster(jetzt, wartezeit)
    try:
        kandidaten = await run_in_threadpool(einwuerfe.feed_kandidaten, von, bis)
        zaehlende = await run_in_threadpool(
            einwilligungen.zaehlende, [k.user_id for k in kandidaten]
        )
    except Exception as e:
        logger.error(
            f"Error in /recent/fangkorb/saetze: {type(e).__name__}", exc_info=True
        )
        raise HTTPException(status_code=500, detail=INTERNER_FEHLER)
    kandidaten = ohne_blockierte(kandidaten, blockierte_kennungen(aufrufer), "user_id")
    saetze = feed_auswahl(kandidaten, zaehlende, jetzt, wartezeit)
    return SatzFeedResponse(
        aktiv=True,
        saetze=[
            FeedSatzDto(
                id=s.id,
                satz=s.satz,
                themen=themen_dtos(list(s.themen)),
                netzwerk=s.netzwerk,
                alter_tage=s.alter_tage,
            )
            for s in saetze
        ],
    )


@router.put(
    "/{beitrag_id}",
    status_code=204,
    dependencies=[Depends(require_art9_einwilligung)],
)
async def beitrag_aendern(
    beitrag_id: uuid.UUID,
    request: BeitragAendernRequest,
    x_user: Optional[str] = Header(default=None),
    service: BeitragAendernService = Depends(get_beitrag_aendern_service),
) -> Response:
    """
    Der Autor aendert Titel, Text und Herkunft seines Kommentars oder seiner
    Hintergrundinfo (#299), beim Kommentar auch Kurz- und Langfassung (#551). Die
    Suche findet danach den neuen Text.

    404 auch fuer gesperrte und geloeschte Beitraege, wie beim Loeschen.
    """
    if not angemeldet(x_user):
        raise HTTPException(status_code=401, detail="Dafür musst du angemeldet sein.")

    aenderung = Aenderung(
        titel=request.title,
        text=request.text,
        herkuenfte=[
            HerkunftAngabe(h.reference_string, h.description)
            for h in request.references
        ],
        cc0_wortlaut=request.cc0_wortlaut,
        kurzfassung=request.short_text,
        langfassung=request.long_text,
    )
    try:
        ergebnis = await service.aendern(beitrag_id, x_user, aenderung)
    except Validierungsfehler as fehler:
        raise HTTPException(status_code=400, detail=fehler.antworttext)
    if ergebnis is AenderErgebnis.NICHT_DA:
        raise HTTPException(status_code=404, detail="Beitrag nicht gefunden.")
    if ergebnis is AenderErgebnis.NICHT_AUTOR:
        raise HTTPException(
            status_code=403, detail="Ändern kann nur der Autor des Beitrags."
        )
    if ergebnis is AenderErgebnis.NICHT_AENDERBAR:
        raise HTTPException(
            status_code=400, detail="Posts und Bilder lassen sich nicht ändern."
        )
    if ergebnis is AenderErgebnis.MELDUNG_OFFEN:
        raise HTTPException(
            status_code=409, detail="Der Beitrag lässt sich gerade nicht ändern."
        )
    return Response(status_code=204)


# response_model=None: Ein Union-Modell liesse Pydantic den Typ raten; die Antwort ist
# das DTO ihres Typs (die Feldauswahl), dazu die eigene Stimme und (#603) aussage und
# weitere_antworten (services/beitrag_kontext.py). Deshalb stehen sie nicht in OpenAPI.
@router.get("/beitrag/{beitrag_id}", response_model=None)
async def beitrag_ansehen(
    beitrag_id: uuid.UUID,
    laden: BeitragLader = Depends(get_beitrag_laden),
    commentary_service: BaseContentService = Depends(get_commentary_service),
    generic_text_service: BaseContentService = Depends(get_generic_text_service),
    post_service: BaseContentService = Depends(get_post_service),
    image_service: Optional[BaseContentService] = Depends(get_image_service),
    reference_service: ReferenceService = Depends(get_reference_service),
    aufrufer: Aufrufer = Depends(get_aufrufer),
    voting_service: VotingService = Depends(get_voting_service),
    statement_service: StatementService = Depends(get_statement_service),
    themen_service: AussageThemenService = Depends(get_aussage_themen_service),
) -> Dict[str, Any]:
    """
    Ein Beitrag jedes Typs unter seiner eigenen Adresse (/beitrag/:id, #300).

    Die Adresse traegt nur die ID; den Typ liest erst das aggregierte Repository,
    den Beitrag mit seinen Feldern dann der Dienst seines Typs (die Antwort je Typ:
    dtos/beitragstypen.py). Herkunft und Nutzung wie in /recent. Oeffentlich wie die
    Suche (BFF: EndpointPolicy.AllowAnonymous).

    404 fuer gesperrte, geloeschte und nie vorhandene Beitraege, auch fuer Admins:
    Gesperrtes finden sie ueber die Moderation (GLOSSARY.md, "Gesperrt"). Aussage
    und Herkunft sind keine Beitraege und haben hier keine Adresse.

    user_vote ist die Stimme der angemeldeten Person wie in der Suche, damit die
    Seite das Abstimmen anbietet (Entscheidung @BanSe 03.11.); ohne Anmeldung None.

    aussage und weitere_antworten (#603): die Aussage, auf die der Beitrag
    antwortet (ID, Text, Themen), und bis zu fuenf weitere sichtbare Antworten zu ihr (ID,
    Typ, Titel); ohne Aussage None und []. Scheitert das Nachschlagen, bleibt die
    Seite mit dem Beitrag allein (services/beitrag_kontext.py). Weitere Antworten
    blockierter Personen fallen weg (Schalter ``blockieren``); der Beitrag selbst
    bleibt, denn wer seine Adresse aufruft, will ihn sehen.
    """
    nicht_da = HTTPException(status_code=404, detail="Beitrag nicht gefunden.")
    dienste = {
        ContentType.COMMENTARY.value: commentary_service,
        ContentType.GENERIC_TEXT.value: generic_text_service,
        ContentType.POST.value: post_service,
        ContentType.IMAGE.value: image_service,
    }
    try:
        allgemein = await laden(beitrag_id)
    except BeitragUnlesbar:
        # Geloggt hat beitrag_laden.
        raise HTTPException(status_code=500, detail=INTERNER_FEHLER)
    typ = allgemein.content_type.value if allgemein else None
    if typ not in ANTWORT_JE_TYP:
        raise nicht_da
    dienst = dienste[typ]
    if dienst is None:
        # get_image_service liefert None, solange der Suchindex nicht bereit ist.
        logger.error(f"No service for content type {typ} in /beitrag")
        raise HTTPException(status_code=503, detail=INTERNER_FEHLER)

    try:
        beitrag = await dienst.get(beitrag_id)
    except ValidationError:
        # Vor ValueError, denn Pydantics ValidationError ist einer; kaputt, nicht
        # abwesend. Geloggt hat das Repository.
        raise HTTPException(status_code=500, detail=INTERNER_FEHLER)
    except ValueError:
        # Zwischen beiden Lesungen gesperrt oder geloescht (base_repository.get).
        raise nicht_da

    try:
        await reference_service.herkunft_ergaenzen(beitrag)
        [mit_nutzung] = get_usage_service().enrich_content_with_usage(
            [beitrag.model_dump()]
        )
        [antwort] = await als_responses_mit_guete(
            ANTWORT_JE_TYP[typ], [mit_nutzung], aufrufer
        )
        # get_user_vote faengt Datenbankfehler selbst ab: ohne Stimme bleibt die Seite.
        stimme = (
            voting_service.get_user_vote(aufrufer.kennung, beitrag_id)
            if aufrufer.angemeldet
            else None
        )
    except Exception as e:
        logger.error(f"Error in /beitrag: {type(e).__name__}", exc_info=True)
        raise HTTPException(status_code=500, detail=INTERNER_FEHLER)

    try:
        kontext = await kontext_laden(
            beitrag_id, statement_service, blockierte_kennungen(aufrufer)
        )
    except Exception as e:
        logger.warning(f"Kontext zu /beitrag nicht ladbar: {type(e).__name__}")
        kontext = BeitragKontext()
    try:
        themen_ergaenzen(kontext, themen_service)
    except Exception as e:
        # Die Aussage bleibt stehen; themen None, damit die Seite kein Zuordnen
        # anbietet (es ersetzte die vorhandenen Themen).
        logger.warning(f"Themen zu /beitrag nicht ladbar: {type(e).__name__}")
        if kontext.aussage is not None:
            kontext.aussage.themen = None
    return {
        **antwort.model_dump(mode="json"),
        "user_vote": stimme,
        **kontext.als_json(),
    }


@router.delete("/{beitrag_id}", status_code=204)
async def beitrag_loeschen(
    beitrag_id: uuid.UUID,
    x_user: Optional[str] = Header(default=None),
    service: BeitragLoeschenService = Depends(get_beitrag_loeschen_service),
) -> Response:
    """
    Der Autor loescht seinen Beitrag: Zustand "geloescht", der Beitrag bleibt
    gespeichert (#250). Endgueltig entfernen nur Admins nach dem Loeschkonzept
    (DELETE /api/v1/moderation/content/..., docs/LOESCHKONZEPT.md).

    404 auch fuer gesperrte und schon geloeschte Beitraege: Fuer den Autor sind
    sie nicht da.
    """
    if not angemeldet(x_user):
        raise HTTPException(status_code=401, detail="Dafür musst du angemeldet sein.")

    try:
        ergebnis = await service.loeschen(beitrag_id, x_user)
    except VerweiseNichtEntfernt:
        # Wie beim Admin-Weg: kein Erfolg melden, der Beitrag ist noch sichtbar (#294).
        raise HTTPException(
            status_code=500,
            detail="Der Beitrag ist nicht gelöscht; bitte erneut versuchen.",
        )
    if ergebnis is LoeschErgebnis.NICHT_DA:
        raise HTTPException(status_code=404, detail="Beitrag nicht gefunden.")
    if ergebnis is LoeschErgebnis.NICHT_AUTOR:
        raise HTTPException(
            status_code=403, detail="Löschen kann nur der Autor des Beitrags."
        )
    return Response(status_code=204)
