"""
Repository fuer "Rangliste miteinander" (services/miteinander_service.py): die drei
Einwilligungen (``rangliste_freigaben``, ``team_rangliste_freigaben``) und die
Herausforderungen einer Woche (``herausforderungen``). Regeln: domain/miteinander.py.
"""

import uuid
from dataclasses import dataclass
from datetime import date, datetime, timezone
from typing import Collection, Dict, List, Optional, Set, Tuple

from sqlalchemy import delete, func, or_, select, text, update
from sqlalchemy.dialects.postgresql import insert

from domain.miteinander import EINLADUNGEN_JE_WOCHE, Freigabe
from domain.rangliste import neuer_ranglistenname
from infrastructure.database.connection import AppDatabase, get_app_database
from infrastructure.database.models import (
    HerausforderungZeile,
    RanglisteEinwilligungZeile,
    RanglisteFreigabeZeile,
    SpielgefuehlZeile,
    TeamMitgliedschaftZeile,
    TeamRanglisteFreigabeZeile,
)

# Fuer pg_advisory_xact_lock: Einladen und Annehmen nacheinander, sonst umgingen zwei
# gleichzeitige Klicks die Grenzen je Woche
_SPERRE = 0x686572  # "her"


@dataclass(frozen=True)
class EigenesTeam:
    mitgliedschaft_id: uuid.UUID
    team_name: str
    saison: str
    ja: bool
    # Wortlaut des letzten Ja; None ohne eines
    wortlaut: Optional[str]


@dataclass(frozen=True)
class TeamFreigabe:
    # Zufallsname nur fuer dieses Team
    name: str
    # Gezaehlt wird erst ab hier
    ab: datetime


@dataclass(frozen=True)
class Herausforderung:
    id: uuid.UUID
    von: str
    an: str
    thema: str
    fragen: Tuple[str, ...]
    angenommen_am: Optional[datetime]
    abgelehnt_am: Optional[datetime]

    def gegenueber(self, kennung: str) -> str:
        return self.an if kennung == self.von else self.von


class NichtMoeglich(Exception):
    """Schon eingeladen, Grenze je Woche erreicht oder es laeuft schon eine."""


def _jetzt() -> datetime:
    return datetime.now(timezone.utc)


def _aus(z: HerausforderungZeile) -> Herausforderung:
    return Herausforderung(
        z.id, z.von, z.an, z.thema, tuple(z.fragen), z.angenommen_am, z.abgelehnt_am
    )


