import { ChangeDetectionStrategy, Component, ElementRef, computed, inject, input, output, signal } from '@angular/core';

import { RundgangService } from '../rundgang/rundgang.service';
import { KampagnenwortService } from '../shared/kampagnenwort.service';
import { RICHTUNG_RUNDGANG } from '../rundgang/rundgang-daten';
import { PerlenZustand, RICHTUNGEN, RICHTUNG_NAME, RICHTUNG_SYMBOL, Richtung, perlenZustand, wechselSatz } from './richtung';
import { RichtungService } from './richtung.service';

/** Name der Gruppe für Screenreader; sichtbar steht das Wort „Richtung“ nicht. */
export const WEGWEISER_NAME = 'Deine Richtung';
export const WEGWEISER_AUSBLENDEN = 'Wegweiser ausblenden';

const ZUSATZ: Readonly<Record<PerlenZustand, string>> = { jetzt: '', an: ', an', offen: ', dazuwählen' };

/**
 * Der Wegweiser der einfachen Startseite (GLOSSARY.md „Wegweiser“, Entwurf 17.12.2026, Variante
 * „A ⭐ Empfehlung komplett“): drei Perlen Finden · Üben · Mitschreiben als `radiogroup`. Ein Tipp
 * wählt die Richtung; Ziel-Karte und Navigation folgen ihr. Beim ersten Tipp auf eine Perle läuft
 * ihr Rundgang mit drei Schritten. Ohne Konto öffnet Mitschreiben die Vorschau „Selbst beitragen“
 * (Bilder mit Konto-Angebot), statt die Richtung zu wechseln.
 *
 * Tastatur: Pfeiltasten wandern zwischen den Perlen (ein Tab-Stopp für die Gruppe), Pos1 und Ende
 * springen zur ersten und letzten, Leertaste und Enter wählen. Bewusst nicht „Pfeil wählt sofort“: Die Wahl startet einen Rundgang, das soll
 * nicht schon beim Durchwandern passieren.
 */
@Component({
  selector: 'app-wegweiser',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="ww" role="radiogroup" [attr.aria-label]="NAME" (keydown)="taste($event)" data-testid="wegweiser">
      @for (p of perlen(); track p.r) {
        <button type="button" role="radio" class="perle-knopf {{ p.zustand }}" [attr.aria-checked]="p.zustand === 'jetzt'"
                [attr.tabindex]="p.r === fokus() ? 0 : -1" (click)="waehlen(p.r)" [attr.data-richtung]="p.r"
                data-testid="wegweiser-perle">
          <span class="perle" aria-hidden="true"><span class="sym">{{ p.symbol }}</span>@if (p.zustand === 'offen') {<span class="plus">+</span>}</span>
          <span class="name">{{ p.name }}<span class="visually-hidden">{{ p.zusatz }}</span></span>
        </button>
      }
    </div>
    @if (zu()) {
      <button type="button" class="zu" (click)="ausblenden.emit()" [attr.aria-label]="AUSBLENDEN" data-testid="weg-zu">×</button>
    }
    <p class="visually-hidden" role="status" data-testid="wegweiser-status">{{ status() }}</p>
  `,
  styleUrls: ['./wegweiser.component.css'],
})
export class WegweiserComponent {
  readonly NAME = WEGWEISER_NAME;
  readonly AUSBLENDEN = WEGWEISER_AUSBLENDEN;
  /** Mit Konto: Mitschreiben wählt die Richtung, sonst öffnet es die Vorschau. */
  readonly angemeldet = input(false);
  /** Ob das „×“ dasteht (mit Konto). */
  readonly zu = input(false);
  /** Eine Richtung wurde gewählt (nach dem Merken). */
  readonly gewaehlt = output<Richtung>();
  readonly ausblenden = output<void>();

  private readonly richtung = inject(RichtungService);
  private readonly rundgang = inject(RundgangService);
  private readonly kampagnenwort = inject(KampagnenwortService);
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);

  /** Was `role="status"` nach dem letzten Wechsel sagt. */
  readonly status = signal('');
  /** Welche Perle den Tab-Stopp trägt: die gewählte, nach Pfeiltasten die zuletzt erreichte. */
  private readonly wanderung = signal<Richtung | null>(null);
  readonly fokus = computed(() => this.wanderung() ?? this.richtung.jetzt());

  readonly perlen = computed(() => {
    const jetzt = this.richtung.jetzt();
    const an = this.richtung.an();
    return RICHTUNGEN.map((r) => {
      const zustand = perlenZustand(r, jetzt, an);
      return { r, zustand, name: RICHTUNG_NAME[r], symbol: RICHTUNG_SYMBOL[r], zusatz: ZUSATZ[zustand] };
    });
  });

  waehlen(r: Richtung): void {
    this.wanderung.set(null);
    // Erster Weg (`k_erster_weg`): der Tipp auf die Perle, auch wenn er ohne Konto die Vorschau öffnet
    this.kampagnenwort.ersterSchritt(`perle_${r}`);
    if (r === 'mitschreiben' && !this.angemeldet()) {
      // Ohne Konto zeigt Selbst beitragen die Bilder mit Konto-Angebot (/mit-konto). Entschieden
      // beim Review von #1088 (Befund 7): Die Perle bleibt ein Radio und wählt hier nicht, sondern
      // öffnet die Vorschau mit Konto; so lassen.
      void this.rundgang.starten('mitmachen');
      return;
    }
    const { neu, rundgang } = this.richtung.waehlen(r);
    this.status.set(wechselSatz(r, neu));
    this.gewaehlt.emit(r);
    if (rundgang) {
      // Der Rundgang wartet selbst kurz, bis sein Ziel (die neue Ziel-Karte) steht
      void this.rundgang.starten(RICHTUNG_RUNDGANG[r]);
    }
  }

  taste(e: KeyboardEvent): void {
    const schritt = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }[e.key];
    const i = RICHTUNGEN.indexOf(this.fokus());
    const ziel =
      e.key === 'Home'
        ? RICHTUNGEN[0]
        : e.key === 'End'
          ? RICHTUNGEN[RICHTUNGEN.length - 1]
          : schritt
            ? RICHTUNGEN[(i + schritt + RICHTUNGEN.length) % RICHTUNGEN.length]
            : null;
    if (!ziel) {
      return;
    }
    e.preventDefault();
    this.wanderung.set(ziel);
    this.host.nativeElement.querySelector<HTMLElement>(`[data-richtung="${ziel}"]`)?.focus();
  }
}
