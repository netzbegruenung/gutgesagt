import { HttpClient } from '@angular/common/http';
import { Injectable } from '@angular/core';
import { Observable } from 'rxjs';

import { environment } from '../../environments/environment';
import { stillerKontext } from '../shared/selbst-nachladen';

/**
 * Team-Fortschritt der letzten abgeschlossenen Woche (nie der laufenden). Nur gerundete
 * Texte vom Server („weniger als 10“, „rund 45“), nie die genaue Zahl; unter 5 Mitgliedern
 * mit Einwilligung nur `waechst_noch`.
 */
export interface TeamWirkung {
  /** Montag der abgeschlossenen Woche, ISO-Datum. */
  woche: string;
  waechst_noch: boolean;
  beitraege: string | null;
  bewertungen: string | null;
  gepostet: string | null;
  /**
   * Nur mit Schalter team_stand (fehlt oder null: wie bisher drei Zeilen): alle Texte
   * sind „weniger als 10“ (mit haeppchen_punkte auch die Häppchen); dann steht ein Satz statt dreier gleicher Zeilen.
   */
  alle_unter_zehn?: boolean | null;
  /** Geübte Kontern-Häppchen (Schalter haeppchen_punkte); fehlt oder null: nichts zeigen. */
  haeppchen?: string | null;
}

/** Zweites Wochenziel nur für Häppchen (#936); die App zeigt seit 13.12.2026 nur `vorige_geschafft`. */
export interface TeamHaeppchenZiel {
  ziel: number;
  vorige_geschafft: boolean;
}

/** Team-Quest: das Ziel der laufenden Woche (seit 14.12.2026 als grauer Platz ohne Stand) und ob die vorige geschafft ist. */
export interface TeamQuest {
  /** Montag der laufenden Woche; null, wenn es keine Quest gibt. */
  woche: string | null;
  ziel: number | null;
  thema: string | null;
  thema_name: string | null;
  /** Pfad des Motivs unter public/, rein dekorativ; der Name steht daneben. */
  thema_motiv: string | null;
  vorige_geschafft: boolean;
  vorige_thema_name: string | null;
}

/**
 * Team live (Basisfunktion seit v1.8.0): nur in Teams ab 20 Mitgliedern mit Einwilligung.
 * Im Alltag der Stand des Vortags (`vortag`), an Veranstaltungstagen Stundenblöcke, die der
 * Server 15 min nach Blockende einmal vorberechnet; dann sind `tagessumme` und `bis` null,
 * solange heute nichts freigegeben ist.
 */
export interface TeamLive {
  /** Die letzte volle Stunde ist noch nicht freigegeben. */
  laeuft_noch: boolean;
  /** Auf 10 abgerundet, ab 20. */
  mitglieder: number | null;
  /** Volle Stunde (deutsche Zeit), bis zu der die Tagessumme reicht. */
  bis: number | null;
  /** „weniger als 10“ oder „rund 80“ (auf 10 abgerundet). */
  tagessumme: string | null;
  /** Quest-Stufe 0 bis 3 (Drittel, 3 geschafft); null ohne Quest. */
  quest_stufe: number | null;
  /** Vor dem Einschalten eingewilligt: einmal den Hinweis zeigen. */
  hinweis_neu: boolean;
  /**
   * Alltag (Jura 19.12.2026, Weg A): `tagessumme` ist der abgeschlossene Vortag, null unter
   * 10 Beitragenden; `bis` null. Ältere Server schicken das Feld nicht (dann Stundenstand).
   */
  vortag?: boolean;
}

/** Das gepaarte Team im Duell der Woche: Name, Motiv, Größenklasse („10–24“); nie Personen. */
export interface DuellPartner {
  name: string;
  motiv: string | null;
  motiv_name: string | null;
  klasse: string;
}

/**
 * Die laufende Woche: „duell“ mit Partner und gemeinsamem Balken, „bestmarke“ (gegen die
 * eigene Bestmarke) oder „wartet“ (diese Woche nicht dabei). Vom Server geliefert; die App
 * zeigt seit 13.12.2026 nur `teilnahme`, nicht Partner und Balken.
 */
export interface DuellLaufend {
  teilnahme: 'duell' | 'bestmarke' | 'wartet';
  partner: DuellPartner | null;
  liste: number;
  beantwortet: number;
  thema_name: string | null;
}

/** Die vorige Woche, nur mit Partner (Bestmarke-Teams sehen nur die Stufe): Werte je Mitglied (auf 0,5), wer vorn lag, Abstand, Doppelsieg. */
export interface DuellErgebnis {
  woche: string;
  eigener_wert: number;
  partner: DuellPartner | null;
  partner_wert: number | null;
  vorn: 'wir' | 'partner' | 'gleichauf' | null;
  abstand: 'knapp' | 'deutlich' | null;
  doppelsieg: boolean;
  liste: number;
  beantwortet: number;
}

/**
 * Duell der Woche (Schalter team_duelle, ADR 0004, Ergänzung 10.12.2026), nur für Mitglieder.
 * ``eingewilligt`` null: nie gefragt. Wortlaut und Knöpfe kommen vom Server (vorläufig, Jura
 * prüft). ``bestmarke_stufe`` 0 bis 5.
 */
export interface TeamDuell {
  eingewilligt: boolean | null;
  kennung: string;
  text: string;
  knopf_ja: string;
  knopf_nein: string;
  laufend: DuellLaufend;
  ergebnis: DuellErgebnis | null;
  wimpel: number;
  bestmarke_stufe: number;
  bestmarke_neu: boolean;
}

