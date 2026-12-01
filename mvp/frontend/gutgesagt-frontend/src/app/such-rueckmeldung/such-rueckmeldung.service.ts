import { Injectable } from '@angular/core';
import { HttpClient, HttpParams } from '@angular/common/http';
import { Observable } from 'rxjs';
import { environment } from '../../environments/environment';
import { stillerKontext } from '../shared/selbst-nachladen';

/**
 * Suchrückmeldung (GLOSSARY.md): „Passt nicht zu meiner Suche“ an einem Treffer oder
 * „Nichts Passendes dabei“ unter allen. Senden darf jede Person, auch ohne Konto; die
 * Liste „Unpassende Treffer“ sehen, erledigen und löschen nur Admins. Grenzen wie im
 * Backend (services/suche_rueckmeldung_service.py).
 */
export const SUCH_RUECKMELDUNG_SUCHTEXT_MAX = 500;
export const SUCH_RUECKMELDUNG_FREITEXT_MAX = 300;
export const SUCH_RUECKMELDUNG_TREFFER_MAX = 100;
export const SUCH_RUECKMELDUNG_AUFBEWAHRUNG_TAGE = 90;
/** Basisfunktion mit Not-Aus (services/schalter_service.py NOTAUS), gemeldet von GET /api/v1/funktionen. */
export const SUCH_RUECKMELDUNG_SCHALTER = 'suche_rueckmeldung';

/** „beste“: offen auf der Seite; „weniger“: unter „Weitere, weniger passende Treffer“. */
export type TrefferGruppe = 'beste' | 'weniger';

export interface GezeigterTreffer {
  beitrag_id: string;
  gruppe: TrefferGruppe;
  /** Rohscore der Suche; null, wenn die Seite keinen kennt. */
  score: number | null;
}

/** Was die Ergebnisseite beim Antippen weiß; die Person ergänzt nur den Freitext. */
export interface SuchRueckmeldungKontext {
  suchtext: string;
  aussage_id: string | null;
  aussage_text: string | null;
  themenfilter: string | null;
  gezeigte_treffer: GezeigterTreffer[];
  /** Beitrags-ID des markierten Treffers; null: „Nichts Passendes dabei“. */
  markierter_treffer: string | null;
}

export interface SuchRueckmeldung extends SuchRueckmeldungKontext {
  freitext: string | null;
}

export interface SuchRueckmeldungEintrag extends SuchRueckmeldung {
  id: string;
  /** ISO-Datum (JJJJ-MM-TT), nur der Tag. */
  eingegangen_am: string;
  erledigt: boolean;
}

export interface SuchRueckmeldungListe {
  aufbewahrung_tage: number;
  eintraege: SuchRueckmeldungEintrag[];
}

/** Eine Karte, wie die Ergebnisseite sie zeigt: Beitrags-ID und Gruppe. */
export interface GezeigteKarte {
  id: string;
  gruppe: TrefferGruppe;
}

/**
 * Die gezeigten Treffer in der Reihenfolge der Seite, jeder einmal, mit Rohscore aus
 * `scoreZu`; höchstens SUCH_RUECKMELDUNG_TREFFER_MAX.
 */
export function gezeigteTreffer(
  karten: readonly GezeigteKarte[],
  scoreZu: (id: string) => number | null | undefined,
): GezeigterTreffer[] {
  const gesehen = new Set<string>();
  const liste: GezeigterTreffer[] = [];
  for (const karte of karten) {
    if (!karte.id || gesehen.has(karte.id)) {
      continue;
    }
    gesehen.add(karte.id);
    const score = scoreZu(karte.id);
    liste.push({ beitrag_id: karte.id, gruppe: karte.gruppe, score: typeof score === 'number' ? score : null });
    if (liste.length >= SUCH_RUECKMELDUNG_TREFFER_MAX) {
      break;
    }
  }
  return liste;
}

@Injectable({ providedIn: 'root' })
export class SuchRueckmeldungService {
  private baseUrl = `${environment.baseUrl}/api/v1/suchrueckmeldung`;

  constructor(private http: HttpClient) {}

  /** Der Suchtext geht höchstens mit SUCH_RUECKMELDUNG_SUCHTEXT_MAX Zeichen mit (Jura 30.11.). */
  senden(rueckmeldung: SuchRueckmeldung): Observable<unknown> {
    return this.http.post(`${this.baseUrl}/senden`, {
      ...rueckmeldung,
      suchtext: rueckmeldung.suchtext.trim().slice(0, SUCH_RUECKMELDUNG_SUCHTEXT_MAX),
    });
  }

  /** Nur offene (erledigt = false) oder nur erledigte. */
  liste(erledigt: boolean, still = false): Observable<SuchRueckmeldungListe> {
    const params = new HttpParams().set('erledigt', String(erledigt));
    return this.http.get<SuchRueckmeldungListe>(this.baseUrl, { params, context: still ? stillerKontext() : undefined });
  }

  erledigtSetzen(id: string, erledigt: boolean): Observable<SuchRueckmeldungEintrag> {
    return this.http.patch<SuchRueckmeldungEintrag>(`${this.baseUrl}/${encodeURIComponent(id)}`, { erledigt });
  }

  loeschen(id: string): Observable<void> {
    return this.http.delete<void>(`${this.baseUrl}/${encodeURIComponent(id)}`);
  }
}
