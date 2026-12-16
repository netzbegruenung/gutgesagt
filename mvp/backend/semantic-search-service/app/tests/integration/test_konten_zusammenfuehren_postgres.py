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
from infrastructure.database.models import Satz, User
from services.wartung.konten_zusammenfuehren import (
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
    """
    with datenbank.engine.begin() as c:
        c.execute(text("DELETE FROM loeschantraege WHERE user_id = :k"), {"k": PERSON})
        c.execute(
            text("UPDATE loeschauftraege SET erledigt_am = now() WHERE user_id = :k"),
            {"k": PERSON},
        )


def _dienst(datenbank, qdrant, realm):
    return KontenZusammenfuehrenService(datenbank.engine, qdrant, COLLECTION, realm)


OHNE_ANTRAG = {k: v for k, v in JE_SPALTE_EINE.items() if k != "loeschantraege.user_id"}


class TestZusammenfuehren:
    def test_offene_loeschung_verhindert(self, datenbank, spuren, qdrant):
        realm = Realm()
        ergebnis = _dienst(datenbank, qdrant, realm).zusammenfuehren(ZIEL, PERSON)

        assert ergebnis.hindernisse == [OFFENER_LOESCHANTRAG, OFFENER_LOESCHAUFTRAG]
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

        assert ergebnis.zeilen == OHNE_ANTRAG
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
