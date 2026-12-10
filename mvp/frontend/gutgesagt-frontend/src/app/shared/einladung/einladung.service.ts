import { Injectable } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { Observable, map } from 'rxjs';
import { environment } from '../../../environments/environment';
import { stillerKontext } from '../selbst-nachladen';
import { BeitretenAntwort, PruefenAntwort, TeamAntwort } from './team-einladung';
import { TeamArt, TeamMotivEintrag, TeamMotivKategorie } from '../teams/teams';

// Grenzen wie im Backend (services/einladung_service.py).
export const EINLADUNG_NOTIZ_MAX = 200;
export const EINLADUNG_EINLOESUNGEN_MAX = 1000;
/** GUELTIG_TAGE_MAX: so viele Tage nach dem Anlegen gilt eine Einladung höchstens. */
export const EINLADUNG_GUELTIG_TAGE_MAX = 366;
// Wie NAME_MAX und NAME_VERBOTEN in api/v1/einladungen.py: was das Benutzerprofil von
// Keycloak bei Vor- und Nachnamen ablehnt, dazu "@" (kein Anzeigename in der BFF).
export const EINLADUNG_NAME_MAX = 100;
// eslint-disable-next-line no-control-regex
const NAME_VERBOTEN = /[<>&"\v$%!#?§;*~/\\|^=[\]{}()@\x00-\x1f\x7f]/;

/** Ob Keycloak den Namen nimmt; leer zählt nicht als gültig. */
export function nameGueltig(name: string): boolean {
  const n = name.trim();
  return n.length > 0 && n.length <= EINLADUNG_NAME_MAX && !NAME_VERBOTEN.test(n);
}

export type EinladungZustand = 'aktiv' | 'abgeschaltet' | 'abgelaufen' | 'aufgebraucht';

/** Eine Einladung, wie Admins sie im Admin-Dashboard sehen. */
export interface Einladung {
  id: string;
  code: string;
  notiz: string;
  erlaubte_einloesungen: number;
  einloesungen: number;
  /** ISO-Datum (JJJJ-MM-TT), der letzte Tag, an dem sie gilt. */
  gueltig_bis: string;
  abgeschaltet: boolean;
  angelegt_am: string;
  zustand: EinladungZustand;
  /** Team an der Einladung, nur mit Schalter teams; ``mitglieder`` ist nur eine Zahl, nie wer. */
  team?: EinladungTeam | null;
}

export interface EinladungTeam {
  name: string;
  motiv: string | null;
  /** Name des Motivs für Alt-Text und Beschriftung; ältere Server schicken keinen. */
  motiv_name?: string | null;
  saison: string;
  /** Teamart; ältere Server schicken keine, dann gilt „anlass“. */
  art?: TeamArt;
  /** Bei „gruppe“: Tag der schriftlichen Zustimmung der Gruppenleitung (JJJJ-MM-TT), nur für Admins. */
  zustimmung_am?: string | null;
  mitglieder: number;
  /** Duell der Woche: Häkchen „nicht ins Duell“ (Widerspruch der Gruppenleitung); ältere Server schicken keins. */
  nicht_im_duell?: boolean;
  /** Tag, an dem die einmalige Info zum Duell an die Gruppenleitung verschickt ist (JJJJ-MM-TT). */
  duell_info_am?: string | null;
}

/**
 * Team für eine neue Einladung (POST). Bei „gruppe“ gehört ``team_zustimmung_am`` dazu; ohne
 * Datum geht es nur abgeschaltet (vorbereiten). Bei „anlass“ geht kein Datum mit.
 */
export interface EinladungTeamFelder {
  team_name: string;
  team_motiv: string;
  team_saison: string;
  team_art: TeamArt;
  team_zustimmung_am?: string;
}

export interface EinladungListe {
  einloesen_eingerichtet: boolean;
  einladungen: Einladung[];
  /** Schalter teams wirkt: nur dann der Block „Team (optional)“ im Formular. */
  teams_aktiv?: boolean;
  /** Aktuelle Saison der Teams (laufende Saison, vor der ersten die Admin-Einstellung). */
  aktuelle_saison?: string | null;
  /** Vorschlag für die Saison neuer Teamlinks: laufende oder nächste angelegte Saison, sonst die aktuelle. */
  saison_vorschlag?: string | null;
  /** Die feste Emoji-Liste (domain/team_emoji.py) mit deutschem Namen, Kategorie und Stichworten. */
  motive?: TeamMotivEintrag[];
  motiv_kategorien?: TeamMotivKategorie[];
  /** Hinweis zum Teamnamen fürs Formular. */
  teamname_hinweis?: string | null;
  /** Satz zum Duell der Woche für die Zustimmungsmail und die einmalige Info an die Gruppenleitung. */
  duell_gruppen_satz?: string | null;
}

/** Duell der Woche je Team (nur Admins): fehlt ein Feld, bleibt es. */
export interface TeamDuellEinstellen {
  saison: string;
  name: string;
  nicht_im_duell?: boolean;
  /** Tag, an dem die Info an die Gruppenleitung verschickt ist (JJJJ-MM-TT), nicht in der Zukunft. */
  info_am?: string;
}

export interface TeamDuellEinstellung {
  name: string;
  saison: string;
  nicht_im_duell: boolean;
  duell_info_am: string | null;
}

/** Der Link, den ein Admin weitergibt. Der Code steht hinter #, damit er in keinem Server-Log landet. */
export function einladungslink(code: string, origin = window.location.origin): string {
  return `${origin}/einladung#${code}`;
}

/** Was sich an einer Einladung nachträglich ändern lässt, außer An/Aus und Team. */
export interface EinladungGrenzen {
  erlaubte_einloesungen?: number;
  /** JJJJ-MM-TT, Tag nach UTC */
  gueltig_bis?: string;
  /** Jetzt beenden: letzter Tag gestern nach der Uhr des Servers; nicht zusammen mit gueltig_bis. */
  beenden?: true;
  /** Tag der Zustimmung an einem vorbereiteten Team nach Gruppe nachtragen (JJJJ-MM-TT), nur wenn noch keiner steht. */
  team_zustimmung_nachtragen?: string;
}

/**
 * „Team umbenennen“ (nur Admins): das Team ``alter_name`` in ``saison`` heißt danach
 * ``neuer_name`` mit der Teamart ``art``. Bei „gruppe“ ist ``zustimmung_am`` Pflicht
 * (Tag der schriftlichen Zustimmung, höchstens heute), bei „anlass“ geht kein Datum mit.
 */
export interface TeamUmbenennen {
  saison: string;
  alter_name: string;
  neuer_name: string;
  art: TeamArt;
  zustimmung_am?: string;
  /** Gruppe → Gruppe: „gleiche Gruppe, nur Schreibweise“ (Pflicht, prüft auch der Server). */
  nur_schreibweise?: boolean;
}

/** Antwort auf „Team umbenennen“: nur die Zahl der Mitglieder, die mitgingen, nie wer. */
export interface TeamUmbenannt {
  name: string;
  saison: string;
  art: TeamArt;
  zustimmung_am: string | null;
  mitglieder: number;
}

/**
 * Einladungen (#429). Verwalten duerfen nur Admins; pruefen und einloesen jede Person
 * mit dem Link, ohne Anmeldung.
 */
@Injectable({ providedIn: 'root' })
export class EinladungService {
  private baseUrl = `${environment.baseUrl}/api/v1/einladungen`;

  constructor(private http: HttpClient) {}

  /** ``still``: Hintergrund-Abfrage (STILLE_ABFRAGE). */
  liste(still = false): Observable<EinladungListe> {
    return this.http.get<EinladungListe>(this.baseUrl, { context: still ? stillerKontext() : undefined });
  }

  /** ``team``: optional; ohne Schalter teams ignoriert der Server die Teamfelder. */
  anlegen(
    notiz: string,
    erlaubteEinloesungen: number,
    gueltigBis: string,
    team?: EinladungTeamFelder,
    abgeschaltet = false,
  ): Observable<Einladung> {
    return this.http.post<Einladung>(this.baseUrl, {
      notiz,
      erlaubte_einloesungen: erlaubteEinloesungen,
      gueltig_bis: gueltigBis,
      ...(team ?? {}),
      // Vorbereiten: abgeschaltet anlegen, später einschalten
      ...(abgeschaltet ? { abgeschaltet: true } : {}),
    });
  }

  schalten(id: string, abgeschaltet: boolean): Observable<Einladung> {
    return this.http.patch<Einladung>(`${this.baseUrl}/${id}`, { abgeschaltet });
  }

  /** Löscht eine nie eingelöste Einladung (409, sobald eingelöst). */
  loeschen(id: string): Observable<void> {
    return this.http.delete<void>(`${this.baseUrl}/${id}`);
  }

  /**
   * Erlaubte Einlösungen und/oder letzten Tag nachträglich ändern; nur was mitgeht, ändert sich.
   * Grenzen prüft der Server (422 mit Text): nicht unter die schon eingelösten, der letzte Tag
   * nicht vor gestern (gestern beendet die Einladung) und höchstens ein Jahr ab dem Anlegen.
   */

  aendern(id: string, aenderung: EinladungGrenzen): Observable<Einladung> {
    return this.http.patch<Einladung>(`${this.baseUrl}/${id}`, aenderung);
  }

  /**
   * Ein Team umbenennen, an allen Teamlinks und Mitgliedschaften zugleich; Nummern bleiben.
   * 409 mit Text: den Namen gibt es in der Saison schon; 422 mit Text: ungültig oder unverändert.
   */
  teamUmbenennen(anfrage: TeamUmbenennen): Observable<TeamUmbenannt> {
    return this.http.post<TeamUmbenannt>(`${this.baseUrl}/teams/umbenennen`, anfrage);
  }

  /** „Nicht ins Duell“ setzen oder den Tag der Info vermerken; gilt für das ganze Team der Saison. */
  teamDuellEinstellen(anfrage: TeamDuellEinstellen): Observable<TeamDuellEinstellung> {
    return this.http.put<TeamDuellEinstellung>(`${this.baseUrl}/teams/duell`, anfrage);
  }

  /** Ob die Einladung gilt und, bei wirksamem Schalter teams, ihr Team (sonst null). */
  pruefen(code: string): Observable<PruefenAntwort> {
    return this.http
      .post<Partial<PruefenAntwort>>(`${this.baseUrl}/pruefen`, { code })
      .pipe(map((antwort) => ({ einloesbar: antwort?.einloesbar === true, team: antwort?.team ?? null })));
  }

  /** ``team``: nur bei einer Einladung mit Team; ohne bleibt der Aufruf wie vor den Teams. */
  einloesen(code: string, email: string, vorname: string, nachname: string, team?: TeamAntwort): Observable<unknown> {
    const oeffentlich = !!team?.einwilligung && team.oeffentlich && !!team.oeffentlichKennung;
    const teamfelder = team
      ? {
          team_einwilligung: team.einwilligung,
          team_oeffentlich: oeffentlich,
          ...(team.einwilligung ? { team_einwilligung_kennung: team.einwilligungKennung } : {}),
          ...(oeffentlich ? { team_oeffentlich_kennung: team.oeffentlichKennung } : {}),
        }
      : {};
    return this.http.post(`${this.baseUrl}/einloesen`, { code, email, vorname, nachname, ...teamfelder });
  }

  /** Angemeldet dem Team der Einladung beitreten, nach dem Knopf „Ja, speichert …“. */
  beitreten(code: string, team: TeamAntwort): Observable<BeitretenAntwort> {
    const oeffentlich = team.oeffentlich && !!team.oeffentlichKennung;
    return this.http.post<BeitretenAntwort>(`${this.baseUrl}/beitreten`, {
      code,
      einwilligung: true,
      einwilligung_kennung: team.einwilligungKennung,
      oeffentlich,
      ...(oeffentlich ? { oeffentlich_kennung: team.oeffentlichKennung } : {}),
    });
  }
}
