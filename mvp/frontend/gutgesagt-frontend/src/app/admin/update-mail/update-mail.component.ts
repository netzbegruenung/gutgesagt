import { ChangeDetectorRef, Component, DestroyRef, ElementRef, OnInit, ViewChild, inject } from '@angular/core';
import { CommonModule } from '@angular/common';
import { HttpClient, HttpErrorResponse } from '@angular/common/http';
import { FormsModule } from '@angular/forms';
import { DomSanitizer, SafeHtml } from '@angular/platform-browser';
import { MatButtonModule } from '@angular/material/button';
import { MatDialog, MatDialogModule } from '@angular/material/dialog';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatInputModule } from '@angular/material/input';
import { Subject } from 'rxjs';
import { filter, switchMap, tap } from 'rxjs/operators';

import { environment } from '../../../environments/environment';
import {
  BestaetigungsDialogComponent,
  BestaetigungsDialogDaten,
} from '../../shared/components/bestaetigungs-dialog/bestaetigungs-dialog.component';
import { NACHLADEN_MS, nachladeStrom, ohneRechte } from '../../shared/selbst-nachladen';

/** GET /api/v1/moderation/update-mail */
export interface UpdateMailStand {
  aktiv: boolean;
  fehlt: string[];
  letzter_versand: {
    am: string;
    betreff: string;
    anzahl: number;
    fehlgeschlagen: number;
    laeuft: boolean;
    /** Lief einen Tag ohne Abschluss (Neustart mitten im Versand). */
    abgebrochen?: boolean;
  } | null;
  naechster_versand_ab: string | null;
  mindestabstand_tage: number;
}

interface BildEntwurf {
  name: string;
  /** base64 ohne data:-Vorsilbe */
  daten: string;
  dateiname: string;
}

/** Wie in domain/update_mail.py: drei Bilder samt base64 bleiben unter 1 MB je Anfrage. */
export const BILDER_MAX = 3;
export const BILD_BYTES_MAX = 200_000;

const FEHLT_TEXT: Record<string, string> = {
  smtp: 'SMTP-Versand (SEMANTIC_SEARCH_SMTP_HOST, …_MAIL_ABSENDER)',
  realm: 'Zugang zum Realm (SEMANTIC_SEARCH_KEYCLOAK_ADMIN_CLIENT_ID/_SECRET)',
  geheimnis: 'Schlüssel der Abmeldelinks (SEMANTIC_SEARCH_UPDATE_MAIL_GEHEIMNIS, mind. 32 Zeichen)',
  anschrift: 'Anschrift des Vereins (SEMANTIC_SEARCH_UPDATE_MAIL_ANSCHRIFT)',
  app_url: 'Adresse der App (SEMANTIC_SEARCH_APP_URL)',
};

const BASIS = `${environment.baseUrl}/api/v1/moderation/update-mail`;

/**
 * Admin-Seite „Update-Mail“ (Schalter update_mail, Jura-Akte 09.12.2026): Betreff und Text
 * (Markdown) schreiben, bis zu drei Bilder anhängen, Vorschau, Test an die eigene Adresse,
 * dann Versand an alle mit Einwilligung und bestätigter Adresse. Vor dem Versand nennt eine
 * Rückfrage die Zahl der Empfänger:innen; der Server lässt höchstens alle 28 Tage einen Versand
 * zu. Die Seite sieht nie Adressen, nur Zahlen. Der Stand lädt selbst nach.
 */
