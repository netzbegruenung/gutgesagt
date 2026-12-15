"""
Kurze Mail "Dein Konto bei Gut gesagt ist gelöscht" (GLOSSARY.md "Loeschantrag",
docs/LOESCHKONZEPT.md, "Ablauf", vor Schritt 4).

Art. 12 Abs. 3 DSGVO (Jura 10.12.2026): Die Person erfaehrt, dass ihr Konto geloescht
ist. Die Mail geht an die bestaetigte Adresse im Realm, deshalb vor dem Loeschen des
Keycloak-Kontos; danach gibt es die Adresse nicht mehr. Aufbewahrt wird nichts: Die
Adresse steht weder in der Datenbank noch im Log, der Versand (infrastructure/mail/
versand.py) legt keine Kopie ab. Ohne bestaetigte Adresse (etwa ein Beta-Zugang aus
managed-users.json) geht keine Mail.

Aufruf von Hand: mvp/scripts/manual/loeschung_bestaetigen.py.
"""

import enum
from typing import Optional

from domain.interfaces.konten_im_realm import IAdressenImRealm
from infrastructure.mail.versand import Mail, Mailversand

BETREFF = "Dein Konto bei Gut gesagt ist gelöscht"
TEXT = (
    "Dein Konto bei Gut gesagt ist gelöscht.\n"
    "\n"
    "Deine Beiträge bleiben, aber ohne deinen Namen.\n"
    "\n"
    "Gut gesagt\n"
)


class Ergebnis(enum.Enum):
    VERSCHICKT = "verschickt"
    # Kein Konto im Realm oder keine bestaetigte Adresse
    KEINE_ADRESSE = "keine_adresse"
    # Realm oder SMTP nicht eingerichtet
    NICHT_EINGERICHTET = "nicht_eingerichtet"


def loeschung_bestaetigen(
    kennung: str,
    adressen: Optional[IAdressenImRealm],
    versand: Optional[Mailversand],
) -> Ergebnis:
    """
    Schickt die Mail an die bestaetigte Adresse der Kennung. Wirft MailNichtVerschickt,
    wenn der Versand scheitert (der Text nennt nur den Typ des Fehlers).
    """
    if adressen is None or versand is None:
        return Ergebnis.NICHT_EINGERICHTET
    adresse = adressen.bestaetigte_adressen([kennung]).get(kennung)
    if not adresse:
        return Ergebnis.KEINE_ADRESSE
    versand.senden(Mail(an=adresse, betreff=BETREFF, text=TEXT))
    return Ergebnis.VERSCHICKT
