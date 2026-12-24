"""
Uebungen einreichen und freigeben (Schalter ``uebung_einreichen``, GLOSSARY.md
"Einreichung", "Redaktion", "Warteschlange").

Alle Konten reichen eine Uebung ein (Inhalt wie ein Kontern-Haeppchen). Eine Person der
Redaktion oder ein Admin gibt sie frei oder lehnt sie mit einem Grund aus ``GRUENDE`` ab,
nie die eigene. Freigegebene warten in der Warteschlange: Jede Woche erscheint je Art
hoechstens eine als Kontern-Haeppchen, wenn die Woche dafuer noch keines hat. Vorgezogene
zuerst, sonst in der Reihenfolge der Freigabe; was erst in der laufenden Woche freigegeben
wurde, kommt fruehestens naechste Woche.

Die Warteschlange hat keinen eigenen Takt: Sie rueckt nach, wenn die Haeppchen der Woche
gelesen werden (``nachruecken``), und nur auf Stufe "an", weil das Haeppchen fuer alle gilt.

Punkte und Meilenstein gibt es erst mit der Freigabe (``freigabetage``); zieht die
Redaktion eine Uebung zurueck, sind sie wieder weg.
"""

from datetime import date, datetime, time, timezone
from typing import Callable, Dict, List, Optional
from zoneinfo import ZoneInfo

from core.fehler import Validierungsfehler
from core.logging import get_logger
from repositories.uebung_einreichung_repository import (
    Einreichung,
    UebungEinreichungRepository,
    get_uebung_einreichung_repository,
)
from services.haeppchen_service import (
    ARTEN,
    HaeppchenUngueltig,
    heute_berlin,
    inhalt_pruefen,
    montag,
)
from services.schalter_service import NIEMAND, schalter_wirksam

logger = get_logger(__name__)

SCHALTER = "uebung_einreichen"
# So viele eigene duerfen gleichzeitig auf die Redaktion warten
HOECHSTENS_OFFEN = 5
# Loeschfrist abgelehnter Einreichungen (docs/LOESCHKONZEPT.md)
ABGELEHNT_TAGE = 90

# Schluessel -> Text, den die einreichende Person sieht
GRUENDE: Dict[str, str] = {
    "fakten": "Stimmt so nicht",
    "quelle": "Quelle fehlt oder passt nicht",
    "unklar": "Unklar formuliert",
    "ton": "Ton passt nicht",
    "doppelt": "Gibt es schon",
    "regeln": "Verstößt gegen die Regeln",
}


class EinreichungFehlt(Validierungsfehler):
    """404."""


class EinreichungKonflikt(Validierungsfehler):
    """409: inzwischen entschieden oder zu viele offene."""


class EigeneUebung(Validierungsfehler):
    """403: Ueber die eigene entscheidet jemand anderes."""


# Nur was das Formular zeigt und die Redaktion liest; anderes (restsatz, masche, hilfe,
# etikett, mit_quelle) erschiene sonst ungeprueft
FELDER = (
    "kontext",
    "aussage",
    "beste",
    "regel",
    "beispiel",
    "warum_begriff",
    "warum",
    "quelle",
)


def _nur_formularfelder(inhalt: dict) -> dict:
    sauber = {feld: inhalt[feld] for feld in FELDER}
    sauber["antworten"] = [
        {"text": a["text"], "urteil": a["urteil"]} for a in inhalt["antworten"]
    ]
    return sauber


