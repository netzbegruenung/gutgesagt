"""
Sicherer Abruf fuer "Herkunft pruefen" (#759): Ergebnisse gegen einen lokalen
Mock-Server, keine fremden Seiten. Der Mock-Server laeuft auf 127.0.0.1 und ist unter
Testnamen (*.test) erreichbar: Die Tests ersetzen die Namensaufloesung und lassen nur
diese eine Adresse zu. Was gesperrt sein muss (interne Adressen, Weiterleitung nach
innen, falsches Schema), pruefen sie mit der echten Regel ``adresse_erlaubt``.
"""

import asyncio
import errno
import http.server
import socket
import ssl
import threading
import time

import httpcore
import pytest

from utils import sicherer_abruf
from utils.sicherer_abruf import (
    AUSGELASSEN,
    FEHLER,
    GESPERRT,
    NICHT_ERREICHBAR,
    OK,
    TOT,
    ROBOTS,
    UMGEZOGEN,
    USER_AGENT,
    ZEITUEBERSCHREITUNG,
    Linkpruefer,
    adresse_erlaubt,
    neuer_pool,
)

pytestmark = pytest.mark.unit

MOCK = "127.0.0.1"


class _Handler(http.server.BaseHTTPRequestHandler):
    # Ohne robots.txt, die steht in ``robots``
    anfragen: list = []
    robots: list = []
    cookies: list = []

    def _robots(self):
        host = self.headers.get("Host", "").split(":")[0]
        type(self).robots.append(host)
        port = self.server.server_address[1]
        inhalt = {
            "robots-nein.test": b"User-agent: *\nDisallow: /gesperrt\n",
            "robots-nur-uns.test": b"User-agent: GutGesagt-Herkunftspruefung\nDisallow: /\n",
            "robots-bom.test": b"\xef\xbb\xbfUser-agent: *\nDisallow: /\n",
            "robots-riesig.test": b"#" * 600_000 + b"\nUser-agent: *\nDisallow: /\n",
            "robots-gross.test": b"#" * 500 * 1024 + b"\nUser-agent: *\nDisallow: /\n",
            # Die Grenze liegt mitten in "Disallow: /geheim"
            "robots-schnitt.test": b"User-agent: *\n#".ljust(512 * 1024 - 12, b"#")
            + b"\nDisallow: /geheim\n",
            "robots-muster.test": b"User-agent: *\nAllow: /\nDisallow: /*.pdf$\n",
        }.get(host, b"")
        if host == "robots-innen.test":
            self.send_response(302)
            self.send_header("Location", f"http://intern.test:{port}/robots.txt")
            self.end_headers()
            return
        status = {"robots-500.test": 500, "robots-429.test": 429, "neu.test": 404}
        self.send_response(status.get(host, 200))
        self.send_header("Content-Length", str(len(inhalt)))
        self.end_headers()
        try:
            self.wfile.write(inhalt)
        except OSError:
            pass  # Der Abruf hoert an der Groessengrenze auf

    def _antworten(self):
        type(self).cookies.append(self.headers.get("Cookie"))
        if self.path == "/robots.txt":
            return self._robots()
        type(self).anfragen.append(
            (self.command, self.path, self.headers.get("User-Agent"))
        )
        pfad = self.path
        if pfad == "/langsam":
            time.sleep(2)
        weiter = {
            "/umzug": "http://neu.test:{port}/ziel",
            "/slash": "/slash/",
            "/https": "http://quelle.test:{port}/https-ziel",
            "/nach-innen": "http://intern.test:{port}/",
            "/nach-loopback": "http://127.0.0.1:{port}/",
            "/nach-ftp": "ftp://quelle.test/datei",
            "/schleife": "/schleife",
            "/zu-bremst": "http://neu.test:{port}/bremst",
            "/ziel-unlesbar": "http://[kaputt",
            "/zu-tot": "/weg",
            "/anderer-port": "http://quelle.test:6379/",
        }
        if pfad in weiter:
            self.send_response(301)
            self.send_header(
                "Location", weiter[pfad].format(port=self.server.server_address[1])
            )
            self.send_header("Set-Cookie", "wer=du; Path=/")
            self.end_headers()
            return
        if pfad == "/ohne-location":
            self.send_response(302)
            self.send_header("Content-Length", "0")
            self.end_headers()
            return
        if pfad == "/bremst":
            self.send_response(429)
            self.send_header("Content-Length", "0")
            self.end_headers()
            return
        if pfad == "/nur-get" and self.command == "HEAD":
            self.send_response(405)
            self.end_headers()
            return
        status = {"/weg": 404, "/entfernt": 410, "/kaputt": 500}.get(pfad, 200)
        self.send_response(status)
        self.send_header("Content-Length", "0")
        self.end_headers()

    do_HEAD = _antworten
    do_GET = _antworten

    def log_message(self, *args):
        pass


