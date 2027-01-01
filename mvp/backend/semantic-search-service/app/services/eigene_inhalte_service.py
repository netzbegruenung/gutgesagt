"""
Eigene Texte beim Loeschablauf (GLOSSARY.md "Eigene Texte", docs/LOESCHKONZEPT.md
"Selbstbedienung"): Wer die Einwilligung widerruft oder das Konto loescht, sieht
vorher alle eigenen Texte vollstaendig und loescht ganz, was erkennbar macht.

Arten eines Eintrags:

- ``beitrag``, ``aussage``, ``herkunft``: Punkte in Qdrant mit der Kennung als
  ``original_author``, in jedem Zustand (auch gesperrt oder selbst geloescht)
- ``satz``: Satz an einem Einwurf (PostgreSQL)
- ``uebung``: erschienene eingereichte Uebung
- ``einwurf``, ``einreichung``: nur zum Ansehen, sie gehen in jedem Fall

Die Liste ist vollstaendig oder ein Fehler: Kein Teil faengt Ausnahmen ab, sonst
bestaetigte die Person eine Liste, in der etwas fehlt.

Loeschen ist wiederholbar: Was schon weg ist, zaehlt nicht als Fehler; fremde Texte
lehnt ``loeschen`` ab, bevor irgendetwas geloescht wird.
"""

import asyncio
import hashlib
import json
import uuid
from dataclasses import dataclass, field
from datetime import datetime, timezone
from typing import Any, Dict, List, Optional, Sequence, Tuple

from qdrant_client.models import FieldCondition, Filter, MatchValue

from core.logging import get_logger
from domain.models.content_status import ContentStatus, zustand_aus_altwert
from domain.models.content_type import ContentType
from services.anzeigename_service import EHEMALIGE_PERSON_KENNUNG, KENNUNGSLISTEN
from services.wartung.beitraege_anonymisieren import geaenderte_felder

logger = get_logger(__name__)

# Kennung des Wortlauts, dem die Person am Pflichthaekchen zustimmt
# (frontend: eigene-texte.texte.ts, LOESCH_FASSUNG)
LOESCH_FASSUNG = "2026-12-24"

ANLAESSE = ("widerruf", "konto")

SEITE = 256

# Arten, die die Person anhaken kann
WAEHLBAR = ("beitrag", "aussage", "herkunft", "satz", "uebung")

# Textfelder je Punkt: Payload-Feld und Beschriftung, in der Reihenfolge der Anzeige.
# Jedes Textfeld der Modelle steht hier oder in OHNE_TEXT (Test
# test_jedes_textfeld_steht_in_der_liste).
FELDER: Tuple[Tuple[str, str], ...] = (
    ("title", "Titel"),
    ("text", "Text"),
    ("short_text", "Kurzfassung"),
    ("long_text", "Langfassung"),
    ("lernpunkte", "Darum wirkt’s"),
    ("kopiervorlage", "Kopiervorlage"),
    ("author", "Gepostet von"),
    ("platform", "Plattform"),
    ("url", "Link"),
    ("reference_string", "Herkunft"),
    ("image_url", "Bildadresse"),
)

# Felder ohne eigenen Wortlaut der Person (Kennungen, Zustand, Zahlen, Auswahlwerte)
OHNE_TEXT = frozenset(
    {
        "content_type",
        "original_author",
        "last_modified_by",
        "status",
        "origin",
        "cc0_wortlaut",
        "zweck",
        "style",
        "kniffe",
        "description_model",
    }
)


class FremderInhalt(Exception):
    """Ein Text der Auswahl gehoert der Person nicht."""


class StandGeaendert(Exception):
    """Die Liste ist nicht mehr die, die die Person gesehen hat."""


class RestNichtBestaetigt(ValueError):
    """Es bleibt Text stehen, die Zustimmung dazu fehlt."""


@dataclass(frozen=True)
class Feld:
    name: str
    text: str


@dataclass(frozen=True)
class Eintrag:
    art: str
    id: str
    typ: str
    titel: str
    felder: Tuple[Feld, ...]
    angelegt_am: Optional[datetime] = None
    # sichtbar, gesperrt oder geloescht
    zustand: str = "sichtbar"
    hinweis: Optional[str] = None
    bild_url: Optional[str] = None

    @property
    def waehlbar(self) -> bool:
        return self.art in WAEHLBAR

    @property
    def schluessel(self) -> Tuple[str, str]:
        return (self.art, self.id)

    def pruefwert(self) -> str:
        roh = json.dumps(
            [self.art, self.id, [[f.name, f.text] for f in self.felder]],
            ensure_ascii=False,
        )
        return hashlib.sha256(roh.encode()).hexdigest()[:32]


