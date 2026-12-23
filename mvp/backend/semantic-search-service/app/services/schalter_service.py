"""
Schalter mit Obergrenze und Admin-Wert (#708, GLOSSARY.md "Schalter").

Die Umgebungsvariable (``SEMANTIC_SEARCH_BLOCKIEREN_AKTIV`` usw., ``core/config.py``) ist
die Obergrenze, der Admin-Wert liegt in der Tabelle ``schalter``. Wirksam ist ein
Schalter nur, wenn beide an sind; ohne Admin-Wert gilt aus. So kann auf Prod nichts
angehen, was der Server nicht erlaubt (etwa Punkte ohne beschlossene DSFA), und ein
Admin kann ohne Rollout ein- und ausschalten.

Alle Stellen im Code fragen ``schalter_wirksam``, nicht die Settings direkt. Die
Admin-Werte liest der Dienst mit kurzem Cache (``CACHE_SEKUNDEN``); eine Aenderung
ueber ``setzen`` gilt in diesem Prozess sofort, in anderen nach dem Cache. Ist die
Datenbank nicht erreichbar, gilt aus (wie ohne Eintrag), bis der naechste Versuch
gelingt.

Seit dem Schalter-Umbau (27.11.2026, docs/ARCHITECTURE.md "Schalter nach dem Umbau")
laufen Basisfunktionen ohne Schalter wie "an"; einige behalten als Not-Aus nur ihre
Umgebungsvariable (NOTAUS, ``notaus_wirksam``, ohne Admin-Wert).

Schalter-Diaet (Sebastian 14.12.2026, „Ziel ist max 10“): Was auf Prod an war und woran
Jura keinen eigenen Schalter knuepft, ist Basisfunktion (BASIS): kein Admin-Wert, keine
Obergrenze, ``schalter_wirksam`` sagt immer ja, und GET /api/v1/funktionen meldet sie
weiter als an, damit App und Datenschutzerklaerung unveraendert bleiben. Die
Admin-Werte stehen weiter in der Tabelle (der Einschalttag von muster_stimmen fuer die
DSE kommt von dort) und werden nicht mehr gelesen. Zwei Schalter gehen in ein Paket auf
(TEIL_VON): wochen_serie in haeppchen_punkte, fangkorb_stapel in start_einfach; wie am
27.11. erbt das Paket Name, Obergrenze und Admin-Wert seines Hauptschalters. Uebrig sind
neun Schalter: zwei Pakete und sieben Einzelschalter, die auf Prod aus sind oder an die
Jura eine eigene Bedingung knuepft.

Zweite Diaet (Sebastian 19.12.2026, „Alle 5 freien Schalter als Dauer-an-Feature“):
start_einfach samt fangkorb_stapel, haeppchen_punkte samt wochen_serie, punkteflug und
gegenlesen_ton sind Basisfunktionen wie oben; die Bedingung DSFA-Versand fuer
haeppchen_punkte ist entfallen (Entscheidung Maintainer 19.12.2026). team_live bleibt
Schalter, bis Jura ihn neu geprueft hat. Seitdem sechs Einzelschalter, kein Paket; dazu
k_erster_weg (19.12.2026), bis Jura ihn freigibt (hoechstens zehn, Sebastian 14.12.2026).
team_live ist seit dem Sammel-PR v1.8.0 ebenfalls Basisfunktion (Jura 19.12.2026, Weg A:
im Alltag nur der Vortag); es blieben sechs Schalter; mit
wege_monatsdeckel (#1148) sind es sieben, mit uebung_wunsch, uebung_einreichen (22.12.2026),
fortschritt_zeile und formular_reiter (23.12.2026) elf, mit themen_gemeinsam und
mehr_auswertung dreizehn.

Zweck (Entscheidung Maintainer 23.12.2026): Jeder Schalter ist entweder ein Release-Schalter
(RELEASE: rollt eine neue Funktion ein und faellt danach weg) oder eine Instanz-Option
(INSTANZ_OPTION: bleibt, damit jede Instanz sich einrichten kann). Obergrenze, Admin-Wert,
Stufen und Bereiche sind fuer beide gleich; die Grenze von hoechstens zehn gilt nur noch fuer
Release-Schalter. Derzeit sieben Release-Schalter und sechs Instanz-Optionen.

Bereiche (Sebastian 09.12.2026): Jeder Schalter gehoert zu einem Bereich (GRUPPEN). Der
Bereichsschalter der Admin-Seite setzt alle Schalter des Bereichs auf einmal
(``bereich_setzen``), ausser den einzelnen (``Schalterart.einzeln``).

Stufen (Anteils-Schalter, #1097, Sebastian 18./19.12.2026; GLOSSARY.md "Stufe"): Statt
an/aus hat jeder Schalter eine von vier Stufen: aus, intern, 50/50, an. "intern" wirkt
fuer Admins und die Konten der intern-Liste (Tabelle ``schalter_intern``, gepflegt auf
der Admin-Seite, nur mit Zustimmung der Person). Wer der Zuordnung per Mail widerspricht
(Art. 21 DSGVO, Sebastian 19.12.2026), steht auf der Widerspruchsliste (Tabelle
``schalter_widerspruch``, ebenfalls Admin-Seite) und sieht bis "an" den bisherigen Stand;
zum Vergleich der Gruppen zaehlen Admins, intern- und Widerspruchsliste nicht
(``vergleichsgruppe``). "50/50" wirkt zusaetzlich fuer die Haelfte der angemeldeten Konten: Die
Vergleichsgruppe rechnet ``in_neuer_gruppe`` aus Kennung und dem Salz des Schalters, gespeichert wird
dazu nichts; das Salz entsteht beim Wechsel auf 50/50 und geht mit dem Verlassen der
Stufe (#1098). Abgemeldete sehen bis "an" den alten Stand. Die Obergrenze gilt fuer alle
Stufen. Wer fragt, sagt ``schalter_wirksam`` mit ``fuer``; ohne Angabe gilt die Person
der laufenden Anfrage (``PERSON_JETZT``, gesetzt von middleware/schalter_person.py),
ausserhalb einer Anfrage niemand, also nur "an". Schalter, die nicht je Person wirken
koennen (Versand an alle, Paarung von Teams, Zaehler ohne Person), sind nicht
``gestaffelt`` und kennen nur aus und an.
"""

import hashlib
import hmac
import secrets
import threading
import time
from contextvars import ContextVar
from dataclasses import dataclass
from datetime import date, datetime
from typing import Callable, Dict, FrozenSet, List, Optional, Protocol, Tuple, Union
from zoneinfo import ZoneInfo

from core.config import Settings, settings as globale_settings
from core.logging import get_logger

logger = get_logger(__name__)

CACHE_SEKUNDEN = 45.0

DSFA_HINWEIS = (
    "Vor dem Einschalten auf Prod: DSFA beschlossen (docs/DSFA.md Abschnitt 7)"
)

# Go des Vorstands und AV-Vertrag seit 27.11.2026 (Schalter-Umbau): Pakete und die
# Einzelschalter, die danach freigegeben sind, tragen rechtlich_freigegeben. Ihr Hinweis
# sagt nur noch, welche Schutzgrenze weiter gilt.
GO_27_11 = "Go des Vorstands angenommen (Sebastian, 27.11.)"

# Bereiche der Admin-Seite "Schalter", in dieser Reihenfolge (Schalter zusammenlegen,
# Sebastian 09.12.2026): je Bereich ein Bereichsschalter, der alle seine Schalter auf einmal
# setzt (``bereich_setzen``), ausser denen mit ``einzeln``; die einzelnen Schalter stehen
# darunter zum Aufklappen. Die Admin-Werte bleiben je Schalter gespeichert, wie vorher.
TEAMS = "teams"
SPIELEN = "spielen"
BEITRAEGE = "beitraege"
ZAEHLEN = "zaehlen"
VERANSTALTUNG = "veranstaltung"
GRUPPEN = (TEAMS, SPIELEN, BEITRAEGE, ZAEHLEN, VERANSTALTUNG)

