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
Jura eine eigene Bedingung knuepft. Seitdem kamen fund_als_herkunft (17.12.2026) und
k_erster_weg (19.12.2026) dazu, beide wartend auf Jura.

Bereiche (Sebastian 09.12.2026): Jeder Schalter gehoert zu einem Bereich (GRUPPEN). Der
Bereichsschalter der Admin-Seite setzt alle Schalter des Bereichs auf einmal
(``bereich_setzen``), ausser den einzelnen (``Schalterart.einzeln``).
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
        name="haeppchen_punkte",
        teile=("haeppchen_punkte", "wochen_serie"),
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
            "Tipp. Dazu die Wochen-Serie in der Tür „Üben“ (früher wochen_serie): "
            "„✓ Diese Woche dabei“, gerechnet aus denselben Zeilen, nichts zusätzlich "
            "gespeichert, nur für die Person selbst."
        ),
        einschalt_hinweis=(
            "Einschalten entscheidet der Maintainer (08.12.2026: ohne Zusatzknöpfe unter der "
            "heutigen Spielgefühl- und Team-Einwilligung, kalkuliertes Risiko, Jura-Akte "
            "08.12.2026; ADR 0004, Ergänzung 08.12.2026: Häppchen als gedeckelte Quest). "
            "Jura 09.12.2026: erst nach dem DSFA-Versand (#678) plus einem Werktag; die "
            "Wochen-Serie gilt Jura 09.12.2026 als frei unter derselben Einwilligung (Weg c)"
        ),
        # Kein Gate durch Jura mehr (Entscheidung Maintainer 08.12.2026); Jura 09.12.2026
        # nennt nur noch den Zeitpunkt (nach dem DSFA-Versand #678 plus ein Werktag)
        rechtlich_freigegeben=True,
        oeffentlich=True,
    ),
    Schalterart(
        name="start_einfach",
        teile=("start_einfach", "fangkorb_stapel"),
        gruppe=BEITRAEGE,
        titel="Einfach: Startseite und Fangkorb-Stapel",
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
            "die Weg-Zeile mit „×“ schließt. Dazu der Fangkorb als Stapel (früher "
            "fangkorb_stapel): eine Karte nach der anderen, „Satz speichern“ oder "
            "„Ausformulieren“, die Liste unter „Alle ansehen“."
        ),
        dsfa_hinweis=True,
        einschalt_hinweis=(
            "Jura 13.12.2026: frei (geprüft an 9081c1a); kein Speicher für den Stand, nur "
            "der Ausblende-Vermerk „gutgesagt-weg-ausgeblendet“ auf Klick (§ 25 Abs. 2 "
            "Nr. 2 TDDDG); Restrisiko gering beim Lesen von „Zuletzt genutzt“; der "
            "DSE-Absatz steht hinter dem Schalter. Fangkorb-Stapel: Jura 13.12.2026 frei, "
            "der CC0-Hinweis steht direkt über „Satz speichern“. Einschalten entscheidet "
            "der Maintainer"
        ),
        rechtlich_freigegeben=True,
        # Startseite und Datenschutzerklaerung fragen ihn ohne Anmeldung
        oeffentlich=True,
    ),
)


# Einzelschalter, von Haus aus aus. Wer noch auf Recht wartet, traegt kein
# rechtlich_freigegeben, sein Hinweis sagt, was fehlt. Bei den freigegebenen sagt der
# Hinweis, was beim Einschalten weiter gilt (Jura-Akten 08.12., 09.12. und 10.12.2026).
EINZEL_SCHALTER = (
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
            "danach wieder aus."
        ),
        einschalt_hinweis=(
            "Jura-Akte 28.11.2026 (Team-Fortschritt quasi-live): nur für die Tage der "
            "Veranstaltung einschalten; nur in der App, keine Anzeige auf Beamer oder "
            "Saalbildschirm; endet automatisch nach dem "
            "Tag in der Einstellung team_live_bis (BDK-Ende)"
        ),
        # Die Datenschutzerklaerung blendet ihre Saetze danach ein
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
            "übernehmen, „Nein“ lässt sie im Browser. Spielgefühl „Aus“ ändert nichts."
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
            "mich“; nicht in Rangliste oder Teams."
        ),
        einschalt_hinweis=(
            "Jura 10.12.2026: frei, Texte mit #1006 (b2829b34) auf main; "
            "spielgefuehl-2026-12-09 deckt das Level, solange es nicht gespeichert wird, "
            "sinken kann und nicht in Rangliste oder Teams steht; der DSE-Satz steht mit "
            "dem Schalter. spielgefuehl-2026-12-18 nennt dieselben Punkte und "
            "Meilensteine, die Level-Berechnung bleibt gleich (domain/level.py). "
            "Auf Prod nur mit Ankündigung einschalten"
        ),
        # Jura 10.12.2026: Level als Darstellung der Punkte, DSE-Satz mit #1006 auf main
        rechtlich_freigegeben=True,
        # Die App fragt ihn, bevor sie Punkte fuer den Setzling abruft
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
            "„Meine Antworten“ und lässt sich dort aufheben."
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
        name="fund_als_herkunft",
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
        name="k_erster_weg",
        gruppe=ZAEHLEN,
        titel="Erster Weg je Kampagnenwort",
        # Kein Teil von k_begruessung: Das Paket ist seit dem 14.12.2026 Basisfunktion
        # ohne Schalter, und der Zaehler erweitert die Zahl der Ankuenfte, darum eine
        # eigene Jura-Kurzpruefung. Einzeln, bis sie durch ist.
        einzeln=True,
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
    }
)

# Teil -> Paket (Schalter-Diaet 14.12.2026): Wer den Teil fragt, bekommt den Wert des
# Pakets; GET /api/v1/funktionen meldet den Teil mit dem Wert des Pakets.
TEIL_VON: Dict[str, str] = {
    "wochen_serie": "haeppchen_punkte",
    "fangkorb_stapel": "start_einfach",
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
        name = TEIL_VON.get(name, name)
        if name in BASIS:
            return True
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


# Einzelschalter, die nur zusammen mit einem anderen Schalter wirken: Name -> Schalter.
# Seit der Schalter-Diaet (14.12.2026) haengen die uebrigen Schalter nur noch an
# Basisfunktionen (team_duelle und team_live an teams, danke_ohne_konto an wirkungs_echo,
# haeppchen_punkte und spickzettel_konto an haeppchen, punkteflug an spielgefuehl_buehne);
# die sind immer an, darum ist die Liste leer.
VORAUSSETZUNG: Dict[str, str] = {}


def _wirksam(name: str, einstellungen: Settings, werte: Dict[str, bool]) -> bool:
    if name in BASIS:
        return True
    an = _an(name, einstellungen, werte)
    paket = VORAUSSETZUNG.get(name)
    if paket is None:
        return an
    return an and _wirksam(paket, einstellungen, werte)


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
