"""
Das Importskript mvp/scripts/manual/einwuerfe_importieren.py (#341): Liste lesen
und je Zeile einwerfen. Statt des BFF steht hier ein Client im Speicher; den Aufruf
ueber das echte BFF prueft tests/integration/api/test_einwuerfe_importieren_bff.py.
"""

import importlib.util
from pathlib import Path

import pytest

pytestmark = pytest.mark.unit

REPO_WURZEL = next(p for p in Path(__file__).parents if (p / "mvp").is_dir())
MANUAL = REPO_WURZEL / "mvp" / "scripts" / "manual"
SKRIPT = MANUAL / "einwuerfe_importieren.py"


@pytest.fixture(scope="module")
def skript():
    spec = importlib.util.spec_from_file_location("einwuerfe_importieren", SKRIPT)
    modul = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(modul)
    return modul


def _datei(tmp_path, name, inhalt):
    pfad = tmp_path / name
    pfad.write_text(inhalt, encoding="utf-8")
    return pfad


class TestCsvLesen:
    def test_link_und_hinweis_je_zeile(self, skript, tmp_path):
        pfad = _datei(
            tmp_path,
            "liste.csv",
            "link,hinweis\n"
            "https://example.org/a,Gute Zahl zur Wärmepumpe\n"
            "https://example.org/b,\n",
        )

        zeilen, fehler = skript.liste_lesen(pfad)

        assert fehler == []
        assert [(z.nummer, z.link, z.hinweis) for z in zeilen] == [
            (2, "https://example.org/a", "Gute Zahl zur Wärmepumpe"),
            (3, "https://example.org/b", None),
        ]

    def test_semikolon_und_ohne_hinweisspalte(self, skript, tmp_path):
        pfad = _datei(
            tmp_path, "liste.csv", "Link;Hinweis\nhttps://example.org/a;Zitat\n"
        )
        nur_link = _datei(tmp_path, "nur.csv", "link\n https://example.org/b \n")

        assert [(z.link, z.hinweis) for z in skript.liste_lesen(pfad)[0]] == [
            ("https://example.org/a", "Zitat")
        ]
        assert [(z.link, z.hinweis) for z in skript.liste_lesen(nur_link)[0]] == [
            ("https://example.org/b", None)
        ]

    def test_zeile_ohne_link_ist_fehler_leerzeile_nicht(self, skript, tmp_path):
        pfad = _datei(
            tmp_path,
            "liste.csv",
            "link,hinweis\n,nur ein Hinweis\n\nkein-link,x\nhttps://example.org/a,\n",
        )

        zeilen, fehler = skript.liste_lesen(pfad)

        assert [z.link for z in zeilen] == ["https://example.org/a"]
        assert [f.nummer for f in fehler] == [2, 4]

    def test_mehrzeiliger_hinweis_zaehlt_ab_seiner_ersten_zeile(self, skript, tmp_path):
        pfad = _datei(
            tmp_path,
            "liste.csv",
            'link,hinweis\nhttps://example.org/a,"erste\nzweite"\nkein-link,\n',
        )

        zeilen, fehler = skript.liste_lesen(pfad)

        assert [(z.nummer, z.hinweis) for z in zeilen] == [(2, "erste\nzweite")]
        assert [f.nummer for f in fehler] == [4]

    def test_ohne_spalte_link_bricht_ab(self, skript, tmp_path):
        pfad = _datei(tmp_path, "liste.csv", "url,text\nhttps://example.org/a,x\n")

        with pytest.raises(skript.ListeUnlesbar, match="link"):
            skript.liste_lesen(pfad)


