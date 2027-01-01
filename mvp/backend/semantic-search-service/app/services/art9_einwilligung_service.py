"""
Art.-9-Einwilligung (#489): einwilligen, widerrufen, pruefen.

Ohne geltende Einwilligung sperrt ``require_art9_einwilligung`` (dependencies.py)
die Endpunkte, die etwas mit Personenbezug speichern, aus dem sich auf die
politische Meinung schliessen laesst: Beitraege anlegen und aendern, Herkunft
anlegen, Einwurf und Satz, Ausformulieren eines Einwurfs, Stimmen. Lesen, Suchen,
Loeschen, Verwerfen, Melden und Feedback bleiben offen; die Liste steht an den Endpunkten,
``tests/unit/api/test_art9_einwilligung_api.py`` prueft sie.

Ein Widerruf loescht in derselben Transaktion die Stimmen der Person: Fuer sie fehlt dann die
Rechtsgrundlage (Art. 17 Abs. 1 lit. b DSGVO, juristische Vorpruefung vom
12.11.2026), ebenso die Freigaben fuer die Startseite (Satz-Feed). Fuer Beitraege, Einwuerfe und Saetze legt er in derselben Transaktion
einen Loeschauftrag an, den ein Admin binnen sieben Tagen ausfuehrt
(services/loeschauftrag_service.py, DSFA R9b).

Jede Pruefung fragt die Datenbank (eine Zeile ueber einen Index). Ein Merken im
Prozess wuerde einen Widerruf, das Loeschkommando oder die Kennungsumstellung
erst nach einem Neustart sehen.
"""

from typing import Any, Callable, Iterable, Optional, Protocol, Set

from domain.art9_einwilligung import bekannter_wortlaut, geltender_wortlaut
from repositories.merkliste_repository import get_merkliste_repository
from repositories.spickzettel_repository import get_spickzettel_repository
from repositories.loeschauftrag_repository import get_loeschauftrag_repository
from repositories.themen_stimmen_repository import get_themen_stimmen_repository
from repositories.vote_repository import VoteRepository
from repositories.einwurf_repository import startseite_freigaben_entfernen
from repositories.uebung_einreichung_repository import (
    get_uebung_einreichung_repository,
)
from repositories.art9_einwilligung_repository import (
    Art9Einwilligung,
    Art9EinwilligungRepository,
    get_art9_einwilligung_repository,
)


class UnbekannterWortlaut(ValueError):
    pass


class WortlautGiltNicht(ValueError):
    """Bekannt, aber nicht in GELTENDE_WORTLAUTE: Eine Einwilligung dazu zaehlte nicht."""


class StimmenDerPerson(Protocol):
    def loeschen_fuer_person(self, user_id: str, session=None) -> int: ...


class MerklisteDerPerson(Protocol):
    def loeschen_fuer_person(self, user_id: str, session=None) -> int: ...


class EinreichungenDerPerson(Protocol):
    def loeschen_nicht_erschienene(self, user_id: str, session=None) -> None: ...


class LoeschauftraegeDerPerson(Protocol):
    def anlegen(self, user_id: str, session=None) -> None: ...


