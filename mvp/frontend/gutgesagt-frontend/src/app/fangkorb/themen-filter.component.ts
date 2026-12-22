import { ChangeDetectionStrategy, Component, EventEmitter, Input, Output } from '@angular/core';
import { NgFor, NgIf } from '@angular/common';

import { Einwurf } from '../services/einwurf.service';
import { Thema } from '../services/dtos/themenDtos';

/**
 * Die Themen, die in den geladenen Funden vorkommen, häufigste zuerst, bei Gleichstand nach Name.
 * Gewählte bleiben immer dabei, auch wenn gerade kein Fund sie trägt.
 */
export function themenDerFunde(einwuerfe: readonly Einwurf[], gewaehlt: readonly string[] = []): Thema[] {
  const zaehler = new Map<string, { thema: Thema; anzahl: number }>();
  for (const einwurf of einwuerfe) {
    for (const thema of einwurf.themen ?? []) {
      const eintrag = zaehler.get(thema.schluessel) ?? { thema, anzahl: 0 };
      eintrag.anzahl++;
      zaehler.set(thema.schluessel, eintrag);
    }
  }
  for (const schluessel of gewaehlt) {
    if (!zaehler.has(schluessel)) {
      zaehler.set(schluessel, { thema: { schluessel, name: schluessel }, anzahl: 0 });
    }
  }
  return [...zaehler.values()]
    .sort((a, b) => b.anzahl - a.anzahl || a.thema.name.localeCompare(b.thema.name, 'de'))
    .map((eintrag) => eintrag.thema);
}

/**
 * Der Themenfilter über Stapel und Liste (Sebastian 19.12.2026: ein Knopf „Thema“, die Auswahl klappt als
 * Raster auf, statt 19 Chips in einer Reihe). Die Themen sind die am Einwurf. Gewählt heißt: nur Funde
 * mit einem dieser Themen. Ohne Themen in den Funden steht nichts da.
 */
@Component({
  selector: 'app-themen-filter',
  standalone: true,
  imports: [NgFor, NgIf],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div *ngIf="themen.length" class="themen-filter">
      <button type="button" class="themen-knopf" [class.an]="gewaehlt.length > 0" [attr.aria-expanded]="offen"
              aria-controls="themen-raster" (click)="offen = !offen">
        <img src="perlen/etikett.svg" alt="" width="20" height="20">
        <span class="themen-knopf-text">Thema: {{ knopfText }}</span>
        <span class="pfeil" aria-hidden="true">{{ offen ? '▴' : '▾' }}</span>
      </button>
      <button *ngIf="gewaehlt.length" type="button" class="themen-aus" (click)="alleAus()">Alle</button>
      <div *ngIf="offen" id="themen-raster" class="themen-raster" role="group" aria-label="Ich kenne mich aus bei">
        <button *ngFor="let thema of themen" type="button" class="themen-chip" [class.an]="istGewaehlt(thema)"
                [attr.aria-pressed]="istGewaehlt(thema)" (click)="umschalten(thema)">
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
  @Input({ required: true }) einwuerfe: readonly Einwurf[] = [];
  @Input() gewaehlt: readonly string[] = [];
  @Output() gewaehltChange = new EventEmitter<string[]>();

  offen = false;

  get themen(): Thema[] {
    return themenDerFunde(this.einwuerfe, this.gewaehlt);
  }

  /** Auf dem Knopf: „alle“, der eine Name oder „Name +1“ */
  get knopfText(): string {
    const namen = this.gewaehlt.map((k) => this.themen.find((t) => t.schluessel === k)?.name ?? k);
    if (!namen.length) return 'alle';
    return namen.length === 1 ? namen[0] : `${namen[0]} +${namen.length - 1}`;
  }

  alleAus(): void {
    this.gewaehltChange.emit([]);
  }

  istGewaehlt(thema: Thema): boolean {
    return this.gewaehlt.includes(thema.schluessel);
  }

  umschalten(thema: Thema): void {
    const neu = this.istGewaehlt(thema)
      ? this.gewaehlt.filter((schluessel) => schluessel !== thema.schluessel)
      : [...this.gewaehlt, thema.schluessel];
    this.gewaehltChange.emit(neu);
  }
}