# Stufen eines Schalters (GLOSSARY.md "Stufe"), aufsteigend. In der Datenbank und der
# Admin-API stehen diese Werte; die Admin-Seite zeigt HAELFTE als "50/50".
AUS = "aus"
INTERN = "intern"
HAELFTE = "haelfte"
AN = "an"
STUFEN = (AUS, INTERN, HAELFTE, AN)


@dataclass(frozen=True)
class Person:
    """Fuer wen ein Schalter ausgewertet wird: Kennung aus X-User, Admin aus X-Is-Admin."""

    kennung: Optional[str] = None
    admin: bool = False

    @property
    def angemeldet(self) -> bool:
        # "anonymous" setzt das BFF fuer niemanden (services/anzeigename_service.py)
        return bool(self.kennung) and self.kennung != "anonymous"


NIEMAND = Person()

# Die Person der laufenden Anfrage (middleware/schalter_person.py); ausserhalb einer
# Anfrage (Takte, Skripte) None, dann wirkt nur die Stufe "an".
PERSON_JETZT: ContextVar[Optional[Person]] = ContextVar("schalter_person", default=None)


@dataclass(frozen=True)
class Stufenwert:
    """Gespeicherte Stufe eines Schalters; ``salz`` nur auf 50/50."""

    stufe: str = AUS
    salz: Optional[str] = None


def _stufenwert(roh: Union[bool, str, Stufenwert, None]) -> Stufenwert:
    """Aus dem Lesen: Stufenwert, Stufe als Text oder (Bestand, Tests) Wahrheitswert."""
    if isinstance(roh, Stufenwert):
        return roh if roh.stufe in STUFEN else Stufenwert()
    if isinstance(roh, str):
        return Stufenwert(roh) if roh in STUFEN else Stufenwert()
    return Stufenwert(AN if roh else AUS)


def in_neuer_gruppe(salz: str, kennung: str) -> bool:
    """
    Ob das Konto auf 50/50 in der neuen Vergleichsgruppe ist (sieht die neue Funktion): ein Bit aus HMAC-SHA256 von Kennung
    mit dem Salz des Schalters. Gleiches Konto, gleiches Salz, gleiche Gruppe; ein neues
    Salz mischt neu. Gespeichert wird nichts.
    """
    pruefwert = hmac.new(salz.encode(), kennung.encode(), hashlib.sha256).digest()
    return pruefwert[0] & 1 == 1


def stufe_wirkt(
    wert: Stufenwert,
    person: Optional[Person],
    intern: FrozenSet[str],
    widerspruch: FrozenSet[str] = frozenset(),
) -> bool:
    """
    Ob die Stufe fuer diese Person wirkt (ohne Obergrenze und Enddatum). Wer der
    Zuordnung widersprochen hat (Widerspruchsliste, Art. 21 DSGVO), sieht bis "an" den
    bisherigen Stand, auch wenn er auf der intern-Liste steht; Admins sind ausgenommen.
    """
    if wert.stufe == AN:
        return True
    if wert.stufe == AUS or person is None or not person.angemeldet:
        return False
    if person.admin:
        return True
    if person.kennung in widerspruch:
        return False
    if person.kennung in intern:
        return True
    if wert.stufe == HAELFTE and wert.salz:
        return in_neuer_gruppe(wert.salz, person.kennung)
    return False


NEU = "neu"
BISHER = "bisher"


def vergleichsgruppe(
    wert: Stufenwert,
    person: Optional[Person],
    intern: FrozenSet[str],
    widerspruch: FrozenSet[str],
) -> Optional[str]:
    """
    Die Vergleichsgruppe (NEU oder BISHER) fuer eine Zaehlung je Gruppe auf 50/50; None
    fuer alle, die nicht zum Vergleich gehoeren: Abgemeldete, Admins, die intern-Liste und
    die Widerspruchsliste (sie sehen fest neu bzw. bisher und verzerrten den Vergleich).
    Fuer den Folgeschritt "Zaehlen"; gespeichert wird auch hier nichts.
    """
    if wert.stufe != HAELFTE or not wert.salz:
        return None
    if person is None or not person.angemeldet or person.admin:
        return None
    if person.kennung in intern or person.kennung in widerspruch:
        return None
    return NEU if in_neuer_gruppe(wert.salz, person.kennung) else BISHER


# Zweck eines Schalters (Moduldocstring)
RELEASE = "release"
INSTANZ_OPTION = "option"


@dataclass(frozen=True)
class Schalterart:
    name: str
    # Feld in Settings, das die Obergrenze traegt
    feld: str
    umgebungsvariable: str
    erklaerung: str
    dsfa_hinweis: bool = False
    # Ob GET /api/v1/funktionen den wirksamen Wert ohne Anmeldung meldet (api/v1/
    # funktionen.py): fuer Funktionen, die nur im Browser laufen oder die die App ohne
    # eigenen Abruf ausblendet, und fuer Absaetze der Datenschutzerklaerung.
    oeffentlich: bool = False
    # Eigene Bedingung fuers Einschalten auf Prod, die die Admin-Seite statt des
    # allgemeinen DSFA-Hinweises zeigt (etwa ein DSFA-Nachtrag oder ein Jura-OK).
    einschalt_hinweis: Optional[str] = None
    # Bereich auf der Admin-Seite, einer aus GRUPPEN
    gruppe: str = ""
    # Name auf der Admin-Seite
    titel: str = ""
    # RELEASE oder INSTANZ_OPTION (GLOSSARY.md "Release-Schalter", "Instanz-Option")
    zweck: str = ""
    # Rechtlich freigegeben, obwohl ein Hinweis steht (der Hinweis sagt dann, was
    # weiter gilt): Die Admin-Seite zeigt den Schalter nicht als "wartet auf Recht".
    rechtlich_freigegeben: bool = False
    # Nur bei Paketen: die frueheren Schalter, die das Paket ersetzt (Doku, Tests).
    # Im Code fragt man den Paketnamen, nie einen Teil.
    teile: Tuple[str, ...] = ()
    # Eigener Schalter, den der Bereichsschalter nicht mitsetzt: fachlich noetig, etwa
    # weil er auf Recht wartet (update_mail).
    einzeln: bool = False
    # Ob die Stufen intern und 50/50 gehen (Anteils-Schalter). False fuer Schalter, die
    # nicht je Person wirken koennen: Sie kennen nur aus und an.
    gestaffelt: bool = True

    def __post_init__(self):
        # Beim Import auffallen statt mit 500 auf der Admin-Seite
        if self.gruppe not in GRUPPEN:
            raise ValueError(f"Unbekannte Gruppe {self.gruppe!r} fuer {self.name}")
        if not self.titel:
            raise ValueError(f"Ohne Titel: {self.name}")
        if self.zweck not in (RELEASE, INSTANZ_OPTION):
            raise ValueError(f"Ohne Zweck: {self.name}")


# Pakete (Schalter-Umbau 27.11., GLOSSARY.md "Paket"): je Paket ein Schalter, der die
# frueheren Teil-Schalter ersetzt. Name, Feld und Umgebungsvariable sind die des
# bisherigen Hauptschalters, damit in der Konfiguration nur Zeilen wegfallen. Der
# Admin-Wert gilt unter dem Paketnamen; die Admin-Werte der frueheren Teile werden
# ignoriert (nicht geloescht).
# Seit der zweiten Diaet (19.12.2026) gibt es kein Paket mehr; die Struktur bleibt fuer
# spaetere Pakete.
PAKET_SCHALTER: Tuple[Schalterart, ...] = ()


