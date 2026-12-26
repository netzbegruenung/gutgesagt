"""
Konten zusammenfuehren (GLOSSARY.md "Konten zusammenfuehren"): Hat eine Person zwei
Konten im Realm, etwa eines aus einer Einladung und eines ueber die Netzbegruenung,
zieht ein Admin auf ihren Wunsch alles von der Quelle ins Ziel. Ablauf und Regeln:
docs/KEYCLOAK_REALM.md, "Konten zusammenfuehren".

Umgeschrieben wird ueber denselben Weg wie beim Umstellen der Kennungen
(services/wartung/kennungen_umstellen.py, ``postgres_umschreiben`` und
``qdrant_umschreiben``) mit der Zuordnung Quelle -> Ziel: dieselbe Spaltenliste
``SPALTEN``, dieselben Kollisionsregeln. Wo beide eine Zeile mit demselben Schluessel
haben (Stimme am selben Beitrag, Merkliste, Anzeigename, Team), bleibt die des Ziels.
Ein Satz der Quelle an einem Einwurf, an dem das Ziel schon einen hat, bleibt unter der
Quelle stehen (Index (raw_input_id, user_id)). Der Stand "gesehene Nutzung" wird
zusammengezaehlt (kennungen_umstellen.py). Einwilligungen und Zustimmungen sind ein
Verlauf je Person; nach dem Zusammenfuehren gilt die juengste Antwort aus beiden.

Die Art.-9-Einwilligung ist davon ausgenommen: Ein Widerruf setzt ``widerrufen_am`` an
der alten Zeile, und es gilt die Zeile mit dem juengsten ``eingewilligt_am``. Eine
spaetere Einwilligung im anderen Konto hoebe den Widerruf sonst auf, und ein "ohne
Einwilligung weiter" stuende neben einer Einwilligung. Ist der wirksame Art.-9-Stand der
beiden verschieden, ist das ein Hindernis: Die Person entscheidet erst in einem Konto neu.

Danach ist die Quelle im Realm deaktiviert, ihre Sitzungen im Realm sind beendet, und ihre
Verknuepfungen mit Identity Providern haengen am Ziel, soweit das Ziel mit demselben
Provider nicht schon verknuepft ist. Geloescht wird sie nicht (Loeschkonzept,
"Konten zusammenfuehren"). Das Anmelde-Cookie der App gilt weiter: Das BFF fragt Keycloak
nicht, es lehnt die Kennung erst ab, wenn sie in ``geloeschte-konten.txt`` steht.

Ohne ausfuehren=True nur ein Probelauf: zaehlt je Tabelle und Spalte und in Qdrant,
nennt Kollisionen, aendert nichts. Wiederholbar: Ein zweiter Lauf mit derselben,
schon deaktivierten Quelle holt nach, was seitdem noch unter ihr entstand.
"""

from dataclasses import dataclass, field
from typing import Dict, Iterable, List, Optional, Tuple

from qdrant_client import QdrantClient
from sqlalchemy import text
from sqlalchemy.engine import Connection, Engine

from core.logging import get_logger, log_pseudonym
from domain.interfaces.konten_im_realm import IKontenZusammenfuehren, KontoImRealm
from services.wartung.kennungen_umstellen import (
    postgres_umschreiben,
    qdrant_umschreiben,
    zuordnung_pruefen,
)

logger = get_logger(__name__)

# Gruende, aus denen nicht zusammengefuehrt wird (Probelauf und Lauf nennen sie, der
# Lauf schreibt dann nichts). Die Werte liest das Frontend.
GLEICHES_KONTO = "gleiches_konto"
ZIEL_INAKTIV = "ziel_inaktiv"
KEINE_PERSON = "keine_person"
# Ein offener Loeschantrag oder Loeschauftrag an einem der beiden: erst klaeren. Er
# zoege sonst mit um und loeschte spaeter das ganze Ziel.
OFFENER_LOESCHANTRAG = "offener_loeschantrag"
OFFENER_LOESCHAUFTRAG = "offener_loeschauftrag"
# Der wirksame Art.-9-Stand (``_art9_stand``) der beiden ist verschieden: Die Person muss
# erst in einem Konto neu entscheiden (Widerruf, Einwilligung, "ohne Einwilligung weiter").
ART9_UNTERSCHIEDLICH = "art9_unterschiedlich"

