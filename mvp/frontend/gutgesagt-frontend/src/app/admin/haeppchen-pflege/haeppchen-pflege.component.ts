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
import { MatInputModule } from '@angular/material/input';
import { MatSelectModule } from '@angular/material/select';
import { MatSnackBar, MatSnackBarModule } from '@angular/material/snack-bar';

import {
  Haeppchen,
  HaeppchenAdminListe,
  HaeppchenArt,
  HaeppchenInhalt,
  HaeppchenService,
} from '../../services/haeppchen.service';
import { ohneRechte, selbstNachladen } from '../../shared/selbst-nachladen';
import { MotivAuswahlComponent } from '../../shared/teams/motiv-auswahl.component';

/** So viele Wochen ab dieser bietet das Formular an. */
export const WOCHEN_VORAUS = 8;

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

const ART_NAME: Record<HaeppchenArt, string> = {
  antworten: 'Antworten',
  nachfragen: 'Nachfragen',
  einladen: 'Einladen',
};

function leererInhalt(): HaeppchenInhalt {
  return {
    kontext: '',
    aussage: '',
    antworten: [0, 1, 2].map(() => ({ text: '', urteil: '', etikett: '', mit_quelle: false })),
    beste: 'b',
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
 * Kontern-Häppchen auf der Seite „Schalter“ (Schalter „haeppchen“, Glossar
 * „Kontern-Häppchen“): je Woche und Art ein Häppchen festlegen, ersetzen und entfernen; der
 * Startinhalt lässt sich als Vorlage übernehmen. Geht auch bei Schalter aus, damit die
 * Häppchen vorher bereitstehen. Nur öffentlicher Übungstext, keine Namen. Lädt selbst nach.
 */
@Component({
  selector: 'app-haeppchen-pflege',
  standalone: true,
  imports: [
    FormsModule,
    MatButtonModule,
    MatCheckboxModule,
    MatFormFieldModule,
    MatInputModule,
    MatSelectModule,
    MatSnackBarModule,
    MotivAuswahlComponent,
  ],
  template: `
    <section class="haeppchen-pflege mat-elevation-z1" aria-labelledby="haeppchen-pflege-titel" data-testid="haeppchen-pflege">
      <div class="kopf"><h3 id="haeppchen-pflege-titel">Kontern-Häppchen</h3></div>
      <p>
        Je Woche und Art ein Häppchen: eine Aussage, drei Antworten mit Kurzurteil, die beste, eine Regel mit
        Beispiel, die Erklärung und die Quelle (nur der Werktitel, keine Namen). Ab Montag gilt das neue; die
        Startseite zeigt die Aussage der ersten Art als Aussage der Woche.
      </p>
      @if (liste; as l) {
        <p class="zustand" data-testid="haeppchen-zustand">Schalter: {{ l.schalter_wirksam ? 'wirksam' : 'aus' }}</p>
        @if (l.haeppchen.length === 0) {
          <p class="leise">Ab dieser Woche kein Häppchen festgelegt.</p>
        }
        <ul class="liste">
          @for (h of l.haeppchen; track h.woche + h.art) {
            <li data-testid="haeppchen-eintrag">
              <strong>{{ wocheText(h.woche) }} · {{ artName[h.art] }}</strong>@if (h.woche === l.woche) {<span class="leise"> · diese Woche</span>}
              <span class="status" [class.frei]="h.freigegeben" data-testid="haeppchen-status" tabindex="-1" [attr.id]="'haeppchen-status-' + h.woche + '-' + h.art">{{ h.freigegeben ? 'Freigegeben' : 'Entwurf' }}</span>
              <br />„{{ h.inhalt.aussage }}“ · {{ h.inhalt.regel }}
              <span class="knoepfe">
                @if (!h.freigegeben) {
                  <button mat-flat-button color="primary" type="button" (click)="freigeben(h)" [disabled]="speichernd"
                          data-testid="haeppchen-freigeben"
                          [attr.aria-label]="'Häppchen ' + artName[h.art] + ', ' + wocheText(h.woche) + ' freigeben'">Freigeben</button>
                }
                <button mat-stroked-button type="button" (click)="bearbeiten(h)"
                        [attr.aria-label]="'Häppchen ' + artName[h.art] + ', ' + wocheText(h.woche) + ' ändern'">Ändern</button>
                <button mat-stroked-button type="button" (click)="entfernen(h)" [disabled]="speichernd"
                        [attr.aria-label]="'Häppchen ' + artName[h.art] + ', ' + wocheText(h.woche) + ' entfernen'">Entfernen</button>
              </span>
            </li>
          }
        </ul>

        <form class="formular" #formular="ngForm" (ngSubmit)="speichern()" data-testid="haeppchen-formular">
          <h4>Häppchen festlegen</h4>
          <mat-form-field appearance="outline" subscriptSizing="dynamic">
            <mat-label>Woche</mat-label>
            <mat-select name="woche" [(ngModel)]="woche" required>
              @for (w of wochen; track w) {
                <mat-option [value]="w">{{ wocheText(w) }}</mat-option>
              }
            </mat-select>
          </mat-form-field>
          <mat-form-field appearance="outline" subscriptSizing="dynamic">
            <mat-label>Art</mat-label>
            <mat-select name="art" [(ngModel)]="art" required>
              @for (a of l.arten; track a) {
                <mat-option [value]="a">{{ artName[a] }}</mat-option>
              }
            </mat-select>
          </mat-form-field>
          <div class="knoepfe">
            <button mat-stroked-button type="button" data-testid="haeppchen-vorlage" (click)="vorlage()">Startinhalt als Vorlage</button>
          </div>

          <mat-form-field appearance="outline" subscriptSizing="dynamic">
            <mat-label>Ort</mat-label>
            <input matInput name="kontext" [(ngModel)]="inhalt.kontext" [maxlength]="l.grenzen['kontext']" required />
            <mat-hint>mit Icon, etwa „📰 Zeitungskommentar“</mat-hint>
          </mat-form-field>
          <mat-form-field appearance="outline" subscriptSizing="dynamic" class="breit">
            <mat-label>Aussage</mat-label>
            <textarea #erstesFeld matInput name="aussage" rows="2" [(ngModel)]="inhalt.aussage" [maxlength]="l.grenzen['aussage']" required></textarea>
            <mat-hint>{{ art === 'einladen' ? 'der eigene Entwurf, der fordert' : 'wie sie im Netz oder im Chat steht' }}, ohne Anführungszeichen</mat-hint>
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
              <input matInput name="masche" [(ngModel)]="inhalt.masche" [maxlength]="l.grenzen['masche'] ?? 40" data-testid="haeppchen-masche" />
              <mat-hint>welche Masche die Aussage nutzt, etwa „Angst vor Kosten“; steht über den Antworten</mat-hint>
            </mat-form-field>
            <app-motiv-auswahl class="breit" [motive]="l.motive ?? []" [kategorien]="l.motiv_kategorien ?? []"
                               [motiv]="inhalt.masche_motiv ?? ''" (motivChange)="inhalt.masche_motiv = $event"></app-motiv-auswahl>
            <span class="leise">Ohne Motiv zeigt die App 🎭 Masken.</span>
          </fieldset>

          <mat-form-field appearance="outline" subscriptSizing="dynamic">
            <mat-label>Wirkt am besten</mat-label>
            <mat-select name="beste" [(ngModel)]="inhalt.beste" required>
              <mat-option value="a">A</mat-option>
              <mat-option value="b">B</mat-option>
              <mat-option value="c">C</mat-option>
            </mat-select>
          </mat-form-field>
          <mat-form-field appearance="outline" subscriptSizing="dynamic" class="breit">
            <mat-label>Tipp beim zweiten Versuch (optional)</mat-label>
            <input matInput name="hilfe" [(ngModel)]="inhalt.hilfe" [maxlength]="l.grenzen['hilfe'] ?? 120" data-testid="haeppchen-hilfe" />
            <mat-hint>ohne Urteil, etwa „Achte darauf, wer hier Angst macht.“; ohne: ein allgemeiner Satz je Art</mat-hint>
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
          <div class="knoepfe">
            <button mat-flat-button color="primary" type="submit" [disabled]="!vollstaendig() || speichernd"
                    data-testid="haeppchen-speichern">Häppchen speichern</button>
          </div>
        </form>
      } @else {
        <p role="status" class="leise">{{ fehler ? 'Häppchen gerade nicht erreichbar, neuer Versuch in Kürze …' : 'Lade Häppchen …' }}</p>
      }
    </section>
  `,
  styles: [
    `
      .status {
        display: inline-block;
        margin-left: 8px;
        padding: 0 8px;
        border-radius: 999px;
        border: 1px dashed var(--hinweis-rand);
        color: var(--hinweis-text);
        background: var(--hinweis-tint);
        font-size: var(--schrift-meta);
      }
      .status.frei {
        border: 1px solid var(--akzent-tanne);
        color: var(--akzent-schrift);
        background: var(--primaer-tint);
      }

      .haeppchen-pflege { overflow: hidden; padding: 0 0 12px; margin-bottom: 12px; overflow-wrap: anywhere; background: var(--flaeche); }
      .haeppchen-pflege > p { margin: 4px 16px; }
      .kopf { display: flex; align-items: center; min-height: 48px; margin-bottom: 8px; padding: 4px 8px 4px 16px; background: var(--karte-kommentar); }
      .kopf h3 { margin: 0; font-family: inherit; font-size: 17px; font-weight: 700; color: var(--akzent-schrift); }
      .zustand { font-weight: 500; }
      .leise { color: var(--text-leise); }
      .liste { margin: 8px 16px; padding: 0; list-style: none; }
      .liste li { padding: 8px 0; border-top: 1px solid var(--linie); }
      .knoepfe { display: flex; flex-wrap: wrap; gap: 8px; margin-top: 8px; }
      .formular { display: flex; flex-wrap: wrap; gap: 12px; margin: 8px 16px 4px; }
      .formular h4, .formular .knoepfe, .formular fieldset { flex-basis: 100%; margin: 4px 0; }
      .formular mat-form-field { flex: 1 1 200px; max-width: 280px; }
      .formular mat-form-field.breit { flex: 2 1 280px; max-width: none; }
      fieldset.antwort { display: flex; flex-wrap: wrap; gap: 12px; padding: 8px 12px; border: 1px solid var(--linie); border-radius: 8px; }
      fieldset.antwort legend { padding: 0 4px; font-weight: 700; }
      fieldset.masche-feld app-motiv-auswahl { flex-basis: 100%; }
    `,
  ],
})
export class HaeppchenPflegeComponent implements OnInit {
  liste: HaeppchenAdminListe | null = null;
  fehler = false;
  speichernd = false;
  wochen: string[] = [];
  woche = '';
  art: HaeppchenArt = 'antworten';
  inhalt: HaeppchenInhalt = leererInhalt();

  protected readonly wocheText = wocheText;
  protected readonly artName = ART_NAME;

  @ViewChild('erstesFeld') private erstesFeld?: ElementRef<HTMLTextAreaElement>;

  private readonly service = inject(HaeppchenService);
  private readonly snackBar = inject(MatSnackBar);
  private readonly dialog = inject(MatDialog);
  @ViewChild('formular') private formular?: NgForm;
  private readonly destroyRef = inject(DestroyRef);

  ngOnInit(): void {
    const folgen = {
      next: (daten: HaeppchenAdminListe) => this.uebernehmen(daten),
      error: () => (this.fehler = true),
    };
    this.service.liste().subscribe(folgen);
    selbstNachladen(() => this.service.liste(true), this.destroyRef, folgen, { aufhoerenBei: ohneRechte });
  }

  vollstaendig(): boolean {
    const i = this.inhalt;
    const da = (s: string | null | undefined) => !!s && s.trim().length > 0;
    return (
      !!this.woche &&
      [i.kontext, i.aussage, i.regel, i.beispiel, i.warum_begriff, i.warum, i.quelle].every(da) &&
      i.antworten.every((a) => da(a.text) && da(a.urteil))
    );
  }

  /** Den Startinhalt der gewählten Art ins Formular übernehmen. */
  vorlage(): void {
    const vorlage = this.liste?.vorlagen[this.art];
    if (vorlage) {
      this.inhalt = this.kopie(vorlage);
      this.erstesFeld?.nativeElement.focus();
    }
  }

  bearbeiten(h: Haeppchen): void {
    // Eine Woche jenseits der Auswahl (etwa über die Schnittstelle gesetzt) dazunehmen
    if (!this.wochen.includes(h.woche)) {
      this.wochen = [...this.wochen, h.woche].sort();
    }
    this.woche = h.woche;
    this.art = h.art;
    this.inhalt = this.kopie(h.inhalt);
    // Ohne Sicht merkt man sonst nicht, dass das Formular weiter unten befüllt wurde
    this.erstesFeld?.nativeElement.focus();
  }

  speichern(): void {
    if (!this.vollstaendig() || this.speichernd) {
      return;
    }
    const woche = this.woche;
    const art = this.art;
    this.speichernd = true;
    this.service.festlegen(woche, art, zumSpeichern(this.inhalt)).subscribe({
      next: (daten) => {
        this.speichernd = false;
        this.inhalt = leererInhalt();
        this.uebernehmen(daten);
        // Leeres Formular ohne rote Pflichtfelder: Abschicken und Berühren zurücksetzen,
        // nachdem ngModel die leeren Werte übernommen hat (UX-Rundgang 08.12.2026)
        setTimeout(() => this.formular?.resetForm(this.formular.value));
        this.snackBar.open(`Häppchen ${ART_NAME[art]} für ${wocheText(woche)} als Entwurf gespeichert. Erscheinen darf es erst nach „Freigeben“.`, 'OK', { duration: 4000 });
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
        this.snackBar.open(`Häppchen ${ART_NAME[h.art]} für ${wocheText(h.woche)} freigegeben.`, 'OK', { duration: 4000 });
        // Der Knopf ist weg: Fokus auf den neuen Status derselben Zeile statt auf die Seite
        setTimeout(() => document.getElementById(`haeppchen-status-${h.woche}-${h.art}`)?.focus());
      },
      error: (fehler: { status?: number; error?: { detail?: unknown } }) => {
        this.speichernd = false;
        this.snackBar.open(this.fehlertext(fehler), 'OK', { duration: 8000 });
        // 409: inzwischen geändert, die Liste zeigt den neuen Entwurf
        if (fehler?.status === 409) {
          this.service.liste().subscribe({ next: (daten) => this.uebernehmen(daten), error: () => undefined });
        }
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
        this.snackBar.open(`Häppchen ${ART_NAME[h.art]} für ${wocheText(h.woche)} entfernt.`, 'OK', { duration: 4000 });
        if (this.liste) {
          this.liste = {
            ...this.liste,
            haeppchen: this.liste.haeppchen.filter((x) => !(x.woche === h.woche && x.art === h.art)),
          };
        }
        this.service.liste().subscribe({ next: (daten) => this.uebernehmen(daten), error: () => undefined });
      },
      error: (fehler: { status?: number; error?: { detail?: unknown } }) => {
        this.speichernd = false;
        this.snackBar.open(this.fehlertext(fehler), 'OK', { duration: 8000 });
      },
    });
  }

  private uebernehmen(daten: HaeppchenAdminListe): void {
    this.fehler = false;
    this.liste = daten;
    this.wochen = Array.from({ length: WOCHEN_VORAUS }, (_, i) => tagePlus(daten.woche, 7 * i));
    if (!this.wochen.includes(this.woche)) {
      this.woche = daten.woche;
    }
  }

  private kopie(inhalt: HaeppchenInhalt): HaeppchenInhalt {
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
