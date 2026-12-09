import { ChangeDetectionStrategy, ChangeDetectorRef, Component, Input, OnInit } from '@angular/core';
import { CommonModule } from '@angular/common';
import { MatCheckboxChange, MatCheckboxModule } from '@angular/material/checkbox';
import { RouterLink } from '@angular/router';

import { UpdateMailEinwilligungService } from './update-mail-einwilligung.service';

/**
 * Das Häkchen „Neuigkeiten per Mail“ (Update-Mail, Jura-Akte 09.12.2026) in den
 * Datenschutz-Einstellungen: eigener Wortlaut vom Server, nichts vorausgewählt, Haken setzen
 * willigt ein, Haken entfernen widerruft. Ohne Schalter update_mail erscheint es nur für
 * Personen mit gespeichertem Ja, und nur zum Widerrufen. Eine Einwilligungsfrage im Sinn des
 * Einwilligungs-Budgets ist es nicht: Es steht nur hier und taucht nirgends von selbst auf.
 */
@Component({
  selector: 'app-update-mail-einwilligung',
  standalone: true,
  imports: [CommonModule, MatCheckboxModule, RouterLink],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div *ngIf="sichtbar(stand$ | async) as stand" class="update-mail" data-testid="update-mail-einwilligung">
      <h3 class="titel">Neuigkeiten per Mail</h3>
      <mat-checkbox
        [checked]="stand.eingewilligt"
        [disabled]="speichert || (!stand.aktiv && !stand.eingewilligt)"
        (change)="aendern($event)"
        data-testid="update-mail-haekchen">
        {{ stand.aktueller_wortlaut.text }}
      </mat-checkbox>
      <!-- Jura F2: der Absatz der Datenschutzerklärung zum Häkchen -->
      <a class="mehr" routerLink="/datenschutz" fragment="neuigkeiten-per-mail"
        aria-label="Mehr dazu: Neuigkeiten per Mail in der Datenschutzerklärung">Mehr dazu</a>
      <!-- Immer da, damit Screenreader den neuen Stand ansagen (WCAG 4.1.3) -->
      <p role="status" class="stand" [class.fehler]="fehler">{{ meldung }}</p>
    </div>
  `,
  styles: [
    `
      .update-mail {
        font-size: 14px;
      }
      .titel {
        margin: 16px 0 4px;
        font-size: 1rem;
      }
      .mehr {
        display: inline-block;
        margin-left: 40px;
        padding: 12px 0;
      }
      .stand {
        margin: 4px 0 0;
      }
      .stand:empty {
        margin: 0; /* leer, aber im Barrierebaum: sonst sagt der Screenreader die erste Meldung nicht an */
      }
      .fehler {
        color: var(--fehler);
      }
    `,
  ],
})
export class UpdateMailEinwilligungComponent implements OnInit {
  /** false, wenn die Seite den Stand schon selbst lädt (Datenschutz-Einstellungen). */
  @Input() selbstLaden = true;
  readonly stand$ = this.dienst.stand$;
  speichert = false;
  fehler = false;
  meldung = '';

  constructor(
    private dienst: UpdateMailEinwilligungService,
    private cdr: ChangeDetectorRef,
  ) {}

  ngOnInit(): void {
    if (this.selbstLaden) this.dienst.laden().subscribe();
  }

  /** Mit Schalter immer; ohne nur, solange ein Ja zu widerrufen ist (oder gerade widerrufen wurde). */
  sichtbar<T extends { aktiv: boolean; eingewilligt: boolean }>(stand: T | null | undefined): T | null {
    if (!stand) return null;
    if (stand.aktiv || stand.eingewilligt || this.widerrufenOhneSchalter) return stand;
    return null;
  }

  private widerrufenOhneSchalter = false;

  aendern(ereignis: MatCheckboxChange): void {
    this.speichert = true;
    this.fehler = false;
    this.meldung = '';
    const ja = ereignis.checked;
    this.dienst.setzen(ja).subscribe((ok) => {
      this.speichert = false;
      this.fehler = !ok;
      if (ok) {
        if (!ja) this.widerrufenOhneSchalter = true;
        this.meldung = ja ? 'Neuigkeiten per Mail sind eingeschaltet.' : 'Neuigkeiten per Mail sind abbestellt.';
      } else {
        this.meldung = 'Das hat nicht geklappt. Bitte versuch es noch einmal.';
        // Der Haken springt zurück auf den gespeicherten Stand.
        ereignis.source.checked = !ja;
      }
      this.cdr.markForCheck();
    });
  }
}
