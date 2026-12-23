import { ChangeDetectionStrategy, ChangeDetectorRef, Component, ElementRef, HostListener, Input, OnChanges, inject } from '@angular/core';
import { CommonModule } from '@angular/common';

import { SiegelComponent } from '../shared/components/siegel/siegel.component';
import { HERKUNFT, Merkmal } from './merkmale';
import { ZeichenComponent } from '../shared/zeichen/zeichen.component';

let laufendeNummer = 0;

/** So viele Abzeichen und Werte stehen auf einen Blick, der Rest hinter "Mehr" (Sebastian 08.12.). */
export const ABZEICHEN_SICHTBAR = 3;
export const WERTE_SICHTBAR = 4;

/**
 * Merkmale wie eine Sammelkarte (GLOSSARY.md "Merkmal", Sebastian 08.12.): oben farbige
 * Abzeichen fuer die Art (Thema, Typ, Stil), darunter eine Werteleiste (Guete, Nutzung,
 * Herkuenfte, Laenge). Je Merkmal genau ein Symbol. Die Herkunft (✋ von Menschen, 📐 feste
 * Regel, 📈 gezaehlt) steht in der Erklaerung, die ein Klick darunter oeffnet; Escape oder ×
 * schliesst sie und gibt den Fokus zurueck.
 */
