"""
Ein Link auf einem fremden Server pruefen, ohne dass der Dienst dabei ins interne Netz
greift (Herkunft pruefen, #759).

Die Adresse einer Herkunft tippt eine Person. Ruft der Dienst sie ab, darf das kein Weg
zu Diensten im internen Netz sein (SSRF). Deshalb:

- Nur ``http`` und ``https``, keine Zugangsdaten in der Adresse, dieselben Regeln wie
  beim Anlegen (``utils/url_validator.validate_url_security``).
- Die Pruefung der IP-Adresse sitzt im Verbindungsaufbau (``_GeprueftesNetz``): Der
  Name wird dort aufgeloest, jede Adresse muss global erreichbar sein (keine private,
  Loopback-, Link-local-, reservierte oder Multicast-Adresse), und verbunden wird mit
  genau der geprueften Adresse. So gilt die Pruefung fuer jede Weiterleitung und auch
  dann, wenn der Name beim zweiten Aufloesen auf eine andere Adresse zeigt
  (DNS-Rebinding). TLS prueft das Zertifikat weiter gegen den Namen.
- Weiterleitungen folgt der Abruf selbst, hoechstens ``WEITERLEITUNGEN_HOECHSTENS``,
  jede mit derselben Pruefung.
- Zeitgrenzen je Schritt und fuer den ganzen Abruf. Von einer Seite wird nur der Kopf
  der Antwort gelesen, nie der Inhalt; nur von robots.txt hoechstens
  ``ROBOTS_BYTES_HOECHSTENS``. Keine Cookies. Ein Proxy aus der Umgebung wird nicht benutzt.
- Hoeflich: je Host eine Anfrage nach der anderen mit Pause, nur was die robots.txt
  erlaubt, und nach 429, 503 oder wiederholter Zeitueberschreitung ruht der Host fuer den
  Rest des Laufs, auch als Ziel einer Weiterleitung (``Linkpruefer``).
- Der User-Agent nennt nur das Werkzeug, nichts zur Person oder zum Beitrag.

httpcore statt httpx: httpx bietet keinen Haken fuer die Namensaufloesung; httpcore
nimmt ein eigenes Netz-Backend (beide sind ohnehin Abhaengigkeiten).
"""

import asyncio
import errno
import ipaddress
import socket
import time
from dataclasses import dataclass
from typing import Awaitable, Callable, Dict, List, Optional, Set, Tuple, Union
from urllib.parse import urljoin, urlsplit

import httpcore
import httpx

from utils.robots_regeln import RobotsRegeln
from utils.url_validator import validate_url_security

# Unter diesem Namen suchen wir unsere Regeln in der robots.txt
WERKZEUG = "GutGesagt-Herkunftspruefung"
USER_AGENT = f"{WERKZEUG}/1.0"
WEITERLEITUNGEN_HOECHSTENS = 5
# Je Schritt (Verbindung, Lesen des Kopfs) und fuer den ganzen Abruf samt Weiterleitungen
SCHRITT_SEKUNDEN = 8.0
GESAMT_SEKUNDEN = 25.0
# Pause zwischen zwei Anfragen an denselben Host
HOST_ABSTAND_SEKUNDEN = 1.0
# RFC 9309 verlangt mindestens 500 KiB
ROBOTS_BYTES_HOECHSTENS = 512 * 1024
# Danach bekommt der Host in diesem Lauf keine Anfrage mehr
GEBREMST_STATUS = frozenset({429, 503})
ZEITUEBERSCHREITUNGEN_JE_HOST = 2

# Ergebnisse (GLOSSARY.md "Herkunft pruefen")
OK = "ok"
UMGEZOGEN = "umgezogen"
TOT = "tot"
FEHLER = "fehler"
# Name unbekannt oder Verbindung abgelehnt
NICHT_ERREICHBAR = "nicht_erreichbar"
ZEITUEBERSCHREITUNG = "zeitueberschreitung"
# Die robots.txt des Hosts erlaubt den Abruf nicht
ROBOTS = "robots"
# Der Host ruht in diesem Lauf (gebremst oder ohne Antwort), der Link blieb ungeprueft
AUSGELASSEN = "ausgelassen"
GESPERRT = "gesperrt"

# Antworten, nach denen ein GET nachfragt: manche Server kennen HEAD nicht oder lehnen
# ihn ab, liefern die Seite aber aus.
# 429 und 503 nicht: Wer bremst, bekommt nicht sofort die naechste Anfrage.
_NOCHMAL_MIT_GET = {400, 403, 404, 405, 406, 500, 501}

