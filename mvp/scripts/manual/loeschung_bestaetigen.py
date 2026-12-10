#!/usr/bin/env python3
"""
Schickt die kurze Mail "Dein Konto bei Gut gesagt ist gelöscht" an die Person.

docs/LOESCHKONZEPT.md, "Ablauf", vor Schritt 4 (Jura 10.12.2026, Art. 12 Abs. 3 DSGVO):
nach Schritt 1 bis 3, bevor das Keycloak-Konto geht, denn danach gibt es die Adresse
nicht mehr. Die Mail geht nur an die bestaetigte Adresse im Realm; aufbewahrt wird
nichts, die Adresse steht weder in der Ausgabe noch im Log. Die Logik liegt im Dienst
(services/wartung/loeschung_bestaetigen.py); das Skript laeuft deshalb im
semantic-search-Container, per stdin, mit dessen Code und Umgebung (Realm und SMTP).
Auf Test/Prod liegt kein Repo-Checkout - Skript herunterladen, dann ausfuehren:

    curl -fsSLO https://raw.githubusercontent.com/netzbegruenung/gutgesagt/main/mvp/scripts/manual/loeschung_bestaetigen.py

    docker exec -i gutgesagt-semantic-search python - <kennung> < loeschung_bestaetigen.py

Exit 0: verschickt. Exit 1: keine bestaetigte Adresse, Realm oder SMTP fehlt, oder der
Versand scheiterte; dann ohne Mail weiter mit Schritt 4.
"""

import argparse
import os
import sys

# Beim Lauf per stdin ist das Arbeitsverzeichnis des Containers (/app) der Paketstamm.
sys.path.insert(0, os.getcwd())

from core.config import settings  # noqa: E402
from dependencies import get_adressen_im_realm  # noqa: E402
from infrastructure.mail.versand import (  # noqa: E402
    MailNichtVerschickt,
    get_mailversand,
)
from services.wartung.loeschung_bestaetigen import (  # noqa: E402
    Ergebnis,
    loeschung_bestaetigen,
)

AUSGABE = {
    Ergebnis.VERSCHICKT: "Mail verschickt",
    Ergebnis.KEINE_ADRESSE: "Keine bestaetigte Adresse im Realm: keine Mail",
    Ergebnis.NICHT_EINGERICHTET: "Realm oder SMTP nicht eingerichtet: keine Mail",
}


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__.splitlines()[1])
    parser.add_argument("kennung", help="Kennung des Kontos (Keycloak-ID)")
    args = parser.parse_args()

    try:
        ergebnis = loeschung_bestaetigen(
            args.kennung, get_adressen_im_realm(), get_mailversand(settings)
        )
    except MailNichtVerschickt as e:
        print(f"Versand gescheitert ({e}): keine Mail")
        return 1
    except Exception as e:
        # Nur der Typ: Fehler des Realms tragen die URL mit der Kennung.
        print(f"Adresse nicht lesbar ({type(e).__name__}): keine Mail")
        return 1
    print(AUSGABE[ergebnis])
    return 0 if ergebnis is Ergebnis.VERSCHICKT else 1


if __name__ == "__main__":
    sys.exit(main())
