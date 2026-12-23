"""
Beitraege einer Person anonymisieren: Schritt 3 des Loeschkonzepts
(docs/LOESCHKONZEPT.md).

Beitraege bleiben stehen, nur die Kennung geht: In ``original_author``,
``last_modified_by``, ``authors[].name`` und ``edit_history[].editor`` tritt der
Platzhalter ``ehemalige-person`` an ihre Stelle, und die Karten zeigen dazu
"ehemalige Person" (services/anzeigename_service.py). Fremde Kennungen am selben
Beitrag bleiben, ebenso alles andere im Payload.

Derselbe Lauf mit der Kennung ``geloeschter-nutzer`` stellt den Bestand um, der vor
#236 mit dem alten Platzhalter anonymisiert wurde.

Idempotent: Ein zweiter Lauf findet nichts mehr, was die Kennung traegt. Ohne
ausfuehren=True wird nur gesucht. Der Bericht nennt Typ und Text jedes Treffers -
fuer die Einzelfallpruefung, ob ein Text die Person selbst erkennbar macht.

Mit ``angelegt_vor`` (Loeschauftrag nach dem Widerruf: die neue Einwilligung) nur
Beitraege, deren ``created`` davor liegt; die ab dann angelegten bleiben, wie sie
sind, und stehen im Bericht unter ``behalten``. Ein Beitrag ohne lesbares
``created`` zaehlt als frueher, eines ohne Zeitzone als UTC.

Aufruf im semantic-search-Container, das Modul liegt im Image (ohne --ausfuehren
werden die Treffer nur gezeigt):

    docker exec gutgesagt-semantic-search \\
        python -m services.wartung.beitraege_anonymisieren "$KENNUNG" [--ausfuehren]

Aus einem Repo-Checkout auch per stdin: scripts/manual/beitraege_anonymisieren.py
"""

import argparse
import os
import sys
from dataclasses import dataclass, field
from datetime import datetime, timezone
from typing import Any, Callable, Dict, List, Optional, Sequence, Union

from qdrant_client import QdrantClient
from qdrant_client.models import (
    FieldCondition,
    Filter,
    MatchValue,
    SetPayload,
    SetPayloadOperation,
)

from services.anzeigename_service import (
    EHEMALIGE_PERSON_KENNUNG,
    KENNUNGSFELDER,
    KENNUNGSLISTEN,
    angemeldet,
)

# Platzhalter bis #236; Karten zeigten dazu "Mitglied".
ALTER_PLATZHALTER = "geloeschter-nutzer"

SEITE = 256


@dataclass
class Treffer:
    id: Union[int, str]
    content_type: Optional[str]
    text: Optional[str]


@dataclass
class AnonymisierungBericht:
    ausgefuehrt: bool
    treffer: List[Treffer] = field(default_factory=list)
    # Punkte mit der Kennung, aber ab ``angelegt_vor`` angelegt: unberuehrt
    behalten: List[Union[int, str]] = field(default_factory=list)


def _angelegt(payload: Dict[str, Any]) -> Optional[datetime]:
    wert = payload.get("created")
    if isinstance(wert, datetime):
        zeitpunkt = wert
    elif isinstance(wert, str) and wert:
        try:
            zeitpunkt = datetime.fromisoformat(wert.replace("Z", "+00:00"))
        except ValueError:
            return None
    else:
        return None
    # Gespeichert wird in UTC, aeltere Punkte ohne Zeitzone.
    if zeitpunkt.tzinfo is None:
        zeitpunkt = zeitpunkt.replace(tzinfo=timezone.utc)
    return zeitpunkt


def _spaeter(payload: Dict[str, Any], angelegt_vor: Optional[datetime]) -> bool:
    if angelegt_vor is None:
        return False
    angelegt = _angelegt(payload)
    return angelegt is not None and angelegt >= angelegt_vor