@Component({
  selector: 'app-update-mail-admin',
  standalone: true,
  imports: [CommonModule, FormsModule, MatButtonModule, MatDialogModule, MatFormFieldModule, MatInputModule],
  template: `
    <section class="update-mail" aria-labelledby="update-mail-titel">
      <h2 id="update-mail-titel">Update-Mail</h2>

      <p *ngIf="!stand" role="status">Einen Moment …</p>
      <p *ngIf="stand && !stand.aktiv" data-testid="aus">
        Der Schalter „update_mail“ ist aus. Einschalten unter „Schalter“.
      </p>

      <ng-container *ngIf="stand?.aktiv">
        <div *ngIf="stand!.fehlt.length" class="hinweis" data-testid="fehlt">
          <p>Für Test und Versand fehlt noch:</p>
          <ul>
            <li *ngFor="let f of stand!.fehlt">{{ fehltText(f) }}</li>
          </ul>
        </div>

        <p class="stand" data-testid="letzter">
          <ng-container *ngIf="stand!.letzter_versand as l; else keiner">
            Letzter Versand: {{ l.am | date: 'dd.MM.yyyy, HH:mm' }} Uhr, „{{ l.betreff }}“,
            <ng-container *ngIf="l.laeuft">läuft noch</ng-container>
            <ng-container *ngIf="l.abgebrochen">abgebrochen nach {{ l.anzahl }} Mails</ng-container>
            <ng-container *ngIf="!l.laeuft && !l.abgebrochen">an {{ l.anzahl }} verschickt<ng-container *ngIf="l.fehlgeschlagen">, {{ l.fehlgeschlagen }} nicht zugestellt</ng-container></ng-container>.
          </ng-container>
          <ng-template #keiner>Noch kein Versand.</ng-template>
          <ng-container *ngIf="gesperrtBis as bis">
            Nächster Versand frühestens am {{ bis | date: 'dd.MM.yyyy, HH:mm' }} Uhr.
          </ng-container>
        </p>

        <form (ngSubmit)="vorschau()" novalidate>
          <mat-form-field appearance="outline" class="breit">
            <mat-label>Betreff</mat-label>
            <input matInput name="betreff" [(ngModel)]="betreff" maxlength="100" required />
            <mat-hint>Davor steht immer „Gut gesagt-Update:“.</mat-hint>
          </mat-form-field>

          <mat-form-field appearance="outline" class="breit">
            <mat-label>Text</mat-label>
            <textarea matInput name="text" [(ngModel)]="text" rows="12" required
              aria-describedby="text-hilfe"></textarea>
          </mat-form-field>
          <p id="text-hilfe" class="hilfe">
            Markdown: <code>## Überschrift</code>, <code>**fett**</code>, <code>- Punkt</code>,
            <code>[Linktext](https://…)</code>. Links ohne Kennungen oder Zähler. Fuß mit Anschrift,
            Impressum, Datenschutz und Abbestellen setzt der Server.
          </p>

          <fieldset class="bilder">
            <legend>Bilder (höchstens {{ bilderMax }}, PNG oder JPEG bis 200 KB)</legend>
            <ul *ngIf="bilder.length">
              <li *ngFor="let bild of bilder; let i = index">
                <code>![Beschreibung]({{ bild.name }})</code> · {{ bild.dateiname }}
                <button mat-button type="button" (click)="bildWeg(i)" [attr.aria-label]="'Entfernen: ' + bild.name">
                  Entfernen
                </button>
              </li>
            </ul>
            <input *ngIf="bilder.length < bilderMax" type="file" accept="image/png,image/jpeg"
              (change)="dateiGewaehlt($event)" aria-label="Bild anhängen" />
          </fieldset>

          <div class="knoepfe">
            <button mat-stroked-button type="submit" [disabled]="!ausgefuellt || laeuft">Vorschau</button>
            <button mat-stroked-button type="button" (click)="testversand()"
              [disabled]="!ausgefuellt || laeuft || stand!.fehlt.length > 0">Test an mich</button>
            <button mat-flat-button color="primary" type="button" (click)="verschicken()"
              [disabled]="!ausgefuellt || laeuft || stand!.fehlt.length > 0 || !!gesperrtBis">An alle verschicken</button>
          </div>
        </form>

        <p role="status" class="meldung" data-testid="meldung">{{ meldung }}</p>
        <p *ngIf="fehler" role="alert" class="fehler" data-testid="fehler">{{ fehler }}</p>

        <section *ngIf="vorschauSicher !== null" class="vorschau" aria-labelledby="vorschau-titel">
          <h3 id="vorschau-titel" tabindex="-1" #vorschauTitel>Vorschau</h3>
          <p>Betreff: <strong>{{ vorschauBetreff }}</strong></p>
          <!-- sandbox ohne Rechte: kein Skript, keine Formulare, keine Navigation aus dem Rahmen,
               fremder Ursprung. Darum darf das HTML ungefiltert hinein: Angulars Filter nähme die
               Inline-Styles der Mail heraus, und die Vorschau sähe nicht aus wie die Mail. -->
          <iframe sandbox="" title="Vorschau der Update-Mail" [srcdoc]="vorschauSicher"></iframe>
        </section>
      </ng-container>
    </section>
  `,
  styles: [
    `
      .update-mail {
        max-width: 760px;
      }
      h2 {
        margin: 0 0 var(--spacing-md);
      }
      .breit {
        width: 100%;
      }
      .hilfe {
        margin: -8px 0 var(--spacing-md);
        font-size: 14px;
        color: var(--text-leise);
      }
      .hinweis {
        padding: 8px 12px;
        border-left: 4px solid var(--fehler);
        background: var(--mulde);
        margin-bottom: var(--spacing-md);
      }
      .bilder {
        border: 1px solid var(--linie);
        border-radius: 8px;
        padding: 8px 12px;
        margin: 0 0 var(--spacing-md);
      }
      .bilder ul {
        padding-left: 16px;
      }
      .knoepfe {
        margin-bottom: var(--spacing-md);
        display: flex;
        flex-wrap: wrap;
        gap: var(--spacing-sm);
      }
      .knoepfe button {
        min-height: 44px;
      }
      .meldung:empty {
        margin: 0; /* leer, aber im Barrierebaum (Live-Region) */
      }
      .fehler {
        color: var(--fehler);
      }
      .vorschau iframe {
        width: 100%;
        height: 640px;
        border: 1px solid var(--linie);
        border-radius: 8px;
        background: #fff;
      }
    `,
  ],
})
export class UpdateMailAdminComponent implements OnInit {
  private readonly http = inject(HttpClient);
  private readonly dialog = inject(MatDialog);
  private readonly cdr = inject(ChangeDetectorRef);
  private readonly sanitizer = inject(DomSanitizer);
  private readonly destroyRef = inject(DestroyRef);
  private readonly anstoss$ = new Subject<void>();

