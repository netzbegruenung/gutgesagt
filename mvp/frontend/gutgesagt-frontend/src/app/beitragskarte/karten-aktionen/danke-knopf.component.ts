import { ChangeDetectionStrategy, Component, Input, computed, signal } from '@angular/core';
import { MatButtonModule } from '@angular/material/button';
import { MatIconModule } from '@angular/material/icon';

import { UsageTrackingService } from '../../services/usage-tracking.service';
import { DANKE_ANGEKOMMEN, DANKE_FEHLER, DANKE_GESAGT, DANKE_KNOPF, DANKE_NICHT_GEZAEHLT } from '../../shared/wirkung-texte';

type Stand = 'offen' | 'sendet' | 'angekommen' | 'nicht_gezaehlt' | 'fehler';

/**
 * Der Stand von „Danke an die Autorin“ einer Karte (#791). Er liegt in der Aktionsleiste,
 * nicht im Knopf: Der Knopf steht nach dem Kopieren im Erfolgskasten neben „Ja, gepostet“
 * und nach dem Schließen wieder unter der Leiste (Kopier-Moment 01.12.); an beiden Stellen
 * gilt derselbe Stand, sonst stünde nach dem Schließen wieder „Danke an …“ da.
 * Gemerkt wird im Browser nichts.
 */
export class DankeZustand {
  readonly stand = signal<Stand>('offen');
  readonly rueckmeldung = signal('');
  /** Nach der Antwort des Servers: der Knopf sagt „Danke gesagt“ und tut nichts mehr. */
  readonly fertig = computed(() => this.stand() === 'angekommen' || this.stand() === 'nicht_gezaehlt');
  readonly gesperrt = computed(() => this.fertig() || this.stand() === 'sendet');

  constructor(
    private readonly usageTrackingService: UsageTrackingService,
    private readonly inhaltId: () => string,
  ) {}

  danken(): void {
    const id = this.inhaltId();
    if (this.gesperrt() || !id) {
      return;
    }
    this.stand.set('sendet');
    this.rueckmeldung.set('');
    this.usageTrackingService.dankeSagen(id).subscribe((ergebnis) => {
      switch (ergebnis) {
        case 'gezaehlt':
          this.stand.set('angekommen');
          this.rueckmeldung.set(DANKE_ANGEKOMMEN);
          break;
        case 'nicht_gezaehlt':
          this.stand.set('nicht_gezaehlt');
          this.rueckmeldung.set(DANKE_NICHT_GEZAEHLT);
          break;
        case 'nicht_angeboten':
          // Ohne Einwilligung meldet sich der Auth-Interceptor; der Knopf bleibt bereit.
          this.stand.set('offen');
          break;
        default:
          this.stand.set('fehler');
          this.rueckmeldung.set(DANKE_FEHLER);
      }
    });
  }
}

/**
 * „Danke an die Autorin“ nach dem Kopieren (#791). Ein kleiner Knopf unter der
 * Aktionsleiste oder, solange der Erfolgskasten steht, darin neben „Ja, gepostet“
 * (``imKasten``); nach dem Klick steht dort, dass das Danke angekommen ist. Die Summe sieht
 * nur die Autorin. Kein Zeitlimit, keine Punkte. Ob er überhaupt erscheint (Schalter,
 * eigener Beitrag) und wo, entscheidet die Aktionsleiste; was zählt, entscheidet der Server.
 *
 * Der Knopf bleibt nach dem Klick stehen, nur als ``aria-disabled`` mit neuer Beschriftung:
 * Verschwaende er, fiele der Tastaturfokus auf den Seitenanfang (WCAG 2.4.3). Deshalb
 * auch beim Senden kein ``disabled``, das den Fokus ebenfalls nimmt.
 */
@Component({
  selector: 'app-danke-knopf',
  standalone: true,
  imports: [MatButtonModule, MatIconModule],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { '[class.im-kasten]': 'imKasten' },
  // aria-disabled über den Input von MatButton, nicht [attr.aria-disabled]: Dessen Host-Bindung
  // gewänne sonst beim Erzeugen, und ein schon gesperrter Knopf (zurück unter der Leiste nach
  // dem Schließen des Kastens) stünde ohne aria-disabled da.
  template: `
    <button mat-stroked-button type="button" class="danke-knopf"
            [aria-disabled]="zustand.gesperrt()"
            [class.danke-knopf--fertig]="zustand.fertig()"
            (click)="zustand.danken()">
      <mat-icon aria-hidden="true">{{ zustand.fertig() ? 'favorite' : 'favorite_border' }}</mat-icon>
      <span>{{ zustand.fertig() ? gesagt : beschriftung }}</span>
    </button>
    <p class="danke-rueckmeldung" role="status" aria-live="polite">{{ zustand.rueckmeldung() }}</p>
  `,
  styles: [
    `
      :host {
        display: flex;
        flex-wrap: wrap;
        align-items: center;
        gap: var(--spacing-sm);
        padding: 0 var(--spacing-md) var(--spacing-md);
      }
      /* Im Erfolgskasten: Knopf und Rückmeldung reihen sich in die Aktionszeile des Kastens ein */
      :host(.im-kasten) {
        display: contents;
      }
      :host(.im-kasten) .danke-rueckmeldung {
        flex-basis: 100%;
        order: 10;
        font-size: var(--schrift-text);
        line-height: 1.45;
        color: var(--text);
      }
      .danke-knopf {
        min-height: 40px;
      }
      /* Im Kasten am Handy in voller Breite wie „Ja, gepostet“ (Breite wie im Kasten) */
      @media (max-width: 599.98px) {
        :host(.im-kasten) .danke-knopf {
          width: 100%;
        }
      }
      .danke-knopf[aria-disabled='true'] {
        cursor: default;
      }
      .danke-knopf--fertig {
        color: var(--text-leise);
      }
      .danke-rueckmeldung {
        margin: 0;
        font-size: 14px;
        color: var(--text-leise);
      }
      .danke-rueckmeldung:empty {
        display: none;
      }
    `,
  ],
})
export class DankeKnopfComponent {
  @Input({ required: true }) zustand!: DankeZustand;
  /** „Danke an Anna“ mit Vornamen, sonst „Danke an die Autorin“. */
  @Input() beschriftung = DANKE_KNOPF;
  /** Im Erfolgskasten neben „Ja, gepostet“ statt unter der Aktionsleiste. */
  @Input() imKasten = false;

  readonly gesagt = DANKE_GESAGT;
}