# Einzelschalter, von Haus aus aus. Wer noch auf Recht wartet, traegt kein
# rechtlich_freigegeben, sein Hinweis sagt, was fehlt. Bei den freigegebenen sagt der
# Hinweis, was beim Einschalten weiter gilt (Jura-Akten 08.12., 09.12. und 10.12.2026).
EINZEL_SCHALTER = (
    Schalterart(
        name="team_duelle",
        zweck=INSTANZ_OPTION,
        gruppe=TEAMS,
        titel="Duell der Woche",
        # Paart Teams im woechentlichen Lauf ohne Person: nicht je Person schaltbar
        gestaffelt=False,
        # Jura-Texte eingearbeitet (10.12.2026), die rechtliche Freigabe gibt der
        # Maintainer: bis dahin einzeln und nicht rechtlich_freigegeben
        einzeln=True,
        feld="team_duelle_aktiv",
        umgebungsvariable="SEMANTIC_SEARCH_TEAM_DUELLE_AKTIV",
        erklaerung=(
            "Duell der Woche: Zwei ähnlich große Teams arbeiten eine Woche gegen "
            "dieselbe Liste von Aussagen ohne Antwort; verglichen wird nach Wochenende "
            "der Wert je Mitglied aus der Wirkung bei anderen. Kleine Teams spielen gegen "
            "die eigene Bestmarke, wer vorn lag, bekommt einen Wimpel. Nur mit eigener "
            "Duell-Einwilligung je Person und Team, ein Team erst ab 5."
        ),
        einschalt_hinweis=(
            "Vorher: Info an alle bestehenden Teams nach Gruppe verschicken und unter "
            "Einladungen vermerken, Widersprüche als „nicht ins Duell“ setzen. Rechtliche "
            "Freigabe durch den Maintainer steht aus; auf Prod aus lassen"
        ),
        # Die Datenschutzerklaerung blendet ihren Absatz danach ein
        oeffentlich=True,
    ),
    Schalterart(
        name="spickzettel_konto",
        zweck=INSTANZ_OPTION,
        gruppe=SPIELEN,
        titel="Spickzettel im Konto",
        # DSE-Absatz, VVT, LK und DSFA-Satz sind auf main (Jura-Kurzpruefung 19.12.2026);
        # einschalten entscheidet der Maintainer, darum einzeln.
        einzeln=True,
        rechtlich_freigegeben=True,
        feld="spickzettel_konto_aktiv",
        umgebungsvariable="SEMANTIC_SEARCH_SPICKZETTEL_KONTO_AKTIV",
        erklaerung=(
            "Spickzettel im Konto: Mit Art.-9-Einwilligung kommt eine Regel aus einem "
            "geschafften Häppchen auch ins Konto (Häppchen und Tag, kein Text) und steht "
            "auf jedem Gerät; ohne Einwilligung bleibt der Spickzettel im Browser. Je "
            "Eintrag „Entfernen“; Regeln aus dem Browser lassen sich mit einem Klick "
            "übernehmen, „Nein“ lässt sie im Browser. Spielgefühl „Aus“ ändert nichts."
        ),
        einschalt_hinweis=(
            "Jura 10.12.2026: frei unter der Art.-9-Einwilligung, wie haeppchen_geuebt; "
            "DSE-Absatz, VVT T16a, LK-Zeile und DSFA-Satz (V28) auf main (geprüft "
            "19.12.2026)"
        ),
        # Startseite und Datenschutzerklaerung fragen ihn ohne Anmeldung
        oeffentlich=True,
    ),
    Schalterart(
        name="update_mail",
        zweck=INSTANZ_OPTION,
        gruppe=ZAEHLEN,
        titel="Update-Mail (Neuigkeiten per Mail)",
        einzeln=True,
        # Der Versand geht an alle mit Einwilligung: nicht je Person schaltbar
        gestaffelt=False,
        # Jura 09.12.2026: Code frei, rechtlich frei erst mit dem AVV (dann True)
        feld="update_mail_aktiv",
        umgebungsvariable="SEMANTIC_SEARCH_UPDATE_MAIL_AKTIV",
        erklaerung=(
            "Update-Mail: Häkchen „Neuigkeiten per Mail“ in den Datenschutz-Einstellungen "
            "(eigene Einwilligung, nichts vorbelegt) und die Admin-Seite „Update-Mail“: "
            "Betreff und Text schreiben, Vorschau, Test an die eigene Adresse, Versand an "
            "alle mit Einwilligung und bestätigter Adresse, höchstens alle 28 Tage. Kein "
            "Öffnungs- oder Klick-Zähler; Abbestellen mit einem Klick wirkt auch ohne "
            "Schalter."
        ),
        dsfa_hinweis=True,
        einschalt_hinweis=(
            "Jura 09.12.2026: Code frei (#965, 4f68561d), nur als Opt-in. Rechtlich frei "
            "erst, wenn der AVV Netzbegrünung–verdigado den Versand deckt; dann auf True "
            "setzen. Dazu Absender, SPF/DKIM und Secrets. Der DSE-Absatz „Neuigkeiten per "
            "Mail“ steht hinter diesem Schalter."
        ),
        # Die Datenschutzerklaerung blendet ihren Absatz danach ein
        oeffentlich=True,
    ),
    Schalterart(
        name="blockieren",
        zweck=INSTANZ_OPTION,
        gruppe=BEITRAEGE,
        titel="Personen blockieren",
        # Jura-Kurzprüfung 10.12.2026: grün mit Bedingungen (DSE-Absatz, Zweckbindung
        # im LK, Leeren nach drei Monaten Aus); das Review von DSE und Antwort lief am
        # 10.12.2026 (Jura-Kurzpruefung 19.12.2026)
        rechtlich_freigegeben=True,
        feld="blockieren_aktiv",
        umgebungsvariable="SEMANTIC_SEARCH_BLOCKIEREN_AKTIV",
        erklaerung=(
            "Blockieren (App-Stores: Apple 1.2, Google Play UGC): Im ⋮-Menü eines "
            "Beitrags „Person blockieren“. Danach sieht man ihre Kommentare, "
            "Hintergrundinfos, Einwürfe und Sätze nicht mehr (Posts und Bilder "
            "bleiben); die blockierte Person erfährt nichts. Die Liste steht unter "
            "„Meine Antworten“ und lässt sich dort aufheben."
        ),
        dsfa_hinweis=True,
        einschalt_hinweis=(
            "Jura 10.12.2026: frei, Review DSE am 10.12.2026; schaltet ein Admin aus, "
            "nach drei Monaten leeren (blockierungen_leeren.py)"
        ),
        # Kartenmenue und „Meine Beiträge“ fragen ihn ueber /api/v1/funktionen
        oeffentlich=True,
    ),
    Schalterart(
        name="fund_als_herkunft",
        zweck=RELEASE,
        gruppe=BEITRAEGE,
        titel="Fund als Herkunft anhängen",
        einzeln=True,
        feld="fund_als_herkunft_aktiv",
        umgebungsvariable="SEMANTIC_SEARCH_FUND_ALS_HERKUNFT_AKTIV",
        erklaerung=(
            "Fundstück-Feature: Ein Goldnugget lässt sich als „Dazu passt ein Fundstück“ "
            "an eine vorhandene Antwort hängen, nie als „Entstanden aus“. Gespeichert "
            "wird nur die Verknüpfung; wer verknüpft hat oder ein Admin kann sie lösen."
        ),
        dsfa_hinweis=True,
        einschalt_hinweis=(
            "Jura 17.12.2026: nur als „Dazu passt“ und mit Lösen (gebaut). Vor dem "
            "Einschalten die zweite Jura-Prüfung der DSE abwarten."
        ),
        # Die App blendet den Knopf ueber /api/v1/funktionen ein
        oeffentlich=True,
    ),
    Schalterart(
        name="uebung_einreichen",
        zweck=INSTANZ_OPTION,
        gruppe=SPIELEN,
        titel="Übungen einreichen",
        einzeln=True,
        # Jura 23.12.2026: Auflagen eingebaut, auch Punkte nur mit passender Einwilligung
        rechtlich_freigegeben=True,
        feld="uebung_einreichen_aktiv",
        umgebungsvariable="SEMANTIC_SEARCH_UEBUNG_EINREICHEN_AKTIV",
        erklaerung=(
            "Angemeldete reichen Übungen ein; die Redaktion (und Admins) gibt sie frei "
            "oder lehnt sie mit Grund ab, nie die eigene. Freigegebene erscheinen nach und "
            "nach als Häppchen, je Woche und Art eines. Gespeichert werden Kennung, Text, "
            "Entscheidung und Zeit. Die Warteschlange läuft erst auf Stufe an."
        ),
        einschalt_hinweis=(
            "Rechtlich geprüft (Jura-Kurzprüfung 23.12.2026). Vor dem Einschalten: Jemand "
            "hat die Rolle Redaktion und sagt Vertraulichkeit zu. Zuerst „Das will ich“ aus und dort alle Stimmen löschen, dann gleich auf "
            "„an“ (nicht intern oder 50/50). Meldungen kommen per Mail: von Hand bestätigen und mit Grund beantworten"
        ),
        # Die App und die Datenschutzerklaerung fragen ihn ohne Anmeldung
        oeffentlich=True,
    ),
    Schalterart(
        name="themen_gemeinsam",
        zweck=RELEASE,
        gruppe=BEITRAEGE,
        titel="Themen gemeinsam zuordnen",
        einzeln=True,
        # Nur KI-Pruefung (Durchsicht und Zweitreview 23.12.2026), Freigabe der Texte offen
        dsfa_hinweis=True,
        # Die Themen gelten fuer alle gleich: nur aus und an
        gestaffelt=False,
        feld="themen_gemeinsam_aktiv",
        umgebungsvariable="SEMANTIC_SEARCH_THEMEN_GEMEINSAM_AKTIV",
        erklaerung=(
            "Themen gemeinsam zuordnen: Ein Thema gilt, sobald zwei Konten es gewählt "
            "haben; eine vorhandene Zuordnung weicht erst, wenn drei etwas anderes "
            "wählen. Admins setzen Themen weiter direkt. Gespeichert werden Kennung, "
            "Aussage, Themen, erste Wahl und Tag (höchstens 400 Tage). Punkte nur mit "
            "Spielgefühl."
        ),
        einschalt_hinweis=(
            "Jura 23.12.2026 (KI, mit Zweitreview, eingearbeitet). Erst einschalten, wenn "
            "der Wortlaut spielgefuehl-2026-12-23 mit den Themen-Punkten auf dem Server "
            "ist"
        ),
        # Die App und die Datenschutzerklaerung fragen ihn ohne Anmeldung
        oeffentlich=True,
    ),
    Schalterart(
        name="uebung_wunsch",
        zweck=RELEASE,
        gruppe=SPIELEN,
        titel="Das will ich (Übungen vorschlagen)",
        einzeln=True,
        # Jura 22.12.2026: Auflagen eingebaut
        rechtlich_freigegeben=True,
        feld="uebung_wunsch_aktiv",
        umgebungsvariable="SEMANTIC_SEARCH_UEBUNG_WUNSCH_AKTIV",
        erklaerung=(
            "Das will ich: Auf der leeren Übungs-Seite sagen Angemeldete mit einem Tipp, "
            "dass sie selbst Übungen vorschlagen wollen; erneut tippen nimmt es zurück. "
            "Gespeichert werden Kennung und Tag, eine Stimme je Konto. Die Zahl sehen "
            "alle erst ab 5."
        ),
        einschalt_hinweis=(
            "Rechtlich geprüft (Jura-Kurzprüfung 22.12.2026). Bevor „Übungen einreichen“ "
            "angeht: ausschalten und unten alle Stimmen löschen"
        ),
        # Die App und die Datenschutzerklaerung fragen ihn ohne Anmeldung
        oeffentlich=True,
    ),
    Schalterart(
        name="k_erster_weg",
        zweck=RELEASE,
        gruppe=ZAEHLEN,
        titel="Erster Weg je Kampagnenwort",
        # Kein Teil von k_begruessung: Das Paket ist seit dem 14.12.2026 Basisfunktion
        # ohne Schalter, und der Zaehler erweitert die Zahl der Ankuenfte, darum eine
        # eigene Jura-Kurzpruefung. Einzeln, bis sie durch ist.
        einzeln=True,
        # Zaehlt ohne Person (keine Kennung, auch ohne Anmeldung): nicht je Person schaltbar
        gestaffelt=False,
        feld="k_erster_weg_aktiv",
        umgebungsvariable="SEMANTIC_SEARCH_K_ERSTER_WEG_AKTIV",
        erklaerung=(
            "Erster Weg je Kampagnenwort: Öffnet jemand die App mit einem Kampagnenwort "
            "der Liste, zählt einmal je geöffneter Seite der erste Schritt danach (eine "
            "Perle des Wegweisers, gesucht, kopiert oder gepostet) als Zahl je Wort, Tag "
            "und Schritt. Ohne Kennung, Konto, Adresse, Beitrag oder Suchtext. Admins sehen "
            "in der Übersicht die Summen der letzten 30 Tage, erst ab 5; gelöscht nach "
            "zwölf Monaten."
        ),
        einschalt_hinweis=(
            "Vor dem Einschalten: Jura-Kurzprüfung (Fachfrage im PR) und der DSE-Satz, der "
            "mit dem Schalter erscheint und den Satz der Ankünfte anpasst"
        ),
        # App und Datenschutzerklaerung fragen ihn ohne Anmeldung
        oeffentlich=True,
    ),
    Schalterart(
        name="wege_monatsdeckel",
        zweck=RELEASE,
        gruppe=ZAEHLEN,
        titel="Lagebild: höchstens neun je Person",
        einzeln=True,
        # Schuetzt eine gemeinsame Zahl: gilt fuer alle oder niemanden
        gestaffelt=False,
        feld="wege_monatsdeckel_aktiv",
        umgebungsvariable="SEMANTIC_SEARCH_WEGE_MONATSDECKEL_AKTIV",
        erklaerung=(
            "Im Lagebild der Wege am Mist zählt jede Person höchstens neunmal im Monat, "
            "damit niemand allein eine Zahl über die Schwelle von zehn bringt. Dafür hält "
            "der Arbeitsspeicher je Kennung eine Zahl bis zum Monatsende, ohne Weg und "
            "Fund; ein Neustart setzt sie zurück."
        ),
        dsfa_hinweis=True,
        einschalt_hinweis=(
            "Jura 22.12.2026 (Kurzprüfung): erlaubt, aber nur zusammen mit dem Satz in "
            "der Datenschutzerklärung. Ohne ihn nicht einschalten."
        ),
    ),
    Schalterart(
        name="fortschritt_zeile",
        zweck=RELEASE,
        gruppe=SPIELEN,
        titel="Stille Zeile „Punkte sammeln?“",
        # Jura 23.12.2026: ok mit Fassung; an schaltet erst der Maintainer
        einzeln=True,
        rechtlich_freigegeben=True,
        feld="fortschritt_zeile_aktiv",
        umgebungsvariable="SEMANTIC_SEARCH_FORTSCHRITT_ZEILE_AKTIV",
        erklaerung=(
            "Nach der ersten geschafften Übung steht für Angemeldete, die beim "
            "Spielgefühl noch nichts gewählt haben, unten eine ruhige Zeile „Punkte "
            "sammeln, nur für dich?“. Sie führt zur Spielgefühl-Frage auf „Fortschritt“; "
            "eingewilligt wird erst dort. Gespeichert wird für die Zeile nichts."
        ),
        einschalt_hinweis=(
            "Jura 23.12.2026: erlaubt mit dem Wortlaut des Spielgefühls, der die Übungen "
            "nennt, und dem Satz in der Datenschutzerklärung; beides ist dabei"
        ),
        # Die Übungsseite fragt ihn ueber /api/v1/funktionen
        oeffentlich=True,
    ),
    Schalterart(
        name="formular_reiter",
        zweck=RELEASE,
        gruppe=BEITRAEGE,
        titel="Reiter im Beitragsformular",
        # Keine neuen Daten, keine Rechtsfrage. Einzeln: Wann er angeht, entscheidet der
        # Maintainer (Entscheidung 23.12.2026), nicht der Bereichsschalter.
        einzeln=True,
        rechtlich_freigegeben=True,
        feld="formular_reiter_aktiv",
        umgebungsvariable="SEMANTIC_SEARCH_FORMULAR_REITER_AKTIV",
        erklaerung=(
            "Reiter im Beitragsformular: „Antwort schreiben“ öffnet direkt das Formular, "
            "ohne die Seite zur Wahl des Typs davor. Antwort, Hintergrund, Bild und Post "
            "sind Reiter über dem Formular; ein Wechsel behält das Geschriebene. Feste "
            "Regeln wählen den Reiter zum Fund vor. Themen stehen eingeklappt. "
            "Gespeichert wird nichts Neues."
        ),
        # Destillier-Ablauf und Formulare fragen ihn ueber /api/v1/funktionen
        oeffentlich=True,
    ),
    Schalterart(
        name="mehr_auswertung",
        zweck=INSTANZ_OPTION,
        gruppe=ZAEHLEN,
        titel="Mehr Auswertung: Einstieg und Häppchen je Tag",
        einzeln=True,
        # Gemeinsame Summen: fuer alle oder niemanden
        gestaffelt=False,
        feld="mehr_auswertung_aktiv",
        umgebungsvariable="SEMANTIC_SEARCH_MEHR_AUSWERTUNG_AKTIV",
        erklaerung=(
            "Einstiegs-Auswertung „Wie weit kommen Leute?“: Admins sehen je Eintrittswoche "
            "gerundete Summen, wie weit neue Konten kommen, erst ab 10 Konten, gerechnet "
            "beim Abruf. Dazu zählen geübte Häppchen auch je Tag und Art, ohne Kennung. Gezählt werden nur Eintrittswochen "
            "nach dem Einschalten."
        ),
        dsfa_hinweis=True,
        einschalt_hinweis=(
            "Jura 23.12.2026: nur mit dem neuen Wortlaut der Einwilligung und den Sätzen "
            "in der Datenschutzerklärung; beide erscheinen mit dem Schalter. Vor Prod die "
            "Rechtstexte freigeben."
        ),
        # Datenschutzerklaerung fragt ihn ohne Anmeldung
        oeffentlich=True,
    ),
)