class TestMarkdownLesen:
    def test_listenpunkte_mit_link_und_hinweis(self, skript, tmp_path):
        pfad = _datei(
            tmp_path,
            "liste.md",
            "# Fundstücke\n"
            "\n"
            "Etwas Fließtext mit https://example.org/kein-punkt\n"
            "- https://example.org/a\n"
            "* https://example.org/b – Gute Zahl zur Wärmepumpe\n"
            "1. [Studie zum Altbau](https://example.org/c): Seite 3\n"
            "+ <https://example.org/d>\n",
        )

        zeilen, fehler = skript.liste_lesen(pfad)

        assert fehler == []
        assert [(z.nummer, z.link, z.hinweis) for z in zeilen] == [
            (4, "https://example.org/a", None),
            (5, "https://example.org/b", "Gute Zahl zur Wärmepumpe"),
            (6, "https://example.org/c", "Studie zum Altbau: Seite 3"),
            (7, "https://example.org/d", None),
        ]

    def test_satzzeichen_und_klammern_gehoeren_nicht_zum_link(self, skript, tmp_path):
        pfad = _datei(
            tmp_path,
            "liste.md",
            "- siehe https://example.org/a.\n"
            "- https://example.org/b, Zitat\n"
            "- (https://example.org/c)\n"
            "- https://example.org/wiki/Foo_(Bar)\n"
            "- [Artikel](https://example.org/wiki/Baz_(Qux))\n",
        )

        zeilen, _ = skript.liste_lesen(pfad)

        assert [(z.link, z.hinweis) for z in zeilen] == [
            ("https://example.org/a", "siehe"),
            ("https://example.org/b", "Zitat"),
            ("https://example.org/c", None),
            ("https://example.org/wiki/Foo_(Bar)", None),
            ("https://example.org/wiki/Baz_(Qux)", "Artikel"),
        ]

    def test_listenpunkt_ohne_link_ist_fehler(self, skript, tmp_path):
        pfad = _datei(
            tmp_path, "liste.md", "- nur ein Gedanke\n- https://example.org/a\n"
        )

        zeilen, fehler = skript.liste_lesen(pfad)

        assert [z.link for z in zeilen] == ["https://example.org/a"]
        assert [f.nummer for f in fehler] == [1]


def test_beispieldateien_sind_lesbar_und_harmlos(skript):
    for name in ("einwuerfe_beispiel.csv", "einwuerfe_beispiel.md"):
        zeilen, fehler = skript.liste_lesen(MANUAL / name)

        assert zeilen and fehler == []
        assert all(
            z.link.startswith(("https://example.org/", "https://example.com/"))
            for z in zeilen
        )


class FangkorbImSpeicher:
    """Steht fuer das BFF: gleicher Link heisst hier wortgleich, das reicht fuer diese Tests."""

    def __init__(self, skript, vorhanden=(), scheitert_bei=()):
        self.skript = skript
        self.einwuerfe = [
            {"id": f"alt-{i}", "url": link, "status": status}
            for i, (link, status) in enumerate(vorhanden)
        ]
        self.scheitert_bei = set(scheitert_bei)

    def gleiche_einwuerfe(self, link):
        return [e for e in self.einwuerfe if e["url"] == link]

    def einwerfen(self, link, hinweis):
        if link in self.scheitert_bei:
            raise self.skript.ApiFehler(422, "zu lang")
        einwurf = {
            "id": f"neu-{len(self.einwuerfe)}",
            "url": link,
            "content": hinweis,
            "status": "open",
        }
        self.einwuerfe.append(einwurf)
        return einwurf["id"]


def _zeilen(skript, *eintraege):
    return [
        skript.Zeile(nummer, link, hinweis)
        for nummer, (link, hinweis) in enumerate(eintraege, start=2)
    ]


