import { Component, DestroyRef, ElementRef, OnInit, ViewChild, inject } from '@angular/core';
import { FormsModule, NgForm } from '@angular/forms';
import { MatDialog } from '@angular/material/dialog';
import { filter } from 'rxjs/operators';
import {
  BestaetigungsDialogComponent,
  BestaetigungsDialogDaten,
} from '../../shared/components/bestaetigungs-dialog/bestaetigungs-dialog.component';
import { MatButtonModule } from '@angular/material/button';
import { MatCheckboxModule } from '@angular/material/checkbox';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatIconModule } from '@angular/material/icon';
import { MatInputModule } from '@angular/material/input';
import { MatSelectModule } from '@angular/material/select';
import { MatSnackBar, MatSnackBarModule } from '@angular/material/snack-bar';

import {
  Haeppchen,
  HaeppchenAdminListe,
  HaeppchenArt,
  HaeppchenEntwurf,
  HaeppchenInhalt,
  HaeppchenService,
} from '../../services/haeppchen.service';
import { ohneRechte, selbstNachladen } from '../../shared/selbst-nachladen';
import { MotivAuswahlComponent } from '../../shared/teams/motiv-auswahl.component';
import { SaalSpruecheComponent } from '../saal-sprueche/saal-sprueche.component';

/** So viele Wochen ab dieser zeigt die Seite (diese und die nächsten). */
export const WOCHEN_VORAUS = 5;

/** JJJJ-MM-TT plus Tage, ohne Zeitzone. */
export function tagePlus(iso: string, tage: number): string {
  const [j, m, t] = iso.split('-').map(Number);
  return new Date(Date.UTC(j, m - 1, t + tage)).toISOString().slice(0, 10);
}

/** Montag JJJJ-MM-TT als „Woche ab Mo 07.12.2026“. */
export function wocheText(iso: string): string {
  const [j, m, t] = iso.split('-');
  return `Woche ab Mo ${t}.${m}.${j}`;
}

/** Montag JJJJ-MM-TT kurz als „ab 07.12.“. */
export function wocheKurz(iso: string): string {
  const [, m, t] = iso.split('-');
  return `ab ${t}.${m}.`;
}

const ART_NAME: Record<HaeppchenArt, string> = {
  antworten: 'Antworten',
  nachfragen: 'Nachfragen',
  einladen: 'Einladen',
};

/** Bild je Art, nur Zierde (aria-hidden). */
const ART_BILD: Record<HaeppchenArt, string> = {
  antworten: '💬',
  nachfragen: '↩️',
  einladen: '🤝',
};

export type HaeppchenZustand = 'frei' | 'entwurf' | 'leer';

const ZUSTAND_TEXT: Record<HaeppchenZustand, string> = { frei: 'Freigegeben', entwurf: 'Entwurf', leer: 'leer' };
/** Symbol der Wochenübersicht je Zustand (Material Icons) */
const ZUSTAND_ZEICHEN: Record<HaeppchenZustand, string> = { frei: 'check_circle', entwurf: 'edit_note', leer: 'radio_button_unchecked' };

function leererInhalt(): HaeppchenEntwurf {
  return {
    kontext: '',
    aussage: '',
    antworten: [0, 1, 2].map(() => ({ text: '', urteil: '', etikett: '', mit_quelle: false })),
    beste: null,
    restsatz: '',
    regel: '',
    beispiel: '',
    warum_begriff: '',
    warum: '',
    quelle: '',
    masche: '',
    masche_motiv: '',
    hilfe: '',
  };
}

/** Leere optionale Felder als null; ein Motiv nur mit Masche (wie der Suchdienst prüft). */
export function zumSpeichern(inhalt: HaeppchenInhalt): HaeppchenInhalt {
  const leer = (s: string | null | undefined) => (s && s.trim() ? s : null);
  const masche = leer(inhalt.masche);
  return { ...inhalt, masche, masche_motiv: masche ? leer(inhalt.masche_motiv) : null, hilfe: leer(inhalt.hilfe) };
}

/**
 * Admin-Seite „Häppchen“ (Schalter „haeppchen“, Glossar „Kontern-Häppchen“; Sebastian
 * 09.12.2026: „Häppchen als eigene Seite zu konfigurieren“). Oben, ob die Tür „Üben“
 * diese Woche offen ist, und je Art ein Klick: „Freigeben“ für einen Entwurf oder der
 * Schnellweg „Vorlage nehmen + freigeben“ (das nächste ungelaufene aus dem Vorrat des
 * Suchdienstes). Darunter die nächsten Wochen. Das lange Formular erscheint erst bei
 * „Bearbeiten“ oder „Schreiben“; dort lassen sich auch Häppchen künftiger Wochen freigeben,
 * damit sie zum Wochenwechsel schon in der Tür stehen. Die Aktionen (früher Saal-Sprüche) stehen eingeklappt darunter. Geht auch
 * bei Schalter aus, damit die Häppchen vorher bereitstehen. Lädt selbst nach.
 */
