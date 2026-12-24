"""
Spielgefuehl als eine Einstellung in drei Stufen (GLOSSARY.md "Spielgefühl", Schalter
``spielgefuehl_buehne``): eine Frage statt der drei Einwilligungen "Punkte und
Meilensteine", "Abzeichen am Namen" und "Rangliste".

- ``aus``: nichts wird berechnet, nichts gezeigt.
- ``fuer_mich``: Punkte und Meilensteine, die nur die Person sieht.
- ``rangliste``: zusaetzlich in der Saison-Rangliste mit dem gewaehlten Namen
  (Anzeigename oder Zufallsname), Platz, Punkten und Abzeichen. Abzeichen erscheinen
  nur dort, nie am Anzeigenamen; die Rangliste sehen nur Mitspielende, erst ab zehn.

Eine Bühne, ein Zweck je Stufe: Jede Stufe fuegt genau einen Zweck mit einem
Empfaengerkreis hinzu, die Rangliste setzt die Punkte sachlich voraus (Jura 26.11.).
Die Stufen stehen gleich gross und ohne Vorauswahl nebeneinander; die
Gemeinschafts-Option zuerst, die sparsamere danach (``REIHENFOLGE``, Leitlinie
"Community zuerst, Datenschutz als Alternative"). Auch der Name in der Rangliste ist
eine Pflichtwahl ohne Vorauswahl (``NAMENS_VORBELEGUNG``).

Der Wortlaut traegt eine Kennung wie die anderen Einwilligungen; wer ihn aendert,
legt eine neue Kennung an und laesst die alte stehen. Dieses Modul ist rein.
"""

from dataclasses import dataclass, field, replace
from datetime import datetime
from enum import Enum
from typing import Dict, FrozenSet, Iterable, Optional, Tuple


class Stufe(str, Enum):
    AUS = "aus"
    FUER_MICH = "fuer_mich"
    RANGLISTE = "rangliste"


# Gemeinschafts-Option zuerst, Datenschutz-Alternative danach (Sebastian 26.11.); die
# Knoepfe bleiben gleich gross und ohne Vorauswahl.
REIHENFOLGE: Tuple[Stufe, ...] = (Stufe.RANGLISTE, Stufe.FUER_MICH, Stufe.AUS)

AKTUELLER_WORTLAUT = "spielgefuehl-2026-12-23"
"""
Der Wortlaut, den die Frage zeigt, unabhaengig von den Schaltern: die kurze Fassung vom
18.12. (Jura 17.12.), deren Einleitung seit dem 23.12. auch die Uebungen als Quelle der
Punkte nennt (Jura 23.12.), sonst mit denselben Zwecken wie ``-12-09`` (Punkte, Meilensteine,
Quest-Punkte, Rangliste, Pruefung gegen Absprachen mit Zustimmungen), die ausdrueckliche
Erklaerung einmal im Fuss statt in jeder Stufe.
"""

QUEST_WORTLAUTE: FrozenSet[str] = frozenset(
    {
        "spielgefuehl-2026-11-28",
        "spielgefuehl-2026-12-09",
        "spielgefuehl-2026-12-18",
        AKTUELLER_WORTLAUT,
    }
)
"""
Die Wortlaute, die Quest-Punkte nennen: Quest-Punkte bekommt nur, wer zu einem davon ab
``fuer_mich`` eingewilligt hat, und nur fuer Antworten ab dieser Einwilligung
(``quest_einwilligung_seit``). Eigens aufgezaehlt, nicht aus ``GLEICHE_ZWECKE``
abgeleitet (Jura 17.12., b3): Wer bis zur neuen Antwort auf ``-11-28``, ``-12-09``
oder ``-12-18`` steht, behaelt seine Quest-Punkte, und ein Wechsel zu ``-12-23``
unterbricht die Einwilligung nicht.
"""

