"""
Meilensteine (GLOSSARY.md "Meilenstein" und "Wegmarke", docs/VISION.md "Motivation",
ADR 0004, #351).

Drei Arten:
- Wirkung: eine erreichte Schwelle bei der Wirkung der eigenen Beitraege (erste
  Nutzung durch andere, 10, 50 und 100 Nutzungen, erste Zustimmung).
- Unterstuetzung: Arbeit, die selbst keine Nutzung erzeugt (ADR 0004, "Drei Stufen"):
  fremde Einwuerfe ausformuliert, eigene Einwuerfe, die andere ausformuliert haben.
- Weg: eine Wegmarke, das eigene Tun (erster Einwurf, erster sichtbarer Beitrag,
  erster Kommentar zu einer Aussage, die ersten 10 Bewertungen). "Wegmarke" ist nur
  noch der interne Name dieser Art; fuer Lesende ist es ein Meilenstein wie die
  anderen, und seit dem 28.11.2026 zaehlt sie auch fuer das Abzeichen in der
  Rangliste (ADR 0004, Nachtrag "Meilensteine zusammengelegt"); nur im Altmodell
  (Abzeichen am Anzeigenamen, ausgeschaltet) zaehlt sie weiter nicht.

Jeder Meilenstein hat einen sprechenden Namen (wofuer es ihn gibt), einen Untertitel
mit einer Redewendung und eine Beschreibung; das Bild ist ein Motiv aus Fluent Emoji
unter public/meilensteine/ (scripts/meilensteine_holen.py im Frontend). Bild und
Bildnachweis stehen je Meilenstein: Ein eigenes Bild (etwa aus einer spaeteren
Kooperation mit einer Kuenstlerin) ersetzt das Motiv eines einzelnen Meilensteins,
mit eigenem Nachweis, eigener Lizenzdatei daneben und Eintrag in COPYRIGHT. Die Kennungen
bleiben, auch wenn sich ein Name aendert: Der Browser merkt sich an ihnen, welche
Meilensteine schon gezeigt wurden.

Hier steht nur die Rechnung. Woher die Zahlen kommen (entdoppelte Nutzung, Stimmen
ohne eigene und ohne Startkonten), entscheidet services/meilensteine_service.py.
Die Schwellen sind Teil der Produktentscheidung in docs/VISION.md, keine
Stellschrauben wie die Punktegewichte; deshalb stehen sie hier und nicht in der
Konfiguration.
"""

from dataclasses import dataclass
from typing import List, Tuple

WIRKUNG = "wirkung"
UNTERSTUETZUNG = "unterstuetzung"
WEG = "weg"

# Was fuer das Abzeichen in der Rangliste zaehlt (services/abzeichen_service.py): seit dem
# 28.11.2026 alle Meilensteine des Servers, auch die Art WEG (Entscheidung Maintainer,
# docs/DSFA_NACHTRAG_SPIELGEFUEHL.md V28).
ARTEN_FUERS_ABZEICHEN = frozenset({WIRKUNG, UNTERSTUETZUNG, WEG})
# Altmodell ohne spielgefuehl_buehne (Abzeichen am Anzeigenamen, seit dem Schalter-Umbau
# 27.11.2026 toter Pfad, docs/DSFA.md V22): weiter ohne die Art WEG.
ARTEN_AM_NAMEN = frozenset({WIRKUNG, UNTERSTUETZUNG})

# Zwei Wegmarken gibt es nur im Geraet, nicht hier: "Erste Antwort gepostet" und "Neugier
# befriedigt" (Frontend shared/wegmarken-geraet, Jura 28.11.2026); der Server kennt sie nicht,
# deshalb zaehlen sie auch nicht fuer das Abzeichen.

# Nachweis der Fluent-Motive (public/meilensteine/FLUENT-EMOJI-LIZENZ.txt).
FLUENT_EMOJI = "Motiv: Fluent Emoji, © Microsoft Corporation, MIT-Lizenz"


