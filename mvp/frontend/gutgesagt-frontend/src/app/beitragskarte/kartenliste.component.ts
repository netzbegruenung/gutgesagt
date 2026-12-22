import { ChangeDetectionStrategy, Component, EventEmitter, Input, Output } from '@angular/core';
import { CommonModule } from '@angular/common';

import { BeitragskarteComponent } from './beitragskarte.component';
import { KartenDaten, KartenKennzahlen, KartenVariante } from './karten-daten';

/**
 * Beitragskarten auf hellgrauem Grund. Voll untereinander: mobil (bis 599 px)
 * zeigen Startseite und Suche diese Liste statt des Karussells. Mit raster stehen
 * volle Karten ab 600 px nebeneinander in Spalten zu 450 px, so viele die Breite
 * hergibt, mittig im Rahmen (Treffer der Suche am Desktop, #602). Untereinander ist
 * jede Karte so hoch, wie ihr Inhalt es verlangt; in Spalten sind die Karten einer
 * Reihe gleich hoch.
 */
@Component({
  selector: 'app-kartenliste',
  standalone: true,
  imports: [CommonModule, BeitragskarteComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <ul
      class="kartenliste"
      [class.kartenliste--spalten]="raster && variante === 'voll' && !schlicht"
      [class.kartenliste--schlicht]="schlicht"
    >
      <li *ngFor="let karte of daten; trackBy: nachId" [attr.data-karte]="karte.id">
        <app-beitragskarte [daten]="karte" [variante]="variante" [titelEbene]="titelEbene"
                           [antwortAufZeigen]="antwortAufZeigen" [schlank]="schlank"
                           [schlicht]="schlicht" [aufklappbar]="aufklappbar" [aussageEingeklappt]="aussageEingeklappt" [einstieg]="einstieg"
                           [unpassendMelden]="unpassendMelden && !gemeldet.has(karte.id)"
                           (unpassend)="unpassend.emit(karte)"
                           (kennzahlen)="kennzahlen.emit($event)">
        </app-beitragskarte>
        <!-- Suchrueckmeldung (GLOSSARY.md): „Passt nicht zu meiner Suche“ steht im ⋮-Menue der Karte
             (Geschwaetzigkeit 09.12.); hier nur der Dank danach, in einer Live-Region, die schon dasteht -->
        <p class="unpassend" *ngIf="unpassendMelden" aria-live="polite">
          <!-- tabindex -1: Nach dem Senden setzt die Ergebnisseite den Fokus hierher -->
          <span *ngIf="gemeldet.has(karte.id)" class="unpassend-gemeldet" tabindex="-1"
                [attr.data-gemeldet]="karte.id">Danke, gemeldet</span>
        </p>
      </li>
    </ul>
  `,
  styles: [
    `
      .kartenliste {
        display: flex;
        flex-direction: column;
        gap: 16px;
        margin: 0;
        padding: 16px;
        list-style: none;
        background: var(--kartenliste-grund);
        border: var(--kartenliste-rand);
      }

      /* Trefferseite (V3): ohne Grund, Rahmen und Innenabstand, eine Spalte */
      .kartenliste--schlicht {
        gap: 12px;
        padding: 0;
        background: none;
        border: none;
      }

      .unpassend {
        margin: 0;
        text-align: right;
        font-size: var(--schrift-meta);
      }

      .unpassend-gemeldet {
        display: inline-block;
        min-height: 32px;
        line-height: 32px;
        padding: 0 4px;
        color: var(--text-leise);
      }

      @media (min-width: 600px) {
        .kartenliste--spalten {
          display: grid;
          grid-template-columns: repeat(auto-fill, minmax(0, 450px));
          /* Restbreite gleich auf beide Seiten statt rechts leer (Designrunde 12.11.) */
          justify-content: center;
          gap: 24px;
          padding: 24px;
          border-radius: var(--border-radius-medium);
        }
      }
    `,
  ],
})
export class KartenlisteComponent {
  @Input() daten: KartenDaten[] = [];
  @Input() variante: KartenVariante = 'voll';
  /** Volle Karten ab 600 px in Spalten statt untereinander. */
  @Input() raster = false;
  /** Durchgereicht an die Karten: Ebene der Titel-Ueberschrift (Standard h3). */
  @Input() titelEbene: 3 | 4 = 3;
  /** Durchgereicht an die Karten: Zeile "Antwort auf:" (aus, wo die Seite die Aussage nennt). */
  @Input() antwortAufZeigen = true;
  /** Durchgereicht an die Karten: ohne "passt auf Mastodon/Bluesky/X" und Alter (Startseite). */
  @Input() schlank = false;
  /** Durchgereicht an die Karten: schlichte Karte der Trefferseite; die Liste dann ohne Grund und Rahmen. */
  @Input() schlicht = false;
  /** Durchgereicht an die Karten: eingeklappt bis zum Antippen. */
  @Input() aufklappbar = false;
  /** Durchgereicht an die Karten: die Aussage auch eingeklappt ueber dem Titel. */
  @Input() aussageEingeklappt = false;
  /** Trefferkarten der Suche: Titel und Satz oeffnen die Beitragsseite mit Uebergang (detail_netz). */
  @Input() einstieg = false;

  /** Im ⋮-Menue jeder Karte "Passt nicht zu meiner Suche" (Suchrueckmeldung, nur Trefferseite). */
  @Input() unpassendMelden = false;
  /** Karten, zu denen die Seite schon eine Suchrueckmeldung geschickt hat; nur im Arbeitsspeicher. */
  @Input() gemeldet: ReadonlySet<string> = new Set();
  /** "Passt nicht zu meiner Suche" an dieser Karte angetippt. */
  @Output() unpassend = new EventEmitter<KartenDaten>();

  /** Guete oder Nutzung einer Karte geaendert, unveraendert durchgereicht. */
  @Output() kennzahlen = new EventEmitter<KartenKennzahlen>();

  nachId(_index: number, karte: KartenDaten): string {
    return karte.id;
  }
}
