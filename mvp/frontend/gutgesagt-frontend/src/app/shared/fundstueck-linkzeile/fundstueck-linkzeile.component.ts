import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';
import { MatIconModule } from '@angular/material/icon';

import { domainAus } from '../../beitragskarte/karten-daten';
import { plattformAusUrl, plattformName } from '../plattform';

/**
 * Der Link eines Fundstücks, gleich im Stapel und auf den Karten der Liste (Maintainer
 * 16.12.2026): die ganze Zeile ein Tipp-Ziel, fett der Hostname, darunter „Original ansehen“
 * oder „Bild ansehen“. Nie die rohe Adresse. Die Plattform steht nur im zugänglichen Namen,
 * sichtbar sagt sie der Hostname. Es wird nichts bei der verlinkten Seite abgerufen.
 */
@Component({
  selector: 'app-fundstueck-linkzeile',
  standalone: true,
  imports: [MatIconModule],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <a class="linkzeile" [class.linkzeile--kachel]="kachel()" [href]="adresse()" target="_blank" rel="noopener noreferrer">
      <mat-icon class="linkzeile-symbol" aria-hidden="true">{{ bild() ? 'image' : 'language' }}</mat-icon>
      <span class="linkzeile-texte">
        @if (host(); as host) {
          <span class="linkzeile-host">{{ host }}</span><span class="visually-hidden">, </span>
        }
        <span class="linkzeile-wort" [class.linkzeile-host]="!host()">{{ bild() ? 'Bild ansehen' : 'Original ansehen' }}</span>
        <span class="visually-hidden">{{ zusatz() }}</span>
      </span>
      <mat-icon class="linkzeile-pfeil" aria-hidden="true">open_in_new</mat-icon>
    </a>
  `,
  styleUrl: './fundstueck-linkzeile.component.css',
})
export class FundstueckLinkzeileComponent {
  readonly adresse = input.required<string>();
  /** Kein Link zum Original, nur das abgelegte Bild. */
  readonly bild = input(false);

  /** Am Desktop (ab 1024 px) eine Kachel, die ihre Fläche füllt: Symbol groß, Text mittig darunter. */
  readonly kachel = input(false);

  /** Ohne „www.“; null bei einer unlesbaren Adresse, dann trägt „Original ansehen“ die Zeile. */
  readonly host = computed(() => domainAus(this.adresse()));

  /** Nur für Screenreader: die Plattform, wenn sie mehr sagt als der Hostname, und der neue Tab. */
  readonly zusatz = computed(() => {
    const plattform = this.bild() ? null : plattformAusUrl(this.adresse());
    const auf = plattform && plattform !== 'web' ? `, Beitrag auf ${plattformName(plattform)}` : '';
    return `${auf} (öffnet einen neuen Tab)`;
  });
}