def bleibt_an_der_person(eintrag: Eintrag, obergrenze: Optional[datetime]) -> bool:
    """
    Nach einer neuen Einwilligung angelegt: Der Loeschauftrag erfasst den Text nicht
    (``Loeschauftrag.obergrenze``).
    """
    return bool(
        obergrenze and eintrag.angelegt_am and eintrag.angelegt_am >= obergrenze
    )


def stand_von(eintraege: Sequence[Eintrag]) -> str:
    """Kennzeichen des Stands der Liste: aendert sich ein Text, aendert es sich."""
    roh = ",".join(sorted(e.pruefwert() for e in eintraege))
    return hashlib.sha256(roh.encode()).hexdigest()


@dataclass
class Ergebnis:
    geloescht: int = 0
    fehlgeschlagen: List[Tuple[str, str]] = field(default_factory=list)
    bestaetigt: bool = False


@dataclass(frozen=True)
class Pruefstand:
    bestaetigt_am: Optional[datetime]
    # Texte, die seit der Bestaetigung neu oder geaendert sind
    neu: int
    # Von der Person selbst ganz geloescht
    geloescht: int

    @property
    def gilt(self) -> bool:
        return self.bestaetigt_am is not None and self.neu == 0


def _liste_aus(wert: Any) -> List[Any]:
    """Listen stehen im Payload teils als JSON-Text (Altbestand)."""
    if isinstance(wert, str):
        try:
            wert = json.loads(wert)
        except json.JSONDecodeError:
            return []
    return wert if isinstance(wert, list) else []


def _zeit(wert: Any) -> Optional[datetime]:
    if isinstance(wert, str) and wert:
        try:
            wert = datetime.fromisoformat(wert.replace("Z", "+00:00"))
        except ValueError:
            return None
    if not isinstance(wert, datetime):
        return None
    return wert if wert.tzinfo else wert.replace(tzinfo=timezone.utc)


def _zustand(payload: Dict[str, Any]) -> str:
    status = zustand_aus_altwert(payload.get("status"))
    if status == ContentStatus.BLOCKED.value:
        return "gesperrt"
    if status == ContentStatus.DELETED.value:
        return "geloescht"
    return "sichtbar"


def _text(wert: Any) -> str:
    if isinstance(wert, list):
        return "\n".join(str(w) for w in wert if str(w).strip())
    return "" if wert is None else str(wert)


def _art(typ: str) -> str:
    if typ == ContentType.STATEMENT.value:
        return "aussage"
    if typ == ContentType.REFERENCE.value:
        return "herkunft"
    return "beitrag"


def _kurz(text: str, laenge: int = 80) -> str:
    zeile = " ".join(text.split())
    return zeile if len(zeile) <= laenge else zeile[: laenge - 1] + "…"


