import { HttpClient } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { Observable } from 'rxjs';

import { environment } from '../../environments/environment';
import { CONSENT_HINWEIS, mitCc0Wortlaut } from '../shared/consent-hinweis';
import { HaeppchenArt, HaeppchenInhalt } from './haeppchen.service';

/** Schalter „Übungen einreichen“ (services/schalter_service.py). */
export const UEBUNG_EINREICHEN_SCHALTER = 'uebung_einreichen';
export const UEBUNG_EINREICHEN_URL = `${environment.baseUrl}/api/v1/uebung-einreichen`;
export const REDAKTION_UEBUNGEN_URL = `${environment.baseUrl}/api/v1/redaktion/uebungen`;

export type EinreichungStatus = 'offen' | 'freigegeben' | 'erschienen' | 'abgelehnt';

export interface Einreichung {
  id: string;
  art: HaeppchenArt;
  inhalt: HaeppchenInhalt;
  status: EinreichungStatus;
  /** Text des Ablehngrunds. */
  grund: string | null;
  vorgezogen: boolean;
  /** Montag der Woche, in der sie erschienen ist. */
  woche: string | null;
  eigene: boolean;
}

export interface EigeneEinreichungen {
  aktiv: boolean;
  einreichungen: Einreichung[];
}

export type RedaktionListe = 'offen' | 'schlange' | 'erschienen';

export interface RedaktionListen {
  offen: Einreichung[];
  schlange: Einreichung[];
  erschienen: Einreichung[];
  /** Je Liste, wie viele es gibt; geladen sind zuerst höchstens 100. */
  gesamt: Record<RedaktionListe, number>;
  /** Schlüssel → Text der Ablehngründe. */
  gruende: Record<string, string>;
}

export type RedaktionSchritt = 'freigabe' | 'ablehnung' | 'vorziehen' | 'zurueckziehen';

/** Übungen einreichen (alle Konten) und freigeben (Redaktion). */
@Injectable({ providedIn: 'root' })
export class UebungEinreichenService {
  private readonly http = inject(HttpClient);

  eigene(): Observable<EigeneEinreichungen> {
    return this.http.get<EigeneEinreichungen>(UEBUNG_EINREICHEN_URL);
  }

  einreichen(art: HaeppchenArt, inhalt: HaeppchenInhalt): Observable<EigeneEinreichungen> {
    return this.http.post<EigeneEinreichungen>(UEBUNG_EINREICHEN_URL, mitCc0Wortlaut({ art, inhalt }, CONSENT_HINWEIS));
  }

  zuruecknehmen(id: string): Observable<EigeneEinreichungen> {
    return this.http.delete<EigeneEinreichungen>(`${UEBUNG_EINREICHEN_URL}/${encodeURIComponent(id)}`);
  }

  listen(): Observable<RedaktionListen> {
    return this.http.get<RedaktionListen>(REDAKTION_UEBUNGEN_URL);
  }

  /** Die nächsten einer Liste, die ersten `ab` übersprungen. */
  weitere(liste: RedaktionListe, ab: number): Observable<Einreichung[]> {
    return this.http.get<Einreichung[]>(`${REDAKTION_UEBUNGEN_URL}/weitere/${liste}`, { params: { ab } });
  }

  entscheiden(id: string, schritt: RedaktionSchritt, grund?: string): Observable<RedaktionListen> {
    return this.http.post<RedaktionListen>(
      `${REDAKTION_UEBUNGEN_URL}/${encodeURIComponent(id)}/${schritt}`,
      grund ? { grund } : null,
    );
  }
}
