"""
Kontern-Haeppchen ueber die API: ``GET /woche`` ohne Anmeldung, nie 404, bei Schalter
aus leer mit ``aktiv: false``; Pflege nur fuer Admins, auch bei Schalter aus.
"""

from datetime import date
from unittest.mock import AsyncMock, Mock, patch

import pytest
from fastapi import FastAPI
from fastapi.testclient import TestClient

from api.v1 import haeppchen as modul
from api.v1.haeppchen import admin_router, router
from services.haeppchen_service import (
    STARTINHALT,
    HaeppchenService,
    get_haeppchen_service,
    haeppchen_service_setzen,
)

pytestmark = [pytest.mark.unit, pytest.mark.api]

ADMIN = {"X-User": "admin", "X-Is-Admin": "true"}
PERSON = {"X-User": "konto-1"}
MONTAG = date(2026, 12, 7)
WOCHE_URL = "/api/v1/haeppchen/woche"
ADMIN_URL = "/api/v1/moderation/haeppchen"


class Daten(dict):
    """Inhalt je (Woche, Art); ``frei`` die freigegebenen wie in der Tabelle."""

    def __init__(self):
        super().__init__()
        self.frei = set()

    def setzen(self, w, a, i):
        self[(w, a)] = i
        self.frei.discard((w, a))

    def freigeben(self, w, a, gesehen=None):
        if (w, a) not in self:
            return None
        if gesehen is not None and gesehen != self[(w, a)]:
            return False
        self.frei.add((w, a))
        return True


@pytest.fixture
def speicher():
    daten = Daten()
    haeppchen_service_setzen(
        HaeppchenService(
            fuer_woche=lambda w: {
                a: i for (x, a), i in daten.items() if x == w and (x, a) in daten.frei
            },
            ab=lambda w: [(x, a, i) for (x, a), i in sorted(daten.items()) if x >= w],
            regeln_bis=lambda w: [
                i for k, i in daten.items() if k[0] <= w and k in daten.frei
            ],
            setzen=daten.setzen,
            loeschen=lambda w, a: daten.pop((w, a), None),
            heute=lambda: date(2026, 12, 9),
            cache_sekunden=0,
            freigegebene_ab=lambda w: {k for k in daten.frei if k[0] >= w},
            freigeben=daten.freigeben,
            alle_inhalte=lambda: list(daten.values()),
            vorrat={a: [STARTINHALT[a]] for a in STARTINHALT},
        )
    )
    yield daten
    haeppchen_service_setzen(None)


def _client(an: bool):
    app = FastAPI()
    app.include_router(router, prefix="/api/v1/haeppchen")
    app.include_router(admin_router, prefix=ADMIN_URL)
    return patch.object(modul, "schalter_wirksam", return_value=an), TestClient(app)


def test_schalter_aus_leer_und_nie_404(speicher):
    speicher[(MONTAG, "antworten")] = STARTINHALT["antworten"]
    schalter, client = _client(False)
    with schalter:
        antwort = client.get(WOCHE_URL)

    assert antwort.status_code == 200
    assert antwort.json() == {
        "aktiv": False,
        "woche": None,
        "haeppchen": [],
        "regeln_gesamt": 0,
        "auffrischen": [],
    }


def test_schalter_an_ohne_haeppchen_leer(speicher):
    schalter, client = _client(True)
    with schalter:
        antwort = client.get(WOCHE_URL)

    assert antwort.status_code == 200
    assert antwort.json()["aktiv"] is True
    assert antwort.json()["haeppchen"] == []
    assert antwort.json()["woche"] == "2026-12-07"


def test_schalter_an_haeppchen_der_woche(speicher):
    speicher[(MONTAG, "nachfragen")] = STARTINHALT["nachfragen"]
    speicher[(MONTAG, "antworten")] = STARTINHALT["antworten"]
    speicher[(MONTAG, "einladen")] = STARTINHALT["einladen"]
    speicher.frei |= {(MONTAG, "nachfragen"), (MONTAG, "antworten")}
    schalter, client = _client(True)
    with schalter:
        daten = client.get(WOCHE_URL).json()

    # Der Entwurf (einladen) erscheint nicht (#933)
    assert [h["art"] for h in daten["haeppchen"]] == ["antworten", "nachfragen"]
    assert daten["haeppchen"][0]["inhalt"]["beste"] == "b"
    assert daten["regeln_gesamt"] == 2