@Component({
  selector: 'app-haeppchen-pflege',
  standalone: true,
  imports: [
    FormsModule,
    MatButtonModule,
    MatCheckboxModule,
    MatFormFieldModule,
    MatIconModule,
    MatInputModule,
    MatSelectModule,
    MatSnackBarModule,
    MotivAuswahlComponent,
    SaalSpruecheComponent,
  ],
  template: `
    <h2>Häppchen</h2>
    @if (liste; as l) {
      @if (fehler) {
        <p class="leise" role="status">Aktualisieren gerade nicht möglich, neuer Versuch in Kürze …</p>
      }
      <div class="tuer" [class.offen]="tuerOffen()" role="status" data-testid="tuer">
        <mat-icon aria-hidden="true">{{ tuerOffen() ? 'meeting_room' : 'no_meeting_room' }}</mat-icon>
        <div>
          <p class="gross">{{ tuerOffen() ? 'Häppchen ist in der Tür „Üben“' : 'Kein Häppchen in der Tür „Üben“' }}</p>
          @if (!tuerOffen()) {
            <p data-testid="tuer-grund">
              Ein Häppchen freigeben, dann steht es drin.
            </p>
          }
        </div>
      </div>

      <section class="karte" aria-labelledby="diese-woche-titel" data-testid="diese-woche">
        <div class="kopf">
          <h3 id="diese-woche-titel">Diese Woche <span class="datum">{{ wocheKurz(l.woche) }}</span></h3>
          <span class="zaehler">{{ freiDieseWoche() }} von {{ l.arten.length }} frei</span>
        </div>
        <ul class="arten">
          @for (a of l.arten; track a) {
            @let h = eintrag(l.woche, a);
            @let z = zustand(l.woche, a);
            <li class="art" data-testid="haeppchen-eintrag" [attr.data-art]="a">
              <span class="bild" aria-hidden="true">{{ artBild[a] }}</span>
              <div class="name">
                <strong>{{ artName[a] }}</strong>
                <span class="status" [class]="'status ' + z" data-testid="haeppchen-status" tabindex="-1"
                      [attr.id]="'haeppchen-status-' + l.woche + '-' + a">{{ zustandText[z] }}</span>
              </div>
              <div class="knoepfe">
                @if (h) {
                  <button mat-button type="button" (click)="bearbeiten(l.woche, a)"
                          [attr.aria-label]="artName[a] + ' bearbeiten'">Bearbeiten</button>
                  @if (!h.freigegeben) {
                    <button mat-flat-button color="primary" type="button" (click)="freigeben(h)" [disabled]="speichernd"
                            data-testid="haeppchen-freigeben" [attr.aria-label]="artName[a] + ' freigeben'">Freigeben</button>
                  }
                } @else {
                  <button mat-button type="button" (click)="bearbeiten(l.woche, a)"
                          [attr.aria-label]="artName[a] + ' selbst schreiben'">Schreiben</button>
                  @if (l.vorlagen[a]) {
                    <button mat-flat-button color="primary" type="button" (click)="ausVorrat(l.woche, a)" [disabled]="speichernd"
                            data-testid="haeppchen-vorrat"
                            [attr.aria-label]="artName[a] + ': Vorlage nehmen und freigeben'">Vorlage nehmen + freigeben</button>
                  } @else {
                    <span class="leise" data-testid="vorrat-leer">Vorrat leer oder verplant</span>
                  }
                }
              </div>
              @if (!h && l.vorlagen[a]; as v) {
                <p class="vorschau leise" data-testid="vorrat-vorschau">Vorlage: „{{ v.aussage }}“</p>
              }
              @if (h) {
                <div class="vorschau">
                  <span class="leise">{{ h.inhalt.kontext }}</span>
                  <p class="aussage">„{{ h.inhalt.aussage }}“</p>
                  <span>{{ h.inhalt.regel }}</span>
                  @if (h.eingereicht) {
                    <p class="leise" data-testid="eingereicht-hinweis">{{ EINGEREICHT }}</p>
                  }
                </div>
              }
            </li>
          }
        </ul>
      </section>

      <section class="karte" aria-labelledby="naechste-titel" data-testid="naechste-wochen">
        <div class="kopf"><h3 id="naechste-titel">Nächste Wochen</h3></div>
        <ul class="wochen">
          @for (w of naechsteWochen; track w) {
            <li class="woche" data-testid="naechste-woche">
              <span class="woche-name">{{ wocheKurz(w) }}</span>
              @for (a of l.arten; track a) {
                @let z = zustand(w, a);
                <button type="button" class="chip" (click)="bearbeiten(w, a)" [attr.id]="'haeppchen-chip-' + w + '-' + a"
                        [attr.aria-label]="artName[a] + ', ' + wocheText(w) + ', ' + zustandText[z] + ', bearbeiten'">
                  <mat-icon aria-hidden="true" [class]="'zeichen ' + z">{{ zustandZeichen[z] }}</mat-icon>{{ artName[a] }}
                </button>
              }
            </li>
          }
        </ul>
        <p class="legende leise" aria-hidden="true">
          @for (z of legende; track z) {
            <span><mat-icon [class]="'zeichen ' + z">{{ zustandZeichen[z] }}</mat-icon>{{ zustandText[z] }}</span>
          }
        </p>
      </section>

      @if (l.eingereichte_fruehere?.length) {
        <details class="karte zu" data-testid="eingereichte-fruehere">
          <summary>Eingereichte aus früheren Wochen ({{ l.eingereichte_fruehere!.length }})</summary>
          <ul class="arten">
            @for (h of l.eingereichte_fruehere; track h.woche + h.art) {
              <li class="art" data-testid="eingereicht-frueher">
                <span class="bild" aria-hidden="true">{{ artBild[h.art] }}</span>
                <div class="name"><strong>{{ artName[h.art] }}</strong> <span class="leise">{{ wocheText(h.woche) }}</span></div>
                <div class="knoepfe">
                  <button mat-button type="button" (click)="entfernen(h)" [disabled]="speichernd"
                          [attr.aria-label]="'Häppchen ' + artName[h.art] + ', ' + wocheText(h.woche) + ' entfernen'">Entfernen</button>
                </div>
                <p class="vorschau">„{{ h.inhalt.aussage }}“</p>
              </li>
            }
          </ul>
        </details>
      }

      @if (bearbeitet; as b) {
        <section class="karte formular-karte" aria-labelledby="formular-titel" data-testid="haeppchen-formular-karte">
          <div class="kopf">
            <h3 id="formular-titel" #formularTitel tabindex="-1">{{ artName[b.art] }} · {{ wocheText(b.woche) }}</h3>
          </div>
          @let fh = eintrag(b.woche, b.art);
          <div class="knoepfe schnell" data-testid="formular-schnell">
            @if (fh && !fh.freigegeben) {
              <button mat-flat-button color="primary" type="button" (click)="freigeben(fh)" [disabled]="speichernd"
                      data-testid="formular-freigeben">Gespeicherten Entwurf freigeben</button>
            } @else if (!fh && l.vorlagen[b.art]) {
              <button mat-flat-button color="primary" type="button" (click)="ausVorrat(b.woche, b.art)" [disabled]="speichernd"
                      data-testid="formular-vorrat">Vorlage nehmen + freigeben</button>
            }
          </div>
          @if (fh?.freigegeben) {
            <p class="leise hinweis-frei" data-testid="hinweis-frei">Freigegeben. Speichern macht es wieder zum Entwurf.</p>
          }
          @if (fh?.eingereicht) {
            <p class="leise hinweis-frei" data-testid="formular-eingereicht">{{ EINGEREICHT }}</p>
          }
          <form class="formular" #formular="ngForm" (ngSubmit)="speichern()" data-testid="haeppchen-formular">
            @if (l.vorlagen[b.art]) {
              <div class="knoepfe">
                <button mat-stroked-button type="button" data-testid="haeppchen-vorlage" (click)="vorlage()">Vorlage einsetzen</button>
              </div>
            }
            <mat-form-field appearance="outline" subscriptSizing="dynamic">
              <mat-label>Ort</mat-label>
              <input matInput name="kontext" [(ngModel)]="inhalt.kontext" [maxlength]="l.grenzen['kontext']" required />
              <mat-hint>mit Icon, etwa „📰 Zeitungskommentar“</mat-hint>
            </mat-form-field>
            <mat-form-field appearance="outline" subscriptSizing="dynamic" class="breit">
              <mat-label>Aussage</mat-label>
              <textarea matInput name="aussage" rows="2" [(ngModel)]="inhalt.aussage" [maxlength]="l.grenzen['aussage']" required></textarea>
              <mat-hint>{{ b.art === 'einladen' ? 'der eigene Entwurf, der fordert' : 'wie sie im Netz oder im Chat steht' }}, ohne Anführungszeichen</mat-hint>
            </mat-form-field>

            @for (a of inhalt.antworten; track $index; let i = $index) {
              <fieldset class="antwort">
                <legend>Antwort {{ 'ABC'[i] }}</legend>
                <mat-form-field appearance="outline" subscriptSizing="dynamic" class="breit">
                  <mat-label>Text</mat-label>
                  <textarea matInput [name]="'text' + i" rows="2" [(ngModel)]="a.text" [maxlength]="l.grenzen['antwort']" required></textarea>
                </mat-form-field>
                <mat-form-field appearance="outline" subscriptSizing="dynamic">
                  <mat-label>Kurzurteil</mat-label>
                  <input matInput [name]="'urteil' + i" [(ngModel)]="a.urteil" [maxlength]="l.grenzen['urteil']" required />
                  <mat-hint>zwei, drei Wörter, etwa „wirkt“</mat-hint>
                </mat-form-field>
                <mat-form-field appearance="outline" subscriptSizing="dynamic">
                  <mat-label>Etikett (optional)</mat-label>
                  <input matInput [name]="'etikett' + i" [(ngModel)]="a.etikett" [maxlength]="l.grenzen['etikett']" />
                  <mat-hint>bei Nachfragen, etwa „↩️ Gegenfrage“</mat-hint>
                </mat-form-field>
                <mat-checkbox [name]="'quelle' + i" [(ngModel)]="a.mit_quelle">nennt eine Quelle (🔗)</mat-checkbox>
              </fieldset>
            }

            <fieldset class="antwort masche-feld">
              <legend>Masche (optional)</legend>
              <mat-form-field appearance="outline" subscriptSizing="dynamic">
                <mat-label>Masche</mat-label>
                <input matInput name="masche" [(ngModel)]="inhalt.masche" [maxlength]="grenze(l.grenzen, 'masche', 40)" data-testid="haeppchen-masche" />
                <mat-hint>etwa „Angst vor Kosten“; steht über den Antworten</mat-hint>
              </mat-form-field>
              <app-motiv-auswahl class="breit" [motive]="l.motive ?? []" [kategorien]="l.motiv_kategorien ?? []"
                                 [motiv]="inhalt.masche_motiv ?? ''" (motivChange)="inhalt.masche_motiv = $event"></app-motiv-auswahl>
            </fieldset>

            <mat-form-field appearance="outline" subscriptSizing="dynamic">
              <mat-label>Wirkt am besten</mat-label>
              <mat-select name="beste" [(ngModel)]="inhalt.beste" required [aria-describedby]="inhalt.beste ? '' : 'beste-fehlt'">
                <mat-option value="a">A</mat-option>
                <mat-option value="b">B</mat-option>
                <mat-option value="c">C</mat-option>
              </mat-select>
            </mat-form-field>
            <mat-form-field appearance="outline" subscriptSizing="dynamic" class="breit">
              <mat-label>Tipp beim zweiten Versuch (optional)</mat-label>
              <input matInput name="hilfe" [(ngModel)]="inhalt.hilfe" [maxlength]="grenze(l.grenzen, 'hilfe', 120)" data-testid="haeppchen-hilfe" />
              <mat-hint>ohne Urteil, etwa „Achte darauf, wer hier Angst macht.“</mat-hint>
            </mat-form-field>
            <mat-form-field appearance="outline" subscriptSizing="dynamic" class="breit">
              <mat-label>Satz unter dem Ergebnis (optional)</mat-label>
              <input matInput name="restsatz" [(ngModel)]="inhalt.restsatz" [maxlength]="l.grenzen['restsatz']" />
            </mat-form-field>
            <mat-form-field appearance="outline" subscriptSizing="dynamic">
              <mat-label>Regel</mat-label>
              <input matInput name="regel" [(ngModel)]="inhalt.regel" [maxlength]="l.grenzen['regel']" required />
              <mat-hint>mit Icon, etwa „🌱 Sag, wofür du bist.“</mat-hint>
            </mat-form-field>
            <mat-form-field appearance="outline" subscriptSizing="dynamic" class="breit">
              <mat-label>Beispiel</mat-label>
              <input matInput name="beispiel" [(ngModel)]="inhalt.beispiel" [maxlength]="l.grenzen['beispiel']" required />
            </mat-form-field>
            <mat-form-field appearance="outline" subscriptSizing="dynamic">
              <mat-label>Begriff der Erklärung</mat-label>
              <input matInput name="warum_begriff" [(ngModel)]="inhalt.warum_begriff" [maxlength]="l.grenzen['warum_begriff']" required />
              <mat-hint>etwa „Reaktanz“</mat-hint>
            </mat-form-field>
            <mat-form-field appearance="outline" subscriptSizing="dynamic" class="breit">
              <mat-label>Warum wirkt das?</mat-label>
              <textarea matInput name="warum" rows="5" [(ngModel)]="inhalt.warum" [maxlength]="l.grenzen['warum']" required></textarea>
              <mat-hint>Höchstens zwei Sätze; keine Buchstaben A bis C nennen, die Reihe wird gemischt</mat-hint>
            </mat-form-field>
            <mat-form-field appearance="outline" subscriptSizing="dynamic" class="breit">
              <mat-label>Quelle</mat-label>
              <input matInput name="quelle" [(ngModel)]="inhalt.quelle" [maxlength]="l.grenzen['quelle']" required />
              <mat-hint>nur der Werktitel, keine Personennamen</mat-hint>
            </mat-form-field>
            @if (!inhalt.beste) {
              <p id="beste-fehlt" class="fehlt breit" data-testid="beste-fehlt">Wähl noch, welche Antwort am besten wirkt.</p>
            }
            <div class="knoepfe">
              <button mat-flat-button color="primary" type="submit" [attr.aria-describedby]="inhalt.beste ? null : 'beste-fehlt'" [disabled]="!vollstaendig() || speichernd"
                      data-testid="haeppchen-speichern">Als Entwurf speichern</button>
              <button mat-stroked-button type="button" (click)="schliessen()" data-testid="haeppchen-abbrechen">Abbrechen</button>
              @if (eintrag(b.woche, b.art); as h) {
                <button mat-button type="button" class="entfernen" (click)="entfernen(h)" [disabled]="speichernd"
                        [attr.aria-label]="'Häppchen ' + artName[h.art] + ', ' + wocheText(h.woche) + ' entfernen'">Entfernen</button>
              }
            </div>
          </form>
        </section>
      }

    } @else {
      <p role="status" class="leise">{{ fehler ? 'Häppchen gerade nicht erreichbar, neuer Versuch in Kürze …' : 'Lade Häppchen …' }}</p>
    }
    <!-- Unabhängig von der Häppchen-Liste erreichbar -->
    <details class="karte zu" (toggle)="saalOffen = $any($event.target).open" data-testid="saal-sprueche-aufklapper">
      <summary>Aktionen</summary>
      @if (saalOffen) {
        <app-saal-sprueche></app-saal-sprueche>
      }
    </details>
  `,
  styles: [
    `
      h2 { margin: 0 0 12px; }
      .leise { color: var(--text-leise); }
      .fehlt { margin: 0; font-weight: 700; }
      .tuer {
        display: flex; align-items: center; gap: 16px; margin: 0 0 16px; padding: 12px 16px;
        border-radius: var(--border-radius-medium); border: 1px solid var(--hinweis-rand); background: var(--hinweis-tint);
      }
      .tuer.offen { border-color: var(--primaer-text); background: var(--primaer-tint); }
      .tuer mat-icon { flex-shrink: 0; width: 36px; height: 36px; font-size: 36px; }
      .tuer p { margin: 0; }
      .tuer .gross { font-size: 1.25rem; font-weight: 700; }

      .karte { overflow: hidden; margin-bottom: 16px; overflow-wrap: anywhere; background: var(--ebene-1-grund); border-radius: var(--border-radius-medium); box-shadow: var(--ebene-1-schatten); }
      .kopf {
        display: flex; align-items: center; justify-content: space-between; gap: 4px 12px; flex-wrap: wrap;
        min-height: 48px; padding: 4px 16px; background: var(--karte-kommentar);
      }
      .kopf h3 { margin: 0; font-family: inherit; font-size: 17px; font-weight: 700; color: var(--akzent-schrift); }
      .kopf h3:focus { outline: none; }
      .kopf h3:focus-visible { outline: 2px solid var(--primaer-text); outline-offset: 2px; }
      .datum, .zaehler { font-size: var(--schrift-meta); font-weight: 500; color: var(--text); }

      .arten, .wochen { list-style: none; margin: 0; padding: 0; }
      .art {
        display: grid; grid-template-columns: 40px minmax(0, 1fr) auto; gap: 4px 12px; align-items: center;
        padding: 12px 16px; border-top: 1px solid var(--linie);
      }
      .art:first-child { border-top: 0; }
      .art .bild { font-size: 26px; text-align: center; }
      .name { display: flex; align-items: center; flex-wrap: wrap; gap: 4px 8px; }
      .knoepfe { display: flex; flex-wrap: wrap; align-items: center; gap: 8px; justify-content: flex-end; }
      .vorschau { grid-column: 2 / 4; padding: 8px 12px; background: var(--mulde); border-radius: var(--border-radius-medium); }
      .vorschau .aussage { margin: 2px 0; font-weight: 600; }
      .vorschau .leise { font-size: var(--schrift-meta); }
      .vorschau p:last-child { margin-bottom: 0; }
      p.vorschau { margin: 0; font-size: var(--schrift-meta); }
      .knoepfe.schnell { margin: 0 16px 8px; }
      .knoepfe.schnell:empty { display: none; }
      .hinweis-frei { margin: 0 16px 8px; font-size: var(--schrift-meta); }

      .status {
        display: inline-block; padding: 0 8px; border-radius: 999px; font-size: var(--schrift-meta);
        border: 1px dashed var(--feldrand); color: var(--text-leise); background: var(--mulde);
      }
      .status.entwurf { border-color: var(--hinweis-rand); color: var(--hinweis-text); background: var(--hinweis-tint); }
      .status.frei { border: 1px solid var(--akzent-tanne); color: var(--akzent-schrift); background: var(--primaer-tint); }
      .status:focus-visible { outline: 2px solid var(--primaer-text); outline-offset: 2px; }

      .woche { display: flex; flex-wrap: wrap; align-items: center; gap: 8px; padding: 8px 16px; border-top: 1px solid var(--linie); }
      .woche:first-child { border-top: 0; }
      .woche-name { min-width: 72px; font-weight: 600; }
      .chip {
        display: inline-flex; align-items: center; gap: 6px; min-height: 36px; padding: 4px 12px;
        font: inherit; font-size: var(--schrift-meta); color: var(--text); background: var(--flaeche);
        border: 1px solid var(--feldrand); border-radius: 18px; cursor: pointer;
      }
      .chip:focus-visible { outline: 2px solid var(--primaer-text); outline-offset: 2px; }
      .zeichen { width: 20px; height: 20px; font-size: 20px; color: var(--text-leise); }
      .zeichen.frei { color: var(--primaer-text); }
      .zeichen.entwurf { color: var(--hinweis-text); }
      .legende { display: flex; flex-wrap: wrap; gap: 4px 16px; margin: 4px 16px 12px; font-size: var(--schrift-meta); }
      .legende span { display: inline-flex; align-items: center; gap: 4px; }

      .formular { display: flex; flex-wrap: wrap; gap: 12px; margin: 12px 16px; }
      .formular .knoepfe, .formular fieldset { flex-basis: 100%; margin: 4px 0; justify-content: flex-start; }
      .formular mat-form-field { flex: 1 1 200px; max-width: 280px; }
      .formular mat-form-field.breit { flex: 2 1 280px; max-width: none; }
      fieldset.antwort { display: flex; flex-wrap: wrap; gap: 12px; padding: 8px 12px; border: 1px solid var(--linie); border-radius: 8px; }
      fieldset.antwort legend { padding: 0 4px; font-weight: 700; }
      fieldset.masche-feld app-motiv-auswahl { flex-basis: 100%; }
      .entfernen { margin-left: auto; }

      details.zu > summary {
        display: flex; align-items: center; min-height: 48px; padding: 4px 16px; cursor: pointer;
        background: var(--mulde); font-weight: 700;
      }
      details.zu > summary:focus-visible { outline: 2px solid var(--primaer-text); outline-offset: -2px; }
      details.zu app-saal-sprueche { display: block; padding: 12px; }

      @media (max-width: 599px) {
        .art { grid-template-columns: 32px minmax(0, 1fr); }
        .art .knoepfe { grid-column: 1 / 3; justify-content: flex-start; }
        .vorschau { grid-column: 1 / 3; }
        .formular mat-form-field { max-width: none; }
      }
    `,
  ],
})
export class HaeppchenPflegeComponent implements OnInit {
  liste: HaeppchenAdminListe | null = null;
  fehler = false;
  speichernd = false;
  /** Woche und Art im Formular; null: Formular zu */
  bearbeitet: { woche: string; art: HaeppchenArt } | null = null;
  inhalt: HaeppchenEntwurf = leererInhalt();
  /** Die Wochen nach dieser, in der Übersicht „Nächste Wochen“ */
  naechsteWochen: string[] = [];
  /** Aktionen aufgeklappt; erst dann lädt ihre Liste */
  saalOffen = false;

