import { Component, DestroyRef, ElementRef, OnInit, ViewChild, inject } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { MatButtonModule } from '@angular/material/button';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatInputModule } from '@angular/material/input';
import { MatSnackBar, MatSnackBarModule } from '@angular/material/snack-bar';

import {
  AKTIONEN_DATEI_MAX_ZEICHEN,
  ImportAntwort,
  ImportStand,
  ImportZeile,
  SaalSpruch,
  SaalSpruchListe,
  SaalSpruchService,
} from '../../services/saal-spruch.service';
import { ROUTES } from '../../shared/constants/app.constants';
import { SUCHTEXT_PARAM } from '../../shared/formular-adresse';
import { ohneRechte, selbstNachladen } from '../../shared/selbst-nachladen';

/** JJJJ-MM-TT als Wochentag und TT.MM.JJJJ, etwa „Fr 04.12.2026“. */
export function saalTag(iso: string): string {
  const [j, m, t] = iso.split('-').map(Number);
  const wochentag = ['So', 'Mo', 'Di', 'Mi', 'Do', 'Fr', 'Sa'][new Date(Date.UTC(j, m - 1, t)).getUTCDay()];
  return `${wochentag} ${`${t}`.padStart(2, '0')}.${`${m}`.padStart(2, '0')}.${j}`;
}

/** Was die Vorschau je Stand zeigt. */
export const IMPORT_STAND_TEXT: Record<ImportStand, string> = {
  neu: 'neu',
  ersetzt: 'ersetzt',
  gleich: 'unverändert',
  vergangen: 'vergangen, übersprungen',
  fehler: 'nicht lesbar, übersprungen',
};

/** Das sagt die Oberfläche statt „Saal-Spruch“ (Glossar „Aktion (früher Saal-Spruch)“, 12.12.2026). */
export const AKTIONEN_TITEL = 'Aktionen';

/**
 * Aktionen auf der Seite „Häppchen“ (eingeklappt) (Paket „k_begruessung“, Glossar „Aktion
 * (früher Saal-Spruch)“; Code, Schnittstelle und Tabelle heißen weiter saal_spruch): je Tag
 * eine öffentliche Aussage, die gerade im Netz kursiert, auf Wunsch mit Anlass. Die
 * Startseite zeigt sie an diesem Tag als „Heute im Netz: <Anlass>“, ohne Anlass als
 * „Aussage der Woche:“ bis Sonntag (Rückkehr-Rundgang 07.12.2026), im BDK-Zeitfenster als
 * „Heute im Netz zur BDK:“. Festlegen, ersetzen und entfernen geht auch bei Schalter aus,
 * damit die Aktionen vor dem Einschalten bereitstehen. „Aktionen-Datei importieren“ liest eine
 * YAML-Datei (themen und tage), zeigt eine Vorschau und legt die Tage erst bei „Übernehmen“
 * fest. Nur Text, nichts zur Person. Lädt selbst nach.
 */