@pytest.fixture(scope="module")
def _mock_server():
    srv = http.server.ThreadingHTTPServer((MOCK, 0), _Handler)
    faden = threading.Thread(target=srv.serve_forever, daemon=True)
    faden.start()
    yield srv.server_address[1]
    srv.shutdown()


@pytest.fixture
def server(_mock_server, monkeypatch):
    """Port des Mock-Servers; nur fuer den Test zusaetzlich erlaubt."""
    monkeypatch.setattr(
        sicherer_abruf,
        "ERLAUBTE_PORTS",
        sicherer_abruf.ERLAUBTE_PORTS | {_mock_server},
    )
    return _mock_server


def _aufloesen(tabelle):
    async def aufloesen(host, port):
        if host not in tabelle:
            raise socket.gaierror(socket.EAI_NONAME, "unbekannt")
        return tabelle[host]

    return aufloesen


NAMEN = {
    "quelle.test": [MOCK],
    "neu.test": [MOCK],
    "intern.test": ["10.0.0.7"],
    "robots-nein.test": [MOCK],
    "robots-nur-uns.test": [MOCK],
    "robots-riesig.test": [MOCK],
    "robots-gross.test": [MOCK],
    "robots-schnitt.test": [MOCK],
    "robots-muster.test": [MOCK],
    "robots-innen.test": [MOCK],
    "robots-500.test": [MOCK],
    "robots-429.test": [MOCK],
    "robots-bom.test": [MOCK],
    "gemischt.test": ["93.184.216.34", MOCK],
}


def _pruefen(url, erlaubt=lambda ip: ip == MOCK, abstand=0, **kw):
    async def lauf():
        pool = neuer_pool(erlaubt, _aufloesen(NAMEN))
        try:
            return await Linkpruefer(pool, abstand).pruefen(url, **kw)
        finally:
            await pool.aclose()

    return asyncio.run(lauf())