  protected readonly EINGEREICHT = 'Aus einer Einreichung. Zurückziehen löscht auch deine Änderungen.';
  protected readonly wocheText = wocheText;
  protected readonly wocheKurz = wocheKurz;
  protected readonly artName = ART_NAME;
  protected readonly artBild = ART_BILD;
  protected readonly zustandText = ZUSTAND_TEXT;
  protected readonly zustandZeichen = ZUSTAND_ZEICHEN;
  protected readonly legende: HaeppchenZustand[] = ['frei', 'entwurf', 'leer'];

  @ViewChild('formularTitel') private formularTitel?: ElementRef<HTMLElement>;
  @ViewChild('formular') private formular?: NgForm;

  private readonly service = inject(HaeppchenService);
  private readonly snackBar = inject(MatSnackBar);
  private readonly dialog = inject(MatDialog);
  private readonly destroyRef = inject(DestroyRef);

  /** Die Grenze eines Felds aus der Konfiguration; aeltere Dienste kennen neuere Felder nicht. */
  grenze(grenzen: Record<string, number>, name: string, standard: number): number {
    return grenzen[name] ?? standard;
  }

  ngOnInit(): void {
    const folgen = {
      next: (daten: HaeppchenAdminListe) => this.uebernehmen(daten),
      error: () => (this.fehler = true),
    };
    this.service.liste().subscribe(folgen);
    selbstNachladen(() => this.service.liste(true), this.destroyRef, folgen, { aufhoerenBei: ohneRechte });
  }

