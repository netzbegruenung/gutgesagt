import { Injectable } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { Observable } from 'rxjs';
import {
  BilanzResponse,
  BilanzTageResponse,
  GepostetResponse,
  GetMetricsResponse,
  HaeppchenWiederkehrResponse,
  MusterHinweiseResponse,
  SuchenOhneTrefferResponse,
  TeamlinksResponse,
  EinstiegResponse,
  TageszahlenResponse,
  VorgaengeResponse,
  WochenzahlenResponse,
} from './dtos/metricsDtos';
import { environment } from '../../environments/environment';
import { stillerKontext } from '../shared/selbst-nachladen';

export interface MVPMetrics {
  timestamp: string;
  period_days: number;
  daily_active_users: number;
  searches_per_user: number;
  /** Neue sichtbare Kommentare der letzten 7 Tage (wie der Zuwachs auf der Startseite); null: nicht gezählt. */
  content_created_this_week: number | null;
  usage_counter_total: number;
  usage_counter_current_week: number;
  usage_counter_previous_week: number;
  usage_counter_trend: string;
  helpful_rate: number;
  helpful_like_count: number;
  helpful_dislike_count: number;
  helpful_total_votes: number;
}

@Injectable({
  providedIn: 'root'
})
export class MetricsService {
  private baseUrl = `${environment.baseUrl}/api/v1/metrics`;

  constructor(private http: HttpClient) { }

  /** ``still``: Hintergrund-Abfrage, frisch statt aus dem Cache (STILLE_ABFRAGE). */
  getMetrics(still = false): Observable<GetMetricsResponse> {
    return this.http.get<GetMetricsResponse>(`${this.baseUrl}/getMetrics`, {
      context: still ? stillerKontext() : undefined,
    });
  }

  /** ``still``: Hintergrund-Abfrage, frisch statt aus dem Cache, ohne Umleitung bei 401 (STILLE_ABFRAGE). */
  getMVPDashboard(still = false): Observable<MVPMetrics> {
    return this.http.get<MVPMetrics>(`${this.baseUrl}/mvp-dashboard`, { context: still ? stillerKontext() : undefined });
  }

  getBilanz(wochen: number, still = false): Observable<BilanzResponse> {
    return this.http.get<BilanzResponse>(`${this.baseUrl}/bilanz`, {
      params: { wochen },
      context: still ? stillerKontext() : undefined,
    });
  }

  /** Die Bilanz je UTC-Tag, heute zuerst. */
  getBilanzTage(tage: number, still = false): Observable<BilanzTageResponse> {
    return this.http.get<BilanzTageResponse>(`${this.baseUrl}/bilanz/tage`, {
      params: { tage },
      context: still ? stillerKontext() : undefined,
    });
  }

  /** Der Nordstern je Kalenderwoche (#643), derselbe Zeitraum wie die Bilanz. */
  getGepostet(wochen: number, still = false): Observable<GepostetResponse> {
    return this.http.get<GepostetResponse>(`${this.baseUrl}/gepostet`, {
      params: { wochen },
      context: still ? stillerKontext() : undefined,
    });
  }

  /**
   * Ohne ``auswahl`` der Standard-Zeitraum des Backends; die Antwort nennt ihn.
   * ``nurOeffentliche``: nur, was auch Nicht-Admins sehen (Vormoderation), fürs Dashboard.
   */
  getSuchenOhneTreffer(
    still = false,
    auswahl?: { wochen: number; nurOeffentliche: boolean },
  ): Observable<SuchenOhneTrefferResponse> {
    return this.http.get<SuchenOhneTrefferResponse>(`${this.baseUrl}/suchen-ohne-treffer`, {
      params: auswahl ? { wochen: auswahl.wochen, nur_oeffentliche: auswahl.nurOeffentliche } : undefined,
      context: still ? stillerKontext() : undefined,
    });
  }

  /** Dashboard: je Einladung Einlösungen, Plätze und Eintritte je Tag (nur Anzahl). */
  getTeamlinks(tage: number, still = false): Observable<TeamlinksResponse> {
    return this.http.get<TeamlinksResponse>(`${this.baseUrl}/teamlinks`, {
      params: { tage },
      context: still ? stillerKontext() : undefined,
    });
  }

  /**
   * Dashboard: verschiedene Konten je Woche beim Häppchen-Üben und wie viele mehrfach. Der
   * Zeitraum steht fest auf dem Server (sechs Wochen, Jura 12.12.2026).
   */
  getHaeppchenWiederkehr(still = false): Observable<HaeppchenWiederkehrResponse> {
    return this.http.get<HaeppchenWiederkehrResponse>(`${this.baseUrl}/haeppchen-wiederkehr`, {
      context: still ? stillerKontext() : undefined,
    });
  }

  /** Neue Beiträge, Einwürfe, Sätze und geübte Häppchen je Woche (nur Zahlen). */
  getWochenzahlen(still = false, wochen = 8): Observable<WochenzahlenResponse> {
    return this.http.get<WochenzahlenResponse>(`${this.baseUrl}/wochenzahlen?wochen=${wochen}`, {
      context: still ? stillerKontext() : undefined,
    });
  }

  /** Neue Beiträge, Einwürfe und Sätze je Tag (nur Zahlen). */
  getTageszahlen(tage: number, still = false): Observable<TageszahlenResponse> {
    return this.http.get<TageszahlenResponse>(`${this.baseUrl}/wochenzahlen/tage?tage=${tage}`, {
      context: still ? stillerKontext() : undefined,
    });
  }

  /** Angefangen und abgeschlossen je Vorgang und Tag (nur Zahlen). */
  getVorgaenge(tage: number, still = false): Observable<VorgaengeResponse> {
    return this.http.get<VorgaengeResponse>(`${this.baseUrl}/vorgaenge?tage=${tage}`, {
      context: still ? stillerKontext() : undefined,
    });
  }

  /** Wie weit neue Konten kommen (gerundete Summen). */
  getEinstieg(still = false): Observable<EinstiegResponse> {
    return this.http.get<EinstiegResponse>(`${this.baseUrl}/einstieg`, {
      context: still ? stillerKontext() : undefined,
    });
  }

  getMusterHinweise(still = false): Observable<MusterHinweiseResponse> {
    return this.http.get<MusterHinweiseResponse>(`${this.baseUrl}/muster-hinweise`, {
      context: still ? stillerKontext() : undefined,
    });
  }
}
