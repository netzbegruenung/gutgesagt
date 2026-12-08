#!/usr/bin/env python3
"""
Schlaegt fuer Aussagen ohne Thema je eines vor und setzt es mit --ausfuehren.

Je Aussage ohne Thema (sichtbar, ohne unbeantwortete Suchanfragen) fragt das Skript
den Themenvorschlag (#401): das naechste Thema nach den Zuordnungen von Hand und den
Namen der Themen, ab dessen Schwelle (SEMANTIC_SEARCH_THEMEN_VORSCHLAG_AB). Ohne
Vorschlag steht die Aussage in "von_hand" (IDs), zum Zuordnen im Admin unter "Themen
zuordnen". Gesetzt wird nur an Aussagen ohne Thema, nie ueberschrieben, als
Zuordnungsart "vorschlag": nicht im Testset, von Hand jederzeit aenderbar. Die Logik
liegt im Dienst (services/wartung/themen_vorschlagen.py); das Skript laeuft deshalb
im semantic-search-Container, mit dessen Code und Umgebung (Qdrant, PostgreSQL).

Es laedt das Einbettungsmodell ein zweites Mal (rund 1 GB Arbeitsspeicher, solange es
laeuft, etwa eine Minute), ohne NLI-Modell: Die zweite Meinung des Dienstes
(SEMANTIC_SEARCH_THEMEN_VORSCHLAG_NLI) bleibt aus, sonst kaeme ein weiteres Modell
dazu. Erst nach dem Ausrollen einer Version laufen lassen, die diesen Dienstteil
enthaelt; gegen einen Container mit aelterem Stand bricht es mit ModuleNotFoundError
ab, ohne zu schreiben. Auf Prod vorher ein Backup ziehen (mvp/scripts/backup/backup.sh).

Die Vorschlaege im Formular sind aus, bis es etwa 200 Zuordnungen von Hand gibt
(SEMANTIC_SEARCH_THEMEN_VORSCHLAEGE, Maintainer 22.11.2026). Solange schreibt
--ausfuehren nur zusammen mit --trotz-wenig-beispielen; "beispiele_von_hand" im Bericht
zeigt die Zahl. Vorher Stichproben aus "vorschlaege" im Admin ansehen.

Fehlen Modell, Qdrant oder PostgreSQL, bricht das Skript mit einem Fehler ab, bevor es
schreibt.

Auf Test/Prod liegt kein Repo-Checkout - das Skript herunterladen, dann ausfuehren:

    BASIS=https://raw.githubusercontent.com/netzbegruenung/gutgesagt/main/mvp/scripts/manual
    curl -fsSLO "$BASIS/themen_vorschlagen.py"

    # 1. Trockenlauf - schlaegt vor, aendert nichts
    docker exec -i gutgesagt-semantic-search python -c "$(cat themen_vorschlagen.py)"

    # 2. Setzen
    docker exec -i gutgesagt-semantic-search python -c "$(cat themen_vorschlagen.py)" \\
        --ausfuehren

Die Ausgabe (JSON auf stdout) enthaelt nur Zahlen, IDs von Aussagen und Schluessel von
Themen, keine Texte und keine Autoren. Idempotent: Ein zweiter Lauf findet die
gesetzten Aussagen nicht mehr unter "ohne_thema".
"""

import argparse
import asyncio
import contextlib
import json
import logging
import os
import sys

# Im Container ist das Arbeitsverzeichnis (/app) der Paketstamm.
sys.path.insert(0, os.getcwd())

from core.logging import LoggingConfig, initialize_logging  # noqa: E402

# Wie themen_zuordnen.py: Logging einrichten, Meldungen nach stderr; stdout traegt nur
# den Bericht (JSON).
initialize_logging(LoggingConfig(level="WARNING"))
for _handler in logging.getLogger().handlers:
    if isinstance(_handler, logging.StreamHandler) and _handler.stream is sys.stdout:
        _handler.setStream(sys.stderr)

