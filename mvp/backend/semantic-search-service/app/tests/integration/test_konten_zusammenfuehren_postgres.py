"""
Konten zusammenfuehren (services/wartung/konten_zusammenfuehren.py) gegen ein echtes
PostgreSQL, Qdrant im Speicher, der Realm als Attrappe.

Die Daten sind dieselben wie beim Loeschkommando (test_loeschkommando.py): eine Person
mit einer Spur in jeder Spalte, die eine Kennung traegt. Hier ist sie die Quelle. Nach
dem Zusammenfuehren steht ihre Kennung in keiner Text-Spalte mehr (Vollstaendigkeit:
eine Tabelle mit Kennung, die SPALTEN fehlt, faellt hier und beim Umstellen auf), und
jede Spur haengt am Ziel.
"""

import uuid
from datetime import datetime, timezone

import pytest
from qdrant_client import QdrantClient
from qdrant_client.models import Distance, PointStruct, VectorParams
from sqlalchemy import text

from domain.interfaces.konten_im_realm import KontoImRealm
from infrastructure.database.models import GeseheneNutzung, Satz, User
from repositories.art9_einwilligung_repository import Art9EinwilligungRepository
from services.wartung.konten_zusammenfuehren import (
    ART9_UNTERSCHIEDLICH,
    OFFENER_LOESCHANTRAG,
    OFFENER_LOESCHAUFTRAG,
    SAETZE_BLEIBEN,
    KontenZusammenfuehrenService,
)
from tests.integration.test_kennungen_umstellen_postgres import (
    JE_SPALTE_EINE,
    _kennung_irgendwo,
    _stimmen,
)
from tests.integration.test_loeschkommando import (  # noqa: F401 (Fixtures)
    ANDERE,
    PERSON,
    _satz,
    datenbank,
    einwuerfe,
    spuren,
)

pytestmark = pytest.mark.integration

ZIEL = "ziel-im-realm"
COLLECTION = "beitraege"


class Realm:
    def __init__(self):
        self.konten = {
            ZIEL: KontoImRealm(ZIEL, "privat@example.org", True, ()),
            PERSON: KontoImRealm(
                PERSON, "verein@example.org", True, ("netzbegruenung",)
            ),
        }
        self.stillgelegt = []

    def konto_finden(self, eingabe):
        for konto in self.konten.values():
            if eingabe in (konto.kennung, konto.email):
                return konto
        return None

    def verknuepfungen_umziehen(self, von, nach):
        return list(self.konten[von].identity_provider)

    def konto_stilllegen(self, kennung):
        self.stillgelegt.append(kennung)
        alt = self.konten[kennung]
        self.konten[kennung] = KontoImRealm(
            alt.kennung, alt.email, False, alt.identity_provider
        )


@pytest.fixture
def qdrant():
    client = QdrantClient(":memory:")
    client.create_collection(
        COLLECTION, vectors_config=VectorParams(size=2, distance=Distance.COSINE)
    )
    payload = {"original_author": PERSON, "last_modified_by": PERSON}
    client.upsert(COLLECTION, [PointStruct(id=1, vector=[1.0, 0.0], payload=payload)])
    return client


@pytest.fixture
def ohne_offene_loeschung(datenbank, spuren):
    """
    Die Spuren tragen einen offenen Loeschantrag und Loeschauftrag; beides verhindert
    das Zusammenfuehren. Der Auftrag wird erledigt (die Zeile behaelt die Kennung und
    zieht mit), der Antrag geht (ein erledigter traegt keine Kennung mehr).

    Ebenso der Art.-9-Stand: Die Spuren tragen eine Einwilligung und "ohne Einwilligung
    weiter", das Ziel nichts; das ist das Hindernis ART9_UNTERSCHIEDLICH (eigene Tests
    unten). Hier gehen beide Zeilen, beide Konten haben also nicht geantwortet.
    """
    with datenbank.engine.begin() as c:
        c.execute(text("DELETE FROM loeschantraege WHERE user_id = :k"), {"k": PERSON})
        for tabelle in ("art9_einwilligungen", "art9_ohne_einwilligung"):
            c.execute(text(f"DELETE FROM {tabelle} WHERE user_id = :k"), {"k": PERSON})
        c.execute(
            text("UPDATE loeschauftraege SET erledigt_am = now() WHERE user_id = :k"),
            {"k": PERSON},
        )


