import { Injectable } from '@angular/core';
import { HttpClient, HttpParams } from '@angular/common/http';
import { Observable } from 'rxjs';
import { environment } from '../../../environments/environment';
import { stillerKontext } from '../selbst-nachladen';

// Grenzen wie im Backend (services/feedback_service.py: TEXT_MAX, KONTAKT_MAX,
// AUFBEWAHRUNG_TAGE). Das Formular nennt die Frist, bevor gesendet wird.
export const FEEDBACK_TEXT_MAX = 2000;
export const FEEDBACK_KONTAKT_MAX = 200;
export const FEEDBACK_AUFBEWAHRUNG_TAGE = 180;

/**
 * Kategorie des Knopfs „Was hat dich gestört?“ für die Startphase (Basisfunktion mit
 * Not-Aus feedback_gestoert): nur Freitext, kein Kontakt, gelöscht am Tag aus
 * domain/feedback_gestoert.py (GESTOERT_GELOESCHT_AB).
 */
export const FEEDBACK_GESTOERT = 'gestoert';
export type FeedbackKategorie = typeof FEEDBACK_GESTOERT;
export const FEEDBACK_GESTOERT_SCHALTER = 'feedback_gestoert';
export const FEEDBACK_GESTOERT_GELOESCHT_AM = '31.12.2026';
/**
 * Ab diesem Zeitpunkt (UTC-Tag 31.12.2026, wie GESTOERT_GELOESCHT_AB in
 * domain/feedback_gestoert.py) zeigt die App den Knopf nicht mehr, auch wenn ein älterer
 * Stand von GET /api/v1/funktionen ihn noch als an meldet.
 */
export const FEEDBACK_GESTOERT_ENDE_MS = Date.UTC(2026, 11, 31);

/** Ob die Startphase des Knopfs „Was hat dich gestört?“ zu diesem Zeitpunkt noch läuft. */
export function gestoertOffen(jetzt: number): boolean {
  return jetzt < FEEDBACK_GESTOERT_ENDE_MS;
}

/**
 * Kategorie von „Hinweis geben“ an einer Karte, Auswahl „Fehler oder Idee zur Verbesserung“
 * (16.12.2026): Freitext zu einem Inhalt, nie mit Kontakt; Frist wie jedes Feedback.
 */
export const FEEDBACK_HINWEIS = 'hinweis';

/** Feedback, wie Admins es im Admin-Dashboard sehen. */
export interface FeedbackEintrag {
  id: string;
  text: string;
  kontakt: string | null;
  /** ISO-Datum (JJJJ-MM-TT), nur der Tag. */
  eingegangen_am: string;
  /** Von einem Admin als erledigt markiert (#425); die Frist gilt trotzdem. */
  erledigt: boolean;
  /** null: Knopf „Feedback“; „gestoert“: Knopf „Was hat dich gestört?“; „hinweis“: „Hinweis geben“. */
  kategorie?: FeedbackKategorie | typeof FEEDBACK_HINWEIS | null;
  /** Nur bei „hinweis“: der Inhalt, um den es geht. */
  inhalt_id?: string | null;
  inhalt_typ?: string | null;
}

export interface FeedbackListe {
  aufbewahrung_tage: number;
  eintraege: FeedbackEintrag[];
}

/**
 * Feedback an das Team (#343). Senden darf jede Person, auch ohne Anmeldung;
 * die Liste sehen, als erledigt markieren und einzeln löschen nur Admins (#425).
 * Gespeichert wird nur Text, Kontakt und Tag, dazu der Merker „erledigt“.
 */
@Injectable({ providedIn: 'root' })
export class FeedbackService {
  private baseUrl = `${environment.baseUrl}/api/v1/feedback`;

  constructor(private http: HttpClient) {}

  /** Mit Kategorie „gestoert“ geht nie ein Kontakt mit (der Dienst wiese ihn ab). */
  senden(text: string, kontakt: string | null, kategorie?: FeedbackKategorie): Observable<unknown> {
    const body = kategorie ? { text, kontakt: null, kategorie } : { text, kontakt };
    return this.http.post(`${this.baseUrl}/senden`, body);
  }

  /** „Hinweis geben“ → „Fehler oder Idee“: Freitext zu einem Inhalt, ohne Kontakt. */
  hinweisSenden(text: string, inhaltId: string, inhaltTyp: string): Observable<unknown> {
    return this.http.post(`${this.baseUrl}/senden`, {
      text,
      kategorie: FEEDBACK_HINWEIS,
      inhalt_id: inhaltId,
      inhalt_typ: inhaltTyp,
    });
  }

  /** Nur das offene (erledigt = false) oder nur das erledigte Feedback. */
  liste(erledigt: boolean, still = false): Observable<FeedbackListe> {
    const params = new HttpParams().set('erledigt', String(erledigt));
    return this.http.get<FeedbackListe>(this.baseUrl, { params, context: still ? stillerKontext() : undefined });
  }

  erledigtSetzen(id: string, erledigt: boolean): Observable<FeedbackEintrag> {
    return this.http.patch<FeedbackEintrag>(`${this.baseUrl}/${encodeURIComponent(id)}`, { erledigt });
  }

  loeschen(id: string): Observable<void> {
    return this.http.delete<void>(`${this.baseUrl}/${encodeURIComponent(id)}`);
  }
}