STIMMEN_WORTLAUTE: FrozenSet[str] = (
    frozenset({"spielgefuehl-2026-11-27"}) | QUEST_WORTLAUTE
)
"""
Die Wortlaute, die gegenseitige Zustimmungen im Schutz gegen Absprachen nennen:
Zustimmungen fliessen nur bei Paaren in die Muster-Hinweise ein, in denen beide Konten
zu einem davon ab ``fuer_mich`` eingewilligt haben (``stimmen_eingewilligt``).
"""

UEBUNGEN_WORTLAUTE: FrozenSet[str] = frozenset({"spielgefuehl-2026-12-23"})
"""
Die Wortlaute, die Uebungen als Quelle der Punkte nennen: Freigegebene eingereichte
Uebungen zaehlen fuer Punkte und den Meilenstein "Erste Uebung" nur, wenn die juengste
Antwort zu einem davon ab ``fuer_mich`` steht (``uebungen_eingewilligt``), dann auch die
frueher freigegebenen (Jura 23.12.). Eine neue Fassung, die Uebungen nennt, kommt dazu.
"""

THEMEN_WORTLAUTE: FrozenSet[str] = frozenset({"spielgefuehl-2026-12-23"})
"""
Die Wortlaute, die Punkte fuer gleich gewaehlte Themen nennen ("Themen gemeinsam
zuordnen", Jura 23.12.): Solche Punkte gibt es nur, wenn die juengste Antwort zu einem
davon ab ``fuer_mich`` steht.
"""

GLEICHE_ZWECKE: FrozenSet[str] = frozenset({AKTUELLER_WORTLAUT})
"""
Die Wortlaute, zu denen eine Antwort nicht neu gefragt wird (``neu_fragen``): nur der
aktuelle. ``-11-28`` und ``-12-09`` haben zwar dieselben Zwecke, werden aber einmal
weich neu gefragt, weil sich der Text deutlich geaendert hat (Sebastian 17.12.: "Weich,
als Paket an Jura"), ``-12-18``, weil ihre Einleitung die Uebungen nicht nannte (Jura
23.12.; Punkte fuers Ueben zaehlen dort weiter, die fuer eingereichte Uebungen nicht,
``UEBUNGEN_WORTLAUTE``): Bis zur neuen Antwort gilt die bisherige Stufe weiter
(``GELTENDE_WORTLAUTE``), die App zeigt sie und fragt darunter ohne Vorauswahl.
"""

# Vorbelegung der Namenswahl in der Rangliste: None = keine, die Person waehlt aktiv.
# Eine Vorbelegung "Anzeigename" ist unzulaessig (Jura 26.11.: ErwGr 32, Planet49,
# Art. 25 Abs. 2 DSGVO); ohne Wahl ist "Mitspielen" nicht absendbar. So lassen.
NAMENS_VORBELEGUNG: Optional[bool] = None

# Einmal fuer Konten, die bisher Abzeichen am Anzeigenamen gezeigt haben (Jura 26.11.).
HINWEIS_ABZEICHEN_NUR_RANGLISTE = (
    "Abzeichen zeigen wir jetzt nur noch in der Rangliste."
)


# Name des Verantwortlichen genau wie im Abschnitt "Verantwortlicher" der
# Datenschutzerklaerung (VEREIN.NAME, frontend shared/legal-entity.ts; Jura 26.11.).
VERANTWORTLICHER = "NETZBEGRÜNUNG — Verein für grüne Netzkultur e. V."


@dataclass(frozen=True)
class StufenText:
    titel: str
    text: str


