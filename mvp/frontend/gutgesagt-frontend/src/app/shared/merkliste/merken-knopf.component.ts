import { ChangeDetectionStrategy, Component, Input, computed, effect, inject, signal } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { CommonModule } from '@angular/common';
import { MatButtonModule } from '@angular/material/button';
import { MatIconModule } from '@angular/material/icon';
import { MatSnackBar } from '@angular/material/snack-bar';
import { nutzerMeldung } from '../../shared/buehne/nutzer-meldung';
import { BuehneService } from '../../shared/buehne/buehne.service';
import { MatTooltipModule } from '@angular/material/tooltip';

import { Router } from '@angular/router';

import { AuthService } from '../../auth/auth.service';
import { MEINE_TAB_PARAM } from '../../services/navigation.service';
import { PAGE_TITLES, ROUTES } from '../constants/app.constants';
import { MerklisteService } from '../../services/merkliste.service';

export const MERKEN_TEXTE = {
  merken: 'Merken',
  gemerkt: 'Gemerkt',
  // Wo es steht, mit dem Namen aus dem Kopf (Tester 17.12.2026 suchte „Gemerkt“ vergeblich)
  gemerktMeldung: `Gemerkt. Steht in „${PAGE_TITLES.MEINE_BEITRAEGE}“ unter „Gemerkt“.`,
  ansehen: 'Ansehen',
  entferntMeldung: 'Aus der Merkliste entfernt.',
  voll: 'Deine Merkliste ist voll. Entferne erst einen Beitrag.',
  fehler: 'Das hat gerade nicht geklappt. Versuch es noch einmal.',
} as const;

/**
 * Der Knopf „Merken“ (#758): Symbol mit Wort, nach dem Tippen „Gemerkt“. Mit ``symbol``
 * nur das Lesezeichen als runder Knopf in der Aktionsleiste der Karte (09.12.): ausgefuellt,
 * wenn gemerkt; Wort als Tooltip und Name, der Zustand zusaetzlich in aria-pressed. Nur angemeldet, mit Art.-9-Einwilligung und mit eingeschaltetem Schalter
 * `merkliste`; sonst
 * steht nichts da. Keine Zahl: Wie oft andere etwas gemerkt haben, zeigt Gut gesagt nicht.
 */
@Component({
  selector: 'app-merken-knopf',
  standalone: true,
  imports: [CommonModule, MatButtonModule, MatIconModule, MatTooltipModule],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <button *ngIf="sichtbar() && symbol" mat-icon-button type="button" class="merken-knopf merken-symbol"
            [class.ist-gemerkt]="gemerkt()" [attr.aria-pressed]="gemerkt()" [attr.aria-busy]="laeuft() || null"
            [attr.aria-label]="gemerkt() ? texte.gemerkt : texte.merken"
            [matTooltip]="gemerkt() ? texte.gemerkt : texte.merken" matTooltipPosition="above"
            (click)="umschalten(); $event.stopPropagation()">
      <mat-icon aria-hidden="true">{{ gemerkt() ? 'bookmark' : 'bookmark_border' }}</mat-icon>
    </button>
    <button *ngIf="sichtbar() && !symbol" mat-button type="button" class="merken-knopf"
            [class.ist-gemerkt]="gemerkt()" [attr.aria-pressed]="gemerkt()" [attr.aria-busy]="laeuft() || null" (click)="umschalten()">
      <mat-icon aria-hidden="true">{{ gemerkt() ? 'bookmark' : 'bookmark_border' }}</mat-icon>
      <span>{{ gemerkt() ? texte.gemerkt : texte.merken }}</span>
    </button>
  `,
  styles: [
    `
      :host { display: contents; }
      .merken-knopf { min-height: 44px; min-width: 44px; padding: 0 12px; color: var(--akzent-schrift); }
      .merken-knopf mat-icon { margin-right: 6px; }
      .merken-knopf.ist-gemerkt { font-weight: 700; }
      /* Wie Teilen und ⋮ daneben: 40 px, am Handy 44 px (B7); gemerkt in der Akzentfarbe */
      .merken-symbol { width: 40px; height: 40px; min-width: 40px; min-height: 40px; padding: 0;
        display: flex; align-items: center; justify-content: center; color: var(--text-leise); }
      .merken-symbol mat-icon { margin: 0; font-size: 24px; width: 24px; height: 24px; }
      .merken-symbol.ist-gemerkt { color: var(--akzent-schrift); }
      .merken-symbol:hover { background-color: var(--mulde); }
      @media (max-width: 599px) {
        .merken-symbol { width: 44px; height: 44px; min-width: 44px; min-height: 44px; }
      }
    `,
  ],
})
export class MerkenKnopfComponent {
  @Input({ required: true }) set inhaltId(id: string) {
    this.id.set(id);
  }

  /** Nur das Lesezeichen, ohne Wort (Aktionsleiste der Karte). */
  @Input() symbol = false;

  readonly texte = MERKEN_TEXTE;
  private readonly merkliste = inject(MerklisteService);
  private readonly auth = inject(AuthService);
  private readonly snackBar = inject(MatSnackBar);
  private readonly buehne = inject(BuehneService);
  private readonly router = inject(Router);
  private readonly id = signal('');
  private readonly nutzer = toSignal(this.auth.userInfo$, { initialValue: this.auth.getUserInfo() });
  readonly laeuft = signal(false);

  // Nur mit Einwilligung: Ohne sie sperrt das Backend die Liste, und ein Knopf, der nur den
  // Hinweis zur Einwilligung ausloest, draengte (wie „Ja, gepostet“).
  readonly sichtbar = computed(() => this.merkliste.bereit() && !!this.nutzer()?.isAuthenticated && !!this.id());
  readonly gemerkt = computed(() => {
    this.merkliste.eintraege();
    return this.merkliste.istGemerkt(this.id());
  });

  constructor() {
    // Erst wenn der Knopf sichtbar ist, die Liste holen (einmal fuer alle Karten)
    effect(() => {
      if (this.sichtbar()) {
        this.merkliste.sicherstellen();
      }
    });
  }

  umschalten(): void {
    if (!this.sichtbar() || this.laeuft()) {
      return;
    }
    this.laeuft.set(true);
    this.merkliste.umschalten(this.id()).subscribe({
      next: (gemerkt) => {
        this.laeuft.set(false);
        if (!gemerkt) {
          nutzerMeldung(this.buehne, this.snackBar, this.texte.entferntMeldung, 'OK', { duration: 5000 });
          return;
        }
        // „Ansehen“ öffnet in „Meine Antworten“ gleich den Reiter „Gemerkt“ (?tab=gemerkt)
        this.snackBar
          .open(this.texte.gemerktMeldung, this.texte.ansehen, { duration: 8000 })
          .onAction()
          .subscribe(() => void this.router.navigate([ROUTES.MEINE_BEITRAEGE], { queryParams: { [MEINE_TAB_PARAM]: 'gemerkt' } }));
      },
      error: (fehler) => {
        this.laeuft.set(false);
        nutzerMeldung(this.buehne, this.snackBar, fehler?.status === 409 ? this.texte.voll : this.texte.fehler, 'OK', { duration: 8000 }, true);
      },
    });
  }
}