/** Eine eigene Mitgliedschaft (GET /api/v1/teams/meine). */
export interface MeinTeam {
  /** Zum Verlassen: DELETE /api/v1/teams/meine/{id}. */
  id: string;
  team_name: string;
  motiv: string | null;
  motiv_name: string | null;
  saison: string;
  nummer: number;
  /** ISO-Datum (JJJJ-MM-TT). */
  eingetreten_am: string;
  /** Gehört zur aktuellen Saison; sonst ein Abzeichen einer vergangenen. */
  aktuelle_saison: boolean;
  /** Nur mit Schalter team_fortschritt; fehlt oder null: nichts zeigen. */
  wirkung?: TeamWirkung | null;
  /** Nur mit Schalter team_quests und ab 5 Mitgliedern; fehlt oder null: nichts zeigen. */
  quest?: TeamQuest | null;
  /** Team live, nur ab 20 Mitgliedern; fehlt oder null: nichts zeigen. */
  live?: TeamLive | null;
  /** Nur mit Schalter haeppchen_punkte und ab 5 Mitgliedern; fehlt oder null: nichts zeigen. */
  haeppchen_ziel?: TeamHaeppchenZiel | null;
  /**
   * Ein Admin hat das Team in ein Team nach Gruppe umbenannt: einmal den Hinweis zeigen
   * (teamUmbenennungHinweis), dann {@link TeamsService.umbenennungGesehen}. Fehlt: false.
   */
  umbenennung_hinweis?: boolean;
  /** Nur mit Schalter team_duelle und nur für die aktuelle Saison; fehlt oder null: nichts zeigen. */
  duell?: TeamDuell | null;
  /**
   * Ein gespeichertes Ja zum Duell, unabhängig von Schalter, „nicht ins Duell“ und Saison: Fehlt
   * ``duell``, steht trotzdem „Ohne Duell weiter“ (Widerruf jederzeit); fehlt bei älteren Servern.
   */
  duell_ja_gespeichert?: boolean;
}

export interface MeineTeams {
  /**
   * Schalter teams: false heißt, es gehen keine neuen Beitritte; die eigenen Teams stehen
   * trotzdem da, damit „Team verlassen“ (Widerruf) erreichbar bleibt. Fehlt: wie true.
   */
  teams_aktiv?: boolean;
  aktuelle_saison: string;
  /** Schalter teams_oeffentlich wirkt: nur dann den Umschalter zeigen. */
  oeffentlich_verfuegbar: boolean;
  /** Jüngste Antwort auf „Team öffentlich am Namen zeigen“; null: nie gefragt. */
  oeffentlich_zeigen: boolean | null;
  oeffentlich_kennung: string | null;
  oeffentlich_text: string | null;
  /** Alle Saisons, neueste zuerst. */
  teams: MeinTeam[];
}

/**
 * „Leute einladen“ (GET /api/v1/teams/meine/{id}/teamlink): ein aktiver Teamlink des eigenen
 * Teams, nur Code und die Stufe der freien Plätze, nie die Zahl (sie wäre ein Live-Zähler der
 * Beitritte, Jura-Kurzprüfung 28.11.2026). Beide null: gerade kein Link offen.
 */
export interface OffenerTeamlink {
  code: string | null;
  /** „viele“: ab 10 frei; „wenige“: weniger. */
  plaetze: TeamlinkPlaetze | null;
}

export type TeamlinkPlaetze = 'viele' | 'wenige';

/**
 * Die eigenen Teams (Glossar „Team“): lesen, verlassen und die Einwilligung „Team
 * öffentlich am Namen zeigen“. Nur für die angemeldete Person selbst; fremde
 * Mitgliedschaften gibt keine Schnittstelle heraus, auch nicht für Admins.
 */
@Injectable({ providedIn: 'root' })
export class TeamsService {
  private readonly baseUrl = `${environment.baseUrl}/api/v1/teams`;

  constructor(private http: HttpClient) {}

  /** Ohne Schalter teams und ohne eigene Teams `teams: []`, `teams_aktiv: false` (200, nie 404); ``still``: Hintergrund-Abfrage (STILLE_ABFRAGE). */
  meine(still = false): Observable<MeineTeams> {
    return this.http.get<MeineTeams>(`${this.baseUrl}/meine`, { context: still ? stillerKontext() : undefined });
  }

  /** „Team verlassen“: löscht die eigene Mitgliedschaft sofort (Widerruf). */
  verlassen(id: string): Observable<unknown> {
    return this.http.delete(`${this.baseUrl}/meine/${encodeURIComponent(id)}`);
  }

  /** Der Hinweis nach einer Umbenennung ist gezeigt; der Server löscht ihn (immer 204). */
  umbenennungGesehen(id: string): Observable<unknown> {
    return this.http.post(`${this.baseUrl}/meine/${encodeURIComponent(id)}/umbenennung-gesehen`, null, {
      context: stillerKontext(),
    });
  }

  /** „Leute einladen“: ein offener Teamlink des eigenen Teams (404: keine eigene Mitgliedschaft). */
  teamlink(id: string): Observable<OffenerTeamlink> {
    return this.http.get<OffenerTeamlink>(`${this.baseUrl}/meine/${encodeURIComponent(id)}/teamlink`);
  }

  /** Antwort auf die Duell-Frage eines eigenen Teams (Zurücknehmen: ``teilnehmen`` false). */
  duell(id: string, teilnehmen: boolean, wortlaut: string): Observable<unknown> {
    return this.http.put(`${this.baseUrl}/meine/${encodeURIComponent(id)}/duell`, { teilnehmen, wortlaut });
  }

  /** Einwilligung geben (``zeigen`` true, mit der Kennung des gezeigten Wortlauts) oder zurücknehmen. */
  oeffentlich(zeigen: boolean, wortlaut: string): Observable<unknown> {
    return this.http.put(`${this.baseUrl}/oeffentlich`, { zeigen, wortlaut });
  }
}