  @ViewChild('vorschauTitel') vorschauTitel?: ElementRef<HTMLElement>;

  readonly bilderMax = BILDER_MAX;
  stand: UpdateMailStand | null = null;
  betreff = '';
  text = '';
  bilder: BildEntwurf[] = [];
  laeuft = false;
  meldung = '';
  fehler = '';
  /** Vom Server gerendertes Mail-HTML (Text escaped), nur im Rahmen mit leerem sandbox. */
  vorschauSicher: SafeHtml | null = null;
  vorschauBetreff = '';

  ngOnInit(): void {
    const abo = nachladeStrom(() => this.http.get<UpdateMailStand>(BASIS), {
      sofort: true,
      ms: NACHLADEN_MS,
      aufhoerenBei: ohneRechte,
      anstoss$: this.anstoss$,
    }).subscribe((lauf) => {
      if (lauf.fehler === null) {
        this.stand = lauf.daten;
        this.cdr.markForCheck();
      }
    });
    this.destroyRef.onDestroy(() => abo.unsubscribe());
  }

  get ausgefuellt(): boolean {
    return !!this.betreff.trim() && !!this.text.trim();
  }

  /** Solange der letzte Versand keine 28 Tage her ist: bis wann. */
  get gesperrtBis(): string | null {
    const ab = this.stand?.naechster_versand_ab;
    return ab && Date.parse(ab) > Date.now() ? ab : null;
  }

  fehltText(f: string): string {
    return FEHLT_TEXT[f] ?? f;
  }

  private inhalt() {
    return {
      betreff: this.betreff,
      text: this.text,
      bilder: this.bilder.map(({ name, daten }) => ({ name, daten })),
    };
  }

  dateiGewaehlt(ereignis: Event): void {
    const eingabe = ereignis.target as HTMLInputElement;
    const datei = eingabe.files?.[0];
    if (datei) this.bildDazu(datei);
    eingabe.value = '';
  }

  bildDazu(datei: File): void {
    this.fehler = '';
    if (datei.size > BILD_BYTES_MAX) {
      this.fehler = `${datei.name} ist größer als 200 KB.`;
      return;
    }
    if (datei.type !== 'image/png' && datei.type !== 'image/jpeg') {
      this.fehler = `${datei.name} ist kein PNG oder JPEG.`;
      return;
    }
    const leser = new FileReader();
    leser.onload = () => {
      const url = String(leser.result ?? '');
      const name = this.freierName();
      if (!name) return;
      this.bilder = [...this.bilder, { name, daten: url.slice(url.indexOf(',') + 1), dateiname: datei.name }];
      this.cdr.markForCheck();
    };
    leser.readAsDataURL(datei);
  }