def _dienst(datenbank, qdrant, realm):
    return KontenZusammenfuehrenService(datenbank.engine, qdrant, COLLECTION, realm)


OHNE_ANTRAG = {
    k: v
    for k, v in JE_SPALTE_EINE.items()
    if k
    not in (
        "loeschantraege.user_id",
        "art9_einwilligungen.user_id",
        "art9_ohne_einwilligung.user_id",
    )
}


# Zieht mit um, steht aber in keinem Bericht an Admins (ADR 0008).
OFFENE_SPALTE = "offene_team_einladungen.konto_kennung"
ANGEZEIGT = {k: v for k, v in OHNE_ANTRAG.items() if k != OFFENE_SPALTE}


def _art9_einwilligung(datenbank, kennung, wortlaut, am, widerrufen_am=None):
    with datenbank.engine.begin() as c:
        c.execute(
            text(
                "INSERT INTO art9_einwilligungen"
                " (id, user_id, wortlaut, eingewilligt_am, widerrufen_am)"
                " VALUES (:id, :k, :w, :am, :weg)"
            ),
            {
                "id": uuid.uuid4(),
                "k": kennung,
                "w": wortlaut,
                "am": am,
                "weg": widerrufen_am,
            },
        )


def _tag(tag):
    return datetime(2026, 12, tag, 12, tzinfo=timezone.utc)