SCHALTER: Dict[str, Schalterart] = {
    s.name: s for s in (*PAKET_SCHALTER, *EINZEL_SCHALTER)
}

# Basisfunktionen seit der Schalter-Diaet (14.12.2026): auf Prod an, kein eigener
# Jura-Vorbehalt. Kein Admin-Wert, keine Obergrenze; ``schalter_wirksam`` sagt immer ja.
# GET /api/v1/funktionen meldet sie weiter als an (App und Datenschutzerklaerung fragen
# sie), bis die Abfragen im Code in eigenen Schritten wegfallen. Die frueheren Teile
# team_stand, rangliste_fortschritt, k_gruss und detail_netz_gesucht fragt niemand mehr.
BASIS = frozenset(
    {
        "teams",
        "spielgefuehl_buehne",
        "wirkungs_echo",
        "k_begruessung",
        "detail_netz",
        "team_quests",
        "muster_stimmen",
        "teams_oeffentlich",
        "merkliste",
        "aufrufe_zaehlen",
        "k_ankuenfte",
        "sortierrunde",
        "satz_feed",
        "haeppchen",
        "anregungen",
        "probiermodus",
        "danke_ohne_konto",
        # Zweite Diaet (19.12.2026)
        "start_einfach",
        "fangkorb_stapel",
        "punkteflug",
        "gegenlesen_ton",
        "haeppchen_punkte",
        "wochen_serie",
        # Team live als Basisfunktion (Sebastian 19.12.2026, „A ⭐ Alltag Vortag, Stunden
        # nur an Veranstaltungen“, Jura 19.12.2026 Weg A): im Alltag der Stand des Vortags,
        # Stundenbloecke nur an Veranstaltungstagen (team_live_von bis team_live_bis,
        # services/team_fortschritt_service.py)
        "team_live",
    }
)