  private freierName(): string | null {
    for (let i = 1; i <= BILDER_MAX; i++) {
      const name = `bild${i}`;
      if (!this.bilder.some((b) => b.name === name)) return name;
    }
    return null;
  }

  bildWeg(index: number): void {
    this.bilder = this.bilder.filter((_, i) => i !== index);
  }

  private fehlerText(fehler: HttpErrorResponse): string {
    const detail = fehler.error?.detail;
    if (fehler.status === 422 && typeof detail === 'string') return detail;
    if (detail === 'zu_frueh') return 'Zwischen zwei Versänden liegen mindestens 28 Tage.';
    if (detail === 'anzahl_geaendert') return 'Die Zahl der Empfänger:innen hat sich geändert. Bitte noch einmal.';
    if (detail === 'keine_adresse') return 'Dein Konto hat keine bestätigte Mail-Adresse.';
    if (detail === 'nicht_eingerichtet') return 'Der Versand ist noch nicht eingerichtet.';
    return 'Das hat nicht geklappt. Bitte versuch es gleich noch einmal.';
  }

  private beginnen(): void {
    this.laeuft = true;
    this.meldung = '';
    this.fehler = '';
  }

  private gescheitert(fehler: HttpErrorResponse): void {
    this.laeuft = false;
    this.fehler = this.fehlerText(fehler);
    this.cdr.markForCheck();
  }

  vorschau(): void {
    if (!this.ausgefuellt) return;
    this.beginnen();
    this.http.post<{ betreff: string; html: string }>(`${BASIS}/vorschau`, this.inhalt()).subscribe({
      next: (v) => {
        this.laeuft = false;
        this.vorschauSicher = this.sanitizer.bypassSecurityTrustHtml(v.html);
        this.vorschauBetreff = v.betreff;
        this.cdr.detectChanges();
        // Sehende und Screenreader landen bei der neuen Vorschau
        this.vorschauTitel?.nativeElement.focus();
      },
      error: (f) => this.gescheitert(f),
    });
  }

  testversand(): void {
    if (!this.ausgefuellt) return;
    this.beginnen();
    this.http.post(`${BASIS}/test`, this.inhalt()).subscribe({
      next: () => {
        this.laeuft = false;
        this.meldung = 'Test verschickt, nur an deine eigene Adresse.';
        this.cdr.markForCheck();
      },
      error: (f) => this.gescheitert(f),
    });
  }

  verschicken(): void {
    if (!this.ausgefuellt || this.gesperrtBis) return;
    this.beginnen();
    this.http
      .get<{ anzahl: number }>(`${BASIS}/empfaenger`)
      .pipe(
        switchMap(({ anzahl }) => {
          // laeuft bleibt an, bis der Dialog zu ist: kein zweiter Dialog per Doppelklick
          const daten: BestaetigungsDialogDaten = {
            titel: anzahl === 1 ? 'An 1 Person verschicken?' : `An ${anzahl} Personen verschicken?`,
            text:
              `„${this.betreff.trim()}“ geht an alle mit Einwilligung und bestätigter Adresse. ` +
              'Danach ist 28 Tage lang kein weiterer Versand möglich.',
            ja: 'Verschicken',
            nein: 'Abbrechen',
            warnung: true,
          };
          return this.dialog
            .open(BestaetigungsDialogComponent, { data: daten, autoFocus: 'dialog' })
            .afterClosed()
            .pipe(
              tap((ja) => {
                if (ja !== true) {
                  this.laeuft = false;
                  this.cdr.markForCheck();
                }
              }),
              filter((ja) => ja === true),
              switchMap(() => {
                this.beginnen();
                return this.http.post<{ anzahl: number }>(`${BASIS}/versand`, { ...this.inhalt(), anzahl });
              }),
            );
        }),
      )
      .subscribe({
        next: (ergebnis) => {
          this.laeuft = false;
          this.meldung = `Versand gestartet an ${ergebnis.anzahl} Personen.`;
          this.anstoss$.next();
          this.cdr.markForCheck();
        },
        error: (f) => {
          this.gescheitert(f);
          if (f?.status === 409) this.anstoss$.next();
        },
      });
  }
}
