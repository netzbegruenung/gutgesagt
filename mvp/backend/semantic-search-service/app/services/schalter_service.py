"""
Schalter mit Obergrenze und Admin-Wert (#708, GLOSSARY.md "Schalter").

Die Umgebungsvariable (``SEMANTIC_SEARCH_TEAMS_AKTIV`` usw., ``core/config.py``) ist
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
gibt es nur noch vier Pakete (PAKET_SCHALTER) und fuenfundzwanzig Einzelschalter
(EINZEL_SCHALTER, seit 28.11. mit team_live, seit 01.12. mit sortierrunde, dazu
gegenlesen_ton, #897, haeppchen, seit 08.12. satz_feed, haeppchen_punkte, team_stand, rangliste_fortschritt und k_gruss, seit 09.12.
anregungen, update_mail, probiermodus und wochen_serie, danach punkteflug, seit 10.12.
rangliste_einladung_karte, team_duelle, spickzettel_konto und blockieren, seit 13.12.
fangkorb_stapel und start_einfach). Die frueheren Schalter der
Basisfunktionen sind weg, der Code laeuft wie "an"; vier davon behalten als Not-Aus
nur ihre Umgebungsvariable (NOTAUS, ``notaus_wirksam``, ohne Admin-Wert). Dazu kam am
30.11. die Suchrueckmeldung als neue Basisfunktion mit Not-Aus.

Schalter zusammenlegen (Sebastian 09.12.2026): Jeder Schalter gehoert zu einem Bereich
(GRUPPEN: Teams, Spielen, Beitraege und Startseite, Zaehlen und Mail, Veranstaltung). Der
Bereichsschalter der Admin-Seite setzt alle Schalter des Bereichs auf einmal
(``bereich_setzen``), ausser den einzelnen (``Schalterart.einzeln``: haeppchen_punkte,
update_mail, punkteflug, rangliste_einladung_karte, team_duelle,
spickzettel_konto, fangkorb_stapel, start_einfach). Obergrenzen, Admin-Werte, rechtlich_freigegeben und einschalt_hinweis bleiben
je Schalter, wie vorher; es gibt keine Datenmigration, und nichts wirkt anders.
"""

import threading
import time
from dataclasses import dataclass
from datetime import date, datetime
from typing import Callable, Dict, List, Optional, Tuple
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
    # Rechtlich freigegeben, obwohl ein Hinweis steht (der Hinweis sagt dann, was
    # weiter gilt): Die Admin-Seite zeigt den Schalter nicht als "wartet auf Recht".
    rechtlich_freigegeben: bool = False
    # Nur bei Paketen: die frueheren Schalter, die das Paket ersetzt (Doku, Tests).
    # Im Code fragt man den Paketnamen, nie einen Teil.
    teile: Tuple[str, ...] = ()
    # Eigener Schalter, den der Bereichsschalter nicht mitsetzt: fachlich noetig, etwa
    # weil Jura an ihn eine eigene Frist knuepft (haeppchen_punkte) oder er auf Recht
    # wartet (update_mail).
    einzeln: bool = False

    def __post_init__(self):
        # Beim Import auffallen statt mit 500 auf der Admin-Seite
        if self.gruppe not in GRUPPEN:
            raise ValueError(f"Unbekannte Gruppe {self.gruppe!r} fuer {self.name}")
        if not self.titel:
            raise ValueError(f"Ohne Titel: {self.name}")


# Pakete (Schalter-Umbau 27.11., GLOSSARY.md "Paket"): je Paket ein Schalter, der die
# frueheren Teil-Schalter ersetzt. Name, Feld und Umgebungsvariable sind die des
# bisherigen Hauptschalters, damit in der Konfiguration nur Zeilen wegfallen. Der
# Admin-Wert gilt unter dem Paketnamen; die Admin-Werte der frueheren Teile werden
# ignoriert (nicht geloescht).
PAKET_SCHALTER = (
    Schalterart(
        name="teams",
        gruppe=TEAMS,
        titel="Teams über Einladungen",
        teile=("teams", "team_fortschritt", "teamlink_vertrauenssatz"),
        rechtlich_freigegeben=True,
        feld="teams_aktiv",
        umgebungsvariable="SEMANTIC_SEARCH_TEAMS_AKTIV",
        erklaerung=(
            "Paket Teams: Teams über Einladungen (Teamfelder an der Einladung, Beitreten "
            "mit eigener Einwilligung, „Meine Teams“) und der Team-Fortschritt der "
            "letzten Woche. Aus: Einladungen wie "
            "bisher, Teamfelder werden ignoriert."
        ),
        einschalt_hinweis=(
            f"{GO_27_11}; Team-Summe erst ab 5 Mitgliedern mit Einwilligung. Die "
            "Anzeige am Namen (teams_oeffentlich) bleibt ein eigener Schalter."
        ),
        oeffentlich=True,
    ),
    Schalterart(
        name="spielgefuehl_buehne",
        gruppe=SPIELEN,
        titel="Punkte und Rangliste",
        teile=("punkte", "spielgefuehl_buehne", "rangliste"),
        rechtlich_freigegeben=True,
        feld="spielgefuehl_buehne_aktiv",
        umgebungsvariable="SEMANTIC_SEARCH_SPIELGEFUEHL_BUEHNE_AKTIV",
        erklaerung=(
            "Paket Spielgefühl: Punkte und Meilensteine, das Spielgefühl als eine Frage "
            "(Aus, Nur für mich, in der Saison-Rangliste mitspielen) und die Rangliste "
            "je Saison; Abzeichen gibt es nur in der Rangliste. Dazu die "
            "Muster-Hinweise für Admins."
        ),
        einschalt_hinweis=f"{GO_27_11}; Rangliste sichtbar erst ab 10 Teilnehmenden",
        oeffentlich=True,
    ),
    Schalterart(
        name="wirkungs_echo",
        gruppe=BEITRAEGE,
        titel="Wirkungs-Echo und Danke-Knopf",
        teile=("wirkungs_echo", "danke_knopf"),
        rechtlich_freigegeben=True,
        feld="wirkungs_echo_aktiv",
        umgebungsvariable="SEMANTIC_SEARCH_WIRKUNGS_ECHO_AKTIV",
        erklaerung=(
            "Paket Wirkungs-Echo: Wer schreibt, sieht je Beitrag, wie oft er öffentlich "
            "gepostet wurde und wie oft jemand Danke gesagt hat, nur als Summe und nie, "
            "von wem; dazu der Knopf „Danke an die Autorin“ nach dem Kopieren für "
            "Angemeldete. Bringt keine Punkte."
        ),
        einschalt_hinweis=f"{GO_27_11}; der DSE-Absatz nennt beide Summen",
        oeffentlich=True,
    ),
    Schalterart(
        name="k_begruessung",
        gruppe=VERANSTALTUNG,
        titel="BDK-Begrüßung und Saal-Spruch",
        teile=("k_begruessung", "saal_spruch"),
        rechtlich_freigegeben=True,
        feld="k_begruessung_aktiv",
        umgebungsvariable="SEMANTIC_SEARCH_K_BEGRUESSUNG_AKTIV",
        erklaerung=(
            "Paket BDK-Begrüßung: Wer über ?k=sticker oder ?k=bdk kommt, liest eine "
            "passende Begrüßung (mit ?k=bdk beim Anmelden dazu den Hinweis zum "
            "Teamlink), und oben auf der Startseite steht die Karte „Heute im Netz zur "
            "BDK:“ mit dem Saal-Spruch des Tages. Nur Anzeige, speichert nichts zur "
            "Person."
        ),
        einschalt_hinweis=f"{GO_27_11} (nur Anzeige, nichts gespeichert)",
        oeffentlich=True,
    ),
)