class TestZusammenfuehren:
    def test_offene_loeschung_verhindert(self, datenbank, spuren, qdrant):
        realm = Realm()
        ergebnis = _dienst(datenbank, qdrant, realm).zusammenfuehren(ZIEL, PERSON)

        # Die Spuren tragen dazu einen Art.-9-Stand, das Ziel keinen
        assert ergebnis.hindernisse == [
            OFFENER_LOESCHANTRAG,
            OFFENER_LOESCHAUFTRAG,
            ART9_UNTERSCHIEDLICH,
        ]
        lauf = _dienst(datenbank, qdrant, realm).zusammenfuehren(
            ZIEL, PERSON, ausfuehren=True
        )
        assert lauf.ausgefuehrt is False and lauf.hindernisse
        assert realm.stillgelegt == []
        assert _kennung_irgendwo(datenbank, ZIEL) == []

    def test_probelauf_zaehlt_und_aendert_nichts(
        self, datenbank, ohne_offene_loeschung, qdrant
    ):
        realm = Realm()
        ergebnis = _dienst(datenbank, qdrant, realm).zusammenfuehren(
            "privat@example.org", "verein@example.org"
        )

        assert OFFENE_SPALTE in OHNE_ANTRAG
        assert ergebnis.zeilen == ANGEZEIGT
        assert ergebnis.beitraege == 1
        assert ergebnis.kollisionen == {}
        assert realm.stillgelegt == []
        assert _kennung_irgendwo(datenbank, ZIEL) == []
        assert qdrant.retrieve(COLLECTION, [1])[0].payload["original_author"] == PERSON

    def test_alles_zieht_ans_ziel_und_die_quelle_ist_stillgelegt(
        self, datenbank, ohne_offene_loeschung, qdrant
    ):
        realm = Realm()
        ergebnis = _dienst(datenbank, qdrant, realm).zusammenfuehren(
            ZIEL, PERSON, ausfuehren=True
        )

        assert _kennung_irgendwo(datenbank, PERSON) == []
        assert sorted(_kennung_irgendwo(datenbank, ZIEL)) == sorted(OHNE_ANTRAG)
        payload = qdrant.retrieve(COLLECTION, [1])[0].payload
        assert payload["original_author"] == ZIEL
        assert payload["last_modified_by"] == ZIEL
        assert realm.stillgelegt == [PERSON]
        assert ergebnis.quelle_stillgelegt is True
        assert ergebnis.verknuepfungen_umziehen == ["netzbegruenung"]

        # Zweiter Lauf mit der stillgelegten Quelle: findet nichts mehr
        zweiter = _dienst(datenbank, qdrant, realm).zusammenfuehren(
            ZIEL, PERSON, ausfuehren=True
        )
        assert zweiter.zeilen == {} and zweiter.beitraege == 0
        assert realm.stillgelegt == [PERSON]

    def test_offene_einladung_zieht_um_und_steht_in_keinem_bericht(
        self, datenbank, ohne_offene_loeschung, qdrant
    ):
        with datenbank.engine.begin() as c:
            # Beide Konten zum selben Code: das waere eine Kollision
            c.execute(
                text(
                    "INSERT INTO offene_team_einladungen (konto_kennung, code,"
                    " gueltig_bis) SELECT :ziel, code, gueltig_bis"
                    " FROM offene_team_einladungen WHERE konto_kennung = :quelle"
                ),
                {"ziel": ZIEL, "quelle": PERSON},
            )

        dienst = _dienst(datenbank, qdrant, Realm())
        probe = dienst.zusammenfuehren(ZIEL, PERSON)
        lauf = dienst.zusammenfuehren(ZIEL, PERSON, ausfuehren=True)

        for ergebnis in (probe, lauf):
            assert OFFENE_SPALTE not in ergebnis.zeilen
            assert OFFENE_SPALTE not in ergebnis.kollisionen
        with datenbank.engine.connect() as c:
            kennungen = c.execute(
                text("SELECT konto_kennung FROM offene_team_einladungen")
            ).all()
        assert [k for (k,) in kennungen] == [ZIEL]

    def test_bei_doppelter_stimme_und_anzeigename_bleibt_das_ziel(
        self, datenbank, ohne_offene_loeschung, qdrant
    ):
        beitrag = uuid.uuid4()
        with datenbank.get_session() as s:
            s.add(User(user_id=ZIEL, anzeigename="Anna privat"))
            for kennung, art in ((PERSON, "like"), (ZIEL, "dislike")):
                s.execute(
                    text(
                        "INSERT INTO votes (user_id, content_id, vote_type)"
                        " VALUES (:k, :b, :art)"
                    ),
                    {"k": kennung, "b": beitrag, "art": art},
                )

        probe = _dienst(datenbank, qdrant, Realm()).zusammenfuehren(ZIEL, PERSON)
        assert probe.kollisionen == {"users.user_id": 1, "votes.user_id": 1}
        assert probe.ziel.anzeigename == "Anna privat"

        _dienst(datenbank, qdrant, Realm()).zusammenfuehren(
            ZIEL, PERSON, ausfuehren=True
        )

        with datenbank.get_session() as s:
            assert s.get(User, ZIEL).anzeigename == "Anna privat"
            assert s.get(User, PERSON) is None
        stimmen = _stimmen(datenbank, ZIEL)
        assert (beitrag, "dislike") in stimmen
        assert (beitrag, "like") not in stimmen

    def test_satz_beider_am_selben_einwurf_bleibt_unter_der_quelle(
        self, datenbank, ohne_offene_loeschung, einwuerfe, qdrant
    ):
        with datenbank.get_session() as s:
            _satz(s, einwuerfe.fremd, ZIEL, "Schon im anderen Konto geschrieben")

        ergebnis = _dienst(datenbank, qdrant, Realm()).zusammenfuehren(
            ZIEL, PERSON, ausfuehren=True
        )

        assert ergebnis.saetze_bleiben == 1
        assert SAETZE_BLEIBEN in ergebnis.hinweise
        assert ergebnis.kollisionen["raw_input_drafts.user_id"] == 1
        with datenbank.get_session() as s:
            saetze = s.query(Satz).filter_by(raw_input_id=einwuerfe.fremd)
            assert {d.user_id for d in saetze} == {PERSON, ZIEL, ANDERE}
            # Der stehen gebliebene Satz behaelt seinen Anzeigenamen, das Ziel
            # bekommt eine Kopie, weil es noch keinen hatte
            name = s.get(User, PERSON).anzeigename
            assert s.get(User, ZIEL).anzeigename == name

    def test_einwilligungen_beider_bleiben_als_verlauf(
        self, datenbank, ohne_offene_loeschung, qdrant
    ):
        """Kein eindeutiger Schluessel: beide Antworten bleiben, die juengste gilt."""
        with datenbank.engine.begin() as c:
            c.execute(
                text(
                    "INSERT INTO punkte_einwilligung"
                    " (id, user_id, eingewilligt, wortlaut, beantwortet_am)"
                    " VALUES (:id, :k, false, 'w', :am)"
                ),
                {"id": uuid.uuid4(), "k": ZIEL, "am": datetime.now(timezone.utc)},
            )

        _dienst(datenbank, qdrant, Realm()).zusammenfuehren(
            ZIEL, PERSON, ausfuehren=True
        )

        with datenbank.engine.connect() as c:
            anzahl = c.execute(
                text("SELECT count(*) FROM punkte_einwilligung WHERE user_id = :k"),
                {"k": ZIEL},
            ).scalar_one()
        assert anzahl == 2