class TestErgebnisse:
    def test_ok(self, server):
        assert _pruefen(f"http://quelle.test:{server}/").ergebnis == OK

    def test_umgezogen_mit_ziel(self, server):
        e = _pruefen(f"http://quelle.test:{server}/umzug")
        assert (e.ergebnis, e.http_status) == (UMGEZOGEN, 200)
        assert e.ziel == f"http://neu.test:{server}/ziel"

    def test_nur_schraegstrich_ist_kein_umzug(self, server):
        assert _pruefen(f"http://quelle.test:{server}/slash").ergebnis == OK

    @pytest.mark.parametrize("pfad, status", [("/weg", 404), ("/entfernt", 410)])
    def test_tot(self, server, pfad, status):
        e = _pruefen(f"http://quelle.test:{server}{pfad}")
        assert (e.ergebnis, e.http_status) == (TOT, status)

    def test_weiterleitung_auf_tote_seite_nennt_das_ziel(self, server):
        e = _pruefen(f"http://quelle.test:{server}/zu-tot")
        assert e.ergebnis == TOT
        assert e.ziel == f"http://quelle.test:{server}/weg"

    def test_serverfehler(self, server):
        e = _pruefen(f"http://quelle.test:{server}/kaputt")
        assert (e.ergebnis, e.http_status) == (FEHLER, 500)

    def test_ohne_head_fragt_get_nach(self, server):
        _Handler.anfragen.clear()
        assert _pruefen(f"http://quelle.test:{server}/nur-get").ergebnis == OK
        assert [a[0] for a in _Handler.anfragen] == ["HEAD", "GET"]

    def test_umleitung_ohne_ziel_ist_fehler(self, server):
        e = _pruefen(f"http://quelle.test:{server}/ohne-location")
        assert (e.ergebnis, e.http_status) == (FEHLER, 302)

    def test_bei_429_kein_zweiter_abruf(self, server):
        _Handler.anfragen.clear()
        e = _pruefen(f"http://quelle.test:{server}/bremst")
        assert (e.ergebnis, e.http_status) == (FEHLER, 429)
        assert [a[0] for a in _Handler.anfragen] == ["HEAD"]

    def test_zweite_adresse_wenn_die_erste_nicht_antwortet(self, server):
        """Dual-Stack ohne Route: die naechste geprueften Adresse versuchen."""
        NAMEN["zwei.test"] = ["127.0.0.2", MOCK]
        try:
            e = _pruefen(
                f"http://zwei.test:{server}/",
                erlaubt=lambda ip: ip in ("127.0.0.2", MOCK),
            )
        finally:
            del NAMEN["zwei.test"]
        assert e.ergebnis == OK

    def test_schleife_bricht_ab(self, server):
        assert _pruefen(f"http://quelle.test:{server}/schleife").ergebnis == FEHLER

    def test_unlesbares_ziel_bricht_den_lauf_nicht_ab(self, server):
        e = _pruefen(f"http://quelle.test:{server}/ziel-unlesbar")
        assert e.ergebnis == FEHLER

    def test_roher_tls_fehler_beim_lesen_ist_fehler(self, server, monkeypatch):
        """
        Verlangt ein Server mit TLS 1.3 ein Client-Zertifikat, wirft erst das Lesen, und
        httpcore reicht den ssl.SSLError unveraendert durch. Der naechste Link geht wieder.
        """

        class Strom(httpcore.AsyncNetworkStream):
            async def write(self, buffer, timeout=None):
                pass

            async def read(self, max_bytes, timeout=None):
                raise ssl.SSLError(1, "TLSV13_ALERT_CERTIFICATE_REQUIRED")

            async def aclose(self):
                pass

            def get_extra_info(self, info):
                return None

        async def lauf():
            pool = neuer_pool(lambda ip: ip == MOCK, _aufloesen(NAMEN))
            pruefer = Linkpruefer(pool, 0)
            echt = httpcore.AnyIOBackend.connect_tcp

            async def gestoert(*args, **kw):
                return Strom()

            try:
                monkeypatch.setattr(httpcore.AnyIOBackend, "connect_tcp", gestoert)
                erstes = await pruefer.pruefen(f"http://neu.test:{server}/")
                monkeypatch.setattr(httpcore.AnyIOBackend, "connect_tcp", echt)
                zweites = await pruefer.pruefen(f"http://quelle.test:{server}/")
                return erstes.ergebnis, zweites.ergebnis
            finally:
                await pool.aclose()

        assert asyncio.run(lauf()) == (FEHLER, OK)

    def test_unbekannter_name_nicht_erreichbar(self, server):
        e = _pruefen(f"http://gibt-es-nicht.test:{server}/")
        assert e.ergebnis == NICHT_ERREICHBAR

    def test_zeitgrenze(self, server, monkeypatch):
        monkeypatch.setattr(sicherer_abruf, "SCHRITT_SEKUNDEN", 0.3)
        e = _pruefen(f"http://quelle.test:{server}/langsam", gesamt_sekunden=5)
        assert e.ergebnis == ZEITUEBERSCHREITUNG

    def test_zeitgrenze_fuer_den_ganzen_abruf(self, server):
        e = _pruefen(f"http://quelle.test:{server}/langsam", gesamt_sekunden=0.3)
        assert e.ergebnis == ZEITUEBERSCHREITUNG

    def test_abgelehnte_verbindung_nicht_erreichbar(self, server, monkeypatch):
        monkeypatch.setattr(sicherer_abruf, "ERLAUBTE_PORTS", {1})
        assert _pruefen("http://quelle.test:1/").ergebnis == NICHT_ERREICHBAR

    @pytest.mark.parametrize(
        "fehler",
        [
            socket.gaierror(socket.EAI_AGAIN, "spaeter"),
            socket.gaierror(socket.EAI_FAIL, "gestoert"),
            OSError(errno.EMFILE, "zu viele Dateien"),
        ],
    )
    def test_eigener_resolver_gestoert_ist_kein_fehlschlag(self, fehler):
        async def aufloesen(host, port):
            raise fehler

        async def lauf():
            pool = neuer_pool(adresse_erlaubt, aufloesen)
            try:
                return await Linkpruefer(pool, 0).pruefen("http://quelle.test/")
            finally:
                await pool.aclose()

        assert asyncio.run(lauf()).ergebnis == FEHLER

    def test_keine_route_ist_kein_fehlschlag(self, monkeypatch):
        """Etwa eine Firewall am eigenen Server oder keine IPv6-Route."""

        async def connect_tcp(self, *args, **kw):
            raise httpcore.ConnectError("x") from OSError(errno.ENETUNREACH, "x")

        monkeypatch.setattr(httpcore.AnyIOBackend, "connect_tcp", connect_tcp)
        assert _pruefen("http://quelle.test/").ergebnis == FEHLER

    def test_tls_fehler_ist_fehler_nicht_unerreichbar(self, server):
        """Der Server ist da, nur ohne gueltiges TLS: Das zaehlt nicht als Fehltag."""
        assert _pruefen(f"https://quelle.test:{server}/").ergebnis == FEHLER

    def test_keine_cookies_auch_nicht_nach_weiterleitung(self, server):
        _Handler.cookies.clear()
        _pruefen(f"http://quelle.test:{server}/slash")
        assert len(_Handler.cookies) >= 3 and set(_Handler.cookies) == {None}

    def test_user_agent_ohne_personendaten(self, server):
        _Handler.anfragen.clear()
        _pruefen(f"http://quelle.test:{server}/")
        assert {a[2] for a in _Handler.anfragen} == {USER_AGENT}
        assert USER_AGENT == "GutGesagt-Herkunftspruefung/1.0"