# Einzelschalter, von Haus aus aus. Wer noch auf Recht wartet, traegt kein
# rechtlich_freigegeben, sein Hinweis sagt, was fehlt. Bei den freigegebenen sagt der
# Hinweis, was beim Einschalten weiter gilt (Jura-Akten 08.12., 09.12. und 10.12.2026).
EINZEL_SCHALTER = (
    Schalterart(
        name="team_quests",
        gruppe=TEAMS,
        titel="Team-Quests",
        rechtlich_freigegeben=True,
        feld="team_quests_aktiv",
        umgebungsvariable="SEMANTIC_SEARCH_TEAM_QUESTS_AKTIV",
        erklaerung=(
            "Team-Quests: ein gemeinsames Wochenziel je Team aus dem Bedarf; "
            "Quest-Punkte für Mitglieder, die beigetragen haben, nur mit dem Paket "
            "Spielgefühl. Wirkt nur zusammen mit dem Paket Teams."
        ),
        dsfa_hinweis=True,
        einschalt_hinweis=(
            f"{GO_27_11}; Quest-Punkte nur mit Wortlaut spielgefuehl-2026-11-28 oder -12-09 "
            "und dem Paket Spielgefühl; an nur mit dem Paket Teams"
        ),
        # Die Datenschutzerklaerung blendet ihren Absatz danach ein
        oeffentlich=True,
    ),
    Schalterart(
        name="team_live",
        gruppe=VERANSTALTUNG,
        titel="Team-Fortschritt quasi-live",
        rechtlich_freigegeben=True,
        feld="team_live_aktiv",
        umgebungsvariable="SEMANTIC_SEARCH_TEAM_LIVE_AKTIV",
        erklaerung=(
            "Team-Fortschritt quasi-live: In Teams ab 20 Mitgliedern mit Einwilligung "
            "sehen Mitglieder unter „Meine Teams“ auch die Summe des laufenden Tages "
            "bis zur letzten vollen Stunde (eine Stunde zählt erst ab 10 verschiedenen "
            "Beitragenden, sonst mit der nächsten), die Zahl der Mitglieder und die "
            "Quest in Dritteln. Nur für Veranstaltungen wie die BDK einschalten, "
            "danach wieder aus. Wirkt nur zusammen mit dem Paket Teams."
        ),
        einschalt_hinweis=(
            "Jura-Akte 28.11.2026 (Team-Fortschritt quasi-live): nur für die Tage der "
            "Veranstaltung einschalten; nur in der App, keine Anzeige auf Beamer oder "
            "Saalbildschirm; an nur mit dem Paket Teams. Endet automatisch nach dem "
            "Tag in der Einstellung team_live_bis (BDK-Ende)"
        ),
        # Die Datenschutzerklaerung blendet ihre Saetze danach ein
        oeffentlich=True,
    ),
    Schalterart(
        name="team_stand",
        gruppe=TEAMS,
        titel="Team-Stand in Sätzen",
        # Jura 09.12.2026: geprueft mit #946 (882abfac)
        rechtlich_freigegeben=True,
        feld="team_stand_aktiv",
        umgebungsvariable="SEMANTIC_SEARCH_TEAM_STAND_AKTIV",
        erklaerung=(
            "Team-Stand: Liegen Beiträge, Bewertungen und „Ja, gepostet“ der letzten "
            "Woche alle unter 10, steht unter „Meine Teams“ ein Satz statt dreimal "
            "„weniger als 10“; unter dem Wochenziel steht, was mitzählt und wann der "
            "Stand kommt; nach „Ja, gepostet“ steht „zählt auch für dein Team“. Keine "
            "neue Zahl, nur abgeschlossene Wochen, ab 5 Mitgliedern, keine Namen. "
            "Wirkt nur zusammen mit dem Paket Teams."
        ),
        einschalt_hinweis=(
            "Jura 09.12.2026: frei, geprüft mit #946 (882abfac); gilt, solange die Texte "
            "seitdem unverändert sind, geänderte Wortlaute vorher zu Jura"
        ),
        # Die App blendet die Saetze danach ein
        oeffentlich=True,
    ),
    Schalterart(
        name="team_duelle",
        gruppe=TEAMS,
        titel="Duell der Woche",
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
            "Duell-Einwilligung je Person und Team, ein Team erst ab 5. Wirkt nur "
            "zusammen mit dem Paket Teams."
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
        name="muster_stimmen",
        gruppe=SPIELEN,
        titel="Muster-Hinweise aus Zustimmungen",
        rechtlich_freigegeben=True,
        feld="muster_stimmen_aktiv",
        umgebungsvariable="SEMANTIC_SEARCH_MUSTER_STIMMEN_AKTIV",
        erklaerung=(
            "Muster-Hinweise auch, wenn zwei Konten einander innerhalb von sieben Tagen "
            "zustimmen, nur bei Konten, die beide einem Wortlaut des Spielgefühls mit "
            "Zustimmungen zugestimmt haben (die Frage zeigt ihn immer). "
            "Nur ein Hinweis für Admins, keine Wirkung auf Punkte oder Rangliste; wirkt "
            "nur zusammen mit dem Paket Spielgefühl."
        ),
        einschalt_hinweis=f"{GO_27_11}; Wortlaut spielgefuehl-2026-11-28 oder -12-09, DSE-Satz drin",
        # Die Datenschutzerklaerung zeigt ihren Satz danach
        oeffentlich=True,
    ),
    Schalterart(
        name="teams_oeffentlich",
        gruppe=TEAMS,
        titel="Teams am Anzeigenamen",
        # Jura 09.12.2026: frei mit der Kennung team-oeffentlich-2026-12-09
        rechtlich_freigegeben=True,
        feld="teams_oeffentlich_aktiv",
        umgebungsvariable="SEMANTIC_SEARCH_TEAMS_OEFFENTLICH_AKTIV",
        erklaerung=(
            "Teams der aktuellen Saison am Anzeigenamen, die andere Angemeldete "
            "sehen, nur mit eigener Einwilligung; wirkt nur zusammen mit dem Paket "
            "Teams. Widerruf im Profilmenü unter „Datenschutz-Einstellungen“."
        ),
        dsfa_hinweis=True,
        einschalt_hinweis=(
            "Jura 09.12.2026: frei mit eigener Einwilligung (Kennung "
            "team-oeffentlich-2026-12-09), nur für Angemeldete sichtbar; die DSE zeigt "
            "ihren Absatz unter „Teams“, die Vertrauenszeile nennt die Teams am Namen. "
            "Der Rat des DSB geht mit der DSFA mit"
        ),
        oeffentlich=True,
    ),
    Schalterart(
        name="merkliste",
        gruppe=BEITRAEGE,
        titel="Merkliste",
        # Jura 09.12.2026: frei ohne eigene Kennung, gedeckt von der Art.-9-Einwilligung
        rechtlich_freigegeben=True,
        feld="merkliste_aktiv",
        umgebungsvariable="SEMANTIC_SEARCH_MERKLISTE_AKTIV",
        erklaerung=(
            "Merken an der Beitragskarte und der Reiter „Gemerkt“ in Meine "
            "Beiträge, nur mit Art.-9-Einwilligung; der Widerruf löscht die "
            "Merkliste. Nur die Person selbst sieht sie."
        ),
        einschalt_hinweis=(
            "Jura 09.12.2026: frei ohne eigene Kennung. Nur die Person sieht ihre "
            "Merkliste, nur mit Art.-9-Einwilligung, beim Widerruf gelöscht; die DSE "
            "zeigt ihren Satz unter „Bewertungen“. Die nächste Fassung des "
            "Art.-9-Wortlauts nennt „was ich mir merke“"
        ),
        oeffentlich=True,
    ),
    Schalterart(
        name="aufrufe_zaehlen",
        gruppe=ZAEHLEN,
        titel="Aufrufe pro Tag",
        # Jura 09.12.2026: nur Aufrufe je Seite und Tag am Server, ohne Besucher-Hash
        rechtlich_freigegeben=True,
        feld="aufrufe_zaehlen_aktiv",
        umgebungsvariable="SEMANTIC_SEARCH_AUFRUFE_ZAEHLEN_AKTIV",
        erklaerung=(
            "Zählt Aufrufe je Seite (Startseite, Suche, Thema, Beitrag) und Tag am "
            "Server aus Abrufen, die die App ohnehin macht; ohne Cookie, ohne "
            "Speicher im Browser, ohne Besuchermerkmal. Besucher werden nicht erfasst. "
            "Zeigt die Summen je Tag unter Kennzahlen."
        ),
        einschalt_hinweis=(
            "Jura 09.12.2026: frei, weil nur Aufrufe je Seite und Tag am Server "
            "gezählt werden, ohne Besucher-Hash; § 25 TDDDG greift nicht. Der DSE-Satz "
            "steht hinter diesem Schalter"
        ),
        # Die Datenschutzerklaerung blendet ihren Satz danach ein
        oeffentlich=True,
    ),
    Schalterart(
        name="danke_ohne_konto",
        gruppe=BEITRAEGE,
        titel="Danke-Knopf ohne Konto",
        # Jura 09.12.2026: Variante B, +1 ohne Pruefwert, Beitrag nur im Body
        rechtlich_freigegeben=True,
        feld="danke_ohne_konto_aktiv",
        umgebungsvariable="SEMANTIC_SEARCH_DANKE_OHNE_KONTO_AKTIV",
        erklaerung=(
            "Danke-Knopf auch ohne Konto: jeder Klick zählt eins am Beitrag, ohne "
            "Prüfwert, ohne Besuchermerkmal und ohne Speicher im Browser; Mehrfachklicks "
            "zählen mit. Wirkt nur zusammen mit dem Paket Wirkungs-Echo."
        ),
        einschalt_hinweis=(
            "Jura 09.12.2026: frei als Variante B (Beitrag nur im Body am neutralen Pfad "
            "/api/v1/ereignis, Drosselung je Adresse nur im Arbeitsspeicher ohne "
            "Beitrag); der DSE-Satz steht hinter diesem Schalter"
        ),
        oeffentlich=True,
    ),
    Schalterart(
        name="k_ankuenfte",
        gruppe=ZAEHLEN,
        titel="Ankünfte je Kampagnenwort und Tag",
        feld="k_ankuenfte_aktiv",
        umgebungsvariable="SEMANTIC_SEARCH_K_ANKUENFTE_AKTIV",
        erklaerung=(
            "Zählt, wie oft die App mit ?k=<Wort> geöffnet wurde, je Wort aus der "
            "Positivliste und Tag; ohne Kennung, Konto, Adresse oder Beitrag. Die "
            "Zahlen stehen in der Übersicht."
        ),
        # Jura-Akte 08.12.2026 (J4), Entscheidung Maintainer 08.12.: zaehlen, mit DSE-Satz
        rechtlich_freigegeben=True,
        einschalt_hinweis=(
            "Jura 08.12. (Maintainer: ja): Wortliste vor dem Einschalten Jura zeigen; "
            "im Wort nur Motiv, Stadtteil, Ort-Typ oder Welle, nie Namen oder einen "
            "einzelnen Menschen; der DSE-Satz steht hinter diesem Schalter"
        ),
        oeffentlich=True,
    ),
    Schalterart(
        name="k_gruss",
        gruppe=VERANSTALTUNG,
        titel="Gruß zur Sticker-Aktion",
        # Nur Anzeige im Browser, speichert nichts (Jura-Akte 08.12.2026, J4)
        rechtlich_freigegeben=True,
        feld="k_gruss_aktiv",
        umgebungsvariable="SEMANTIC_SEARCH_K_GRUSS_AKTIV",
        erklaerung=(
            "Gruß zur Sticker-Aktion: Wer über ?k= mit einem Wort aus "
            "SEMANTIC_SEARCH_K_GRUSS_WOERTER kommt (ein Eintrag mit * am Ende gilt "
            "als Präfix), liest auf der Startseite einmal eine Zeile unter dem "
            "Suchfeld. Nur Anzeige, speichert nichts; das Wort bleibt im Browser."
        ),
        einschalt_hinweis="Nur Anzeige, nichts gespeichert (Jura 08.12.)",
        oeffentlich=True,
    ),
    Schalterart(
        name="sortierrunde",
        gruppe=BEITRAEGE,
        titel="Themen-Runde",
        rechtlich_freigegeben=True,
        feld="sortierrunde_aktiv",
        umgebungsvariable="SEMANTIC_SEARCH_SORTIERRUNDE_AKTIV",
        erklaerung=(
            "Themen-Runde: Angemeldete mit Art.-9-Einwilligung ordnen auf "
            "/sortieren drei Aussagen ohne Thema je ein bis drei Themen zu, die mit den "
            "meisten Antworten zuerst; dazu ein Vorschlag in „Dein nächster Schritt“. "
            "Gespeichert wird nur die Zuordnung, nicht, wer sie gewählt hat. Bringt "
            "keine Punkte."
        ),
        einschalt_hinweis=(
            "Jura-Kurzprüfung 01.12.: nur mit dem DSE-Satz zur Themen-Runde (steht "
            "hinter diesem Schalter); keine Punkte vor einer neuen Fassung des "
            "Spielgefühl-Wortlauts"
        ),
        # Die Datenschutzerklaerung blendet ihren Satz danach ein, die Startseite die Karte
        oeffentlich=True,
    ),
    Schalterart(
        name="satz_feed",
        gruppe=BEITRAEGE,
        titel="Sätze auf der Startseite",
        # Jura 09.12.2026: geprueft mit Diff #940 (abb3ca2b)
        rechtlich_freigegeben=True,
        feld="satz_feed_aktiv",
        umgebungsvariable="SEMANTIC_SEARCH_SATZ_FEED_AKTIV",
        erklaerung=(
            "Satz-Feed: Unter dem eigenen Satz im Fangkorb gibt es den Knopf „Ja, ohne "
            "Namen auf die Startseite“. Freigegebene Sätze stehen nach der Wartezeit "
            "(Einstellung satz_feed_wartezeit_stunden) bis zu sieben Tage im Fangkorb-Kasten "
            "der Startseite (Zeile „Diese Woche: …“): nur Satz, Thema, Netzwerk als Wort und grobes Alter, "
            "höchstens einer je Einwurf, mit „Melden“. Aus: nur die Wochenzahlen."
        ),
        dsfa_hinweis=True,
        einschalt_hinweis=(
            "Jura 09.12.2026: frei, geprüft mit Diff #940 (abb3ca2b). Die Wartezeit vor "
            "dem Erscheinen bleibt; Melden ist bedient, auf Meldungen reagiert jemand "
            "binnen weniger Tage. Eine tägliche Durchsicht der Warteschlange wird "
            "empfohlen, ist aber keine Pflicht (Sebastian 09.12.: ohne Vorabmoderation)."
        ),
        # Die Datenschutzerklaerung blendet ihre Saetze danach ein, die Destillier-Ansicht
        # den Knopf, die Startseite den Feed
        oeffentlich=True,
    ),
    Schalterart(
        name="gegenlesen_ton",
        gruppe=BEITRAEGE,
        titel="Ton im Gegenlesen",
        # Keine Rechtsfrage: liest wie jede Regel des Gegenlesens nur Titel und Text,
        # speichert nichts; der Hinweis sagt, was vor dem Einschalten zu pruefen ist.
        rechtlich_freigegeben=True,
        feld="gegenlesen_ton_aktiv",
        umgebungsvariable="SEMANTIC_SEARCH_GEGENLESEN_TON_AKTIV",
        erklaerung=(
            "Zwei Regeln zum Ton im Gegenlesen: „Fragen statt Argument“ (viele "
            "Fragen im Text oder eine Frage am Ende ohne Argument davor) und „Urteil "
            "über das Gegenüber“ („du“ nah bei einem Wertungswort wie „weltfremd“). "
            "Beide ziehen von der Güte ab, im Formular wie auf allen Karten."
        ),
        einschalt_hinweis=(
            "Ändert die Güte bestehender Beiträge auf den Karten sofort; vorher die "
            "Vorher/Nachher-Verteilung im PR zu #897 ansehen"
        ),
    ),
    Schalterart(
        name="haeppchen",
        gruppe=SPIELEN,
        titel="Kontern-Häppchen der Woche",
        # Jura 09.12.2026: localStorage-Schluessel fest, ohne Kennung, DSE-Absatz steht
        rechtlich_freigegeben=True,
        feld="haeppchen_aktiv",
        umgebungsvariable="SEMANTIC_SEARCH_HAEPPCHEN_AKTIV",
        erklaerung=(
            "Kontern-Häppchen der Woche: auf der Startseite die Tür „Üben“ mit der "
            "Masche der Woche; drei Antworten wählen, verstehen, warum eine "
            "wirkt, die Regel merken. Inhalt je Woche und Art pflegt ein Admin auf der Seite „Häppchen“. "
            "Tipp, Spickzettel und „Später“ bleiben nur im Browser; keine Punkte."
        ),
        einschalt_hinweis=(
            "Jura 09.12.2026: frei; localStorage „gutgesagt-haeppchen“ bleibt ein fester "
            "Schlüssel ohne Kennung, der DSE-Absatz steht. Die Urheberfrage der "
            "Spickzettel ist kein Jura-Vorbehalt. Punkte (haeppchen_punkte) erst nach dem "
            "DSFA-Versand (#678) plus einem Werktag"
        ),
        # Die Startseite fragt ihren Endpunkt nur, wenn der Schalter nicht sicher aus ist
        oeffentlich=True,
    ),
    Schalterart(
        name="detail_netz",
        gruppe=BEITRAEGE,
        titel="Aussage-Seite mit Netz",
        # Keine Rechtsfrage: zeigt nur, was oeffentlich schon an anderer Stelle steht
        # (Antworten, Varianten, aehnliche Aussagen, Themen), und speichert nichts.
        rechtlich_freigegeben=True,
        feld="detail_netz_aktiv",
        umgebungsvariable="SEMANTIC_SEARCH_DETAIL_NETZ_AKTIV",
        erklaerung=(
            "Netz und Merkmale: eine eigene Seite je Aussage (/aussage/…) mit der besten "
            "Antwort, und auf ihr wie auf der Beitragsseite das Netz der verbundenen "
            "Aussagen und Antworten (Antwort, Variante, ähnlich, gleiches Thema) mit "
            "Merkmalen wie Thema, Stil, Länge, Herkünfte und Güte."
        ),
        einschalt_hinweis=(
            "Vor dem Einschalten: Bilder im PR ansehen; die Zahl „gesucht“ hängt am "
            "eigenen Schalter detail_netz_gesucht. Jura 08.12.: Das Merkmal „aus dem "
            "Fangkorb“ ist nur als Ja/Nein frei; mehr (Einwurf-Text, Zeitpunkt, Kette) "
            "vorher zu Jura"
        ),
        # Die Seiten fragen den Endpunkt nur, wenn der Schalter nicht sicher aus ist
        oeffentlich=True,
    ),
    Schalterart(
        name="detail_netz_gesucht",
        gruppe=BEITRAEGE,
        titel="„N-mal gesucht“ auf der Aussage-Seite",
        feld="detail_netz_gesucht_aktiv",
        umgebungsvariable="SEMANTIC_SEARCH_DETAIL_NETZ_GESUCHT_AKTIV",
        erklaerung=(
            "Auf der Aussageseite das Merkmal „rund N-mal ohne Antwort gesucht“ (Suchen "
            "ohne Treffer der letzten vier Wochen, ab drei, ab zehn gerundet); wirkt nur "
            "mit detail_netz. Die Datenschutzerklärung nennt dann die Seite der Aussage."
        ),
        # Jura 08.12.2026: frei mit wahrer Beschriftung und dem DSE-Halbsatz
        rechtlich_freigegeben=True,
        # Die Datenschutzerklärung fragt ihn für ihren Halbsatz
        oeffentlich=True,
    ),
    Schalterart(
        name="haeppchen_punkte",
        gruppe=SPIELEN,
        titel="Punkte fürs Häppchen",
        einzeln=True,
        feld="haeppchen_punkte_aktiv",
        umgebungsvariable="SEMANTIC_SEARCH_HAEPPCHEN_PUNKTE_AKTIV",
        erklaerung=(
            "Punkte fürs Kontern-Häppchen als gedeckelte Quest: 15 für die beste Wahl, 5 "
            "fürs Dranbleiben, je Woche und Art höchstens einmal, ab Spielgefühl „Nur für "
            "mich“; Meilenstein „Drei Häppchen“, Mini-Rangliste am Ende (nur mit "
            "Saison-Rangliste). Teams ab 5 Mitgliedern bekommen ein eigenes Wochenziel "
            "„🎯 N Häppchen“. Gespeichert werden Woche, Art und Punkte (400 Tage), nie der "
            "Tipp. "
            "Wirkt nur mit den Schaltern haeppchen und spielgefuehl_buehne."
        ),
        einschalt_hinweis=(
            "Einschalten entscheidet der Maintainer (08.12.2026: ohne Zusatzknöpfe unter der "
            "heutigen Spielgefühl- und Team-Einwilligung, kalkuliertes Risiko, Jura-Akte "
            "08.12.2026; ADR 0004, Ergänzung 08.12.2026: Häppchen als gedeckelte Quest). "
            "Jura 09.12.2026: erst nach dem DSFA-Versand (#678) plus einem Werktag"
        ),
        # Kein Gate durch Jura mehr (Entscheidung Maintainer 08.12.2026); Jura 09.12.2026
        # nennt nur noch den Zeitpunkt (nach dem DSFA-Versand #678 plus ein Werktag)
        rechtlich_freigegeben=True,
        oeffentlich=True,
    ),
    Schalterart(
        name="wochen_serie",
        gruppe=SPIELEN,
        titel="Wochen-Serie der Häppchen",
        feld="wochen_serie_aktiv",
        umgebungsvariable="SEMANTIC_SEARCH_WOCHEN_SERIE_AKTIV",
        erklaerung=(
            "Wochen-Serie in der Tür „Üben“ der Startseite: wie viele Wochen in Folge "
            "jemand mindestens ein Häppchen zu Ende gespielt hat, und der Rekord. Je "
            "Kalendermonat überbrückt eine Pause eine Woche ohne Häppchen. Gerechnet aus den "
            "Zeilen von haeppchen_punkte, nichts zusätzlich gespeichert; nur die Person "
            "selbst sieht sie, ab Spielgefühl „Nur für mich“. Keine Punkte, keine "
            "Erinnerung, kein Einfluss auf Rangliste oder Team. Wirkt nur mit "
            "haeppchen_punkte."
        ),
        einschalt_hinweis=(
            "Jura 09.12.2026: frei (Weg c, keine neue Einwilligung; DSE-Satz und DSFA-Zeile "
            "V28 stehen). Wirkt nur mit haeppchen_punkte, also frühestens nach dem "
            "DSFA-Versand (#678) plus einem Werktag"
        ),
        # Jura 09.12.2026: unter der Einwilligung zum Spielgefuehl, ohne neue
        rechtlich_freigegeben=True,
        # Startseite und Datenschutzerklaerung fragen ihn ohne Anmeldung
        oeffentlich=True,
    ),
    Schalterart(
        name="spickzettel_konto",
        gruppe=SPIELEN,
        titel="Spickzettel im Konto",
        # Wartet, bis DSE-Absatz, VVT, LK und DSFA-Satz gemergt sind (Jura 10.12.2026);
        # darum einzeln, der Bereichsschalter setzt ihn nicht mit.
        einzeln=True,
        feld="spickzettel_konto_aktiv",
        umgebungsvariable="SEMANTIC_SEARCH_SPICKZETTEL_KONTO_AKTIV",
        erklaerung=(
            "Spickzettel im Konto: Mit Art.-9-Einwilligung kommt eine Regel aus einem "
            "geschafften Häppchen auch ins Konto (Häppchen und Tag, kein Text) und steht "
            "auf jedem Gerät; ohne Einwilligung bleibt der Spickzettel im Browser. Je "
            "Eintrag „Entfernen“; Regeln aus dem Browser lassen sich mit einem Klick "
            "übernehmen, „Nein“ lässt sie im Browser. Spielgefühl „Aus“ ändert nichts. "
            "Wirkt nur mit haeppchen."
        ),
        einschalt_hinweis=(
            "Jura 10.12.2026: frei unter der Art.-9-Einwilligung, wie haeppchen_geuebt; "
            "vor dem Einschalten müssen DSE-Absatz, VVT (T16a), LK-Zeile und DSFA-Satz "
            "(V28) gemergt sein"
        ),
        # Startseite und Datenschutzerklaerung fragen ihn ohne Anmeldung
        oeffentlich=True,
    ),
    Schalterart(
        name="punkteflug",
        gruppe=SPIELEN,
        titel="Punkteflug und Level",
        # Einzeln, der Bereichsschalter setzt ihn nicht mit: auf Prod nur mit Ankuendigung
        # einschalten
        einzeln=True,
        feld="punkteflug_aktiv",
        umgebungsvariable="SEMANTIC_SEARCH_PUNKTEFLUG_AKTIV",
        erklaerung=(
            "Punkteflug: Nach einer Aktion mit Punkten (Häppchen, Stimme, Beitrag; ein "
            "Einwurf bringt selbst keine Punkte) "
            "fährt ein Setzling kurz vom rechten Rand herein (auf dem Handy eine Pille unten "
            "rechts), Sternchen fliegen hinein; ist er voll, blüht er: Level-up, ohne Dialog. "
            "Dauerhaft steht er auf der Seite Fortschritt. Das Level wird aus den Gesamtpunkten "
            "gerechnet (Schwellen in punkteflug_level_schwellen), nichts gespeichert, und "
            "es kann sinken. Nur die Person selbst sieht es, ab Spielgefühl „Nur für "
            "mich“; nicht in Rangliste oder Teams. Wirkt nur mit dem Paket Spielgefühl."
        ),
        einschalt_hinweis=(
            "Jura 10.12.2026: frei, Texte mit #1006 (b2829b34) auf main; "
            "spielgefuehl-2026-12-09 deckt das Level, solange es nicht gespeichert wird, "
            "sinken kann und nicht in Rangliste oder Teams steht; der DSE-Satz steht mit "
            "dem Schalter. Auf Prod nur mit Ankündigung einschalten"
        ),
        # Jura 10.12.2026: Level als Darstellung der Punkte, DSE-Satz mit #1006 auf main
        rechtlich_freigegeben=True,
        # Die App fragt ihn, bevor sie Punkte fuer den Setzling abruft
        oeffentlich=True,
    ),
    Schalterart(
        name="rangliste_fortschritt",
        gruppe=SPIELEN,
        titel="Fortschritt bis zur Rangliste",
        feld="rangliste_fortschritt_aktiv",
        umgebungsvariable="SEMANTIC_SEARCH_RANGLISTE_FORTSCHRITT_AKTIV",
        erklaerung=(
            "Fortschritt bis zur Rangliste: Solange weniger als 10 in der "
            "Saison-Rangliste mitspielen, sehen alle Angemeldeten auf „Fortschritt“ "
            "„N von 10 machen schon mit“ mit einer Leiste (die Zahl erst ab 6, ohne "
            "Namen) und, wer noch nicht mitspielt, eine Einladung mit Link zur "
            "Spielgefühl-Wahl. Wirkt nur mit dem Paket Spielgefühl."
        ),
        einschalt_hinweis=(
            "Jura 08.12.2026: frei, Einwilligung bleibt; die Zahl ab 6 und ohne Namen, "
            "der DSE-Satz steht mit dem Schalter"
        ),
        rechtlich_freigegeben=True,
        # Die Datenschutzerklärung fragt ihn für ihren Satz
        oeffentlich=True,
    ),
    Schalterart(
        name="rangliste_einladung_karte",
        gruppe=SPIELEN,
        titel="Einladungskarte zur Rangliste",
        # Bleibt einzeln wie seit dem Einbau: der Bereichsschalter setzt ihn nicht mit
        einzeln=True,
        feld="rangliste_einladung_karte_aktiv",
        umgebungsvariable="SEMANTIC_SEARCH_RANGLISTE_EINLADUNG_KARTE_AKTIV",
        erklaerung=(
            "Einladungskarte zur Rangliste: Einmal nach der ersten Aktion mit Punkten "
            "(Häppchen, Stimme, Beitrag) sehen Angemeldete, die nicht in der "
            "Saison-Rangliste mitspielen, eine kurze Karte: „N von 10 machen schon mit“ "
            "mit Leiste (die Zahl erst ab 6, wie beim Fortschritt), dazu „Zur "
            "Spielgefühl-Wahl“ und „Später“, nichts vorbelegt, keine Zustimmung in der "
            "Karte. Gespeichert wird nur, dass die Karte gezeigt wurde (mit der Saison), "
            "damit sie auf keinem Gerät wiederkommt. Wirkt nur mit dem Paket Spielgefühl."
        ),
        einschalt_hinweis=(
            "Jura 10.12.2026: frei, Texte mit #1006 (b2829b34) auf main; ein Wegweiser zur "
            "Spielgefühl-Wahl, keine eigene Frage; der Vermerk „gezeigt“ beruht auf "
            "Art. 6 Abs. 1 lit. f, der DSE-Satz nennt das; die Zahl nie aufgerundet"
        ),
        # Jura 10.12.2026: Wegweiser, keine eigene Frage; DSE-Satz mit #1006 auf main
        rechtlich_freigegeben=True,
        # Die App fragt ihn, bevor sie nach einer Punkte-Aktion die Karte abruft
        oeffentlich=True,
    ),
    Schalterart(
        name="anregungen",
        gruppe=BEITRAEGE,
        titel="Anregungen (Seite, Kniff, „Darum wirkt’s“)",
        # Jura 09.12.2026: Stufe 1 frei mit den sieben Bedingungen der Akte (alle gebaut)
        rechtlich_freigegeben=True,
        feld="anregungen_aktiv",
        umgebungsvariable="SEMANTIC_SEARCH_ANREGUNGEN_AKTIV",
        erklaerung=(
            "Anregungen Stufe 1 (#804): Die Seite „Anregungen“ zeigt sichtbare Posts mit "
            "Kniff als Kacheln ohne fremdes Bild, mit Kniff, „Darum wirkt’s“ und „Mach ich "
            "auch“ (Kopieren); das Post-Formular fragt Kniff, „Darum wirkt’s“ und "
            "Kopiervorlage ab. Keine eigene Zählung; „Mach ich auch“ zählt wie Kopieren. "
            "Der Link öffnet die Plattform erst auf Klick."
        ),
        dsfa_hinweis=True,
        einschalt_hinweis=(
            "Jura 09.12.2026: Stufe 1 frei, weil sie die sieben Bedingungen der Akte "
            "erfüllt: „Gepostet von“ nur bei öffentlichen Konten von Organisationen, "
            "Mandatsträger:innen oder Creators, oder wenn der Post selbst offen politisch "
            "ist; sonst bleibt das Feld leer. Melden an Kachel und Detail, auch mit dem "
            "Grund „Original ist rechtswidrig“; „Mach ich auch“ über den Kopierweg, Danke "
            "nur angemeldet mit Art.-9-Einwilligung und an die Person, die eingestellt hat, "
            "nie an „Gepostet von“; keine Herkunftsfrage, eigene Worte und "
            "keine Kinder, Plattform als Wort, DSE-Absatz. TTPA: eine Galerie mit Link aufs "
            "Original, Äußerungen Dritter, kein Targeting, kein Entgelt, die Netzbegrünung "
            "ist kein Parteiorgan; Wortlaut der VO wird bis 14.12. am Original nachgeprüft "
            "(Jura). Stufe 2/3 (Einbetten, Zählen) sind nicht gebaut und "
            "brauchen eine eigene Prüfung"
        ),
        # Die App blendet Seite, Formularfelder und DSE-Absatz danach ein
        oeffentlich=True,
    ),
    Schalterart(
        name="update_mail",
        gruppe=ZAEHLEN,
        titel="Update-Mail (Neuigkeiten per Mail)",
        einzeln=True,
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
        name="probiermodus",
        gruppe=BEITRAEGE,
        titel="Probiermodus „Ausprobieren“",
        # Jura 09.12.2026: frei, geprueft auf b07aff8b (#966)
        rechtlich_freigegeben=True,
        feld="probiermodus_aktiv",
        umgebungsvariable="SEMANTIC_SEARCH_PROBIERMODUS_AKTIV",
        erklaerung=(
            "Probiermodus: Neben „Anmelden“ steht „Ausprobieren“. Ohne Konto schreibt man "
            "einen Kommentar, wirft ein, stimmt ab und übt ein Häppchen, alles auf "
            "Beispieldaten und nur im Tab (sessionStorage, ohne Kennung); an den Server "
            "geht dabei nichts, auch kein Gegenlesen. Nach dem Anmelden und den "
            "Einwilligungen lässt sich jeder Entwurf veröffentlichen oder verwerfen."
        ),
        dsfa_hinweis=True,
        einschalt_hinweis=(
            "Jura 09.12.2026: frei (geprüft mit #966, b07aff8b); die DSE-Absätze "
            "„Ausprobieren ohne Konto“ und der Probe-Satz unter „Im Browser gespeichert“ "
            "stehen hinter diesem Schalter"
        ),
        # Kopf, Seite und DSE-Absatz fragen ihn ohne Anmeldung
        oeffentlich=True,
    ),
    Schalterart(
        name="blockieren",
        gruppe=BEITRAEGE,
        titel="Personen blockieren",
        # Jura-Kurzprüfung 10.12.2026: grün mit Bedingungen (DSE-Absatz, Zweckbindung
        # im LK, Leeren nach drei Monaten Aus); vor dem Einschalten liest ein Review
        # DSE und Antwort, erst danach rechtlich_freigegeben
        feld="blockieren_aktiv",
        umgebungsvariable="SEMANTIC_SEARCH_BLOCKIEREN_AKTIV",
        erklaerung=(
            "Blockieren (App-Stores: Apple 1.2, Google Play UGC): Im ⋮-Menü eines "
            "Beitrags „Person blockieren“. Danach sieht man ihre Kommentare, "
            "Hintergrundinfos, Einwürfe und Sätze nicht mehr (Posts und Bilder "
            "bleiben); die blockierte Person erfährt nichts. Die Liste steht unter "
            "„Meine Beiträge“ und lässt sich dort aufheben."
        ),
        dsfa_hinweis=True,
        einschalt_hinweis=(
            "Jura-Kurzprüfung 10.12.2026: grün mit Bedingungen, umgesetzt (DSE-Absatz "
            "unter „Meldungen von Beiträgen“, Zweckbindung im Löschkonzept, Leeren nach "
            "drei Monaten Aus mit blockierungen_leeren.py). Vor dem Einschalten liest "
            "ein Review die DSE und die Antwort; erst danach freigeben."
        ),
        # Kartenmenue und „Meine Beiträge“ fragen ihn ueber /api/v1/funktionen
        oeffentlich=True,
    ),
    Schalterart(
        name="fangkorb_stapel",
        gruppe=BEITRAEGE,
        titel="Fangkorb als Stapel",
        # Jura 13.12.2026: frei. Der Satz wird hier mit einem Knopf gespeichert; der
        # Formular-Wortlaut („Mit dem Absenden …“) traegt, weil der Hinweis direkt ueber
        # „Satz speichern“ steht (docs/CC0_HINWEIS_WORTLAUTE.md)
        rechtlich_freigegeben=True,
        # Eigener Schalter: Der Bereichsschalter baut keine ganze Seite um
        einzeln=True,
        feld="fangkorb_stapel_aktiv",
        umgebungsvariable="SEMANTIC_SEARCH_FANGKORB_STAPEL_AKTIV",
        erklaerung=(
            "Fangkorb als Stapel: eine Karte nach der anderen statt der Liste, eigene "
            "Einwürfe zuerst. Je Karte „Satz speichern“ oder „Ausformulieren“, dazu "
            "„Überspringen · Passt nicht“; nach drei Karten „Genug für heute?“. Die Liste "
            "mit Arbeitslisten und Filtern steht unter „Alle ansehen“. Nur Anzeige im "
            "Browser, keine neuen Daten."
        ),
        einschalt_hinweis=(
            "Jura 13.12.2026: frei; der Formular-Wortlaut des CC0-Hinweises trägt, weil "
            "er direkt über „Satz speichern“ steht"
        ),
        # Der Fangkorb fragt ihn ueber /api/v1/funktionen
        oeffentlich=True,
    ),
    Schalterart(
        name="start_einfach",
        gruppe=BEITRAEGE,
        titel="Startseite einfach (Weg-Zeile, Karte „Deins“)",
        # Einzeln: Der Bereichsschalter soll die Startseite nicht nebenbei umbauen. Jura
        # 13.12.2026: frei; der Browser merkt sich nur den Ausblende-Vermerk beim „ד
        # (start-einfach/weg-merker.ts), keinen Besuchszaehler.
        einzeln=True,
        feld="start_einfach_aktiv",
        umgebungsvariable="SEMANTIC_SEARCH_START_EINFACH_AKTIV",
        erklaerung=(
            "Startseite einfach (Startseiten-Check 13.12.2026): ein Ziel je Bildschirm mit "
            "einem gefüllten Knopf, drei Schriftstufen, eine Kartenebene. Oben die "
            "Weg-Zeile Finden → Kopieren → Üben → Beitragen statt Willkommen, Neu-Punkt "
            "und „Dein nächster Schritt“; mit Konto die Karte „Deins“ (Wirkung eigener "
            "Beiträge, ältester offener Einwurf) und „Seit deinem letzten Besuch“ als "
            "eine Zeile. Serie, Spickzettel-Zahl und Saisonziel stehen dann nur noch "
            "unter „Fortschritt“. Nur Anzeige; der Browser merkt sich nur, wenn jemand "
            "die Weg-Zeile mit „×“ schließt."
        ),
        dsfa_hinweis=True,
        einschalt_hinweis=(
            "Jura 13.12.2026: frei (geprüft an 9081c1a); kein Speicher für den Stand, nur "
            "der Ausblende-Vermerk „gutgesagt-weg-ausgeblendet“ auf Klick (§ 25 Abs. 2 "
            "Nr. 2 TDDDG); Restrisiko gering beim Lesen von „Zuletzt genutzt“; der "
            "DSE-Absatz steht hinter dem Schalter. Einschalten entscheidet der Maintainer"
        ),
        rechtlich_freigegeben=True,
        # Startseite und Datenschutzerklaerung fragen ihn ohne Anmeldung
        oeffentlich=True,
    ),
)


