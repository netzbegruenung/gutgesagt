"""
Saal-Spruch ueber die API: ``GET /heute`` ohne Anmeldung, nie 404, bei Schalter aus leer
mit ``aktiv: false``; Pflege nur fuer Admins, auch bei Schalter aus. Speicher als Attrappe.
Ob die Suche zum Spruch etwas findet (``antworten``, ``treffer_gespeichert``): Zaehler als
Attrappe, die echte Suche braucht Qdrant.
"""

import asyncio
import time
from datetime import date
from types import SimpleNamespace
from unittest.mock import AsyncMock, patch

import pytest
from fastapi import FastAPI
from fastapi.testclient import TestClient

from api.v1 import saal_spruch as modul
from api.v1.saal_spruch import admin_router, router
from services.saal_spruch_service import (
    Inhalt,
    SaalSpruchService,
    saal_spruch_service_setzen,
)

pytestmark = [pytest.mark.unit, pytest.mark.api]

ADMIN = {"X-User": "admin", "X-Is-Admin": "true"}
PERSON = {"X-User": "konto-1"}
HEUTE = date(2026, 12, 4)
HEUTE_URL = "/api/v1/saal-spruch/heute"
ADMIN_URL = "/api/v1/moderation/saal-sprueche"


class Daten(dict):
    """Ein blosser Text im Test gilt als Aussage ohne Anlass."""

    def __setitem__(self, tag, wert):
        super().__setitem__(tag, wert if isinstance(wert, Inhalt) else Inhalt(wert))


@pytest.fixture
def speicher():
    daten = Daten()
    saal_spruch_service_setzen(
        SaalSpruchService(
            fuer_tag=daten.get,
            ab=lambda t: {d: s for d, s in sorted(daten.items()) if d >= t},
            setzen=lambda t, s, a=None: daten.__setitem__(t, Inhalt(s, a)),
            loeschen=lambda t: daten.pop(t, None),
            heute=lambda: HEUTE,
            cache_sekunden=0,
        )
    )
    yield daten
    saal_spruch_service_setzen(None)


@pytest.fixture(autouse=True)
def ohne_anlass():
    """Kein laufender Anlass (BDK-Zeitfenster), bis ein Test es anders setzt."""
    with patch.object(modul, "_anlass", return_value=None) as attrappe:
        yield attrappe


@pytest.fixture(autouse=True)
def ohne_haeppchen():
    """Kein Kontern-Haeppchen diese Woche, bis ein Test es anders setzt."""
    with patch.object(modul, "_haeppchen_da", return_value=False) as attrappe:
        yield attrappe


@pytest.fixture(autouse=True)
def zaehler():
    """Die Suche findet zwei Treffer, bis ein Test es anders setzt; Cache je Test leer."""
    modul._treffer_cache.clear()
    modul._laufend.clear()
    modul._nachzaehlen.clear()
    with patch.object(modul, "_treffer_zaehlen", AsyncMock(return_value=2)) as attrappe:
        yield attrappe
    modul._treffer_cache.clear()


def _client(an: bool):
    app = FastAPI()
    app.include_router(router, prefix="/api/v1/saal-spruch")
    app.include_router(admin_router, prefix=ADMIN_URL)
    return patch.object(modul, "schalter_wirksam", return_value=an), TestClient(app)


def test_schalter_aus_leer_und_nie_404(speicher):
    speicher[HEUTE] = "Das bringt doch nichts"
    schalter, client = _client(False)
    with schalter:
        antwort = client.get(HEUTE_URL)

    assert antwort.status_code == 200
    assert antwort.json() == {
        "spruch": None,
        "aktiv": False,
        "antworten": None,
        "anlass": None,
        "anlass_titel": None,
    }


def test_schalter_an_heutiger_spruch(speicher):
    speicher[HEUTE] = "Das bringt doch nichts"
    schalter, client = _client(True)
    with schalter:
        antwort = client.get(HEUTE_URL)

    assert antwort.status_code == 200
    # Noch nie gezaehlt: unbekannt, gezaehlt wird im Hintergrund (nie im Aufruf)
    assert antwort.json() == {
        "spruch": "Das bringt doch nichts",
        "aktiv": True,
        "antworten": None,
        "anlass": None,
        "anlass_titel": None,
    }