# Teil -> Paket (Schalter-Diaet 14.12.2026): Wer den Teil fragt, bekommt den Wert des
# Pakets; GET /api/v1/funktionen meldet den Teil mit dem Wert des Pakets.
TEIL_VON: Dict[str, str] = {}


# Not-Aus (Entscheidung Maintainer 27.11.): Basisfunktionen ohne Admin-Wert, die nur die
# Umgebungsvariable SEMANTIC_SEARCH_<NAME>_AKTIV noch abschalten kann. Standard an;
# "=false" schaltet ab. Keine Zeile auf der Admin-Seite. Name -> Feld in Settings.
NOTAUS: Dict[str, str] = {
    "feedback_gestoert": "feedback_gestoert_aktiv",
    "gepostet_ohne_konto": "gepostet_ohne_konto_aktiv",
    "null_treffer_anzahl": "null_treffer_anzahl_aktiv",
    "herkunft_pruefen": "herkunft_pruefen_aktiv",
    "suche_rueckmeldung": "suche_rueckmeldung_aktiv",
}


# Schalter mit Enddatum (Jura-Akte 28.11.2026): Name -> Admin-Einstellung mit dem letzten
# Tag (deutsche Zeit), an dem er wirkt (services/einstellungen_service.py). Danach wirkt
# er nicht, auch wenn Obergrenze und Admin-Wert an sind; die Admin-Seite sagt es.
# team_live hatte eines bis zur Basisfunktion (19.12.2026); team_live_bis begrenzt seitdem
# nur noch die Stundenbloecke.
ENDDATUM: Dict[str, str] = {}


def heute_berlin() -> date:
    return datetime.now(ZoneInfo("Europe/Berlin")).date()


class UnbekannterSchalter(KeyError):
    pass


class UnbekannterBereich(KeyError):
    pass


class BereichTeilweiseGesetzt(RuntimeError):
    """Setzen im Bereich brach ab; ``geaendert`` sind die bis dahin gesetzten Schalter."""

    def __init__(self, geaendert: List[str]):
        super().__init__(f"bis zum Fehler gesetzt: {', '.join(geaendert) or 'keiner'}")
        self.geaendert = list(geaendert)


class ObergrenzeAus(RuntimeError):
    """Einschalten ueber die Obergrenze hinaus: der Server erlaubt es nicht."""


class UnbekannteStufe(ValueError):
    """Keine der STUFEN, oder intern/50/50 an einem nicht gestaffelten Schalter."""


@dataclass(frozen=True)
class Schalterstand:
    name: str
    erklaerung: str
    umgebungsvariable: str
    obergrenze: bool
    admin_wert: bool
    wirksam: bool
    dsfa_hinweis: Optional[str]
    gruppe: str
    # Ein Hinweis steht und der Schalter ist nicht rechtlich freigegeben
    wartet_auf_recht: bool
    titel: str = ""
    # Nicht im Bereichsschalter (Schalterart.einzeln)
    einzeln: bool = False
    # Paket: der Schalter, von dem die anderen im Bereich abhaengen
    paket: bool = False
    # Name des Schalters, ohne den dieser nicht wirkt (VORAUSSETZUNG), sonst None
    voraussetzung: Optional[str] = None
    # Stufe (STUFEN); admin_wert und wirksam meinen "an", also fuer alle
    stufe: str = AUS
    # Ob intern und 50/50 gehen (Schalterart.gestaffelt)
    gestaffelt: bool = True
    # RELEASE oder INSTANZ_OPTION (Schalterart.zweck)
    zweck: str = RELEASE


AdminWert = Union[bool, str, Stufenwert]


class InternListe(Protocol):
    """Speicher der intern-Liste und der Widerspruchsliste (repositories/schalter_repository.py)."""

    def intern_kennungen(self) -> FrozenSet[str]: ...

    def intern_liste(self) -> List[Tuple[str, datetime]]: ...

    def intern_eintragen(self, kennung: str, admin: str) -> bool: ...

    def intern_austragen(self, kennung: str) -> bool: ...

    def widerspruch_kennungen(self) -> FrozenSet[str]: ...

    def widerspruch_liste(self) -> List[Tuple[str, date]]: ...

    def widerspruch_eintragen(
        self, kennung: str, eingegangen_am: date, admin: str
    ) -> bool: ...

    def widerspruch_austragen(self, kennung: str) -> bool: ...


