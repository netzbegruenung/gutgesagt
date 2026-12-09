#!/usr/bin/env python3
"""
Leert alle Merklisten, wenn der Schalter merkliste laenger als drei Monate aus ist.

docs/LOESCHKONZEPT.md (Jura 09.12.2026): Bei einem kurzen Aus bleiben die Eintraege.
Solange der Schalter wirkt, loescht das Skript nichts. Die Logik liegt im Dienst
(services/wartung/merkliste_leeren.py); das Skript laeuft deshalb im
semantic-search-Container, per stdin, mit dessen Code und Umgebung. Auf Test/Prod liegt
kein Repo-Checkout - Skript herunterladen, dann ausfuehren:

    curl -fsSLO https://raw.githubusercontent.com/netzbegruenung/gutgesagt/main/mvp/scripts/manual/merkliste_leeren.py

    # 1. Zaehlen - aendert nichts
    docker exec -i gutgesagt-semantic-search python - < merkliste_leeren.py

    # 2. Leeren
    docker exec -i gutgesagt-semantic-search python - --ausfuehren < merkliste_leeren.py

Ausgabe: Zahl der Eintraege und der geloeschten. Wiederholbar.
"""

import argparse
import os
import sys

# Beim Lauf per stdin ist das Arbeitsverzeichnis des Containers (/app) der Paketstamm.
sys.path.insert(0, os.getcwd())

from repositories.merkliste_repository import get_merkliste_repository  # noqa: E402
from services.schalter_service import schalter_wirksam  # noqa: E402
from services.wartung.merkliste_leeren import merkliste_leeren  # noqa: E402


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__.splitlines()[1])
    parser.add_argument(
        "--ausfuehren",
        action="store_true",
        help="wirklich loeschen (sonst nur zaehlen)",
    )
    args = parser.parse_args()

    bericht = merkliste_leeren(
        get_merkliste_repository(),
        schalter_an=schalter_wirksam("merkliste"),
        ausfuehren=args.ausfuehren,
    )
    print(f"Eintraege: {bericht.eintraege}")
    if bericht.schalter_an:
        print("Schalter merkliste wirkt: nichts geloescht")
        return 1
    wort = "geloescht" if args.ausfuehren else "zu loeschen"
    print(f"{wort}: {bericht.geloescht if args.ausfuehren else bericht.eintraege}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