@Component({
  selector: 'app-saal-sprueche',
  standalone: true,
  imports: [FormsModule, RouterLink, MatButtonModule, MatFormFieldModule, MatInputModule, MatSnackBarModule],
  template: `
    <section class="saal-sprueche mat-elevation-z1" aria-labelledby="saal-sprueche-titel" data-testid="saal-sprueche">
      <div class="kopf"><h3 id="saal-sprueche-titel">{{ titel }}</h3></div>
      <p>
        Je Tag eine Aussage, die gerade im Netz kursiert, auf Wunsch mit Anlass. Die Startseite zeigt sie an
        diesem Tag oben, mit Anlass etwa als „Heute im Netz: ❄️ Eis am Windrad“, ohne als „Aussage der Woche:“;
        sie gilt bis Sonntag, bis eine neuere kommt, an den Folgetagen als „Aussage der Woche:“. Im BDK-Zeitfenster heißt die Karte „Heute im Netz zur BDK:“. Findet die Suche zur
        Aussage nichts, heißt der Knopf „Antwort beitragen“. In einer Woche mit freigegebenem Kontern-Häppchen
        entfällt die Karte, außer am Tag einer Aktion mit Anlass. Nur öffentlicher Text, keine Namen. Der Tag gilt in deutscher Zeit.
      </p>
      @if (liste; as l) {
        <p class="zustand" data-testid="saal-sprueche-zustand">
          Paket BDK-Begrüßung: {{ l.schalter_wirksam ? 'wirksam' : 'aus' }}
        </p>
        @if (l.sprueche.length === 0) {
          <p class="leise">Ab heute keine Aktion festgelegt.</p>
        }
        <ul class="liste">
          @for (s of l.sprueche; track s.datum) {
            <li data-testid="saal-spruch-eintrag">
              <strong>{{ tag(s.datum) }}</strong>@if (s.datum === l.heute) {<span class="leise"> · heute</span>}
              @if (s.anlass_titel) {
                <span class="anlass" data-testid="saal-spruch-anlass">{{ s.anlass_titel }}</span>
              }
              <br />
              „{{ s.text }}“
              <span class="knoepfe">
                <button mat-stroked-button type="button" (click)="bearbeiten(s)"
                        [attr.aria-label]="'Aktion für ' + tag(s.datum) + ' ändern'">Ändern</button>
                <button mat-stroked-button type="button" (click)="entfernen(s)" [disabled]="speichernd"
                        [attr.aria-label]="'Aktion für ' + tag(s.datum) + ' entfernen'">Entfernen</button>
                <!-- Prüfen, ob „Antworten ansehen“ etwas findet, bevor die Startseite die Aussage zeigt -->
                <a mat-button [routerLink]="ergebnisse" [queryParams]="suche(s.text)" target="_blank"
                   data-testid="saal-spruch-suche"
                   [attr.aria-label]="'Suche zur Aktion für ' + tag(s.datum) + ' ansehen (neuer Tab)'">Suche ansehen</a>
              </span>
            </li>
          }
        </ul>

        <!-- Bleibt stehen, bis die nächste Aktion gespeichert wird (Rundgang 2, 28.11.2026) -->
        <p role="status" class="warnung" data-testid="saal-spruch-warnung">{{ warnung }}</p>

        <form class="formular" (ngSubmit)="speichern()" data-testid="saal-spruch-formular">
          <h4>Aktion festlegen</h4>
          <mat-form-field appearance="outline" subscriptSizing="dynamic">
            <mat-label>Tag</mat-label>
            <input matInput type="date" name="datum" [(ngModel)]="datum" [min]="l.heute" required />
            <mat-hint>Ein Tag mit Aktion wird ersetzt</mat-hint>
          </mat-form-field>
          <mat-form-field appearance="outline" subscriptSizing="dynamic">
            <mat-label>Anlass (optional)</mat-label>
            <input matInput name="anlass" data-testid="saal-spruch-anlassfeld" [(ngModel)]="anlass"
                   placeholder="z. B. ❄️ Eis am Windrad" [maxlength]="(l.anlass_max ?? 30) + 10" />
            <mat-hint>Emoji und höchstens {{ l.anlass_max ?? 30 }} Zeichen; Karte: „Heute im Netz: …“</mat-hint>
          </mat-form-field>
          <mat-form-field appearance="outline" subscriptSizing="dynamic" class="breit">
            <mat-label>Aussage</mat-label>
            <textarea #textFeld matInput name="text" data-testid="saal-spruch-textfeld" [(ngModel)]="text" [maxlength]="l.text_max" rows="2" required></textarea>
            <mat-hint>wie sie im Netz kursiert, etwa „Klimaschutz können wir uns gerade nicht leisten.“ · höchstens {{ l.text_max }} Zeichen</mat-hint>
          </mat-form-field>
          <div class="knoepfe">
            <button mat-flat-button color="primary" type="submit" [disabled]="!vollstaendig() || speichernd"
                    data-testid="saal-spruch-speichern">Aktion speichern</button>
          </div>
        </form>

        <div class="import" data-testid="aktionen-import">
          <h4>Aktionen-Datei importieren</h4>
          <p class="leise">
            YAML mit „themen“ und „tage“: Nur Tage mit „aktion: true“ werden Aktionen, mit Anlass und Aussage ihres
            Themas. Links und Kanaltexte bleiben in der Datei. Erst kommt eine Vorschau, gespeichert wird bei „Übernehmen“.
          </p>
          <input #dateiFeld type="file" class="unsichtbar" accept=".yaml,.yml,application/yaml,text/yaml"
                 data-testid="aktionen-datei" (change)="dateiGewaehlt($event)" tabindex="-1" aria-hidden="true" />
          <div class="knoepfe">
            <button mat-stroked-button type="button" (click)="dateiFeld.click()" [disabled]="importierend"
                    #dateiKnopf data-testid="aktionen-datei-knopf">Aktionen-Datei importieren</button>
          </div>
          <p role="status" class="leise" data-testid="aktionen-import-status">{{ importStatus }}</p>
          @if (vorschau; as v) {
            <div class="vorschau" role="region" aria-label="Vorschau des Imports" data-testid="aktionen-vorschau">
              <p><strong>Vorschau{{ dateiName ? ': ' + dateiName : '' }}</strong> · {{ uebernehmbar(v) }} von {{ v.zeilen.length }} Tagen werden gespeichert</p>
              @if (v.zeilen.length === 0) {
                <p class="leise">Kein Tag mit „aktion: true“ in der Datei.</p>
              }
              <ul class="liste">
                @for (z of v.zeilen; track $index) {
                  <li [class]="'stand-' + z.stand" data-testid="aktionen-vorschau-zeile">
                    <strong>{{ z.datum ? tag(z.datum) : 'ohne Tag' }}</strong>
                    <span class="stand" data-testid="aktionen-vorschau-stand"> · {{ standText[z.stand] }}</span>
                    @if (z.anlass_titel) {
                      <span class="anlass">{{ z.anlass_titel }}</span>
                    }
                    @if (z.text) {
                      <br />„{{ z.text }}“
                    }
                    @if (z.hinweis) {
                      <br /><span class="hinweis">{{ z.hinweis }}</span>
                    }
                  </li>
                }
              </ul>
              <div class="knoepfe">
                <button mat-flat-button color="primary" type="button" (click)="uebernehmen()"
                        [disabled]="importierend || uebernehmbar(v) === 0" data-testid="aktionen-uebernehmen">
                  Übernehmen ({{ uebernehmbar(v) }})
                </button>
                <button mat-stroked-button type="button" (click)="verwerfen()" [disabled]="importierend"
                        data-testid="aktionen-verwerfen">Verwerfen</button>
              </div>
            </div>
          }
        </div>
      } @else {
        <p role="status" class="leise">{{ fehler ? 'Aktionen gerade nicht erreichbar, neuer Versuch in Kürze …' : 'Lade Aktionen …' }}</p>
      }
    </section>
  `,
  styles: [
    `
      .saal-sprueche { overflow: hidden; padding: 0 0 12px; margin-bottom: 12px; overflow-wrap: anywhere; background: var(--flaeche); }
      .saal-sprueche > p { margin: 4px 16px; }
      .kopf { display: flex; align-items: center; min-height: 48px; margin-bottom: 8px; padding: 4px 8px 4px 16px; background: var(--karte-kommentar); }
      .kopf h3 { margin: 0; font-family: inherit; font-size: 17px; font-weight: 700; color: var(--akzent-schrift); }
      .zustand { font-weight: 500; }
      .warnung { margin: 8px 16px; padding: 8px 12px; border-left: 4px solid var(--hinweis-rand); background: var(--hinweis-tint); color: var(--hinweis-text); }
      .warnung:empty { display: none; }
      .leise { color: var(--text-leise); }
      .liste { margin: 8px 16px; padding: 0; list-style: none; }
      .liste li { padding: 8px 0; border-top: 1px solid var(--linie); }
      .knoepfe { display: flex; flex-wrap: wrap; gap: 8px; margin-top: 8px; }
      .formular { display: flex; flex-wrap: wrap; gap: 12px; margin: 8px 16px 4px; }
      .formular h4, .formular .knoepfe { flex-basis: 100%; margin: 4px 0; }
      .formular mat-form-field { flex: 1 1 200px; max-width: 280px; }
      .formular mat-form-field.breit { flex: 2 1 280px; max-width: none; }
      .anlass { display: inline-block; margin-left: 8px; padding: 0 8px; border-radius: 12px; background: var(--primaer-tint); color: var(--akzent-schrift); font-weight: 600; }
      .import { margin: 16px 16px 4px; padding-top: 8px; border-top: 1px solid var(--linie); }
      .import h4 { margin: 4px 0; }
      .import > p { margin: 4px 0; }
      .import .liste { margin: 8px 0; }
      .import p[role='status']:empty { display: none; }
      .unsichtbar { position: absolute; width: 1px; height: 1px; overflow: hidden; clip: rect(0 0 0 0); white-space: nowrap; }
      .vorschau { margin-top: 8px; padding: 8px 12px; border: 1px solid var(--linie); border-radius: 8px; }
      .vorschau > p { margin: 4px 0; }
      .stand-neu .stand, .stand-ersetzt .stand { color: var(--akzent-schrift); font-weight: 700; }
      .stand-gleich .stand, .stand-vergangen .stand { color: var(--text-leise); }
      .stand-fehler .stand, .hinweis { color: var(--fehler); font-weight: 600; }
    `,
  ],
})
export class SaalSpruecheComponent implements OnInit {
  liste: SaalSpruchListe | null = null;
  fehler = false;
  speichernd = false;
  datum = '';
  text = '';
  /** Anlass-Titel im Formular, leer: ohne Anlass */
  anlass = '';
  /** Hinweis nach dem Speichern eines Spruchs, zu dem die Suche nichts findet. */
  warnung = '';
  /** Import: die gelesene Datei, ihre Vorschau und was gerade läuft */
  vorschau: ImportAntwort | null = null;
  dateiName = '';
  importierend = false;
  importStatus = '';
  private dateiInhalt: string | null = null;

