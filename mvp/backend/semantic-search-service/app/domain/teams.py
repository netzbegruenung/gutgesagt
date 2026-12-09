"""
Teams ueber Einladungen (GLOSSARY.md "Team"): Grenzen, Motive und die Wortlaute der
beiden Einwilligungen.

Die Zugehoerigkeit zu einem Team kann zusammen mit dem Teamnamen auf politische
Haltung und Ort schliessen lassen (Art. 9 DSGVO). Gespeichert wird sie deshalb nur
mit einer eigenen, ausdruecklichen Einwilligung (Art. 6 Abs. 1 lit. a, Art. 9 Abs. 2
lit. a DSGVO), getrennt von der Art.-9-Einwilligung zur Mitwirkung und von "Punkte
und Meilensteine". Am Namen erscheinen Teams nur mit einer zweiten, eigenen
Einwilligung und nur, solange der Schalter ``teams_oeffentlich`` an ist.

Jeder Wortlaut traegt eine Kennung; wer ihn aendert, legt eine neue Kennung an und
laesst die alte stehen (wie domain/art9_einwilligung.py).
"""

import re
from dataclasses import dataclass
from typing import Collection, Dict, Optional

from domain.team_emoji import EMOJI_KATEGORIEN, EMOJI_MOTIVE

TEAM_NAME_MAX = 40
SAISON_MAX = 20

# Zeichen, die ein Saisonname nicht enthalten darf, gleich ob er als Saison angelegt
# (domain/saisons.py) oder an einem Teamlink eingegeben wird (api/v1/einladungen.py):
# Teams zaehlen nur zusammen, wenn ihr Saisonname gleich ist. Kein Markup, kein
# Rueckstrich, keine Steuerzeichen. Der Schraegstrich ist erlaubt („Winter 26/27“): Der
# Saisonname steht in keiner Adresse und keinem Pfad, Saisons gehen ueber ihre ID.
SAISON_VERBOTEN = re.compile(r'[<>&"\\\x00-\x1f\x7f]')

# Die ersten sechs Motive wie bei den Meilensteinen (Fluent Emoji, Frontend
# public/meilensteine/<schluessel>.svg), immer mit Namen daneben. Schluessel -> Name.
# Neue Teams waehlen seit 28.11.2026 aus EMOJI_MOTIVE; diese Schluessel bleiben gueltig,
# weil es Teams mit ihnen gibt (Einladungen und Mitgliedschaften speichern den Schluessel).
MOTIVE: Dict[str, str] = {
    "vogel": "Vogel",
    "sprechblase": "Sprechblase",
    "handschlag": "Handschlag",
    "laufschuh": "Laufschuh",
    "waage": "Waage",
    "lautsprecher": "Lautsprecher",
}

# Alle gueltigen Motive: die sechs Schluessel oben und die feste Positivliste aus
# domain/team_emoji.py (ein Emoji je Eintrag, Name = deutscher CLDR-Kurzname). Gespeichert
# wird der Schluessel bzw. das Emoji selbst; angenommen wird nur, was hier genau so steht.
MOTIV_NAMEN: Dict[str, str] = {
    **MOTIVE,
    **{zeichen: name for zeichen, name, _, _ in EMOJI_MOTIVE},
}

# Kategorie -> Name fuer die Auswahl im Admin-Formular
MOTIV_KATEGORIEN: Dict[str, str] = dict(EMOJI_KATEGORIEN)


def motiv_gueltig(motiv: Optional[str]) -> bool:
    """Nur exakte Eintraege der Liste, keine freien Zeichen oder Varianten."""
    return motiv is not None and motiv in MOTIV_NAMEN


def motiv_name(motiv: Optional[str]) -> Optional[str]:
    """Name eines Motivs fuer Alt-Text und Beschriftung, None bei unbekanntem."""
    return MOTIV_NAMEN.get(motiv) if motiv else None


# Teamart an der Einladung (GLOSSARY.md "Team"). Ein Team nach Gruppe traegt den
# Namen einer Gruppe, die oeffentlich unter diesem Namen auftritt und vorher
# schriftlich und widerruflich zugestimmt hat; das Datum dieser Zustimmung steht an
# der Einladung, nur als Nachweis fuer Admins. Die Gruppe bekommt nie Namen, Listen
# oder eigene Zahlen und steuert nichts (GLOSSARY.md "Team", Bedingungen).
# Beschriftungen im Admin-Formular: TEAM_ARTEN in frontend shared/teams/teams.ts.
TEAM_ART_ANLASS = "anlass"
TEAM_ART_GRUPPE = "gruppe"