@dataclass(frozen=True)
class Wortlaut:
    ueberschrift: str
    einleitung: str
    stufen: Dict[Stufe, StufenText]
    # Direkt unter den drei Stufen: die Einwilligung in den Schutz gegen Absprachen
    # (Paar-Pruefwert, Muster-Hinweis an Admins) fuer beide Stufen ueber "aus"
    absprachen: str
    # Nur fuer Stufe rangliste: die Pflichtwahl des Namens und der Hilfetext dazu
    namenswahl_frage: str
    namenswahl_anzeigename: str
    namenswahl_zufallsname: str
    namenswahl_tipp: str
    fuss: str
    # Ab -12-18 (Jura 17.12., J2): der sichtbare Satz direkt ueber "Speichern" als Teil
    # des Nachweises (Art. 7 Abs. 1 DSGVO); die App liest ihn von hier. Leer bei
    # frueheren Fassungen, deren Satz nur in der App stand.
    speichern_satz: str = ""
    # Ab -12-18 (Jura 17.12., J10): sichtbar an der Namenswahl; der Tipp steht dann nur
    # noch im aufklappbaren Wortlaut. Leer bei frueheren Fassungen.
    namenswahl_warnung: str = ""
    # Ab -12-18 (Jura 17.12., J7): die sichtbaren Kurzzeilen je Stufe, in ihrer Reihenfolge,
    # als Nachweis dessen, was vor dem Speichern sichtbar war (Art. 7 Abs. 1 DSGVO). Die
    # Symbole davor sind Zierde und stehen nur in der App. Leer bei frueheren Fassungen.
    kurzzeilen: Dict[Stufe, Tuple[str, ...]] = field(default_factory=dict)


# Wortlaut von Jura (26.11., vorlaeufig zum Bauen, endgueltig vor dem Go), Stufe 3
# und Namenswahl aus der Nachsteuerung vom selben Abend, der Satz zu Absprachen aus der
# Antwort auf die Fachfragen zu PR #849.
WORTLAUTE: Dict[str, Wortlaut] = {
    "spielgefuehl-2026-11-26": Wortlaut(
        ueberschrift="Spielgefühl: Wie möchtest du mitspielen?",
        einleitung=(
            "Aus deiner Mitwirkung, also deinen Beiträgen, Einwürfen und Bewertungen "
            "und wie andere deine Beiträge nutzen, können wir Punkte und Meilensteine "
            "berechnen. Daraus lässt sich schließen, dass und wie stark du dich bei "
            "Gut gesagt engagierst."
        ),
        stufen={
            Stufe.RANGLISTE: StufenText(
                titel="In der Saison-Rangliste mitspielen",
                text=(
                    "Ich willige ausdrücklich ein, dass aus meiner Mitwirkung Punkte und "
                    "Meilensteine berechnet werden und dass ich in der Rangliste der "
                    "laufenden Saison erscheine, mit dem Namen, den ich unten wähle, "
                    "meinem Platz, meinen Punkten und meinen Abzeichen (Art. 9 Abs. 2 "
                    "lit. a DSGVO). Die Rangliste sehen nur Angemeldete, die selbst "
                    "mitspielen, und erst ab zehn Teilnehmenden. Angemeldet sind nicht "
                    "nur Mitglieder, und Screenshots kann Gut gesagt nicht verhindern. "
                    "Mit meinem Anzeigenamen sehen die anderen Mitspielenden, dass und "
                    "wie stark gerade ich mich engagiere; ein Zufallsname macht das "
                    "schwerer, schützt aber nicht sicher davor, dass mich jemand erkennt."
                ),
            ),
            Stufe.FUER_MICH: StufenText(
                titel="Nur für mich",
                text=(
                    "Ich willige ausdrücklich ein, dass aus meiner Mitwirkung Punkte und "
                    "Meilensteine berechnet werden, die nur ich sehe (Art. 9 Abs. 2 "
                    "lit. a DSGVO)."
                ),
            ),
            Stufe.AUS: StufenText(
                titel="Aus",
                text="Wir berechnen nichts für dich und zeigen nichts.",
            ),
        },
        absprachen=(
            "Für ‚Nur für mich‘ und ‚In der Saison-Rangliste mitspielen‘ willige ich "
            "außerdem ein: Damit Punkte nicht durch Absprachen entstehen, prüft Gut gesagt, "
            "ob sich zwei Konten gegenseitig nutzen. Fällt das auf, sehen die "
            "Administratorinnen und Administratoren einen Hinweis mit den Kennungen beider "
            "Konten."
        ),
        namenswahl_frage="In der Rangliste als:",
        namenswahl_anzeigename="mein Anzeigename",
        namenswahl_zufallsname="ein Zufallsname",
        namenswahl_tipp=(
            "Datenschutz-Tipp: Mit dem Zufallsnamen bleibst du in der Rangliste "
            "unerkannter. Beides kannst du jederzeit unter „Meine Beiträge“ umstellen, "
            "den Zufallsnamen dort auch neu würfeln."
        ),
        fuss=(
            f"Verantwortlich ist {VERANTWORTLICHER}. Du kannst deine Wahl jederzeit unter "
            "„Meine Beiträge“ ändern oder ausschalten. Das wirkt sofort; was bis dahin "
            "geschah, bleibt rechtmäßig. Mehr dazu in der Datenschutzerklärung."
        ),
    ),
}

