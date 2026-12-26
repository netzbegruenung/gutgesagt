"""
Meine Teams (services/team_service.py): die eigenen Mitgliedschaften lesen, ein Team
verlassen und die Einwilligung "Team öffentlich am Namen zeigen" geben oder
zuruecknehmen; dazu die eigenen offenen Team-Einladungen (GLOSSARY.md), nach denen die
App fragt. Nur fuer die angemeldete Person selbst; fremde Mitgliedschaften gibt
es ueber keine Schnittstelle, auch nicht fuer Admins.
"""

import asyncio
import uuid
from datetime import date
from typing import List, Literal, Optional

from fastapi import APIRouter, Depends, HTTPException, Response
from pydantic import BaseModel, Field

from core.logging import get_logger
from api.v1.einladungen import (
    CodeRequest,
    TeamPruefenResponse,
    team_pruefen_response,
)
from dependencies import get_einladung_service, require_user
from domain.themen import NACH_SCHLUESSEL as THEMEN_NACH_SCHLUESSEL
from domain.teams import (
    motiv_name,
    OEFFENTLICH_KENNUNG,
    OEFFENTLICH_WORTLAUTE,
    UnbekannterWortlaut,
)
from domain.team_duell import (
    DUELL_KENNUNG,
    DUELL_WORTLAUTE,
    KNOPF_JA as DUELL_KNOPF_JA,
    KNOPF_NEIN as DUELL_KNOPF_NEIN,
)
from services.einladung_service import EinladungService, KeinEigenesTeam
from services.team_duell_service import (
    DuellAus,
    DuellStand,
    KeineEigeneMitgliedschaft,
    PartnerTeam,
    TeamDuellService,
    get_team_duell_service,
)
from services.team_fortschritt_service import (
    TeamFortschrittService,
    TeamStand,
    get_team_fortschritt_service,
)
from services.team_service import (
    OeffentlichAus,
    TeamService,
    get_team_service,
)

logger = get_logger(__name__)

router = APIRouter()


class TeamWirkungResponse(BaseModel):
    """
    Team-Fortschritt (#784) der letzten abgeschlossenen Woche, nie der laufenden. Nur
    gerundete Texte ("weniger als 10", "rund 45"), nie die genaue Zahl; unter 5
    Mitgliedern mit Einwilligung nur ``waechst_noch``.
    """

    # Montag der abgeschlossenen Woche
    woche: date
    waechst_noch: bool
    beitraege: Optional[str] = None
    bewertungen: Optional[str] = None
    gepostet: Optional[str] = None
    # Nur mit Schalter team_stand: alle drei "weniger als 10" (dann ein Satz statt drei Zeilen)
    alle_unter_zehn: Optional[bool] = None
    # Erledigte Kontern-Haeppchen; nur mit wirksamem Schalter haeppchen_punkte
    haeppchen: Optional[str] = None


class TeamHaeppchenZielResponse(BaseModel):
    """
    Zweites Wochenziel fuer Kontern-Haeppchen (#936): "🎯 N Haeppchen" der laufenden Woche
    ohne Stand und ob die vorige Woche es geschafft hat. Nur mit Schalter haeppchen_punkte.
    """

    ziel: int
    vorige_geschafft: bool


class TeamQuestResponse(BaseModel):
    """
    Team-Quest (#792): das Ziel der laufenden Woche ohne Stand (nie live) und ob das
    Ziel der Vorwoche geschafft ist. Ein verfehltes Ziel kommt nicht vor.
    """

    # Laufende Woche; null, wenn es (noch) keine Quest gibt
    woche: Optional[date] = None
    ziel: Optional[int] = None
    thema: Optional[str] = None
    thema_name: Optional[str] = None
    thema_motiv: Optional[str] = None
    vorige_geschafft: bool = False
    vorige_thema_name: Optional[str] = None


