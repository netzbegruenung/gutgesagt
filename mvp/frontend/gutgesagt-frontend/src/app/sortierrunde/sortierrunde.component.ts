import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  ElementRef,
  Injector,
  OnInit,
  afterNextRender,
  computed,
  inject,
  signal,
  viewChild,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { HttpErrorResponse } from '@angular/common/http';
import { RouterLink } from '@angular/router';
import { MatButtonModule } from '@angular/material/button';
import { MatProgressSpinnerModule } from '@angular/material/progress-spinner';
import { forkJoin } from 'rxjs';
import { take } from 'rxjs/operators';

import { EinwilligungHinweisComponent } from '../einwilligung/einwilligung-hinweis.component';
import { Art9EinwilligungZustand } from '../services/art9-einwilligung-zustand';
import { AussageZumSortieren, SortierrundeResponse, Thema, ThemenStimme } from '../services/dtos/themenDtos';
import { THEMEN_GEMEINSAM, THEMEN_STIMME_TEXTE } from '../shared/themen/themen-stimme-texte';
import { FunktionenService } from '../services/funktionen.service';
import { ThemenService } from '../services/themen.service';
import { ThemenAuswahlComponent } from '../shared/themen/themen-auswahl.component';
import { FeierKeimComponent } from '../shared/feier/feier-keim.component';
import { FUND_PFAD } from '../wegweiser/richtung';
import { antwortenText } from '../garten/garten.service';
import { SORTIERRUNDE_AUSSAGEN, SORTIERRUNDE_TEXTE } from './sortierrunde-texte';
import { AussageBlaseComponent } from '../shared/aussage-blase/aussage-blase.component';

/** Was die Seite gerade zeigt. */
export type Zustand = 'laedt' | 'aus' | 'fehler' | 'leer' | 'spielen' | 'fertig';

/**
 * Themen-Runde (GLOSSARY.md „Themen-Runde“, Schalter `sortierrunde`):
 * Angemeldete ordnen drei Aussagen ohne Thema je ein bis drei Themen zu, einer nach dem
 * anderen, die mit den meisten Antworten zuerst. „Passt keins“ holt den nächsten und
 * speichert nichts; nach drei zugeordneten kommt der Abschluss mit „Noch eine Runde?“.
 *
 * Ohne „Themen gemeinsam zuordnen“ wird nur die Zuordnung gespeichert, nicht, wer sie gewählt
 * hat. Mit dem Schalter ist jede Wahl eine Stimme des Kontos; nach „Weiter“ steht da, was
 * andere gewählt haben, erst dann geht es weiter. Die Runde merkt sich nichts im
 * Browser: Übersprungene Aussagen kennt nur diese Seite, bis sie verlassen wird. Weil sie
 * beim Server vorn bleiben, schickt die Seite beim Nachladen deren Zahl mit (`ab`), keine
 * IDs. Zuordnen braucht die Art.-9-Einwilligung; ohne sie steht oben der Hinweiskasten,
 * und ein 403 holt ihn in den Blick.
 *
 * Meldet `FunktionenService` den Schalter sicher aus, fragt die Seite den Endpunkt nicht
 * (CODING_STANDARDS „Endpoints“); unbekannt fragt sie und verlässt sich auf `aktiv: false`.
 */
@Component({
  selector: 'app-sortierrunde',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [AussageBlaseComponent, RouterLink, MatButtonModule, MatProgressSpinnerModule, EinwilligungHinweisComponent, ThemenAuswahlComponent, FeierKeimComponent],
  templateUrl: './sortierrunde.component.html',
  styleUrls: ['./sortierrunde.component.css'],
})
export class SortierrundeComponent implements OnInit {
  private readonly themenService = inject(ThemenService);
  private readonly funktionen = inject(FunktionenService);
  private readonly destroyRef = inject(DestroyRef);
  private readonly injector = inject(Injector);
  private readonly einwilligung = inject(Art9EinwilligungZustand);