# Umbenennen eines Teams nach Gruppe (Jura 08.12.): Die Mitglieder haben dem Namen
# zugestimmt, unter dem sie beigetreten sind.
SCHREIBKORREKTUR_HOECHSTENS = 2


def name_normalisiert(name: str) -> str:
    """Kleinschreibung, Satzzeichen zu Leerraum, Leerraum zusammengefasst."""
    return " ".join(re.sub(r"[^\w\s]|_", " ", name.casefold()).split())


def gruppe_im_namen(gruppe: str, bisher: str) -> bool:
    """Steht ``gruppe`` normalisiert als ganze Woerter im bisherigen Namen?"""
    g = name_normalisiert(gruppe)
    return bool(g) and f" {g} " in f" {name_normalisiert(bisher)} "


def schreibkorrektur(alt: str, neu: str) -> bool:
    """Unterscheiden sich die Namen normalisiert um hoechstens zwei Zeichen?"""
    a, b = name_normalisiert(alt), name_normalisiert(neu)
    vorher = list(range(len(b) + 1))
    for i, x in enumerate(a, 1):
        jetzt = [i]
        for j, y in enumerate(b, 1):
            jetzt.append(min(vorher[j] + 1, jetzt[j - 1] + 1, vorher[j - 1] + (x != y)))
        vorher = jetzt
    return vorher[-1] <= SCHREIBKORREKTUR_HOECHSTENS


# Hinweis fuer das Admin-Formular (Teamname).
TEAMNAME_HINWEIS = (
    "Anlass, Ort, Saison oder öffentliche Gruppe mit schriftlicher Zustimmung; "
    "keine Namen zu Religion, Gesundheit, sexueller Orientierung, Herkunft oder "
    "Gewerkschaft."
)

# --- Einwilligung zur Mitgliedschaft -------------------------------------------

EINWILLIGUNG_KENNUNG = "team-2026-11-28"

# {team} steht fuer den Namen des Teams. Fruehere Wortlaute bleiben stehen, damit
# vorhandene Nachweise (Kennung an der Mitgliedschaft) lesbar bleiben; fuer neue
# Einwilligungen gilt nur, was in EINWILLIGUNG_GELTEND steht.
EINWILLIGUNG_WORTLAUTE: Dict[str, str] = {
    "team-2026-11-25": (
        "Ich willige ausdrücklich ein, dass Gut gesagt an meinem Konto speichert, "
        "dass ich im Team {team} bin, mit meiner Nummer und dem Tag des Beitritts, "
        "und dass die Zahl meiner Beiträge und Bewertungen in eine Summe meines "
        "Teams eingeht (Art. 9 Abs. 2 lit. a DSGVO). Meine Teams sehe nur ich, die "
        "Summe nur Mitglieder des Teams, nie mit einzelnen Namen. Ich kann die "
        "Einwilligung jederzeit unter „Meine Teams“ mit „Team verlassen“ widerrufen; "
        "dann wird der Eintrag sofort gelöscht."
    ),
    "team-2026-11-26": (
        "Ich willige ausdrücklich ein, dass Gut gesagt an meinem Konto speichert, "
        "dass ich im Team {team} bin, mit meiner Nummer und dem Tag des Beitritts, "
        "und dass die Zahl meiner Beiträge, Bewertungen und Kommentare und meiner "
        "Meldungen „Ja, gepostet“ in eine Summe meines Teams eingeht (Art. 9 Abs. 2 "
        "lit. a DSGVO). Meine Teams sehe nur ich, die Summe nur Mitglieder des "
        "Teams, nie mit einzelnen Namen. Ich kann die Einwilligung jederzeit unter "
        "„Meine Teams“ mit „Team verlassen“ widerrufen; dann wird der Eintrag "
        "sofort gelöscht."
    ),
    # Kurzwortlaut (juristische Prüfung 28.11.2026, Freigabe Sebastian 28.11.): steht
    # sichtbar vor den Knöpfen. Im Aufklapper darunter stehen TEAM_WORTLAUT_AUFKLAPPER
    # (frontend shared/team-texte.ts), darunter der Verweis auf die Datenschutzerklärung.
    "team-2026-11-28": (
        "Gut gesagt speichert auf Wunsch an deinem Konto: Team {team}, Nummer, "
        "Beitrittstag. Weil wir grüne Argumente sammeln, lässt das auf deine politische "
        "Haltung und deinen Ort schließen. Du zählst zur Teamsumme. Widerruf jederzeit: "
        "„Meine Teams“ → „Team verlassen“, wir löschen sofort."
    ),
}