class UebungEinreichungService:
    def __init__(
        self,
        repository: UebungEinreichungRepository,
        heute: Callable[[], date] = heute_berlin,
        jetzt: Callable[[], datetime] = lambda: datetime.now(timezone.utc),
        haeppchen_vergessen: Optional[Callable[[], None]] = None,
    ):
        self.repository = repository
        self._heute = heute
        self._jetzt = jetzt
        self._haeppchen_vergessen = haeppchen_vergessen or _haeppchen_vergessen

    def einreichen(
        self, user_id: str, art: str, roh: dict, cc0_wortlaut: Optional[str]
    ) -> str:
        if art not in ARTEN:
            raise HaeppchenUngueltig("Unbekannte Art.")
        inhalt = _nur_formularfelder(inhalt_pruefen(roh).model_dump())
        kennung = self.repository.anlegen(
            user_id, art, inhalt, cc0_wortlaut, HOECHSTENS_OFFEN
        )
        if kennung is None:
            raise EinreichungKonflikt(
                f"Es warten schon {HOECHSTENS_OFFEN} Übungen von dir auf die Redaktion."
            )
        return kennung

    def zuruecknehmen(self, user_id: str, kennung: str) -> None:
        if not self.repository.zuruecknehmen(kennung, user_id):
            raise EinreichungFehlt("Diese Übung lässt sich nicht zurücknehmen.")

    def freigeben(self, redaktion: str, kennung: str) -> None:
        self._fremde(redaktion, kennung)
        self._aendern(
            kennung,
            ("offen",),
            status="freigegeben",
            entschieden_am=self._jetzt(),
            entschieden_von=redaktion,
        )

    def ablehnen(self, redaktion: str, kennung: str, grund: str) -> None:
        self._grund_pruefen(grund)
        self._fremde(redaktion, kennung)
        self._aendern(
            kennung,
            ("offen",),
            status="abgelehnt",
            grund=grund,
            entschieden_am=self._jetzt(),
            entschieden_von=redaktion,
        )

    def vorziehen(self, redaktion: str, kennung: str) -> None:
        self._fremde(redaktion, kennung)
        self._aendern(kennung, ("freigegeben",), vorgezogen=True)

    def zurueckziehen(self, redaktion: str, kennung: str, grund: str) -> None:
        """
        Eine freigegebene oder erschienene Uebung wieder herausnehmen (Meldung,
        Moderation), auch die eigene. Das Haeppchen geht mit, auch ein von Admins
        korrigiertes.
        """
        self._grund_pruefen(grund)
        self._holen(kennung)
        zurueck = self.repository.zurueckziehen(
            kennung,
            status="abgelehnt",
            grund=grund,
            entschieden_am=self._jetzt(),
            entschieden_von=redaktion,
        )
        if not zurueck:
            raise _inzwischen_entschieden()
        self._haeppchen_vergessen()

    def nachruecken(self, woche: date) -> None:
        """Siehe Modulkopf; nur fuer die laufende Woche und nur auf Stufe "an"."""
        if woche != montag(self._heute()) or not schalter_wirksam(
            SCHALTER, fuer=NIEMAND
        ):
            return
        wochenbeginn = datetime.combine(woche, time.min, ZoneInfo("Europe/Berlin"))
        neu = self.repository.nachruecken(woche, ARTEN, wochenbeginn)
        if neu:
            logger.info(f"Uebung queue: {neu} published for {woche}")

    def freigabetage(self, user_id: str) -> List[date]:
        """UTC-Tage der Freigaben: Grundlage fuer Punkte und Meilenstein."""
        return [
            z.astimezone(timezone.utc).date()
            for z in self.repository.freigabezeiten(user_id)
        ]

    def _holen(self, kennung: str) -> Einreichung:
        e = self.repository.holen(kennung)
        if e is None:
            raise EinreichungFehlt("Diese Übung gibt es nicht mehr.")
        return e

    def _fremde(self, redaktion: str, kennung: str) -> None:
        if self._holen(kennung).user_id == redaktion:
            raise EigeneUebung("Über deine eigene Übung entscheidet jemand anderes.")

    def _grund_pruefen(self, grund: str) -> None:
        if grund not in GRUENDE:
            raise HaeppchenUngueltig("Bitte einen Grund wählen.")

    def _aendern(self, kennung: str, von: tuple, **werte) -> None:
        if not self.repository.aendern(kennung, von, **werte):
            raise _inzwischen_entschieden()


def _inzwischen_entschieden() -> EinreichungKonflikt:
    return EinreichungKonflikt(
        "Darüber wurde inzwischen entschieden. Bitte die Liste ansehen."
    )


def _haeppchen_vergessen() -> None:
    from services.haeppchen_service import get_haeppchen_service

    get_haeppchen_service().vergessen()


_service: Optional[UebungEinreichungService] = None


def get_uebung_einreichung_service() -> UebungEinreichungService:
    global _service
    if _service is None:
        _service = UebungEinreichungService(get_uebung_einreichung_repository())
    return _service


def uebung_einreichung_service_setzen(
    service: Optional[UebungEinreichungService],
) -> None:
    """Fuer Tests: einen eigenen Dienst einsetzen (None: wieder der echte)."""
    global _service
    _service = service