class MiteinanderRepository:
    def __init__(self, db: Optional[AppDatabase] = None):
        # Erst beim ersten Zugriff: Ohne Schalter fragt der Dienst nie.
        self._db = db

    @property
    def db(self) -> AppDatabase:
        if self._db is None:
            self._db = get_app_database()
        return self._db

    # --- Einwilligung ----------------------------------------------------------

    def eigene_ja(self, user_id: str) -> Dict[Freigabe, str]:
        """Art -> Wortlaut der geltenden Ja der Person (ohne Team)."""
        with self.db.get_session() as s:
            zeilen = s.execute(
                select(
                    RanglisteFreigabeZeile.art, RanglisteFreigabeZeile.wortlaut
                ).where(
                    RanglisteFreigabeZeile.user_id == user_id,
                    RanglisteFreigabeZeile.ja.is_(True),
                )
            ).all()
            return {Freigabe(art): wortlaut for art, wortlaut in zeilen}

    def freigegeben(self, art: Freigabe) -> Dict[str, str]:
        """Kennung -> Adresse aller mit geltendem Ja."""
        with self.db.get_session() as s:
            zeilen = s.execute(
                select(
                    RanglisteFreigabeZeile.user_id, RanglisteFreigabeZeile.adresse
                ).where(
                    RanglisteFreigabeZeile.art == art.value,
                    RanglisteFreigabeZeile.ja.is_(True),
                )
            ).all()
            return {kennung: str(adresse) for kennung, adresse in zeilen}

    def zustimmen(self, user_id: str, art: Freigabe, wortlaut: str) -> None:
        """Ein geltendes Ja zum selben Wortlaut bleibt mit Zeitpunkt und Adresse stehen."""
        werte = dict(
            ja=True,
            wortlaut=wortlaut,
            zugestimmt_am=_jetzt(),
            zurueckgenommen_am=None,
            adresse=uuid.uuid4(),
        )
        with self.db.get_session() as s:
            s.execute(
                insert(RanglisteFreigabeZeile)
                .values(user_id=user_id, art=art.value, **werte)
                .on_conflict_do_update(
                    index_elements=["user_id", "art"],
                    set_=werte,
                    where=or_(
                        RanglisteFreigabeZeile.ja.is_(False),
                        RanglisteFreigabeZeile.wortlaut != wortlaut,
                    ),
                )
            )

    def zuruecknehmen(self, user_id: str, art: Freigabe) -> None:
        """Ein Nein; ohne frueheres Ja entsteht keine Zeile. Nimmt Herausforderungen mit."""
        with self.db.get_session() as s:
            self._nein(s, user_id, art)

    @staticmethod
    def _nein(s, user_id: str, art: Freigabe) -> None:
        if art is Freigabe.HERAUSFORDERUNG:
            # Nicht neben einer Einladung, die dieses Ja noch gesehen hat
            MiteinanderRepository._sperren(s)
        s.execute(
            update(RanglisteFreigabeZeile)
            .where(
                RanglisteFreigabeZeile.user_id == user_id,
                RanglisteFreigabeZeile.art == art.value,
                RanglisteFreigabeZeile.ja.is_(True),
            )
            .values(ja=False, zurueckgenommen_am=_jetzt())
        )
        if art is Freigabe.HERAUSFORDERUNG:
            s.execute(
                delete(HerausforderungZeile).where(
                    or_(
                        HerausforderungZeile.von == user_id,
                        HerausforderungZeile.an == user_id,
                    )
                )
            )

    def alles_zuruecknehmen(self, user_id: str) -> None:
        with self.db.get_session() as s:
            self._nein(s, user_id, Freigabe.KLEIN)
            self._nein(s, user_id, Freigabe.HERAUSFORDERUNG)
            s.execute(
                update(TeamRanglisteFreigabeZeile)
                .where(
                    TeamRanglisteFreigabeZeile.ja.is_(True),
                    TeamRanglisteFreigabeZeile.mitgliedschaft_id.in_(
                        select(TeamMitgliedschaftZeile.id).where(
                            TeamMitgliedschaftZeile.konto_kennung == user_id
                        )
                    ),
                )
                .values(ja=False, zurueckgenommen_am=_jetzt(), name=None)
            )

    # --- Team ------------------------------------------------------------------

    def eigene_teams(self, user_id: str) -> List[EigenesTeam]:
        """Alle eigenen Mitgliedschaften aller Saisons mit der Antwort dazu."""
        with self.db.get_session() as s:
            zeilen = s.execute(
                select(
                    TeamMitgliedschaftZeile.id,
                    TeamMitgliedschaftZeile.team_name,
                    TeamMitgliedschaftZeile.saison,
                    TeamRanglisteFreigabeZeile.ja,
                    TeamRanglisteFreigabeZeile.wortlaut,
                )
                .outerjoin(
                    TeamRanglisteFreigabeZeile,
                    TeamRanglisteFreigabeZeile.mitgliedschaft_id
                    == TeamMitgliedschaftZeile.id,
                )
                .where(TeamMitgliedschaftZeile.konto_kennung == user_id)
                .order_by(TeamMitgliedschaftZeile.team_name)
            ).all()
            return [
                EigenesTeam(z[0], z[1], z[2], ja=bool(z[3]), wortlaut=z[4])
                for z in zeilen
            ]

    def team_freigegeben(self, team_name: str, saison: str) -> Dict[str, TeamFreigabe]:
        """Kennung -> Name und Beginn der Mitglieder dieses Teams mit geltendem Ja."""
        with self.db.get_session() as s:
            zeilen = s.execute(
                select(
                    TeamMitgliedschaftZeile.konto_kennung,
                    TeamRanglisteFreigabeZeile.name,
                    TeamRanglisteFreigabeZeile.zugestimmt_am,
                )
                .join(
                    TeamRanglisteFreigabeZeile,
                    TeamRanglisteFreigabeZeile.mitgliedschaft_id
                    == TeamMitgliedschaftZeile.id,
                )
                .where(
                    TeamMitgliedschaftZeile.team_name == team_name,
                    TeamMitgliedschaftZeile.saison == saison,
                    TeamRanglisteFreigabeZeile.ja.is_(True),
                )
            ).all()
            return {kennung: TeamFreigabe(name, ab) for kennung, name, ab in zeilen}

    @staticmethod
    def _vergebene_namen(s) -> Set[str]:
        """Alle Zufallsnamen, auch die der Rangliste: Keiner steht an zwei Stellen."""
        namen: Set[str] = set()
        for spalte in (
            RanglisteEinwilligungZeile.ranglistenname,
            SpielgefuehlZeile.ranglistenname,
            TeamRanglisteFreigabeZeile.name,
        ):
            namen.update(s.execute(select(spalte).where(spalte.is_not(None))).scalars())
        return namen

    def team_antworten(
        self, user_id: str, mitgliedschaft_id: uuid.UUID, ja: bool, wortlaut: str
    ) -> bool:
        """Ja oder Nein fuer ein eigenes Team; False ohne eigene Mitgliedschaft."""
        with self.db.get_session() as s:
            eigene = s.execute(
                select(TeamMitgliedschaftZeile.id)
                .where(
                    TeamMitgliedschaftZeile.id == mitgliedschaft_id,
                    TeamMitgliedschaftZeile.konto_kennung == user_id,
                )
                .with_for_update()
            ).first()
            if eigene is None:
                return False
            if ja:
                werte = dict(
                    ja=True,
                    wortlaut=wortlaut,
                    zugestimmt_am=_jetzt(),
                    zurueckgenommen_am=None,
                    name=neuer_ranglistenname(self._vergebene_namen(s)),
                )
                s.execute(
                    insert(TeamRanglisteFreigabeZeile)
                    .values(mitgliedschaft_id=mitgliedschaft_id, **werte)
                    .on_conflict_do_update(
                        index_elements=["mitgliedschaft_id"],
                        set_=werte,
                        # Ein geltendes Ja behaelt Zeitpunkt und Namen
                        where=or_(
                            TeamRanglisteFreigabeZeile.ja.is_(False),
                            TeamRanglisteFreigabeZeile.wortlaut != wortlaut,
                        ),
                    )
                )
            else:
                s.execute(
                    update(TeamRanglisteFreigabeZeile)
                    .where(
                        TeamRanglisteFreigabeZeile.mitgliedschaft_id
                        == mitgliedschaft_id,
                        TeamRanglisteFreigabeZeile.ja.is_(True),
                    )
                    .values(ja=False, zurueckgenommen_am=_jetzt(), name=None)
                )
            return True

    # --- Herausforderungen -----------------------------------------------------

    def der_woche(self, user_id: str, woche: date) -> List[Herausforderung]:
        """Alle Herausforderungen der Woche, an denen die Person beteiligt ist."""
        with self.db.get_session() as s:
            return self._der_woche(s, user_id, woche)

    @staticmethod
    def _der_woche(s, user_id: str, woche: date) -> List[Herausforderung]:
        zeilen = s.execute(
            select(HerausforderungZeile)
            .where(
                HerausforderungZeile.woche == woche,
                or_(
                    HerausforderungZeile.von == user_id,
                    HerausforderungZeile.an == user_id,
                ),
                # Nach dem Zusammenfuehren zweier Konten kann eine Zeile beide meinen
                HerausforderungZeile.von != HerausforderungZeile.an,
            )
            .order_by(HerausforderungZeile.erstellt_am, HerausforderungZeile.id)
        ).scalars()
        return [_aus(z) for z in zeilen]

    def einladen(
        self,
        von: str,
        an: str,
        woche: date,
        thema: str,
        fragen: Collection[str],
        ohne: Collection[str] = (),
    ) -> None:
        """
        Legt die Einladung an; ``NichtMoeglich`` bei demselben Paar (in beiden
        Richtungen), nach EINLADUNGEN_JE_WOCHE oder wenn schon eine laeuft. ``ohne``:
        blockierte Personen, deren Herausforderungen nicht zaehlen (sie sind unsichtbar).
        Beide Ja werden unter der Sperre noch einmal geprueft: Ein Widerruf dazwischen
        hat schon geloescht, danach darf keine Zeile mehr entstehen.
        """
        with self.db.get_session() as s:
            self._sperren(s)
            if not self._beide_ja(s, von, an):
                raise NichtMoeglich()
            bisher = self._der_woche(s, von, woche)
            if (
                any(h.gegenueber(von) == an for h in bisher)
                or self._laeuft(bisher, von, ohne)
                or sum(1 for h in bisher if h.von == von) >= EINLADUNGEN_JE_WOCHE
            ):
                raise NichtMoeglich()
            s.add(
                HerausforderungZeile(
                    id=uuid.uuid4(),
                    von=von,
                    an=an,
                    woche=woche,
                    thema=thema,
                    fragen=list(fragen),
                    erstellt_am=_jetzt(),
                )
            )

    def beantworten(
        self,
        an: str,
        herausforderung_id: uuid.UUID,
        woche: date,
        annehmen: bool,
        ohne: Collection[str] = (),
        ohne_gegenueber: Collection[str] = (),
    ) -> bool:
        """
        Annehmen oder „Nicht jetzt“; nur die eingeladene Person, nur diese Woche. False,
        wenn es die offene Einladung nicht (mehr) gibt. ``NichtMoeglich``, wenn bei einer
        der beiden schon eine laeuft; dabei zaehlen Personen nicht, die fuer die eine
        (``ohne``) bzw. die einladende (``ohne_gegenueber``) blockiert sind. Mit dem
        Annehmen gehen die uebrigen Einladungen beider: Annehmen koennte sie niemand
        mehr. Auch abgelehnte, sonst verriete der Unterschied das „Nicht jetzt“.
        """
        with self.db.get_session() as s:
            self._sperren(s)
            eigene = self._der_woche(s, an, woche)
            einladung = next(
                (
                    h
                    for h in eigene
                    if h.id == herausforderung_id
                    and h.an == an
                    and h.von not in ohne
                    and h.angenommen_am is None
                    and h.abgelehnt_am is None
                ),
                None,
            )
            if einladung is None:
                return False
            if annehmen and (
                self._laeuft(eigene, an, ohne)
                or self._laeuft(
                    self._der_woche(s, einladung.von, woche),
                    einladung.von,
                    ohne_gegenueber,
                )
            ):
                raise NichtMoeglich()
            s.execute(
                update(HerausforderungZeile)
                .where(HerausforderungZeile.id == herausforderung_id)
                .values({("angenommen_am" if annehmen else "abgelehnt_am"): _jetzt()})
            )
            if annehmen:
                s.execute(
                    delete(HerausforderungZeile).where(
                        HerausforderungZeile.woche == woche,
                        HerausforderungZeile.von.in_([an, einladung.von]),
                        HerausforderungZeile.angenommen_am.is_(None),
                    )
                )
            return True

    @staticmethod
    def _beide_ja(s, von: str, an: str) -> bool:
        return (
            s.execute(
                select(func.count())
                .select_from(RanglisteFreigabeZeile)
                .where(
                    RanglisteFreigabeZeile.user_id.in_([von, an]),
                    RanglisteFreigabeZeile.art == Freigabe.HERAUSFORDERUNG.value,
                    RanglisteFreigabeZeile.ja.is_(True),
                )
            ).scalar_one()
            == 2
        )

    @staticmethod
    def _laeuft(
        herausforderungen: List[Herausforderung], ich: str, ohne: Collection[str]
    ) -> bool:
        return any(
            h.angenommen_am is not None and h.gegenueber(ich) not in ohne
            for h in herausforderungen
        )

    @staticmethod
    def _sperren(s) -> None:
        s.execute(text("SELECT pg_advisory_xact_lock(:k)"), {"k": _SPERRE})

    # --- Loeschen --------------------------------------------------------------

    def loeschen_vor(self, grenze: datetime) -> int:
        """Herausforderungen der Wochen vor ``grenze`` loeschen (Loeschfristen)."""
        with self.db.get_session() as s:
            return s.execute(
                delete(HerausforderungZeile).where(
                    HerausforderungZeile.woche < grenze.date()
                )
            ).rowcount

    def anzahl(self) -> int:
        """Alle Herausforderungen (Tests und Wartung)."""
        with self.db.get_session() as s:
            return s.execute(
                select(func.count()).select_from(HerausforderungZeile)
            ).scalar_one()


_repository: Optional[MiteinanderRepository] = None


def get_miteinander_repository() -> MiteinanderRepository:
    global _repository
    if _repository is None:
        _repository = MiteinanderRepository()
    return _repository