def test_pflege_nur_fuer_admins(speicher):
    schalter, client = _client(True)
    with schalter:
        assert client.get(ADMIN_URL, headers=PERSON).status_code == 403
        antwort = client.put(
            f"{ADMIN_URL}/2026-12-07/antworten",
            json=STARTINHALT["antworten"],
            headers=PERSON,
        )
    assert antwort.status_code == 403
    assert speicher == {}


def test_admin_liste_mit_vorlagen_auch_bei_schalter_aus(speicher):
    schalter, client = _client(False)
    with schalter:
        daten = client.get(ADMIN_URL, headers=ADMIN).json()

    assert daten["schalter_wirksam"] is False
    assert daten["woche"] == "2026-12-07"
    assert daten["arten"] == ["antworten", "nachfragen", "einladen"]
    assert set(daten["vorlagen"]) == {"antworten", "nachfragen", "einladen"}
    assert (
        daten["vorlagen"]["antworten"]["aussage"] == STARTINHALT["antworten"]["aussage"]
    )
    assert daten["vorrat_uebrig"] == {"antworten": 1, "nachfragen": 1, "einladen": 1}
    assert daten["grenzen"]["aussage"] == 200


def test_schnellweg_aus_dem_vorrat(speicher):
    schalter, client = _client(False)
    with schalter:
        antwort = client.post(f"{ADMIN_URL}/2026-12-07/einladen/vorrat", headers=ADMIN)
        assert antwort.status_code == 200
        daten = antwort.json()
        eintrag = next(h for h in daten["haeppchen"] if h["art"] == "einladen")
        assert eintrag["freigegeben"] is True
        assert eintrag["inhalt"]["aussage"] == STARTINHALT["einladen"]["aussage"]
        # Vorrat aufgebraucht: keine Vorlage mehr, der naechste Klick sagt es
        assert daten["vorlagen"]["einladen"] is None
        assert daten["vorrat_uebrig"]["einladen"] == 0
        leer = client.post(f"{ADMIN_URL}/2026-12-14/einladen/vorrat", headers=ADMIN)
        assert leer.status_code == 422
        assert "aufgebraucht" in leer.json()["detail"]
        # Schon belegt: 409, nichts ersetzt
        doppelt = client.post(f"{ADMIN_URL}/2026-12-07/einladen/vorrat", headers=ADMIN)
        assert doppelt.status_code == 409


def test_schnellweg_nur_fuer_admins(speicher):
    schalter, client = _client(True)
    with schalter:
        antwort = client.post(f"{ADMIN_URL}/2026-12-07/einladen/vorrat", headers=PERSON)
    assert antwort.status_code == 403
    assert speicher == {}


def test_festlegen_und_entfernen(speicher):
    schalter, client = _client(False)
    with schalter:
        antwort = client.put(
            f"{ADMIN_URL}/2026-12-14/einladen",
            json=STARTINHALT["einladen"],
            headers=ADMIN,
        )
        assert antwort.status_code == 200
        assert [(h["woche"], h["art"]) for h in antwort.json()["haeppchen"]] == [
            ("2026-12-14", "einladen")
        ]
        assert (date(2026, 12, 14), "einladen") in speicher

        assert (
            client.delete(f"{ADMIN_URL}/2026-12-14/einladen", headers=ADMIN).status_code
            == 204
        )
    assert speicher == {}


@pytest.mark.parametrize(
    "pfad, inhalt, teil",
    [
        ("2026-12-09/antworten", STARTINHALT["antworten"], "Montag"),
        ("2026-12-07/quiz", STARTINHALT["antworten"], "Unbekannte Art"),
        ("2026-11-30/antworten", STARTINHALT["antworten"], "vergangene"),
        (
            "2026-12-07/antworten",
            {**STARTINHALT["antworten"], "regel": ""},
            "regel: fehlt",
        ),
    ],
)
def test_festlegen_ungueltig_422_mit_text(speicher, pfad, inhalt, teil):
    schalter, client = _client(True)
    with schalter:
        antwort = client.put(f"{ADMIN_URL}/{pfad}", json=inhalt, headers=ADMIN)
    assert antwort.status_code == 422
    assert teil in antwort.json()["detail"]
    assert speicher == {}