class TeamLiveResponse(BaseModel):
    """
    Team live (Basisfunktion seit v1.8.0; Jura-Akte 28.11.2026, Weg A vom 19.12.2026): nur
    in Teams ab 20 Mitgliedern mit Einwilligung, nur aus vorberechneten Stundenbloecken.
    ``vortag``: Alltag, ``tagessumme`` ist der abgeschlossene Vortag (ab 10 verschiedenen
    Beitragenden, sonst null), ``bis`` null, ``laeuft_noch`` false. Sonst
    (Veranstaltungstag):
    ``tagessumme`` ist die heute freigegebene Summe auf 10 abgerundet ("weniger als
    10", "rund 80"), ``bis`` die volle Stunde (deutsche Zeit), bis zu der sie reicht;
    beide null, solange heute noch kein Block freigegeben ist. ``laeuft_noch``: Die
    letzte Stunde ist noch nicht freigegeben. ``mitglieder``: auf 10 abgerundet.
    ``quest_stufe``: 0 bis 3 (Drittel, 3 geschafft), null ohne Quest. ``vortag``: der
    Stand des Vortags (Alltag) statt des laufenden Tags.
    """

    laeuft_noch: bool
    mitglieder: Optional[int] = None
    bis: Optional[int] = None
    tagessumme: Optional[str] = None
    quest_stufe: Optional[int] = None
    vortag: bool = False


class DuellPartnerResponse(BaseModel):
    """Das gepaarte Team: Name, Motiv, Groessenklasse ("10–24"); nie Personen."""

    name: str
    motiv: Optional[str] = None
    motiv_name: Optional[str] = None
    klasse: str


class DuellLaufendResponse(BaseModel):
    """
    Die laufende Woche: ``teilnahme`` "duell" (mit Partner und gemeinsamem Balken
    ``beantwortet`` von ``liste``), "bestmarke" (gegen die eigene Bestmarke) oder
    "wartet" (diese Woche nicht dabei, etwa unter 3 bzw. 5 Mitgliedern mit
    Duell-Einwilligung oder erst nach dem Montag eingewilligt). Nie der Stand je Team.
    """

    teilnahme: Literal["duell", "bestmarke", "wartet"]
    partner: Optional[DuellPartnerResponse] = None
    liste: int = 0
    beantwortet: int = 0
    thema_name: Optional[str] = None


class DuellErgebnisResponse(BaseModel):
    """
    Die vorige Woche: Werte je Mitglied (auf 0,5 gerundet), wer vorn lag ("wir",
    "partner", "gleichauf"), Abstand ("knapp", "deutlich") und Doppelsieg. Ohne Partner
    (Bestmarke) nur ``eigener_wert``.
    """

    woche: date
    eigener_wert: float
    partner: Optional[DuellPartnerResponse] = None
    partner_wert: Optional[float] = None
    vorn: Optional[Literal["wir", "partner", "gleichauf"]] = None
    abstand: Optional[Literal["knapp", "deutlich"]] = None
    doppelsieg: bool = False
    liste: int = 0
    beantwortet: int = 0


class TeamDuellResponse(BaseModel):
    """
    Duell der Woche (Schalter team_duelle, ADR 0004 Ergaenzung 10.12.2026), nur fuer
    Mitglieder. ``eingewilligt``: eigene Antwort auf die Duell-Frage (null: nie gefragt).
    Der Wortlaut ist von Jura geprueft (10.12.2026). ``wimpel``: gewonnene Duelle der Saison;
    ``bestmarke_stufe`` 0 bis 5, ``bestmarke_neu``: die vorige Woche hob die Stufe.
    """

    eingewilligt: Optional[bool] = None
    kennung: str
    text: str
    knopf_ja: str
    knopf_nein: str
    laufend: DuellLaufendResponse
    ergebnis: Optional[DuellErgebnisResponse] = None
    wimpel: int = 0
    bestmarke_stufe: int = 0
    bestmarke_neu: bool = False


class DuellAntwortRequest(BaseModel):
    teilnehmen: bool
    # Kennung des Wortlauts, der gezeigt wurde
    wortlaut: str = Field(..., max_length=64)


