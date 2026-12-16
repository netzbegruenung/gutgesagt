"""
Konten zusammenfuehren, Ablauf (services/wartung/konten_zusammenfuehren.py): Konten
finden, Hindernisse und Hinweise, Reihenfolge beim Ausfuehren. Das Umschreiben selbst
(postgres_umschreiben, qdrant_umschreiben) ist hier eine Attrappe; gegen ein echtes
PostgreSQL: tests/integration/test_konten_zusammenfuehren_postgres.py. Die Tabellen fuer
Hindernisse und Anzeigenamen liegen in SQLite im Speicher.
"""

import logging

import pytest
from sqlalchemy import create_engine, text

from domain.interfaces.konten_im_realm import KontoImRealm
from services.wartung import konten_zusammenfuehren as modul
from services.wartung.kennungen_umstellen import PostgresBericht
from services.wartung.konten_zusammenfuehren import (
    ART9_UNTERSCHIEDLICH,
    GLEICHES_KONTO,
    OFFENER_LOESCHANTRAG,
    OFFENER_LOESCHAUFTRAG,
    QUELLE_ADMIN,
    QUELLE_SCHON_STILLGELEGT,
    QUELLE_STARTKONTO,
    SAETZE_BLEIBEN,
    VERKNUEPFUNG_BLEIBT,
    ZIEL_INAKTIV,
    KontenZusammenfuehrenService,
    QuelleNichtGefunden,
    ZielNichtGefunden,
)

pytestmark = pytest.mark.unit

ZIEL = KontoImRealm("ziel-1", "privat@example.org", True, ())
QUELLE = KontoImRealm("quelle-2", "verein@example.org", True, ("netzbegruenung",))


class Realm:
    def __init__(self, *konten):
        self.konten = {k.kennung: k for k in konten}
        self.schritte = []

    def konto_finden(self, eingabe):
        for konto in self.konten.values():
            if eingabe in (konto.kennung, konto.email):
                return konto
        return None

    def verknuepfungen_umziehen(self, von, nach):
        self.schritte.append(("umziehen", von, nach))
        return [
            p
            for p in self.konten[von].identity_provider
            if p not in self.konten[nach].identity_provider
        ]

    def konto_stilllegen(self, kennung):
        self.schritte.append(("stilllegen", kennung))


@pytest.fixture
def engine():
    engine = create_engine("sqlite://")
    with engine.begin() as c:
        c.execute(text("CREATE TABLE users (user_id TEXT, anzeigename TEXT)"))
        c.execute(text("CREATE TABLE loeschantraege (user_id TEXT)"))
        c.execute(text("CREATE TABLE loeschauftraege (user_id TEXT, erledigt_am TEXT)"))
        c.execute(
            text(
                "CREATE TABLE art9_einwilligungen (user_id TEXT, wortlaut TEXT,"
                " eingewilligt_am TEXT, widerrufen_am TEXT)"
            )
        )
        c.execute(
            text("CREATE TABLE art9_ohne_einwilligung (user_id TEXT, wortlaut TEXT)")
        )
        c.execute(text("INSERT INTO users VALUES ('ziel-1', 'Anna B.')"))
    return engine


@pytest.fixture
def umschreiben(monkeypatch):
    aufrufe = []

    def postgres(verbindung, zuordnung, ausfuehren=False):
        aufrufe.append(("postgres", dict(zuordnung), ausfuehren))
        return PostgresBericht(
            geaendert={"votes.user_id": 2, "merkliste.user_id": 0},
            stehen_geblieben=0,
            kollisionen={"votes.user_id": 1},
        )

    def qdrant(client, collection, zuordnung, ausfuehren=False):
        aufrufe.append(("qdrant", dict(zuordnung), ausfuehren))
        return 4

    monkeypatch.setattr(modul, "postgres_umschreiben", postgres)
    monkeypatch.setattr(modul, "qdrant_umschreiben", qdrant)
    return aufrufe


def _dienst(engine, realm, **kwargs):
    return KontenZusammenfuehrenService(engine, None, "beitraege", realm, **kwargs)