def test_gezaehlter_spruch_mit_und_ohne_treffer(speicher):
    speicher[HEUTE] = "Das bringt doch nichts"
    schalter, client = _client(True)
    with schalter:
        modul._treffer_cache["Das bringt doch nichts"] = (3, time.monotonic())
        mit = client.get(HEUTE_URL).json()["antworten"]
        modul._treffer_cache["Das bringt doch nichts"] = (0, time.monotonic())
        ohne = client.get(HEUTE_URL).json()["antworten"]

    assert mit is True
    assert ohne is False


def test_startseite_sucht_nicht_bei_gueltigem_stand(speicher, zaehler):
    speicher[HEUTE] = "Das bringt doch nichts"
    modul._treffer_cache["Das bringt doch nichts"] = (2, time.monotonic())
    schalter, client = _client(True)
    with schalter:
        for _ in range(5):
            client.get(HEUTE_URL)

    assert zaehler.await_count == 0


def test_festlegen_zaehlt_frisch_und_meldet_treffer(speicher, zaehler):
    schalter, client = _client(True)
    with schalter:
        speicher[HEUTE] = "Klimaschutz kostet nur"
        zaehler.return_value = 0
        antwort = client.put(
            f"{ADMIN_URL}/2026-12-04",
            json={"text": "Klimaschutz kostet nur"},
            headers=ADMIN,
        )
        heute = client.get(HEUTE_URL)

    assert antwort.json()["treffer_gespeichert"] == 0
    # Die Startseite nimmt den beim Speichern gezaehlten Stand, ohne neu zu suchen
    assert heute.json()["antworten"] is False
    assert zaehler.await_count == 1


def test_festlegen_suche_gescheitert_treffer_null(speicher, zaehler):
    zaehler.side_effect = RuntimeError("Qdrant weg")
    schalter, client = _client(True)
    with schalter:
        antwort = client.put(
            f"{ADMIN_URL}/2026-12-04", json={"text": "Klimaschutz"}, headers=ADMIN
        )

    assert antwort.status_code == 200
    assert antwort.json()["treffer_gespeichert"] is None


class TestTrefferImHintergrund:
    """treffer(): Die Startseite wartet nie auf die Suche (stale-while-revalidate)."""

    def test_erst_unbekannt_dann_gezaehlt_und_nur_einmal_zugleich(self, zaehler):
        async def ablauf():
            erste = [await modul.treffer("Spruch") for _ in range(5)]
            await asyncio.gather(*list(modul._laufend.values()))
            return erste, await modul.treffer("Spruch")

        erste, danach = asyncio.run(ablauf())
        assert erste == [None] * 5
        assert danach == 2
        assert zaehler.await_count == 1

    def test_abgelaufen_liefert_alten_wert_und_zaehlt_neu(self, zaehler):
        zaehler.return_value = 0
        alt = time.monotonic() - modul.ANTWORTEN_CACHE_SEKUNDEN - 1
        modul._treffer_cache["Spruch"] = (4, alt)

        async def ablauf():
            sofort = await modul.treffer("Spruch")
            await asyncio.gather(*list(modul._laufend.values()))
            return sofort, await modul.treffer("Spruch")

        assert asyncio.run(ablauf()) == (4, 0)

    def test_fehler_wird_kurz_gemerkt_kein_stau(self, zaehler):
        zaehler.side_effect = RuntimeError("Qdrant weg")

        async def ablauf():
            await modul.treffer("Spruch")
            await asyncio.gather(*list(modul._laufend.values()))
            for _ in range(5):
                await modul.treffer("Spruch")
            return list(modul._laufend)

        assert asyncio.run(ablauf()) == []
        assert zaehler.await_count == 1
        assert modul._treffer_cache["Spruch"][0] is None

    def test_zeitgrenze(self, zaehler, monkeypatch):
        async def haengt(_text):
            await asyncio.sleep(5)
            return 3

        monkeypatch.setattr(modul, "_treffer_zaehlen", haengt)
        monkeypatch.setattr(modul, "ZAEHLEN_TIMEOUT_SEKUNDEN", 0.01)
        assert asyncio.run(modul.treffer("Spruch", frisch=True)) is None