def test_festlegen_kein_json_422(speicher):
    schalter, client = _client(True)
    with schalter:
        antwort = client.put(
            f"{ADMIN_URL}/2026-12-07/antworten", content=b"{kaputt", headers=ADMIN
        )
    assert antwort.status_code == 422


def test_festlegen_zu_gross_413(speicher):
    schalter, client = _client(True)
    with schalter:
        antwort = client.put(
            f"{ADMIN_URL}/2026-12-07/antworten",
            json={**STARTINHALT["antworten"], "warum": "x" * 20000},
            headers=ADMIN,
        )
    assert antwort.status_code == 413


def test_entwurf_freigeben_mit_einem_klick(speicher):
    schalter, client = _client(True)
    with schalter:
        liste = client.put(
            f"{ADMIN_URL}/2026-12-07/antworten",
            json=STARTINHALT["antworten"],
            headers=ADMIN,
        ).json()
        assert liste["haeppchen"][0]["freigegeben"] is False
        assert client.get(WOCHE_URL).json()["haeppchen"] == []

        antwort = client.post(
            f"{ADMIN_URL}/2026-12-07/antworten/freigabe", headers=ADMIN
        )
        assert antwort.status_code == 200
        assert antwort.json()["haeppchen"][0]["freigegeben"] is True
        assert [h["art"] for h in client.get(WOCHE_URL).json()["haeppchen"]] == [
            "antworten"
        ]

        # Jede Aenderung macht es wieder zum Entwurf
        client.put(
            f"{ADMIN_URL}/2026-12-07/antworten",
            json={**STARTINHALT["antworten"], "kontext": "Anders"},
            headers=ADMIN,
        )
        assert client.get(WOCHE_URL).json()["haeppchen"] == []


def test_freigabe_nur_admins_und_nur_vorhandene(speicher):
    schalter, client = _client(True)
    with schalter:
        assert (
            client.post(
                f"{ADMIN_URL}/2026-12-07/antworten/freigabe", headers=PERSON
            ).status_code
            == 403
        )
        antwort = client.post(
            f"{ADMIN_URL}/2026-12-07/antworten/freigabe", headers=ADMIN
        )
    assert antwort.status_code == 422
    assert "kein Häppchen" in antwort.json()["detail"]


class Zaehler:
    def __init__(self):
        self.zahlen = {}

    def zaehlen(self, woche, art):
        self.zahlen[(woche, art)] = self.zahlen.get((woche, art), 0) + 1


def _zaehl_client(an: bool, zaehler, gedrosselt=False):
    schalter, client = _client(an)
    limiter = Mock()
    limiter.is_rate_limited = AsyncMock(return_value=gedrosselt)
    client.app.dependency_overrides[modul._zaehler] = lambda: zaehler
    client.app.dependency_overrides[modul.get_haeppchen_rate_limiter] = lambda: limiter
    return schalter, client


def test_gezaehlt_nur_freigegebene_dieser_woche_ohne_anmeldung(speicher):
    speicher[(MONTAG, "antworten")] = STARTINHALT["antworten"]
    speicher[(MONTAG, "einladen")] = STARTINHALT["einladen"]
    speicher.frei.add((MONTAG, "antworten"))
    zaehler = Zaehler()
    schalter, client = _zaehl_client(True, zaehler)
    with schalter:
        ja = client.post(
            f"{WOCHE_URL[:-6]}/gezaehlt",
            json={"woche": "2026-12-07", "art": "antworten"},
        )
        entwurf = client.post(
            f"{WOCHE_URL[:-6]}/gezaehlt",
            json={"woche": "2026-12-07", "art": "einladen"},
        )
        alt = client.post(
            f"{WOCHE_URL[:-6]}/gezaehlt",
            json={"woche": "2026-11-30", "art": "antworten"},
        )
    assert ja.json() == {"gezaehlt": True}
    assert entwurf.json() == {"gezaehlt": False}
    assert alt.json() == {"gezaehlt": False}
    assert zaehler.zahlen == {(MONTAG, "antworten"): 1}