class EigeneInhalteService:
    def __init__(
        self,
        manager: Any,
        repository: Any,
        einreichungen: Any,
        beitrag_entfernen: Any,
        haeppchen_vergessen: Any = None,
    ):
        """
        ``manager``: Embeddings-Manager (Qdrant); ``repository``:
        EigeneInhalteRepository; ``einreichungen``: UebungEinreichungRepository;
        ``beitrag_entfernen``: ModerationService.delete_content.
        """
        self._manager = manager
        self.repository = repository
        self._einreichungen = einreichungen
        self._beitrag_entfernen = beitrag_entfernen
        self._haeppchen_vergessen = haeppchen_vergessen or (lambda: None)

    # --- Lesen ---

    async def _scroll(self, key: str, wert: str):
        offset = None
        while True:
            punkte, offset = await self._manager.async_client.scroll(
                collection_name=self._manager.collection_name,
                scroll_filter=Filter(
                    must=[FieldCondition(key=key, match=MatchValue(value=wert))]
                ),
                limit=SEITE,
                offset=offset,
                with_payload=True,
                with_vectors=False,
            )
            for punkt in punkte:
                yield str(punkt.id), punkt.payload or {}
            if offset is None or not punkte:
                return

    async def _verknuepft(self) -> Dict[str, List[Tuple[str, Dict[str, Any]]]]:
        """Je Herkunft die Beitraege, die sie nennen."""
        je_herkunft: Dict[str, List[Tuple[str, Dict[str, Any]]]] = {}
        for typ in (ContentType.COMMENTARY, ContentType.GENERIC_TEXT):
            async for punkt_id, payload in self._scroll("content_type", typ.value):
                for verweis in _liste_aus(payload.get("references")):
                    ref = str(verweis.get("reference_id"))
                    je_herkunft.setdefault(ref, []).append((punkt_id, payload))
        return je_herkunft

    async def _antworten_anderer(self, user_id: str, payload: Dict[str, Any]) -> int:
        ids = [str(v.get("id")) for v in _liste_aus(payload.get("replysuggestions"))]
        if not ids:
            return 0
        punkte = await self._manager.async_client.retrieve(
            collection_name=self._manager.collection_name,
            ids=ids,
            with_payload=["original_author"],
            with_vectors=False,
        )
        return sum(
            1 for p in punkte if (p.payload or {}).get("original_author") != user_id
        )

    async def _herkunft_text(self, herkunft_id: str) -> str:
        punkte = await self._manager.async_client.retrieve(
            collection_name=self._manager.collection_name,
            ids=[herkunft_id],
            with_payload=["reference_string"],
            with_vectors=False,
        )
        return (
            _text((punkte[0].payload or {}).get("reference_string")) if punkte else ""
        )

    async def _punkte(self, user_id: str) -> List[Eintrag]:
        punkte = [
            (punkt_id, payload)
            async for punkt_id, payload in self._scroll("original_author", user_id)
            # Zusaetzlich zum Filter: Nur eigene kommen in die Liste
            if payload.get("original_author") == user_id
        ]
        verknuepft = (
            await self._verknuepft()
            if any(p.get("content_type") == "reference" for _, p in punkte)
            else {}
        )
        eintraege = []
        for punkt_id, payload in punkte:
            typ = str(payload.get("content_type") or "")
            felder = [
                Feld(name, _text(payload.get(feld)))
                for feld, name in FELDER
                if _text(payload.get(feld)).strip()
            ]
            for verweis in _liste_aus(payload.get("references")):
                adresse = await self._herkunft_text(str(verweis.get("reference_id")))
                notiz = _text(verweis.get("description"))
                text = "\n".join(t for t in (adresse, notiz) if t.strip())
                if text:
                    felder.append(Feld("Herkunft mit Notiz", text))
            hinweis = None
            if typ == "statement":
                antworten = await self._antworten_anderer(user_id, payload)
                if antworten:
                    hinweis = (
                        "1 Antwort anderer bleibt stehen, ohne diese Aussage."
                        if antworten == 1
                        else f"{antworten} Antworten anderer bleiben stehen, "
                        "ohne diese Aussage."
                    )
            if typ == "reference":
                fremde = [
                    p
                    for _, p in verknuepft.get(punkt_id, [])
                    if p.get("original_author") != user_id
                ]
                if fremde:
                    wo = "1 Beitrag" if len(fremde) == 1 else f"{len(fremde)} Beiträgen"
                    hinweis = (
                        f"Auch Quelle bei {wo} anderer. Dort bleibt die Adresse mit "
                        "deren Notiz; deine Notiz und deinen Namen entfernen wir."
                    )
            titel = _text(payload.get("title")) or _kurz(
                _text(payload.get("text")) or _text(payload.get("reference_string"))
            )
            eintraege.append(
                Eintrag(
                    art=_art(typ),
                    id=punkt_id,
                    typ=typ,
                    titel=titel,
                    felder=tuple(felder),
                    angelegt_am=_zeit(payload.get("created")),
                    zustand=_zustand(payload),
                    hinweis=hinweis,
                    bild_url=_text(payload.get("image_url")) or None,
                )
            )
        eintraege.sort(
            key=lambda e: (
                e.angelegt_am or datetime.min.replace(tzinfo=timezone.utc),
                e.id,
            ),
            reverse=True,
        )
        return eintraege

    def _aus_postgres(self, user_id: str) -> List[Eintrag]:
        eintraege = []
        for s in self.repository.saetze(user_id):
            felder = [Feld("Satz", s.satz)]
            if s.einwurf:
                felder.append(Feld("Zum Fundstück", _kurz(s.einwurf, 160)))
            eintraege.append(
                Eintrag(
                    art="satz",
                    id=str(s.id),
                    typ="satz",
                    titel=_kurz(s.satz),
                    felder=tuple(felder),
                    angelegt_am=s.geaendert_am,
                    hinweis=(
                        "Für die Startseite freigegeben." if s.startseite else None
                    ),
                )
            )
        for u in self._einreichungen.von(user_id):
            erschienen = u.status == "erschienen"
            eintraege.append(
                Eintrag(
                    art="uebung" if erschienen else "einreichung",
                    id=u.id,
                    typ="uebung",
                    titel=_kurz(_text(u.inhalt.get("aussage"))),
                    felder=tuple(_uebung_felder(u.inhalt)),
                    angelegt_am=u.eingereicht_am,
                )
            )
        for w in self.repository.einwuerfe(user_id):
            felder = [
                Feld(name, wert)
                for name, wert in (
                    ("Hinweis", w.content),
                    ("Link", w.url),
                    ("Bildadresse", w.image_url),
                )
                if wert
            ]
            eintraege.append(
                Eintrag(
                    art="einwurf",
                    id=str(w.id),
                    typ="einwurf",
                    titel=_kurz(w.content or w.url or w.image_url or ""),
                    felder=tuple(felder),
                    angelegt_am=w.created_at,
                    bild_url=w.image_url,
                )
            )
        return eintraege

    async def liste(self, user_id: str) -> List[Eintrag]:
        """Alle eigenen Texte, vollstaendig."""
        punkte = await self._punkte(user_id)
        rest = await asyncio.to_thread(self._aus_postgres, user_id)
        return punkte + rest

    # --- Loeschen ---

    async def _besitzer(self, art: str, kennung: str) -> Optional[str]:
        """Wem der Text gehoert; None, wenn es ihn nicht gibt."""
        try:
            als_uuid = uuid.UUID(kennung)
        except ValueError:
            raise FremderInhalt(kennung)
        if art == "satz":
            return await asyncio.to_thread(self.repository.satz_von, als_uuid)
        if art == "uebung":
            einreichung = await asyncio.to_thread(self._einreichungen.holen, kennung)
            return None if einreichung is None else einreichung.user_id
        punkte = await self._manager.async_client.retrieve(
            collection_name=self._manager.collection_name,
            ids=[kennung],
            with_payload=["original_author"],
            with_vectors=False,
        )
        if not punkte:
            return None
        return str((punkte[0].payload or {}).get("original_author"))

    async def loeschen(
        self,
        user_id: str,
        auswahl: Sequence[Tuple[str, str]],
        eintraege: Optional[Sequence[Eintrag]] = None,
    ) -> Ergebnis:
        """
        Die ausgewaehlten eigenen Texte endgueltig loeschen. Erst alle pruefen, dann
        loeschen: Ein fremder oder nicht waehlbarer Text bricht alles ab.

        Raises:
            FremderInhalt
        """
        if eintraege is None:
            eintraege = await self.liste(user_id)
        eigene = {e.schluessel: e for e in eintraege if e.waehlbar}
        ziele: List[Eintrag] = []
        for schluessel in dict.fromkeys(auswahl):
            art, kennung = schluessel
            if art not in WAEHLBAR:
                raise FremderInhalt(kennung)
            if schluessel in eigene:
                ziele.append(eigene[schluessel])
            elif await self._besitzer(art, kennung) is not None:
                # Es gibt ihn, aber nicht als eigenen Text dieser Art
                raise FremderInhalt(kennung)
        ergebnis = Ergebnis()
        for eintrag in ziele:
            try:
                await self._einen_loeschen(user_id, eintrag)
            except Exception as e:
                logger.error(
                    f"Own {eintrag.art} {eintrag.id} not deleted: {type(e).__name__}",
                    exc_info=True,
                )
                ergebnis.fehlgeschlagen.append(eintrag.schluessel)
            else:
                ergebnis.geloescht += 1
        return ergebnis

    async def _einen_loeschen(self, user_id: str, eintrag: Eintrag) -> None:
        kennung = uuid.UUID(eintrag.id)
        if eintrag.art == "satz":
            await asyncio.to_thread(self.repository.satz_loeschen, kennung, user_id)
            return
        if eintrag.art == "uebung":
            await asyncio.to_thread(
                self._einreichungen.loeschen_ganz, eintrag.id, user_id
            )
            self._haeppchen_vergessen()
            return
        if eintrag.art == "herkunft":
            fremde_nennen_sie = await self._herkunft_austragen(user_id, eintrag.id)
            await asyncio.to_thread(self.repository.herkunft_reste, kennung)
            if fremde_nennen_sie:
                return
        # Erst die Kopien und Reste, dann der Punkt: Scheitert etwas, steht der Text
        # weiter in der Liste, und ein zweiter Versuch raeumt fertig auf
        if eintrag.art == "aussage":
            await asyncio.to_thread(self.repository.aussage_reste, kennung)
        await asyncio.to_thread(self.repository.beitrag_reste, kennung)
        entfernt = await self._beitrag_entfernen(
            content_id=eintrag.id,
            content_type=eintrag.typ,
            deleted_by=None,
            merkliste_behalten=True,
            titel_nennen=False,
        )
        if not entfernt and await self._besitzer(eintrag.art, eintrag.id) is not None:
            raise RuntimeError("content not removed")

    async def _herkunft_austragen(self, user_id: str, herkunft_id: str) -> bool:
        """
        Die Herkunft aus den eigenen Beitraegen streichen, samt der Notiz daran.

        Nennen auch andere sie (eine Herkunft je Adresse), bleiben deren Verweise und
        Notizen: Der Punkt behaelt nur die Adresse, ohne Kennung und eigene Notiz,
        und bekommt den Vektor dazu.
        Gibt dann True zurueck; sonst ist der Punkt noch zu entfernen.
        """
        fremd = False
        for punkt_id, payload in (await self._verknuepft()).get(herkunft_id, []):
            if payload.get("original_author") != user_id:
                fremd = True
                continue
            roh = payload.get("references")
            uebrig = [
                v for v in _liste_aus(roh) if str(v.get("reference_id")) != herkunft_id
            ]
            await self._manager.async_client.set_payload(
                collection_name=self._manager.collection_name,
                payload={
                    "references": (
                        json.dumps(uebrig, default=str)
                        if isinstance(roh, str)
                        else uebrig
                    ),
                    "references_count": len(uebrig),
                },
                points=[punkt_id],
            )
        if fremd:
            await self._herkunft_ohne_person(user_id, herkunft_id)
        return fremd

    async def _herkunft_ohne_person(self, user_id: str, herkunft_id: str) -> None:
        punkte = await self._manager.async_client.retrieve(
            collection_name=self._manager.collection_name,
            ids=[herkunft_id],
            with_payload=True,
            with_vectors=False,
        )
        if not punkte:
            return
        payload = dict(punkte[0].payload or {})
        # Altbestand: Listen als JSON-Text
        for feld, _ in KENNUNGSLISTEN:
            payload[feld] = _liste_aus(payload.get(feld))
        adresse = _text(payload.get("reference_string"))
        # Erst der Vektor: Scheitert er, gehoert der Punkt noch der Person und ein
        # zweiter Versuch holt beides nach
        await self._manager.vektor_neu_berechnen(
            herkunft_id, adresse, ContentType.REFERENCE.value
        )
        await self._manager.async_client.set_payload(
            collection_name=self._manager.collection_name,
            payload={**geaenderte_felder(payload, user_id), "text": adresse},
            points=[herkunft_id],
        )

    # --- Selbstbedienung mit Bestaetigung ---

    async def bestaetigen(
        self,
        user_id: str,
        anlass: str,
        stand: str,
        auswahl: Sequence[Tuple[str, str]],
        rest_bestaetigt: bool,
    ) -> Ergebnis:
        """
        Die Wahl der Person ausfuehren: Die ausgewaehlten Texte loeschen und, wenn
        das ganz gelingt, die Zustimmung zum Rest vermerken.

        Raises:
            StandGeaendert: die Liste ist nicht mehr die gezeigte
            RestNichtBestaetigt: es bleibt Text stehen, das Haekchen fehlt
            FremderInhalt
        """
        eintraege = await self.liste(user_id)
        if stand_von(eintraege) != stand:
            raise StandGeaendert()
        gewaehlt = set(auswahl)
        rest = [e for e in eintraege if e.waehlbar and e.schluessel not in gewaehlt]
        if rest and not rest_bestaetigt:
            raise RestNichtBestaetigt()
        ergebnis = await self.loeschen(user_id, auswahl, eintraege)
        ganz = not ergebnis.fehlgeschlagen
        stand_nachher = await self._stand_des_rests(user_id, rest) if ganz else None
        await asyncio.to_thread(
            self.repository.merken,
            user_id,
            anlass,
            ergebnis.geloescht,
            fassung=LOESCH_FASSUNG if ganz else None,
            bestaetigt_am=datetime.now(timezone.utc) if ganz else None,
            behalten=len(rest) if ganz else 0,
            stand=stand_nachher,
        )
        ergebnis.bestaetigt = ganz
        return ergebnis

    async def _stand_des_rests(
        self, user_id: str, rest: Sequence[Eintrag]
    ) -> List[str]:
        """
        Pruefwerte des behaltenen Rests nach dem Loeschen. Faellt dabei etwas weg
        (eine geloeschte Herkunft an einem behaltenen Beitrag), gilt der gekuerzte
        Stand; kam etwas dazu, der gezeigte.
        """
        jetzt = {e.schluessel: e for e in await self.liste(user_id)}
        stand = []
        for alt in rest:
            neu = jetzt.get(alt.schluessel)
            gekuerzt = neu is not None and set(neu.felder) <= set(alt.felder)
            stand.append((neu if gekuerzt else alt).pruefwert())
        return stand

    async def pruefstand(
        self,
        user_id: str,
        anlass: str,
        seit: Optional[datetime] = None,
        vor: Optional[datetime] = None,
    ) -> Pruefstand:
        """
        Ob die Person den jetzigen Stand bestaetigt hat. ``seit``: die Bestaetigung
        muss danach liegen (juengster Widerruf); ``vor``: Texte ab da bleiben ohnehin
        an der Person (neue Einwilligung) und zaehlen nicht.
        """
        zeile = await asyncio.to_thread(self.repository.bestaetigung, user_id, anlass)
        if zeile is None:
            return Pruefstand(None, 0, 0)
        am = zeile.bestaetigt_am
        if am is None:
            return Pruefstand(None, 0, zeile.geloescht)
        if seit is not None and am < seit:
            # Aus einem frueheren Vorgang: nicht noch einmal zeigen oder vermerken
            return Pruefstand(None, 0, 0)
        bekannt = set(zeile.stand or [])
        neu = sum(
            1
            for e in await self.liste(user_id)
            if e.waehlbar
            and not bleibt_an_der_person(e, vor)
            and e.pruefwert() not in bekannt
        )
        return Pruefstand(am, neu, zeile.geloescht)