class TestAntwortGespeichert:
    """
    antwort_gespeichert(): Eine neue Antwort auf den Saal-Spruch macht "noch keine Antwort"
    sofort ungueltig (Zwei-Konten-Rundgang 28.11.2026, Fund 1), ohne Suche fuer anderes.
    """

    async def _warten(self):
        while modul._laufend:
            await asyncio.gather(*list(modul._laufend.values()))
            await asyncio.sleep(0)

    def test_null_treffer_zaehlt_sofort_neu(self, zaehler):
        modul._treffer_cache["Das bringt doch nichts"] = (0, time.monotonic())
        zaehler.return_value = 1

        async def ablauf():
            # Text wie aus dem Formular, mit anderem Leerraum und Grossschreibung
            modul.antwort_gespeichert("das bringt  doch nichts ", None)
            await self._warten()
            return await modul.treffer("Das bringt doch nichts")

        assert asyncio.run(ablauf()) == 1
        assert zaehler.await_count == 1

    def test_verknuepfte_aehnliche_aussage_zaehlt(self, zaehler):
        modul._treffer_cache["Das bringt doch nichts"] = (0, time.monotonic())

        async def ablauf():
            modul.antwort_gespeichert("Das bringt nichts", "Das bringt doch nichts")
            await self._warten()

        asyncio.run(ablauf())
        assert zaehler.await_count == 1

    def test_keine_last_ohne_grund(self, zaehler):
        """Andere Aussage, Spruch schon mit Treffern, nichts gemerkt, kein Text: keine Suche."""
        modul._treffer_cache["Das bringt doch nichts"] = (0, time.monotonic())
        modul._treffer_cache["Mit Treffern"] = (3, time.monotonic())
        modul._treffer_cache["Gescheitert"] = (None, time.monotonic())

        async def ablauf():
            modul.antwort_gespeichert("Ganz etwas anderes", "Ganz etwas anderes")
            modul.antwort_gespeichert("Mit Treffern", None)
            modul.antwort_gespeichert("Gescheitert", None)
            modul.antwort_gespeichert("Nie gezaehlt", None)
            modul.antwort_gespeichert(None, "  ")
            await self._warten()

        asyncio.run(ablauf())
        assert zaehler.await_count == 0

    def test_laufende_zaehlung_dann_noch_einmal(self, zaehler):
        """Eine Zaehlung von vor dem Speichern sah die Antwort nicht: danach neu, einzeln."""
        freigabe = None
        ergebnisse = [0, 1]

        async def langsam(_text):
            await freigabe.wait()
            return ergebnisse.pop(0)

        zaehler.side_effect = langsam

        async def ablauf():
            nonlocal freigabe
            freigabe = asyncio.Event()
            await modul.treffer("Spruch")  # startet die alte Zaehlung
            modul.antwort_gespeichert("Spruch", None)
            modul.antwort_gespeichert("Spruch", None)
            assert len(modul._laufend) == 1
            freigabe.set()
            await self._warten()
            return await modul.treffer("Spruch")

        assert asyncio.run(ablauf()) == 1
        assert zaehler.await_count == 2

    def test_viele_antworten_waehrend_einer_zaehlung_nur_eine_nachzaehlung(
        self, zaehler
    ):
        """Bleibt die Zahl 0, startet nicht je Antwort eine eigene Suche (Review #888)."""
        freigabe = None

        async def langsam(_text):
            await freigabe.wait()
            return 0

        zaehler.side_effect = langsam

        async def ablauf():
            nonlocal freigabe
            freigabe = asyncio.Event()
            await modul.treffer("Spruch")
            for _ in range(10):
                modul.antwort_gespeichert("Spruch", None)
            freigabe.set()
            await self._warten()

        asyncio.run(ablauf())
        assert zaehler.await_count == 2

    def test_abgebrochene_zaehlung_startet_nichts_neues(self, zaehler):
        async def haengt(_text):
            await asyncio.sleep(5)
            return 0

        zaehler.side_effect = haengt
        # Abgelaufen mit 0 Treffern: ohne die Abbruch-Pruefung zaehlte der Callback neu
        modul._treffer_cache["Spruch"] = (0, time.monotonic() - 1000)

        async def ablauf():
            await modul.treffer("Spruch")
            modul.antwort_gespeichert("Spruch", None)
            for aufgabe in list(modul._laufend.values()):
                aufgabe.cancel()
            await asyncio.sleep(0)
            await asyncio.sleep(0)
            return list(modul._laufend)

        # Keine neue Zaehlung nach dem Abbruch
        assert asyncio.run(ablauf()) == []
        assert zaehler.await_count <= 1

    def test_wirft_nie(self, zaehler, monkeypatch):
        modul._treffer_cache["Spruch"] = (0, time.monotonic())

        def kaputt(_text):
            raise RuntimeError("kein Loop")

        monkeypatch.setattr(modul, "_im_hintergrund_zaehlen", kaputt)
        modul.antwort_gespeichert("Spruch", None)