class TestImportieren:
    def test_legt_je_zeile_einen_einwurf_mit_hinweis_an(self, skript):
        fangkorb = FangkorbImSpeicher(skript)
        zeilen = _zeilen(
            skript, ("https://example.org/a", "Zitat"), ("https://example.org/b", None)
        )

        bericht = skript.importieren(zeilen, fangkorb)

        assert [(e["url"], e["content"]) for e in fangkorb.einwuerfe] == [
            ("https://example.org/a", "Zitat"),
            ("https://example.org/b", None),
        ]
        assert [z.nummer for z, _ in bericht.angelegt] == [2, 3]
        assert bericht.uebersprungen == [] and bericht.fehlgeschlagen == []

    def test_gleicher_link_wird_uebersprungen_und_gemeldet(self, skript):
        fangkorb = FangkorbImSpeicher(
            skript, vorhanden=[("https://example.org/a", "discarded")]
        )
        zeilen = _zeilen(skript, ("https://example.org/a", "nochmal"))

        bericht = skript.importieren(zeilen, fangkorb)

        assert len(fangkorb.einwuerfe) == 1
        ((zeile, grund),) = bericht.uebersprungen
        assert zeile.nummer == 2
        assert "alt-0" in grund and "verworfen" in grund

    def test_gleicher_link_zweimal_in_der_liste_nur_einmal(self, skript):
        fangkorb = FangkorbImSpeicher(skript)
        zeilen = _zeilen(
            skript, ("https://example.org/a", None), ("https://example.org/a", None)
        )

        bericht = skript.importieren(zeilen, fangkorb)

        assert len(fangkorb.einwuerfe) == 1
        assert [z.nummer for z, _ in bericht.uebersprungen] == [3]

    def test_trockenlauf_legt_nichts_an_meldet_aber_dasselbe(self, skript):
        fangkorb = FangkorbImSpeicher(
            skript, vorhanden=[("https://example.org/a", "open")]
        )
        zeilen = _zeilen(
            skript,
            ("https://example.org/a", None),
            ("https://example.org/b", None),
            ("https://example.org/b", None),
        )

        bericht = skript.importieren(zeilen, fangkorb, trockenlauf=True)

        assert len(fangkorb.einwuerfe) == 1
        assert [(z.nummer, einwurf_id) for z, einwurf_id in bericht.angelegt] == [
            (3, None)
        ]
        assert [z.nummer for z, _ in bericht.uebersprungen] == [2, 4]

    def test_abgelehnte_zeile_haelt_den_rest_nicht_auf(self, skript):
        fangkorb = FangkorbImSpeicher(skript, scheitert_bei=["https://example.org/a"])
        zeilen = _zeilen(
            skript, ("https://example.org/a", None), ("https://example.org/b", None)
        )

        bericht = skript.importieren(zeilen, fangkorb)

        assert [z.nummer for z, _ in bericht.fehlgeschlagen] == [2]
        assert [z.nummer for z, _ in bericht.angelegt] == [3]

    @pytest.mark.parametrize("status", [401, 403])
    def test_ohne_gueltige_anmeldung_bricht_der_lauf_ab(self, skript, status):
        """Sonst scheiterte jede Zeile einzeln, und der Bericht saehe nach Daten aus."""

        class Abgemeldet(FangkorbImSpeicher):
            def gleiche_einwuerfe(self, link):
                raise self.skript.ApiFehler(status, "Unauthorized")

        zeilen = _zeilen(
            skript, ("https://example.org/a", None), ("https://example.org/b", None)
        )

        bericht = skript.importieren(zeilen, Abgemeldet(skript))

        assert bericht.abbruch[0].nummer == 2
        assert bericht.angelegt == [] and bericht.fehlgeschlagen == []


