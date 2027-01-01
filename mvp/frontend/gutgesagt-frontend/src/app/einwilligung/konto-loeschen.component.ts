import { DatePipe } from '@angular/common';
import { ChangeDetectionStrategy, Component, OnInit, inject, signal } from '@angular/core';
import { MatButtonModule } from '@angular/material/button';
import { MatDialog, MatDialogModule } from '@angular/material/dialog';
import { MatIconModule } from '@angular/material/icon';
import { Router, RouterLink } from '@angular/router';
import { LEGAL_ENTITY } from '../shared/legal-entity';
import {
  BestaetigungsDialogComponent,
  BestaetigungsDialogDaten,
} from '../shared/components/bestaetigungs-dialog/bestaetigungs-dialog.component';
import { KONTO_LOESCHEN_ANKER, KontoLoeschenService, LoeschantragStand } from './konto-loeschen.service';

export const KONTO_LOESCHEN_FRAGE: BestaetigungsDialogDaten = {
  titel: 'Konto löschen?',
  text:
    'Wir löschen dein Konto unverzüglich, spätestens nach einem Monat. Deine Beiträge bleiben, aber ohne deinen Namen. ' +
    'Danach wirst du abgemeldet. Macht dich ein Beitrag erkennbar, schreib uns, dann löschen wir ihn ganz. ' +
    'Vorher zeigen wir dir deine Texte, und du wählst, was ganz gelöscht wird.',
  link: { text: 'Deine Rechte', pfad: '/datenschutz', fragment: 'deine-rechte' },
  ja: 'Weiter',
  nein: 'Abbrechen',
  warnung: true,
};

type Zustand = 'laedt' | 'offen' | 'beantragt';

/**
 * „Konto löschen“ auf den Datenschutz-Einstellungen (App-Stores 09.12.2026: Apple 5.1.1(v),
 * Play „Kontolöschung“). Ein Knopf, eine Rückfrage, dann „Was soll ganz weg?“ (eigene-texte), dort
 * der Löschantrag und die Abmeldung.
 * Die Löschung selbst führt ein Admin nach dem Löschkonzept aus (Glossar „Löschantrag“).
 * Ist schon beantragt, steht statt des Knopfs das Datum und die Frist.
 */
