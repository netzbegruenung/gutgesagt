import { Injectable, Injector, inject, signal } from '@angular/core';
import { Observable, of } from 'rxjs';
import { catchError, map, switchMap, take } from 'rxjs/operators';

import { AuthService } from '../../auth/auth.service';
import { SpielgefuehlService, punkteWirksam } from '../../services/spielgefuehl.service';
import { WEGMARKEN_GERAET as WEGMARKEN_GERAET_SCHALTER } from '../geraetespeicher-schalter';
import { MeilensteinHinweisService, meilensteinText } from '../../meine-beitraege/meilenstein-hinweis.service';
import {
  WEGMARKEN_GERAET,
  WEGMARKEN_GERAET_REIHENFOLGE,
  WegmarkeGeraet,
  wegmarkeGeraetVermerken,
  wegmarkenGeraetLesen,
} from './wegmarken-geraet';

/** Der kleine Moment nach dem Rundgang; ``gemerkt``: als Medaillon in „Meine Beiträge“. */
export interface WegmarkeMoment {
  wegmarke: WegmarkeGeraet;
  gemerkt: boolean;
}

/**
 * Die beiden Wegmarken auf dem Gerät (wegmarken-geraet.ts): wann sie vermerkt werden, wann
 * der Moment erscheint und welche „Meine Beiträge“ zeigt. Bedingungen (Jura 28.11.2026):
 *
 * - Vermerkt und gezeigt nur, wenn die Person angemeldet ist und das Spielgefühl ab „Nur
 *   für mich“ an ist (Schalter spielgefuehl_buehne, Stufe fuer_mich oder rangliste).
 * - „Erste Antwort gepostet“: erst nach erfolgreichem POST /users/me/gepostet mit Konto, nie
 *   auf dem Weg ohne Konto. Ohne Spielgefühl passiert gar nichts. Der Hinweis ist die
 *   Snackbar der Meilensteine („Meilenstein erreicht: …“ mit „Ansehen“).
 * - „Neugier befriedigt“: nur nach „Fertig“ am letzten Schritt eines Rundgangs
 *   (RundgangService.weiter), nicht beim Beenden. Ohne Anmeldung oder Spielgefühl kommt
 *   der Moment einmal je Besuch und es wird nichts gespeichert.
 *
 * Nichts davon geht an den Server und nichts in den Meilenstein-Gesehen-Merker.
 */
@Injectable({ providedIn: 'root' })
export class WegmarkenGeraetService {
  private readonly aktiv = inject(WEGMARKEN_GERAET_SCHALTER);
  private readonly auth = inject(AuthService);
  private readonly injector = inject(Injector);

  private readonly _moment = signal<WegmarkeMoment | null>(null);
  /** Der Moment, der gerade steht (app-wegmarke-moment), sonst null. */
  readonly moment = this._moment.asReadonly();
  /** Ohne Vermerk kommt der Moment trotzdem nur einmal je Besuch. */
  private neugierGezeigt = false;

  /**
   * Die erreichten Wegmarken auf diesem Gerät, in fester Reihenfolge; leer ohne Schalter,
   * ohne Anmeldung, ohne wirksame Stufe oder ohne Speicher. ``stufeWirksam`` sagt der
   * Aufrufer, der die Stufe schon kennt (MeilensteineComponent).
   */
  erreichte(stufeWirksam: boolean): WegmarkeGeraet[] {
    if (!this.aktiv || !stufeWirksam || !this.auth.getCurrentUserId()) {
      return [];
    }
    const erreicht = wegmarkenGeraetLesen();
    return erreicht ? WEGMARKEN_GERAET_REIHENFOLGE.filter((k) => erreicht.has(k)).map((k) => WEGMARKEN_GERAET[k]) : [];
  }

  /**
   * Nach erfolgreichem „Ja, gepostet“ mit Konto (KartenAktionenComponent). Neu vermerkt:
   * die Snackbar „Meilenstein erreicht: Erste Antwort gepostet“.
   */
  antwortGepostet(): void {
    if (!this.aktiv || !this.auth.getCurrentUserId()) {
      return;
    }
    this.darfMerken().subscribe((darf) => {
      if (darf && wegmarkeGeraetVermerken('antwort-gepostet-1')) {
        this.injector.get(MeilensteinHinweisService).zeigen(meilensteinText([WEGMARKEN_GERAET['antwort-gepostet-1']]));
      }
    });
  }

  /** Nach „Fertig“ am letzten Schritt eines Rundgangs (RundgangService.weiter). */
  rundgangFertig(): void {
    const wegmarke = WEGMARKEN_GERAET['neugier-1'];
    const ohneVermerk = (): void => {
      if (!this.neugierGezeigt) {
        this.neugierGezeigt = true;
        this._moment.set({ wegmarke, gemerkt: false });
      }
    };
    if (!this.aktiv || !this.auth.getCurrentUserId()) {
      ohneVermerk();
      return;
    }
    this.darfMerken().subscribe((darf) => {
      if (!darf || wegmarkenGeraetLesen() === null) {
        // Ohne Spielgefühl oder ohne Speicher (privates Fenster): Moment ohne Vermerk.
        ohneVermerk();
      } else if (wegmarkeGeraetVermerken('neugier-1')) {
        this.neugierGezeigt = true;
        this._moment.set({ wegmarke, gemerkt: true });
      }
      // Schon vermerkt: kein zweiter Moment.
    });
  }

  /** Den Moment schließen (Knopf oder nach Ablauf). */
  schliessen(): void {
    this._moment.set(null);
  }

  /**
   * Angemeldet und Spielgefühl ab „Nur für mich“. Ist die Stufe in diesem Besuch noch nicht
   * geladen, fragt der Dienst einmal still nach; ein Fehler gilt als nein.
   */
  private darfMerken(): Observable<boolean> {
    // Spät geholt: Wer nur den Rundgang braucht, braucht dafür keinen HttpClient.
    const spielgefuehl = this.injector.get(SpielgefuehlService);
    return spielgefuehl.stand$.pipe(
      take(1),
      switchMap((stand) => (stand === undefined ? spielgefuehl.laden(true) : of(stand))),
      take(1),
      map((stand) => !!this.auth.getCurrentUserId() && punkteWirksam(stand?.stufe)),
      catchError(() => of(false)),
    );
  }
}