class ListeNichtLesbar(RuntimeError):
    """Die Widerspruchsliste war nicht lesbar: 50/50 wirkt dann fuer niemanden neu."""


class SchalterService:
    def __init__(
        self,
        admin_werte_lesen: Callable[[], Dict[str, AdminWert]],
        admin_wert_setzen: Callable[[str, bool, str], None],
        cache_sekunden: float = CACHE_SEKUNDEN,
        uhr: Callable[[], float] = time.monotonic,
        enddatum: Optional[Callable[[str], Optional[date]]] = None,
        heute: Callable[[], date] = heute_berlin,
        stufe_speichern: Optional[
            Callable[[str, str, Optional[str], str], None]
        ] = None,
        intern_liste: Optional["InternListe"] = None,
    ):
        """
        ``admin_werte_lesen``: je Schalter ein Stufenwert, eine Stufe als Text oder ein
        Wahrheitswert (an/aus). ``stufe_speichern(name, stufe, salz, admin)`` speichert
        eine Stufe samt Verlauf; ohne Angabe gehen nur aus und an ueber
        ``admin_wert_setzen``. ``intern_liste``: Speicher der intern-Liste und der
        Widerspruchsliste (ohne Angabe beide leer und nicht pflegbar). ``enddatum``: liest zum Namen eines Schalters aus ENDDATUM den
        letzten Tag, an dem er wirkt (None: kein Ende). Ohne Angabe gilt kein Enddatum
        (Tests); der Dienst aus der Datenbank liest die Admin-Einstellungen.
        """
        self._enddatum = enddatum
        self._heute = heute
        self._lesen = admin_werte_lesen
        self._setzen = admin_wert_setzen
        self._stufe_speichern = stufe_speichern
        self._intern_liste = intern_liste
        self._cache_sekunden = cache_sekunden
        self._uhr = uhr
        self._werte: Optional[Dict[str, Stufenwert]] = None
        self._intern: Optional[FrozenSet[str]] = None
        self._widerspruch: Optional[FrozenSet[str]] = None
        self._gelesen_um = 0.0
        self._sperre = threading.Lock()

    def stufen(self, frisch: bool = False) -> Dict[str, Stufenwert]:
        """Stufen mit Cache; synchron (kurze Abfrage hoechstens je Cache-Dauer).

        ``frisch``: am Cache vorbei lesen (Admin-Seite, mehrere Replikas) und den
        Cache dabei erneuern. Ein Lesefehler laesst alle Schalter aus.
        """
        with self._sperre:
            if (
                not frisch
                and self._werte is not None
                and self._uhr() - self._gelesen_um < self._cache_sekunden
            ):
                return self._werte
            try:
                self._werte = {n: _stufenwert(w) for n, w in self._lesen().items()}
            except Exception as e:
                logger.error(
                    f"Schalter nicht gelesen, gelten als aus: {type(e).__name__}",
                    exc_info=True,
                )
                self._werte = {}
            self._intern = None
            self._widerspruch = None
            self._gelesen_um = self._uhr()
            return self._werte

    def intern(self) -> FrozenSet[str]:
        """Kennungen der intern-Liste, mit demselben Cache wie die Stufen; Fehler: leer."""
        self.stufen()
        with self._sperre:
            if self._intern is not None:
                return self._intern
        try:
            kennungen = (
                frozenset(self._intern_liste.intern_kennungen())
                if self._intern_liste
                else frozenset()
            )
        except Exception as e:
            logger.error(
                f"intern-Liste nicht gelesen, gilt als leer: {type(e).__name__}",
                exc_info=True,
            )
            kennungen = frozenset()
        with self._sperre:
            self._intern = kennungen
        return kennungen

    def widerspruch(self) -> FrozenSet[str]:
        """
        Kennungen der Widerspruchsliste (Art. 21 DSGVO), mit demselben Cache wie die
        Stufen. Anders als die intern-Liste gilt ein Lesefehler nicht als leer, sonst
        kaemen Konten, die widersprochen haben, still in eine Vergleichsgruppe: Er wirft
        ``ListeNichtLesbar`` (und wird nicht gecacht).
        """
        self.stufen()
        with self._sperre:
            if self._widerspruch is not None:
                return self._widerspruch
        if self._intern_liste is None:
            kennungen: FrozenSet[str] = frozenset()
        else:
            try:
                kennungen = frozenset(self._intern_liste.widerspruch_kennungen())
            except Exception as e:
                logger.error(
                    f"Widerspruchsliste nicht gelesen: {type(e).__name__}",
                    exc_info=True,
                )
                raise ListeNichtLesbar() from e
        with self._sperre:
            self._widerspruch = kennungen
        return kennungen

    def widerspruch_eintraege(self) -> List[Tuple[str, date]]:
        """Die Widerspruchsliste mit dem Tag des Eingangs (Admin-Seite); wirft bei Fehlern."""
        return self._intern_liste.widerspruch_liste() if self._intern_liste else []

    def widerspruch_eintragen(
        self, kennung: str, eingegangen_am: date, admin: str
    ) -> bool:
        """Eintragen; False, wenn sie schon dort steht. Gilt in diesem Prozess sofort."""
        if self._intern_liste is None:
            raise RuntimeError("Keine Widerspruchsliste")
        try:
            return self._intern_liste.widerspruch_eintragen(
                kennung, eingegangen_am, admin
            )
        finally:
            self._cache_verwerfen()

    def widerspruch_austragen(self, kennung: str) -> bool:
        """Austragen; False, wenn sie nicht dort stand. Gilt in diesem Prozess sofort."""
        if self._intern_liste is None:
            raise RuntimeError("Keine Widerspruchsliste")
        try:
            return self._intern_liste.widerspruch_austragen(kennung)
        finally:
            self._cache_verwerfen()

    def intern_eintraege(self) -> List[Tuple[str, datetime]]:
        """Die intern-Liste mit dem Zeitpunkt des Eintragens (Admin-Seite); wirft bei Fehlern."""
        return self._intern_liste.intern_liste() if self._intern_liste else []

    def intern_eintragen(self, kennung: str, admin: str) -> bool:
        """Eintragen; False, wenn sie schon dort steht. Gilt in diesem Prozess sofort."""
        if self._intern_liste is None:
            raise RuntimeError("Keine intern-Liste")
        try:
            return self._intern_liste.intern_eintragen(kennung, admin)
        finally:
            self._cache_verwerfen()

    def intern_austragen(self, kennung: str) -> bool:
        """Austragen; False, wenn sie nicht dort stand. Gilt in diesem Prozess sofort."""
        if self._intern_liste is None:
            raise RuntimeError("Keine intern-Liste")
        try:
            return self._intern_liste.intern_austragen(kennung)
        finally:
            self._cache_verwerfen()

    def _cache_verwerfen(self) -> None:
        with self._sperre:
            self._werte = None
            self._intern = None
            self._widerspruch = None

    def admin_werte(self, frisch: bool = False) -> Dict[str, bool]:
        """Ob ein Schalter auf "an" steht, also fuer alle (Bestand vor den Stufen)."""
        return {n: w.stufe == AN for n, w in self.stufen(frisch=frisch).items()}

    def admin_werte_streng(self) -> Dict[str, bool]:
        """
        Admin-Werte frisch aus der Datenbank, ohne Rueckfall auf "alle aus": Ein
        Lesefehler wirft. Fuer Laeufe, die nach dem Stand Daten loeschen (Abgleich der
        Muster-Hinweise); erneuert den Cache, damit die folgenden Fragen denselben
        Stand sehen. True heisst Stufe "an".
        """
        werte = {n: _stufenwert(w) for n, w in self._lesen().items()}
        with self._sperre:
            self._werte = werte
            self._intern = None
            self._widerspruch = None
            self._gelesen_um = self._uhr()
        return {n: w.stufe == AN for n, w in werte.items()}

    def admin_wert(self, name: str) -> bool:
        return bool(self.admin_werte().get(name, False))

    def wirksam(
        self, name: str, einstellungen: Settings, fuer: Optional[Person] = None
    ) -> bool:
        """
        Ob der Schalter fuer diese Person wirkt: Obergrenze, Stufe, Enddatum. Ohne
        ``fuer`` (None) wirkt nur die Stufe "an", wie fuer Abgemeldete.
        """
        name = TEIL_VON.get(name, name)
        if name in BASIS:
            return True
        # Ohne Obergrenze gar nicht erst lesen: Auf Prod fragt der Dienst die
        # Datenbank dann nicht.
        if not getattr(einstellungen, _art(name).feld):
            return False
        werte = self.stufen()
        # Die Listen nur lesen, wenn die Stufe sie braucht
        braucht_liste = (
            fuer is not None
            and fuer.angemeldet
            and not fuer.admin
            and _stufe_von(name, werte).stufe in (INTERN, HAELFTE)
        )
        intern = self.intern() if braucht_liste else frozenset()
        try:
            widerspruch = self.widerspruch() if braucht_liste else frozenset()
        except ListeNichtLesbar:
            # Lieber der bisherige Stand fuer alle als eine Zuordnung trotz Widerspruch
            return False
        if not _wirksam(name, einstellungen, werte, fuer, intern, widerspruch):
            return False
        return self.abgelaufen_am(name) is None

    def enddatum_von(self, name: str) -> Optional[date]:
        """Der letzte Tag, an dem der Schalter wirkt; None ohne Ende, date.min unlesbar."""
        if self._enddatum is None or name not in ENDDATUM:
            return None
        try:
            return self._enddatum(name)
        except Exception as e:
            # Lieber aus als ueber das Ende hinaus an
            logger.error(f"Enddatum von {name} nicht gelesen: {type(e).__name__}")
            return date.min

    def laeuft_irgendwo(self, name: str, einstellungen: Settings) -> bool:
        """
        Ob der Schalter fuer irgendwen wirkt: Obergrenze, Stufe nicht "aus" (also ab
        "intern", denn Admins gibt es immer), Voraussetzung ebenso, Enddatum nicht
        vorbei. Fuer die Datenschutzerklaerung (Art. 13 DSGVO): Sie beschreibt, was der
        Verein verarbeitet, nicht was eine Person sieht, und zeigt den Absatz einer
        Funktion darum allen, auch Abgemeldeten und der Gruppe "bisher" (Jura 19.12.2026).
        """
        name = TEIL_VON.get(name, name)
        if name in BASIS:
            return True
        if not getattr(einstellungen, _art(name).feld):
            return False
        werte = self.stufen()
        if _stufe_von(name, werte).stufe == AUS:
            return False
        voraussetzung = VORAUSSETZUNG.get(name)
        if voraussetzung is not None and not self.laeuft_irgendwo(
            voraussetzung, einstellungen
        ):
            return False
        return self.abgelaufen_am(name) is None

    def abgelaufen_am(self, name: str) -> Optional[date]:
        """Das Enddatum, wenn der Schalter eins hat und es vorbei ist; sonst None."""
        bis = self.enddatum_von(name)
        if bis is not None and self._heute() > bis:
            return bis
        return None

    def stand(
        self, einstellungen: Settings, frisch: bool = False
    ) -> List[Schalterstand]:
        """Stand aller Schalter nach Gruppen (GRUPPEN); ``frisch`` liest die
        Admin-Werte am Cache vorbei."""
        werte = self.stufen(frisch=frisch)
        return [
            _stand(
                art,
                einstellungen,
                werte,
                self.abgelaufen_am(art.name),
                self.enddatum_von(art.name),
            )
            for art in sorted(SCHALTER.values(), key=lambda a: GRUPPEN.index(a.gruppe))
        ]

    def bereich_setzen(
        self, gruppe: str, an: bool, admin: str, einstellungen: Settings
    ) -> List[str]:
        """
        Bereichsschalter: alle Schalter des Bereichs ausser den einzelnen auf einmal an
        oder aus. Gesetzt wird je Schalter wie mit ``setzen`` (Verlauf je Schalter); beim
        Einschalten bleiben Schalter ohne Obergrenze aus, Schalter mit dem Wert schon
        unveraendert. Gibt die Namen der geaenderten Schalter zurueck.
        """
        if gruppe not in GRUPPEN:
            raise UnbekannterBereich(gruppe)
        # Streng: ein Lesefehler darf "alle aus" nicht stumm zum Nichtstun machen.
        # Ein Schalter auf intern oder 50/50 geht dabei auf an bzw. aus.
        self.admin_werte_streng()
        werte = self.stufen()
        ziel = AN if an else AUS
        geaendert: List[str] = []
        try:
            for art in SCHALTER.values():
                if art.gruppe != gruppe or art.einzeln:
                    continue
                if _stufe_von(art.name, werte).stufe == ziel:
                    continue
                if an and not getattr(einstellungen, art.feld):
                    continue
                self._speichern(art.name, ziel, None, admin)
                geaendert.append(art.name)
        except Exception as e:
            teil = ", ".join(geaendert) or "keiner"
            logger.error(
                f"Bereich {gruppe} nur teilweise gesetzt ({teil}): {type(e).__name__}",
                exc_info=True,
            )
            raise BereichTeilweiseGesetzt(geaendert) from e
        finally:
            # Auch nach einem Teilfehler nicht mit dem alten Stand antworten
            with self._sperre:
                self._werte = None
        return geaendert

    def setzen(self, name: str, an: bool, admin: str, einstellungen: Settings) -> None:
        """Admin-Wert setzen. Ausschalten geht immer, Einschalten nur unter der Obergrenze."""
        self.stufe_setzen(name, AN if an else AUS, admin, einstellungen)

    def stufe_setzen(
        self, name: str, stufe: str, admin: str, einstellungen: Settings
    ) -> None:
        """
        Stufe setzen. "aus" geht immer, jede andere nur unter der Obergrenze; intern und
        50/50 nur an gestaffelten Schaltern. Beim Wechsel auf 50/50 entsteht ein neues
        Salz, bleibt es bei 50/50, bleibt das Salz (dieselben Gruppen); jede andere
        Stufe verwirft es.
        """
        art = _art(name)
        if stufe not in STUFEN:
            raise UnbekannteStufe(stufe)
        if stufe in (INTERN, HAELFTE) and not art.gestaffelt:
            raise UnbekannteStufe(stufe)
        if stufe != AUS and not getattr(einstellungen, art.feld):
            raise ObergrenzeAus(name)
        salz = None
        if stufe == HAELFTE:
            bisher = _stufe_von(name, self.stufen(frisch=True))
            salz = (
                bisher.salz
                if bisher.stufe == HAELFTE and bisher.salz
                else secrets.token_hex(16)
            )
        self._speichern(name, stufe, salz, admin)
        with self._sperre:
            self._werte = None

    def _speichern(
        self, name: str, stufe: str, salz: Optional[str], admin: str
    ) -> None:
        if self._stufe_speichern is not None:
            self._stufe_speichern(name, stufe, salz, admin)
        elif stufe in (AN, AUS):
            self._setzen(name, stufe == AN, admin)
        else:
            raise UnbekannteStufe(stufe)