@dataclass(frozen=True)
class Meilensteindaten:
    """Was zu Meilensteinen zaehlt, schon gefiltert und gezaehlt."""

    nutzungen: int = 0
    zustimmungen: int = 0
    einwuerfe_ausformuliert: int = 0
    eigene_einwuerfe_von_anderen_ausformuliert: int = 0
    # Wegmarken: eigene, nicht verworfene Einwuerfe; sichtbare Beitraege (ab dem
    # Speichern, ohne Wartezeit seit dem 28.11.2026); sichtbare Kommentare, auf die eine
    # sichtbare Aussage als Antwort verweist.
    einwuerfe: int = 0
    beitraege_sichtbar: int = 0
    kommentare_zu_aussagen: int = 0
    # Eigene Stimmen zu fremden Beitraegen (dieselbe Zaehlung wie fuer die Punkte).
    bewertungen: int = 0
    # Von der Redaktion freigegebene eigene Uebungen (Schalter uebung_einreichen)
    uebungen_freigegeben: int = 0


@dataclass(frozen=True)
class Meilensteinart:
    """Ein Meilenstein ohne Stand: was er heisst, wie er aussieht, wann er erreicht ist."""

    kennung: str
    name: str
    untertitel: str
    beschreibung: str
    bild: str
    art: str
    feld: str
    schwelle: int
    # Wer das Bild gemacht hat und unter welcher Lizenz; gezeigt am Medaillon.
    bildnachweis: str = FLUENT_EMOJI


@dataclass(frozen=True)
class Meilenstein:
    kennung: str
    name: str
    untertitel: str
    beschreibung: str
    bild: str
    art: str
    schwelle: int
    stand: int
    bildnachweis: str = FLUENT_EMOJI

    @property
    def erreicht(self) -> bool:
        return self.stand >= self.schwelle

    @property
    def zaehlt_fuers_abzeichen(self) -> bool:
        return self.art in ARTEN_FUERS_ABZEICHEN

    @property
    def zaehlt_am_namen(self) -> bool:
        return self.art in ARTEN_AM_NAMEN


def _bild(datei: str) -> str:
    return f"meilensteine/{datei}"