class TestLimits:
    """429: das Rate-Limit geht nach einer Minute vorbei, der Tagesdeckel erst morgen."""

    def _fangkorb(self, skript, ablehnungen, kennung):
        class Gedrosselt(FangkorbImSpeicher):
            rest = ablehnungen

            def einwerfen(self, link, hinweis):
                if self.rest:
                    self.rest -= 1
                    raise self.skript.ApiFehler(429, "zu viel", kennung)
                return super().einwerfen(link, hinweis)

        return Gedrosselt(skript)

    def _drei(self, skript):
        return _zeilen(skript, *((f"https://example.org/{i}", None) for i in "abc"))

    def test_rate_limit_wartet_und_macht_weiter(self, skript):
        fangkorb = self._fangkorb(skript, 2, "TOO_MANY_REQUESTS")
        gewartet = []

        bericht = skript.importieren(
            self._drei(skript), fangkorb, warten=gewartet.append
        )

        assert gewartet == [skript.WARTEN_NACH_LIMIT] * 2
        assert len(bericht.angelegt) == 3 and bericht.fehlgeschlagen == []

    def test_stundenlimit_beendet_den_lauf_und_nennt_den_rest(self, skript):
        fangkorb = self._fangkorb(skript, 99, "TOO_MANY_REQUESTS")

        bericht = skript.importieren(
            self._drei(skript), fangkorb, warten=lambda s: None
        )

        assert fangkorb.rest == 99 - skript.VERSUCHE_BEI_LIMIT
        assert [z.nummer for z, _ in bericht.fehlgeschlagen] == [2, 3, 4]
        assert all("Stundenlimit" in grund for _, grund in bericht.fehlgeschlagen)

    def test_tagesdeckel_endet_sofort_ohne_warten(self, skript):
        from middleware.tagesdeckel import TAGESDECKEL_KENNUNG

        fangkorb = self._fangkorb(skript, 99, TAGESDECKEL_KENNUNG)
        gewartet = []

        bericht = skript.importieren(
            self._drei(skript), fangkorb, warten=gewartet.append
        )

        assert gewartet == [] and fangkorb.rest == 98
        assert [z.nummer for z, _ in bericht.fehlgeschlagen] == [2, 3, 4]
        assert all("Tagesdeckel" in grund for _, grund in bericht.fehlgeschlagen)


class TestBffFangkorb:
    def test_einwurf_traegt_den_weg_import(self, skript, monkeypatch):
        fangkorb = skript.BffFangkorb("http://localhost:5054")
        gesendet = []
        monkeypatch.setattr(
            fangkorb,
            "_anfrage",
            lambda methode, pfad, daten: gesendet.append(daten) or {"id": "1"},
        )

        assert fangkorb.einwerfen("https://example.org/a", "Zitat") == "1"
        assert gesendet == [
            {
                "url": "https://example.org/a",
                "source_channel": "import",
                "cc0_wortlaut": "2026-11-20-formular",
                "content": "Zitat",
            }
        ]

    def test_felder_passen_zur_route_und_ergeben_ein_goldnugget(
        self, skript, monkeypatch
    ):
        from domain.models.einwurf import EinwurfArt, EinwurfWeg
        from dtos.einwurf import EinwerfenRequest

        fangkorb = skript.BffFangkorb("http://localhost:5054")
        gesendet = []
        monkeypatch.setattr(
            fangkorb,
            "_anfrage",
            lambda methode, pfad, daten: gesendet.append(daten) or {"id": "1"},
        )
        fangkorb.einwerfen("https://example.org/a", "Zitat")

        anfrage = EinwerfenRequest(**gesendet[0])

        assert set(gesendet[0]) <= set(EinwerfenRequest.model_fields)
        assert anfrage.art == EinwurfArt.GOLD
        assert anfrage.source_channel == EinwurfWeg.IMPORT
        assert (anfrage.url, anfrage.content) == ("https://example.org/a", "Zitat")

    def test_cc0_kennung_wie_das_formular(self, skript):
        """Dieselbe Kennung wie im Frontend; aendert sie sich dort, faellt es hier auf."""
        quelle = (
            REPO_WURZEL
            / "mvp/frontend/gutgesagt-frontend/src/app/shared/consent-hinweis.ts"
        ).read_text(encoding="utf-8")

        assert f"'{skript.CC0_WORTLAUT}'" in quelle

    def test_fehlende_art9_einwilligung_nennt_den_weg(self, skript, monkeypatch):
        """Ohne Einwilligung antwortet das Einwerfen mit 403 (#489)."""
        fangkorb = skript.BffFangkorb("http://localhost:5054")

        def gesperrt(methode, pfad, daten):
            raise skript.ApiFehler(403, "art9_einwilligung_fehlt")

        monkeypatch.setattr(fangkorb, "_anfrage", gesperrt)

        with pytest.raises(skript.ApiFehler, match="/einwilligung"):
            fangkorb.einwerfen("https://example.org/a", None)

    def test_login_404_nennt_die_ursache(self, skript, monkeypatch):
        """Ist die Direktanmeldung aus, antwortet das BFF mit 404."""
        fangkorb = skript.BffFangkorb("http://localhost:5054")

        def nicht_gefunden(methode, pfad, daten):
            raise skript.ApiFehler(404, "Not Found")

        monkeypatch.setattr(fangkorb, "_anfrage", nicht_gefunden)

        with pytest.raises(skript.ApiFehler, match="GUTGESAGT_SITZUNG"):
            fangkorb.anmelden("konto@example.org", "geheim")