@Component({
  selector: 'app-konto-loeschen',
  standalone: true,
  imports: [DatePipe, MatButtonModule, MatDialogModule, MatIconModule, RouterLink],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <section class="konto-loeschen" [id]="anker" tabindex="-1" aria-labelledby="konto-loeschen-titel" data-testid="konto-loeschen">
      <mat-icon class="konto-loeschen-symbol" aria-hidden="true">person_remove</mat-icon>
      <div class="konto-loeschen-text">
        <h2 id="konto-loeschen-titel">Konto löschen</h2>
        @switch (zustand()) {
          @case ('beantragt') {
            <p role="status" data-testid="konto-loeschen-beantragt">
              Beantragt am {{ stand()?.beantragt_am | date: 'dd.MM.yyyy' }}. Wir löschen dein Konto spätestens
              bis {{ stand()?.frist | date: 'dd.MM.yyyy' }}. Wenn wir eine bestätigte Adresse von dir haben, schreiben wir dir eine kurze Mail, sobald es erledigt ist.
            </p>
            <p><a routerLink="/einwilligung/texte" [queryParams]="{ anlass: 'konto' }" data-testid="konto-loeschen-texte">Deine Texte ansehen und einzelne ganz löschen</a></p>
            <p class="konto-loeschen-zurueck">Doch nicht? Schreib an <a [href]="'mailto:' + kontaktMail">{{ kontaktMail }}</a>.</p>
          }
          @default {
            <p>Deine Beiträge bleiben, aber ohne deinen Namen.</p>
          }
        }
      </div>
      @if (zustand() !== 'beantragt' && zustand() !== 'laedt') {
        <button mat-stroked-button color="warn" type="button" class="konto-loeschen-knopf" (click)="loeschenKlick()">
          Konto löschen
        </button>
      }
    </section>
  `,
  styles: [
    `
      :host {
        display: block;
        max-width: 640px;
        margin: 0 auto 24px;
      }
      .konto-loeschen {
        display: grid;
        grid-template-columns: 32px minmax(0, 1fr) auto;
        align-items: center;
        gap: 4px 12px;
        padding: var(--spacing-sm) var(--spacing-md);
        border: 1px solid var(--feldrand);
        border-radius: var(--border-radius-medium);
        background: var(--flaeche);
      }
      .konto-loeschen:focus {
        outline: none;
      }
      @media (max-width: 479px) {
        .konto-loeschen {
          grid-template-columns: 32px minmax(0, 1fr);
        }
        .konto-loeschen-knopf {
          grid-column: 2;
          justify-self: start;
        }
      }
      .konto-loeschen-symbol {
        width: 32px;
        height: 32px;
        font-size: 32px;
        color: var(--text-leise, var(--text));
      }
      h2 {
        margin: 0;
        font-family: PTSans-bold, Roboto, sans-serif;
        font-size: var(--schrift-text);
        line-height: 1.3;
      }
      .konto-loeschen-zurueck {
        margin-top: 4px;
      }
      p a {
        color: var(--akzent-schrift);
      }
      p {
        margin: 0;
        font-size: 14px;
        line-height: 1.4;
      }
      .konto-loeschen-knopf {
        min-height: 44px;
      }
    `,
  ],
})
export class KontoLoeschenComponent implements OnInit {
  private readonly konto = inject(KontoLoeschenService);
  private readonly router = inject(Router);
  private readonly dialog = inject(MatDialog);

  readonly anker = KONTO_LOESCHEN_ANKER;
  readonly kontaktMail = LEGAL_ENTITY.KONTAKT_MAIL;
  private angesprungen = false;
  readonly zustand = signal<Zustand>('laedt');
  readonly stand = signal<LoeschantragStand | null>(null);
  private rueckfrageOffen = false;

  ngOnInit(): void {
    this.konto.stand().subscribe({
      next: (stand) => {
        this.setzen(stand);
        this.anspringen();
      },
      // Ohne Stand bleibt der Knopf: Beantragen ist wiederholbar
      error: () => {
        this.zustand.set('offen');
        this.anspringen();
      },
    });
  }

  /**
   * Aus dem Profilmenü (#konto-loeschen): Die Karte entsteht erst nach dem Laden der Seite,
   * der Router findet den Anker dann nicht mehr. Einmal hinscrollen und den Fokus setzen
   * (WCAG 2.4.3), wie datenschutz.component.ts beim Widerrufskasten.
   */
  private anspringen(): void {
    if (this.angesprungen || location.hash !== '#' + KONTO_LOESCHEN_ANKER) return;
    this.angesprungen = true;
    setTimeout(() => {
      const ziel = document.getElementById(KONTO_LOESCHEN_ANKER);
      ziel?.scrollIntoView({ block: 'start' });
      ziel?.focus({ preventScroll: true });
    });
  }

  loeschenKlick(): void {
    if (this.rueckfrageOffen || this.zustand() === 'beantragt') return;
    this.rueckfrageOffen = true;
    this.dialog
      .open(BestaetigungsDialogComponent, { data: KONTO_LOESCHEN_FRAGE, autoFocus: 'dialog' })
      .afterClosed()
      .subscribe((ja) => {
        this.rueckfrageOffen = false;
        if (ja === true) this.router.navigate(['/einwilligung/texte'], { queryParams: { anlass: 'konto' } });
      });
  }

  private setzen(stand: LoeschantragStand): void {
    this.stand.set(stand);
    this.zustand.set(stand.beantragt ? 'beantragt' : 'offen');
  }
}