  eintrag(woche: string, art: HaeppchenArt): Haeppchen | undefined {
    return this.liste?.haeppchen.find((h) => h.woche === woche && h.art === art);
  }

  zustand(woche: string, art: HaeppchenArt): HaeppchenZustand {
    const h = this.eintrag(woche, art);
    return !h ? 'leer' : h.freigegeben ? 'frei' : 'entwurf';
  }

  freiDieseWoche(): number {
    const l = this.liste;
    return l ? l.arten.filter((a) => this.zustand(l.woche, a) === 'frei').length : 0;
  }

  /** Offen, wenn der Schalter wirkt und diese Woche mindestens ein Häppchen frei ist. */
  tuerOffen(): boolean {
    return !!this.liste?.schalter_wirksam && this.freiDieseWoche() > 0;
  }

  vollstaendig(): boolean {
    const i = this.inhalt;
    const da = (s: string | null | undefined) => !!s && s.trim().length > 0;
    return (
      !!this.bearbeitet &&
      !!i.beste &&
      [i.kontext, i.aussage, i.regel, i.beispiel, i.warum_begriff, i.warum, i.quelle].every(da) &&
      i.antworten.every((a) => da(a.text) && da(a.urteil))
    );
  }

  /** Formular für Woche und Art öffnen: mit dem gespeicherten Inhalt oder leer. */
  bearbeiten(woche: string, art: HaeppchenArt): void {
    const h = this.eintrag(woche, art);
    this.bearbeitet = { woche, art };
    this.inhalt = h ? this.kopie(h.inhalt) : leererInhalt();
    // Das Formular steht unter der Übersicht: Fokus auf seine Überschrift, sonst merkt man es nicht
    setTimeout(() => {
      const titel = this.formularTitel?.nativeElement;
      titel?.focus();
      titel?.scrollIntoView?.({ block: 'start' });
    });
  }

