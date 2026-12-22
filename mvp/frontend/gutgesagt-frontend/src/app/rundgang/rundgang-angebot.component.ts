import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { ANGEBOT_TITEL } from './rundgang-angebot-logik';
import { RundgangAngebotService } from './rundgang-angebot.service';

/**
 * Das kleine Angebot „Kurzer Rundgang?“ (RundgangAngebotService): eine weiße Karte über der
 * unteren Leiste (am Desktop unten rechts), ohne Fokusfang und ohne Schleier. Auf dem Kernweg
 * steht sie nicht (rundgang-angebot-logik.ts). Kein Neongelb: Tanne auf Weiß.
 */
@Component({
  selector: 'app-rundgang-angebot',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @if (angebot.aktuell(); as a) {
      <aside class="angebot" role="region" [attr.aria-label]="titel" data-testid="rundgang-angebot">
        <div class="text">
          <h2>{{ titel }}</h2>
          <p>{{ a.satz }}</p>
        </div>
        <div class="knoepfe">
          <button type="button" class="ja" data-testid="angebot-ja" (click)="angebot.annehmen()">Zeig es mir</button>
          <button type="button" class="nein" data-testid="angebot-nein" (click)="angebot.wegklicken()">Nein danke</button>
        </div>
      </aside>
    }
  `,
  styles: [
    `
      .angebot {
        position: fixed;
        z-index: 900;
        left: 12px;
        right: 12px;
        bottom: calc(var(--unterleiste-sichtbar, 0px) + 12px);
        box-sizing: border-box;
        max-width: 420px;
        margin-inline: auto;
        padding: 12px 14px;
        display: grid;
        gap: 10px;
        border: 1px solid var(--karten-kante, var(--linie));
        border-radius: 16px;
        background: var(--flaeche);
        color: var(--text);
        box-shadow: var(--papier-tiefe, 0 6px 18px rgba(0, 0, 0, 0.25));
      }
      h2 {
        margin: 0 0 2px;
        font: 700 17px/1.25 PTSans-bold, sans-serif;
        color: var(--akzent-schrift);
      }
      p {
        margin: 0;
        font-size: 16px;
        line-height: 1.4;
      }
      .knoepfe {
        display: flex;
        flex-wrap: wrap;
        gap: 8px;
      }
      button {
        min-height: 44px;
        padding: 0 16px;
        border-radius: 999px;
        font: 700 16px PTSans-bold, sans-serif;
        cursor: pointer;
      }
      .ja {
        border: 2px solid var(--akzent-tanne);
        background: var(--akzent-tanne);
        color: var(--auf-akzent);
      }
      .nein {
        border: 2px solid var(--linie);
        background: var(--flaeche);
        color: var(--akzent-schrift);
      }
      button:focus-visible {
        outline: 3px solid var(--akzent-tanne);
        outline-offset: 2px;
      }
      @media (min-width: 960px) {
        .angebot {
          left: auto;
          right: 24px;
          bottom: 24px;
          margin-inline: 0;
          width: 380px;
        }
      }
    `,
  ],
})
export class RundgangAngebotComponent {
  protected readonly angebot = inject(RundgangAngebotService);
  protected readonly titel = ANGEBOT_TITEL;
}