class TestHoeflich:
    def test_robots_verbietet_den_pfad(self, server):
        _Handler.anfragen.clear()
        e = _pruefen(f"http://robots-nein.test:{server}/gesperrt/seite")
        assert e.ergebnis == ROBOTS
        assert _Handler.anfragen == []
        assert _pruefen(f"http://robots-nein.test:{server}/frei").ergebnis == OK

    def test_robots_nennt_unser_werkzeug(self, server):
        assert _pruefen(f"http://robots-nur-uns.test:{server}/").ergebnis == ROBOTS

    @pytest.mark.parametrize("host", ["robots-500.test", "robots-429.test"])
    def test_robots_gestoert_oder_gebremst_kein_abruf(self, server, host):
        _Handler.anfragen.clear()
        assert _pruefen(f"http://{host}:{server}/").ergebnis == ROBOTS
        assert _Handler.anfragen == []

    def test_robots_mit_bom(self, server):
        assert _pruefen(f"http://robots-bom.test:{server}/").ergebnis == ROBOTS

    def _nacheinander(self, urls, **kw):
        async def lauf():
            pool = neuer_pool(lambda ip: ip == MOCK, _aufloesen(NAMEN))
            pruefer = Linkpruefer(pool, 0)
            try:
                return [(await pruefer.pruefen(u, **kw)).ergebnis for u in urls]
            finally:
                await pool.aclose()

        return asyncio.run(lauf())

    def test_gebremster_host_ruht_auch_hinter_weiterleitungen(self, server):
        _Handler.anfragen.clear()
        ergebnisse = self._nacheinander(
            [
                f"http://quelle.test:{server}/zu-bremst",
                f"http://neu.test:{server}/ziel",
                f"http://quelle.test:{server}/umzug",
                f"http://quelle.test:{server}/",
            ]
        )
        assert ergebnisse == [FEHLER, AUSGELASSEN, AUSGELASSEN, OK]
        # An neu.test ging nur die eine Anfrage, die 429 bekam
        assert [a[1] for a in _Handler.anfragen] == [
            "/zu-bremst",
            "/bremst",
            "/umzug",
            "/",
        ]

    def test_429_auf_robots_laesst_den_host_ruhen(self, server):
        _Handler.robots.clear()
        url = f"http://robots-429.test:{server}/"
        assert self._nacheinander([url, url + "b"])[0] == ROBOTS
        assert _Handler.robots == ["robots-429.test"]

    @pytest.mark.parametrize("schritt, gesamt", [(0.2, 5), (8, 0.2)])
    def test_host_ohne_antwort_ruht_nach_zwei_versuchen(
        self, server, monkeypatch, schritt, gesamt
    ):
        """Ein haengender Host darf den Lauf nicht je Link aufhalten."""
        monkeypatch.setattr(sicherer_abruf, "SCHRITT_SEKUNDEN", schritt)
        url = f"http://quelle.test:{server}/langsam"
        assert self._nacheinander([url] * 4, gesamt_sekunden=gesamt) == [
            ZEITUEBERSCHREITUNG,
            ZEITUEBERSCHREITUNG,
            AUSGELASSEN,
            AUSGELASSEN,
        ]

    def test_robots_fehlt_alles_erlaubt(self, server):
        assert _pruefen(f"http://neu.test:{server}/ziel").ergebnis == OK

    def test_robots_weiterleitung_nach_innen_wird_nicht_verfolgt(self, server):
        _Handler.robots.clear()
        assert _pruefen(f"http://robots-innen.test:{server}/").ergebnis == OK
        assert _Handler.robots == ["robots-innen.test"]

    def test_robots_nur_bis_zur_groessengrenze_gelesen(self, server):
        """Das Verbot steht hinter der Grenze und wird nicht mehr gelesen."""
        assert _pruefen(f"http://robots-riesig.test:{server}/").ergebnis == OK

    def test_robots_mit_500_kib_ganz_gelesen(self, server):
        assert _pruefen(f"http://robots-gross.test:{server}/").ergebnis == ROBOTS

    def test_robots_angeschnittene_zeile_gilt_nicht(self, server):
        """Aus "Disallow: /geheim" darf an der Grenze nicht "Disallow: /" werden."""
        assert _pruefen(f"http://robots-schnitt.test:{server}/").ergebnis == OK

    def test_robots_muster(self, server):
        basis = f"http://robots-muster.test:{server}"
        assert self._nacheinander([f"{basis}/a.pdf", f"{basis}/a"]) == [ROBOTS, OK]

    def test_robots_je_host_einmal_je_lauf_mit_pause(self, server):
        _Handler.robots.clear()
        _Handler.anfragen.clear()

        async def lauf():
            pool = neuer_pool(lambda ip: ip == MOCK, _aufloesen(NAMEN))
            pruefer = Linkpruefer(pool, 0.1)
            try:
                for pfad in ("/a", "/b"):
                    await pruefer.pruefen(f"http://quelle.test:{server}{pfad}")
            finally:
                await pool.aclose()

        beginn = time.monotonic()
        asyncio.run(lauf())
        # robots.txt, /a, /b: zwei Pausen
        assert time.monotonic() - beginn >= 0.2
        assert _Handler.robots == ["quelle.test"]
        assert [a[1] for a in _Handler.anfragen] == ["/a", "/b"]


