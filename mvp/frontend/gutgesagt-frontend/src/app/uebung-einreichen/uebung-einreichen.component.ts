import { ChangeDetectionStrategy, Component, OnInit, inject, signal } from '@angular/core';
import { HttpErrorResponse } from '@angular/common/http';
import { FormControl, FormsModule, NgForm } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { MatButtonModule } from '@angular/material/button';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatRadioModule } from '@angular/material/radio';
import { MatSelectModule } from '@angular/material/select';
import { Observable } from 'rxjs';

import { EinwilligungHinweisComponent } from '../einwilligung/einwilligung-hinweis.component';
import { Art9EinwilligungZustand } from '../services/art9-einwilligung-zustand';
import { einwilligungFehlt } from '../services/art9-einwilligung.service';
import { Buchstabe, HaeppchenArt, HaeppchenInhalt } from '../services/haeppchen.service';
import { Einreichung, EigeneEinreichungen, UebungEinreichenService } from '../services/uebung-einreichen.service';
import { LEGAL_ENTITY } from '../shared/legal-entity';
import { Cc0HinweisComponent } from '../shared/cc0-hinweis/cc0-hinweis.component';
import { UebungInhaltComponent } from './uebung-inhalt.component';

export const STATUS_TEXT: Record<Einreichung['status'], string> = {
  offen: 'Wartet auf die Redaktion',
  freigegeben: 'Freigegeben, erscheint bald',
  erschienen: 'Erschienen',
  abgelehnt: 'Nicht genommen',
};

/** Der Inhalt im Formular: Die beste Antwort ist null, bis die Person selbst gewählt hat. */
export type UebungEntwurf = Omit<HaeppchenInhalt, 'beste'> & { beste: Buchstabe | null };

export function leereUebung(): UebungEntwurf {
  return {
    kontext: '',
    aussage: '',
    antworten: [0, 1, 2].map(() => ({ text: '', urteil: '' })),
    beste: null,
    regel: '',
    beispiel: '',
    warum_begriff: '',
    warum: '',
    quelle: '',
  };
}

/** Der Text des Servers, wenn er einer ist; sonst ein allgemeiner Satz. */
export function fehlertext(fehler: unknown): string {
  const detail = fehler instanceof HttpErrorResponse ? fehler.error?.detail : null;
  return typeof detail === 'string' && fehler instanceof HttpErrorResponse && [409, 422, 403, 404].includes(fehler.status)
    ? detail
    : 'Das hat nicht geklappt. Versuch es noch einmal.';
}

