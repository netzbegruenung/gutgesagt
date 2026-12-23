"""
Herkunft pruefen (#759): Lauf, Takt und Schalter, ohne Netz und Datenbank. Der Abruf
ist ersetzt; ihn selbst pruefen tests/unit/utils/test_sicherer_abruf.py.
"""

import asyncio
import ssl
import uuid
from datetime import date, datetime, timezone
from unittest.mock import Mock

import pytest

from services import herkunft_pruefen as modul
from services.herkunft_pruefen import (
    HerkunftLink,
    HerkunftPruefenService,
    ist_link,
    pruefen_im_takt,
)
from utils.sicherer_abruf import (
    FEHLER,
    NICHT_ERREICHBAR,
    OK,
    TOT,
    ZEITUEBERSCHREITUNG,
    Abrufergebnis,
)

pytestmark = pytest.mark.unit

A = uuid.UUID("11111111-1111-4111-8111-111111111111")
B = uuid.UUID("22222222-2222-4222-8222-222222222222")
C = uuid.UUID("33333333-3333-4333-8333-333333333333")
JETZT = datetime(2026, 11, 22, 3, 0, tzinfo=timezone.utc)


def _dienst(herkuenfte, ergebnisse=None, an=True, repository=None, zaehlen=False):
    schalter = {"an": an}
    abgerufen = []
    geladen = []

    async def laden():
        geladen.append(True)
        return herkuenfte

    async def pruefen(adresse):
        abgerufen.append(adresse)
        if callable(ergebnisse):
            return ergebnisse(adresse)
        return (ergebnisse or {}).get(adresse, Abrufergebnis(OK, 200))

    repository = repository or Mock()
    repository.uebrige_loeschen.return_value = 0
    repository.geprueft_seit.return_value = {}
    dienst = HerkunftPruefenService(
        repository,
        laden,
        lambda: schalter["an"],
        pruefen=pruefen,
        abstand_sekunden=0,
        uhr=lambda: JETZT,
        fehltage_zaehlen=lambda: zaehlen,
    )
    return dienst, repository, abgerufen, geladen, schalter