class Art9EinwilligungService:
    def __init__(
        self,
        repository: Art9EinwilligungRepository,
        stimmen: Optional[StimmenDerPerson] = None,
        loeschauftraege: Optional[LoeschauftraegeDerPerson] = None,
        merkliste: Optional[MerklisteDerPerson] = None,
        startseite_freigaben: Optional[Callable[[Any, str], None]] = None,
        spickzettel: Optional[MerklisteDerPerson] = None,
        einreichungen: Optional[EinreichungenDerPerson] = None,
        themen_stimmen: Optional[MerklisteDerPerson] = None,
    ):
        """
        ``stimmen``: loescht beim Widerruf die Stimmen; ``loeschauftraege``: legt
        beim Widerruf einen Loeschauftrag an; ``merkliste``: loescht beim Widerruf die
        Merkliste (#758); ``startseite_freigaben``: hebt beim Widerruf die Freigaben
        fuer die Startseite auf (Satz-Feed); ``spickzettel``: loescht beim Widerruf den
        Spickzettel im Konto (Jura 10.12.2026); ``einreichungen``: loescht die nicht
        erschienenen eingereichten Uebungen. Ohne (Tests) jeweils nichts.
        """
        self._repository = repository
        self._stimmen = stimmen
        self._loeschauftraege = loeschauftraege
        self._merkliste = merkliste
        self._startseite_freigaben = startseite_freigaben
        self._spickzettel = spickzettel
        self._einreichungen = einreichungen
        self._themen_stimmen = themen_stimmen

    def stand(self, user_id: str) -> Optional[Art9Einwilligung]:
        return self._repository.lesen(user_id)

    def eingewilligt(self, user_id: str) -> bool:
        einwilligung = self._repository.lesen(user_id)
        return einwilligung is not None and einwilligung.zaehlt

    def eingewilligte(self, kennungen: Iterable[str]) -> Set[str]:
        """Wie ``eingewilligt``, fuer viele Kennungen in einer Abfrage."""
        return self._repository.zaehlende(kennungen)

    def einwilligen(self, user_id: str, wortlaut: str) -> None:
        if not bekannter_wortlaut(wortlaut):
            raise UnbekannterWortlaut(wortlaut)
        if not geltender_wortlaut(wortlaut):
            raise WortlautGiltNicht(wortlaut)
        self._repository.einwilligen(user_id, wortlaut)

    def ohne(self, user_id: str) -> Optional[str]:
        """Wortlaut, zu dem die Person bewusst ohne Einwilligung weiterging (B2), sonst None."""
        return self._repository.ohne_lesen(user_id)

    def ohne_merken(self, user_id: str, wortlaut: str) -> bool:
        """
        "Ohne Einwilligung weiter" am Konto festhalten (B2), damit die App nicht bei
        jedem Start wieder fragt. Nur zu einem bekannten Wortlaut, und nur ohne geltende
        Einwilligung (das prueft das Repository in derselben Anweisung); sonst ohne
        Wirkung. Gibt zurueck, ob etwas geschrieben wurde.
        """
        if not bekannter_wortlaut(wortlaut):
            raise UnbekannterWortlaut(wortlaut)
        return self._repository.ohne_merken(user_id, wortlaut)

    def widerrufen(self, user_id: str) -> None:
        """
        Widerruf vermerken, die Stimmen loeschen und einen Loeschauftrag anlegen, in
        einer Transaktion (alle Repositories nutzen die globale AppDatabase):
        Scheitert eins davon, gilt auch der Widerruf nicht, die Person bleibt
        eingewilligt und kann ihn ueber die Oberflaeche wiederholen. Den Auftrag gibt
        es nur, wenn eben eine geltende Einwilligung widerrufen wurde; ein offener
        bleibt ohnehin der einzige.
        """
        stimmen = self._stimmen
        loeschauftraege = self._loeschauftraege
        merkliste = self._merkliste
        startseite_freigaben = self._startseite_freigaben
        spickzettel = self._spickzettel
        einreichungen = self._einreichungen
        themen_stimmen = self._themen_stimmen
        if (
            stimmen is None
            and loeschauftraege is None
            and merkliste is None
            and startseite_freigaben is None
            and spickzettel is None
            and einreichungen is None
            and themen_stimmen is None
        ):
            self._repository.widerrufen(user_id)
            return

        def im_selben_zug(session, widerrufen: bool) -> None:
            if stimmen is not None:
                stimmen.loeschen_fuer_person(user_id, session=session)
            # Was jemand gemerkt hat, verraet politische Meinungen wie die Stimmen
            if merkliste is not None:
                merkliste.loeschen_fuer_person(user_id, session=session)
            # Spickzettel im Konto: nur mit der Einwilligung, sofort mit ihr weg
            if spickzettel is not None:
                spickzettel.loeschen_fuer_person(user_id, session=session)
            # Eingereichte Uebungen gehen mit der Einwilligung; erschienene erst mit dem
            # Loeschauftrag, damit die Person noch entscheiden kann, ob sie ganz weg sollen
            if einreichungen is not None:
                einreichungen.loeschen_nicht_erschienene(user_id, session=session)
            # Themenwahlen je Konto (Jura 23.12.); geltende Themen bleiben
            if themen_stimmen is not None:
                themen_stimmen.loeschen_fuer_person(user_id, session=session)
            # Satz-Feed: Freigaben fuer die Startseite enden mit der Einwilligung
            if startseite_freigaben is not None:
                startseite_freigaben(session, user_id)
            if loeschauftraege is not None and widerrufen:
                loeschauftraege.anlegen(user_id, session=session)

        self._repository.widerrufen(user_id, im_selben_zug=im_selben_zug)


_service: Optional[Art9EinwilligungService] = None


def get_art9_einwilligung_service() -> Art9EinwilligungService:
    global _service
    if _service is None:
        _service = Art9EinwilligungService(
            get_art9_einwilligung_repository(),
            VoteRepository(),
            get_loeschauftrag_repository(),
            get_merkliste_repository(),
            startseite_freigaben_entfernen,
            get_spickzettel_repository(),
            get_uebung_einreichung_repository(),
            get_themen_stimmen_repository(),
        )
    return _service
