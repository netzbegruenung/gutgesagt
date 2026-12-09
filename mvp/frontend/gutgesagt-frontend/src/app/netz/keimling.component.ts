import { ChangeDetectionStrategy, Component, EventEmitter, Input, Output } from '@angular/core';
import { CommonModule } from '@angular/common';
import { RouterLink } from '@angular/router';

export const KEIMLING_MIT_NETZ = 'Netz und Merkmale ansehen';
export const KEIMLING_OHNE_NETZ = 'Merkmale ansehen, noch kein Netz';

let naechsterKeimling = 0;

/**
 * Der Keimling oben rechts an der Beitragskarte (Schalter detail_netz, Klickdummy 09.12.):
 * der Einstieg in die Beitragsseite mit Merkmalen und Netz, nur als Zeichen, ohne Text.
 *
 * - Mit Nachbarn gefuellt, mit ihrer Zahl, und er pulsiert zweimal (unter 5 s, WCAG 2.2.2;
 *   bei reduzierter Bewegung nicht).
 * - Ohne Netz nur als Umriss, damit nicht allein die Farbe unterscheidet (WCAG 1.4.1).
 * - Unbekannt (die Quelle zaehlt nicht): gefuellt, ohne Zahl, still.
 *
 * Screenreader hoeren den Namen am Link, als Beschreibung den Titel (`beschreibtVon`) und
 * die Zahl der Verbindungen. Gepulst wird nur beim ersten Zeigen der Karte (`pulsen`).
 */
@Component({
  selector: 'app-keimling',
  standalone: true,
  imports: [CommonModule, RouterLink],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <a class="keimling" [routerLink]="adresse" [class.mit-netz]="mitNetz" [class.ohne-netz]="anzahl === 0"
       [class.pulst]="pulsen" [attr.aria-label]="beschriftung" [attr.aria-describedby]="beschreibung" (click)="geklickt.emit($event)">
      <svg class="zeichen" viewBox="0 0 24 24" width="24" height="24" aria-hidden="true" focusable="false">
        <path d="M6.5 22.6H17.5" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" />
        <path d="M12 19.8C12 16.5 11.6 14.3 12 12.5M12 12.5C10.6 10.8 9 9.8 7.4 9.2M12 12.5C13.4 10.2 14.9 8.5 16.6 7.4"
              fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" />
        <circle class="teil teil-1" cx="12" cy="19.6" r="2.3" />
        <path class="teil teil-2" d="M7.6 9.3C6.6 6.6 4.4 5.6 2.4 6.2C2.6 8.6 4.6 10.4 7.6 9.3Z" />
        <path class="teil teil-3" d="M16.4 7.5C16.6 4.5 18.6 2.6 21.4 2.6C21.6 5.4 19.6 7.8 16.4 7.5Z" />
      </svg>
      <span *ngIf="mitNetz" class="zahl" aria-hidden="true">{{ anzahl }}</span>
      <!-- Die Zahl fuer Screenreader: als Beschreibung, das Label bleibt gleich (Klickdummy 09.12.) -->
      <span *ngIf="mitNetz" class="visually-hidden" [id]="zahlId">{{ zahlText }}</span>
    </a>
  `,
  styles: [
    `
      :host {
        display: inline-flex;
      }

      .keimling {
        position: relative;
        display: grid;
        place-items: center;
        width: 44px;
        height: 44px;
        border-radius: 50%;
        color: var(--akzent-tanne);
        background: var(--flaeche);
        box-shadow: 0 0 0 1.5px var(--akzent-tanne);
        transition: transform 0.2s ease;
      }

      .keimling:hover {
        transform: scale(1.08);
      }

      .keimling:focus-visible {
        outline: 3px solid var(--akzent-klee);
        outline-offset: 2px;
      }

      .zeichen {
        display: block;
        overflow: visible;
      }

      .teil {
        fill: currentColor;
        transform-box: fill-box;
        transform-origin: center bottom;
      }

      /* Ohne Netz: Umriss in der Randfarbe, nicht gefuellt */
      .ohne-netz {
        color: var(--feldrand);
        box-shadow: 0 0 0 1.5px var(--feldrand);
      }

      .ohne-netz .teil {
        fill: none;
        stroke: currentColor;
        stroke-width: 1.4;
      }

      .zahl {
        position: absolute;
        top: -4px;
        right: -4px;
        min-width: 20px;
        height: 20px;
        padding: 0 5px;
        box-sizing: border-box;
        border-radius: 10px;
        background: var(--akzent-tanne);
        color: var(--flaeche);
        font-size: 12px;
        font-weight: 700;
        line-height: 20px;
        text-align: center;
      }

      /* Zweimal pulsieren, dann still: 0,6 + 2 × 1,5 + 0,3 s < 5 s */
      .mit-netz.pulst .teil {
        animation: keimling-puls 1.5s ease-in-out 0.6s 2;
      }

      .mit-netz.pulst .teil-2 {
        animation-delay: 0.75s;
      }

      .mit-netz.pulst .teil-3 {
        animation-delay: 0.9s;
      }

      @keyframes keimling-puls {
        0%,
        100% {
          transform: scale(1);
          opacity: 1;
        }
        45% {
          transform: scale(1.35);
          opacity: 0.75;
        }
      }

      @media (prefers-reduced-motion: reduce) {
        .keimling {
          transition: none;
        }

        .keimling:hover {
          transform: none;
        }

        .mit-netz .teil {
          animation: none;
        }
      }
    `,
  ],
})
export class KeimlingComponent {
  @Input({ required: true }) adresse!: string[];
  /** Zahl der Nachbarn; 0 = noch kein Netz; null = unbekannt. */
  @Input() anzahl: number | null = null;
  /** ID des Titels, mit dem der Link verknuepft ist (aria-describedby). */
  @Input() beschreibtVon: string | null = null;
  /** Nur beim ersten Zeigen der Karte im Tab (UebergangService.erstesZeigen). */
  @Input() pulsen = false;
  readonly zahlId = `keimling-zahl-${++naechsterKeimling}`;
  @Output() geklickt = new EventEmitter<MouseEvent>();

  get mitNetz(): boolean {
    return (this.anzahl ?? 0) > 0;
  }

  get zahlText(): string {
    return this.anzahl === 1 ? '1 Verbindung' : `${this.anzahl} Verbindungen`;
  }

  /** Titel der Karte und, mit Netz, die Zahl der Verbindungen. */
  get beschreibung(): string | null {
    const teile = [this.beschreibtVon, this.mitNetz ? this.zahlId : null].filter((t): t is string => !!t);
    return teile.length ? teile.join(' ') : null;
  }

  get beschriftung(): string {
    return this.anzahl === 0 ? KEIMLING_OHNE_NETZ : KEIMLING_MIT_NETZ;
  }
}