class TestLauf:
    def test_schalter_aus_nichts_geladen_abgerufen_gespeichert(self):
        dienst, repo, abgerufen, geladen, _ = _dienst(
            [HerkunftLink(A, "https://a.example/")], an=False
        )

        assert asyncio.run(dienst.lauf()) == 0
        assert geladen == [] and abgerufen == []
        assert repo.method_calls == []

    def test_schalter_an_speichert_je_herkunft(self):
        dienst, repo, abgerufen, _, _ = _dienst(
            [
                HerkunftLink(A, "https://a.example/"),
                HerkunftLink(B, "https://b.example/weg"),
            ],
            {"https://b.example/weg": Abrufergebnis(TOT, 404)},
        )

        assert asyncio.run(dienst.lauf()) == 2
        assert abgerufen == ["https://a.example/", "https://b.example/weg"]
        aufrufe = [c.args for c in repo.speichern.call_args_list]
        assert aufrufe == [
            (A, "https://a.example/", OK, 200, None, JETZT, False),
            (B, "https://b.example/weg", TOT, 404, None, JETZT, True),
        ]
        repo.uebrige_loeschen.assert_called_once_with([A, B])

    def test_gleiche_adresse_nur_einmal_abgerufen(self):
        dienst, repo, abgerufen, _, _ = _dienst(
            [
                HerkunftLink(A, "https://a.example/"),
                HerkunftLink(B, " https://a.example/ "),
            ]
        )

        asyncio.run(dienst.lauf())

        assert abgerufen == ["https://a.example/"]
        assert repo.speichern.call_count == 2

    def test_ohne_link_kein_abruf(self):
        dienst, repo, abgerufen, _, _ = _dienst(
            [HerkunftLink(A, "Rede im Landtag, 3.5.2026"), HerkunftLink(B, "ftp://x")]
        )

        asyncio.run(dienst.lauf())

        assert abgerufen == []
        repo.uebrige_loeschen.assert_called_once_with([])

    @pytest.mark.parametrize("entfernt, warnt", [(3, True), (0, False)])
    def test_keine_sichtbare_herkunft_leert_und_warnt(self, caplog, entfernt, warnt):
        """Loeschkonzept: Ergebnisse nur, solange die Herkunft sichtbar ist."""
        dienst, repo, _, _, _ = _dienst([])
        repo.uebrige_loeschen.return_value = entfernt

        asyncio.run(dienst.lauf())

        repo.uebrige_loeschen.assert_called_once_with([])
        assert ("Suchindex pruefen" in caplog.text) is warnt

    def test_suchindex_wirft_loescht_nichts(self):
        dienst, repo, _, _, _ = _dienst([])

        async def laden():
            raise RuntimeError("Suchindex weg")

        dienst._laden = laden
        with pytest.raises(RuntimeError):
            asyncio.run(dienst.lauf())
        repo.uebrige_loeschen.assert_not_called()

    def test_ausschalten_im_lauf_beendet_ihn(self):
        herkuenfte = [
            HerkunftLink(A, "https://a.example/"),
            HerkunftLink(B, "https://b.example/"),
            HerkunftLink(C, "https://c.example/"),
        ]
        stand = {}

        def ergebnis(adresse):
            stand["schalter"]["an"] = False
            return Abrufergebnis(OK, 200)

        dienst, repo, abgerufen, _, schalter = _dienst(herkuenfte, ergebnis)
        stand["schalter"] = schalter

        asyncio.run(dienst.lauf())

        assert abgerufen == ["https://a.example/"]
        repo.uebrige_loeschen.assert_not_called()

    def test_fehler_im_angestossenen_lauf_loggt_nur_den_typ(self, caplog):
        dienst, repo, _, _, _ = _dienst([HerkunftLink(A, "https://geheim.example/")])
        repo.speichern.side_effect = RuntimeError("INSERT https://geheim.example/")

        async def lauf():
            assert dienst.anstossen()
            await dienst._lauf

        asyncio.run(lauf())

        assert "RuntimeError" in caplog.text
        assert "geheim" not in caplog.text

    def test_ausnahme_bei_einem_link_bricht_den_lauf_nicht_ab(self, caplog):
        links = _links(3)

        def ergebnis(adresse):
            if adresse == links[1].adresse:
                raise ssl.SSLError(1, f"geheim {adresse}")
            return Abrufergebnis(OK, 200)

        dienst, repo, _, _, _ = _dienst(links, ergebnis)

        assert asyncio.run(dienst.lauf()) == 3
        assert [c.args[2] for c in repo.speichern.call_args_list] == [OK, FEHLER, OK]
        repo.uebrige_loeschen.assert_called_once_with([h.id for h in links])
        assert "SSLError" in caplog.text and "geheim" not in caplog.text

    def test_nicht_gespeichert_geht_weiter_und_zaehlt_nicht(self):
        links = _links(3)
        dienst, repo, _, _, _ = _dienst(
            links, lambda a: Abrufergebnis(TOT, 404), zaehlen=True
        )
        repo.speichern.side_effect = [None, ValueError("NUL"), None]

        asyncio.run(dienst.lauf())

        repo.fehltag_zaehlen.assert_called_once_with(
            [links[0].id, links[2].id], date(2026, 11, 22)
        )

    def test_datenbank_gestoert_bricht_ab_loescht_aber(self):
        links = _links(9)
        dienst, repo, abgerufen, _, _ = _dienst(links)
        repo.speichern.side_effect = RuntimeError("weg")

        with pytest.raises(RuntimeError):
            asyncio.run(dienst.lauf())

        assert len(abgerufen) == modul.SPEICHERFEHLER_HOECHSTENS
        repo.uebrige_loeschen.assert_called_once_with([h.id for h in links])
        # In der naechsten Stunde derselben Nacht noch einmal
        assert dienst.faellig()

    def test_anstossen_nur_einmal_gleichzeitig(self):
        async def lauf():
            sperre = asyncio.Event()

            async def pruefen(adresse):
                await sperre.wait()
                return Abrufergebnis(OK, 200)

            dienst, _, _, _, _ = _dienst([HerkunftLink(A, "https://a.example/")])
            dienst._pruefen = pruefen
            assert dienst.anstossen() is True
            await asyncio.sleep(0)
            assert dienst.laeuft
            assert dienst.anstossen() is False
            sperre.set()
            await dienst._lauf
            assert not dienst.laeuft

        asyncio.run(lauf())


