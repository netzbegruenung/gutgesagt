import { ChangeDetectionStrategy, Component, ElementRef, EventEmitter, Input, Output, ViewChild } from '@angular/core';
import { NgFor, NgIf } from '@angular/common';

import { Thema } from '../../services/dtos/themenDtos';

let naechsteKennung = 0;

/**
 * Nach Thema filtern, überall gleich (Maintainer 19.12. und 23.12.2026): ein Knopf „Thema“, die Auswahl
 * klappt als Raster auf, statt alle Themen in einer Reihe zum Wischen. Welche Themen zur Wahl stehen,
 * entscheidet die Seite; ohne Themen steht nichts da. `einzeln`: genau ein Thema oder alle (Ergebnisse,
 * „Antwort fehlt“), sonst mehrere (Fundstücke).
 */
@Component({
  selector: 'app-themen-filter',
  standalone: true,
  imports: [NgFor, NgIf],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <!-- Escape schließt das Raster, von jedem Knopf darin aus -->
    <div *ngIf="themen.length" class="themen-filter" (keydown.escape)="schliessen()">
      <button #knopf type="button" class="themen-knopf" [class.an]="gewaehlt.length > 0" [attr.aria-expanded]="offen"
              [attr.aria-controls]="offen ? rasterId : null" (click)="offen = !offen">
        <img src="perlen/etikett.svg" alt="" width="20" height="20">
        <span class="themen-knopf-text">Thema: {{ knopfText }}</span>
        <span class="pfeil" aria-hidden="true">{{ offen ? '▴' : '▾' }}</span>
      </button>
      <button *ngIf="gewaehlt.length" type="button" class="themen-aus" (click)="alleAus()">Alle<span class="cdk-visually-hidden"> Themen</span></button>
      <div *ngIf="offen" [id]="rasterId" class="themen-raster" role="group" [attr.aria-label]="beschriftung">
        <button *ngFor="let thema of themen; trackBy: nachSchluessel" type="button" class="themen-chip"
                [class.an]="istGewaehlt(thema)" [attr.aria-pressed]="istGewaehlt(thema)" (click)="waehlen(thema)">
          <img *ngIf="thema.motiv" [src]="thema.motiv" alt="" width="20" height="20"><span>{{ thema.name }}</span>
        </button>
      </div>
    </div>
  `,
  styles: [
    `
      .themen-filter {
        display: flex;
        flex-wrap: wrap;
        gap: 8px;
        align-items: center;
      }
      .themen-knopf {
        display: inline-flex;
        align-items: center;
        gap: 6px;
        min-height: 44px;
        max-width: 100%;
        padding: 4px 14px;
        border: 1px solid var(--feldrand);
        border-radius: 999px;
        background: var(--flaeche);
        color: var(--text);
        font: inherit;
        font-size: 15px;
        font-weight: 700;
        cursor: pointer;
      }
      .themen-knopf.an {
        border: 2px solid var(--akzent-tanne);
        background: var(--primaer-tint);
        color: var(--akzent-tanne);
      }
      .themen-knopf-text {
        overflow: hidden;
        text-overflow: ellipsis;
        white-space: nowrap;
      }
      .themen-aus {
        min-height: 44px;
        padding: 4px 10px;
        border: 0;
        background: transparent;
        color: var(--primaer-text);
        font: inherit;
        font-size: 15px;
        font-weight: 700;
        text-decoration: underline;
        cursor: pointer;
      }
      .themen-raster {
        flex: 1 1 100%;
        min-width: 0;
        box-sizing: border-box;
        display: grid;
        grid-template-columns: repeat(2, minmax(0, 1fr));
        gap: 8px;
        padding: 10px;
        border-radius: 12px;
        background: var(--flaeche);
        box-shadow: 0 0 0 1px var(--karten-kante);
      }
      .themen-chip {
        display: inline-flex;
        align-items: center;
        gap: 6px;
        min-height: 44px;
        padding: 4px 12px;
        border: 1px solid var(--feldrand);
        border-radius: 999px;
        background: var(--flaeche);
        color: var(--text);
        font: inherit;
        font-size: 15px;
        font-weight: 700;
        text-align: left;
        cursor: pointer;
      }
      .themen-chip img {
        width: 20px;
        height: 20px;
        flex: none;
      }
      .themen-chip.an {
        border: 2px solid var(--akzent-tanne);
        background: var(--primaer-tint);
        color: var(--akzent-tanne);
      }
      .themen-knopf:focus-visible,
      .themen-aus:focus-visible,
      .themen-chip:focus-visible {
        outline: 3px solid var(--akzent-tanne);
        outline-offset: 2px;
      }
      @media (min-width: 700px) {
        .themen-raster {
          grid-template-columns: repeat(4, minmax(0, 1fr));
        }
      }
      @media (forced-colors: active) {
        .themen-chip.an,
        .themen-knopf.an {
          border-width: 3px;
        }
      }
    `,
  ],
})
export class ThemenFilterComponent {
  @Input({ required: true }) themen: readonly Thema[] = [];
  /** Die gewählten Schlüssel; leer = alle. */
  @Input() gewaehlt: readonly string[] = [];
  @Input() einzeln = false;
  /** Name des Rasters für Screenreader. */
  @Input() beschriftung = 'Nach Thema filtern';
  @Output() gewaehltChange = new EventEmitter<string[]>();

  @ViewChild('knopf') private knopf?: ElementRef<HTMLButtonElement>;

  readonly rasterId = `themen-raster-${naechsteKennung++}`;
  offen = false;

  /** Auf dem Knopf: „alle“, der eine Name oder „Name +1“ */
  get knopfText(): string {
    const namen = this.gewaehlt.map((k) => this.themen.find((t) => t.schluessel === k)?.name ?? k);
    if (!namen.length) return 'alle';
    return namen.length === 1 ? namen[0] : `${namen[0]} +${namen.length - 1}`;
  }

  nachSchluessel(_: number, thema: Thema): string {
    return thema.schluessel;
  }

  istGewaehlt(thema: Thema): boolean {
    return this.gewaehlt.includes(thema.schluessel);
  }

  waehlen(thema: Thema): void {
    const war = this.istGewaehlt(thema);
    if (this.einzeln) {
      this.schliessen();
      if (!war) {
        this.gewaehltChange.emit([thema.schluessel]);
      }
      return;
    }
    this.gewaehltChange.emit(
      war ? this.gewaehlt.filter((schluessel) => schluessel !== thema.schluessel) : [...this.gewaehlt, thema.schluessel],
    );
  }

  /** „Alle“ verschwindet mit dem Tipp: der Fokus geht auf den Knopf, nicht ins Leere. */
  alleAus(): void {
    this.knopf?.nativeElement.focus();
    this.gewaehltChange.emit([]);
  }

  /** Raster zu; der Fokus lag darin und geht auf den Knopf. */
  schliessen(): void {
    if (this.offen) {
      this.offen = false;
      this.knopf?.nativeElement.focus();
    }
  }
}
