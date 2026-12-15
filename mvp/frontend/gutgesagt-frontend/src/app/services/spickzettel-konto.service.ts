import { HttpClient } from '@angular/common/http';
import { Injectable, inject, signal } from '@angular/core';
import { takeUntilDestroyed, toSignal } from '@angular/core/rxjs-interop';
import { Observable, of } from 'rxjs';
import { catchError, map } from 'rxjs/operators';

import { environment } from '../../environments/environment';
import { stillerKontext } from '../shared/selbst-nachladen';
import { Art9EinwilligungZustand } from './art9-einwilligung-zustand';
import { FunktionenService } from './funktionen.service';
import type { HaeppchenArt } from './haeppchen.service';

/** Schalter des Spickzettels im Konto (services/schalter_service.py, Jura 10.12.2026). */
export const SPICKZETTEL_KONTO_SCHALTER = 'spickzettel_konto';
export const SPICKZETTEL_KONTO_URL = `${environment.baseUrl}/api/v1/spickzettel`;
export const SPICKZETTEL_DATENSCHUTZ_URL = `${SPICKZETTEL_KONTO_URL}/datenschutz`;

/** Ein Häppchen, aus dem eine Regel stammt: Woche (ihr Montag) und Art. */
export interface HaeppchenVerweis {
  woche: string;
  art: HaeppchenArt;
}

/** Ein Eintrag im Konto, wie GET /api/v1/spickzettel ihn liefert (Regel und Antwort aus dem Häppchen). */
export interface KontoEintrag extends HaeppchenVerweis {
  tag: string;
  regel: string;
  antwort: string;
  masche?: string | null;
  masche_motiv?: string | null;
}

interface KontoAntwort {
  aktiv?: boolean;
  eintraege: KontoEintrag[];
}

/**
 * Spickzettel im Konto (Jura 10.12.2026, dieselbe Linie wie die geübten Häppchen): Mit
 * Art.-9-Einwilligung kommt eine Regel aus einem geschafften Häppchen auch ins Konto; ohne
 * sie bleibt der Spickzettel wie bisher nur im Browser (HaeppchenGeraet). Kein eigener Knopf
 * dafür; das Spielgefühl „Aus“ ändert nichts, der Spickzettel ist Lernhilfe. Ohne
 * Einwilligung fragt der Dienst nicht, sonst käme der Hinweis zur Einwilligung ungefragt.
 *
 * „Nein“ bei der Übernahme gilt bis zum Neuladen der App und speichert nichts; die Regeln
 * bleiben im Browser, bis zum Abmelden.
 */
@Injectable({ providedIn: 'root' })
export class SpickzettelKontoService {
  // Optional: Ohne HttpClient (Komponenten-Tests ohne Backend) gibt es kein Konto.
  private readonly http = inject(HttpClient, { optional: true });
  private readonly funktionen = inject(FunktionenService);
  private readonly zustand = inject(Art9EinwilligungZustand);
  private readonly einwilligung = toSignal(this.zustand.zustand$, { initialValue: 'unbekannt' });
  private readonly abgelehnt = signal(false);

  constructor() {
    // Andere Person oder Widerruf: ein früheres „Nein“ gilt nicht weiter
    this.zustand.zustand$.pipe(takeUntilDestroyed()).subscribe(() => this.abgelehnt.set(false));
  }

  /** Ob der Schalter an ist (dann gibt es „Entfernen“ im Reiter, auch ohne Einwilligung). */
  schalterAn(): boolean {
    return this.funktionen.an(SPICKZETTEL_KONTO_SCHALTER)() === true;
  }

  /** Schalter an und eingewilligt: Der Spickzettel steht (auch) im Konto. */
  bereit(): boolean {
    return !!this.http && this.funktionen.an(SPICKZETTEL_KONTO_SCHALTER)() === true && this.einwilligung() === 'eingewilligt';
  }

  /** Ob die Person die Übernahme in dieser Sitzung mit „Nein“ abgelehnt hat. */
  uebernahmeAbgelehnt(): boolean {
    return this.abgelehnt();
  }

  ablehnen(): void {
    this.abgelehnt.set(true);
  }

  /** Die Einträge im Konto, zuletzt hineingekommen zuerst; ohne Konto oder bei Fehler leer. */
  laden(): Observable<KontoEintrag[]> {
    if (!this.http || !this.bereit()) {
      return of([]);
    }
    return this.http.get<KontoAntwort>(SPICKZETTEL_KONTO_URL, { context: stillerKontext() }).pipe(
      map((a) => (a?.aktiv === false ? [] : (a?.eintraege ?? []))),
      catchError(() => of([])),
    );
  }

  /** Nach einem geschafften Häppchen: die Regel auch ins Konto, still; Fehler ändern nichts am Browser. */
  merken(woche: string, art: HaeppchenArt): void {
    if (!this.http || !this.bereit()) {
      return;
    }
    this.http
      .put(`${SPICKZETTEL_KONTO_URL}/${woche}/${art}`, null, { context: stillerKontext() })
      .pipe(catchError(() => of(null)))
      .subscribe();
  }

  /** Regeln aus dem Browser mit einem Klick ins Konto; gibt zurück, wie viele es dort jetzt gibt. */
  uebernehmen(haeppchen: HaeppchenVerweis[]): Observable<number> {
    if (!this.http || !this.bereit() || !haeppchen.length) {
      return of(0);
    }
    return this.http
      .post<{ uebernommen: number }>(`${SPICKZETTEL_KONTO_URL}/uebernahme`, { haeppchen })
      .pipe(map((a) => a?.uebernommen ?? 0));
  }

  /** „Entfernen“ im Konto; geht auch ohne Einwilligung und Schalter (Zurücknehmen bleibt offen). */
  entfernen(h: HaeppchenVerweis): Observable<unknown> {
    if (!this.http) {
      return of(null);
    }
    return this.http.delete(`${SPICKZETTEL_KONTO_URL}/${h.woche}/${h.art}`);
  }
}
