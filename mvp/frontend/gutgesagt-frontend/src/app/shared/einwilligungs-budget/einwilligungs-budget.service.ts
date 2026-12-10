import { HttpClient } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { Observable, Subject, of } from 'rxjs';
import { catchError, map, timeout } from 'rxjs/operators';

import { environment } from '../../../environments/environment';
import { LoggingService } from '../../services/logging.service';
import {
  BudgetLage,
  lobNochFrisch,
  EinwilligungsFrage,
  EinwilligungsMoment,
  frageErlaubt,
  punkteFrageFaellig,
} from './einwilligungs-budget';

/** So lange wartet moment() auf den Server, dann gilt: Schalter aus. */
export const MOMENT_WARTEN_MS = 3000;

/**
 * Hält das Einwilligungs-Budget eines Besuchs (einwilligungs-budget.ts): was in diesem
 * Laden der App schon gefragt wurde und ob seitdem ein Gewinn kam. Alles nur im
 * Arbeitsspeicher; ein Neuladen beginnt einen neuen Besuch.
 */
@Injectable({ providedIn: 'root' })
export class EinwilligungsBudgetService {
  private readonly http = inject(HttpClient, { optional: true });
  private readonly logger = inject(LoggingService, { optional: true });
  private readonly gezeigtImBesuch = new Set<EinwilligungsFrage>();
  private gewinnUm: number | null = null;
  private readonly gewinne = new Subject<void>();
  /** Meldet jeden Gewinn mit Lob, damit eine offene Frage zurücktritt. */
  readonly gewinn$ = this.gewinne.asObservable();
  /** Für Tests ersetzbar. */
  jetzt: () => number = () => Date.now();
  /**
   * true erst, wenn der Endpunkt selbst den Schalter sicher als aus gemeldet hat:
   * `aktiv: false` (oder, bei einem älteren Backend, ein 404). Bei einem Fehler oder ohne
   * Antwort bleibt es false: Dann ist unklar, ob der Schalter an ist, und wer schon
   * geantwortet hat, wird nicht noch einmal eingeladen (#788, Jura 25.11.). Bewusst nicht
   * aus GET /api/v1/funktionen: Dessen Stand kann bis zu fünf Minuten alt sein, und ein
   * alter Stand ist kein sicheres „aus“.
   */
  schalterAus = false;

  /**
   * Die Fakten vom Server; null ohne Schalter oder bei einem Fehler. Dann fragt die App
   * wie bisher. Ohne Schalter antwortet der Endpunkt 200 mit `aktiv: false`, nie 404
   * (Gateway-fail2ban, docs/ARCHITECTURE.md); gefragt wird er nur auf der Seite
   * „Fortschritt“ (Spielgefühl-Frage, Reiter „Meilensteine“).
   */
  moment(): Observable<EinwilligungsMoment | null> {
    if (!this.http) {
      return of(null);
    }
    return this.http
      .get<EinwilligungsMoment & { aktiv?: boolean }>(`${environment.baseUrl}/api/v1/usage/users/me/einwilligungs-moment`)
      .pipe(
        // Antwortet der Server nicht, fragt die App wie bisher, statt nichts zu zeigen.
        timeout(MOMENT_WARTEN_MS),
        map((antwort) => {
          this.schalterAus = antwort?.aktiv === false;
          return this.schalterAus ? null : antwort;
        }),
        catchError((fehler) => {
          this.schalterAus = fehler?.status === 404;
          if (fehler?.status !== 404 && fehler?.status !== 401 && fehler?.name !== 'TimeoutError') {
            this.logger?.error('Einwilligungs-Moment nicht geladen', fehler);
          }
          return of(null);
        }),
      );
  }

  /** Eine Frage steht jetzt auf dem Bildschirm. */
  gezeigt(frage: EinwilligungsFrage): void {
    this.gezeigtImBesuch.add(frage);
  }

  /**
   * Ob in diesem Besuch schon eine Einwilligungsfrage stand. Die Einladungskarte zur
   * Rangliste ist keine Frage, wartet dann aber auf einen späteren Besuch: höchstens eine
   * Bitte je Besuch.
   */
  frageImBesuch(): boolean {
    return this.gezeigtImBesuch.size > 0;
  }

  /** Ein Gewinn mit Lob: eine Stimme oder „Ja, gepostet“. */
  gewinn(): void {
    this.gewinnUm = this.jetzt();
    this.gewinne.next();
  }

  /** Wie lange das letzte Lob noch frisch ist (ms); 0: keins. */
  lobFrischNoch(): number {
    return lobNochFrisch({ gewinnUm: this.gewinnUm, jetzt: this.jetzt() });
  }

  /** Ob die Frage gestellt werden darf; vermerkt sie nicht. */
  darf(frage: EinwilligungsFrage, moment: EinwilligungsMoment): boolean {
    return frageErlaubt(frage, this.lage(moment));
  }

  /** Ob die Frage nach Punkten und Meilensteinen jetzt fällig ist; vermerkt sie nicht. */
  punkteFaellig(moment: EinwilligungsMoment): boolean {
    return punkteFrageFaellig(this.lage(moment));
  }

  private lage(moment: EinwilligungsMoment): BudgetLage {
    return { gezeigt: this.gezeigtImBesuch, moment, gewinnUm: this.gewinnUm, jetzt: this.jetzt() };
  }
}