# In der Reihenfolge der Anzeige: erst die Wegmarken und ersten Schritte, dann die
# Wirkung, zuletzt die grossen Zahlen der Unterstuetzungsarbeit.
MEILENSTEINE: Tuple[Meilensteinart, ...] = (
    Meilensteinart(
        kennung="einwurf-1",
        name="Erstes Fundstück",
        untertitel="Augen auf",
        beschreibung=(
            "Dein erstes Fundstück liegt bereit. Was daraus wird, weiß noch "
            "niemand, aber gefunden ist gefunden."
        ),
        bild=_bild("korb.svg"),
        art=WEG,
        feld="einwuerfe",
        schwelle=1,
    ),
    Meilensteinart(
        kennung="beitrag-gehalten-1",
        name="Erste Antwort",
        untertitel="Der Anfang ist gemacht",
        beschreibung=(
            "Deine erste Antwort steht. Ab jetzt kann sie anderen die "
            "passenden Worte geben."
        ),
        bild=_bild("setzling.svg"),
        art=WEG,
        feld="beitraege_sichtbar",
        schwelle=1,
    ),
    Meilensteinart(
        kennung="aussage-kommentiert-1",
        name="Erste Gegenrede",
        untertitel="„Nein!“",
        beschreibung=(
            "Irgendwo wurde etwas behauptet, und du hast nicht nur den Kopf "
            "geschüttelt, sondern aufgeschrieben, warum. Dein Nacken dankt es dir."
        ),
        bild=_bild("sprechblase.svg"),
        art=WEG,
        feld="kommentare_zu_aussagen",
        schwelle=1,
    ),
    Meilensteinart(
        kennung="uebung-1",
        name="Erste Übung",
        untertitel="Vorgemacht",
        beschreibung=(
            "Die Redaktion hat deine erste Übung freigegeben. Bald üben andere "
            "mit deinen Worten."
        ),
        bild=_bild("buecher.svg"),
        art=UNTERSTUETZUNG,
        feld="uebungen_freigegeben",
        schwelle=1,
    ),
    Meilensteinart(
        kennung="bewertungen-10",
        name="Erste 10 Bewertungen",
        untertitel="Zünglein an der Waage",
        beschreibung=(
            "Zehnmal hast du gesagt, was hilft und was nicht. Ohne Stimmen wie "
            "deine wüsste niemand, wohin der Daumen zeigen soll."
        ),
        bild=_bild("waage.svg"),
        art=WEG,
        feld="bewertungen",
        schwelle=10,
    ),
    Meilensteinart(
        kennung="ausformuliert-1",
        name="Erste Antwort zu einem fremden Fundstück",
        untertitel="Butter bei die Fische",
        beschreibung=(
            "Jemand anderes hat etwas gefunden, du hast es aufgeschrieben. "
            "Arbeitsteilung, bei der du den Teil mit den Kommas übernommen hast."
        ),
        bild=_bild("butter.svg"),
        art=UNTERSTUETZUNG,
        feld="einwuerfe_ausformuliert",
        schwelle=1,
    ),
    Meilensteinart(
        kennung="nutzung-1",
        name="Erstmals genutzt",
        untertitel="Ausgeflogen",
        beschreibung=(
            "Jemand hat deine Antwort mitgenommen. Wohin, verraten wir nicht, "
            "weil wir es selbst nicht wissen."
        ),
        bild=_bild("vogel.svg"),
        art=WIRKUNG,
        feld="nutzungen",
        schwelle=1,
    ),
    Meilensteinart(
        kennung="nutzung-10",
        name="10-mal genutzt",
        untertitel="Hat sich rumgesprochen",
        beschreibung=(
            "Deine Worte sind jetzt an Orten unterwegs, an denen du nie warst. "
            "Postkarten schreiben sie keine."
        ),
        bild=_bild("lautsprecher.svg"),
        art=WIRKUNG,
        feld="nutzungen",
        schwelle=10,
    ),
    Meilensteinart(
        kennung="nutzung-50",
        name="50-mal genutzt",
        untertitel="Selbstläufer",
        beschreibung=(
            "Deine Antworten kommen inzwischen ohne dich zurecht. Nimm es nicht "
            "persönlich, so ist das mit dem Erwachsenwerden."
        ),
        bild=_bild("laufschuh.svg"),
        art=WIRKUNG,
        feld="nutzungen",
        schwelle=50,
    ),
    Meilensteinart(
        kennung="nutzung-100",
        name="100-mal genutzt",
        untertitel="Dreistellig",
        beschreibung=(
            "Hundert Nutzungen. Wir zählen ab hier weiter, feierlicher wird es "
            "allerdings nicht."
        ),
        bild=_bild("hundert.svg"),
        art=WIRKUNG,
        feld="nutzungen",
        schwelle=100,
    ),
    Meilensteinart(
        kennung="zustimmung-1",
        name="Erste Zustimmung",
        untertitel="Nicht allein",
        beschreibung=(
            "Ein Mensch stimmt dir zu. Statistisch noch keine Bewegung, aber "
            "Bewegungen fangen selten größer an."
        ),
        bild=_bild("handschlag.svg"),
        art=WIRKUNG,
        feld="zustimmungen",
        schwelle=1,
    ),
    Meilensteinart(
        kennung="ausformuliert-10",
        name="10 Antworten zu fremden Fundstücken",
        untertitel="Schreibstube",
        beschreibung=(
            "Zehnmal hast du aus fremden Fundstücken eine Antwort gemacht. "
            "Andere nennen das Ghostwriting, wir nennen es Mannschaftssport."
        ),
        bild=_bild("fueller.svg"),
        art=UNTERSTUETZUNG,
        feld="einwuerfe_ausformuliert",
        schwelle=10,
    ),
    Meilensteinart(
        kennung="eingeworfen-10",
        name="10 deiner Fundstücke aufgegriffen",
        untertitel="Gute Nase",
        beschreibung=(
            "Zu zehn deiner Funde haben andere geschrieben. Du riechst, wo "
            "eine Antwort fehlt, und musst sie nicht einmal selbst schreiben."
        ),
        bild=_bild("nase.svg"),
        art=UNTERSTUETZUNG,
        feld="eigene_einwuerfe_von_anderen_ausformuliert",
        schwelle=10,
    ),
)


def meilensteine_berechnen(daten: Meilensteindaten) -> List[Meilenstein]:
    """Alle Meilensteine mit Stand; ``erreicht`` sagt, welche schon geschafft sind."""
    return [
        Meilenstein(
            kennung=m.kennung,
            name=m.name,
            untertitel=m.untertitel,
            beschreibung=m.beschreibung,
            bild=m.bild,
            art=m.art,
            schwelle=m.schwelle,
            stand=getattr(daten, m.feld),
            bildnachweis=m.bildnachweis,
        )
        for m in MEILENSTEINE
    ]