def test_schalter_an_ohne_spruch_200_leer(speicher):
    speicher[date(2026, 12, 5)] = "erst morgen"
    schalter, client = _client(True)
    with schalter:
        antwort = client.get(HEUTE_URL)

    assert antwort.status_code == 200
    assert antwort.json() == {
        "spruch": None,
        "aktiv": True,
        "antworten": None,
        "anlass": None,
        "anlass_titel": None,
    }


def test_pflege_nur_fuer_admins(speicher):
    schalter, client = _client(True)
    with schalter:
        assert client.get(ADMIN_URL, headers=PERSON).status_code == 403
        assert (
            client.put(
                f"{ADMIN_URL}/2026-12-05", json={"text": "x"}, headers=PERSON
            ).status_code
            == 403
        )
        assert (
            client.delete(f"{ADMIN_URL}/2026-12-05", headers=PERSON).status_code == 403
        )
    assert speicher == {}


def test_festlegen_auch_bei_schalter_aus(speicher):
    schalter, client = _client(False)
    with schalter:
        antwort = client.put(
            f"{ADMIN_URL}/2026-12-05",
            json={"text": "  Klimaschutz\n kostet nur "},
            headers=ADMIN,
        )

    assert antwort.status_code == 200
    daten = antwort.json()
    assert daten["sprueche"] == [
        {"datum": "2026-12-05", "text": "Klimaschutz kostet nur", "anlass_titel": None}
    ]
    assert daten["schalter_wirksam"] is False
    assert daten["heute"] == "2026-12-04"
    assert daten["text_max"] == 200
    assert daten["treffer_gespeichert"] == 2


def test_festlegen_ungueltig_422(speicher):
    schalter, client = _client(True)
    with schalter:
        leer = client.put(f"{ADMIN_URL}/2026-12-05", json={"text": "  "}, headers=ADMIN)
        vergangen = client.put(
            f"{ADMIN_URL}/2026-12-03", json={"text": "gestern"}, headers=ADMIN
        )
        zu_lang = client.put(
            f"{ADMIN_URL}/2026-12-05", json={"text": "x" * 201}, headers=ADMIN
        )

    assert leer.status_code == 422
    assert vergangen.status_code == 422
    assert "vergangene" in vergangen.json()["detail"]
    assert zu_lang.status_code == 422
    assert speicher == {}


def test_entfernen(speicher):
    speicher[date(2026, 12, 5)] = "weg"
    schalter, client = _client(True)
    with schalter:
        antwort = client.delete(f"{ADMIN_URL}/2026-12-05", headers=ADMIN)
        liste = client.get(ADMIN_URL, headers=ADMIN)

    assert antwort.status_code == 204
    assert liste.json()["sprueche"] == []


# Aussage der Woche (Rueckkehr-Rundgang 07.12.2026, Hebel 2): Den Anlass nennt die Karte nur,
# solange er laeuft; sonst gilt der juengste Spruch seit Montag.