/** Seite „Übung einreichen“ (Schalter uebung_einreichen): das Formular und die eigenen. */
@Component({
  selector: 'app-uebung-einreichen',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [Cc0HinweisComponent, EinwilligungHinweisComponent, FormsModule, MatButtonModule, MatFormFieldModule, MatRadioModule, MatSelectModule, RouterLink, UebungInhaltComponent],
  styleUrl: './uebung-einreichen.css',
  template: `
    <div class="seite">
      @if (stand(); as s) {
        @if (s.aktiv) {
          <app-einwilligung-hinweis [formular]="entwurf" />
          <form #f="ngForm" (ngSubmit)="einreichen(f)" data-testid="einreichen-formular">
            <span class="feldname" id="art-name">Art</span>
            <mat-form-field appearance="outline" subscriptSizing="dynamic">
              <mat-select name="art" [(ngModel)]="art" aria-labelledby="art-name" data-testid="art">
                <mat-option value="antworten">Antworten</mat-option>
                <mat-option value="nachfragen">Nachfragen</mat-option>
                <mat-option value="einladen">Einladen</mat-option>
              </mat-select>
            </mat-form-field>
            <label for="kontext">Wo fällt der Satz?</label>
            <input id="kontext" type="text" name="kontext" [(ngModel)]="inhalt.kontext" maxlength="40" required placeholder="Familienchat">
            <label for="aussage">Der Satz</label>
            <textarea id="aussage" name="aussage" [(ngModel)]="inhalt.aussage" maxlength="200" required rows="2"></textarea>
            <mat-radio-group name="beste" [(ngModel)]="inhalt.beste" required aria-required="true" aria-label="Welche Antwort wirkt am besten?" [attr.aria-describedby]="inhalt.beste ? null : 'wahl-fehlt'">
            @for (a of inhalt.antworten; track $index; let i = $index) {
              <fieldset>
                <legend>Antwort {{ buchstaben[i] }}</legend>
                <textarea [name]="'text' + i" [(ngModel)]="a.text" maxlength="200" required rows="2" [attr.aria-label]="'Text der Antwort ' + buchstaben[i]"></textarea>
                <input class="urteil" type="text" [name]="'urteil' + i" [(ngModel)]="a.urteil" maxlength="40" required placeholder="Kurzurteil" [attr.aria-label]="'Kurzurteil zu Antwort ' + buchstaben[i]">
                <mat-radio-button class="wahl" [value]="werte[i]"><span class="visually-hidden">Antwort {{ buchstaben[i] }}: </span>Wirkt am besten</mat-radio-button>
              </fieldset>
            }
            </mat-radio-group>
            <label for="regel">Regel zum Merken</label>
            <input id="regel" type="text" name="regel" [(ngModel)]="inhalt.regel" maxlength="60" required>
            <label for="beispiel">Beispiel</label>
            <input id="beispiel" type="text" name="beispiel" [(ngModel)]="inhalt.beispiel" maxlength="120" required>
            <label for="begriff">Warum, in einem Begriff</label>
            <input id="begriff" type="text" name="warum_begriff" [(ngModel)]="inhalt.warum_begriff" maxlength="60" required>
            <label for="warum">Warum</label>
            <textarea id="warum" name="warum" [(ngModel)]="inhalt.warum" maxlength="300" required rows="3"></textarea>
            <label for="quelle">Quelle (nur der Werktitel)</label>
            <input id="quelle" type="text" name="quelle" [(ngModel)]="inhalt.quelle" maxlength="200" required>
            <p appCc0Hinweis></p>
            <p data-testid="einreichen-datenschutz">
              Deine Übung speichern wir mit deinem Konto. Deine Einwilligung zu besonderen Daten gilt auch für sie;
              widerrufst du, löschen wir sie.
              <a routerLink="/datenschutz" fragment="uebung-einreichen" target="_blank" rel="noopener">Datenschutz</a>
            </p>
            <!-- Wortlaut Jura 23.12.2026 -->
            <p data-testid="einreichen-pruefung">
              Ein Mensch aus unserem Team prüft jede Übung. Einen Anspruch auf Veröffentlichung gibt es nicht. Wir lehnen
              etwa ab, was gegen Abschnitt 6 der
              <a routerLink="/nutzungsbedingungen" target="_blank" rel="noopener">Nutzungsbedingungen</a>
              verstößt oder nicht zu den Übungen passt, und können eine Übung auch später zurückziehen. Den Grund siehst du
              unter „Deine Übungen“. Hältst du die Entscheidung für falsch,
              <a href="mailto:{{ KONTAKT_MAIL }}">schreib uns</a>; ein Mensch prüft sie erneut.
            </p>
            @if (!inhalt.beste) {
              <p id="wahl-fehlt" class="fehler" data-testid="wahl-fehlt">Wähl noch, welche Antwort am besten wirkt.</p>
            }
            <button mat-flat-button color="primary" type="submit" [attr.aria-describedby]="inhalt.beste ? null : 'wahl-fehlt'" [disabled]="f.invalid || laeuft()">Einreichen</button>
          </form>
        }
        <p role="status">{{ meldung() }}</p>
        @if (s.einreichungen.length) {
          <h2>Deine Übungen</h2>
          <ul class="liste">
            @for (e of s.einreichungen; track e.id) {
              <li class="karte" data-testid="eigene-uebung">
                <p><strong>{{ statusText[e.status] }}</strong>@if (e.grund) {<span>: {{ e.grund }}</span>}</p>
                @if (e.status === 'abgelehnt') {
                  <p data-testid="widerspruch">Du hältst das für falsch? Schreib an <a href="mailto:{{ KONTAKT_MAIL }}">{{ KONTAKT_MAIL }}</a>.</p>
                }
                <details>
                  <summary>„{{ e.inhalt.aussage }}“</summary>
                  <app-uebung-inhalt [inhalt]="e.inhalt" />
                </details>
                @if (e.status !== 'erschienen') {
                  <button mat-button type="button" (click)="zuruecknehmen(e.id)" [disabled]="laeuft()">Löschen</button>
                }
              </li>
            }
          </ul>
        }
      } @else if (stand() === null) {
        <p role="alert">Das lädt gerade nicht. Versuch es später noch einmal.</p>
      }
    </div>
  `,
})
export class UebungEinreichenComponent implements OnInit {
  private readonly service = inject(UebungEinreichenService);
  private readonly einwilligung = inject(Art9EinwilligungZustand);