class MeinTeamResponse(BaseModel):
    # Zum Verlassen: DELETE /api/v1/teams/meine/{id}
    id: uuid.UUID
    team_name: str
    motiv: Optional[str]
    # Name des Motivs fuer Alt-Text und Beschriftung
    motiv_name: Optional[str]
    saison: str
    nummer: int
    eingetreten_am: date
    # Ob das Team zur aktuellen Saison gehoert, oder zur naechsten geplanten, fuer die
    # Teamlinks schon vor ihrem Beginn angelegt werden (sonst ein Abzeichen vergangener
    # Saisons)
    aktuelle_saison: bool
    # Nur mit Schalter team_fortschritt und deckender Einwilligung, sonst null
    wirkung: Optional[TeamWirkungResponse] = None
    # Nur mit Schalter team_quests und ab der Schwelle, sonst null
    quest: Optional[TeamQuestResponse] = None
    # Team live (Basisfunktion): nur ab 20 Mitgliedern mit Einwilligung, sonst null
    live: Optional[TeamLiveResponse] = None
    # Nur mit Schalter haeppchen_punkte und ab der Schwelle, sonst null (#936)
    haeppchen_ziel: Optional[TeamHaeppchenZielResponse] = None
    # Ein Admin hat das Team in ein Team nach Gruppe umbenannt: einmal den Hinweis
    # zeigen (Wortlaut im Frontend, shared/team-texte.ts), dann
    # POST /api/v1/teams/meine/{id}/umbenennung-gesehen
    umbenennung_hinweis: bool = False
    # Nur mit Schalter team_duelle, Team der aktuellen Saison und deckender Einwilligung
    duell: Optional[TeamDuellResponse] = None
    # Ein gespeichertes Ja zum Duell, unabhaengig von Schalter, "nicht ins Duell" und
    # Saison: Dann steht "Ohne Duell weiter" auch ohne ``duell`` (Art. 7 Abs. 3 DSGVO);
    # zurueckgenommen wird ueber PUT /api/v1/teams/meine/{id}/duell, das ein Nein immer annimmt
    duell_ja_gespeichert: bool = False


class MeineTeamsResponse(BaseModel):
    # Schalter teams: false heisst, es gehen keine neuen Beitritte, die vorhandenen
    # Mitgliedschaften lassen sich aber weiter ansehen und verlassen.
    teams_aktiv: bool = True
    aktuelle_saison: str
    # Schalter teams_oeffentlich: nur wenn true den Umschalter zeigen
    oeffentlich_verfuegbar: bool
    # Juengste Antwort auf "Team öffentlich am Namen zeigen"; null: nie gefragt
    oeffentlich_zeigen: Optional[bool]
    oeffentlich_kennung: Optional[str]
    oeffentlich_text: Optional[str]
    teams: List[MeinTeamResponse]


class TeamlinkResponse(BaseModel):
    """
    "Leute einladen": ein aktiver Teamlink des eigenen Teams, nur Code und die Stufe der
    freien Plaetze, "viele" (ab 10) oder "wenige", nie die Zahl: Sie waere ein
    Live-Zaehler der Beitritte (Jura-Kurzpruefung 28.11.2026). Die Adresse baut das
    Frontend (/einladung#<code>). Beide null: gerade kein Link offen. Keine Notiz,
    keine Zaehler, keine anderen Links, keine Personen.
    """

    code: Optional[str] = None
    plaetze: Optional[Literal["viele", "wenige"]] = None


class OeffentlichRequest(BaseModel):
    zeigen: bool
    # Kennung des Wortlauts, der gezeigt wurde
    wortlaut: str = Field(..., max_length=64)


def _service() -> TeamService:
    return get_team_service()


def _fortschritt() -> TeamFortschrittService:
    return get_team_fortschritt_service()


def _thema_name(schluessel: Optional[str]) -> Optional[str]:
    thema = THEMEN_NACH_SCHLUESSEL.get(schluessel or "")
    return thema.name if thema else None


def _live_response(stand: Optional[TeamStand]) -> Optional[TeamLiveResponse]:
    if stand is None or stand.live is None:
        return None
    return TeamLiveResponse(**vars(stand.live))


def _haeppchen_ziel_response(
    stand: Optional[TeamStand],
) -> Optional[TeamHaeppchenZielResponse]:
    if stand is None or stand.haeppchen_ziel is None:
        return None
    return TeamHaeppchenZielResponse(**vars(stand.haeppchen_ziel))


def _quest_response(stand: Optional[TeamStand]) -> Optional[TeamQuestResponse]:
    if stand is None or stand.quest is None:
        return None
    laufende = stand.quest.laufende
    thema = THEMEN_NACH_SCHLUESSEL.get(laufende.thema or "") if laufende else None
    return TeamQuestResponse(
        woche=laufende.woche if laufende else None,
        ziel=laufende.ziel if laufende else None,
        thema=thema.schluessel if thema else None,
        thema_name=thema.name if thema else None,
        thema_motiv=thema.motiv if thema else None,
        vorige_geschafft=stand.quest.vorige_geschafft,
        vorige_thema_name=_thema_name(stand.quest.vorige_thema),
    )