# Nur die Standardports: Sonst liessen sich ueber den Dienst Ports fremder Rechner abtasten.
ERLAUBTE_PORTS = frozenset({80, 443})

# Global geroutete Adresse mit Metadaten einer Cloud (Azure); die uebrigen Metadaten-
# Adressen (169.254.169.254, 100.100.100.200, fd00:ec2::254) sperrt schon ``is_global``.
_METADATEN = frozenset({ipaddress.ip_address("168.63.129.16")})

# IPv6-Bereiche mit einer IPv4-Adresse in den letzten 32 Bit (NAT64, IPv4-kompatibel,
# IPv4-translated): Es zaehlt die eingebettete Adresse.
_EINGEBETTET_V4 = (
    ipaddress.ip_network("64:ff9b::/96"),
    ipaddress.ip_network("::/96"),
    ipaddress.ip_network("::ffff:0:0:0/96"),
)
# Ganz gesperrt, obwohl ``is_global`` sie zum Teil durchlaesst: site-local, NAT64 im eigenen
# Netz (RFC 8215, die Lage der IPv4-Adresse ist nicht fest), 6to4-Relay, SRv6
_BESONDERE = tuple(
    ipaddress.ip_network(n)
    for n in ("fec0::/10", "64:ff9b:1::/48", "5f00::/16", "192.88.99.0/24")
)


class AdresseGesperrt(Exception):
    """Ziel nicht erlaubt (Schema, Name, IP-Adresse); der Text nennt keine Adressteile."""


class KeineVerbindung(httpcore.ConnectError):
    """
    Name unbekannt oder Verbindung abgelehnt: Das sagt etwas ueber den Link. Andere Fehler
    (keine Route, Resolver gestoert, TLS) koennen am eigenen Netz liegen.
    """


class HostRuht(Exception):
    """An diesen Host geht in diesem Lauf keine Anfrage mehr."""


# EAI_NODATA kennt nicht jedes System
_NAME_UNBEKANNT = {socket.EAI_NONAME, getattr(socket, "EAI_NODATA", socket.EAI_NONAME)}


def _abgelehnt(fehler: BaseException) -> bool:
    """Ob hinter dem Fehler ein ECONNREFUSED steckt (anyio und httpcore verketten ihn)."""
    ursache: Optional[BaseException] = fehler
    while ursache is not None:
        if getattr(ursache, "errno", None) == errno.ECONNREFUSED:
            return True
        ursache = ursache.__cause__ or ursache.__context__
    return False


@dataclass(frozen=True)
class Abrufergebnis:
    ergebnis: str
    http_status: Optional[int] = None
    # Wohin die Adresse weiterleitet, wenn sie es tut
    ziel: Optional[str] = None


def adresse_erlaubt(ip: str) -> bool:
    """Ob eine IP-Adresse global erreichbar ist; alles Interne und Besondere ist gesperrt."""
    try:
        adresse = ipaddress.ip_address(ip.split("%", 1)[0])
    except ValueError:
        return False
    if any(adresse in netz for netz in _BESONDERE):
        return False
    if isinstance(adresse, ipaddress.IPv6Address):
        eingebettet = adresse.ipv4_mapped or adresse.sixtofour
        if eingebettet is None and adresse.teredo:
            eingebettet = adresse.teredo[1]
        if eingebettet is None and any(adresse in netz for netz in _EINGEBETTET_V4):
            eingebettet = ipaddress.IPv4Address(int(adresse) & 0xFFFFFFFF)
        if eingebettet is not None:
            return adresse_erlaubt(str(eingebettet))
    return adresse.is_global and not adresse.is_multicast and adresse not in _METADATEN


def adresse_pruefen(url: str) -> None:
    """Regeln fuer die Adresse selbst, vor jedem Abruf und jeder Weiterleitung."""
    gueltig, _ = validate_url_security(url)
    if not gueltig:
        raise AdresseGesperrt("Adresse nicht erlaubt")
    teile = urlsplit(url)
    if teile.scheme.lower() not in ("http", "https") or not teile.hostname:
        raise AdresseGesperrt("Nur http und https")
    if teile.username is not None or teile.password is not None:
        raise AdresseGesperrt("Keine Zugangsdaten in der Adresse")
    try:
        port = teile.port
    except ValueError:
        raise AdresseGesperrt("Port nicht lesbar") from None
    if port is not None and port not in ERLAUBTE_PORTS:
        raise AdresseGesperrt("Port nicht erlaubt")


Aufloesen = Callable[[str, int], Awaitable[List[str]]]