class TestTakt:
    @pytest.mark.parametrize(
        "stunde, fertig, faellig",
        [
            (3, None, True),
            (1, None, False),
            (3, date(2026, 11, 21), True),
            (3, date(2026, 11, 22), False),
            # Nur nachts: nach einem Neustart tagsueber wartet er bis zur Nacht
            (14, None, False),
            (6, None, False),
        ],
    )
    def test_faellig_einmal_je_tag_ab_der_nacht(self, stunde, fertig, faellig):
        dienst, _, _, _, _ = _dienst([])
        dienst._uhr = lambda: JETZT.replace(hour=stunde)
        dienst._fertig_am = fertig

        assert dienst.faellig() is faellig

    def test_nach_neustart_nur_der_rest_der_nacht(self):
        """Vorher Geprueftes wird nicht noch einmal abgerufen, zaehlt aber als Fehltag."""
        links = _links(3)
        dienst, repo, abgerufen, _, _ = _dienst(links, zaehlen=True)
        repo.geprueft_seit.return_value = {
            links[0].id: (links[0].adresse, Abrufergebnis(TOT, 404), JETZT),
            # Die Adresse ist inzwischen eine andere: neu pruefen
            links[1].id: ("https://alt.example/", Abrufergebnis(TOT, 404), JETZT),
        }

        async def nacht():
            aufgabe = asyncio.create_task(pruefen_im_takt(dienst, takt_sekunden=0.01))
            await asyncio.sleep(0.1)
            aufgabe.cancel()

        asyncio.run(nacht())

        repo.geprueft_seit.assert_called_once_with(JETZT.replace(hour=0))
        assert abgerufen == [links[1].adresse, links[2].adresse]
        repo.fehltag_zaehlen.assert_called_once_with([links[0].id], date(2026, 11, 22))

    def test_admin_lauf_prueft_alle(self):
        dienst, repo, abgerufen, _, _ = _dienst(_links(2))

        asyncio.run(dienst.lauf())

        repo.geprueft_seit.assert_not_called()
        assert len(abgerufen) == 2

    def test_zustand_aus_leert_die_fehltage(self):
        dienst, repo, _, _, _ = _dienst([])
        repo.fehltage_loeschen.return_value = 2

        asyncio.run(dienst.fehltage_leeren_wenn_aus())
        repo.fehltage_loeschen.assert_not_called()

        dienst._zustand_aus = lambda: True
        asyncio.run(dienst.fehltage_leeren_wenn_aus())
        repo.fehltage_loeschen.assert_called_once_with()

    def test_schalter_nicht_lesbar_loescht_keine_fehltage(self, monkeypatch):
        """Ein Lesefehler gilt sonst als "aus"; hier darf er nichts loeschen."""
        schalter = Mock()
        schalter.admin_werte_streng.side_effect = RuntimeError("weg")
        monkeypatch.setattr(
            "services.schalter_service.get_schalter_service", lambda: schalter
        )
        monkeypatch.setattr("dependencies.get_reference_service", Mock())
        repo = Mock()
        monkeypatch.setattr(
            "repositories.herkunft_pruefung_repository.get_herkunft_pruefung_repository",
            lambda: repo,
        )
        try:
            dienst = modul.herkunft_pruefen_bauen()
        finally:
            modul.herkunft_pruefen_service_setzen(None)

        with pytest.raises(RuntimeError):
            asyncio.run(dienst.fehltage_leeren_wenn_aus())
        repo.fehltage_loeschen.assert_not_called()

    def test_takt_bei_schalter_aus_ruft_nichts_ab_und_leert_einmal(self):
        dienst, repo, abgerufen, geladen, _ = _dienst(
            [HerkunftLink(A, "https://a.example/")], an=False
        )

        async def einmal():
            aufgabe = asyncio.create_task(pruefen_im_takt(dienst, takt_sekunden=0.01))
            await asyncio.sleep(0.05)
            aufgabe.cancel()

        asyncio.run(einmal())

        assert geladen == [] and abgerufen == []
        # Nur das Leeren, einmal, auch wenn der Takt mehrmals nachsieht
        assert [c[0] for c in repo.method_calls] == ["uebrige_loeschen"]
        repo.uebrige_loeschen.assert_called_once_with([])

    def test_nach_wiedereinschalten_leert_das_naechste_ausschalten_erneut(self):
        dienst, repo, _, _, schalter = _dienst([], an=False)
        # Tagsueber, damit kein Lauf dazwischen loescht
        dienst._uhr = lambda: JETZT.replace(hour=14)

        async def schritte():
            aufgabe = asyncio.create_task(pruefen_im_takt(dienst, takt_sekunden=0.01))
            await asyncio.sleep(0.03)
            schalter["an"] = True
            await asyncio.sleep(0.03)
            schalter["an"] = False
            await asyncio.sleep(0.03)
            aufgabe.cancel()

        asyncio.run(schritte())

        assert repo.uebrige_loeschen.call_count == 2

    def test_takt_bei_schalter_an_stoesst_an(self):
        dienst, repo, abgerufen, _, _ = _dienst([HerkunftLink(A, "https://a.example/")])

        async def einmal():
            aufgabe = asyncio.create_task(pruefen_im_takt(dienst, takt_sekunden=10))
            await asyncio.sleep(0.05)
            aufgabe.cancel()

        asyncio.run(einmal())

        assert abgerufen == ["https://a.example/"]