def _duell_dienst() -> TeamDuellService:
    return get_team_duell_service()


def _partner_response(
    partner: Optional[PartnerTeam],
) -> Optional[DuellPartnerResponse]:
    if partner is None:
        return None
    return DuellPartnerResponse(
        name=partner.name,
        motiv=partner.motiv,
        motiv_name=motiv_name(partner.motiv),
        klasse=partner.klasse,
    )


def _duell_response(
    team_name: str, stand: Optional[DuellStand]
) -> Optional[TeamDuellResponse]:
    if stand is None:
        return None
    laufend = stand.laufend
    e = stand.ergebnis
    return TeamDuellResponse(
        eingewilligt=stand.eingewilligt,
        kennung=DUELL_KENNUNG,
        text=DUELL_WORTLAUTE[DUELL_KENNUNG].format(team=team_name),
        knopf_ja=DUELL_KNOPF_JA,
        knopf_nein=DUELL_KNOPF_NEIN,
        laufend=DuellLaufendResponse(
            teilnahme=laufend.teilnahme,
            partner=_partner_response(laufend.partner),
            liste=laufend.liste,
            beantwortet=laufend.beantwortet,
            thema_name=_thema_name(laufend.thema),
        ),
        ergebnis=(
            DuellErgebnisResponse(
                woche=e.woche,
                eigener_wert=e.eigener_wert,
                partner=_partner_response(e.partner),
                partner_wert=e.partner_wert,
                vorn=e.vorn,
                abstand=e.abstand,
                doppelsieg=e.doppelsieg,
                liste=e.liste,
                beantwortet=e.beantwortet,
            )
            if e is not None
            else None
        ),
        wimpel=stand.wimpel,
        bestmarke_stufe=stand.bestmarke_stufe,
        bestmarke_neu=stand.bestmarke_neu,
    )


async def _duelle(dienst: TeamDuellService, user_id: str):
    """Duell-Staende; scheitert das, fehlen sie, die Teams bleiben."""
    try:
        return await dienst.staende(user_id)
    except Exception as e:
        logger.error(f"Team duels not loaded: {type(e).__name__}")
        return {}


async def _duell_ja(dienst: TeamDuellService, user_id: str) -> set:
    """IDs der eigenen Mitgliedschaften mit gespeichertem Ja; scheitert das, keine."""
    try:
        return {
            a.mitgliedschaft_id
            for a in await asyncio.to_thread(dienst.gespeicherte_ja, user_id)
        }
    except Exception as e:
        logger.error(f"Stored duel consents not loaded: {type(e).__name__}")
        return set()


async def _staende(fortschritt: TeamFortschrittService, user_id: str):
    """Fortschritt und Quests; scheitert das, fehlen sie, die Teams bleiben."""
    try:
        return await fortschritt.staende(user_id)
    except Exception as e:
        logger.error(f"Team progress not loaded: {type(e).__name__}")
        return {}


class OffeneEinladungResponse(BaseModel):
    code: str
    team: TeamPruefenResponse


class OffeneEinladungenResponse(BaseModel):
    einladungen: List[OffeneEinladungResponse]


@router.get("/offene-einladungen", response_model=OffeneEinladungenResponse)
async def offene_einladungen(
    user_id: str = Depends(require_user),
    einladungen: EinladungService = Depends(get_einladung_service),
):
    """
    Die eigenen offenen Team-Einladungen mit dem, was die Frage "Ins Team?" braucht.
    Erledigte werden dabei geloescht. Auch bei ausgeschaltetem Schalter teams 200 mit
    leerer Liste, kein 404: Die App fragt ohne Zutun der Person (Gateway-fail2ban).
    """
    offen = await asyncio.to_thread(einladungen.offene_einladungen, user_id)
    oeffentlich = bool(offen) and einladungen.teams.oeffentlich_wirksam()
    return OffeneEinladungenResponse(
        einladungen=[
            OffeneEinladungResponse(
                code=o.code, team=team_pruefen_response(o.info, oeffentlich)
            )
            for o in offen
        ]
    )


