#!/usr/bin/env python3
"""
Leert alle Blockierungen, wenn der Schalter blockieren laenger als drei Monate aus ist.

docs/LOESCHKONZEPT.md (Jura 10.12.2026): Bei einem kurzen Aus bleiben die Eintraege.
Solange der Schalter wirkt, loescht das Skript nichts. Die Logik liegt im Dienst
(services/wartung/blockierungen_leeren.py); das Skript laeuft deshalb im
semantic-search-Container, per stdin, mit dessen Code und Umgebung. Auf Test/Prod liegt
kein Repo-Checkout - Skript herunterladen, dann ausfuehren:

    curl -fsSLO https://raw.githubusercontent.com/netzbegruenung/gutgesagt/main/mvp/scripts/manual/blockierungen_leeren.py

    # 1. Zaehlen - aendert nichts
    docker exec -i gutgesagt-semantic-search python - < blockierungen_leeren.py

    # 2. Leeren
    docker exec -i gutgesagt-semantic-search python - --ausfuehren < blockierungen_leeren.py

Ausgabe: Zahl der Eintraege und der geloeschten. Wiederholbar.
"""

import argparse
import os
import sys

# Beim Lauf per stdin ist das Arbeitsverzeichnis des Containers (/app) der Paketstamm.
sys.path.insert(0, os.getcwd())

from repositories.blockierung_repository import get_blockierung_repository  # noqa: E402
from services.schalter_service import schalter_wirksam  # noqa: E402
from services.wartung.blockierungen_leeren import blockierungen_leeren  # noqa: E402


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__.splitlines()[1])
    parser.add_argument(
        "--ausfuehren",
        action="store_true",
        help="wirklich loeschen (sonst nur zaehlen)",
    )
    args = parser.parse_args()

    bericht = blockierungen_leeren(
        get_blockierung_repository(),
        schalter_an=schalter_wirksam("blockieren"),
        ausfuehren=args.ausfuehren,
    )
    print(f"Eintraege: {bericht.eintraege}")
    if bericht.schalter_an:
        print("Schalter blockieren wirkt: nichts geloescht")
        return 1
    wort = "geloescht" if args.ausfuehren else "zu loeschen"
    print(f"{wort}: {bericht.geloescht if args.ausfuehren else bericht.eintraege}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