def _geaenderte_felder(payload: Dict[str, Any], kennung: str) -> Dict[str, Any]:
    """Nur die Felder, in denen die Kennung vorkommt, mit dem Platzhalter."""
    neu: Dict[str, Any] = {
        feld: EHEMALIGE_PERSON_KENNUNG
        for feld in KENNUNGSFELDER
        if payload.get(feld) == kennung
    }
    for feld, schluessel in KENNUNGSLISTEN:
        eintraege = payload.get(feld) or []
        if any(e.get(schluessel) == kennung for e in eintraege):
            neu[feld] = [
                (
                    {**e, schluessel: EHEMALIGE_PERSON_KENNUNG}
                    if e.get(schluessel) == kennung
                    else e
                )
                for e in eintraege
            ]
    return neu


def anonymisieren(
    client: QdrantClient,
    collection: str,
    kennung: str,
    ausfuehren: bool = False,
    angelegt_vor: Optional[datetime] = None,
) -> AnonymisierungBericht:
    # Eine leere Kennung oder der Platzhalter selbst bezeichnet niemanden; ein
    # Tippfehler im Aufruf soll nicht still alle anonymen Felder umschreiben oder
    # mit Leerzeichen am Rand nichts finden und "0" melden.
    if (
        not angemeldet(kennung)
        or kennung != kennung.strip()
        or kennung == EHEMALIGE_PERSON_KENNUNG
    ):
        raise ValueError("keine Kennung einer Person")

    traegt_kennung = Filter(
        should=[
            FieldCondition(key=k, match=MatchValue(value=kennung))
            for k in (*KENNUNGSFELDER, *(f"{f}[].{s}" for f, s in KENNUNGSLISTEN))
        ]
    )
    bericht = AnonymisierungBericht(ausgefuehrt=ausfuehren)
    # Erst alle Treffer sammeln, dann schreiben: Ein Scroll ueber den Filter, waehrend
    # die Treffer aus ihm herausfallen, koennte Seiten ueberspringen.
    offset = None
    neu_je_punkt = []
    while True:
        punkte, offset = client.scroll(
            collection_name=collection,
            scroll_filter=traegt_kennung,
            limit=SEITE,
            offset=offset,
            with_payload=True,
            with_vectors=False,
        )
        for punkt in punkte:
            payload = punkt.payload or {}
            neu = _geaenderte_felder(payload, kennung)
            if not neu:
                continue
            if _spaeter(payload, angelegt_vor):
                bericht.behalten.append(punkt.id)
                continue
            bericht.treffer.append(
                Treffer(punkt.id, payload.get("content_type"), payload.get("text"))
            )
            neu_je_punkt.append((punkt.id, neu))
        if offset is None:
            break

    if ausfuehren:
        for start in range(0, len(neu_je_punkt), SEITE):
            client.batch_update_points(
                collection_name=collection,
                update_operations=[
                    SetPayloadOperation(
                        set_payload=SetPayload(payload=neu, points=[punkt_id])
                    )
                    for punkt_id, neu in neu_je_punkt[start : start + SEITE]
                ],
                wait=True,
            )
    return bericht


def main(
    argv: Optional[Sequence[str]] = None,
    client_fabrik: Callable[..., QdrantClient] = QdrantClient,
) -> int:
    parser = argparse.ArgumentParser(
        description="Beitraege einer Person anonymisieren (Loeschkonzept Schritt 3)"
    )
    parser.add_argument(
        "kennung", help=f"X-User-Kennung der Person (oder {ALTER_PLATZHALTER})"
    )
    parser.add_argument(
        "--ausfuehren",
        action="store_true",
        help="wirklich schreiben (sonst nur zeigen)",
    )
    args = parser.parse_args(argv)

    url = os.environ.get("SEMANTIC_SEARCH_QDRANT_URL", "http://localhost:6333")
    collection = os.environ.get(
        "SEMANTIC_SEARCH_QDRANT_COLLECTION", "content_collection"
    )
    client = client_fabrik(url=url, timeout=60, check_compatibility=False)

    bericht = anonymisieren(
        client, collection, args.kennung, ausfuehren=args.ausfuehren
    )
    for punkt in bericht.treffer:
        print(punkt.id, punkt.content_type, repr(punkt.text)[:80])  # noqa: T201
    wort = "anonymisiert" if bericht.ausgefuehrt else "zu anonymisieren"
    print(f"{wort}: {len(bericht.treffer)}")  # noqa: T201
    return 0


if __name__ == "__main__":
    sys.exit(main())
