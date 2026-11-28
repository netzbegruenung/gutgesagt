#!/usr/bin/env python3
"""
Ordnet Aussagen ohne Thema die Themen aus einer Liste zu, einmalig fuer einen Bestand.

Die Liste ist eine JSON-Datei mit Eintraegen {"wortlaut": ..., "themen": [...]},
fuer die Startaussagen themen_zuordnung_startbestand.json neben diesem Skript.
Abgleich exakt nach normalisiertem Wortlaut (Gross/klein, Leerraum,
Anfuehrungszeichen, Punkt am Ende egal). Gesetzt wird nur an Aussagen ohne Thema,
nie ueberschrieben; Pruefung wie PUT /statement/themen/zuordnen. Die Logik liegt im
Dienst (services/wartung/themen_zuordnen.py); das Skript laeuft deshalb im
semantic-search-Container, mit dessen Code und Umgebung (Qdrant, PostgreSQL).
Erst nach dem Ausrollen einer Version laufen lassen, die diesen Dienstteil
enthaelt; gegen einen Container mit aelterem Stand bricht es mit
ModuleNotFoundError ab, ohne zu schreiben. Auf Prod vorher ein Backup ziehen
(mvp/scripts/backup/backup.sh).

Der Skripttext geht per -c hinein, damit stdin fuer die Liste frei ist. Auf
Test/Prod liegt kein Repo-Checkout - beide Dateien herunterladen, dann ausfuehren:

    BASIS=https://raw.githubusercontent.com/netzbegruenung/gutgesagt/main/mvp/scripts/manual
    curl -fsSLO "$BASIS/themen_zuordnen.py"
    curl -fsSLO "$BASIS/themen_zuordnung_startbestand.json"

    # 1. Trockenlauf - zaehlt, aendert nichts
    docker exec -i gutgesagt-semantic-search python -c "$(cat themen_zuordnen.py)" \\
        < themen_zuordnung_startbestand.json

    # 2. Setzen
    docker exec -i gutgesagt-semantic-search python -c "$(cat themen_zuordnen.py)" \\
        --ausfuehren < themen_zuordnung_startbestand.json

Im Repo-Checkout geht auch --datei <pfad> statt stdin. Eine fehlerhafte Liste
(unbekannter Schluessel, doppelter Wortlaut) bricht vor dem ersten Schreiben ab,
Exit 2. Idempotent: Ein zweiter Lauf zaehlt alles unter "schon_mit_thema". Die
Ausgabe enthaelt Zaehler und die Wortlaute aus der Liste, die keine Aussage
gefunden haben; keine IDs und keine Autoren.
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

# Die Dienste holen beim Import einen Logger; ausserhalb des Dienstes ist das
# Logging sonst nicht eingerichtet (wie kennungen_umstellen.py).
initialize_logging(LoggingConfig(level="WARNING"))
# Meldungen nach stderr: stdout traegt nur den Bericht (JSON), der sich so auswerten laesst.
for _handler in logging.getLogger().handlers:
    if isinstance(_handler, logging.StreamHandler) and _handler.stream is sys.stdout:
        _handler.setStream(sys.stderr)

from domain.themen import ThemaUngueltig  # noqa: E402
from services.wartung.themen_zuordnen import (  # noqa: E402
    ZuordnungUngueltig,
    zuordnen,
    zuordnung_laden,
)

BESCHREIBUNG = "Ordnet Aussagen ohne Thema die Themen aus einer Liste zu."


class _KeinEinbettungsmodell:
    """
    Steht fuer das Einbettungsmodell: Das Skript liest und ordnet nur zu, es bettet
    nichts ein. So laedt es kein zweites Modell (rund 1 GB) neben dem laufenden
    Dienst. Braucht doch etwas das Modell, bricht es laut ab statt still falsch.
    """

    def __getattr__(self, name):
        raise RuntimeError(f"themen_zuordnen bettet nicht ein (Modell.{name})")


@contextlib.asynccontextmanager
async def themen_dienst():
    """
    Der Dienst wie im API (dependencies.get_aussage_themen_service), mit eigenem
    Qdrant-Zugang statt des Starts der App.
    """
    from dependencies import get_settings
    from repositories.aussage_themen_repository import get_aussage_themen_repository
    from repositories.implementations.qdrant.qdrant_repository_factory import (
        QdrantRepositoryFactory,
    )
    from services.aussage_themen_service import AussageThemenService
    from services.content.statement_service import StatementService
    from services.embeddings.qdrant_embeddings_manager import QdrantEmbeddingsManager

    settings = get_settings()
    manager = QdrantEmbeddingsManager(
        settings, einbettungsmodell=_KeinEinbettungsmodell()
    )
    await manager.start()
    try:
        statement_service = StatementService(
            settings=settings,
            repository_factory=QdrantRepositoryFactory(embeddings_manager=manager),
        )
        yield AussageThemenService(get_aussage_themen_repository(), statement_service)
    finally:
        await manager.shutdown()


async def lauf(eintraege, ausfuehren):
    async with themen_dienst() as dienst:
        return await zuordnen(dienst, eintraege, ausfuehren)


def main(argv=None) -> int:
    parser = argparse.ArgumentParser(description=BESCHREIBUNG)
    parser.add_argument(
        "--ausfuehren", action="store_true", help="wirklich setzen (sonst nur zaehlen)"
    )
    parser.add_argument(
        "--datei", help="JSON-Liste aus dieser Datei statt von stdin lesen"
    )
    args = parser.parse_args(argv)

    try:
        if args.datei:
            with open(args.datei, encoding="utf-8") as datei:
                daten = json.load(datei)
        else:
            if sys.stdin.isatty():
                parser.error("Liste fehlt: per stdin umleiten oder --datei angeben")
            daten = json.load(sys.stdin)
        eintraege = zuordnung_laden(daten)
    except (json.JSONDecodeError, ZuordnungUngueltig, ThemaUngueltig) as fehler:
        print(f"Liste ungueltig, nichts geschrieben: {fehler}", file=sys.stderr)
        return 2

    bericht = asyncio.run(lauf(eintraege, args.ausfuehren))
    json.dump(vars(bericht), sys.stdout, indent=2, ensure_ascii=False)
    sys.stdout.write("\n")
    if not bericht.ausgefuehrt:
        print(
            'Trockenlauf, nichts geschrieben. "gesetzt" zaehlt, was mit '
            "--ausfuehren gesetzt wuerde."
        )
    return 0


if __name__ == "__main__":
    sys.exit(main())
