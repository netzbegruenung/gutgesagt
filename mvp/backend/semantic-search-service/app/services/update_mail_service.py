"""
Update-Mail (domain/update_mail.py, GLOSSARY.md "Update-Mail", Jura-Akte 09.12.2026).

- Empfaenger: nur Kennungen mit geltender Einwilligung, deren Konto im Realm aktiv ist
  und eine bestaetigte Adresse hat. Die Adressen liest der Dienst erst beim Versand aus
  dem Realm, je Kennung einzeln; die App speichert keine Adressliste.
- Weg: der vorhandene SMTP-Versand der App (infrastructure/mail/versand.py), kein
  Dienst-Info-Weg: Rueckmeldungen auf Meldungen (services/meldung_mitteilen.py) bleiben
  ein eigener Mailtyp ohne Update-Teil.
- Hoechstens alle MINDESTABSTAND_TAGE: Das Repository legt den Versand nur an, wenn der
  letzte lange genug her ist, und sperrt dabei die Tabelle.
- Protokoll: nur Zeitpunkt, Betreff und Anzahlen. Im Log stehen nie Adressen oder
  Kennungen, auch nicht bei einem Fehler.
"""

import base64
import logging
from dataclasses import dataclass
from datetime import datetime, timedelta
from typing import Dict, List, Optional
from uuid import UUID

from core.config import Settings
from domain import update_mail as um
from domain.interfaces.konten_im_realm import IAdressenImRealm
from domain.update_mail import Fuss, Gerendert, Inhalt
from infrastructure.mail.versand import (
    InlineBild,
    Mail,
    Mailversand,
    MailNichtVerschickt,
)

logger = logging.getLogger(__name__)


class NichtEingerichtet(RuntimeError):
    """Es fehlt etwas aus der Konfiguration; ``fehlt`` nennt es."""

    def __init__(self, fehlt: List[str]):
        super().__init__(", ".join(fehlt))
        self.fehlt = fehlt


class ZuFrueh(RuntimeError):
    """Der letzte Versand ist weniger als MINDESTABSTAND_TAGE her."""

    def __init__(self, ab: Optional[datetime]):
        super().__init__("zu_frueh")
        self.ab = ab


class AnzahlGeaendert(RuntimeError):
    """Die bestaetigte Zahl der Empfaenger:innen stimmt nicht mehr."""

    def __init__(self, anzahl: int):
        super().__init__("anzahl_geaendert")
        self.anzahl = anzahl


class KeineAdresse(RuntimeError):
    """Das eigene Konto hat keine bestaetigte Adresse im Realm."""


@dataclass(frozen=True)
class Vorbereitet:
    versand_id: UUID
    inhalt: Inhalt
    empfaenger: Dict[str, str]


