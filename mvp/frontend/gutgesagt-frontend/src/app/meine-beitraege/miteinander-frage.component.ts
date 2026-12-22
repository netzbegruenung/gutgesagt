import { ChangeDetectionStrategy, ChangeDetectorRef, Component, ElementRef, Input, ViewChild, inject } from '@angular/core';
import { CommonModule } from '@angular/common';
import { MatButtonModule } from '@angular/material/button';
import { RouterLink } from '@angular/router';

import { MiteinanderArt, MiteinanderFrage, MiteinanderService } from '../services/miteinander.service';

export const MITEINANDER_MITMACHEN = 'Mitmachen';
export const MITEINANDER_JA = 'Ja, ich mache mit';
export const MITEINANDER_NEIN = 'Nein, lieber nicht';
export const MITEINANDER_RAUS = 'Nicht mehr mitmachen';

let naechsteNummer = 0;

/**
 * Die Frage zu einem der drei Teile (kleine Rangliste, Rangliste im Team, Herausforderung):
 * ein Satz und „Mitmachen“; erst dahinter der volle Wortlaut mit zwei gleichwertigen Knöpfen,
 * nichts vorbelegt. Nach einem Ja steht hier „Nicht mehr mitmachen“, das sofort wirkt.
 */
@Component({
  selector: 'app-miteinander-frage',
  standalone: true,
  imports: [CommonModule, MatButtonModule, RouterLink],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <ng-container *ngIf="!frage.ja">
      <p class="satz">{{ satz }}</p>
      <button *ngIf="!offen" #frageKnopf mat-stroked-button type="button" data-testid="mitmachen"
              [attr.aria-label]="mitmachen + ': ' + thema" (click)="oeffnen()">{{ mitmachen }}</button>
      <div *ngIf="offen" class="wortlaut" role="group" [attr.aria-labelledby]="id" data-testid="wortlaut">
        <p #wortlaut [id]="id" tabindex="-1">{{ frage.text }}</p>
        <p><a routerLink="/datenschutz" [fragment]="fragment[art]" target="_blank" rel="noopener">Mehr dazu in der Datenschutzerklärung</a></p>
        <div class="knoepfe">
          <button mat-stroked-button type="button" data-testid="ja" [disabled]="speichert" (click)="antworten(true)">{{ ja }}</button>
          <button mat-stroked-button type="button" data-testid="nein" [disabled]="speichert" (click)="schliessen()">{{ nein }}</button>
        </div>
      </div>
    </ng-container>
    <button *ngIf="frage.ja" mat-button type="button" class="raus" data-testid="raus" [disabled]="speichert"
            [attr.aria-label]="raus + ': ' + thema" (click)="antworten(false)">{{ raus }}</button>
    <p #status role="status" class="status" tabindex="-1">{{ ansage }}</p>
    <p *ngIf="fehler" role="alert" class="fehler">Das hat nicht geklappt. Bitte versuch es noch einmal.</p>
  `,
  styles: [
    `
      :host { display: block; }
      p { margin: 0 0 8px; font-size: 14px; }
      .satz { color: var(--text-leise); }
      .wortlaut { padding: 12px 16px; border: 1px solid var(--feldrand); border-radius: 8px; }
      .wortlaut p:focus { outline: none; }
      .knoepfe { display: flex; flex-wrap: wrap; gap: 8px; }
      .status:focus { outline: none; }
      .status:empty { display: none; }
      .fehler { margin-top: 8px; color: var(--fehler); }
    `,
  ],
})
export class MiteinanderFrageComponent {
  @Input({ required: true }) art!: MiteinanderArt;
  @Input({ required: true }) frage!: MiteinanderFrage;
  /** Worum es geht, in einem Satz, vor dem Ja. */
  @Input({ required: true }) satz!: string;
  /** Kurzname für Screenreader, etwa „Rangliste im Team BDK“. */
  @Input({ required: true }) thema!: string;
  @Input() mitgliedschaftId?: string;
  /** Knopf vor dem Wortlaut. */
  @Input() mitmachen = MITEINANDER_MITMACHEN;

  readonly ja = MITEINANDER_JA;
  readonly nein = MITEINANDER_NEIN;
  readonly raus = MITEINANDER_RAUS;
  readonly id = `miteinander-wortlaut-${++naechsteNummer}`;
  /** Absatz der Datenschutzerklärung je Teil. */
  readonly fragment: Record<MiteinanderArt, string> = {
    klein: 'rangliste-klein',
    team: 'rangliste-team',
    herausforderung: 'herausforderung',
  };
  offen = false;
  speichert = false;
  fehler = false;
  ansage = '';
  /** Nach einer Antwort verschwindet der Knopf; der Fokus geht auf die Ansage. */
  @ViewChild('status') private status?: ElementRef<HTMLElement>;
  @ViewChild('frageKnopf', { read: ElementRef }) private frageKnopf?: ElementRef<HTMLElement>;
  @ViewChild('wortlaut') private wortlaut?: ElementRef<HTMLElement>;

  private readonly service = inject(MiteinanderService);
  private readonly cdr = inject(ChangeDetectorRef);

  oeffnen(): void {
    this.offen = true;
    this.cdr.detectChanges();
    this.wortlaut?.nativeElement.focus();
  }

  /** „Nein, lieber nicht“ vor einem Ja: nichts zu speichern, zurück zum Knopf. */
  schliessen(): void {
    this.offen = false;
    this.cdr.detectChanges();
    this.frageKnopf?.nativeElement.focus();
  }

  antworten(ja: boolean): void {
    if (this.speichert) {
      return;
    }
    this.speichert = true;
    this.fehler = false;
    this.ansage = '';
    this.service.antworten(this.art, ja, this.frage.wortlaut, this.mitgliedschaftId).subscribe({
      next: () => {
        this.speichert = false;
        this.offen = false;
        this.ansage = ja ? 'Du machst mit.' : 'Du machst nicht mehr mit.';
        this.cdr.detectChanges();
        this.status?.nativeElement.focus();
      },
      error: () => {
        this.speichert = false;
        this.fehler = true;
        this.cdr.markForCheck();
      },
    });
  }
}