class TestProbelauf:
    def test_zaehlt_und_aendert_nichts(self, engine, umschreiben):
        realm = Realm(ZIEL, QUELLE)

        ergebnis = _dienst(engine, realm).zusammenfuehren(
            "privat@example.org", "verein@example.org"
        )

        assert ergebnis.ausgefuehrt is False
        assert umschreiben == [
            ("postgres", {"quelle-2": "ziel-1"}, False),
            ("qdrant", {"quelle-2": "ziel-1"}, False),
        ]
        assert realm.schritte == []
        # Nur Zeilen ueber null
        assert ergebnis.zeilen == {"votes.user_id": 2}
        assert ergebnis.kollisionen == {"votes.user_id": 1}
        assert ergebnis.beitraege == 4
        assert ergebnis.ziel.anzeigename == "Anna B."
        assert ergebnis.verknuepfungen_umziehen == ["netzbegruenung"]
        assert ergebnis.hindernisse == []
        assert ergebnis.quelle_stillgelegt is False

    @pytest.mark.parametrize(
        "welches, fehler",
        [("ziel", ZielNichtGefunden), ("quelle", QuelleNichtGefunden)],
    )
    def test_unbekanntes_konto(self, engine, umschreiben, welches, fehler):
        realm = Realm(ZIEL, QUELLE)
        eingaben = {"ziel": "ziel-1", "quelle": "quelle-2", welches: "weg@example.org"}
        with pytest.raises(fehler):
            _dienst(engine, realm).zusammenfuehren(**eingaben)

    def test_gleiches_konto(self, engine, umschreiben):
        ergebnis = _dienst(engine, Realm(ZIEL)).zusammenfuehren("ziel-1", "ziel-1")
        assert ergebnis.hindernisse == [GLEICHES_KONTO]
        assert umschreiben == []

    def test_inaktives_ziel(self, engine, umschreiben):
        ziel = KontoImRealm("ziel-1", "privat@example.org", False, ())
        ergebnis = _dienst(engine, Realm(ziel, QUELLE)).zusammenfuehren(
            "ziel-1", "quelle-2"
        )
        assert ergebnis.hindernisse == [ZIEL_INAKTIV]

    @pytest.mark.parametrize("wer", ["ziel-1", "quelle-2"])
    def test_offener_loeschantrag_und_auftrag(self, engine, umschreiben, wer):
        with engine.begin() as c:
            c.execute(text("INSERT INTO loeschantraege VALUES (:k)"), {"k": wer})
            c.execute(text("INSERT INTO loeschauftraege VALUES (:k, NULL)"), {"k": wer})
            # Erledigt und ohne Kennung: kein Hindernis
            c.execute(text("INSERT INTO loeschantraege VALUES (NULL)"))
        ergebnis = _dienst(engine, Realm(ZIEL, QUELLE)).zusammenfuehren(
            "ziel-1", "quelle-2"
        )
        assert ergebnis.hindernisse == [OFFENER_LOESCHANTRAG, OFFENER_LOESCHAUFTRAG]

    def test_erledigter_loeschauftrag_ist_kein_hindernis(self, engine, umschreiben):
        with engine.begin() as c:
            c.execute(
                text("INSERT INTO loeschauftraege VALUES ('quelle-2', '2026-12-01')")
            )
        ergebnis = _dienst(engine, Realm(ZIEL, QUELLE)).zusammenfuehren(
            "ziel-1", "quelle-2"
        )
        assert ergebnis.hindernisse == []

    @pytest.mark.parametrize(
        "einwilligungen, ohne, hindernis",
        [
            # Keiner hat geantwortet
            ([], [], False),
            # Beide eingewilligt, derselbe Wortlaut
            (
                [
                    ("ziel-1", "w1", "2026-12-01", None),
                    ("quelle-2", "w1", "2026-12-05", None),
                ],
                [],
                False,
            ),
            # Beide widerrufen: bleibt widerrufen
            (
                [
                    ("ziel-1", "w1", "2026-12-01", "2026-12-02"),
                    ("quelle-2", "w1", "2026-12-05", "2026-12-06"),
                ],
                [],
                False,
            ),
            # Widerrufen und spaeter erneut eingewilligt gegen eingewilligt
            (
                [
                    ("ziel-1", "w1", "2026-11-01", "2026-11-02"),
                    ("ziel-1", "w1", "2026-12-01", None),
                    ("quelle-2", "w1", "2026-12-05", None),
                ],
                [],
                False,
            ),
            # Widerruf am 10.12. an der Einwilligung vom 01.12. gegen eine vom 05.12.
            (
                [
                    ("ziel-1", "w1", "2026-12-01", "2026-12-10"),
                    ("quelle-2", "w1", "2026-12-05", None),
                ],
                [],
                True,
            ),
            # Eingewilligt gegen gar nicht geantwortet
            ([("quelle-2", "w1", "2026-12-05", None)], [], True),
            # Verschiedene Wortlaute
            (
                [
                    ("ziel-1", "w1", "2026-12-01", None),
                    ("quelle-2", "w2", "2026-12-05", None),
                ],
                [],
                True,
            ),
            # "Ohne Einwilligung weiter" gegen eingewilligt
            ([("quelle-2", "w1", "2026-12-05", None)], [("ziel-1", "w1")], True),
            # Beide "ohne", derselbe Wortlaut
            ([], [("ziel-1", "w1"), ("quelle-2", "w1")], False),
        ],
    )
    def test_art9_stand_verschieden(
        self, engine, umschreiben, einwilligungen, ohne, hindernis
    ):
        with engine.begin() as c:
            for zeile in einwilligungen:
                c.execute(
                    text("INSERT INTO art9_einwilligungen VALUES (:k, :w, :am, :weg)"),
                    dict(zip(("k", "w", "am", "weg"), zeile)),
                )
            for zeile in ohne:
                c.execute(
                    text("INSERT INTO art9_ohne_einwilligung VALUES (:k, :w)"),
                    dict(zip(("k", "w"), zeile)),
                )
        ergebnis = _dienst(engine, Realm(ZIEL, QUELLE)).zusammenfuehren(
            "ziel-1", "quelle-2"
        )
        assert (ART9_UNTERSCHIEDLICH in ergebnis.hindernisse) is hindernis

    def test_hinweise(self, engine, umschreiben, monkeypatch):
        quelle = KontoImRealm("quelle-2", None, False, ("netzbegruenung",))
        ziel = KontoImRealm("ziel-1", None, True, ("netzbegruenung",))
        monkeypatch.setattr(
            modul,
            "postgres_umschreiben",
            lambda v, z, a=False: PostgresBericht(stehen_geblieben=1),
        )
        ergebnis = _dienst(
            engine, Realm(ziel, quelle), admins=["quelle-2"], startkonten=["quelle-2"]
        ).zusammenfuehren("ziel-1", "quelle-2")

        assert ergebnis.hinweise == [
            QUELLE_SCHON_STILLGELEGT,
            QUELLE_ADMIN,
            QUELLE_STARTKONTO,
            VERKNUEPFUNG_BLEIBT,
            SAETZE_BLEIBEN,
        ]
        assert ergebnis.verknuepfungen_umziehen == []
        assert ergebnis.saetze_bleiben == 1