def _stufe_von(name: str, werte: Dict[str, Stufenwert]) -> Stufenwert:
    """Die gespeicherte Stufe; nicht gestaffelte Schalter kennen nur aus und an."""
    wert = werte.get(name, Stufenwert())
    if wert.stufe in (INTERN, HAELFTE) and not _art(name).gestaffelt:
        return Stufenwert()
    return wert


def _stand(
    art: Schalterart,
    einstellungen: Settings,
    werte: Dict[str, Stufenwert],
    abgelaufen: Optional[date] = None,
    bis: Optional[date] = None,
) -> Schalterstand:
    hinweis = art.einschalt_hinweis or (DSFA_HINWEIS if art.dsfa_hinweis else None)
    erklaerung = art.erklaerung
    if abgelaufen is None and bis is not None:
        erklaerung += (
            f" Endet nach dem {bis.strftime('%d.%m.%Y')} (Einstellung "
            f"{ENDDATUM[art.name]})."
        )
    if abgelaufen is not None:
        erklaerung += (
            f" Abgelaufen: wirkt seit dem Ende am {abgelaufen.strftime('%d.%m.%Y')} "
            f"(Einstellung {ENDDATUM[art.name]}) nicht mehr, auch wenn er an steht."
            if abgelaufen != date.min
            else f" Enddatum ({ENDDATUM[art.name]}) nicht lesbar: wirkt nicht."
        )
    return Schalterstand(
        name=art.name,
        erklaerung=erklaerung,
        umgebungsvariable=art.umgebungsvariable,
        obergrenze=bool(getattr(einstellungen, art.feld)),
        admin_wert=_stufe_von(art.name, werte).stufe == AN,
        wirksam=_wirksam(art.name, einstellungen, werte) and abgelaufen is None,
        dsfa_hinweis=hinweis,
        gruppe=art.gruppe,
        wartet_auf_recht=bool(hinweis) and not art.rechtlich_freigegeben,
        titel=art.titel,
        einzeln=art.einzeln,
        paket=bool(art.teile),
        voraussetzung=VORAUSSETZUNG.get(art.name),
        stufe=_stufe_von(art.name, werte).stufe,
        gestaffelt=art.gestaffelt,
        zweck=art.zweck,
    )