@Component({
  selector: 'app-merkmale',
  standalone: true,
  imports: [ZeichenComponent, CommonModule, SiegelComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="merkmale" *ngIf="merkmale.length">
      <h2 *ngIf="titel" class="m-titel">{{ titel }}</h2>
      <ul *ngIf="abzeichen.length" class="m-abzeichen" role="list">
        <li *ngFor="let m of abzeichenSichtbar; trackBy: nachSchluessel">
          <button type="button" class="abzeichen" [class.offen]="offen === m.schluessel" [style.--ton]="m.ton || null"
                  [attr.data-merkmal]="m.schluessel" [attr.aria-expanded]="offen === m.schluessel"
                  [attr.aria-controls]="offen === m.schluessel ? erklaerungId : null" (click)="umschalten(m.schluessel)">
            <span *ngIf="!ohneZeichen || m.motiv" class="a-symbol" aria-hidden="true">
              <img *ngIf="m.motiv; else zeichen" [src]="m.motiv" alt="" width="22" height="22">
              <ng-template #zeichen><app-zeichen [z]="m.zeichen" /></ng-template>
            </span>
            <span class="a-name"><span class="cdk-visually-hidden">{{ m.art }}: </span>{{ m.wert }}</span>
          </button>
        </li>
      </ul>
      <!-- Für Screenreader, an den Werten über aria-describedby (aria-description ist noch nicht verlässlich) -->
      <span *ngIf="legende && werte.length" class="cdk-visually-hidden" [id]="hinweisId">{{ HINWEIS }}</span>
      <ul *ngIf="werte.length" class="m-werte" role="list">
        <li *ngFor="let m of werteSichtbar; trackBy: nachSchluessel">
          <button type="button" class="wert" [class.offen]="offen === m.schluessel"
                  [attr.data-merkmal]="m.schluessel" [attr.aria-expanded]="offen === m.schluessel"
                  [attr.aria-describedby]="legende ? hinweisId : null"
                  [attr.aria-controls]="offen === m.schluessel ? erklaerungId : null" (click)="umschalten(m.schluessel)">
            <span class="w-zahl">
              <span *ngIf="!ohneZeichen || m.siegel !== undefined" class="w-symbol" aria-hidden="true">
                <app-siegel *ngIf="m.siegel !== undefined; else zeichen" [guete]="m.siegel ?? null"></app-siegel>
                <ng-template #zeichen><app-zeichen [z]="m.zeichen" /></ng-template>
              </span>
              <span class="w-wert">{{ m.kurz ?? m.wert }}</span>
            </span>
            <span class="w-art">{{ m.art }}</span>
            <span *ngIf="m.kurz" class="cdk-visually-hidden">: {{ m.wert }}</span>
            <!-- Die Kachel zeigt selbst, dass sie antippbar ist (17.12.2026: statt der Zeile darunter) -->
            <span class="w-pfeil" aria-hidden="true">›</span>
          </button>
        </li>
      </ul>
      <button *ngIf="versteckt" type="button" class="m-mehr" [attr.aria-expanded]="alle" (click)="alleUmschalten()">
        {{ alle ? 'Weniger' : 'Mehr (' + versteckt + ')' }}
      </button>
      <div *ngIf="offenes as m" class="m-erklaerung" [id]="erklaerungId" role="region" [attr.aria-label]="m.art + ': ' + m.wert">
        <div>
          <p class="e-titel"><strong>{{ m.art }}:</strong> {{ m.wert }}</p>
          <p class="e-satz">{{ m.erklaerung }}</p>
          <p class="e-herkunft" data-testid="merkmal-herkunft">
            <span *ngIf="!ohneZeichen" aria-hidden="true">{{ herkunft[m.herkunft].zeichen + ' ' }}</span>Woher: {{ herkunft[m.herkunft].satz }}
          </p>
        </div>
        <button type="button" class="e-zu" aria-label="Erklärung schließen" (click)="schliessen()">×</button>
      </div>
    </div>
  `,
  styles: [
    `
      .merkmale { display: flex; flex-direction: column; gap: 10px; }
      .m-titel { margin: 0; font-size: 0.875rem; font-weight: 600; color: var(--text-leise); font-family: inherit; font-style: normal; }
      ul { margin: 0; padding: 0; list-style: none; }

      /* Abzeichen: farbige Pille mit einem Symbol und kurzem Namen */
      .m-abzeichen { display: flex; flex-wrap: wrap; gap: 8px; }
      .abzeichen {
        --ton: var(--mulde);
        display: inline-flex; align-items: center; gap: 8px; min-height: 44px; padding: 4px 16px 4px 4px;
        border: 1.5px solid transparent; border-radius: 999px; background: var(--ton); color: var(--text);
        font: inherit; font-weight: 700; font-size: 1rem; line-height: 1.2; text-align: left; cursor: pointer;
        transition: transform 0.15s, border-color 0.15s;
      }
      .abzeichen:not(:has(.a-symbol)) { padding-left: 16px; }
      .abzeichen:hover { border-color: var(--feldrand); transform: translateY(-1px); }
      .a-symbol {
        display: inline-flex; flex: none; width: 36px; height: 36px; align-items: center; justify-content: center;
        border-radius: 50%; background: var(--flaeche); font-size: 20px;
      }

      /* Werte: kompakte Leiste wie Kartenwerte, ein Symbol, der Wert, darunter klein die Art */
      .m-werte {
        display: flex; flex-wrap: wrap; gap: 1px; width: fit-content; max-width: 100%;
        border: 1px solid var(--linie); border-radius: 14px; background: var(--linie); overflow: hidden;
      }
      /* Trennlinien ueber den Spalt, auch wenn die Leiste am Handy umbricht */
      .m-werte li { flex: 1 1 84px; min-width: 84px; background: var(--flaeche); }
      .wert {
        position: relative;
        display: flex; flex-direction: column; justify-content: center; gap: 2px; width: 100%; height: 100%;
        min-height: 56px; padding: 8px 24px 8px 10px; border: 0; background: none; color: var(--text);
        font: inherit; text-align: left; cursor: pointer;
      }
      .wert:hover { background: var(--mulde); }
      /* Dezenter Pfeil: die Kachel ist antippbar (Gefüllt = tun: was ganz antippbar ist, hat einen Pfeil) */
      .w-pfeil {
        position: absolute; top: 50%; right: 8px; transform: translateY(-50%);
        color: var(--akzent-schrift); font-size: 1.25rem; line-height: 1;
        transition: transform 0.15s;
      }
      .wert:hover .w-pfeil, .wert:focus-visible .w-pfeil { transform: translate(2px, -50%); }
      .wert.offen .w-pfeil { transform: translateY(-50%) rotate(90deg); }
      .w-zahl { display: flex; align-items: center; gap: 6px; }
      .w-symbol { display: inline-flex; flex: none; width: 20px; height: 20px; align-items: center; justify-content: center; font-size: 16px; }
      .w-symbol app-siegel { display: block; width: 20px; height: 20px; }
      .w-wert { font-weight: 700; font-size: 1.125rem; line-height: 1.2; }
      .w-art { font-size: 0.75rem; color: var(--text-leise); }

      .abzeichen:focus-visible, .wert:focus-visible, .m-mehr:focus-visible { outline: 3px solid var(--text); outline-offset: 2px; }
      .wert:focus-visible { outline-offset: -3px; }
      .abzeichen.offen { border-color: var(--akzent-tanne); }
      .wert.offen { box-shadow: inset 0 -3px 0 var(--akzent-tanne); }

      .m-mehr {
        align-self: flex-start; min-height: 44px; padding: 0 4px; border: 0; background: none;
        color: var(--primaer-text); font: inherit; font-weight: 600; text-decoration: underline; cursor: pointer;
      }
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
      @media (prefers-reduced-motion: reduce) {
        .abzeichen, .w-pfeil { transition: none; }
        .abzeichen:hover { transform: none; }
      }
    `,
  ],
})
export class MerkmaleComponent implements OnChanges {
  @Input() merkmale: Merkmal[] = [];
  @Input() titel = '';
  /**
   * Der Hinweis, dass Antippen die Herkunft zeigt; einmal je Seite, nur noch für Screenreader
   * (aria-describedby an den Werten auf einen versteckten Satz). Sichtbar zeigen es die Pfeile an den Kacheln (17.12.2026).
   */
  @Input() legende = false;
  /** Ohne Emojis, nur Motiv und Siegel bleiben (Auswertung der Beitragsseite, Maintainer 22.12.2026). */
  @Input() ohneZeichen = false;
  readonly HINWEIS = 'Antippen erklärt das Merkmal und sagt, woher es kommt.';

  offen: string | null = null;
  alle = false;
  readonly herkunft = HERKUNFT;
  readonly erklaerungId = `merkmal-erklaerung-${++laufendeNummer}`;
  readonly hinweisId = `${this.erklaerungId}-hinweis`;
  private readonly host = inject(ElementRef<HTMLElement>);
  private readonly cdr = inject(ChangeDetectorRef);

  get abzeichen(): Merkmal[] {
    return this.merkmale.filter((m) => m.stufe === 'abzeichen');
  }

  get werte(): Merkmal[] {
    return this.merkmale.filter((m) => m.stufe !== 'abzeichen');
  }

  get abzeichenSichtbar(): Merkmal[] {
    return this.alle ? this.abzeichen : this.abzeichen.slice(0, ABZEICHEN_SICHTBAR);
  }

  get werteSichtbar(): Merkmal[] {
    return this.alle ? this.werte : this.werte.slice(0, WERTE_SICHTBAR);
  }

  /** Wie viele hinter "Mehr" stehen; 0 = kein Knopf. */
  get versteckt(): number {
    return Math.max(0, this.abzeichen.length - ABZEICHEN_SICHTBAR) + Math.max(0, this.werte.length - WERTE_SICHTBAR);
  }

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

  alleUmschalten(): void {
    this.alle = !this.alle;
    // Eine offene Erklaerung zu einem nun versteckten Merkmal schliesst mit
    if (!this.alle && this.offen && ![...this.abzeichenSichtbar, ...this.werteSichtbar].some((m) => m.schluessel === this.offen)) {
      this.offen = null;
    }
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