  protected readonly titel = AKTIONEN_TITEL;
  protected readonly standText = IMPORT_STAND_TEXT;
  protected readonly tag = saalTag;
  protected readonly ergebnisse = ROUTES.RESULT;
  protected readonly suche = (text: string) => ({ [SUCHTEXT_PARAM]: text });

  @ViewChild('textFeld') private textFeld?: ElementRef<HTMLTextAreaElement>;
  @ViewChild('dateiKnopf', { read: ElementRef }) private dateiKnopf?: ElementRef<HTMLButtonElement>;

  private readonly service = inject(SaalSpruchService);
  private readonly snackBar = inject(MatSnackBar);
  private readonly destroyRef = inject(DestroyRef);

  ngOnInit(): void {
    const folgen = {
      next: (daten: SaalSpruchListe) => this.listeUebernehmen(daten),
      error: () => (this.fehler = true),
    };
    this.service.liste().subscribe(folgen);
    selbstNachladen(() => this.service.liste(true), this.destroyRef, folgen, { aufhoerenBei: ohneRechte });
  }

  vollstaendig(): boolean {
    return !!this.datum && this.text.trim().length > 0;
  }

  bearbeiten(s: SaalSpruch): void {
    this.datum = s.datum;
    this.text = s.text;
    this.anlass = s.anlass_titel ?? '';
    // Ohne Sicht merkt man sonst nicht, dass das Formular weiter unten befüllt wurde
    this.textFeld?.nativeElement.focus();
  }