class UpdateMailService:
    def __init__(
        self,
        repository,
        adressen: Optional[IAdressenImRealm],
        versand: Optional[Mailversand],
        settings: Settings,
    ):
        self._repo = repository
        self._adressen = adressen
        self._versand = versand
        self._settings = settings

    # -- Einrichtung -------------------------------------------------------------

    def fehlt(self) -> List[str]:
        """Was fuer Test und Versand fehlt; leer, wenn alles da ist."""
        fehlt = []
        if self._versand is None:
            fehlt.append("smtp")
        if self._adressen is None:
            fehlt.append("realm")
        if not um.geheimnis_gueltig(self._settings.update_mail_geheimnis):
            fehlt.append("geheimnis")
        if not um.anschrift_zeilen(self._settings.update_mail_anschrift):
            fehlt.append("anschrift")
        if not self._settings.app_url:
            fehlt.append("app_url")
        return fehlt

    def _eingerichtet(self) -> None:
        fehlt = self.fehlt()
        if fehlt:
            raise NichtEingerichtet(fehlt)

    def _fuss(self) -> Fuss:
        anschrift = um.anschrift_zeilen(self._settings.update_mail_anschrift) or (
            "(Anschrift fehlt: SEMANTIC_SEARCH_UPDATE_MAIL_ANSCHRIFT)",
        )
        return Fuss(
            anschrift=anschrift,
            app_url=self._settings.app_url or "https://gutgesagt.example",
        )

    def letzter_versand(self):
        return self._repo.letzter_versand()

    def email_bestaetigt(self, kennung: str) -> Optional[bool]:
        """Fuer den Nachweis beim Einwilligen; None, wenn der Realm nicht antwortet."""
        if self._adressen is None:
            return None
        try:
            return self._adressen.email_bestaetigt(kennung)
        except Exception as e:
            logger.warning(
                f"Realm not reachable for consent proof ({type(e).__name__})"
            )
            return None

    # -- Vorschau und Test ---------------------------------------------------------

    def vorschau(self, inhalt: Inhalt) -> Gerendert:
        """Wie die Mail aussieht; Bilder als data-URL, der Abmeldelink ohne Token."""
        quellen = {
            b.name: f"data:{b.mime};base64,{base64.b64encode(b.daten).decode()}"
            for b in inhalt.bilder
        }
        return um.rendern(inhalt, self._fuss(), None, bildquellen=quellen)

    def _mail(self, kennung: str, adresse: str, inhalt: Inhalt, test=False) -> Mail:
        geheimnis = self._settings.update_mail_geheimnis or ""
        token = um.abmelde_token(kennung, geheimnis)
        gerendert = um.rendern(inhalt, self._fuss(), token, test=test)
        return Mail(
            an=adresse,
            betreff=gerendert.betreff,
            text=gerendert.text,
            html=gerendert.html,
            bilder=tuple(
                InlineBild(cid=b.name, mime=b.mime, daten=b.daten)
                for b in gerendert.bilder
            ),
            kopfzeilen=tuple(
                um.abbestellen_kopf(self._settings.app_url or "", token)
                + [("Precedence", "bulk")]
            ),
            absender_name=um.ABSENDER_NAME,
        )

    def testversand(self, admin_kennung: str, inhalt: Inhalt) -> None:
        """Nur an die bestaetigte Adresse des eigenen Kontos; zaehlt nicht als Versand."""
        self._eingerichtet()
        um.pruefen(inhalt)
        adresse = self._adressen.bestaetigte_adressen([admin_kennung]).get(  # type: ignore[union-attr]
            admin_kennung
        )
        if not adresse:
            raise KeineAdresse()
        self._versand.senden(  # type: ignore[union-attr]
            self._mail(admin_kennung, adresse, inhalt, test=True)
        )

    # -- Versand -------------------------------------------------------------------

    def empfaenger(self) -> Dict[str, str]:
        """Kennung -> Adresse, nur mit Einwilligung und bestaetigter Adresse."""
        if self._adressen is None:
            raise NichtEingerichtet(["realm"])
        kennungen = self._repo.eingewilligte()
        if not kennungen:
            return {}
        return self._adressen.bestaetigte_adressen(kennungen)

    def naechster_versand_ab(self) -> Optional[datetime]:
        letzter = self._repo.letzter_versand()
        if letzter is None:
            return None
        return letzter.versendet_am + timedelta(days=um.MINDESTABSTAND_TAGE)

    def versand_vorbereiten(
        self, inhalt: Inhalt, bestaetigte_anzahl: int
    ) -> Vorbereitet:
        """
        Prueft alles und legt den Versand im Protokoll an; verschickt wird danach mit
        ``versenden`` (im Hintergrund). Die bestaetigte Zahl muss noch stimmen, sonst
        AnzahlGeaendert: Der Admin bestaetigt die neue Zahl.
        """
        self._eingerichtet()
        um.pruefen(inhalt)
        empfaenger = self.empfaenger()
        if len(empfaenger) != bestaetigte_anzahl or not empfaenger:
            raise AnzahlGeaendert(len(empfaenger))
        versand_id = self._repo.versand_beginnen(
            um.betreff_mit_vorsilbe(inhalt.betreff), um.MINDESTABSTAND_TAGE
        )
        if versand_id is None:
            raise ZuFrueh(self.naechster_versand_ab())
        return Vorbereitet(versand_id=versand_id, inhalt=inhalt, empfaenger=empfaenger)

    def versenden(self, vorbereitet: Vorbereitet) -> None:
        """Je Empfaenger:in eine Mail; gezaehlt wird, nie genannt."""
        gesendet = 0
        fehlgeschlagen = 0
        try:
            for kennung, adresse in vorbereitet.empfaenger.items():
                try:
                    self._versand.senden(  # type: ignore[union-attr]
                        self._mail(kennung, adresse, vorbereitet.inhalt)
                    )
                    gesendet += 1
                except MailNichtVerschickt:
                    fehlgeschlagen += 1
                except Exception as e:
                    fehlgeschlagen += 1
                    logger.warning(f"Update-Mail not sent ({type(e).__name__})")
        finally:
            self._repo.versand_abschliessen(
                vorbereitet.versand_id, gesendet, fehlgeschlagen
            )
            logger.info(
                f"Update-Mail sent: {gesendet} delivered to SMTP, {fehlgeschlagen} failed"
            )

    # -- Abbestellen ---------------------------------------------------------------

    def abbestellen(self, token: Optional[str]) -> bool:
        """
        True, wenn das Token zu einer Kennung gehoert (danach bekommt sie keine
        Update-Mail mehr, auch wenn sie schon vorher abgemeldet war); False bei einem
        fremden oder alten Token.
        """
        geheimnis = self._settings.update_mail_geheimnis
        if not um.geheimnis_gueltig(geheimnis) or not um.token_form_gueltig(token):
            return False
        kennung = um.kennung_zum_token(token, self._repo.eingewilligte(), geheimnis)  # type: ignore[arg-type]
        if kennung is not None:
            juengste = self._repo.lesen(kennung)
            wortlaut = juengste.wortlaut if juengste else um.AKTUELLER_WORTLAUT
            self._repo.antworten(kennung, False, wortlaut, um.WEG_LINK)
            return True
        return (
            um.kennung_zum_token(token, self._repo.beantwortete(), geheimnis)  # type: ignore[arg-type]
            is not None
        )
