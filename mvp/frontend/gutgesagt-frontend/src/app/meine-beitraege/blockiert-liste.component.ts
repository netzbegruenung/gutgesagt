import { DatePipe } from '@angular/common';
import { ChangeDetectionStrategy, Component, Injector, effect, inject, signal, untracked } from '@angular/core';
import { MatButtonModule } from '@angular/material/button';
import { MatIconModule } from '@angular/material/icon';
import { MatSnackBar } from '@angular/material/snack-bar';
import { nutzerMeldung } from '../shared/buehne/nutzer-meldung';
import { BuehneService } from '../shared/buehne/buehne.service';
import { Blockiert, BLOCKIEREN_SCHALTER, BlockierenService } from '../services/blockieren.service';
import { FunktionenService } from '../services/funktionen.service';
import { fokusDanach } from '../shared/fokus-danach';

/**
 * „Blockiert“ in „Meine Beiträge“ (Schalter blockieren, Glossar „Blockieren“): wen ich
 * blockiere, je mit „Aufheben“. Leer oder ohne Schalter steht hier nichts. Lädt nach jedem
 * Blockieren und Aufheben selbst nach (BlockierenService.geaendert).
 */
@Component({
  selector: 'app-blockiert-liste',
  standalone: true,
  imports: [DatePipe, MatButtonModule, MatIconModule],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @if (an() && fehler()) {
      <p class="blockiert blockiert-fehler" role="status" data-testid="blockiert-fehler">Deine Liste „Blockiert“ lässt sich gerade nicht laden.</p>
    }
    @if (an() && eintraege().length) {
      <section class="blockiert" aria-labelledby="blockiert-titel" data-testid="blockiert-liste">
        <h2 id="blockiert-titel"><mat-icon aria-hidden="true">block</mat-icon>Blockiert</h2>
        <ul>
          @for (e of eintraege(); track e.id) {
            <li data-testid="blockiert-eintrag">
              <span class="wer">{{ e.name || 'Mitglied' }}</span>
              <span class="seit">seit {{ e.angelegt_am | date: 'dd.MM.yyyy' }}</span>
              <button mat-stroked-button type="button" class="aufheben" [disabled]="aufhebend() === e.id"
                      [attr.aria-label]="'Blockierung von ' + (e.name || 'Mitglied') + ' aufheben'" (click)="aufheben(e, $event)">
                Aufheben
              </button>
            </li>
          }
        </ul>
      </section>
    }
  `,
  styles: [
    `
      .blockiert {
        margin-top: 24px;
        padding: var(--spacing-sm) var(--spacing-md);
        border: 1px solid var(--feldrand);
        border-radius: var(--border-radius-medium);
        background: var(--flaeche);
      }
      h2 {
        display: flex;
        align-items: center;
        gap: 8px;
        margin: 0 0 8px;
        font-family: PTSans-bold, Roboto, sans-serif;
        font-size: var(--schrift-text);
      }
      ul {
        list-style: none;
        margin: 0;
        padding: 0;
      }
      li {
        display: flex;
        flex-wrap: wrap;
        align-items: center;
        gap: 4px 12px;
        padding: 6px 0;
      }
      li + li {
        border-top: 1px solid var(--feldrand);
      }
      .wer {
        font-weight: 600;
      }
      .seit {
        flex: 1;
        font-size: 14px;
      }
      .aufheben {
        min-height: 44px;
      }
    `,
  ],
})
export class BlockiertListeComponent {
  private readonly injector = inject(Injector);
  /** Erst mit Schalter geholt: Ohne ihn fragt die Seite nichts. */
  private get dienst(): BlockierenService {
    return this.injector.get(BlockierenService);
  }
  private readonly snackBar = inject(MatSnackBar);
  private readonly buehne = inject(BuehneService);
  readonly an = inject(FunktionenService).an(BLOCKIEREN_SCHALTER);
  readonly eintraege = signal<Blockiert[]>([]);
  readonly aufhebend = signal<string | null>(null);
  readonly fehler = signal(false);

  constructor() {
    effect(() => {
      // Nach jedem Blockieren und Aufheben neu, nur mit Schalter
      if (!this.an()) return;
      this.dienst.geaendert();
      untracked(() => this.laden());
    });
  }

  private laden(): void {
    this.dienst.liste().subscribe({
      next: (antwort) => {
        this.fehler.set(false);
        this.eintraege.set(antwort.blockiert);
      },
      // Ohne Liste ein kurzer Hinweis, sonst sähe es nach „niemand blockiert“ aus
      error: () => {
        this.eintraege.set([]);
        this.fehler.set(true);
      },
    });
  }

  aufheben(eintrag: Blockiert, ereignis?: Event): void {
    if (this.aufhebend()) return;
    const zeile = (ereignis?.target as HTMLElement | undefined)?.closest('li');
    this.aufhebend.set(eintrag.id);
    this.dienst.aufheben(eintrag.id).subscribe({
      next: () => {
        this.aufhebend.set(null);
        // Fokus weiter, bevor die Zeile verschwindet (WCAG 2.4.3)
        if (zeile) fokusDanach(zeile);
        this.eintraege.update((liste) => liste.filter((e) => e.id !== eintrag.id));
      },
      error: () => {
        this.aufhebend.set(null);
        nutzerMeldung(this.buehne, this.snackBar, 'Das hat nicht geklappt. Bitte versuch es gleich noch einmal.', 'OK', { duration: 6000 }, true);
      },
    });
  }
}