  speichern(): void {
    if (!this.vollstaendig() || this.speichernd) {
      return;
    }
    const datum = this.datum;
    const text = this.text.trim();
    this.speichernd = true;
    this.warnung = '';
    this.service.festlegen(datum, text, this.anlass.trim() || null).subscribe({
      next: (daten) => {
        this.speichernd = false;
        this.datum = '';
        this.text = '';
        this.anlass = '';
        this.listeUebernehmen(daten);
        this.snackBar.open(`Aktion für ${saalTag(datum)} gespeichert.`, 'OK', { duration: 4000 });
        if (daten.treffer_gespeichert === 0) {
          this.warnung =
            `Zu „${text}“ (${saalTag(datum)}) findet die Suche noch keine Antwort. Die Startseite zeigt dann ` +
            '„Antwort beitragen“ statt „Antworten ansehen“. Besser eine Aussage mit Antworten wählen oder vorher eine Antwort ergänzen.';
        }
      },
      error: (fehler: { status?: number; error?: { detail?: unknown } }) => {
        this.speichernd = false;
        this.snackBar.open(this.fehlertext(fehler), 'OK', { duration: 8000 });
      },
    });
  }

  entfernen(s: SaalSpruch): void {
    if (this.speichernd) {
      return;
    }
    this.speichernd = true;
    this.service.entfernen(s.datum).subscribe({
      next: () => {
        this.speichernd = false;
        this.snackBar.open(`Aktion für ${saalTag(s.datum)} entfernt.`, 'OK', { duration: 4000 });
        // Sofort ohne die entfernte Aktion; schlägt das Nachladen fehl, holt der nächste Takt den Stand
        if (this.liste) {
          this.liste = { ...this.liste, sprueche: this.liste.sprueche.filter((x) => x.datum !== s.datum) };
        }
        this.service.liste().subscribe({ next: (daten) => this.listeUebernehmen(daten), error: () => undefined });
      },
      error: (fehler: { status?: number; error?: { detail?: unknown } }) => {
        this.speichernd = false;
        this.snackBar.open(this.fehlertext(fehler), 'OK', { duration: 8000 });
      },
    });
  }