  readonly texte = SORTIERRUNDE_TEXTE;
  readonly stimmeTexte = THEMEN_STIMME_TEXTE;
  readonly gemeinsam = this.funktionen.an(THEMEN_GEMEINSAM);
  /** Nach der eigenen Wahl: was gilt und was andere gewählt haben. */
  readonly aufgedeckt = signal<{ aussage: AussageZumSortieren; stimme: ThemenStimme; meine: Thema[]; themen: Thema[] } | null>(null);
  readonly zurueck = FUND_PFAD;
  readonly antwortenText = antwortenText;
  readonly je = SORTIERRUNDE_AUSSAGEN;

  readonly zustand = signal<Zustand>('laedt');
  readonly themen = signal<Thema[]>([]);
  /** Noch nicht gezeigte Aussagen der Runde, der nächste zuerst. */
  private readonly vorrat = signal<AussageZumSortieren[]>([]);
  /** Die Aussage, die gerade dran ist. */
  readonly aktuell = computed<AussageZumSortieren | null>(() => this.vorrat()[0] ?? null);
  readonly gewaehlt = signal<string[]>([]);
  /** Zugeordnete Aussagen dieser Runde. */
  readonly erledigt = signal(0);
  readonly speichert = signal(false);
  readonly meldung = signal<string | null>(null);
  /** Die Runde endete, weil es nichts mehr ohne Thema gab. */
  readonly allesSortiert = signal(false);
  /** Für Screenreader: der Abschluss (der Fortschritt kommt über den Fokus). */
  readonly ansage = signal('');

  /** Übersprungen oder zugeordnet, nur für diesen Besuch der Seite. */
  private readonly gesehen = new Set<string>();
  /** Wie viele in diesem Besuch übersprungen wurden: `ab` beim Nachladen. */
  private uebersprungen = 0;
  /** Ob der Server nach dem Vorrat noch weitere hat. */
  private weitere = false;

  private readonly spruch = viewChild<ElementRef<HTMLElement>>('spruch');
  private readonly abschluss = viewChild<ElementRef<HTMLElement>>('abschluss');

  readonly nummer = computed(() => this.erledigt() + 1);

  ngOnInit(): void {
    this.funktionen
      .stand$('sortierrunde')
      .pipe(take(1), takeUntilDestroyed(this.destroyRef))
      .subscribe((an) => (an === false ? this.zustand.set('aus') : this.laden()));
  }