# Jura 27.11.: Nur der Absatz zu Absprachen aendert sich, die Stufentexte bleiben
# wortgleich.
WORTLAUTE["spielgefuehl-2026-11-27"] = replace(
    WORTLAUTE["spielgefuehl-2026-11-26"],
    absprachen=(
        "Für ‚Nur für mich‘ und ‚In der Saison-Rangliste mitspielen‘ willige ich "
        "außerdem ein: Damit Punkte nicht durch Absprachen entstehen, prüft Gut gesagt, "
        "ob sich zwei Konten auffällig oft gegenseitig nutzen oder einander zustimmen. "
        "Fällt das auf, sehen die Administratorinnen und Administratoren einen Hinweis "
        "mit den Kennungen beider Konten; an Punkten und Rangliste ändert das nichts."
    ),
)


def _mit_quest_punkten(text: str) -> str:
    alt = "dass aus meiner Mitwirkung Punkte und Meilensteine berechnet werden"
    if alt not in text:
        raise ValueError("Stufentext ohne den Satz zu Punkten und Meilensteinen")
    return text.replace(
        alt,
        "dass aus meiner Mitwirkung, einschließlich Quest-Punkten, Punkte und "
        "Meilensteine berechnet werden",
    )


# Juristische Vorgabe vom 27.11. (vorlaeufig): eine Fassung mit Quest-Punkten und
# Zustimmungen. Neu sind der zweite Satz der Einleitung, die Quest-Punkte in den Stufen
# "Nur für mich" und Rangliste und der Absatz zu Absprachen; der Rest ist wortgleich.
_VORIGER = WORTLAUTE["spielgefuehl-2026-11-27"]
WORTLAUTE["spielgefuehl-2026-11-28"] = replace(
    _VORIGER,
    einleitung=(
        "Aus deiner Mitwirkung, also deinen Beiträgen, Einwürfen und Bewertungen "
        "und wie andere deine Beiträge nutzen, können wir Punkte und Meilensteine "
        "berechnen. Bist du in einem Team und speicherst in einer Woche selbst einen "
        "Beitrag, bekommst du dafür auch Quest-Punkte, wenn dein Team sein Wochenziel "
        "erreicht. Dafür zählt nur die Wochensumme des Teams, nicht, wer wie viel "
        "beigetragen hat. Daraus lässt sich schließen, dass und wie stark du dich bei "
        "Gut gesagt engagierst."
    ),
    stufen={
        **_VORIGER.stufen,
        Stufe.RANGLISTE: StufenText(
            titel=_VORIGER.stufen[Stufe.RANGLISTE].titel,
            text=_mit_quest_punkten(_VORIGER.stufen[Stufe.RANGLISTE].text),
        ),
        Stufe.FUER_MICH: StufenText(
            titel=_VORIGER.stufen[Stufe.FUER_MICH].titel,
            text=_mit_quest_punkten(_VORIGER.stufen[Stufe.FUER_MICH].text),
        ),
    },
    absprachen=(
        "Für ‚Nur für mich‘ und ‚In der Saison-Rangliste mitspielen‘ willige ich "
        "außerdem ein: Damit Punkte nicht durch Absprachen entstehen, prüft Gut gesagt, "
        "ob sich zwei Konten auffällig oft gegenseitig nutzen und, sobald diese Prüfung "
        "eingeschaltet ist, auch ob sie einander zustimmen. Fällt das auf, sehen die "
        "Administratorinnen und Administratoren einen Hinweis mit den Anzeigenamen und "
        "Kennungen beider Konten; an Punkten und Rangliste ändert das nichts."
    ),
)

