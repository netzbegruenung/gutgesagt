import {
  ChangeDetectionStrategy,
  Component,
  ElementRef,
  Injector,
  OnInit,
  afterNextRender,
  computed,
  inject,
  signal,
  viewChild,
} from '@angular/core';
import { DestroyRef } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { HttpErrorResponse } from '@angular/common/http';
import { RouterLink } from '@angular/router';
import { MatButtonModule } from '@angular/material/button';
import { MatProgressSpinnerModule } from '@angular/material/progress-spinner';

import { ROUTES } from '../shared/constants/app.constants';
import { EinwilligungHinweisComponent } from '../einwilligung/einwilligung-hinweis.component';
import { Art9EinwilligungZustand } from '../services/art9-einwilligung-zustand';
import { AussageZumSortieren, Thema } from '../services/dtos/themenDtos';
import { ThemenService } from '../services/themen.service';
import { ThemenAuswahlComponent } from '../shared/themen/themen-auswahl.component';
import { FeierKeimComponent } from '../shared/feier/feier-keim.component';
import { antwortenText } from '../garten/garten.service';
import { SORTIERRUNDE_AUSSAGEN, SORTIERRUNDE_TEXTE } from './sortierrunde-texte';

/** Was die Seite gerade zeigt. */
export type Zustand = 'laedt' | 'aus' | 'fehler' | 'leer' | 'spielen' | 'fertig';

/**
 * Sortier-Runde (Arbeitsname, GLOSSARY.md „Sortier-Runde“, Schalter `sortierrunde`):
 * Angemeldete ordnen drei Sprüchen ohne Thema je ein bis drei Themen zu, einer nach dem
 * anderen, die mit den meisten Antworten zuerst. „Passt keins“ holt den nächsten und
 * speichert nichts; nach drei zugeordneten kommt der Abschluss mit „Noch eine Runde?“.
 *
 * Gespeichert wird nur die Zuordnung, nicht, wer sie gewählt hat (Datenschutzerklärung,
 * Jura-Kurzprüfung 01.12.2026). Die Runde bringt keine Punkte und merkt sich nichts im
 * Browser: Übersprungene Sprüche kennt nur diese Seite, bis sie verlassen wird. Zuordnen
 * braucht die Art.-9-Einwilligung; ohne sie steht oben der Hinweiskasten, und ein 403 holt
 * ihn in den Blick.
 */
@Component({
  selector: 'app-sortierrunde',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [RouterLink, MatButtonModule, MatProgressSpinnerModule, EinwilligungHinweisComponent, ThemenAuswahlComponent, FeierKeimComponent],
  templateUrl: './sortierrunde.component.html',
  styleUrls: ['./sortierrunde.component.css'],
})
export class SortierrundeComponent implements OnInit {
  private readonly themenService = inject(ThemenService);
  private readonly destroyRef = inject(DestroyRef);
  private readonly injector = inject(Injector);
  private readonly einwilligung = inject(Art9EinwilligungZustand);

  readonly texte = SORTIERRUNDE_TEXTE;
  readonly start = ROUTES.SEARCH;
  readonly antwortenText = antwortenText;
  readonly je = SORTIERRUNDE_AUSSAGEN;

  readonly zustand = signal<Zustand>('laedt');
  readonly themen = signal<Thema[]>([]);
  /** Noch nicht gezeigte Sprüche der Runde, der nächste zuerst. */
  private readonly vorrat = signal<AussageZumSortieren[]>([]);
  /** Der Spruch, der gerade dran ist. */
  readonly aktuell = computed<AussageZumSortieren | null>(() => this.vorrat()[0] ?? null);
  readonly gewaehlt = signal<string[]>([]);
  /** Zugeordnete Sprüche dieser Runde. */
  readonly erledigt = signal(0);
  readonly speichert = signal(false);
  readonly meldung = signal<string | null>(null);
  /** Die Runde endete, weil es nichts mehr ohne Thema gab. */
  readonly allesSortiert = signal(false);
  /** Für Screenreader: was sich gerade geändert hat. */
  readonly ansage = signal('');

  /** Übersprungen oder zugeordnet, nur für diesen Besuch der Seite. */
  private readonly gesehen = new Set<string>();

  private readonly spruch = viewChild<ElementRef<HTMLElement>>('spruch');
  private readonly abschluss = viewChild<ElementRef<HTMLElement>>('abschluss');

  readonly nummer = computed(() => this.erledigt() + 1);

  ngOnInit(): void {
    this.themenService
      .liste()
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (themen) => this.themen.set(themen),
        error: () => this.zustand.set('fehler'),
      });
    this.laden();
  }

  /** Neue Sprüche holen, ohne die schon gesehenen; startet eine neue Runde. */
  laden(): void {
    this.zustand.set('laedt');
    this.meldung.set(null);
    this.themenService
      .sortierrunde()
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (antwort) => {
          if (!antwort?.aktiv) {
            this.zustand.set('aus');
            return;
          }
          const neu = (antwort.aussagen ?? []).filter((a) => !this.gesehen.has(a.statement_id));
          this.vorrat.set(neu);
          this.erledigt.set(0);
          this.gewaehlt.set([]);
          this.allesSortiert.set(false);
          this.zustand.set(neu.length ? 'spielen' : 'leer');
          if (neu.length) {
            this.fokus(this.spruch);
          }
        },
        error: () => this.zustand.set('fehler'),
      });
  }

  waehlen(schluessel: string[]): void {
    this.gewaehlt.set(schluessel);
  }

  /** Den aktuellen Spruch mit den gewählten Themen zuordnen und weiter. */
  weiter(): void {
    const aussage = this.aktuell();
    const themen = this.gewaehlt();
    if (!aussage || !themen.length || this.speichert()) {
      return;
    }
    this.speichert.set(true);
    this.meldung.set(null);
    this.themenService
      .inDerRundeZuordnen(aussage.statement_id, themen)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (antwort) => {
          this.speichert.set(false);
          // Auch wenn jemand schneller war: Der Spruch hat jetzt Themen, die Arbeit zählt.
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

  /** „Passt keins“: der nächste Spruch, gespeichert wird nichts. */
  passtKeins(): void {
    const aussage = this.aktuell();
    if (!aussage || this.speichert()) {
      return;
    }
    this.meldung.set(null);
    this.naechster(aussage);
  }

  private naechster(fertig: AussageZumSortieren): void {
    this.gesehen.add(fertig.statement_id);
    this.vorrat.update((liste) => liste.filter((a) => a.statement_id !== fertig.statement_id));
    this.gewaehlt.set([]);
    if (this.erledigt() >= SORTIERRUNDE_AUSSAGEN) {
      this.beenden(false);
    } else if (!this.vorrat().length) {
      if (this.erledigt() > 0) {
        this.beenden(true);
      } else {
        this.zustand.set('leer');
      }
    } else {
      this.ansage.set(this.texte.fortschritt(this.nummer()));
      this.fokus(this.spruch);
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