class TestAusfuehren:
    def test_erst_realm_dann_postgres_dann_qdrant(self, engine, umschreiben):
        realm = Realm(ZIEL, QUELLE)
        # Eine Mitschrift fuer Realm und Umschreiben: zeigt die Reihenfolge
        realm.schritte = umschreiben

        ergebnis = _dienst(engine, realm).zusammenfuehren(
            "ziel-1", "quelle-2", ausfuehren=True
        )

        assert umschreiben == [
            ("umziehen", "quelle-2", "ziel-1"),
            ("stilllegen", "quelle-2"),
            ("postgres", {"quelle-2": "ziel-1"}, True),
            ("qdrant", {"quelle-2": "ziel-1"}, True),
        ]
        assert ergebnis.ausgefuehrt is True
        assert ergebnis.quelle_stillgelegt is True
        assert ergebnis.verknuepfungen_umziehen == ["netzbegruenung"]

    def test_mit_hindernis_wird_nichts_geschrieben(self, engine, umschreiben):
        with engine.begin() as c:
            c.execute(text("INSERT INTO loeschantraege VALUES ('quelle-2')"))
        realm = Realm(ZIEL, QUELLE)
        ergebnis = _dienst(engine, realm).zusammenfuehren(
            "ziel-1", "quelle-2", ausfuehren=True
        )
        assert ergebnis.hindernisse == [OFFENER_LOESCHANTRAG]
        assert ergebnis.ausgefuehrt is False
        assert realm.schritte == [] and umschreiben == []

    def test_schon_stillgelegte_quelle_holt_nach(self, engine, umschreiben):
        """Zweiter Lauf: nicht noch einmal stilllegen, aber umschreiben."""
        quelle = KontoImRealm("quelle-2", "verein@example.org", False, ())
        realm = Realm(ZIEL, quelle)

        ergebnis = _dienst(engine, realm).zusammenfuehren(
            "ziel-1", "quelle-2", ausfuehren=True
        )

        assert realm.schritte == [("umziehen", "quelle-2", "ziel-1")]
        assert [u[0] for u in umschreiben] == ["postgres", "qdrant"]
        assert ergebnis.quelle_stillgelegt is True

    @pytest.mark.parametrize("schritt", ["postgres_umschreiben", "qdrant_umschreiben"])
    def test_fehler_nach_dem_stilllegen_nennt_die_quelle(
        self, engine, umschreiben, monkeypatch, schritt, caplog
    ):
        def scheitert(*args, **kwargs):
            raise RuntimeError("verein@example.org")

        monkeypatch.setattr(modul, schritt, scheitert)
        realm = Realm(ZIEL, QUELLE)
        with caplog.at_level(logging.ERROR):
            ergebnis = _dienst(engine, realm).zusammenfuehren(
                "ziel-1", "quelle-2", ausfuehren=True
            )
        assert ergebnis.nach_stilllegen_gescheitert is True
        assert ergebnis.quelle_stillgelegt is True
        assert ergebnis.ausgefuehrt is False
        assert ergebnis.quelle.kennung == "quelle-2"
        assert ("stilllegen", "quelle-2") in realm.schritte
        assert "RuntimeError" in caplog.text
        assert "example.org" not in caplog.text
        assert "quelle-2" not in caplog.text

    def test_fehler_im_probelauf_bleibt_wie_er_ist(
        self, engine, umschreiben, monkeypatch
    ):
        def scheitert(*args, **kwargs):
            raise RuntimeError("weg")

        monkeypatch.setattr(modul, "postgres_umschreiben", scheitert)
        with pytest.raises(RuntimeError):
            _dienst(engine, Realm(ZIEL, QUELLE)).zusammenfuehren("ziel-1", "quelle-2")
