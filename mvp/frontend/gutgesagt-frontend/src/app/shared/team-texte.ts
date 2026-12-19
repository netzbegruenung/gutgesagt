/**
 * Texte der Teams (GLOSSARY.md „Team“, „Teamlink“, „Mitgliedschaft“), an einer Stelle,
 * damit Begrüßung, „Meine Teams“ und Datenschutzerklärung nicht auseinanderlaufen.
 *
 * Der Wortlaut der Einwilligung selbst (Kurzwortlaut, Kennung `team-2026-11-28`) und die beiden
 * Knöpfe stehen nicht hier, sondern im Backend (`domain/teams.py`); das Frontend zeigt,
 * was `POST /api/v1/einladungen/pruefen` liefert (`einwilligung_text`, `knopf_ja`,
 * `knopf_nein`), wie bei der Art.-9-Einwilligung (docs/ART9_EINWILLIGUNG.md).
 *
 * Wer einen Text hier ändert, prüft die Datenschutzerklärung, Abschnitt „Teams“, mit:
 * Rechtstexte ändern sich nur nach juristischer Prüfung (CODING_STANDARDS.md).
 */

import { PAGE_TITLES } from './constants/app.constants';
import { ORGANISATION } from './organisation';

/** Name der eigenen Sammlung, im Reiter „Teams“ der Seite „Fortschritt“ und in der Datenschutzerklärung. */
export const MEINE_TEAMS_TITEL = 'Meine Teams';

/** Der Widerruf der Einwilligung für ein Team; löscht die Mitgliedschaft sofort. */
export const TEAM_VERLASSEN = 'Team verlassen';

/** „Leute einladen“ unter „Meine Teams“: zeigt einen offenen Teamlink des eigenen Teams. */
export const TEAM_EINLADEN = 'Leute einladen';

/** Es gibt gerade keinen aktiven Teamlink mit freien Plätzen für dieses Team. */
export const TEAM_EINLADEN_KEIN_LINK = 'Gerade ist kein Einladungslink offen.';

/**
 * Satz über dem Teamlink; ``plaetze``: Stufe der freien Plätze vom Server. Nie die genaue Zahl:
 * Sie wäre ein Live-Zähler der Beitritte (Jura-Kurzprüfung 28.11.2026).
 */
export function teamEinladenSatz(team: string, plaetze: 'viele' | 'wenige'): string {
  const rest = plaetze === 'viele' ? 'Noch Plätze frei.' : 'Nur noch wenige Plätze.';
  return `Bring Leute mit: Über diesen Link kommen sie ins Team ${team}. ${rest}`;
}

/** Text, den das Teilen-Menü des Geräts zum Teamlink mitgibt; der App-Name aus einer Quelle. */
export function teamEinladenTeilenText(team: string): string {
  return `Komm ins Team ${team} bei ${PAGE_TITLES.HOME}:`;
}

/**
 * Aufklapper unter den Knöpfen, wortgleich aus der juristischen Prüfung des Kurzwortlauts
 * (28.11.2026, Kennung `team-2026-11-28`): kein Pflichtteil der ersten Ebene. Der Kurzwortlaut
 * selbst steht sichtbar vor den Knöpfen und kommt vom Server, darunter sichtbar
 * {@link TEAM_DATENSCHUTZ_HINWEIS}. Ortsangabe seit dem Umzug der Teams (v1.0.3) wie in der
 * Datenschutzerklärung: Seite „Fortschritt“, Reiter „Teams“.
 */
export const TEAM_WORTLAUT_AUFKLAPPER: readonly string[] = [
  'Das siehst nur du, auf der Seite „Fortschritt“ im Reiter „Teams“.',
  'Was bis zum Widerruf geschah, bleibt rechtmäßig.',
];

/** Beschriftung des Aufklappers (kein Rechtstext). */
export const TEAM_WORTLAUT_AUFKLAPPER_TITEL = 'Wer sieht das? Was gilt nach dem Widerruf?';

/**
 * Satz direkt über der Frage, nur bei einem Team nach Gruppe (Teamart „gruppe“,
 * Wortlaut aus der juristischen Prüfung vom 25.11.2026); ``gruppe`` ist der Teamname.
 */
export function teamGruppeSatz(gruppe: string): string {
  return `Dieses Team ist mit Zustimmung von ${gruppe} nach ihr benannt. Verantwortlich für Gut gesagt ist allein die Netzbegrünung; ${gruppe} bekommt keine Daten über dich.`;
}