# Hinweise, die nichts verhindern
QUELLE_SCHON_STILLGELEGT = "quelle_schon_stillgelegt"
QUELLE_ADMIN = "quelle_admin"
QUELLE_STARTKONTO = "quelle_startkonto"
SAETZE_BLEIBEN = "saetze_bleiben"
VERKNUEPFUNG_BLEIBT = "verknuepfung_bleibt"


class KontoNichtGefunden(Exception):
    pass


class ZielNichtGefunden(KontoNichtGefunden):
    pass


class QuelleNichtGefunden(KontoNichtGefunden):
    pass


@dataclass
class Konto:
    kennung: str
    email: Optional[str]
    aktiv: bool
    identity_provider: List[str]
    anzeigename: Optional[str] = None


# Zieht mit um, steht aber in keinem Bericht an Admins: Eine offene Team-Einladung sieht
# im Admin-Bereich niemand (ADR 0008).
NICHT_ANGEZEIGT = frozenset({"offene_team_einladungen"})


def _fuer_admins(je_spalte: Dict[str, int]) -> Dict[str, int]:
    return {
        k: v for k, v in je_spalte.items() if k.split(".")[0] not in NICHT_ANGEZEIGT
    }


@dataclass
class Zusammenfuehrung:
    ausgefuehrt: bool
    ziel: Konto
    quelle: Konto
    # "tabelle.spalte" -> Zeilen der Quelle (umgeschrieben oder wegen Kollision
    # verworfen), nur Werte ueber null
    zeilen: Dict[str, int]
    # "tabelle.spalte" -> Zeilen der Quelle, die mit einer des Ziels zusammenstossen
    kollisionen: Dict[str, int]
    # Saetze, die unter der Quelle stehen bleiben (Satz des Ziels am selben Einwurf)
    saetze_bleiben: int
    # Beitraege in Qdrant mit der Kennung der Quelle
    beitraege: int
    hindernisse: List[str] = field(default_factory=list)
    hinweise: List[str] = field(default_factory=list)
    # Identity Provider, deren Verknuepfung ans Ziel zieht (Probelauf) bzw. zog
    verknuepfungen_umziehen: List[str] = field(default_factory=list)
    # Die Quelle ist im Realm deaktiviert (nach dem Lauf)
    quelle_stillgelegt: bool = False
    # PostgreSQL oder Qdrant scheiterten, nachdem die Quelle deaktiviert war: Unter ihr
    # meldet sich niemand mehr an, ihre Daten stehen aber (ganz oder zum Teil) noch unter
    # ihr. Ein zweiter Lauf holt das nach. ausgefuehrt ist dann False.
    nach_stilllegen_gescheitert: bool = False


# Wirksamer Art.-9-Stand einer Kennung: die juengste Einwilligung (wie
# Art9EinwilligungRepository._juengste) als ("eingewilligt", Wortlaut) oder ("widerrufen",),
# ohne Zeile None; dazu der Wortlaut von "ohne Einwilligung weiter" oder None.
Art9Stand = Tuple[Optional[Tuple[str, ...]], Optional[str]]


def _art9_stand(verbindung: Connection, kennung: str) -> Art9Stand:
    juengste = verbindung.execute(
        text(
            "SELECT wortlaut, widerrufen_am FROM art9_einwilligungen"
            " WHERE user_id = :k ORDER BY eingewilligt_am DESC LIMIT 1"
        ),
        {"k": kennung},
    ).first()
    if juengste is None:
        einwilligung = None
    elif juengste.widerrufen_am is not None:
        einwilligung = ("widerrufen",)
    else:
        einwilligung = ("eingewilligt", juengste.wortlaut)
    ohne = verbindung.execute(
        text("SELECT wortlaut FROM art9_ohne_einwilligung WHERE user_id = :k"),
        {"k": kennung},
    ).scalar_one_or_none()
    return einwilligung, ohne


# Kein Art.-9-Stand: weder eine Einwilligung noch "ohne Einwilligung weiter".
OHNE_ART9_STAND: Art9Stand = (None, None)


