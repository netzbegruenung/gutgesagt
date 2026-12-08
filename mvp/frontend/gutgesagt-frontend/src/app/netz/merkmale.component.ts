import { ChangeDetectionStrategy, ChangeDetectorRef, Component, ElementRef, HostListener, Input, OnChanges, inject } from '@angular/core';
import { CommonModule } from '@angular/common';

import { SiegelComponent } from '../shared/components/siegel/siegel.component';
import { HERKUNFT, Merkmal } from './merkmale';

let laufendeNummer = 0;

/**
 * Merkmale als Reihe kleiner Knoepfe (GLOSSARY.md "Merkmal"): Art, Wert und ein Zeichen
 * fuer die Herkunft (✋ von Menschen, 📐 feste Regel, 📈 gezaehlt). Ein Klick oeffnet
 * darunter die Erklaerung, Escape oder × schliesst sie und gibt den Fokus zurueck.
 */
@Component({
  selector: 'app-merkmale',
  standalone: true,
  imports: [CommonModule, SiegelComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="merkmale" *ngIf="merkmale.length">
      <h2 *ngIf="titel" class="m-titel">{{ titel }}</h2>
      <ul class="m-reihe" role="list">
        <li *ngFor="let m of merkmale; trackBy: nachSchluessel">
          <button type="button" class="merkmal" [class.offen]="offen === m.schluessel"
                  [attr.data-merkmal]="m.schluessel" [attr.aria-expanded]="offen === m.schluessel"
                  [attr.aria-controls]="offen === m.schluessel ? erklaerungId : null" (click)="umschalten(m.schluessel)">
            <span class="m-zeichen" aria-hidden="true">
              <img *ngIf="m.motiv; else ohneMotiv" [src]="m.motiv" alt="" width="20" height="20">
              <ng-template #ohneMotiv>
                <app-siegel *ngIf="m.siegel !== undefined; else zeichen" [guete]="m.siegel ?? null"></app-siegel>
                <ng-template #zeichen>{{ m.zeichen }}</ng-template>
              </ng-template>
            </span>
            <span class="m-text"><span class="m-art">{{ m.art }}</span><span class="m-wert">{{ m.wert }}</span></span>
            <span class="m-herkunft" aria-hidden="true">{{ herkunft[m.herkunft].zeichen }}</span>
            <span class="cdk-visually-hidden">, {{ herkunft[m.herkunft].satz }}</span>
          </button>
        </li>
      </ul>
      <div *ngIf="offenes as m" class="m-erklaerung" [id]="erklaerungId" role="region" [attr.aria-label]="m.art + ': ' + m.wert">
        <div>
          <p class="e-titel"><strong>{{ m.art }}:</strong> {{ m.wert }}</p>
          <p class="e-satz">{{ m.erklaerung }}</p>
          <p class="e-herkunft"><span aria-hidden="true">{{ herkunft[m.herkunft].zeichen }}</span> {{ herkunft[m.herkunft].satz }}</p>
        </div>
        <button type="button" class="e-zu" aria-label="Erklärung schließen" (click)="schliessen()">×</button>
      </div>
      <p *ngIf="legende" class="m-legende">
        <span aria-hidden="true">✋</span> von Menschen · <span aria-hidden="true">📐</span> feste Regel ·
        <span aria-hidden="true">📈</span> gezählt
      </p>
    </div>
  `,
  styles: [
    `
      .merkmale { display: flex; flex-direction: column; gap: 8px; }
      .m-titel { margin: 0; font-size: 0.875rem; font-weight: 600; color: var(--text-leise); font-family: inherit; font-style: normal; }
      .m-reihe { display: flex; flex-wrap: wrap; gap: 8px; margin: 0; padding: 0; list-style: none; }
      .merkmal {
        display: inline-flex; align-items: center; gap: 8px; min-height: 44px; padding: 4px 10px 4px 8px;
        border: 1.5px solid var(--linie); border-radius: 12px; background: var(--flaeche); color: var(--text);
        font: inherit; text-align: left; cursor: pointer; transition: border-color 0.15s, transform 0.15s;
      }
      .merkmal:hover { border-color: var(--feldrand); transform: translateY(-1px); }
      .merkmal:focus-visible { outline: 3px solid var(--text); outline-offset: 2px; }
      .merkmal.offen { border-color: var(--akzent-tanne); }
      .m-zeichen { display: inline-flex; width: 24px; height: 24px; align-items: center; justify-content: center; font-size: 18px; }
      .m-zeichen app-siegel { display: block; width: 24px; height: 24px; }
      .m-text { display: flex; flex-direction: column; line-height: 1.15; }
      .m-art { font-size: 0.75rem; color: var(--text-leise); }
      .m-wert { font-weight: 600; font-size: 0.9375rem; }
      .m-herkunft { font-size: 13px; opacity: 0.85; }
      .m-erklaerung {
        display: flex; gap: 8px; align-items: flex-start; padding: 10px 12px; border-radius: 12px;
        border: 1.5px solid var(--akzent-tanne); background: var(--flaeche);
      }
      .m-erklaerung p { margin: 0 0 4px; line-height: 1.4; }
      .e-herkunft { font-size: 0.875rem; color: var(--text-leise); }
      .e-zu {
        margin-left: auto; min-width: 44px; min-height: 44px; border: 0; background: none; color: var(--text);
        font-size: 22px; cursor: pointer; border-radius: 8px;
      }
      .e-zu:focus-visible { outline: 3px solid var(--text); }
      .m-legende { margin: 0; font-size: 0.8125rem; color: var(--text-leise); }
      @media (prefers-reduced-motion: reduce) {
        .merkmal { transition: none; }
        .merkmal:hover { transform: none; }
      }
    `,
  ],
})
export class MerkmaleComponent implements OnChanges {
  @Input() merkmale: Merkmal[] = [];
  @Input() titel = '';
  /** Die Zeile, was ✋ 📐 📈 heissen; einmal je Seite. */
  @Input() legende = false;

  offen: string | null = null;
  readonly herkunft = HERKUNFT;
  readonly erklaerungId = `merkmal-erklaerung-${++laufendeNummer}`;
  private readonly host = inject(ElementRef<HTMLElement>);
  private readonly cdr = inject(ChangeDetectorRef);

  get offenes(): Merkmal | null {
    return this.merkmale.find((m) => m.schluessel === this.offen) ?? null;
  }

  ngOnChanges(): void {
    if (this.offen && !this.offenes) {
      this.offen = null;
    }
  }

  nachSchluessel(_: number, m: Merkmal): string {
    return m.schluessel;
  }

  umschalten(schluessel: string): void {
    this.offen = this.offen === schluessel ? null : schluessel;
  }

  schliessen(): void {
    const war = this.offen;
    this.offen = null;
    this.cdr.markForCheck();
    // Der Fokus geht an den Knopf zurueck, der die Erklaerung geoeffnet hat
    const knopf = (this.host.nativeElement as HTMLElement).querySelector<HTMLButtonElement>(`[data-merkmal="${war}"]`);
    knopf?.focus();
  }

  @HostListener('keydown.escape')
  escape(): void {
    if (this.offen) {
      this.schliessen();
    }
  }
}