# Kennungen, die neue Einwilligungen tragen duerfen. Eine fruehere Kennung wird bei
# neuen Anfragen abgelehnt wie eine unbekannte; bestehende Mitgliedschaften mit ihr
# bleiben unangetastet. team-2026-11-26 deckt dasselbe wie der Kurzwortlaut und bleibt
# geltend: Wer die Seite vor dem Wechsel geladen hat (offener Tab, Merker beim
# Anmelden), tritt mit dem Text bei, den er gesehen hat, ohne neue Rueckfrage.
EINWILLIGUNG_GELTEND = frozenset({"team-2026-11-26", EINWILLIGUNG_KENNUNG})

# Die Knoepfe tragen die Erklaerung, gleichwertig nebeneinander.
KNOPF_JA = "Ja, speichert, dass ich im Team {team} bin"
KNOPF_NEIN = "Nein, ohne Team weiter"

# --- Einwilligung "Team öffentlich am Namen zeigen" ------------------------------

# Gezeigt wird der Wortlaut nur, wenn der Schalter teams_oeffentlich wirkt. Jura
# 09.12.2026: neue Kennung nur fuer den richtigen Widerrufsort (Profilmenue >
# Datenschutz-Einstellungen statt "Meine Teams", wie #961). Die Fassung -11-25 bleibt mit
# ihrem Wortlaut gueltig fuer gespeicherte Antworten und offene Tabs; neu gefragt wird nicht.
OEFFENTLICH_KENNUNG = "team-oeffentlich-2026-12-09"

OEFFENTLICH_WORTLAUTE: Dict[str, str] = {
    "team-oeffentlich-2026-12-09": (
        "Ich willige ausdrücklich ein, dass andere Angemeldete an meinem Namen sehen, "
        "in welchen Teams der aktuellen Saison ich bin (Art. 9 Abs. 2 lit. a DSGVO). "
        "Besucher ohne Anmeldung sehen es nie. Ich kann das jederzeit im Profilmenü "
        "unter „Datenschutz-Einstellungen“ zurücknehmen; dann verschwinden die Teams "
        "sofort von meinem Namen."
    ),
    "team-oeffentlich-2026-11-25": (
        "Ich willige ausdrücklich ein, dass andere Angemeldete an meinem Namen sehen, "
        "in welchen Teams der aktuellen Saison ich bin (Art. 9 Abs. 2 lit. a DSGVO). "
        "Besucher ohne Anmeldung sehen es nie. Ich kann das jederzeit unter "
        "„Meine Teams“ zurücknehmen; dann verschwinden die Teams sofort von meinem "
        "Namen."
    ),
}


@dataclass(frozen=True)
class TeamPille:
    """Ein Team am Anzeigenamen (nur aktuelle Saison, nur mit Einwilligung)."""

    name: str
    motiv: Optional[str]
    # Name des Motivs fuer Alt-Text und Beschriftung
    motiv_name: Optional[str]

    @classmethod
    def aus(cls, name: str, motiv: Optional[str]) -> "TeamPille":
        return cls(name=name, motiv=motiv, motiv_name=motiv_name(motiv))


class UnbekannterWortlaut(ValueError):
    """Die Kennung gehoert zu keinem bekannten Wortlaut."""


def wortlaut_pruefen(kennung: str, wortlaute: Collection[str]) -> str:
    """Kennung zurueck, wenn sie in ``wortlaute`` steht, sonst UnbekannterWortlaut."""
    if kennung not in wortlaute:
        raise UnbekannterWortlaut(kennung)
    return kennung