  schliessen(): void {
    this.bearbeitet = null;
    this.inhalt = leererInhalt();
  }

  /** Das nächste ungelaufene Häppchen aus dem Vorrat ins Formular übernehmen. */
  vorlage(): void {
    const vorlage = this.bearbeitet ? this.liste?.vorlagen[this.bearbeitet.art] : null;
    if (vorlage) {
      this.inhalt = this.kopie(vorlage);
    }
  }

  speichern(): void {
    const { beste } = this.inhalt;
    if (!this.vollstaendig() || !beste || this.speichernd || !this.bearbeitet) {
      return;
    }
    const { woche, art } = this.bearbeitet;
    this.speichernd = true;
    this.service.festlegen(woche, art, zumSpeichern({ ...this.inhalt, beste })).subscribe({
      next: (daten) => {
        this.speichernd = false;
        this.uebernehmen(daten);
        this.schliessen();
        this.snackBar.open(`${ART_NAME[art]}, ${wocheText(woche)}: als Entwurf gespeichert. Erscheinen darf es erst nach „Freigeben“.`, 'OK', { duration: 5000 });
        this.statusFokussieren(woche, art);
      },
      error: (fehler: { status?: number; error?: { detail?: unknown } }) => {
        this.speichernd = false;
        this.snackBar.open(this.fehlertext(fehler), 'OK', { duration: 8000 });
      },
    });
  }