def _art9_verschieden(
    verbindung: Connection, ziel: KontoImRealm, quelle: KontoImRealm
) -> bool:
    """
    Ob die Art.-9-Staende ein Hindernis sind: nur, wenn die Quelle noch aktiv ist oder
    selbst einen Stand hat, und die Staende verschieden sind. Nach einem abgebrochenen
    ersten Lauf (etwa 502 nach dem Umzug der Art.-9-Zeilen) ist die Quelle deaktiviert
    und ohne Stand, das Ziel hat ihn; ein zweiter Lauf muss dann durchgehen (Jura
    16.12.2026, Punkt A).
    """
    stand_quelle = _art9_stand(verbindung, quelle.kennung)
    if not quelle.aktiv and stand_quelle == OHNE_ART9_STAND:
        return False
    return _art9_stand(verbindung, ziel.kennung) != stand_quelle


def _konto(realm_konto: KontoImRealm, anzeigename: Optional[str]) -> Konto:
    return Konto(
        kennung=realm_konto.kennung,
        email=realm_konto.email,
        aktiv=realm_konto.aktiv,
        identity_provider=list(realm_konto.identity_provider),
        anzeigename=anzeigename,
    )


class KontenZusammenfuehrenService:
    def __init__(
        self,
        engine: Engine,
        qdrant: QdrantClient,
        collection: str,
        realm: IKontenZusammenfuehren,
        admins: Iterable[str] = (),
        startkonten: Iterable[str] = (),
    ):
        self._engine = engine
        self._qdrant = qdrant
        self._collection = collection
        self._realm = realm
        self._admins = set(admins)
        self._startkonten = set(startkonten)

    def zusammenfuehren(
        self, ziel: str, quelle: str, ausfuehren: bool = False
    ) -> Zusammenfuehrung:
        """
        ``ziel`` und ``quelle``: Mail-Adresse oder Kennung. Ausfuehren schreibt nur ohne
        Hindernis (sonst kommt das Ergebnis mit ``hindernisse`` und ausgefuehrt=False
        zurueck, und nichts ist geschrieben) und in dieser Reihenfolge: erst die
        Quelle im Realm stilllegen, damit unter ihr keine neue Anmeldung entsteht, dann
        PostgreSQL, dann Qdrant. Bricht ein Schritt ab, holt ein zweiter Lauf den Rest
        nach (die stillgelegte Quelle ist dann ein Hinweis, kein Hindernis). Scheitern
        PostgreSQL oder Qdrant, nachdem die Quelle deaktiviert ist, kommt das Ergebnis mit
        ``nach_stilllegen_gescheitert`` zurueck (PostgreSQL rollt dabei ganz zurueck).
        """
        ziel_realm = self._realm.konto_finden(ziel)
        if ziel_realm is None:
            raise ZielNichtGefunden()
        quelle_realm = self._realm.konto_finden(quelle)
        if quelle_realm is None:
            raise QuelleNichtGefunden()

        a, b = ziel_realm.kennung, quelle_realm.kennung
        namen = self._anzeigenamen([a, b])
        ergebnis_ziel = _konto(ziel_realm, namen.get(a))
        ergebnis_quelle = _konto(quelle_realm, namen.get(b))
        hindernisse = self._hindernisse(ziel_realm, quelle_realm)
        hinweise = self._hinweise(quelle_realm)
        verknuepfungen = [
            p
            for p in quelle_realm.identity_provider
            if p not in ziel_realm.identity_provider
        ]
        if len(verknuepfungen) < len(quelle_realm.identity_provider):
            hinweise.append(VERKNUEPFUNG_BLEIBT)

        if hindernisse:
            return Zusammenfuehrung(
                ausgefuehrt=False,
                ziel=ergebnis_ziel,
                quelle=ergebnis_quelle,
                zeilen={},
                kollisionen={},
                saetze_bleiben=0,
                beitraege=0,
                hindernisse=hindernisse,
                hinweise=hinweise,
                verknuepfungen_umziehen=verknuepfungen,
            )

        stillgelegt = not quelle_realm.aktiv
        if ausfuehren:
            verknuepfungen = self._realm.verknuepfungen_umziehen(b, a)
            if quelle_realm.aktiv:
                self._realm.konto_stilllegen(b)
            stillgelegt = True

        zuordnung = {b: a}
        try:
            with self._engine.connect() as verbindung:
                bericht = postgres_umschreiben(verbindung, zuordnung, ausfuehren)
            beitraege = qdrant_umschreiben(
                self._qdrant, self._collection, zuordnung, ausfuehren
            )
        except Exception as fehler:
            if not ausfuehren:
                raise
            # Ohne Text der Ausnahme: Er koennte eine Adresse nennen.
            logger.error(
                "Konten zusammenfuehren nach dem Stilllegen der Quelle"
                f" {log_pseudonym(b)} gescheitert: {type(fehler).__name__}"
            )
            return Zusammenfuehrung(
                ausgefuehrt=False,
                ziel=ergebnis_ziel,
                quelle=ergebnis_quelle,
                zeilen={},
                kollisionen={},
                saetze_bleiben=0,
                beitraege=0,
                hinweise=hinweise,
                verknuepfungen_umziehen=verknuepfungen,
                quelle_stillgelegt=True,
                nach_stilllegen_gescheitert=True,
            )
        if bericht.stehen_geblieben:
            hinweise.append(SAETZE_BLEIBEN)
        return Zusammenfuehrung(
            ausgefuehrt=ausfuehren,
            ziel=ergebnis_ziel,
            quelle=ergebnis_quelle,
            zeilen=_fuer_admins({k: v for k, v in bericht.geaendert.items() if v}),
            kollisionen=_fuer_admins(bericht.kollisionen),
            saetze_bleiben=bericht.stehen_geblieben,
            beitraege=beitraege,
            hinweise=hinweise,
            verknuepfungen_umziehen=verknuepfungen,
            quelle_stillgelegt=stillgelegt,
        )

    def _hindernisse(self, ziel: KontoImRealm, quelle: KontoImRealm) -> List[str]:
        if ziel.kennung == quelle.kennung:
            return [GLEICHES_KONTO]
        gruende: List[str] = []
        try:
            zuordnung_pruefen({quelle.kennung: ziel.kennung})
        except ValueError:
            gruende.append(KEINE_PERSON)
        if not ziel.aktiv:
            gruende.append(ZIEL_INAKTIV)
        kennungen = {"a": ziel.kennung, "b": quelle.kennung}
        with self._engine.connect() as verbindung:
            # Ein erledigter Antrag traegt keine Kennung mehr (Loeschkonzept).
            if verbindung.execute(
                text(
                    "SELECT EXISTS (SELECT 1 FROM loeschantraege"
                    " WHERE user_id IN (:a, :b))"
                ),
                kennungen,
            ).scalar_one():
                gruende.append(OFFENER_LOESCHANTRAG)
            if verbindung.execute(
                text(
                    "SELECT EXISTS (SELECT 1 FROM loeschauftraege"
                    " WHERE user_id IN (:a, :b) AND erledigt_am IS NULL)"
                ),
                kennungen,
            ).scalar_one():
                gruende.append(OFFENER_LOESCHAUFTRAG)
            if _art9_verschieden(verbindung, ziel, quelle):
                gruende.append(ART9_UNTERSCHIEDLICH)
        return gruende

    def _hinweise(self, quelle: KontoImRealm) -> List[str]:
        hinweise: List[str] = []
        if not quelle.aktiv:
            hinweise.append(QUELLE_SCHON_STILLGELEGT)
        if quelle.kennung in self._admins:
            hinweise.append(QUELLE_ADMIN)
        if quelle.kennung in self._startkonten:
            hinweise.append(QUELLE_STARTKONTO)
        return hinweise

    def _anzeigenamen(self, kennungen: List[str]) -> Dict[str, str]:
        with self._engine.connect() as verbindung:
            zeilen = verbindung.execute(
                text(
                    "SELECT user_id, anzeigename FROM users"
                    " WHERE user_id IN (:a, :b) AND anzeigename IS NOT NULL"
                ),
                {"a": kennungen[0], "b": kennungen[1]},
            ).all()
        return {k: n for k, n in zeilen}
