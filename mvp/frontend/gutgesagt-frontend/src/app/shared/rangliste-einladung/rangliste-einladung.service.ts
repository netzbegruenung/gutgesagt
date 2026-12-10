import { HttpClient } from '@angular/common/http';
import { DestroyRef, Injectable, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { EMPTY, of, timer } from 'rxjs';
import { catchError, switchMap } from 'rxjs/operators';

import { environment } from '../../../environments/environment';
import { AuthService } from '../../auth/auth.service';
import { FunktionenService } from '../../services/funktionen.service';
import { RanglisteFortschritt } from '../../services/rangliste.service';
import { EinwilligungsBudgetService } from '../einwilligungs-budget/einwilligungs-budget.service';
import { PunkteflugMeldungService } from '../punkteflug/punkteflug-meldung.service';
import { stillerKontext } from '../selbst-nachladen';

/** Antwort von GET /api/v1/rangliste/einladung. */
export interface RanglisteEinladung {
  zeigen: boolean;
  /** Gewählte Stufe des Spielgefühls (aus, fuer_mich) oder null ohne Wahl. */
  stufe: string | null;
  /** Wie beim Fortschritt: die Zahl erst ab `ab`; null ab zehn oder ohne Zählung. */
  fortschritt: RanglisteFortschritt | null;
  min_teilnehmende: number;
}

/**
 * Frühestens so lange nach der Punkte-Aktion kommt die Karte: Erst steht, was die Aktion
 * selbst zeigt (Häppchen geschafft, Setzling), dann der Wegweiser. Nach einem Lob wartet
 * sie, bis es nicht mehr frisch ist (Einwilligungs-Budget, ABSTAND_NACH_LOB_MS).
 */
export const KARTE_WARTEN_MS = 3000;

/**
 * Einladungskarte zur Rangliste (Schalter `rangliste_einladung_karte`, Sebastian 10.12.2026):
 * Wer nicht in der Saison-Rangliste mitspielt (ohne Wahl, „Aus“ oder „Nur für mich“), sieht
 * nach der ersten Punkte-Aktion einmal eine kurze Karte mit „N von 10 machen schon mit“ und
 * dem Weg zur Spielgefühl-Wahl. Sie ist keine Einwilligungsfrage, nichts vorbelegt.
 *
 * - Ob sie kommt, entscheidet der Server (nicht mitspielen, noch nie gezeigt, Saison läuft);
 *   die App fragt erst nach einer Punkte-Aktion und höchstens einmal je Besuch.
 * - Grenzen: Zwei Tabs oder Geräte, die gleichzeitig fragen, können beide die Karte zeigen;
 *   scheitert der Vermerk, kommt sie im nächsten Besuch noch einmal. Für einen Wegweiser
 *   vertretbar.
 * - Gezeigt heißt gesehen: Sobald sie steht, vermerkt der Server das je Person und Saison
 *   (`POST /einladung/gesehen`), auf allen Geräten. Im Browser wird nichts gespeichert.
 * - Einwilligungs-Budget: Stand in diesem Besuch schon eine Einwilligungsfrage, wartet die
 *   Karte auf einen späteren Besuch; nach einem Lob wartet sie, bis es nicht mehr frisch ist.
 */
@Injectable({ providedIn: 'root' })
export class RanglisteEinladungService {
  private readonly http = inject(HttpClient);
  private readonly budget = inject(EinwilligungsBudgetService);
  private readonly auth = inject(AuthService);
  private readonly an = inject(FunktionenService).an('rangliste_einladung_karte');
  private readonly url = `${environment.baseUrl}/api/v1/rangliste/einladung`;
  /** In diesem Besuch schon beim Server gefragt: dann nicht noch einmal. */
  private gefragt = false;

  /** Die Karte, die gerade steht; null: keine. */
  readonly karte = signal<RanglisteEinladung | null>(null);

  constructor() {
    inject(PunkteflugMeldungService)
      .aktion$.pipe(takeUntilDestroyed(inject(DestroyRef)))
      .subscribe(() => this.nachAktion());
  }

  /** Nach einer Punkte-Aktion: einmal je Besuch fragen, ob die Karte kommt. */
  nachAktion(): void {
    // Ohne Konto (etwa „Ja, gepostet“ ohne Anmeldung) gibt es nichts zu fragen.
    if (this.gefragt || !this.an() || this.budget.frageImBesuch() || !this.auth.getUserInfo()?.isAuthenticated) {
      return;
    }
    this.gefragt = true;
    timer(Math.max(KARTE_WARTEN_MS, this.budget.lobFrischNoch()))
      .pipe(
        switchMap(() => this.http.get<RanglisteEinladung>(this.url, { context: stillerKontext() })),
        // Nur ein Wegweiser: Scheitert der Abruf, kommt die Karte eben nicht.
        catchError(() => of(null)),
      )
      .subscribe((einladung) => {
        // Inzwischen stand eine Einwilligungsfrage: nicht obendrauf.
        if (!einladung?.zeigen || this.budget.frageImBesuch()) {
          return;
        }
        this.karte.set(einladung);
        this.http
          .post(`${this.url}/gesehen`, {}, { context: stillerKontext() })
          .pipe(catchError(() => EMPTY))
          .subscribe();
      });
  }

  /** „Zur Spielgefühl-Wahl“ oder „Später“: Die Karte geht, sie kommt nicht wieder. */
  schliessen(): void {
    this.karte.set(null);
  }
}