  readonly statusText = STATUS_TEXT;
  readonly KONTAKT_MAIL = LEGAL_ENTITY.KONTAKT_MAIL;
  readonly buchstaben = ['A', 'B', 'C'];
  readonly werte = ['a', 'b', 'c'] as const;
  /** undefined: lädt; null: Fehler. */
  readonly stand = signal<EigeneEinreichungen | null | undefined>(undefined);
  readonly laeuft = signal(false);
  readonly meldung = signal('');
  /**
   * Was im Formular steht. Als FormControl, weil der Hinweiskasten es so über den Umweg zur
   * Einwilligung aufhebt und wieder einsetzt (einwilligung-hinweis.component.ts).
   */
  readonly entwurf = new FormControl<{ art: HaeppchenArt; inhalt: UebungEntwurf }>(
    { art: 'antworten', inhalt: leereUebung() },
    { nonNullable: true },
  );
  get art(): HaeppchenArt {
    return this.entwurf.value.art;
  }
  set art(art: HaeppchenArt) {
    this.entwurf.value.art = art;
  }
  get inhalt(): UebungEntwurf {
    return this.entwurf.value.inhalt;
  }

  ngOnInit(): void {
    this.service.eigene().subscribe({
      next: (stand) => this.stand.set(stand),
      error: () => this.stand.set(null),
    });
  }

  einreichen(formular: NgForm): void {
    const { beste } = this.inhalt;
    if (formular.invalid || !beste || this.laeuft()) {
      return;
    }
    this.ausfuehren(this.service.einreichen(this.art, { ...this.inhalt, beste }), () => {
      this.entwurf.setValue({ art: this.art, inhalt: leereUebung() });
      // Nach dem Zurücksetzen, sonst gelten die leeren Felder sofort als falsch
      formular.resetForm({ art: this.art, beste: null });
      this.meldung.set('Danke. Die Redaktion schaut sich deine Übung an.');
    });
  }

  zuruecknehmen(id: string): void {
    this.ausfuehren(this.service.zuruecknehmen(id), () => this.meldung.set('Gelöscht.'));
  }

  private ausfuehren(anfrage: Observable<EigeneEinreichungen>, danach: () => void): void {
    this.laeuft.set(true);
    this.meldung.set('');
    anfrage.subscribe({
      next: (stand) => {
        this.stand.set(stand);
        this.laeuft.set(false);
        danach();
      },
      error: (fehler) => {
        this.laeuft.set(false);
        if (einwilligungFehlt(fehler)) {
          // Der Hinweiskasten über dem Formular sagt, was fehlt; das Geschriebene bleibt stehen
          this.einwilligung.hinweisZeigen();
          return;
        }
        this.meldung.set(fehlertext(fehler));
      },
    });
  }
}