class TestSsrf:
    def test_nur_standardports(self):
        assert sicherer_abruf.ERLAUBTE_PORTS == {80, 443}

    def test_dns_rebinding_zweite_aufloesung_nach_innen_gesperrt(self, server):
        """Jede neue Verbindung prueft die Adresse, mit der sie sich verbindet."""
        antworten = [[MOCK], ["10.0.0.7"]]
        gefragt = []

        async def aufloesen(host, port):
            gefragt.append(host)
            return antworten[min(len(gefragt), 2) - 1]

        async def lauf():
            pool = neuer_pool(lambda ip: ip == MOCK, aufloesen)
            try:
                # HTTP/1.0: robots.txt und Seite brauchen je eine neue Verbindung
                return await Linkpruefer(pool, 0).pruefen(
                    f"http://rebind.test:{server}/"
                )
            finally:
                await pool.aclose()

        assert asyncio.run(lauf()).ergebnis == GESPERRT
        assert len(gefragt) == 2

    def test_weiterleitung_ins_interne_netz_gesperrt(self, server):
        _Handler.anfragen.clear()
        e = _pruefen(f"http://quelle.test:{server}/nach-innen")
        assert e.ergebnis == GESPERRT
        assert e.ziel == f"http://intern.test:{server}/"

    def test_weiterleitung_auf_loopback_gesperrt(self, server):
        e = _pruefen(
            f"http://quelle.test:{server}/nach-loopback",
            erlaubt=lambda ip: True,
        )
        assert e.ergebnis == GESPERRT

    def test_weiterleitung_auf_anderen_port_gesperrt(self, server):
        e = _pruefen(f"http://quelle.test:{server}/anderer-port")
        assert e.ergebnis == GESPERRT

    def test_weiterleitung_auf_anderes_schema_gesperrt(self, server):
        assert _pruefen(f"http://quelle.test:{server}/nach-ftp").ergebnis == GESPERRT

    def test_name_mit_interner_adresse_gesperrt(self, server):
        e = _pruefen(f"http://intern.test:{server}/")
        assert e.ergebnis == GESPERRT

    def test_eine_interne_adresse_unter_mehreren_genuegt(self, server):
        """Kein Ausweichen auf die erste Adresse: alle muessen erlaubt sein."""
        e = _pruefen(f"http://gemischt.test:{server}/", erlaubt=adresse_erlaubt)
        assert e.ergebnis == GESPERRT

    def test_echte_regel_sperrt_den_mock(self, server):
        """Ohne Ausnahme fuer den Test ist auch der Mock (Loopback) gesperrt."""
        e = _pruefen(f"http://quelle.test:{server}/", erlaubt=adresse_erlaubt)
        assert e.ergebnis == GESPERRT
        _Handler.anfragen.clear()

    @pytest.mark.parametrize(
        "url",
        [
            "ftp://quelle.test/datei",
            "file:///etc/passwd",
            "javascript:alert(1)",
            "http://localhost/",
            "http://127.0.0.1/",
            "http://192.168.1.1/",
            "http://nutzer:geheim@quelle.test/",
            "gopher://quelle.test/",
            "http://quelle.test:6379/",
            "http://quelle.test:8080/",
            "http://quelle.test:99999/",
            "http://[::1]/",
        ],
    )
    def test_adresse_selbst_gesperrt(self, url):
        _Handler.anfragen.clear()
        assert _pruefen(url, erlaubt=lambda ip: True).ergebnis == GESPERRT
        assert _Handler.anfragen == []


