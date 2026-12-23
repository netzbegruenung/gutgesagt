#!/usr/bin/env python3
"""
Anonymisiert die Beitraege einer Person in Qdrant (Loeschkonzept Schritt 3).

Ablauf und Reihenfolge: docs/LOESCHKONZEPT.md. Die Kennung wird in allen vier
Feldern durch den Platzhalter ehemalige-person ersetzt; Karten zeigen dazu
"ehemalige Person".

Einmalig auch fuer den Bestand: Mit der Kennung geloeschter-nutzer stellt es
Beitraege um, die vor dem neuen Platzhalter anonymisiert wurden.

Die Logik liegt im Dienst (services/wartung/beitraege_anonymisieren.py) und damit im
Image. Auf Test und Prod ist nichts herunterzuladen:

    # 1. Treffer zeigen - aendert nichts
    docker exec gutgesagt-semantic-search \\
        python -m services.wartung.beitraege_anonymisieren "$KENNUNG"

    # 2. Anonymisieren
    docker exec gutgesagt-semantic-search \\
        python -m services.wartung.beitraege_anonymisieren "$KENNUNG" --ausfuehren

Dieses Skript ist derselbe Aufruf aus einem Repo-Checkout, per stdin:

    docker exec -i gutgesagt-semantic-search python - "$KENNUNG" \\
        < beitraege_anonymisieren.py

Ausgabe: je Treffer ID, Typ und Textanfang, zuletzt die Anzahl. Wiederholbar: ein
zweiter Lauf findet nichts mehr.
"""

import os
import sys

# Beim Lauf per stdin ist das Arbeitsverzeichnis des Containers (/app) der Paketstamm.
sys.path.insert(0, os.getcwd())

from qdrant_client import QdrantClient  # noqa: E402

from services.wartung import beitraege_anonymisieren  # noqa: E402


def main() -> int:
    return beitraege_anonymisieren.main(client_fabrik=QdrantClient)


if __name__ == "__main__":
    sys.exit(main())