class TestArt9:
    """
    Es gilt die Art.-9-Zeile mit dem juengsten ``eingewilligt_am``; ein Widerruf setzt
    ``widerrufen_am`` an einer alten. Zusammengefuehrt wird nur bei gleichem Stand.
    """

    def test_widerruf_geht_nicht_verloren(
        self, datenbank, ohne_offene_loeschung, qdrant
    ):
        """
        A willigt am 01.12. ein und widerruft am 10.12., B willigt am 05.12. ein. Ohne
        Hindernis gaelte danach Bs Einwilligung vom 05.12. auch fuer A.
        """
        _art9_einwilligung(datenbank, ZIEL, "2026-11-05", _tag(1), _tag(10))
        _art9_einwilligung(datenbank, PERSON, "2026-11-05", _tag(5))
        realm = Realm()

        probe = _dienst(datenbank, qdrant, realm).zusammenfuehren(ZIEL, PERSON)
        lauf = _dienst(datenbank, qdrant, realm).zusammenfuehren(
            ZIEL, PERSON, ausfuehren=True
        )

        assert probe.hindernisse == [ART9_UNTERSCHIEDLICH]
        assert lauf.ausgefuehrt is False
        assert lauf.hindernisse == [ART9_UNTERSCHIEDLICH]
        assert realm.stillgelegt == []
        repository = Art9EinwilligungRepository(datenbank)
        assert repository.lesen(ZIEL).gilt is False
        assert repository.lesen(PERSON).gilt is True

    def test_ohne_einwilligung_gegen_einwilligung(
        self, datenbank, ohne_offene_loeschung, qdrant
    ):
        Art9EinwilligungRepository(datenbank).ohne_merken(ZIEL, "2026-11-05")
        _art9_einwilligung(datenbank, PERSON, "2026-11-05", _tag(5))

        lauf = _dienst(datenbank, qdrant, Realm()).zusammenfuehren(
            ZIEL, PERSON, ausfuehren=True
        )

        assert lauf.hindernisse == [ART9_UNTERSCHIEDLICH]
        with datenbank.engine.connect() as c:
            assert (
                c.execute(
                    text(
                        "SELECT count(*) FROM art9_ohne_einwilligung WHERE user_id = :k"
                    ),
                    {"k": ZIEL},
                ).scalar_one()
                == 1
            )

    def test_gleicher_stand_zieht_als_verlauf_um(
        self, datenbank, ohne_offene_loeschung, qdrant
    ):
        _art9_einwilligung(datenbank, ZIEL, "2026-11-05", _tag(1))
        _art9_einwilligung(datenbank, PERSON, "2026-11-05", _tag(5))

        lauf = _dienst(datenbank, qdrant, Realm()).zusammenfuehren(
            ZIEL, PERSON, ausfuehren=True
        )

        assert lauf.ausgefuehrt is True
        repository = Art9EinwilligungRepository(datenbank)
        assert repository.lesen(ZIEL).gilt is True
        assert repository.lesen(PERSON) is None

    def test_zweiter_lauf_nach_abbruch_hinter_dem_art9_umzug_geht_durch(
        self, datenbank, ohne_offene_loeschung, qdrant
    ):
        """
        Jura 16.12.2026, Punkt A: Der erste Lauf zieht die Art.-9-Zeilen ans Ziel und
        bricht danach ab (Qdrant, etwa ein 502). Die Quelle ist dann stillgelegt und ohne
        Stand, das Ziel hat ihn. Das ist kein Hindernis: Der zweite Lauf geht durch.
        """
        from unittest.mock import patch

        from services.wartung import konten_zusammenfuehren as modul

        _art9_einwilligung(datenbank, ZIEL, "2026-11-05", _tag(1))
        _art9_einwilligung(datenbank, PERSON, "2026-11-05", _tag(5))
        realm = Realm()
        echt = modul.qdrant_umschreiben

        with patch.object(modul, "qdrant_umschreiben", side_effect=RuntimeError("502")):
            erster = _dienst(datenbank, qdrant, realm).zusammenfuehren(
                ZIEL, PERSON, ausfuehren=True
            )
        assert erster.nach_stilllegen_gescheitert is True
        repository = Art9EinwilligungRepository(datenbank)
        assert repository.lesen(PERSON) is None
        assert qdrant.retrieve(COLLECTION, [1])[0].payload["original_author"] == PERSON

        probe = _dienst(datenbank, qdrant, realm).zusammenfuehren(ZIEL, PERSON)
        with patch.object(modul, "qdrant_umschreiben", side_effect=echt):
            zweiter = _dienst(datenbank, qdrant, realm).zusammenfuehren(
                ZIEL, PERSON, ausfuehren=True
            )

        assert probe.hindernisse == []
        assert zweiter.hindernisse == []
        assert zweiter.ausgefuehrt is True
        assert qdrant.retrieve(COLLECTION, [1])[0].payload["original_author"] == ZIEL
        assert repository.lesen(ZIEL).gilt is True

    def test_aktive_quelle_ohne_stand_gegen_ziel_mit_stand_bleibt_hindernis(
        self, datenbank, ohne_offene_loeschung, qdrant
    ):
        _art9_einwilligung(datenbank, ZIEL, "2026-11-05", _tag(1))

        probe = _dienst(datenbank, qdrant, Realm()).zusammenfuehren(ZIEL, PERSON)

        assert probe.hindernisse == [ART9_UNTERSCHIEDLICH]

    def test_stillgelegte_quelle_mit_eigenem_abweichendem_stand_bleibt_hindernis(
        self, datenbank, ohne_offene_loeschung, qdrant
    ):
        """
        Review zu #1081: Nur eine stillgelegte Quelle OHNE eigenen Stand ist kein
        Hindernis mehr. Hat sie einen eigenen, abweichenden (hier ein Widerruf), bleibt
        es eines, sonst ginge der Widerruf verloren.
        """
        _art9_einwilligung(datenbank, ZIEL, "2026-11-05", _tag(1))
        _art9_einwilligung(datenbank, PERSON, "2026-11-05", _tag(2), _tag(3))
        realm = Realm()
        realm.konto_stilllegen(PERSON)

        probe = _dienst(datenbank, qdrant, realm).zusammenfuehren(ZIEL, PERSON)

        assert probe.hindernisse == [ART9_UNTERSCHIEDLICH]


class TestGeseheneNutzung:
    def test_staende_werden_zusammengezaehlt(
        self, datenbank, ohne_offene_loeschung, qdrant
    ):
        """Die Spuren tragen fuer die Quelle Nutzung 3, sonst nichts."""
        with datenbank.get_session() as s:
            s.add(GeseheneNutzung(user_id=ZIEL, nutzung=5, einwuerfe=40, echo=2))

        probe = _dienst(datenbank, qdrant, Realm()).zusammenfuehren(ZIEL, PERSON)
        assert probe.kollisionen == {"gesehene_nutzung.user_id": 1}
        _dienst(datenbank, qdrant, Realm()).zusammenfuehren(
            ZIEL, PERSON, ausfuehren=True
        )

        with datenbank.get_session() as s:
            stand = s.get(GeseheneNutzung, ZIEL)
            assert (stand.nutzung, stand.einwuerfe, stand.echo, stand.danke) == (
                8,
                40,
                2,
                None,
            )
            assert s.get(GeseheneNutzung, PERSON) is None
