import { DestroyRef, Inject, Injectable, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { distinctUntilChanged, filter, map } from 'rxjs/operators';

import { AuthService } from '../auth/auth.service';
import { ZULETZT_GENUTZT_MERKER } from './geraetespeicher-schalter';
import {
  ZULETZT_GENUTZT_SCHLUESSEL,
  ZULETZT_HOECHSTENS,
  ZuletztGenutzt,
  bereinigt,
  tagVon,
  zuletztGenutztEntfernen,
} from './zuletzt-genutzt-merker';

export type { ZuletztGenutzt } from './zuletzt-genutzt-merker';

/**
 * Die Liste als Dienst, damit „Meine Beiträge“ sie zeigt und die Karte sie fortschreibt.
 * `eintraege` ist ein Signal: Leeren und Merken wirken sofort auf die Anzeige.
 */
@Injectable({ providedIn: 'root' })
export class ZuletztGenutztService {
  readonly eintraege = signal<ZuletztGenutzt[]>([]);

  /** Für Tests: der heutige Tag. */
  heute: () => Date = () => new Date();

  constructor(
    private authService: AuthService,
    @Inject(ZULETZT_GENUTZT_MERKER) readonly aktiv: boolean,
  ) {}

  private get angemeldet(): boolean {
    return !!this.authService.getUserInfo()?.isAuthenticated;
  }

  /**
   * Einmal beim App-Start (AppComponent): sobald jemand angemeldet ist, Abgelaufenes
   * verwerfen, auch wenn „Meine Beiträge“ nicht geöffnet wird. So bleibt nichts über
   * 14 Tage liegen, nur weil die Liste niemand liest.
   */
  aufraeumen(destroyRef: DestroyRef): void {
    if (!this.aktiv) {
      return;
    }
    this.authService.userInfo$
      .pipe(
        map((info) => !!info?.isAuthenticated),
        distinctUntilChanged(),
        filter(Boolean),
        takeUntilDestroyed(destroyRef),
      )
      // Der Stand kommt hier aus userInfo$; getUserInfo() muss dafür nicht passen.
      .subscribe(() => this.eintraege.set(this.lesen(true)));
  }

  /** Neu lesen (beim Öffnen von „Meine Beiträge“); Abgelaufenes wird dabei verworfen. */
  laden(): ZuletztGenutzt[] {
    const liste = this.lesen();
    this.eintraege.set(liste);
    return liste;
  }

  /** Nach dem Kopieren oder Teilen einer Antwort: nach vorn, mit dem heutigen Tag. */
  merken(id: string): void {
    if (!this.aktiv || !this.angemeldet || !id) {
      return;
    }
    const heute = tagVon(this.heute());
    const liste = [{ id, tag: heute }, ...this.lesen().filter((e) => e.id !== id)].slice(0, ZULETZT_HOECHSTENS);
    this.schreiben(liste);
  }

  /**
   * Einträge entfernen, deren Antwort nicht mehr da ist (404: gesperrt oder gelöscht):
   * Sonst fragte jedes Öffnen von „Meine Beiträge“ sie erneut ab, je Eintrag eine 404, und
   * viele 404 sperren am Gateway einen ganzen Anschluss (Saal-WLAN).
   */
  entfernen(ids: string[]): void {
    if (!this.aktiv || !ids.length) {
      return;
    }
    const weg = new Set(ids);
    const liste = this.lesen().filter((e) => !weg.has(e.id));
    if (liste.length) {
      this.schreiben(liste);
    } else {
      this.leeren();
    }
  }

  /** „Liste leeren“. */
  leeren(): void {
    zuletztGenutztEntfernen();
    this.eintraege.set([]);
  }

  private lesen(angemeldet = this.angemeldet): ZuletztGenutzt[] {
    if (!this.aktiv || !angemeldet) {
      return [];
    }
    try {
      const roh = localStorage.getItem(ZULETZT_GENUTZT_SCHLUESSEL);
      if (roh === null) {
        return [];
      }
      const liste = bereinigt(JSON.parse(roh), tagVon(this.heute()));
      if (!liste.length) {
        localStorage.removeItem(ZULETZT_GENUTZT_SCHLUESSEL);
      } else if (JSON.stringify(liste) !== roh) {
        // Abgelaufenes gleich verwerfen, nicht erst beim nächsten Merken.
        localStorage.setItem(ZULETZT_GENUTZT_SCHLUESSEL, JSON.stringify(liste));
      }
      return liste;
    } catch {
      return [];
    }
  }

  private schreiben(liste: ZuletztGenutzt[]): void {
    try {
      localStorage.setItem(ZULETZT_GENUTZT_SCHLUESSEL, JSON.stringify(liste));
    } catch {
      // Ohne Speicher keine Liste; die Anzeige bleibt beim letzten Stand.
      return;
    }
    this.eintraege.set(liste);
  }
}