  /** Der eine Klick (#933): erst danach erscheint das Häppchen. */
  freigeben(h: Haeppchen): void {
    if (this.speichernd) {
      return;
    }
    this.speichernd = true;
    this.service.freigeben(h.woche, h.art, h.inhalt).subscribe({
      next: (daten) => {
        this.speichernd = false;
        this.uebernehmen(daten);
        this.snackBar.open(`${ART_NAME[h.art]}, ${wocheText(h.woche)}: freigegeben.`, 'OK', { duration: 4000 });
        this.schliessenFalls(h.woche, h.art);
        this.statusFokussieren(h.woche, h.art);
      },
      error: (fehler: { status?: number; error?: { detail?: unknown } }) => {
        this.speichernd = false;
        this.snackBar.open(this.fehlertext(fehler), 'OK', { duration: 8000 });
        // 409: inzwischen geändert, die Liste zeigt den neuen Entwurf
        if (fehler?.status === 409) {
          this.nachladen();
        }
      },
    });
  }

  /** Schnellweg: das nächste ungelaufene Häppchen aus dem Vorrat festlegen und freigeben. */
  ausVorrat(woche: string, art: HaeppchenArt): void {
    if (this.speichernd) {
      return;
    }
    this.speichernd = true;
    this.service.ausVorrat(woche, art).subscribe({
      next: (daten) => {
        this.speichernd = false;
        this.uebernehmen(daten);
        this.snackBar.open(`${ART_NAME[art]}, ${wocheText(woche)}: Vorlage freigegeben.`, 'OK', { duration: 4000 });
        this.schliessenFalls(woche, art);
        this.statusFokussieren(woche, art);
      },
      error: (fehler: { status?: number; error?: { detail?: unknown } }) => {
        this.speichernd = false;
        this.snackBar.open(this.fehlertext(fehler), 'OK', { duration: 8000 });
        this.nachladen();
      },
    });
  }