# Jura 09.12.: Datenschutz-Tipp und Fuss von -11-28 nannten "Meine Beitraege" als Ort
# zum Umstellen; umgestellt wird in den Datenschutz-Einstellungen im Profilmenue. Die
# alte Fassung bleibt wortgleich stehen, damit der gespeicherte Nachweis zum gezeigten
# Text passt (Art. 7 Abs. 1 DSGVO); die Zwecke sind dieselben (``GLEICHE_ZWECKE``).
_ORT = "im Profilmenü unter „Datenschutz-Einstellungen“"
WORTLAUTE["spielgefuehl-2026-12-09"] = replace(
    WORTLAUTE["spielgefuehl-2026-11-28"],
    namenswahl_tipp=(
        "Datenschutz-Tipp: Mit dem Zufallsnamen bleibst du in der Rangliste "
        f"unerkannter. Beides kannst du jederzeit {_ORT} umstellen, den "
        "Zufallsnamen dort auch neu würfeln."
    ),
    fuss=(
        f"Verantwortlich ist {VERANTWORTLICHER}. Du kannst deine Wahl jederzeit "
        f"{_ORT} ändern oder ausschalten. Das wirkt sofort; was bis dahin geschah, "
        "bleibt rechtmäßig. Mehr dazu in der Datenschutzerklärung."
    ),
)

# Jura 17.12. (Paket 2): die kurze Fassung. Die Stufen beschreiben nur noch, was
# passiert; die ausdrueckliche Erklaerung (Art. 9 Abs. 2 lit. a DSGVO) steht einmal im
# Fuss und bezieht sich auf die gewaehlte Stufe und den Absatz zu Absprachen (J1). Der
# Satz ueber "Speichern" ist Teil des Wortlauts (J2), die Warnung an der Namenswahl
# ebenso (J10). Die Stufentitel bleiben, weil Datenschutzerklaerung und Absprachen-Satz
# sie zitieren. Die Level-Berechnung deckt diese Fassung wie -12-09 (J11): Das Level
# wird aus den Gesamtpunkten gerechnet (domain/level.py ``level_berechnen``, nur
# ``gesamt`` und Schwellen, keine Kennung), nichts gespeichert, und Punkte gibt es nur ab
# ``fuer_mich`` (``punkte_wirksam``); daran aendert -12-18 nichts.
WORTLAUTE["spielgefuehl-2026-12-18"] = Wortlaut(
    ueberschrift="Spielgefühl: Wie möchtest du mitspielen?",
    einleitung=(
        "Aus deinen Antworten und Fundstücken, deinem Zustimmen und Ablehnen und wie "
        "andere deine Antworten nutzen und ihnen zustimmen, berechnen wir Punkte und "
        "Meilensteine, im Team auch Quest-Punkte, wenn das Team sein Wochenziel schafft "
        "und du in der Woche selbst eine Antwort gespeichert hast; dafür zählt nur die "
        "Summe des Teams. Daran lässt sich ablesen, dass und wie stark du dich bei Gut "
        "gesagt engagierst."
    ),
    stufen={
        Stufe.RANGLISTE: StufenText(
            titel="In der Saison-Rangliste mitspielen",
            text=(
                "Dazu stehst du in der Rangliste der laufenden Saison, mit dem Namen, den "
                "du unten wählst, Platz, Punkten und Abzeichen. Sie sehen nur Angemeldete, "
                "die selbst mitspielen, erst ab zehn. Angemeldet sind nicht nur Mitglieder, "
                "Screenshots sind möglich. Mit deinem Anzeigenamen sehen die anderen, dass "
                "und wie stark gerade du dich engagierst; ein Zufallsname schützt nicht "
                "sicher davor, erkannt zu werden."
            ),
        ),
        Stufe.FUER_MICH: StufenText(
            titel="Nur für mich",
            text="Punkte und Meilensteine, die nur du siehst.",
        ),
        Stufe.AUS: StufenText(
            titel="Aus",
            text="Wir berechnen nichts und zeigen nichts.",
        ),
    },
    absprachen=(
        "Für „Nur für mich“ und die Rangliste willige ich außerdem ein, dass wir gegen "
        "Absprachen prüfen, ob sich zwei Konten auffällig oft gegenseitig nutzen oder "
        "einander zustimmen. Dann sehen Admins einen Hinweis mit Anzeigename und Kennung "
        "beider Konten; Punkte und Rangliste bleiben, wie sie sind."
    ),
    namenswahl_frage="In der Rangliste als:",
    namenswahl_anzeigename="mein Anzeigename",
    namenswahl_zufallsname="ein Zufallsname",
    namenswahl_tipp=(
        "Tipp: Mit dem Zufallsnamen bleibst du unerkannter. Umstellen und neu würfeln "
        "jederzeit in den Datenschutz-Einstellungen."
    ),
    fuss=(
        "Mit „Speichern“ willige ich ausdrücklich in das ein, was bei der gewählten Stufe "
        "und im Absatz zu Absprachen steht (Art. 9 Abs. 2 lit. a DSGVO). Verantwortlich: "
        f"{VERANTWORTLICHER} Ändern oder ausschalten jederzeit {_ORT}; das wirkt sofort, "
        "Früheres bleibt rechtmäßig."
    ),
    speichern_satz=(
        "Mit „Speichern“ willige ich in die gewählte Stufe ein (Art. 9 DSGVO). "
        "Jederzeit änderbar."
    ),
    namenswahl_warnung="Ein Zufallsname schützt nicht sicher davor, erkannt zu werden.",
    kurzzeilen={
        Stufe.RANGLISTE: (
            "Punkte und Meilensteine",
            "Mitspielende sehen Name, Platz, Punkte und Abzeichen (ab zehn)",
            "Anzeige- oder Zufallsname",
        ),
        Stufe.FUER_MICH: ("Punkte und Meilensteine", "Nur du siehst sie"),
        Stufe.AUS: ("Nichts wird berechnet",),
    },
)