@pytest.mark.parametrize("auswertung", [False, True])
def test_gezaehlt_je_tag_nur_mit_der_auswertung(speicher, auswertung):
    speicher[(MONTAG, "antworten")] = STARTINHALT["antworten"]
    speicher.frei.add((MONTAG, "antworten"))
    zaehler = Zaehler()
    zaehler.zaehlen_tag = Mock()
    schalter, client = _zaehl_client(True, zaehler)
    wirksam = lambda name, *_: auswertung if name == "mehr_auswertung" else True
    with schalter, patch.object(modul, "schalter_wirksam", wirksam):
        client.post(
            f"{WOCHE_URL[:-6]}/gezaehlt",
            json={"woche": "2026-12-07", "art": "antworten"},
        )

    assert zaehler.zaehlen_tag.call_count == int(auswertung)


def test_gezaehlt_schalter_aus_nie_404_und_nichts_gezaehlt(speicher):
    speicher[(MONTAG, "antworten")] = STARTINHALT["antworten"]
    speicher.frei.add((MONTAG, "antworten"))
    zaehler = Zaehler()
    schalter, client = _zaehl_client(False, zaehler)
    with schalter:
        antwort = client.post(
            f"{WOCHE_URL[:-6]}/gezaehlt",
            json={"woche": "2026-12-07", "art": "antworten"},
        )
    assert antwort.status_code == 200
    assert antwort.json() == {"gezaehlt": False}
    assert zaehler.zahlen == {}


def test_gezaehlt_gedrosselt_429_und_keine_fremden_felder(speicher):
    speicher[(MONTAG, "antworten")] = STARTINHALT["antworten"]
    speicher.frei.add((MONTAG, "antworten"))
    zaehler = Zaehler()
    schalter, client = _zaehl_client(True, zaehler, gedrosselt=True)
    with schalter:
        assert (
            client.post(
                f"{WOCHE_URL[:-6]}/gezaehlt",
                json={"woche": "2026-12-07", "art": "antworten"},
            ).status_code
            == 429
        )
        # Kein Tipp, keine Richtigkeit: fremde Felder lehnt der Endpunkt ab
        assert (
            client.post(
                f"{WOCHE_URL[:-6]}/gezaehlt",
                json={"woche": "2026-12-07", "art": "antworten", "tipp": "a"},
            ).status_code
            == 422
        )
    assert zaehler.zahlen == {}


def test_freigabe_nur_fuer_den_gesehenen_inhalt(speicher):
    schalter, client = _client(True)
    with schalter:
        client.put(
            f"{ADMIN_URL}/2026-12-07/antworten",
            json=STARTINHALT["antworten"],
            headers=ADMIN,
        )
        gesehen = client.get(ADMIN_URL, headers=ADMIN).json()["haeppchen"][0]["inhalt"]
        # Inzwischen schreibt ein Skript einen neuen Entwurf
        client.put(
            f"{ADMIN_URL}/2026-12-07/antworten",
            json={**STARTINHALT["antworten"], "kontext": "Neu"},
            headers=ADMIN,
        )
        alt = client.post(
            f"{ADMIN_URL}/2026-12-07/antworten/freigabe",
            json={"inhalt": gesehen},
            headers=ADMIN,
        )
        assert alt.status_code == 409
        assert "inzwischen geändert" in alt.json()["detail"]
        assert client.get(WOCHE_URL).json()["haeppchen"] == []

        neu = client.get(ADMIN_URL, headers=ADMIN).json()["haeppchen"][0]["inhalt"]
        assert (
            client.post(
                f"{ADMIN_URL}/2026-12-07/antworten/freigabe",
                json={"inhalt": neu},
                headers=ADMIN,
            ).status_code
            == 200
        )


def test_woche_mit_auffrischen_aus_der_vorwoche(speicher):
    vorwoche = date(2026, 11, 30)
    speicher[(vorwoche, "antworten")] = STARTINHALT["antworten"]
    speicher[(vorwoche, "nachfragen")] = STARTINHALT["nachfragen"]
    speicher[(MONTAG, "antworten")] = STARTINHALT["antworten"]
    speicher.frei |= {
        (vorwoche, "antworten"),
        (vorwoche, "nachfragen"),
        (MONTAG, "antworten"),
    }
    schalter, client = _client(True)
    with schalter:
        daten = client.get(WOCHE_URL).json()

    # Die Masche dieser Woche steht nie zur Wahl: für nachfragen bleibt keine zweite
    assert daten["auffrischen"] == [
        {
            "art": "antworten",
            "aussage": STARTINHALT["antworten"]["aussage"],
            "masche": "Angst vor Kosten",
            "masche_motiv": "💸",
            "regel": STARTINHALT["antworten"]["regel"],
            "andere_masche": "Das weiß doch jeder",
            "andere_motiv": "📣",
        }
    ]