  /** Entfernen erst nach Rückfrage (UX-Rundgang 08.12.2026). */
  entfernen(h: Haeppchen): void {
    if (this.speichernd) {
      return;
    }
    this.dialog
      .open(BestaetigungsDialogComponent, {
        data: {
          titel: 'Häppchen entfernen?',
          text: `${ART_NAME[h.art]}, ${wocheText(h.woche)}: Das Häppchen wird gelöscht. Das lässt sich nicht rückgängig machen.`,
          ja: 'Entfernen',
          nein: 'Abbrechen',
        } satisfies BestaetigungsDialogDaten,
        autoFocus: 'dialog',
      })
      .afterClosed()
      .pipe(filter((ja) => ja === true))
      .subscribe(() => this.entfernenBestaetigt(h));
  }

  private entfernenBestaetigt(h: Haeppchen): void {
    if (this.speichernd) {
      return;
    }
    this.speichernd = true;
    this.service.entfernen(h.woche, h.art).subscribe({
      next: () => {
        this.speichernd = false;
        this.snackBar.open(`${ART_NAME[h.art]}, ${wocheText(h.woche)}: entfernt.`, 'OK', { duration: 4000 });
        if (this.liste) {
          this.liste = {
            ...this.liste,
            haeppchen: this.liste.haeppchen.filter((x) => !(x.woche === h.woche && x.art === h.art)),
            eingereichte_fruehere: this.liste.eingereichte_fruehere?.filter((x) => !(x.woche === h.woche && x.art === h.art)),
          };
        }
        this.schliessen();
        this.nachladen();
      },
      error: (fehler: { status?: number; error?: { detail?: unknown } }) => {
        this.speichernd = false;
        this.snackBar.open(this.fehlertext(fehler), 'OK', { duration: 8000 });
      },
    });
  }