def _http_fehler(body):
    import io
    import urllib.error

    return urllib.error.HTTPError(
        "http://localhost:5054/x", 422, "Unprocessable Entity", {}, io.BytesIO(body)
    )


class TestFehlertext:
    def test_detail_der_api(self, skript):
        fehler = _http_fehler(b'{"detail": "Link zu lang"}')
        assert skript._fehlertext(fehler) == ("Link zu lang", None)

    def test_validierungsfehler_von_fastapi(self, skript):
        fehler = _http_fehler(b'{"detail": [{"msg": "zu lang"}, {"msg": "kein Link"}]}')
        assert skript._fehlertext(fehler) == ("zu lang; kein Link", None)

    def test_kennung_des_tagesdeckels(self, skript):
        fehler = _http_fehler(b'{"detail": "Schluss", "error": "TAGESDECKEL"}')
        assert skript._fehlertext(fehler) == ("Schluss", "TAGESDECKEL")

    def test_ohne_json_nur_der_http_grund_nie_der_body(self, skript):
        fehler = _http_fehler(b"<html>Cookie: geheim</html>")
        assert skript._fehlertext(fehler) == ("Unprocessable Entity", None)


class TestAdresse:
    @pytest.mark.parametrize(
        "adresse",
        [
            "http://localhost:5054",
            "http://127.0.0.1:8080",
            "https://gutgesagt.example.org",
        ],
    )
    def test_https_oder_lokal(self, skript, adresse):
        assert skript._adresse_pruefen(adresse) is None

    @pytest.mark.parametrize(
        "adresse", ["http://gutgesagt.example.org", "ftp://localhost", "localhost:5054"]
    )
    def test_kein_passwort_im_klartext_ins_netz(self, skript, adresse):
        assert skript._adresse_pruefen(adresse)

    def test_main_bricht_vor_der_anmeldung_ab(
        self, skript, tmp_path, monkeypatch, capsys
    ):
        liste = _datei(tmp_path, "liste.csv", "link\nhttps://example.org/a\n")
        monkeypatch.delenv("GUTGESAGT_SITZUNG", raising=False)
        monkeypatch.setenv("GUTGESAGT_PASSWORT", "egal")

        ergebnis = skript.main(
            [
                str(liste),
                "--email",
                "konto@example.org",
                "--adresse",
                "http://example.org",
            ]
        )

        assert ergebnis == 2
        assert "nur https" in capsys.readouterr().err


GEHEIM = "geheimer-wert"


@pytest.fixture
def bff():
    """
    Ein kleiner Server in der Rolle des BFF: ``antworten`` ordnet einem Pfad Status und
    Koerper zu (dict als JSON, sonst HTML) oder einen Iterator davon, ``anfragen`` sammelt (Pfad, Cookie).
    """
    import http.server
    import json
    import threading
    from types import SimpleNamespace

    stand = SimpleNamespace(
        anfragen=[],
        antworten={
            "/api/user-info": (
                200,
                {"isAuthenticated": True, "userName": "Startkonto 1"},
            ),
            "/api/v1/rawinput/gleicherLink": (200, {"results": []}),
            "/api/v1/rawinput/addRawInput": (201, {"id": "neu-1"}),
        },
    )

    class Handler(http.server.BaseHTTPRequestHandler):
        def _antworten(self):
            self.rfile.read(int(self.headers.get("Content-Length") or 0))
            stand.anfragen.append((self.path, self.headers.get("Cookie")))
            antwort = stand.antworten[self.path]
            status, koerper = antwort if isinstance(antwort, tuple) else next(antwort)
            ist_json = isinstance(koerper, dict)
            self.send_response(status)
            if status == 302:
                self.send_header("Location", "https://anderswo.example.org/login")
            self.send_header(
                "Content-Type", "application/json" if ist_json else "text/html"
            )
            self.end_headers()
            self.wfile.write((json.dumps(koerper) if ist_json else koerper).encode())

        do_GET = do_POST = _antworten

        def log_message(self, *args):
            pass

    server = http.server.HTTPServer(("127.0.0.1", 0), Handler)
    threading.Thread(target=server.serve_forever, daemon=True).start()
    stand.adresse = f"http://127.0.0.1:{server.server_port}"
    yield stand
    server.shutdown()
    server.server_close()