# Jura 23.12.: Die Einleitung zaehlt die Quellen der Punkte auf, die Uebungen fehlten, und
# nennt die Punkte fuer gleich gewaehlte Themen (noch vor dem ersten Prod-Release mit
# -12-23, sonst braeuchte es eine neue Kennung). -12-18 bleibt als Nachweis wortgleich
# stehen.
WORTLAUTE["spielgefuehl-2026-12-23"] = replace(
    WORTLAUTE["spielgefuehl-2026-12-18"],
    einleitung=(
        "Aus deinen Antworten, Fundstücken und Übungen, deinem Zustimmen und Ablehnen und "
        "wie andere deine Antworten nutzen und ihnen zustimmen, berechnen wir Punkte und "
        "Meilensteine, im Team auch Quest-Punkte, wenn das Team sein Wochenziel schafft "
        "und du in der Woche selbst eine Antwort gespeichert hast; dafür zählt nur die "
        "Summe des Teams. Gibst du Aussagen Themen, vergleichen wir deine Wahl mit der "
        "anderer und geben dir Punkte, wenn ihr dasselbe wählt. Daran lässt sich ablesen, "
        "dass und wie stark du dich bei Gut gesagt engagierst."
    ),
)

# Zu welchen Wortlauten eine Antwort gilt; eine neue Fassung mit mehr Zwecken fragt
# hart neu, indem sie die alte hier herausnimmt. Alle tragen Punkte, Meilensteine und
# die Rangliste. Neu gefragt wird trotzdem weich (``neu_fragen``): zu -26 und -27, damit
# die Person die Zwecke Quest-Punkte und Zustimmungen sieht, zu -11-28 und -12-09, damit
# sie die kurze Fassung sieht, zu -12-18, damit sie die Uebungen genannt sieht. Bis zur neuen Antwort gilt die alte Kennung fuer das, was
# sie nennt.
GELTENDE_WORTLAUTE: FrozenSet[str] = (
    frozenset({"spielgefuehl-2026-11-26", "spielgefuehl-2026-11-27"}) | QUEST_WORTLAUTE
)