def test_ohne_anlass_juengster_spruch_der_woche(speicher):
    # HEUTE ist Freitag, 04.12.2026; Montag war der 30.11.
    speicher[date(2026, 11, 29)] = "aus der Vorwoche"
    speicher[date(2026, 12, 1)] = "vom Dienstag"
    schalter, client = _client(True)
    with schalter:
        antwort = client.get(HEUTE_URL).json()

    assert antwort["spruch"] == "vom Dienstag"
    assert antwort["anlass"] is None


def test_waehrend_des_anlasses_nur_der_spruch_von_heute(speicher, ohne_anlass):
    ohne_anlass.return_value = "bdk"
    speicher[date(2026, 12, 1)] = "vom Dienstag"
    schalter, client = _client(True)
    with schalter:
        gestern = client.get(HEUTE_URL).json()
        speicher[HEUTE] = "von heute"
        heute = client.get(HEUTE_URL).json()

    # Ein Spruch von gestern hiesse sonst „Heute im Netz zur BDK:“
    assert gestern["spruch"] is None
    assert gestern["anlass"] == "bdk"
    assert heute["spruch"] == "von heute"
    assert heute["anlass"] == "bdk"


def test_anlass_ist_das_bdk_zeitfenster():
    with patch.object(modul, "bdk_hinweis_an", return_value=True):
        assert modul.anlass_heute() == "bdk"
    with patch.object(modul, "bdk_hinweis_an", return_value=False):
        assert modul.anlass_heute() is None
    # Ein Fehler beim Lesen der Einstellungen heisst: kein Anlass, die Karte bleibt
    with patch.object(modul, "bdk_hinweis_an", side_effect=ConnectionError("weg")):
        assert modul.anlass_heute() is None


def test_haeppchen_der_woche_geht_der_aussage_der_woche_vor(speicher, ohne_haeppchen):
    speicher[HEUTE] = "von heute"
    ohne_haeppchen.return_value = True
    schalter, client = _client(True)
    with schalter:
        antwort = client.get(HEUTE_URL).json()

    # Zwei "Aussagen der Woche" auf einer Startseite: nur das Haeppchen
    assert antwort["spruch"] is None
    assert antwort["anlass"] is None


def test_aktion_mit_anlass_geht_dem_haeppchen_am_eigenen_tag_vor(
    speicher, ohne_haeppchen
):
    # Sebastian 12.12.2026: "Ja, Anlass geht vor"
    ohne_haeppchen.return_value = True
    speicher[HEUTE] = Inhalt("von heute", "❄️ Eis am Windrad")
    schalter, client = _client(True)
    with schalter:
        antwort = client.get(HEUTE_URL).json()

    assert antwort["spruch"] == "von heute"
    assert antwort["anlass_titel"] == "❄️ Eis am Windrad"
    assert antwort["anlass"] is None


def test_mit_haeppchen_traegt_ein_anlass_vom_montag_die_woche_nicht(
    speicher, ohne_haeppchen
):
    # Am Folgetag waere es nur noch die Aussage der Woche: die traegt das Haeppchen
    ohne_haeppchen.return_value = True
    speicher[date(2026, 11, 30)] = Inhalt("vom Montag", "❄️ Eis am Windrad")
    schalter, client = _client(True)
    with schalter:
        antwort = client.get(HEUTE_URL).json()

    assert antwort["spruch"] is None


def test_waehrend_des_anlasses_bleibt_der_spruch_auch_mit_haeppchen(
    speicher, ohne_anlass, ohne_haeppchen
):
    ohne_anlass.return_value = "bdk"
    ohne_haeppchen.return_value = True
    speicher[HEUTE] = "von heute"
    schalter, client = _client(True)
    with schalter:
        modul._treffer_cache["von heute"] = (2, time.monotonic())
        antwort = client.get(HEUTE_URL).json()

    assert antwort == {
        "spruch": "von heute",
        "aktiv": True,
        "antworten": True,
        "anlass": "bdk",
        "anlass_titel": None,
    }