SCHALTER: Dict[str, Schalterart] = {
    s.name: s for s in (*PAKET_SCHALTER, *EINZEL_SCHALTER)
}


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
ENDDATUM: Dict[str, str] = {"team_live": "team_live_bis"}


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


class SchalterService:
    def __init__(
        self,
        admin_werte_lesen: Callable[[], Dict[str, bool]],
        admin_wert_setzen: Callable[[str, bool, str], None],
        cache_sekunden: float = CACHE_SEKUNDEN,
        uhr: Callable[[], float] = time.monotonic,
        enddatum: Optional[Callable[[str], Optional[date]]] = None,
        heute: Callable[[], date] = heute_berlin,
    ):
        """
        ``enddatum``: liest zum Namen eines Schalters aus ENDDATUM den letzten Tag, an
        dem er wirkt (None: kein Ende). Ohne Angabe gilt kein Enddatum (Tests); der
        Dienst aus der Datenbank liest die Admin-Einstellungen.
        """
        self._enddatum = enddatum
        self._heute = heute
        self._lesen = admin_werte_lesen
        self._setzen = admin_wert_setzen
        self._cache_sekunden = cache_sekunden
        self._uhr = uhr
        self._werte: Optional[Dict[str, bool]] = None
        self._gelesen_um = 0.0
        self._sperre = threading.Lock()

    def admin_werte(self, frisch: bool = False) -> Dict[str, bool]:
        """Admin-Werte mit Cache; synchron (kurze Abfrage hoechstens je Cache-Dauer).

        ``frisch``: am Cache vorbei lesen (Admin-Seite, mehrere Replikas) und den
        Cache dabei erneuern.
        """
        with self._sperre:
            if (
                not frisch
                and self._werte is not None
                and self._uhr() - self._gelesen_um < self._cache_sekunden
            ):
                return self._werte
            try:
                self._werte = dict(self._lesen())
            except Exception as e:
                logger.error(
                    f"Schalter nicht gelesen, gelten als aus: {type(e).__name__}",
                    exc_info=True,
                )
                self._werte = {}
            self._gelesen_um = self._uhr()
            return self._werte

    def admin_werte_streng(self) -> Dict[str, bool]:
        """
        Admin-Werte frisch aus der Datenbank, ohne Rueckfall auf "alle aus": Ein
        Lesefehler wirft. Fuer Laeufe, die nach dem Stand Daten loeschen (Abgleich der
        Muster-Hinweise); erneuert den Cache, damit die folgenden Fragen denselben
        Stand sehen.
        """
        werte = dict(self._lesen())
        with self._sperre:
            self._werte = werte
            self._gelesen_um = self._uhr()
        return werte

    def admin_wert(self, name: str) -> bool:
        return bool(self.admin_werte().get(name, False))

    def wirksam(self, name: str, einstellungen: Settings) -> bool:
        # Ohne Obergrenze gar nicht erst lesen: Auf Prod fragt der Dienst die
        # Datenbank dann nicht.
        if not getattr(einstellungen, _art(name).feld):
            return False
        if not _wirksam(name, einstellungen, self.admin_werte()):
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
        werte = self.admin_werte(frisch=frisch)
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
        # Streng: ein Lesefehler darf "alle aus" nicht stumm zum Nichtstun machen
        werte = self.admin_werte_streng()
        geaendert: List[str] = []
        try:
            for art in SCHALTER.values():
                if art.gruppe != gruppe or art.einzeln:
                    continue
                if bool(werte.get(art.name, False)) == an:
                    continue
                if an and not getattr(einstellungen, art.feld):
                    continue
                self._setzen(art.name, an, admin)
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
        art = _art(name)
        if an and not getattr(einstellungen, art.feld):
            raise ObergrenzeAus(name)
        self._setzen(name, an, admin)
        with self._sperre:
            self._werte = None


