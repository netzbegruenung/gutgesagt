"""
Konten im Realm von Gut gesagt anlegen (#429) und nie benutzte loeschen (#538). Die
Einladung (services/einladung_service.py) kennt nur diese Schnittstelle; die
Keycloak-Admin-Schnittstelle steckt dahinter (infrastructure/keycloak_konten.py).
"""

import enum
from dataclasses import dataclass, field
from datetime import datetime
from typing import Callable, Dict, Iterable, List, Mapping, Optional, Protocol, Tuple


# So lange gilt der Link in der Mail; danach hilft "Passwort vergessen". Die Loeschfrist
# fuer nie benutzte Konten (services/loeschfristen_service.py) zaehlt ab seinem Ablauf.
MAIL_GUELTIG_SEKUNDEN = 3 * 24 * 60 * 60


class KontoErgebnis(enum.Enum):
    ANGELEGT = "angelegt"
    # Zu der Mail-Adresse gibt es schon ein Konto; es wird nichts geaendert.
    VORHANDEN = "vorhanden"


@dataclass(frozen=True)
class AngelegtesKonto:
    ergebnis: KontoErgebnis
    # Kennung (sub) des in diesem Aufruf neu angelegten Kontos, sonst None
    kennung: Optional[str] = None


class IKontenImRealm(Protocol):
    def konto_anlegen(
        self,
        email: str,
        vorname: Optional[str] = None,
        nachname: Optional[str] = None,
    ) -> AngelegtesKonto: ...


class INieBenutzteKonten(Protocol):
    """Loeschfrist fuer Konten aus Einladungen: services/loeschfristen_service.py."""

    def nie_benutzte_loeschen(
        self,
        angelegt_vor: datetime,
        bei_geloescht: Optional[Callable[[str], None]] = None,
    ) -> int:
        """``bei_geloescht`` bekommt die Kennung jedes Kontos, das danach weg ist."""
        ...


@dataclass
class VerknuepfteKonten:
    # alte Kennung -> Kennung des neu angelegten Kontos
    angelegt: Dict[str, str] = field(default_factory=dict)
    # alte Kennungen, deren Mail-Adresse im Realm schon ein Konto hat
    vergeben: List[str] = field(default_factory=list)


@dataclass(frozen=True)
class BetaZugang:
    """Ein Eintrag aus managed-users.json, der in den Realm umzieht (#488)."""

    email: str
    # displayName aus der Datei, etwa "Anna Beispiel"
    name: str
    admin: bool = False


@dataclass
class KontenMitPasswort(VerknuepfteKonten):
    """Wie VerknuepfteKonten; ``vergeben``: Keycloak legt kein Konto an (Konflikt), und
    zur Adresse gibt es auch keins, etwa ein Benutzername mit anderer Adresse."""

    # alte Kennungen, deren Mail "Passwort festlegen" nicht hinausging
    ohne_mail: List[str] = field(default_factory=list)
    # alte Kennungen, deren Konto Keycloak abwies (etwa eine ungueltige Adresse); der Lauf
    # geht weiter, sie bleiben ohne Konto
    abgewiesen: List[str] = field(default_factory=list)


class IKennungenImRealm(Protocol):
    """Kennungen umstellen (#487, #488): services/wartung/kennungen_umstellen.py."""

    def kennungen_zuordnen(
        self, identity_provider: str, kennungen: Iterable[str]
    ) -> Dict[str, str]: ...

    def konten_verknuepft_anlegen(
        self, identity_provider: str, konten: Mapping[str, str]
    ) -> VerknuepfteKonten: ...

    def konten_nach_adresse(self, adressen: Iterable[str]) -> Dict[str, str]: ...

    def konten_mit_passwort_anlegen(
        self, zugaenge: Mapping[str, BetaZugang]
    ) -> KontenMitPasswort: ...


class IAdressenImRealm(Protocol):
    """
    Update-Mail (services/update_mail_service.py): Adressen erst beim Versand, nur
    bestaetigte Adressen aktiver Konten, je Kennung einzeln gefragt.
    """

    def bestaetigte_adressen(self, kennungen: Iterable[str]) -> Dict[str, str]: ...

    def email_bestaetigt(self, kennung: str) -> Optional[bool]: ...


@dataclass(frozen=True)
class KontoImRealm:
    """Ein Konto im Realm, wie Konten zusammenfuehren es zeigt (nur fuer Admins)."""

    kennung: str
    email: Optional[str]
    aktiv: bool
    # Aliase der verknuepften Identity Provider, etwa ("netzbegruenung",)
    identity_provider: Tuple[str, ...] = ()


class IKontenZusammenfuehren(Protocol):
    """Konten zusammenfuehren: services/wartung/konten_zusammenfuehren.py."""

    def konto_finden(self, eingabe: str) -> Optional[KontoImRealm]:
        """Per Mail-Adresse (mit "@") oder Kennung; ohne Treffer None."""
        ...

    def verknuepfungen_umziehen(self, von: str, nach: str) -> List[str]:
        """
        Zieht die Verknuepfungen mit Identity Providern von ``von`` nach ``nach`` um,
        soweit ``nach`` mit demselben Provider noch nicht verknuepft ist. Gibt die
        Aliase der umgezogenen zurueck.
        """
        ...

    def konto_stilllegen(self, kennung: str) -> None:
        """Deaktiviert das Konto und beendet seine Sitzungen im Realm."""
        ...
