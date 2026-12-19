import { ChangeDetectionStrategy, Component, EventEmitter, Input, Output } from '@angular/core';
import { NgFor, NgIf } from '@angular/common';

import { Einwurf } from '../services/einwurf.service';
import { Thema } from '../services/dtos/themenDtos';

/** So viele Themen stehen gleich da; der Rest hinter „Mehr …“. */
export const THEMEN_SICHTBAR = 5;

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
 * Der Themenfilter über Stapel und Liste (Fundstück-Feature, Entwurf 2: nur die Chips in einer Zeile,
 * ohne Überschrift; am Handy wischbar). Die Themen sind die am Einwurf. Gewählt heißt: nur Funde
 * mit einem dieser Themen. Ohne Themen in den Funden steht nichts da.
 */
@Component({
  selector: 'app-themen-filter',
  standalone: true,
  imports: [NgFor, NgIf],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div *ngIf="themen.length" class="themen-filter" role="group" aria-label="Ich kenne mich aus bei">
      <button *ngFor="let thema of sichtbar" type="button" class="themen-chip" [class.an]="istGewaehlt(thema)"
              [attr.aria-pressed]="istGewaehlt(thema)" (click)="umschalten(thema)">
        <img *ngIf="thema.motiv" [src]="thema.motiv" alt="" width="20" height="20">{{ thema.name }}
      </button>
      <button *ngIf="themen.length > grenze && !alle" type="button" class="themen-chip mehr" (click)="alle = true">Mehr …</button>
    </div>
  `,
  styles: [
    `
      .themen-filter {
        display: flex;
        flex-wrap: wrap;
        gap: 8px;
        align-items: center;
        padding: 10px 14px;
        border-radius: 12px;
        background: var(--flaeche);
        box-shadow: 0 0 0 1px var(--karten-kante);
      }
      .themen-chip {
        display: inline-flex;
        align-items: center;
        gap: 6px;
        min-height: 44px;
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
      .themen-chip img {
        width: 20px;
        height: 20px;
      }
      .themen-chip.an {
        border: 2px solid var(--akzent-tanne);
        background: var(--primaer-tint);
        color: var(--akzent-tanne);
      }
      .themen-chip.mehr {
        border-style: dashed;
        color: var(--primaer-text);
      }
      .themen-chip:focus-visible {
        outline: 3px solid var(--akzent-tanne);
        outline-offset: 2px;
      }
      @media (max-width: 700px) {
        .themen-filter {
          flex-wrap: nowrap;
          overflow-x: auto;
          padding: 8px 10px;
        }
        .themen-chip {
          flex: none;
        }
      }
      @media (forced-colors: active) {
        .themen-chip.an {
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

  readonly grenze = THEMEN_SICHTBAR;
  alle = false;

  get themen(): Thema[] {
    return themenDerFunde(this.einwuerfe, this.gewaehlt);
  }

  get sichtbar(): Thema[] {
    const themen = this.themen;
    return this.alle ? themen : themen.slice(0, this.grenze);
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