def test_admin_liste_mit_motiven_fuer_die_masche(speicher):
    schalter, client = _client(False)
    with schalter:
        daten = client.get(ADMIN_URL, headers=ADMIN).json()

    assert {"schluessel": "🎭", "name": "Masken"}.items() <= next(
        m for m in daten["motive"] if m["schluessel"] == "🎭"
    ).items()
    assert daten["motiv_kategorien"][0]["schluessel"] == "tiere-natur"
    assert daten["grenzen"]["masche"] == 40
    assert daten["grenzen"]["hilfe"] == 120


REGELN_URL = "/api/v1/haeppchen/regeln"


def test_regeln_schalter_aus_leer_und_nie_404(speicher):
    speicher[(MONTAG, "antworten")] = STARTINHALT["antworten"]
    speicher.frei.add((MONTAG, "antworten"))
    schalter, client = _client(False)
    with schalter:
        antwort = client.get(REGELN_URL)

    assert antwort.status_code == 200
    assert antwort.json() == {"aktiv": False, "regeln": []}


def test_regeln_nur_freigegebene(speicher):
    # Der Suchdienst fragt keine Anmeldung ab; das BFF laesst /regeln nur angemeldet durch
    # (nicht in EndpointPolicy.AllowAnonymous), mehr braucht der Reiter in "Meine Beitraege".
    speicher[(MONTAG, "antworten")] = STARTINHALT["antworten"]
    speicher[(MONTAG, "einladen")] = STARTINHALT["einladen"]
    speicher.frei.add((MONTAG, "antworten"))
    schalter, client = _client(True)
    with schalter:
        daten = client.get(REGELN_URL).json()

    # Der Entwurf (einladen) fehlt; die Aussage selbst steht nicht in der Antwort
    assert daten == {
        "aktiv": True,
        "regeln": [
            {
                "regel": STARTINHALT["antworten"]["regel"],
                "antwort": STARTINHALT["antworten"]["antworten"][1]["text"],
                "masche": STARTINHALT["antworten"]["masche"],
                "masche_motiv": STARTINHALT["antworten"]["masche_motiv"],
                # Ohne freigegebene_bis im Testdienst kennt die Regel ihr Haeppchen nicht
                "woche": None,
                "art": None,
            }
        ],
    }


def test_ohne_haeppchen_dieser_woche_das_letzte_freigegebene_zaehlbar(speicher):
    """Maintainer 17.12.2026 ("Letztes Haeppchen"): als Haeppchen dieser Woche, zaehlbar."""
    vorwoche = date(2026, 11, 30)
    speicher[(vorwoche, "antworten")] = STARTINHALT["antworten"]
    speicher.frei.add((vorwoche, "antworten"))
    get_haeppchen_service()._freigegebene_bis = lambda w: [
        (x, a, i)
        for (x, a), i in speicher.items()
        if x <= w and (x, a) in speicher.frei
    ]
    zaehler = Zaehler()
    schalter, client = _zaehl_client(True, zaehler)
    with schalter:
        daten = client.get(WOCHE_URL).json()
        diese = client.post(
            f"{WOCHE_URL[:-6]}/gezaehlt",
            json={"woche": "2026-12-07", "art": "antworten"},
        )
        alte = client.post(
            f"{WOCHE_URL[:-6]}/gezaehlt",
            json={"woche": "2026-11-30", "art": "antworten"},
        )

    assert [(h["art"], h["woche"]) for h in daten["haeppchen"]] == [
        ("antworten", "2026-12-07")
    ]
    assert diese.json() == {"gezaehlt": True}
    assert alte.json() == {"gezaehlt": False}
    assert zaehler.zahlen == {(MONTAG, "antworten"): 1}