  private nachladen(): void {
    this.service.liste().subscribe({ next: (daten) => this.uebernehmen(daten), error: () => undefined });
  }

  /** Der Knopf ist weg: Fokus auf den Status derselben Zeile (diese Woche) oder den Chip
   * (nächste Wochen) statt auf die Seite. */
  private statusFokussieren(woche: string, art: HaeppchenArt): void {
    setTimeout(() =>
      (
        document.getElementById(`haeppchen-status-${woche}-${art}`) ?? document.getElementById(`haeppchen-chip-${woche}-${art}`)
      )?.focus(),
    );
  }

  /** Nach Freigabe aus dem Formular: das Formular dieses Häppchens schließen. */
  private schliessenFalls(woche: string, art: HaeppchenArt): void {
    if (this.bearbeitet?.woche === woche && this.bearbeitet.art === art) {
      this.schliessen();
    }
  }

  private uebernehmen(daten: HaeppchenAdminListe): void {
    this.fehler = false;
    this.liste = daten;
    this.naechsteWochen = Array.from({ length: WOCHEN_VORAUS - 1 }, (_, i) => tagePlus(daten.woche, 7 * (i + 1)));
  }

  private kopie(inhalt: HaeppchenInhalt): HaeppchenEntwurf {
    return {
      ...leererInhalt(),
      ...inhalt,
      restsatz: inhalt.restsatz ?? '',
      masche: inhalt.masche ?? '',
      masche_motiv: inhalt.masche_motiv ?? '',
      hilfe: inhalt.hilfe ?? '',
      antworten: inhalt.antworten.map((a) => ({ ...a, etikett: a.etikett ?? '', mit_quelle: !!a.mit_quelle })),
    };
  }

  private fehlertext(fehler: { status?: number; error?: { detail?: unknown } }): string {
    const detail = fehler?.error?.detail;
    if ((fehler?.status === 422 || fehler?.status === 409) && typeof detail === 'string') {
      return detail;
    }
    return 'Das hat nicht geklappt. Bitte gleich noch einmal versuchen.';
  }
}