/**
 * Einmaliger Hinweis in „Meine Teams“, nachdem ein Admin das Team in ein Team nach Gruppe
 * umbenannt hat (wörtlich aus der juristischen Nachfrage vom 08.12.2026); ``gruppe`` ist der
 * neue Teamname. Danach erscheint er nicht wieder. Den Halbsatz „und gilt für die ganze Saison“
 * nur bei einem Team der laufenden Saison (Jura 08.12.2026).
 */
export function teamUmbenennungHinweis(gruppe: string, aktuelleSaison = true): string {
  const saison = aktuelleSaison ? ', und gilt für die ganze Saison' : '';
  return (
    `Dein Team heißt jetzt ‚${gruppe}‘, mit Zustimmung der Gruppe${saison}. ` +
    `Verantwortlich ist allein die ${ORGANISATION.name}; die Gruppe bekommt keine Daten über dich. ` +
    `Du kannst jederzeit ‚${TEAM_VERLASSEN}‘.`
  );
}

/** Verweis unter den Knöpfen auf den Abschnitt der Datenschutzerklärung. */
export const TEAM_DATENSCHUTZ_HINWEIS = 'Mehr dazu in der Datenschutzerklärung unter „Teams“.';

/**
 * Team-Fortschritt (#784) unter der Schwelle von 5 Mitgliedern mit Einwilligung. Die
 * Schwelle selbst prüft der Server (domain/team_fortschritt.py); der Text nennt sie.
 */
export const TEAM_WAECHST_NOCH = 'Euer Team wächst noch, ab 5 zeigen wir eure gemeinsame Wirkung.';

/** Kopf des Team-Fortschritts: die abgeschlossene Woche von Montag bis Sonntag. */
export function teamWocheTitel(montagIso: string): string {
  const [jahr, monat, tag] = montagIso.split('-').map(Number);
  const montag = new Date(Date.UTC(jahr, monat - 1, tag));
  const sonntag = new Date(montag.getTime() + 6 * 24 * 60 * 60 * 1000);
  const kurz = (d: Date) => `${d.getUTCDate()}.${d.getUTCMonth() + 1}.`;
  return `Letzte Woche gemeinsam (${kurz(montag)} bis ${kurz(sonntag)})`;
}

/**
 * Statt des Team-Fortschritts, solange die gezeigte Woche vor dem eigenen Beitritt liegt
 * (UX-Review 26.11.2026, Befund 3): Gezeigt wird nur die letzte abgeschlossene Woche, ein
 * Team von der BDK sähe sonst bis zum Montag danach eine leere Vorwoche.
 */
export const TEAM_ERSTE_WOCHE = 'Eure erste gemeinsame Woche läuft. Am Montag seht ihr hier, was ihr zusammen geschafft habt.';

/**
 * Ob die Woche ab ``montagIso`` (Montag bis Sonntag) ganz vor ``eingetretenAm`` liegt, also
 * vor dem eigenen Beitritt endete. Beide als JJJJ-MM-TT; unlesbar: false (dann wie bisher).
 */
export function wocheVorBeitritt(montagIso: string | null | undefined, eingetretenAm: string | null | undefined): boolean {
  const tag = (iso: string | null | undefined): number | null => {
    const teile = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso ?? '');
    return teile ? Date.UTC(+teile[1], +teile[2] - 1, +teile[3]) : null;
  };
  const montag = tag(montagIso);
  const beitritt = tag(eingetretenAm);
  if (montag === null || beitritt === null) {
    return false;
  }
  const sonntag = montag + 6 * 24 * 60 * 60 * 1000;
  return sonntag < beitritt;
}

/**
 * Statt dreimal „weniger als 10“ (Schalter `team_stand`, ux-offen „Kleines Team“): wortgleich
 * aus der Jura-Fassung vom 08.12.2026, nur für die abgeschlossene Woche und ab 5 Mitgliedern
 * (beides prüft der Server, `alle_unter_zehn`). Ist eine Art ab 10, bleiben die drei Zeilen.
 */
export const TEAM_ALLE_UNTER_ZEHN =
  'Bei Beiträgen, Bewertungen und „Ja, gepostet“ seid ihr letzte Woche noch unter 10. Jeder Beitrag, jede Bewertung und jedes „Ja, gepostet“ bringt euch der ersten Zahl näher.';

/**
 * Offene Plätze hinten unter einem Team (Maintainer 14.12.2026: „ausgegraut und einladend statt
 * Aufgabe“, wie offene Meilensteine): Überschrift, Name und Weg; kein Stand, kein „noch X“.
 */