@router.post("/offene-einladungen/ablehnen", status_code=204)
async def offene_einladung_ablehnen(
    request: CodeRequest,
    user_id: str = Depends(require_user),
    einladungen: EinladungService = Depends(get_einladung_service),
):
    """
    "Nein, ohne Team weiter": loescht die eigene offene Zeile. Immer 204, auch ohne
    Zeile. Der Code steht im Rumpf, nie im Pfad: Pfade landen mit Adresse und Zeit im
    Zugriffsprotokoll.
    """
    await asyncio.to_thread(
        einladungen.offene_einladung_ablehnen, user_id, request.code
    )
    return Response(status_code=204)


@router.get("/meine", response_model=MeineTeamsResponse)
async def meine_teams(
    user_id: str = Depends(require_user),
    service: TeamService = Depends(_service),
    fortschritt: TeamFortschrittService = Depends(_fortschritt),
    duelle_dienst: TeamDuellService = Depends(_duell_dienst),
):
    """
    Die eigenen Teams aller Saisons, neueste zuerst. Bei ausgeschaltetem Schalter teams
    die eigenen (zum Ansehen und Verlassen, ohne Umschalter); ohne eigene eine leere
    Liste mit ``teams_aktiv: false``, kein 404: "Meine Beitraege" laedt selbst nach, und
    das Gateway sperrt eine IP nach 50 Antworten 404 (docs/ARCHITECTURE.md).
    Je Team mit Schalter team_fortschritt die Wirkung der letzten abgeschlossenen
    Woche, mit team_quests die Quest und mit team_live den Live-Stand des Tages; nur
    fuer die eigenen Teams.
    """
    teams = await asyncio.to_thread(service.meine, user_id)
    aktiv = service.wirksam()
    saison = service.aktuelle_saison()
    # Ein Team der naechsten Saison (Teamlink vor ihrem Beginn) ist nicht vergangen
    nicht_vergangen = {saison, service.saison_vorschlag()}
    verfuegbar = aktiv and service.oeffentlich_wirksam()
    antwort = (
        await asyncio.to_thread(service.oeffentlich_stand, user_id)
        if verfuegbar
        else None
    )
    staende = await _staende(fortschritt, user_id) if teams else {}
    duelle = await _duelle(duelle_dienst, user_id) if teams else {}
    duell_ja = await _duell_ja(duelle_dienst, user_id) if teams else set()
    return MeineTeamsResponse(
        teams_aktiv=aktiv,
        aktuelle_saison=saison,
        oeffentlich_verfuegbar=verfuegbar,
        oeffentlich_zeigen=antwort.zeigen if antwort else None,
        oeffentlich_kennung=OEFFENTLICH_KENNUNG if verfuegbar else None,
        oeffentlich_text=(
            OEFFENTLICH_WORTLAUTE[OEFFENTLICH_KENNUNG] if verfuegbar else None
        ),
        teams=[
            MeinTeamResponse(
                id=t.id,
                team_name=t.team_name,
                motiv=t.team_motiv,
                motiv_name=motiv_name(t.team_motiv),
                saison=t.saison,
                nummer=t.nummer,
                eingetreten_am=t.eingetreten_am,
                aktuelle_saison=t.saison in nicht_vergangen,
                wirkung=(
                    TeamWirkungResponse(
                        **vars(staende[(t.team_name, t.saison)].wirkung)
                    )
                    if (t.team_name, t.saison) in staende
                    else None
                ),
                quest=_quest_response(staende.get((t.team_name, t.saison))),
                live=_live_response(staende.get((t.team_name, t.saison))),
                haeppchen_ziel=_haeppchen_ziel_response(
                    staende.get((t.team_name, t.saison))
                ),
                umbenennung_hinweis=t.umbenennung_hinweis,
                duell=_duell_response(t.team_name, duelle.get((t.team_name, t.saison))),
                duell_ja_gespeichert=t.id in duell_ja,
            )
            for t in teams
        ],
    )


@router.delete("/meine/{mitgliedschaft_id}", status_code=204)
async def team_verlassen(
    mitgliedschaft_id: uuid.UUID,
    user_id: str = Depends(require_user),
    service: TeamService = Depends(_service),
):
    """
    "Team verlassen": loescht die eigene Mitgliedschaft sofort (Widerruf der
    Einwilligung). Geht auch bei ausgeschaltetem Schalter. 404: keine eigene.
    """
    if not await asyncio.to_thread(service.verlassen, user_id, mitgliedschaft_id):
        raise HTTPException(status_code=404, detail="Not found")
    return Response(status_code=204)