class UnbekannterWortlaut(ValueError):
    """Die Kennung gehoert zu keinem bekannten oder geltenden Wortlaut."""


class NamenswahlFehlt(ValueError):
    """Stufe rangliste ohne Wahl zwischen Anzeigename und Zufallsname."""


def punkte_wirksam(stufe: Optional[Stufe]) -> bool:
    """Punkte und Meilensteine werden berechnet: ab Stufe fuer_mich."""
    return stufe in (Stufe.FUER_MICH, Stufe.RANGLISTE)


def in_rangliste(stufe: Optional[Stufe]) -> bool:
    """Die Person spielt in der Saison-Rangliste mit."""
    return stufe is Stufe.RANGLISTE


def neu_fragen(wortlaut: str, stufe: Stufe) -> bool:
    """
    Ob eine geltende Antwort trotzdem neu gefragt wird: jede Stufe ueber ``aus`` zu
    einem anderen Wortlaut als dem aktuellen (``GLEICHE_ZWECKE``), unabhaengig von den
    Schaltern: ``-26`` und ``-27`` wegen der Zwecke Quest-Punkte und Zustimmungen
    (juristische Vorgabe vom 27.11.), ``-11-28`` und ``-12-09`` wegen der kurzen Fassung
    (Jura 17.12.), ``-12-18`` wegen der Uebungen in der Einleitung (Jura 23.12.). Weich: Bis zur Antwort wirkt die bisherige Stufe weiter
    (services/spielgefuehl_service.py ``stand``). ``aus`` willigt in nichts ein und wird
    nicht neu gefragt.
    """
    return punkte_wirksam(stufe) and wortlaut not in GLEICHE_ZWECKE


def stimmen_eingewilligt(wortlaut: str, stufe: Optional[Stufe]) -> bool:
    """Ob Zustimmungen der Person in die Muster-Hinweise einfliessen duerfen."""
    return wortlaut in STIMMEN_WORTLAUTE and punkte_wirksam(stufe)


def uebungen_eingewilligt(wortlaut: str, stufe: Optional[Stufe]) -> bool:
    """Ob freigegebene eingereichte Uebungen der Person Punkte bringen duerfen."""
    return wortlaut in UEBUNGEN_WORTLAUTE and punkte_wirksam(stufe)


def quest_einwilligung_seit(
    antworten: Iterable[Tuple[str, Stufe, datetime]],
    wortlaute: FrozenSet[str] = QUEST_WORTLAUTE,
) -> Optional[datetime]:
    """
    Seit wann die Person ohne Unterbrechung zu einem der ``QUEST_WORTLAUTE`` ab
    ``fuer_mich`` eingewilligt hat, oder None, wenn ihre juengste Antwort das nicht ist.
    ``antworten``: alle Antworten der Person als (Wortlaut, Stufe, Zeitpunkt), die
    juengste zuerst (wie ``SpielgefuehlRepository.lesen`` ordnet). Ein Wechsel zwischen
    ``fuer_mich`` und ``rangliste``, ein neuer Zufallsname oder ein Wechsel zwischen den
    ``QUEST_WORTLAUTE`` unterbricht nicht; ``aus`` oder eine Antwort zu einem anderen
    Wortlaut schon. Quest-Punkte gibt es nur fuer Beitraege ab diesem Zeitpunkt, also
    nicht rueckwirkend fuer Wochen davor.
    """
    seit: Optional[datetime] = None
    for wortlaut, stufe, zeitpunkt in antworten:
        if wortlaut not in wortlaute or not punkte_wirksam(stufe):
            break
        seit = zeitpunkt
    return seit


def themen_einwilligung_seit(
    antworten: Iterable[Tuple[str, Stufe, datetime]],
) -> Optional[datetime]:
    """Wie ``quest_einwilligung_seit``, fuer die ``THEMEN_WORTLAUTE``."""
    return quest_einwilligung_seit(antworten, THEMEN_WORTLAUTE)