async def _aufloesen(host: str, port: int) -> List[str]:
    """Alle IP-Adressen eines Namens (DNS des Systems)."""
    infos = await asyncio.get_running_loop().getaddrinfo(
        host, port, type=socket.SOCK_STREAM
    )
    return [info[4][0] for info in infos]


class _GeprueftesNetz(httpcore.AsyncNetworkBackend):
    """
    Netz-Backend fuer httpcore: loest den Namen selbst auf, prueft jede Adresse und
    verbindet mit der geprueften. Keine Unix-Sockets.
    """

    def __init__(
        self,
        erlaubt: Callable[[str], bool] = adresse_erlaubt,
        aufloesen: Optional[Aufloesen] = None,
    ):
        self._erlaubt = erlaubt
        self._aufloesen = aufloesen or _aufloesen
        self._innen = httpcore.AnyIOBackend()

    async def connect_tcp(
        self,
        host: str,
        port: int,
        timeout: Optional[float] = None,
        local_address: Optional[str] = None,
        socket_options=None,
    ) -> httpcore.AsyncNetworkStream:
        try:
            adressen = await asyncio.wait_for(
                self._aufloesen(host, port), timeout=timeout or SCHRITT_SEKUNDEN
            )
        except asyncio.TimeoutError:
            raise httpcore.ConnectTimeout("DNS") from None
        except socket.gaierror as fehler:
            if fehler.errno in _NAME_UNBEKANNT:
                raise KeineVerbindung("Name unbekannt") from None
            raise httpcore.ConnectError("DNS") from None
        except (OSError, UnicodeError) as fehler:
            raise httpcore.ConnectError(type(fehler).__name__) from None
        # Alle Adressen des Namens muessen erlaubt sein, nicht nur die erste: sonst
        # entschiede die Reihenfolge, wohin verbunden wird.
        if not adressen or not all(self._erlaubt(a) for a in adressen):
            raise AdresseGesperrt("IP-Adresse nicht erlaubt")
        # Der Reihe nach, alle geprueft: Ohne IPv6-Route waere sonst ein Link mit
        # IPv6- und IPv4-Adresse "nicht erreichbar".
        zeitueberschreitung = abgelehnt = False
        for adresse in dict.fromkeys(adressen):
            try:
                return await self._innen.connect_tcp(
                    adresse,
                    port,
                    timeout=timeout,
                    local_address=local_address,
                    socket_options=socket_options,
                )
            except httpcore.ConnectTimeout:
                zeitueberschreitung = True
            except httpcore.ConnectError as fehler:
                abgelehnt = abgelehnt or _abgelehnt(fehler)
        if zeitueberschreitung:
            raise httpcore.ConnectTimeout("keine Antwort")
        if abgelehnt:
            raise KeineVerbindung("abgelehnt")
        raise httpcore.ConnectError("keine Route")

    async def connect_unix_socket(self, path, timeout=None, socket_options=None):
        raise AdresseGesperrt("Kein Unix-Socket")

    async def sleep(self, seconds: float) -> None:
        await asyncio.sleep(seconds)


def neuer_pool(
    erlaubt: Callable[[str], bool] = adresse_erlaubt,
    aufloesen: Optional[Aufloesen] = None,
) -> httpcore.AsyncConnectionPool:
    """
    Ein Verbindungspool fuer einen Pruefungslauf. ``erlaubt`` und ``aufloesen`` nur in
    Tests ersetzen (lokaler Mock-Server unter einem Testnamen).
    """
    return httpcore.AsyncConnectionPool(
        network_backend=_GeprueftesNetz(erlaubt, aufloesen),
        # Nie zwei Anfragen zugleich, also auch nie zwei an denselben Host
        max_connections=1,
        retries=0,
    )


def _gleichwertig(anfang: str, ende: str) -> bool:
    """
    Ob eine Weiterleitung nur die Form aendert: http zu https, ``www.`` davor oder
    weg, ein Schraegstrich am Ende. Das ist kein Umzug.
    """

    def form(url: str) -> Tuple[str, str, str]:
        teile = urlsplit(url)
        host = (teile.hostname or "").lower().removeprefix("www.")
        return host, teile.path.rstrip("/") or "/", teile.query

    return form(anfang) == form(ende)


def _zerlegt(url: str) -> httpx.URL:
    """Die Adresse, wie sie in der Anfrage steht."""
    try:
        return httpx.URL(url)
    except (httpx.InvalidURL, UnicodeError):
        raise AdresseGesperrt("Adresse nicht lesbar") from None


