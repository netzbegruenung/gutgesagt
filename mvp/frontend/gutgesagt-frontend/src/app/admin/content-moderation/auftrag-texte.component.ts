import { ChangeDetectorRef, Component, EventEmitter, Input, Output, inject } from '@angular/core';
import { MatButtonModule } from '@angular/material/button';
import { MatDialog, MatDialogModule } from '@angular/material/dialog';
import { filter } from 'rxjs';
import { EigenerTextComponent } from '../../eigene-texte/eigener-text.component';
import { EigenerText } from '../../eigene-texte/eigene-texte.service';
import { schluessel, typName } from '../../eigene-texte/eigene-texte.texte';
import { LoeschVorgang, ModerationService } from '../../services/moderation.service';
import {
  BestaetigungsDialogComponent,
  BestaetigungsDialogDaten,
} from '../../shared/components/bestaetigungs-dialog/bestaetigungs-dialog.component';

export const GANZ_LOESCHEN_FRAGE: BestaetigungsDialogDaten = {
  titel: 'Text ganz löschen?',
  text: 'Der Text ist danach überall weg. Das lässt sich nicht rückgängig machen.',
  ja: 'Ganz löschen',
  nein: 'Abbrechen',
  warnung: true,
};

/**
 * Die Texte der Person am Löschauftrag oder Löschantrag, mit vollem Wortlaut und einzeln ganz
 * löschbar: die Durchsicht vor dem Ausführen, wenn die Person nicht selbst bestätigt hat
 * (docs/LOESCHKONZEPT.md).
 */
@Component({
  selector: 'app-auftrag-texte',
  standalone: true,
  imports: [MatButtonModule, MatDialogModule, EigenerTextComponent],
  template: `
    <button mat-stroked-button type="button" class="ansehen" [attr.aria-expanded]="offen" (click)="umschalten()">
      {{ offen ? 'Texte zuklappen' : 'Texte ansehen' }}
    </button>
    @if (offen) {
      @if (fehler) {
        <p class="fehler" role="alert">{{ fehler }}</p>
        <button mat-button type="button" (click)="laden()">Noch einmal laden</button>
      }
      @if (texte === null) {
        @if (!fehler) { <p role="status">Texte werden geladen …</p> }
      } @else {
        <p role="status">{{ texte.length === 0 ? 'Keine Texte mehr gespeichert.' : texte.length + ' Texte, alle angezeigt.' }}</p>
        <ul>
          @for (text of texte; track schluessel(text)) {
            <li data-testid="auftrag-text">
              <app-eigener-text [text]="text">
                @if (text.waehlbar && !text.bleibt_ohnehin) {
                  <button mat-stroked-button color="warn" type="button" [disabled]="loeschend !== null" (click)="loeschen(text)">
                    Ganz löschen<span class="visually-hidden">: {{ typName(text) }} „{{ text.titel }}“</span>
                  </button>
                } @else if (!text.waehlbar) {
                  <span>wird mit dem Ausführen gelöscht</span>
                }
              </app-eigener-text>
            </li>
          }
        </ul>
      }
    }
  `,
  styles: [`
    :host { display: block; min-width: 0; }
    ul { list-style: none; margin: 0; padding: 0; }
    li { padding: 12px 0; border-top: 1px solid var(--feldrand); }
    .fehler { color: var(--fehler); }
  `],
})
export class AuftragTexteComponent {
  private readonly moderation = inject(ModerationService);
  private readonly dialog = inject(MatDialog);
  private readonly cdr = inject(ChangeDetectorRef);

  @Input({ required: true }) vorgang!: LoeschVorgang;
  @Input({ required: true }) id!: string;
  /** Die Texte sind vollständig geladen und angezeigt. */
  @Output() gesehen = new EventEmitter<void>();

  readonly schluessel = schluessel;
  readonly typName = typName;
  offen = false;
  texte: EigenerText[] | null = null;
  fehler = '';
  loeschend: string | null = null;

  umschalten(): void {
    this.offen = !this.offen;
    if (this.offen) this.laden();
  }

  laden(meldung = ''): void {
    this.fehler = meldung;
    this.moderation.loeschTexte(this.vorgang, this.id).subscribe({
      next: (antwort) => {
        this.texte = antwort.eintraege;
        this.gesehen.emit();
        this.cdr.markForCheck();
      },
      error: () => {
        this.texte = null;
        this.fehler = 'Die Texte ließen sich nicht vollständig laden.';
        this.cdr.markForCheck();
      },
    });
  }

  loeschen(text: EigenerText): void {
    this.dialog
      .open(BestaetigungsDialogComponent, { data: GANZ_LOESCHEN_FRAGE, autoFocus: 'dialog' })
      .afterClosed()
      .pipe(filter((ja) => ja === true))
      .subscribe(() => {
        this.loeschend = schluessel(text);
        this.moderation.loeschTextLoeschen(this.vorgang, this.id, { art: text.art, id: text.id }).subscribe({
          next: () => {
            this.loeschend = null;
            this.laden();
          },
          error: () => {
            this.loeschend = null;
            this.laden('Der Text ließ sich nicht löschen. Bitte versuch es noch einmal.');
          },
        });
      });
  }
}