from services.wartung.themen_vorschlagen import vorschlagen  # noqa: E402

BESCHREIBUNG = (
    "Schlaegt fuer Aussagen ohne Thema je eines vor (mit --ausfuehren: setzt es)."
)


@contextlib.asynccontextmanager
async def dienste():
    """
    Themendienst und Themenvorschlag wie im API (dependencies.py), mit eigenem
    Qdrant-Zugang und eigenem Einbettungsmodell statt des Starts der App.
    """
    from dependencies import get_settings
    from repositories.aussage_themen_repository import get_aussage_themen_repository
    from repositories.implementations.qdrant.qdrant_repository_factory import (
        QdrantRepositoryFactory,
    )
    from services.aussage_themen_service import AussageThemenService
    from services.content.statement_service import StatementService
    from services.embeddings.qdrant_embeddings_manager import QdrantEmbeddingsManager
    from services.themen_vorschlag import Schwellen, ThemenVorschlagService

    settings = get_settings()
    manager = QdrantEmbeddingsManager(settings)
    await manager.start()
    try:
        statement_service = StatementService(
            settings=settings,
            repository_factory=QdrantRepositoryFactory(embeddings_manager=manager),
        )
        themen = AussageThemenService(
            get_aussage_themen_repository(), statement_service
        )

        async def beispiele_laden():
            return [(z.text, list(z.themen)) for z in await themen.testset()]

        vorschlaeger = ThemenVorschlagService(
            einbetter=manager,
            beispiele_laden=beispiele_laden,
            schwellen=Schwellen(
                settings.themen_vorschlag_ab,
                settings.themen_vorschlag_abstand_hoechstens,
            ),
        )
        yield themen, vorschlaeger, settings
    finally:
        await manager.shutdown()


async def lauf(ausfuehren, trotz_wenig_beispielen):
    async with dienste() as (themen, vorschlaeger, settings):
        beispiele = len(await themen.testset())
        if ausfuehren and not (settings.themen_vorschlaege or trotz_wenig_beispielen):
            raise WenigBeispiele(beispiele)
        bericht = await vorschlagen(themen, vorschlaeger, ausfuehren)
        bericht.beispiele_von_hand = beispiele
        return bericht


class WenigBeispiele(Exception):
    """--ausfuehren, obwohl die Vorschlaege im Dienst noch aus sind."""


def main(argv=None) -> int:
    parser = argparse.ArgumentParser(description=BESCHREIBUNG)
    parser.add_argument(
        "--ausfuehren",
        action="store_true",
        help="Vorschlaege wirklich setzen (sonst nur zeigen)",
    )
    parser.add_argument(
        "--trotz-wenig-beispielen",
        action="store_true",
        help="mit --ausfuehren setzen, obwohl SEMANTIC_SEARCH_THEMEN_VORSCHLAEGE aus ist",
    )
    args = parser.parse_args(argv)

    try:
        bericht = asyncio.run(lauf(args.ausfuehren, args.trotz_wenig_beispielen))
    except WenigBeispiele as fehler:
        print(
            f"Nichts geschrieben: Die Themenvorschlaege sind aus ({fehler.args[0]} "
            "Zuordnungen von Hand, vorgesehen sind etwa 200). Erst den Trockenlauf "
            "pruefen, dann bewusst mit --trotz-wenig-beispielen.",
            file=sys.stderr,
        )
        return 2
    json.dump(vars(bericht), sys.stdout, indent=2, ensure_ascii=False)
    sys.stdout.write("\n")
    if not bericht.vorschlaege_verfuegbar:
        print(
            "Keine Prototypen fuer Themenvorschlaege: alle unter von_hand.",
            file=sys.stderr,
        )
    if not bericht.ausgefuehrt:
        print(
            'Trockenlauf, nichts geschrieben. "mit_vorschlag" zaehlt, was mit '
            "--ausfuehren gesetzt wuerde."
        )
    return 0


if __name__ == "__main__":
    sys.exit(main())