def _strom(pool: httpcore.AsyncConnectionPool, methode: str, url: str):
    """Die Anfrage als offener Strom; was der Aufrufer nicht liest, wird verworfen."""
    roh = _zerlegt(url)
    ziel = httpcore.URL(
        scheme=roh.raw_scheme, host=roh.raw_host, port=roh.port, target=roh.raw_path
    )
    return pool.stream(
        methode,
        ziel,
        headers=[
            (b"Host", _host_kopf(roh)),
            (b"User-Agent", USER_AGENT.encode()),
            (b"Accept", b"*/*"),
        ],
        extensions={
            "timeout": {
                "connect": SCHRITT_SEKUNDEN,
                "read": SCHRITT_SEKUNDEN,
                "write": SCHRITT_SEKUNDEN,
                "pool": SCHRITT_SEKUNDEN,
            }
        },
    )


def _host_kopf(roh) -> bytes:
    host = roh.raw_host
    if b":" in host:
        # IPv6-Literal: im Host-Kopf in eckigen Klammern
        host = b"[" + host + b"]"
    if roh.port is None:
        return host
    return host + b":" + str(roh.port).encode()


def _kopf_aus(antwort: httpcore.Response) -> Tuple[int, Optional[str]]:
    location = None
    for name, wert in antwort.headers:
        if name.lower() == b"location":
            location = wert.decode("latin-1").strip()
            break
    return antwort.status, location