def test_haeppchen_da_nur_mit_schalter_und_freigegebenem_haeppchen():
    class Dienst:
        def __init__(self, liste=None, fehler=False):
            self.liste, self.fehler = liste or [], fehler

        def aktuelle(self):
            if self.fehler:
                raise ConnectionError("weg")
            return self.liste, 0

    with patch(
        "services.haeppchen_service.get_haeppchen_service",
        return_value=Dienst([SimpleNamespace(ersatz_aus=None)]),
    ):
        with patch.object(modul, "schalter_wirksam", return_value=True):
            assert modul.haeppchen_diese_woche() is True
        with patch.object(modul, "schalter_wirksam", return_value=False):
            assert modul.haeppchen_diese_woche() is False
    with patch.object(modul, "schalter_wirksam", return_value=True):
        with patch(
            "services.haeppchen_service.get_haeppchen_service", return_value=Dienst()
        ):
            assert modul.haeppchen_diese_woche() is False
        with patch(
            "services.haeppchen_service.get_haeppchen_service",
            return_value=Dienst(fehler=True),
        ):
            assert modul.haeppchen_diese_woche() is False


def test_ersatz_haeppchen_verdraengt_den_saal_spruch_nicht():
    """Review PR #1086: das zuletzt freigegebene als Ersatz ist kein Haeppchen der Woche."""
    from services.haeppchen_service import STARTINHALT, HaeppchenService

    daten = {(date(2026, 11, 30), "antworten"): STARTINHALT["antworten"]}
    dienst = HaeppchenService(
        fuer_woche=lambda w: {a: i for (x, a), i in daten.items() if x == w},
        ab=lambda w: [],
        regeln_bis=lambda w: list(daten.values()),
        setzen=lambda w, a, i: None,
        loeschen=lambda w, a: None,
        heute=lambda: date(2026, 12, 9),
        freigegebene_bis=lambda w: [(x, a, i) for (x, a), i in daten.items()],
    )
    with patch.object(modul, "schalter_wirksam", return_value=True):
        with patch(
            "services.haeppchen_service.get_haeppchen_service", return_value=dienst
        ):
            assert [h.ersatz_aus for h in dienst.aktuelle()[0]] == [date(2026, 11, 30)]
            assert modul.haeppchen_diese_woche() is False
            # Ein eigenes Haeppchen dieser Woche zaehlt wieder
            daten[(date(2026, 12, 7), "einladen")] = STARTINHALT["einladen"]
            dienst._cache = None
            assert modul.haeppchen_diese_woche() is True


# Aktionen (v1.1.2): Anlass-Titel nur am eigenen Tag, Import aus einer Aktionen-Datei


def test_anlass_titel_nur_am_eigenen_tag(speicher):
    speicher[date(2026, 11, 30)] = Inhalt("vom Montag", "🧲 Seltene Erden")
    schalter, client = _client(True)
    with schalter:
        montag_gilt_noch = client.get(HEUTE_URL).json()
        speicher[HEUTE] = Inhalt("von heute", "❄️ Eis am Windrad")
        heute = client.get(HEUTE_URL).json()

    # Am Freitag traegt der Montag die Aussage der Woche, aber nicht mehr "Heute im Netz"
    assert montag_gilt_noch["spruch"] == "vom Montag"
    assert montag_gilt_noch["anlass_titel"] is None
    assert heute["spruch"] == "von heute"
    assert heute["anlass_titel"] == "❄️ Eis am Windrad"


def test_anlass_titel_im_bdk_fenster_mitgeschickt(speicher, ohne_anlass):
    # Die Karte entscheidet: "zur BDK" geht vor
    ohne_anlass.return_value = "bdk"
    speicher[HEUTE] = Inhalt("von heute", "❄️ Eis am Windrad")
    schalter, client = _client(True)
    with schalter:
        antwort = client.get(HEUTE_URL).json()

    assert antwort["anlass"] == "bdk"
    assert antwort["anlass_titel"] == "❄️ Eis am Windrad"