  /** Themenliste und Aussagen holen, ohne die schon gesehenen; startet eine neue Runde. */
  laden(): void {
    this.zustand.set('laedt');
    this.meldung.set(null);
    forkJoin({ themen: this.themenService.liste(), runde: this.themenService.sortierrunde(this.uebersprungen) })
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: ({ themen, runde }) => {
          if (!runde?.aktiv) {
            this.zustand.set('aus');
            return;
          }
          if (!themen?.length) {
            // Ohne Chips ginge „Weiter“ nie: lieber neu versuchen lassen
            this.zustand.set('fehler');
            return;
          }
          this.themen.set(themen);
          this.uebernehmen(runde);
          this.erledigt.set(0);
          this.gewaehlt.set([]);
          this.aufgedeckt.set(null);
          this.allesSortiert.set(false);
          if (this.vorrat().length) {
            this.zustand.set('spielen');
            this.fokus(this.spruch);
          } else {
            this.zustand.set('leer');
          }
        },
        error: () => this.zustand.set('fehler'),
      });
  }

  waehlen(schluessel: string[]): void {
    this.gewaehlt.set(schluessel);
  }

  /** Die aktuelle Aussage mit den gewählten Themen zuordnen und weiter. */
  weiter(): void {
    const aussage = this.aktuell();
    const themen = this.gewaehlt();
    if (!aussage || !themen.length || this.speichert() || this.aufgedeckt()) {
      return;
    }
    this.speichert.set(true);
    this.meldung.set(null);
    this.themenService
      .inDerRundeZuordnen(aussage.statement_id, themen, this.gemeinsam() === true)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (antwort) => {
          if (antwort.stimme) {
            this.speichert.set(false);
            const meine = this.themen().filter((t) => antwort.stimme!.meine.includes(t.schluessel));
            this.aufgedeckt.set({ aussage, stimme: antwort.stimme, meine, themen: antwort.themen });
            return;
          }
          // Auch wenn jemand schneller war: Die Aussage hat jetzt Themen, die Arbeit zählt.
          if (!antwort.uebernommen) {
            this.meldung.set(this.texte.schneller(antwort.themen.map((t) => t.name).join(', ')));
          }
          this.erledigt.update((n) => n + 1);
          this.naechster(aussage);
        },
        error: (fehler: unknown) => {
          this.speichert.set(false);
          if (fehler instanceof HttpErrorResponse && fehler.status === 403) {
            // Einwilligung oder Nutzungsbedingungen fehlen: der Kasten erklärt es
            this.einwilligung.hinweisZeigen();
            return;
          }
          this.meldung.set(this.texte.speicherFehler);
        },
      });
  }

  /** Vom Aufgedeckten zur nächsten Aussage. */
  aufgedecktWeiter(): void {
    const offen = this.aufgedeckt();
    if (!offen) {
      return;
    }
    this.aufgedeckt.set(null);
    this.erledigt.update((n) => n + 1);
    this.naechster(offen.aussage);
  }

  /** „Passt keins“: die nächste Aussage, gespeichert wird nichts. */
  passtKeins(): void {
    const aussage = this.aktuell();
    if (!aussage || this.speichert()) {
      return;
    }
    this.meldung.set(null);
    this.uebersprungen += 1;
    this.naechster(aussage);
  }

  /** Die Antwort des Servers als Vorrat, ohne schon Gesehenes. */
  private uebernehmen(runde: SortierrundeResponse): void {
    this.weitere = runde.weitere === true;
    this.vorrat.set((runde.aussagen ?? []).filter((a) => !this.gesehen.has(a.statement_id)));
  }

  private naechster(fertig: AussageZumSortieren): void {
    this.gesehen.add(fertig.statement_id);
    this.vorrat.update((liste) => liste.filter((a) => a.statement_id !== fertig.statement_id));
    this.gewaehlt.set([]);
    if (this.erledigt() >= SORTIERRUNDE_AUSSAGEN) {
      this.speichert.set(false);
      this.beenden(false);
    } else if (this.vorrat().length) {
      this.speichert.set(false);
      this.fokus(this.spruch);
    } else if (this.weitere) {
      this.nachladen();
    } else {
      this.speichert.set(false);
      this.vorratAlle();
    }
  }

  /** Mitten in der Runde ist der Vorrat leer, der Server hat aber weitere. */
  private nachladen(): void {
    this.speichert.set(true);
    this.themenService
      .sortierrunde(this.uebersprungen)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (runde) => {
          this.speichert.set(false);
          this.uebernehmen(runde);
          if (this.vorrat().length) {
            this.fokus(this.spruch);
          } else {
            this.weitere = false;
            this.vorratAlle();
          }
        },
        error: () => {
          this.speichert.set(false);
          this.zustand.set('fehler');
        },
      });
  }

  /** Es gibt wirklich nichts mehr ohne Thema. */
  private vorratAlle(): void {
    if (this.erledigt() > 0) {
      this.beenden(true);
    } else {
      this.zustand.set('leer');
    }
  }

  private beenden(allesSortiert: boolean): void {
    this.allesSortiert.set(allesSortiert);
    this.zustand.set('fertig');
    this.ansage.set(this.texte.fertigTitel);
    this.fokus(this.abschluss);
  }

  private fokus(ziel: () => ElementRef<HTMLElement> | undefined): void {
    afterNextRender(() => ziel()?.nativeElement.focus(), { injector: this.injector });
  }
}