def _an(
    name: str,
    einstellungen: Settings,
    werte: Dict[str, Stufenwert],
    fuer: Optional[Person] = None,
    intern: FrozenSet[str] = frozenset(),
    widerspruch: FrozenSet[str] = frozenset(),
) -> bool:
    """Obergrenze und Stufe fuer die Person, ohne Kopplungen an andere Schalter."""
    art = _art(name)
    return bool(getattr(einstellungen, art.feld)) and stufe_wirkt(
        _stufe_von(name, werte), fuer, intern, widerspruch
    )


# Einzelschalter, die nur zusammen mit einem anderen Schalter wirken: Name -> Schalter.
# Seit der Schalter-Diaet (14.12.2026) haengen die uebrigen Schalter nur noch an
# Basisfunktionen (team_duelle an teams, danke_ohne_konto an wirkungs_echo,
# spickzettel_konto an haeppchen);
# die sind immer an, darum ist die Liste leer.
VORAUSSETZUNG: Dict[str, str] = {}


def _wirksam(
    name: str,
    einstellungen: Settings,
    werte: Dict[str, Stufenwert],
    fuer: Optional[Person] = None,
    intern: FrozenSet[str] = frozenset(),
    widerspruch: FrozenSet[str] = frozenset(),
) -> bool:
    if name in BASIS:
        return True
    an = _an(name, einstellungen, werte, fuer, intern, widerspruch)
    paket = VORAUSSETZUNG.get(name)
    if paket is None:
        return an
    return an and _wirksam(paket, einstellungen, werte, fuer, intern, widerspruch)


def oeffentliche_schalter() -> List[str]:
    """Namen der Schalter, deren wirksamen Wert GET /api/v1/funktionen meldet: die
    oeffentlichen Schalter, ihre frueheren Teile (TEIL_VON) und die Basisfunktionen der
    Schalter-Diaet (BASIS, immer an)."""
    namen = [art.name for art in SCHALTER.values() if art.oeffentlich]
    namen += [t for t, p in TEIL_VON.items() if SCHALTER[p].oeffentlich]
    return namen + sorted(BASIS)


def notaus_wirksam(name: str, einstellungen: Optional[Settings] = None) -> bool:
    """
    Ob eine Basisfunktion mit Not-Aus (NOTAUS) laeuft: an, solange ihre
    Umgebungsvariable nicht auf false steht. Kein Admin-Wert, keine Datenbank.
    """
    try:
        feld = NOTAUS[name]
    except KeyError:
        raise UnbekannterSchalter(name)
    e = einstellungen if einstellungen is not None else globale_settings
    return bool(getattr(e, feld))


def _art(name: str) -> Schalterart:
    try:
        return SCHALTER[name]
    except KeyError:
        raise UnbekannterSchalter(name)


def _aus_datenbank() -> SchalterService:
    from repositories.schalter_repository import get_schalter_repository

    return SchalterService(
        admin_werte_lesen=lambda: get_schalter_repository().stufen(),
        admin_wert_setzen=lambda n, a, w: get_schalter_repository().setzen(n, a, w),
        stufe_speichern=lambda n, s, z, w: get_schalter_repository().stufe_setzen(
            n, s, z, w
        ),
        intern_liste=_InternAusDatenbank(),
        enddatum=_enddatum_aus_einstellungen,
    )


class _InternAusDatenbank:
    """Die intern-Liste aus der Tabelle schalter_intern, Repository erst beim Zugriff."""

    @staticmethod
    def _repo():
        from repositories.schalter_repository import get_schalter_repository

        return get_schalter_repository()

    def intern_kennungen(self) -> FrozenSet[str]:
        return self._repo().intern_kennungen()

    def intern_liste(self) -> List[Tuple[str, datetime]]:
        return self._repo().intern_liste()

    def intern_eintragen(self, kennung: str, admin: str) -> bool:
        return self._repo().intern_eintragen(kennung, admin)

    def intern_austragen(self, kennung: str) -> bool:
        return self._repo().intern_austragen(kennung)

    def widerspruch_kennungen(self) -> FrozenSet[str]:
        return self._repo().widerspruch_kennungen()

    def widerspruch_liste(self) -> List[Tuple[str, date]]:
        return self._repo().widerspruch_liste()

    def widerspruch_eintragen(
        self, kennung: str, eingegangen_am: date, admin: str
    ) -> bool:
        return self._repo().widerspruch_eintragen(kennung, eingegangen_am, admin)

    def widerspruch_austragen(self, kennung: str) -> bool:
        return self._repo().widerspruch_austragen(kennung)


def _enddatum_aus_einstellungen(name: str) -> Optional[date]:
    """Das Enddatum aus der Admin-Einstellung; unlesbar: date.min (wirkt nicht)."""
    from services.einstellungen_service import datum_lesen, get_einstellungen_service

    wert = get_einstellungen_service().wert(ENDDATUM[name])
    return datum_lesen(wert) or date.min


_service: Optional[SchalterService] = None


def get_schalter_service() -> SchalterService:
    global _service
    if _service is None:
        _service = _aus_datenbank()
    return _service


def schalter_service_setzen(service: Optional[SchalterService]) -> None:
    """Fuer Tests: einen eigenen Dienst einsetzen (None: wieder aus der Datenbank)."""
    global _service
    _service = service


def schalter_laeuft_irgendwo(
    name: str, einstellungen: Optional[Settings] = None
) -> bool:
    """Ob der Schalter fuer irgendwen wirkt (SchalterService.laeuft_irgendwo)."""
    return get_schalter_service().laeuft_irgendwo(
        name, einstellungen if einstellungen is not None else globale_settings
    )


def schalter_wirksam(
    name: str,
    einstellungen: Optional[Settings] = None,
    fuer: Optional[Person] = None,
) -> bool:
    """
    Ob der Schalter wirkt: Obergrenze aus ``einstellungen`` (sonst global) und Stufe fuer
    ``fuer``; ohne Angabe die Person der laufenden Anfrage (PERSON_JETZT), ausserhalb
    einer Anfrage niemand (nur "an"). ``NIEMAND`` fragt ausdruecklich nach "fuer alle".
    """
    return get_schalter_service().wirksam(
        name,
        einstellungen if einstellungen is not None else globale_settings,
        fuer if fuer is not None else PERSON_JETZT.get(),
    )
