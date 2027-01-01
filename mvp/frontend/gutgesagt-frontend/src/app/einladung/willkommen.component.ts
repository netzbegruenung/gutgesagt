import { Component } from '@angular/core';
import { RouterLink } from '@angular/router';
import { MatButtonModule } from '@angular/material/button';
import { MatCardModule } from '@angular/material/card';
import { MatIconModule } from '@angular/material/icon';
import { ERSTER_SPRUCH } from './erster-spruch';
import { MITEINANDER_TITEL, VERHALTENSREGELN } from '../shared/leitbild';
import { stimme } from '../shared/buehne/buehne.service';
import { ZeichenComponent } from '../shared/zeichen/zeichen.component';

/**
 * Begrüßung nach dem ersten Anmelden über eine Einladung ohne Team (UX-Review 25.11.2026,
 * Vorschlag 5): ein Satz zum Gewinn und ein Hauptknopf zur ersten Suche, statt gleich auf
 * der leeren Startseite zu stehen. Vorschlag 6 (Begrüßung über dem Formular) ist ein
 * eigener Schritt und hiermit nicht erledigt. einladung-anmelden führt hierher; die App fragt vorher
 * wie bisher nach Nutzungsbedingungen und Einwilligung (/willkommen steht nicht unter den
 * Seiten ohne Umleitung) und kommt danach zurück. Suchen geht auch ohne Einwilligung, der
 * Text verspricht deshalb nichts zum Beitragen. Unter dem Knopf stehen die Verhaltensregeln
 * kurz, eine Zeile je Regel, ohne Bestätigungsklick (Entscheidung 14.12.2026, shared/leitbild.ts),
 * zugeklappt hinter ihrer Überschrift (Sebastian 15.12.2026).
 * Der Hauptknopf ist der nächste Schritt und meldet sich deshalb auf der Bühne als Station: Neben
 * ihm schweigen der Neu-Punkt und die leisen Zeichen der Navigation „Neu: so geht Beitragen“ (Bühnenregel #1047,
 * Reise-Review 14.12.2026, Befund 7).
 */
@Component({
  selector: 'app-willkommen',
  standalone: true,
  imports: [ZeichenComponent, RouterLink, MatButtonModule, MatCardModule, MatIconModule],
  template: `
    <mat-card class="willkommen">
      <mat-card-header>
        <mat-card-title>
          <h2 class="titel" data-testid="willkommen-titel">Schön, dass du dabei bist</h2>
        </mat-card-title>
      </mat-card-header>
      <mat-card-content>
        <p>Dein Konto ist bereit. Hier findest du gute Antworten fürs Netz, fertig zum Posten.</p>
        <p>{{ ersterSpruch.satz }}</p>
        <a mat-raised-button color="primary" class="hauptknopf" data-testid="erster-spruch"
           [routerLink]="ersterSpruch.ziel" [fragment]="ersterSpruch.fragment">{{ ersterSpruch.knopfNeuesKonto }}</a>
        <details class="aufklapp miteinander" data-testid="verhaltensregeln">
          <summary><h3>{{ miteinanderTitel }}</h3><mat-icon class="aufklapp-pfeil" aria-hidden="true">expand_more</mat-icon></summary>
          <ul role="list">
            @for (regel of verhaltensregeln; track regel.text) {
              <li><app-zeichen class="anker" [z]="regel.emoji" />{{ regel.text }}</li>
            }
          </ul>
        </details>
      </mat-card-content>
    </mat-card>
  `,
  styleUrl: '../shared/aufklapp.css',
  styles: [
    `
      .willkommen {
        max-width: 560px;
        margin: 24px auto;
      }
      .titel {
        margin: 0;
        font: inherit;
      }
      .miteinander {
        margin-top: 16px;
      }
      .miteinander h3 {
        font-size: 1rem;
      }
      .miteinander ul {
        list-style: none;
        margin: 4px 0 0;
        padding: 0;
      }
      .miteinander li {
        display: flex;
        gap: 8px;
        margin: 0 0 6px;
      }
      .hauptknopf {
        width: 100%;
        min-height: 48px;
        height: auto;
        white-space: normal;
        line-height: 1.3;
      }
    `,
  ],
})
export class WillkommenComponent {
  readonly ersterSpruch = ERSTER_SPRUCH;
  readonly miteinanderTitel = MITEINANDER_TITEL;
  readonly verhaltensregeln = VERHALTENSREGELN;
  /** Die Begrüßung hat das Wort, solange sie offen ist. */
  private readonly aufBuehne = stimme('willkommen', 'station', () => true, { imInhalt: true });
}
