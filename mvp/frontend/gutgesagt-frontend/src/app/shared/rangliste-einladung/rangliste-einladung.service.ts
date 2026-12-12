import { HttpClient } from '@angular/common/http';
import { DestroyRef, Injectable, computed, effect, inject, signal, untracked } from '@angular/core';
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
import { BuehneService, stimme } from '../buehne/buehne.service';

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

/** Höhe der Karte am Handy, für die Frage, ob sie unten Kopieren verdeckt. */
const KARTE_HOEHE_PX = 200;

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
 * - Eine Einladung auf der Bühne (Rang „einladung“): Sie wartet, bis nichts anderes spricht
 *   (Setzling, Dank, Rundgang, Willkommen), und steht nicht über Kopieren (dann oben).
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

  /** Die Karte, die der Server freigab; null: keine. Zu sehen erst mit dem Wort (`sichtbar`). */
  readonly karte = signal<RanglisteEinladung | null>(null);
  private readonly wort = stimme('rangliste-einladung', 'einladung', () => this.karte() !== null);
  /**
   * Einmal zu sehen, bleibt sie bis zum Schließen: Sonst verschwände sie mit dem Fokus darin, wenn
   * danach eine Rückmeldung spricht, und würde beim Wiederkommen neu angesagt.
   */
  private readonly steht = signal(false);
  /** Die Karte, die gerade zu sehen ist. */
  readonly sichtbar = computed(() => (this.wort() || this.steht() ? this.karte() : null));
  /** Unten läge sie über einem Kopieren-Knopf: dann oben. */
  readonly oben = signal(false);
  private gesehenGemeldet = false;

  constructor() {
    const buehne = inject(BuehneService);
    // Erst wenn sie wirklich zu sehen ist, gilt sie als gesehen
    effect(() => {
      if (!this.sichtbar() || this.gesehenGemeldet) return;
      untracked(() => {
        this.gesehenGemeldet = true;
        this.steht.set(true);
        this.oben.set(buehne.lage(KARTE_HOEHE_PX) === 'oben');
        this.http
          .post(`${this.url}/gesehen`, {}, { context: stillerKontext() })
          .pipe(catchError(() => EMPTY))
          .subscribe();
      });
    });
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
      });
  }

  /** „Zur Spielgefühl-Wahl“ oder „Später“: Die Karte geht, sie kommt nicht wieder. */
  schliessen(): void {
    this.karte.set(null);
    this.steht.set(false);
  }
}
