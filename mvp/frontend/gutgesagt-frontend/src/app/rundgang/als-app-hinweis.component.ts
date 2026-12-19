import { ChangeDetectionStrategy, Component, computed, inject } from '@angular/core';
import { MatIconModule } from '@angular/material/icon';
import { HOME_HINWEIS_MERKER } from '../shared/geraetespeicher-schalter';
import { AppInstallierenService } from './app-installieren.service';
import { HOME_BILDSCHIRM_MOEGLICH } from './home-bildschirm';
import { HOME_HINWEIS_SCHLUESSEL, gesehen, merken } from './rundgang-merker';

/**
 * Hinweis „Gut gesagt als App“ auf „Meine Beiträge“ (App-Stores, Entscheidung Maintainer
 * 09.12.2026: erst die PWA). Eine schmale Zeile statt eines Bands: in Chrome und Edge mit
 * Knopf „Installieren“ (`beforeinstallprompt`), auf iPhone und iPad in Safari zwei Bildchen
 * „Teilen → Zum Home-Bildschirm“. Sonst, als App gestartet oder schon installiert, nichts.
 *
 * Nur auf dieser Seite: Wer hier ist, hat ein Konto und kommt wieder. Das Kreuz blendet den
 * Hinweis aus. Mit HOME_HINWEIS_MERKER merkt sich der Browser das unter demselben Schlüssel
 * wie das Band der Startseite; ohne ihn (Standard) schreibt die Zeile nichts in den Speicher,
 * und „Ausblenden“ gilt bis zum Neuladen (AppInstallierenService.hinweisAusgeblendet).
 */
@Component({
  selector: 'app-als-app-hinweis',
  standalone: true,
  imports: [MatIconModule],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @if (zeigen()) {
      <!-- section statt aside: im Reiter keine eigene Landmark (Review PR 998) -->
      <section class="als-app" aria-labelledby="als-app-titel" data-testid="als-app-hinweis">
        <img class="als-app-bild" src="marke/apple-touch-icon-180-v3.png" alt="" width="40" height="40" />
        <div class="als-app-text">
          <h2 id="als-app-titel">Gut gesagt als App</h2>
          @if (ios) {
            <!-- Zwei Schritte als Bildchen; die Wörter sind die, die Safari zeigt -->
            <ol class="als-app-schritte" data-testid="als-app-ios">
              <li>
                <svg class="symbol" viewBox="0 0 24 24" width="20" height="20" aria-hidden="true" focusable="false">
                  <path d="M8.5 9.5H6.5v11h11v-11h-2" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round" />
                  <path d="M12 3v11.5M8.5 6.5 12 3l3.5 3.5" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" />
                </svg>
                Teilen
              </li>
              <!-- Ab iOS 26 kann „Teilen“ im Menü „···“ liegen (wie Band und Hilfe) -->
              <li class="oder">(oder erst ···)</li>
              <li class="pfeil" aria-hidden="true"><mat-icon>arrow_forward</mat-icon></li>
              <li>
                <mat-icon class="symbol" aria-hidden="true">add_box</mat-icon>
                Zum Home-Bildschirm
              </li>
            </ol>
          } @else {
            <p>Mit eigenem Symbol, ohne Adressleiste.</p>
          }
        </div>
        @if (!ios) {
          <button type="button" class="rundgang-knopf voll hover-knopf als-app-installieren" (click)="installieren()">Installieren</button>
        }
        <button type="button" class="als-app-zu" aria-label="Hinweis ausblenden" (click)="ausblenden()">
          <mat-icon aria-hidden="true">close</mat-icon>
        </button>
      </section>
    }
  `,
  styleUrls: ['./rundgang-knoepfe.css'],
  styles: [
    `
      /* Spalte wie das Album darunter: höchstens 1100 px, mittig */
      :host {
        display: block;
        max-width: 1100px;
        margin: 0 auto;
      }
      .als-app {
        display: grid;
        grid-template-columns: 40px minmax(0, 1fr) auto 44px;
        grid-template-areas: 'bild text knopf zu';
        align-items: center;
        column-gap: 12px;
        margin: var(--spacing-md) 0 0;
        padding: 8px 4px 8px 12px;
        border-radius: var(--border-radius-large);
        background: var(--karte-kommentar, var(--kopf));
      }
      /* Am Handy steht „Installieren“ unter dem Text, sonst bricht der Titel um */
      @media (max-width: 479px) {
        .als-app {
          grid-template-columns: 40px minmax(0, 1fr) 44px;
          grid-template-areas: 'bild text zu' '. knopf .';
          row-gap: 8px;
        }
        .als-app-installieren {
          justify-self: start;
        }
      }
      .als-app-bild {
        grid-area: bild;
        width: 40px;
        height: 40px;
        border-radius: 22%;
      }
      .als-app-text {
        grid-area: text;
      }
      h2 {
        margin: 0;
        font-family: PTSans-bold, Roboto, sans-serif;
        font-size: var(--schrift-text);
        line-height: 1.3;
        color: var(--text);
      }
      p,
      .als-app-schritte {
        margin: 0;
        font-size: 14px;
        line-height: 1.3;
        color: var(--text);
      }
      .als-app-schritte {
        display: flex;
        flex-wrap: wrap;
        align-items: center;
        gap: 2px 6px;
        padding: 0;
        list-style: none;
      }
      .als-app-schritte li {
        display: inline-flex;
        align-items: center;
        gap: 4px;
      }
      .symbol,
      .pfeil mat-icon {
        flex: none;
        width: 20px;
        height: 20px;
        font-size: 20px;
        color: var(--akzent-schrift);
      }
      .als-app-installieren {
        grid-area: knopf;
        min-height: 44px;
        padding: 0 16px;
      }
      .als-app-zu {
        grid-area: zu;
        display: inline-flex;
        align-items: center;
        justify-content: center;
        width: 44px;
        height: 44px;
        border: 0;
        border-radius: 50%;
        background: none;
        color: var(--text);
        cursor: pointer;
      }
      .als-app-zu:focus-visible {
        outline: 3px solid var(--rundgang-fokus);
        outline-offset: -3px;
      }
      /* Fokusring auf Klee-zart: Hellblau hat dort nur 2,5:1 (wie das Band der Startseite) */
      .als-app-zu:focus-visible,
      .als-app-installieren:focus-visible {
        outline-color: var(--willkommen-fokus, var(--rundgang-fokus));
      }    `,
  ],
})
export class AlsAppHinweisComponent {
  private readonly app = inject(AppInstallierenService);
  private readonly merkerAn = inject(HOME_HINWEIS_MERKER);
  /** iPhone oder iPad in Safari: Anleitung statt Knopf (der Browser bietet nichts an). */
  protected readonly ios = inject(HOME_BILDSCHIRM_MOEGLICH)();
  /** Schalter aus: kein Lesen, kein Schreiben im Speicher. */
  private readonly schonAusgeblendet = this.merkerAn && gesehen(HOME_HINWEIS_SCHLUESSEL);

  protected readonly zeigen = computed(
    () =>
      !this.schonAusgeblendet &&
      !this.app.hinweisAusgeblendet() &&
      !this.app.installiert() &&
      (this.ios || this.app.installierbar()),
  );

  protected async installieren(): Promise<void> {
    await this.app.installieren();
  }

  protected ausblenden(): void {
    this.app.hinweisAusblenden();
    if (this.merkerAn) merken(HOME_HINWEIS_SCHLUESSEL);
  }
}