@pytest.mark.parametrize(
    "adresse, link",
    [
        ("https://a.example/", True),
        ("HTTP://a.example", True),
        ("  https://a.example ", True),
        ("Rede im Landtag", False),
        ("", False),
        (None, False),
        ("javascript:alert(1)", False),
    ],
)
def test_ist_link(adresse, link):
    assert ist_link(adresse) is link


def test_herkuenfte_aus_index_nur_links():
    async def get_all(limit, offset):
        return [
            Mock(id=A, reference_string="https://a.example/"),
            Mock(id=B, reference_string="Rede"),
        ]

    laden = modul.herkuenfte_aus_index(Mock(get_all=get_all))

    assert asyncio.run(laden()) == [HerkunftLink(A, "https://a.example/")]


def _links(n):
    return [HerkunftLink(uuid.UUID(int=i), f"https://h{i}.example/") for i in range(n)]


class TestFehltage:
    def test_schalter_aus_zaehlt_nichts(self):
        dienst, repo, _, _, _ = _dienst(_links(1), lambda a: Abrufergebnis(TOT, 404))

        asyncio.run(dienst.lauf())

        repo.fehltag_zaehlen.assert_not_called()

    def test_lauf_ueber_mitternacht_zaehlt_am_tag_des_abrufs(self):
        """
        Sonst zaehlt ein Abruf nach Mitternacht erst fuer den Tag des Beginns und dann im
        Lauf der Nacht, der ihn als heute geprueft uebernimmt, noch einmal.
        """
        links = _links(2)
        vor = datetime(2026, 11, 21, 23, 59, tzinfo=timezone.utc)
        nach = datetime(2026, 11, 22, 0, 5, tzinfo=timezone.utc)
        uhr = {"jetzt": vor}

        def ergebnis(adresse):
            uhr["jetzt"] = vor if adresse == links[0].adresse else nach
            return Abrufergebnis(TOT, 404)

        # Dieselbe Adresse, erst nach Mitternacht gespeichert: Es zaehlt der Abruf
        doppelt = HerkunftLink(C, links[0].adresse)
        dienst, repo, abgerufen, _, _ = _dienst(
            [*links, doppelt], ergebnis, zaehlen=True
        )
        dienst._uhr = lambda: uhr["jetzt"]

        asyncio.run(dienst.lauf())

        assert [c.args for c in repo.fehltag_zaehlen.call_args_list] == [
            ([links[0].id, C], date(2026, 11, 21)),
            ([links[1].id], date(2026, 11, 22)),
        ]
        assert [c.args[5] for c in repo.speichern.call_args_list] == [vor, nach, vor]
        assert len(abgerufen) == 2

    def test_nur_tot_und_nicht_erreichbar_zaehlen(self):
        links = _links(6)
        ergebnisse = dict(
            zip(
                [h.adresse for h in links],
                [
                    Abrufergebnis(TOT, 404),
                    Abrufergebnis(NICHT_ERREICHBAR),
                    Abrufergebnis(ZEITUEBERSCHREITUNG),
                    Abrufergebnis(FEHLER, 403),
                    Abrufergebnis(FEHLER, 500),
                    Abrufergebnis(OK, 200),
                ],
            )
        )
        dienst, repo, _, _, _ = _dienst(links, ergebnisse, zaehlen=True)

        asyncio.run(dienst.lauf())

        repo.fehltag_zaehlen.assert_called_once_with(
            [links[0].id, links[1].id], date(2026, 11, 22)
        )

    def test_eigenes_netz_gestoert_zaehlt_nur_echte_antworten(self):
        """Ist die Haelfte nicht erreichbar, liegt es eher am eigenen Netz."""
        links = _links(4)

        def ergebnis(adresse):
            if adresse in (links[0].adresse, links[1].adresse):
                return Abrufergebnis(NICHT_ERREICHBAR)
            if adresse == links[2].adresse:
                return Abrufergebnis(TOT, 410)
            return Abrufergebnis(OK, 200)

        dienst, repo, _, _, _ = _dienst(links, ergebnis, zaehlen=True)

        asyncio.run(dienst.lauf())

        repo.fehltag_zaehlen.assert_called_once_with([links[2].id], date(2026, 11, 22))


def test_zeitgrenze_beendet_den_lauf_und_zaehlt_das_gepruefte(monkeypatch):
    monkeypatch.setattr(modul, "LAUF_SEKUNDEN", 0)
    zeiten = iter([0, 0, 1])
    monkeypatch.setattr(modul.time, "monotonic", lambda: next(zeiten, 1))
    links = _links(3)
    dienst, repo, _, _, _ = _dienst(links, zaehlen=True)
    abgerufen = []

    async def pruefen(adresse):
        abgerufen.append(adresse)
        return Abrufergebnis(TOT, 404)

    dienst._pruefen = pruefen
    # Direkt, ohne Ereignisschleife mit derselben Uhr
    monkeypatch.setattr(modul.asyncio, "to_thread", _sofort)
    lauf = dienst.lauf()
    with pytest.raises(StopIteration):
        lauf.send(None)

    assert abgerufen == [links[0].adresse]
    # Der Stand der uebrigen bleibt
    repo.uebrige_loeschen.assert_called_once_with([h.id for h in links])
    repo.fehltag_zaehlen.assert_called_once_with([links[0].id], date(2026, 11, 22))


async def _sofort(funktion, *args):
    return funktion(*args)