export const TEAM_ZUM_SAMMELN = 'Zum Sammeln';
export const TEAM_WOCHENZIEL_NAME = 'Wochenziel';
export const TEAM_HAEPPCHEN_ZIEL_NAME = 'Häppchen-Ziel';

/** Weg zum Wochenziel einer Team-Quest (#792), ohne Stand und ohne Frist. */
export function teamWochenzielWeg(ziel: number, thema: string | null): string {
  const gern = thema ? ` Gern im Thema ${thema}.` : '';
  return `Gemeinsam ${ziel}-mal beitragen, bewerten oder „Ja, gepostet“ melden.${gern}`;
}

/** Weg zum Häppchen-Ziel der Woche (#936), ohne Stand. */
export function teamHaeppchenZielWeg(ziel: number): string {
  return `Gemeinsam ${ziel} Häppchen üben.`;
}

/** Nach Wochenende, nur wenn geschafft; ein verfehltes Ziel erwähnt nichts. */
export function teamQuestGeschafft(thema: string | null): string {
  const ort = thema ? ` im Beet ${thema}` : '';
  return `Euer Wochenziel letzte Woche${ort} ist geschafft. Danke, dass du dabei bist.`;
}

/**
 * Team live an Veranstaltungstagen (Jura-Akte 28.11.2026): die heute
 * freigegebene Summe bis zur vollen Stunde, etwa „Heute bis 14 Uhr: rund 80“. Zahl und
 * Rundung (auf 10 abgerundet, unter 10 „weniger als 10“) kommen vom Server.
 */
export function teamLiveTag(bis: number, tagessumme: string): string {
  return `Heute bis ${bis} Uhr: ${tagessumme}`;
}

/**
 * Alltag (Jura 19.12.2026, Weg A): der abgeschlossene Vortag, etwa „Gestern: rund 80“; null
 * (unter 10 verschiedenen Beitragenden) ergibt „Gestern: weniger als 10 haben beigetragen.“
 */
export function teamLiveVortag(tagessumme: string | null): string {
  return tagessumme ? `Gestern: ${tagessumme}` : TEAM_LIVE_VORTAG_ZU_WENIGE;
}

export const TEAM_LIVE_VORTAG_ZU_WENIGE = 'Gestern: weniger als 10 haben beigetragen.';

/** Solange heute noch keine Stunde freigegeben ist (unter 10 verschiedenen Beitragenden). */
export const TEAM_LIVE_LAEUFT_NOCH = 'Heute: läuft noch';

/** Neben der Tagessumme, wenn die letzte volle Stunde noch nicht freigegeben ist. */
export const TEAM_LIVE_STUNDE_LAEUFT_NOCH = 'Die letzte Stunde läuft noch.';

/** Die Mitgliederzahl, vom Server ab 20 auf 10 abgerundet, also eine Untergrenze. */
export function teamLiveMitglieder(mitglieder: number): string {
  return `Mindestens ${mitglieder} sind dabei.`;
}

/** Die Quest-Stufe in Dritteln (1, 2; 3 geschafft), nur aus freigegebenen Stunden; sonst nichts. */
export function teamQuestStufe(stufe: number | null | undefined): string | null {
  switch (stufe) {
    case 1:
      return 'Euer Wochenziel: ein Drittel geschafft.';
    case 2:
      return 'Euer Wochenziel: zwei Drittel geschafft.';
    case 3:
      return 'Euer Wochenziel ist geschafft. Danke, dass du dabei bist.';
    default:
      return null;
  }
}

/**
 * Hinweis an Bestandsmitglieder (Jura-Akte 28.11.2026, für den Dauerbetrieb angepasst nach
 * Jura 19.12.2026, Weg A; Wortlaut zur Freigabe im PR): unter „Meine Teams“, wenn ein Team
 * live ist und die Person vor dem Auslösen (Einstellung team_live_hinweis_ab) eingewilligt
 * hat, 14 Tage lang einmal je Sitzung der App. Eine erneute Einwilligung braucht es nicht.
 * Der letzte Satz verlinkt die Erklärung.
 */
export const TEAM_LIVE_HINWEIS =
  'Neu: Ab jetzt siehst du die Summe deines Teams auch für den Vortag, an angekündigten Veranstaltungstagen zur vollen Stunde, nie mit einzelnen Namen.';
export const TEAM_LIVE_HINWEIS_MEHR = 'Mehr in der Datenschutzerklärung.';