@router.post("/meine/{mitgliedschaft_id}/umbenennung-gesehen", status_code=204)
async def umbenennung_gesehen(
    mitgliedschaft_id: uuid.UUID,
    user_id: str = Depends(require_user),
    service: TeamService = Depends(_service),
):
    """
    Der einmalige Hinweis nach einer Umbenennung in ein Team nach Gruppe ist gezeigt;
    er kommt danach nicht wieder. Immer 204, auch ohne eigene Mitgliedschaft oder
    offenen Hinweis: Das Frontend ruft es ohne Zutun der Person (Gateway-fail2ban).
    """
    await asyncio.to_thread(
        service.umbenennung_hinweis_gesehen, user_id, mitgliedschaft_id
    )
    return Response(status_code=204)


@router.get("/meine/{mitgliedschaft_id}/teamlink", response_model=TeamlinkResponse)
async def team_teamlink(
    mitgliedschaft_id: uuid.UUID,
    user_id: str = Depends(require_user),
    einladungen: EinladungService = Depends(get_einladung_service),
):
    """
    "Leute einladen" unter "Meine Teams": ein aktiver, nicht abgelaufener und nicht
    aufgebrauchter Teamlink dieses Teams (gleicher Name, gleiche Saison), bei mehreren
    der mit den meisten Restplaetzen. Nur fuer Mitglieder: geprueft ueber die eigene
    Mitgliedschaft, sonst 404 wie beim Verlassen. Ohne offenen Link oder bei
    ausgeschaltetem Schalter teams 200 mit null, kein 404 (Gateway-fail2ban).
    """
    try:
        link = await asyncio.to_thread(
            einladungen.teamlink_fuer_mitglied, user_id, mitgliedschaft_id
        )
    except KeinEigenesTeam:
        raise HTTPException(status_code=404, detail="Not found")
    if link is None:
        return TeamlinkResponse()
    return TeamlinkResponse(code=link.code, plaetze=link.plaetze)


@router.put("/oeffentlich", status_code=204)
async def team_oeffentlich(
    anfrage: OeffentlichRequest,
    user_id: str = Depends(require_user),
    service: TeamService = Depends(_service),
):
    """
    Einwilligung "Team öffentlich am Namen zeigen" geben (zeigen true) oder
    zuruecknehmen (false). Ja nur bei wirksamem Schalter teams_oeffentlich (sonst
    409), Zuruecknehmen geht immer. Unbekannter Wortlaut: 422.
    """
    try:
        await asyncio.to_thread(
            service.oeffentlich_antworten, user_id, anfrage.zeigen, anfrage.wortlaut
        )
    except UnbekannterWortlaut:
        raise HTTPException(status_code=422, detail="Unknown wording")
    except OeffentlichAus:
        raise HTTPException(status_code=409, detail="Not active")
    return Response(status_code=204)


@router.put("/meine/{mitgliedschaft_id}/duell", status_code=204)
async def team_duell_antworten(
    mitgliedschaft_id: uuid.UUID,
    anfrage: DuellAntwortRequest,
    user_id: str = Depends(require_user),
    dienst: TeamDuellService = Depends(_duell_dienst),
):
    """
    Duell-Einwilligung fuer ein eigenes Team geben (teilnehmen true) oder
    zuruecknehmen (false). Ja nur bei wirksamem Schalter team_duelle (sonst 409),
    Zuruecknehmen geht immer. Unbekannter Wortlaut: 422; keine eigene Mitgliedschaft: 404.
    """
    try:
        await asyncio.to_thread(
            dienst.antworten,
            user_id,
            mitgliedschaft_id,
            anfrage.teilnehmen,
            anfrage.wortlaut,
        )
    except UnbekannterWortlaut:
        raise HTTPException(status_code=422, detail="Unknown wording")
    except DuellAus:
        raise HTTPException(status_code=409, detail="Not active")
    except KeineEigeneMitgliedschaft:
        raise HTTPException(status_code=404, detail="Not found")
    return Response(status_code=204)