def _stand(
    art: Schalterart,
    einstellungen: Settings,
    werte: Dict[str, bool],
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
        admin_wert=bool(werte.get(art.name, False)),
        wirksam=_wirksam(art.name, einstellungen, werte) and abgelaufen is None,
        dsfa_hinweis=hinweis,
        gruppe=art.gruppe,
        wartet_auf_recht=bool(hinweis) and not art.rechtlich_freigegeben,
        titel=art.titel,
        einzeln=art.einzeln,
        paket=bool(art.teile),
        voraussetzung=VORAUSSETZUNG.get(art.name),
    )


def _an(name: str, einstellungen: Settings, werte: Dict[str, bool]) -> bool:
    """Obergrenze und Admin-Wert, ohne Kopplungen an andere Schalter."""
    art = _art(name)
    return bool(getattr(einstellungen, art.feld)) and bool(werte.get(name, False))


# Einzelschalter, die nur zusammen mit einem Paket wirken: Name -> Paket.
VORAUSSETZUNG: Dict[str, str] = {
    # Der Zweck Zustimmungen steht im Wortlaut des Spielgefuehls (domain/spielgefuehl.py)
    "muster_stimmen": "spielgefuehl_buehne",
    # Ohne Teams keine Teams am Namen und keine Quests
    "teams_oeffentlich": "teams",
    "team_quests": "teams",
    # Live-Stand nur zur Summe des Teams (Jura-Akte 28.11.2026)
    "team_live": "teams",
    # Saetze zur Summe des Teams nur mit Teams
    "team_stand": "teams",
    # Duelle zwischen Teams nur mit Teams (ADR 0004, Ergaenzung 10.12.2026)
    "team_duelle": "teams",
    # Ohne Danke-Knopf (Paket Wirkungs-Echo) kein Danke ohne Konto
    "danke_ohne_konto": "wirkungs_echo",
    # Die Zahl steht nur auf der Aussageseite, die es nur mit dem Netz gibt
    "detail_netz_gesucht": "detail_netz",
    # Punkte nur zur Uebung selbst
    "haeppchen_punkte": "haeppchen",
    # Die Serie rechnet aus den Zeilen der Haeppchen-Punkte
    "wochen_serie": "haeppchen_punkte",
    # Der Spickzettel entsteht nur aus geschafften Haeppchen
    "spickzettel_konto": "haeppchen",
    # Die Rangliste gehoert zum Paket Spielgefuehl
    "rangliste_fortschritt": "spielgefuehl_buehne",
    # Die Karte fuehrt zur Spielgefuehl-Wahl, die es nur mit dem Paket gibt
    "rangliste_einladung_karte": "spielgefuehl_buehne",
    # Das Level ist nur eine Darstellung der Punkte des Pakets Spielgefuehl
    "punkteflug": "spielgefuehl_buehne",
}


def _wirksam(name: str, einstellungen: Settings, werte: Dict[str, bool]) -> bool:
    an = _an(name, einstellungen, werte)
    paket = VORAUSSETZUNG.get(name)
    if paket is None:
        return an
    return an and _wirksam(paket, einstellungen, werte)


def oeffentliche_schalter() -> List[str]:
    """Namen der Schalter, deren wirksamen Wert GET /api/v1/funktionen meldet."""
    return [art.name for art in SCHALTER.values() if art.oeffentlich]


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
        admin_werte_lesen=lambda: get_schalter_repository().admin_werte(),
        admin_wert_setzen=lambda n, a, w: get_schalter_repository().setzen(n, a, w),
        enddatum=_enddatum_aus_einstellungen,
    )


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


def schalter_wirksam(name: str, einstellungen: Optional[Settings] = None) -> bool:
    """Ob der Schalter wirkt: Obergrenze aus ``einstellungen`` (sonst global) und Admin-Wert."""
    return get_schalter_service().wirksam(
        name, einstellungen if einstellungen is not None else globale_settings
    )