class TestSitzung:
    """Der ganze Aufruf mit Sitzungs-Cookie gegen einen Server im Test."""

    @pytest.fixture
    def aufrufen(self, skript, bff, tmp_path, monkeypatch, capsys):
        monkeypatch.setenv("GUTGESAGT_SITZUNG", GEHEIM)
        liste = _datei(tmp_path, "liste.csv", "link\nhttps://example.org/a\n")

        def aufruf(*optionen):
            code = skript.main([str(liste), "--adresse", bff.adresse, *optionen])
            ausgabe = capsys.readouterr()
            assert GEHEIM not in ausgabe.out + ausgabe.err
            return code, ausgabe

        return aufruf

    def test_wirft_mit_dem_cookie_ein(self, aufrufen, bff):
        code, ausgabe = aufrufen()

        assert code == 0
        assert "Angemeldet als Startkonto 1" in ausgabe.out
        assert "eingeworfen als neu-1" in ausgabe.out
        assert bff.anfragen == [
            (pfad, f"GutGesagtAuthCookie={GEHEIM}")
            for pfad in (
                "/api/user-info",
                "/api/v1/rawinput/gleicherLink",
                "/api/v1/rawinput/addRawInput",
            )
        ]

    def test_cookie_aus_datei(self, aufrufen, bff, tmp_path, monkeypatch):
        monkeypatch.delenv("GUTGESAGT_SITZUNG")
        zeile = f"Cookie: GutGesagtAuthCookie={GEHEIM}; GutGesagtAuthCookieC1=mehr\n"
        datei = _datei(tmp_path, "sitzung.txt", zeile)

        assert aufrufen("--sitzung-datei", str(datei))[0] == 0
        assert bff.anfragen[0][1] == zeile[len("Cookie: ") :].strip()

    def test_trockenlauf_wirft_nichts_ein(self, aufrufen, bff):
        code, ausgabe = aufrufen("--trockenlauf")

        assert code == 0
        assert "Trockenlauf, wuerden eingeworfen: 1" in ausgabe.out
        assert "/api/v1/rawinput/addRawInput" not in [p for p, _ in bff.anfragen]

    def test_abgelaufenes_cookie_bricht_vor_der_ersten_zeile_ab(self, aufrufen, bff):
        # Das BFF antwortet Besuchern mit 200 und isAuthenticated: false.
        bff.antworten["/api/user-info"] = (200, {"isAuthenticated": False})

        code, ausgabe = aufrufen()

        assert code == 2
        assert "Sitzung abgelaufen" in ausgabe.err
        assert len(bff.anfragen) == 1

    def test_mitten_im_lauf_abgelaufen_nennt_was_eingeworfen_ist(
        self, aufrufen, bff, tmp_path
    ):
        zeilen = "".join(f"https://example.org/{i}\n" for i in "abc")
        _datei(tmp_path, "liste.csv", "link\n" + zeilen)
        gut = (201, {"id": "neu-1"})
        # Die erste Zeile geht durch, danach ist die Sitzung weg.
        bff.antworten["/api/v1/rawinput/addRawInput"] = iter([gut, (401, {})])

        code, ausgabe = aufrufen()

        assert code == 2
        assert "Zeile 2: eingeworfen als neu-1: https://example.org/a" in ausgabe.out
        assert "eingeworfen: 1," in ausgabe.out
        assert "Abgebrochen bei Zeile 3" in ausgabe.err
        assert "Cookie neu holen" in ausgabe.err
        assert [p for p, _ in bff.anfragen].count("/api/v1/rawinput/addRawInput") == 2

    def test_cookie_statt_dateipfad_steht_nicht_in_der_meldung(self, aufrufen):
        code, ausgabe = aufrufen("--sitzung-datei", GEHEIM)

        assert code == 2
        assert "nicht lesbar" in ausgabe.err

    @pytest.mark.parametrize(
        "detail", ["art9_einwilligung_fehlt", "nutzungsbedingungen_fehlen"]
    )
    def test_fehlende_einwilligung(self, aufrufen, bff, detail):
        bff.antworten["/api/v1/rawinput/addRawInput"] = (
            403,
            {"detail": detail},
        )

        code, ausgabe = aufrufen()

        assert code == 2
        assert "/einwilligung" in ausgabe.err

    def test_tagesdeckel(self, aufrufen, bff):
        bff.antworten["/api/v1/rawinput/addRawInput"] = (
            429,
            {"detail": "Für heute ist Schluss", "error": "TAGESDECKEL"},
        )

        code, ausgabe = aufrufen()

        assert code == 1
        assert "Tagesdeckel des Kontos erreicht" in ausgabe.out

    def test_folgt_keiner_weiterleitung(self, aufrufen, bff):
        # urllib kopierte sonst das Cookie auf die neue Adresse.
        bff.antworten["/api/user-info"] = (302, "")

        code, ausgabe = aufrufen()

        assert code == 2
        assert "anderswo.example.org" in ausgabe.err

    def test_frontend_statt_bff(self, aufrufen, bff):
        bff.antworten["/api/user-info"] = (200, f"<html>{GEHEIM}</html>")

        code, ausgabe = aufrufen()

        assert code == 2
        assert "Frontend" in ausgabe.err

    def test_nicht_email_und_sitzung_zugleich(self, aufrufen):
        with pytest.raises(SystemExit):
            aufrufen("--email", "konto@example.org")

    def test_ohne_anmeldung_kein_trockenlauf(self, aufrufen, monkeypatch):
        monkeypatch.delenv("GUTGESAGT_SITZUNG")
        with pytest.raises(SystemExit):
            aufrufen("--trockenlauf")

    @pytest.mark.parametrize("eingabe", ["", "  ", "a\nb", "a\rb", "wert…"])
    def test_leer_oder_mit_umbruch_abgelehnt(self, skript, eingabe):
        with pytest.raises(skript.ApiFehler):
            skript.BffFangkorb("https://x.example.org").sitzung_nutzen(eingabe)


class TestDirektanmeldung:
    """Mail und Passwort, nur fuer den Dev-Stack."""

    @pytest.fixture
    def aufrufen(self, skript, bff, tmp_path, monkeypatch):
        monkeypatch.delenv("GUTGESAGT_SITZUNG", raising=False)
        monkeypatch.setenv("GUTGESAGT_PASSWORT", "egal")
        liste = _datei(tmp_path, "liste.csv", "link\nhttps://example.org/a\n")
        argumente = [str(liste), "--email", "konto@example.org"]
        return lambda: skript.main([*argumente, "--adresse", bff.adresse])

    def test_wirft_ein(self, aufrufen, bff):
        bff.antworten["/api/auth/login/managed"] = (200, {})

        assert aufrufen() == 0
        assert bff.anfragen[-1][0] == "/api/v1/rawinput/addRawInput"

    def test_falsches_passwort_spricht_nicht_vom_cookie(self, aufrufen, bff, capsys):
        bff.antworten["/api/auth/login/managed"] = (401, {})

        assert aufrufen() == 2
        fehler = capsys.readouterr().err
        assert "Passwort falsch" in fehler and "Cookie" not in fehler