class Linkpruefer:
    """
    Prueft Links eines Laufs ueber einen Pool: nacheinander, je Host mit Pause zwischen
    zwei Anfragen (auch HEAD und GET, Weiterleitungen, robots.txt) und nur, was die
    robots.txt des Hosts erlaubt. Die Regeln merkt er sich fuer den Lauf.
    """

    def __init__(
        self,
        pool: httpcore.AsyncConnectionPool,
        host_abstand_sekunden: float = HOST_ABSTAND_SEKUNDEN,
    ):
        self._pool = pool
        self._abstand = host_abstand_sekunden
        self._zuletzt: Dict[str, float] = {}
        self._ruht: Set[str] = set()
        self._ohne_antwort: Dict[str, int] = {}
        # An wen die laufende Anfrage geht, fuer die Zeitgrenze des ganzen Abrufs
        self._host = ""
        # Je Ursprung die Regeln; None: keine (alles erlaubt), False: nicht abrufen
        self._robots: Dict[str, Union[RobotsRegeln, None, bool]] = {}

    async def pruefen(
        self, url: str, gesamt_sekunden: float = GESAMT_SEKUNDEN
    ) -> Abrufergebnis:
        """Eine Adresse samt Weiterleitungen, hoechstens ``gesamt_sekunden`` lang."""
        self._host = ""
        try:
            return await asyncio.wait_for(self._pruefen(url), timeout=gesamt_sekunden)
        except HostRuht:
            return Abrufergebnis(AUSGELASSEN)
        except asyncio.TimeoutError:
            self._keine_antwort(self._host)
            return Abrufergebnis(ZEITUEBERSCHREITUNG)
        except ValueError:
            # Unlesbare Adresse, etwa ein kaputtes Weiterleitungsziel: Ein einzelner Link
            # darf den Lauf nicht abbrechen.
            return Abrufergebnis(FEHLER)

    def _keine_antwort(self, host: str) -> None:
        anzahl = self._ohne_antwort.get(host, 0) + 1
        self._ohne_antwort[host] = anzahl
        if anzahl >= ZEITUEBERSCHREITUNGEN_JE_HOST:
            self._ruht.add(host)

    async def _anfrage(
        self, methode: str, url: str, inhalt_bytes: int = 0
    ) -> Tuple[int, Optional[str], bytes]:
        """
        Eine Anfrage: Status, Location und hoechstens ``inhalt_bytes`` vom Inhalt. Die
        Adresse wird hier geprueft, damit keine Anfrage daran vorbeikommt.
        """
        adresse_pruefen(url)
        host = (urlsplit(url).hostname or "").lower()
        if host in self._ruht:
            raise HostRuht()
        self._host = host
        if host in self._zuletzt:
            warten = self._zuletzt[host] + self._abstand - time.monotonic()
            if warten > 0:
                await asyncio.sleep(warten)
        try:
            async with _strom(self._pool, methode, url) as antwort:
                status, location = _kopf_aus(antwort)
                if status in GEBREMST_STATUS:
                    self._ruht.add(host)
                inhalt = bytearray()
                if inhalt_bytes and 200 <= status < 300:
                    async for stueck in antwort.aiter_stream():
                        inhalt += stueck
                        if len(inhalt) >= inhalt_bytes:
                            break
                return status, location, bytes(inhalt[:inhalt_bytes])
        except httpcore.TimeoutException:
            self._keine_antwort(host)
            raise
        finally:
            self._zuletzt[host] = time.monotonic()

    async def _robots_erlaubt(self, url: str) -> bool:
        """
        Ob die robots.txt des Hosts den Abruf erlaubt (RFC 9309): fehlt sie (4xx), ist
        alles erlaubt; bei 429 oder 5xx wird nichts abgerufen. Ist der Host selbst nicht
        erreichbar, geht der Fehler an den Aufrufer, denn dann ist es auch der Link.
        """
        teile = urlsplit(url)
        ursprung = f"{teile.scheme.lower()}://{teile.netloc.lower()}"
        if ursprung not in self._robots:
            self._robots[ursprung] = await self._robots_laden(ursprung)
        regeln = self._robots[ursprung]
        if isinstance(regeln, RobotsRegeln):
            return regeln.erlaubt(_zerlegt(url).raw_path.decode("ascii"))
        return regeln is None

    async def _robots_laden(self, ursprung: str) -> Union[RobotsRegeln, None, bool]:
        aktuell = f"{ursprung}/robots.txt"
        for schritt in range(WEITERLEITUNGEN_HOECHSTENS + 1):
            try:
                status, location, inhalt = await self._anfrage(
                    "GET", aktuell, ROBOTS_BYTES_HOECHSTENS
                )
            except AdresseGesperrt:
                if schritt == 0:
                    raise
                # Weiterleitung auf eine gesperrte Adresse: keine Regeln
                return None
            except (KeineVerbindung, httpcore.UnsupportedProtocol):
                if schritt == 0:
                    raise
                return False
            if 300 <= status < 400 and location:
                aktuell = urljoin(aktuell, location)
                continue
            if status == 429 or status >= 500:
                return False
            if not 200 <= status < 300:
                return None
            if len(inhalt) >= ROBOTS_BYTES_HOECHSTENS:
                # Die angeschnittene letzte Zeile waere eine andere Regel
                inhalt = inhalt[: max(inhalt.rfind(b"\n"), inhalt.rfind(b"\r")) + 1]
            return RobotsRegeln(inhalt, WERKZEUG)
        return None

    async def _pruefen(self, url: str) -> Abrufergebnis:
        aktuell = url
        for schritt in range(WEITERLEITUNGEN_HOECHSTENS + 1):
            weitergeleitet = aktuell if schritt else None
            try:
                adresse_pruefen(aktuell)
                if not await self._robots_erlaubt(aktuell):
                    return Abrufergebnis(ROBOTS, ziel=weitergeleitet)
                status, location, _ = await self._anfrage("HEAD", aktuell)
                if status in _NOCHMAL_MIT_GET:
                    status, location, _ = await self._anfrage("GET", aktuell)
            except AdresseGesperrt:
                return Abrufergebnis(GESPERRT, ziel=weitergeleitet)
            except httpcore.TimeoutException:
                return Abrufergebnis(ZEITUEBERSCHREITUNG, ziel=weitergeleitet)
            except KeineVerbindung:
                return Abrufergebnis(NICHT_ERREICHBAR, ziel=weitergeleitet)
            except (httpcore.NetworkError, httpcore.ProtocolError, OSError):
                # Verbunden, aber TLS oder Antwort gestoert: Der Server ist da. Ein
                # ssl.SSLError beim Lesen (etwa: Server verlangt ein Client-Zertifikat)
                # kommt durch httpcore unveraendert an, darum OSError.
                return Abrufergebnis(FEHLER, ziel=weitergeleitet)
            except httpcore.UnsupportedProtocol:
                return Abrufergebnis(GESPERRT, ziel=weitergeleitet)
            if 300 <= status < 400 and location:
                aktuell = urljoin(aktuell, location)
                continue
            if 200 <= status < 300:
                if weitergeleitet is None or _gleichwertig(url, aktuell):
                    return Abrufergebnis(OK, status)
                return Abrufergebnis(UMGEZOGEN, status, aktuell)
            if status in (404, 410):
                return Abrufergebnis(TOT, status, weitergeleitet)
            return Abrufergebnis(FEHLER, status, weitergeleitet)
        # Zu viele Weiterleitungen, vermutlich eine Schleife
        return Abrufergebnis(FEHLER, None, aktuell)