def test_festlegen_mit_anlass_und_zu_langer_anlass(speicher):
    schalter, client = _client(True)
    with schalter:
        gut = client.put(
            f"{ADMIN_URL}/2026-12-05",
            json={"text": "Eis!", "anlass_titel": " ❄️ Eis am Windrad "},
            headers=ADMIN,
        )
        zu_lang = client.put(
            f"{ADMIN_URL}/2026-12-06",
            json={"text": "Eis!", "anlass_titel": "❄️ " + "x" * 31},
            headers=ADMIN,
        )
        ohne = client.put(
            f"{ADMIN_URL}/2026-12-05", json={"text": "Eis!"}, headers=ADMIN
        )

    assert gut.status_code == 200
    assert gut.json()["sprueche"][0]["anlass_titel"] == "❄️ Eis am Windrad"
    assert gut.json()["anlass_max"] == 30
    assert zu_lang.status_code == 422
    assert "Anlass" in zu_lang.json()["detail"]
    # Ersetzen ohne Anlass nimmt ihn weg
    assert ohne.json()["sprueche"][0]["anlass_titel"] is None
    assert date(2026, 12, 6) not in speicher


IMPORT_DATEI = """
themen:
  eis:
    anlass: ❄️ Eis am Windrad
    aussage: Im Winter fliegt doch Eis vom Windrad!
    link: https://example.org/result?searchQuery=Eis
tage:
- datum: '2026-12-03'
  thema: eis
  aktion: true
- datum: '2026-12-05'
  thema: eis
  aktion: true
  kanal: Kanaltext mit https://example.org
  instagram: {caption: lang}
- datum: '2026-12-06'
  thema: fehlt
  aktion: true
"""


def test_import_vorschau_speichert_nichts(speicher):
    schalter, client = _client(True)
    with schalter:
        antwort = client.post(
            f"{ADMIN_URL}/import", json={"inhalt": IMPORT_DATEI}, headers=ADMIN
        )

    assert antwort.status_code == 200
    daten = antwort.json()
    assert [(z["datum"], z["stand"]) for z in daten["zeilen"]] == [
        ("2026-12-03", "vergangen"),
        ("2026-12-05", "neu"),
        ("2026-12-06", "fehler"),
    ]
    assert daten["zeilen"][1]["anlass_titel"] == "❄️ Eis am Windrad"
    assert daten["zeilen"][2]["hinweis"]
    assert daten["uebernommen"] == 0
    assert daten["liste"] is None
    assert speicher == {}


def test_import_uebernehmen_ohne_links(speicher):
    schalter, client = _client(False)
    with schalter:
        antwort = client.post(
            f"{ADMIN_URL}/import",
            json={"inhalt": IMPORT_DATEI, "uebernehmen": True},
            headers=ADMIN,
        )

    assert antwort.status_code == 200
    daten = antwort.json()
    assert daten["uebernommen"] == 1
    assert daten["liste"]["sprueche"] == [
        {
            "datum": "2026-12-05",
            "text": "Im Winter fliegt doch Eis vom Windrad!",
            "anlass_titel": "❄️ Eis am Windrad",
        }
    ]
    # Nur Aussage und Anlass, kein Link, kein Kanaltext
    assert speicher == {
        date(2026, 12, 5): Inhalt(
            "Im Winter fliegt doch Eis vom Windrad!", "❄️ Eis am Windrad"
        )
    }
    assert "example.org" not in str(speicher)


def test_import_nur_admins_kaputt_und_zu_gross(speicher):
    schalter, client = _client(True)
    with schalter:
        person = client.post(
            f"{ADMIN_URL}/import",
            json={"inhalt": IMPORT_DATEI, "uebernehmen": True},
            headers=PERSON,
        )
        kaputt = client.post(
            f"{ADMIN_URL}/import", json={"inhalt": "tage: [offen"}, headers=ADMIN
        )
        zu_gross = client.post(
            f"{ADMIN_URL}/import",
            json={"inhalt": "x" * (256_000 + 1)},
            headers=ADMIN,
        )

    assert person.status_code == 403
    assert kaputt.status_code == 422
    assert "YAML" in kaputt.json()["detail"]
    assert zu_gross.status_code == 422
    assert speicher == {}