@pytest.mark.parametrize(
    "url", ["http://2130706433/", "http://0x7f.1/", "http://017700000001/"]
)
def test_zahlenform_einer_ip_mit_echter_aufloesung_gesperrt(url):
    """Dezimal-, Hex- und Oktalform loest getaddrinfo zu 127.0.0.1 auf: gesperrt, ohne Netz."""

    async def lauf():
        pool = neuer_pool()
        try:
            return await Linkpruefer(pool, 0).pruefen(url)
        finally:
            await pool.aclose()

    assert asyncio.run(lauf()).ergebnis == GESPERRT


@pytest.mark.parametrize(
    "ip, erlaubt",
    [
        ("93.184.216.34", True),
        ("2606:2800:220:1:248:1893:25c8:1946", True),
        ("127.0.0.1", False),
        ("10.1.2.3", False),
        ("172.16.0.1", False),
        ("192.168.0.1", False),
        ("169.254.169.254", False),
        ("100.64.0.1", False),
        # Metadaten der Clouds
        ("100.100.100.200", False),
        ("168.63.129.16", False),
        ("fd00:ec2::254", False),
        ("::ffff:168.63.129.16", False),
        ("0.0.0.0", False),
        ("224.0.0.1", False),
        ("::1", False),
        ("fc00::1", False),
        ("fe80::1%eth0", False),
        ("::ffff:127.0.0.1", False),
        ("::ffff:10.0.0.1", False),
        ("kein-ip", False),
        # IPv4 in IPv6 eingebettet: es zaehlt die eingebettete Adresse
        ("64:ff9b::a00:1", False),
        ("64:ff9b::5db8:d822", True),
        ("::7f00:1", False),
        ("::ffff:0:a00:1", False),
        ("2002:0a00:0001::1", False),
        ("2001:0:4136:e378:8000:63bf:f5ff:fffe", False),
        ("fec0::1", False),
        # Sonderbereiche, die is_global zum Teil durchlaesst
        ("64:ff9b:1:a00:0:100:808:808", False),
        ("192.88.99.1", False),
        ("5f00::1", False),
    ],
)
def test_adresse_erlaubt(ip, erlaubt):
    assert adresse_erlaubt(ip) is erlaubt