  /** 422 trägt einen Satz für den Admin; sonst ein allgemeiner. */
  private fehlertext(fehler: { status?: number; error?: { detail?: unknown } }): string {
    const detail = fehler?.error?.detail;
    if (fehler?.status === 422 && typeof detail === 'string') {
      return detail;
    }
    if (fehler?.status === 422) {
      return 'Bitte einen Tag ab heute und eine Aussage angeben.';
    }
    return 'Nicht gespeichert, bitte gleich noch einmal versuchen.';
  }

  /** Tage, die „Übernehmen“ speichern würde. */
  uebernehmbar(v: ImportAntwort): number {
    return v.zeilen.filter((z: ImportZeile) => z.stand === 'neu' || z.stand === 'ersetzt').length;
  }

  /** Datei gewählt: lesen und die Vorschau holen; gespeichert wird noch nichts. */
  async dateiGewaehlt(event: Event): Promise<void> {
    const feld = event.target as HTMLInputElement;
    const datei = feld.files?.[0];
    // Dieselbe Datei noch einmal wählen löst sonst kein change aus
    feld.value = '';
    if (!datei) {
      return;
    }
    this.vorschau = null;
    this.dateiInhalt = null;
    this.dateiName = datei.name;
    // Vor dem Lesen grob nach Bytes (UTF-8 bis 4 je Zeichen), danach genau nach Zeichen
    if (datei.size > AKTIONEN_DATEI_MAX_ZEICHEN * 4) {
      this.importStatus = 'Die Datei ist zu groß.';
      return;
    }
    let inhalt: string;
    try {
      inhalt = await datei.text();
    } catch {
      this.importStatus = 'Die Datei ließ sich nicht lesen.';
      return;
    }
    if (inhalt.length > AKTIONEN_DATEI_MAX_ZEICHEN) {
      this.importStatus = 'Die Datei ist zu groß.';
      return;
    }
    this.dateiInhalt = inhalt;
    this.importStatus = 'Lese Datei …';
    this.importierend = true;
    this.service.importieren(inhalt, false).subscribe({
      next: (antwort) => {
        this.importierend = false;
        this.vorschau = antwort;
        this.importStatus = '';
      },
      error: (fehler: { status?: number; error?: { detail?: unknown } }) => {
        this.importierend = false;
        this.dateiInhalt = null;
        this.importStatus = this.importFehlertext(fehler);
      },
    });
  }

  /** Die Vorschau übernehmen: Der Server liest dieselbe Datei noch einmal und legt die Tage fest. */
  uebernehmen(): void {
    if (!this.dateiInhalt || this.importierend) {
      return;
    }
    this.importierend = true;
    this.service.importieren(this.dateiInhalt, true).subscribe({
      next: (antwort) => {
        this.importierend = false;
        this.vorschau = null;
        this.dateiInhalt = null;
        this.importStatus = '';
        if (antwort.liste) {
          this.listeUebernehmen(antwort.liste);
        }
        const tage = antwort.uebernommen === 1 ? '1 Aktion' : `${antwort.uebernommen} Aktionen`;
        this.snackBar.open(`${tage} übernommen.`, 'OK', { duration: 4000 });
      },
      error: (fehler: { status?: number; error?: { detail?: unknown } }) => {
        this.importierend = false;
        this.snackBar.open(this.importFehlertext(fehler), 'OK', { duration: 8000 });
      },
    });
  }

  verwerfen(): void {
    this.vorschau = null;
    this.dateiInhalt = null;
    this.dateiName = '';
    this.importStatus = '';
    // Zurück auf den Knopf, nicht aufs versteckte Dateifeld
    this.dateiKnopf?.nativeElement.focus();
  }

  private importFehlertext(fehler: { status?: number; error?: { detail?: unknown } }): string {
    const detail = fehler?.error?.detail;
    if (fehler?.status === 422 && typeof detail === 'string') {
      return detail;
    }
    if (fehler?.status === 422) {
      return 'Die Datei passt nicht (höchstens 256.000 Zeichen, Format mit themen und tage).';
    }
    return 'Nicht gelesen, bitte gleich noch einmal versuchen.';
  }

  private listeUebernehmen(daten: SaalSpruchListe): void {
    this.liste = daten;
    this.fehler = false;
  }
}