def _uebung_felder(inhalt: Dict[str, Any]) -> List[Feld]:
    namen = {
        "kontext": "Kontext",
        "aussage": "Aussage",
        "antworten": "Antworten",
        "regel": "Regel",
        "beispiel": "Beispiel",
        "warum_begriff": "Warum, Begriff",
        "warum": "Warum",
        "quelle": "Quelle",
    }
    felder = []
    for feld, name in namen.items():
        wert = inhalt.get(feld)
        if feld == "antworten":
            wert = [
                f"{a.get('text', '')} ({a.get('urteil', '')})" for a in (wert or [])
            ]
        if _text(wert).strip():
            felder.append(Feld(name, _text(wert)))
    return felder


_service: Optional[EigeneInhalteService] = None


def get_eigene_inhalte_service() -> EigeneInhalteService:
    global _service
    if _service is None:
        from dependencies import get_moderation_service
        from repositories.eigene_inhalte_repository import (
            get_eigene_inhalte_repository,
        )
        from repositories.uebung_einreichung_repository import (
            get_uebung_einreichung_repository,
        )
        from services.embeddings.qdrant_embeddings_manager import (
            get_embeddings_manager,
        )
        from services.haeppchen_service import get_haeppchen_service

        async def entfernen(**angaben: Any) -> bool:
            return await get_moderation_service().delete_content(**angaben)

        _service = EigeneInhalteService(
            get_embeddings_manager(),
            get_eigene_inhalte_repository(),
            get_uebung_einreichung_repository(),
            entfernen,
            lambda: get_haeppchen_service().vergessen(),
        )
    return _service
