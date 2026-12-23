import { Component, DestroyRef, EventEmitter, OnInit, Output, inject } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { CommonModule } from '@angular/common';
import { MatButtonModule } from '@angular/material/button';
import { MatDialog, MatDialogModule } from '@angular/material/dialog';
import { MatIconModule } from '@angular/material/icon';
import { MatProgressSpinnerModule } from '@angular/material/progress-spinner';
import { MatSnackBar, MatSnackBarModule } from '@angular/material/snack-bar';
import { Observable, filter } from 'rxjs';
import { Loeschantrag, Loeschauftrag, LoeschauftragAusgefuehrt, ModerationService } from '../../services/moderation.service';
import { ZuTunService } from '../../services/zu-tun.service';
import { AuftragTexteComponent } from './auftrag-texte.component';
import { kurzeKennung } from './kennung';
import {
  BestaetigungsDialogComponent,
  BestaetigungsDialogDaten,
} from '../../shared/components/bestaetigungs-dialog/bestaetigungs-dialog.component';

/** Kennzeichen des Backends (api/v1/loeschauftraege.py): Stand während der Ausführung geändert. */
export const STAND_GEAENDERT = 'loeschauftrag_stand_geaendert';
/** Keine gültige Bestätigung der Person: erst die Texte durchsehen. */
export const DURCHSICHT_FEHLT = 'loeschauftrag_durchsicht_fehlt';

const DURCHGESEHEN = ' Damit bestätigst du, dass du alle Texte der Person durchgesehen hast.';


const AUSFUEHREN_FRAGE: BestaetigungsDialogDaten = {
  titel: 'Löschablauf ausführen?',
  text:
    'Die Beiträge der Person zeigen danach „ehemalige Person“, ihre Einwürfe werden gelöscht, und ihre Sätze an ' +
    'Einwürfen anderer verlieren ihren Namen, soweit sie vor einer neuen Einwilligung gespeichert wurden; was danach ' +
    'kam, bleibt. Das lässt sich nicht rückgängig machen. Konto und Anzeigename bleiben.',
  ja: 'Löschablauf ausführen',
  nein: 'Abbrechen',
};

const ANTRAG_ERLEDIGT_FRAGE: BestaetigungsDialogDaten = {
  titel: 'Löschung erledigt?',
  text:
    'Nur nach dem ganzen Ablauf im Löschkonzept (Abschnitt „Ablauf“, mit der Liste gelöschter Konten). ' +
    'Danach verschwindet der Antrag aus der Liste.',
  ja: 'Erledigt',
  nein: 'Abbrechen',
};

const ANTRAG_ZURUECKGEZOGEN_FRAGE: BestaetigungsDialogDaten = {
  titel: 'Antrag zurückgezogen?',
  text:
    'Nur wenn die Person per Mail zurückgezogen hat. Es bleibt nur der Tag, ohne Kennung. ' +
    'Die Mail danach sofort löschen.',
  ja: 'Zurückgezogen',
  nein: 'Abbrechen',
};

/**
 * Löschaufträge nach dem Widerruf der Art.-9-Einwilligung (Glossar „Löschauftrag“, DSFA R9b).
 * Ein Admin führt binnen der Frist den Löschablauf aus; überfällige stehen hervorgehoben oben.
 * Die Liste lädt selbst nach: Sie kommt aus dem ZuTunService (nachladeStrom), den auch die Zahl
 * am Umschalter und „Zu tun“ nutzen, also ohne eigenen Takt und ohne doppelte Anfragen.
 * Niemand muss die Seite neu laden.
 *
 * Darunter die Löschanträge (Konto löschen in der App, Glossar „Löschantrag“) aus derselben
 * Antwort: Die Löschung macht ein Admin von Hand nach dem Löschkonzept, dann „Erledigt“.
 */
@Component({
  selector: 'app-loeschauftraege',
  standalone: true,
  imports: [
    CommonModule,
    MatButtonModule,
    MatDialogModule,
    MatIconModule,
    MatProgressSpinnerModule,
    MatSnackBarModule,
    AuftragTexteComponent,
  ],
  template: `
    <p class="hinweis">
      Wer die Einwilligung widerruft, bekommt einen Löschauftrag. Binnen {{ fristTage }} Tagen den Löschablauf ausführen:
      Beiträge zeigen dann „ehemalige Person“, eigene Einwürfe werden gelöscht, Sätze an fremden Einwürfen verlieren den
      Namen. Ohne bestätigte Auswahl der Person vorher ihre Texte durchsehen und ganz löschen, was sie erkennbar
      macht (Löschkonzept, „Durchsicht“).
    </p>

    <div *ngIf="auftraege === null" class="laedt" role="status">
      <mat-spinner diameter="32"></mat-spinner>
      <span>{{ fehler ? 'Löschaufträge gerade nicht erreichbar, neuer Versuch in Kürze …' : 'Lade Löschaufträge …' }}</span>
    </div>

    <ng-container *ngIf="auftraege !== null">
      <div *ngIf="fehler" class="laedt klein" role="status">
        <mat-spinner diameter="16"></mat-spinner>
        <span>Aktualisieren gerade nicht möglich, neuer Versuch in Kürze …</span>
      </div>
      <p *ngIf="auftraege.length === 0" class="leer">Keine offenen Löschaufträge.</p>
      <div
        *ngFor="let a of auftraege; trackBy: kennung"
        class="auftrag mat-elevation-z1"
        [class.ueberfaellig]="a.ueberfaellig"
        data-testid="loeschauftrag"
      >
        <div class="person">
          <strong [title]="a.user_id">{{ a.anzeigename || kurzeKennung(a.user_id) }}</strong>
          <details class="kennung-voll"><summary>Kennung</summary><code>{{ a.user_id }}</code></details>
        </div>
        <div>Widerrufen am {{ datum(a.widerrufen_am) }}</div>
        <div *ngIf="a.neu_eingewilligt_am" class="neu-eingewilligt" data-testid="neu-eingewilligt">
          <mat-icon aria-hidden="true">info</mat-icon>
          Neu eingewilligt am {{ datum(a.neu_eingewilligt_am) }}: was ab da kam, bleibt
        </div>
        <div class="frist">
          <mat-icon *ngIf="a.ueberfaellig" aria-hidden="true">warning</mat-icon>
          {{ a.ueberfaellig ? 'Überfällig seit' : 'Frist bis' }} {{ datum(a.frist) }}
        </div>
        <div class="stand" [class.offen]="!bestaetigt(a)" data-testid="durchsicht-stand">
          <mat-icon aria-hidden="true">{{ bestaetigt(a) ? 'check_circle' : 'visibility' }}</mat-icon>
          {{ standText(a) }}
        </div>
        <app-auftrag-texte vorgang="auftrag" [id]="a.id" (gesehen)="gesehen.add(a.id)"></app-auftrag-texte>
        <button
          mat-raised-button
          color="warn"
          type="button"
          class="ausfuehren"
          [disabled]="ausfuehrend !== null || !darfAbschliessen(a)"
          (click)="ausfuehren(a)"
        >
          <ng-container *ngIf="ausfuehrend === a.id; else knopf">
            <mat-spinner diameter="18" class="im-knopf"></mat-spinner>
            Wird ausgeführt …
          </ng-container>
          <ng-template #knopf>
            <mat-icon>delete_sweep</mat-icon>
            Löschablauf ausführen
          </ng-template>
        </button>
      </div>

      <!-- Konto löschen in der App: Löschung von Hand, dann „Erledigt“ -->
      <section class="antraege" aria-labelledby="loeschantraege-titel" data-testid="loeschantraege">
        <h3 id="loeschantraege-titel">Konto löschen</h3>
        <p class="hinweis">
          Wer in der App „Konto löschen“ wählt, steht hier. Binnen {{ antragFristTage }} Tagen den Ablauf im
          Löschkonzept ausführen (ohne bestätigte Auswahl vorher die Texte durchsehen; Abschnitt „Ablauf“, mit der Liste gelöschter Konten, vor Schritt 4 die Mail
          „Konto ist gelöscht“), dann „Erledigt“. Zieht jemand per Mail zurück: „Zurückgezogen“, dann die Mail löschen.
        </p>
        <p *ngIf="antraegeFehler" class="leer" role="alert">Löschanträge gerade nicht lesbar, neuer Versuch in Kürze …</p>
        <p *ngIf="!antraegeFehler && antraege.length === 0" class="leer">Keine offenen Löschanträge.</p>
        <div
          *ngFor="let a of antraege; trackBy: kennung"
          class="auftrag mat-elevation-z1"
          [class.ueberfaellig]="a.ueberfaellig"
          data-testid="loeschantrag"
        >
          <div class="person">
            <strong [title]="a.user_id">{{ a.anzeigename || kurzeKennung(a.user_id) }}</strong>
            <details class="kennung-voll"><summary>Kennung</summary><code>{{ a.user_id }}</code></details>
          </div>
          <div>Beantragt am {{ datum(a.beantragt_am) }}</div>
          <div class="frist">
            <mat-icon *ngIf="a.ueberfaellig" aria-hidden="true">warning</mat-icon>
            {{ a.ueberfaellig ? 'Überfällig seit' : 'Frist bis' }} {{ datum(a.frist) }}
          </div>
          <div class="stand" [class.offen]="!bestaetigt(a)" data-testid="durchsicht-stand">
            <mat-icon aria-hidden="true">{{ bestaetigt(a) ? 'check_circle' : 'visibility' }}</mat-icon>
            {{ standText(a) }}
          </div>
          <app-auftrag-texte vorgang="antrag" [id]="a.id" (gesehen)="gesehen.add(a.id)"></app-auftrag-texte>
          <div class="knoepfe">
            <button mat-stroked-button type="button" [disabled]="erledigend !== null || !darfAbschliessen(a)" (click)="erledigt(a)">
              <mat-icon>task_alt</mat-icon>
              Erledigt
            </button>
            <button mat-button type="button" [disabled]="erledigend !== null" (click)="zurueckgezogen(a)"
                    data-testid="loeschantrag-zurueckgezogen">
              <mat-icon>undo</mat-icon>
              Zurückgezogen
            </button>
          </div>
        </div>
      </section>
    </ng-container>
  `,
  styles: [`
    .hinweis { margin: 0 0 16px; }
    .laedt { display: flex; align-items: center; gap: 12px; margin: 16px 0; }
    .laedt.klein { margin: 0 0 8px; font-size: 0.875rem; color: var(--text-leise); }
    .auftrag { padding: 12px 16px; margin-bottom: 12px; display: grid; background: var(--flaeche); gap: 4px; overflow-wrap: anywhere;
               border-left: 4px solid transparent; }
    .auftrag { grid-template-columns: minmax(0, 1fr); }
    .auftrag > button, .knoepfe button { justify-self: start; margin-top: 4px; }
    .stand { display: flex; align-items: flex-start; gap: 4px; }
    .stand.offen { font-weight: 700; }
    .stand mat-icon { flex-shrink: 0; }
    .knoepfe { display: flex; flex-wrap: wrap; gap: 8px; }
    .auftrag.ueberfaellig { border-left-color: var(--fehler); }
    /* Links eckig: sonst biegt sich der Randstrich mit der runden Karte */
    .auftrag { border-radius: 0 var(--border-radius-large) var(--border-radius-large) 0; }
    .auftrag.ueberfaellig .frist { color: var(--fehler); font-weight: 700; }
    .frist, .neu-eingewilligt { display: flex; align-items: center; gap: 4px; }
    .im-knopf { display: inline-block; margin-right: 8px; vertical-align: middle; }
    .antraege { margin-top: 24px; }
    .antraege h3 { margin: 0 0 8px; }
    .kennung-voll { font-size: var(--schrift-meta); color: var(--text-leise); overflow-wrap: anywhere; }
  `],
})
export class LoeschauftraegeComponent implements OnInit {
  readonly kurzeKennung = kurzeKennung;

  /** Zahl der offenen Aufträge nach jedem Laden, für die Zahl am Umschalter. */
  @Output() anzahl = new EventEmitter<number>();

  /** null: noch nie geladen. */
  auftraege: Loeschauftrag[] | null = null;
  fristTage = 7;
  fehler = false;
  /** Löschanträge (Konto löschen in der App). */
  antraege: Loeschantrag[] = [];
  antragFristTage = 30;
  antraegeFehler = false;
  /** Kennung des Antrags, der gerade als erledigt vermerkt wird. */
  erledigend: string | null = null;
  /** Kennung des Auftrags, der gerade ausgeführt wird. */
  ausfuehrend: string | null = null;
  /** Aufträge und Anträge, deren Texte hier vollständig angezeigt wurden. */
  readonly gesehen = new Set<string>();
  private readonly destroyRef = inject(DestroyRef);
  private readonly zuTun = inject(ZuTunService);

  constructor(
    private moderation: ModerationService,
    private dialog: MatDialog,
    private snackBar: MatSnackBar
  ) {}

  ngOnInit(): void {
    this.zuTun.loeschauftraegeAntwort$.pipe(takeUntilDestroyed(this.destroyRef)).subscribe((stand) => {
      this.fehler = stand.fehler;
      if (stand.daten) {
        this.fristTage = stand.daten.frist_tage;
        this.auftraege = stand.daten.auftraege;
        this.antraege = stand.daten.loeschantraege ?? [];
        this.antraegeFehler = stand.daten.antraege_fehler === true;
        this.antragFristTage = stand.daten.antrag_frist_tage ?? this.antragFristTage;
        this.anzahl.emit(stand.daten.auftraege.length + this.antraege.length);
      }
    });
  }

  kennung(_: number, eintrag: { id: string }): string {
    return eintrag.id;
  }

  /** Die Bestätigung der Person gilt für den jetzigen Stand. */
  bestaetigt(a: Loeschauftrag | Loeschantrag): boolean {
    return !!a.bestaetigt_am && !a.neu_seit_bestaetigung;
  }

  /** Ohne gültige Bestätigung erst, wenn die Texte angesehen wurden. */
  darfAbschliessen(a: Loeschauftrag | Loeschantrag): boolean {
    return this.bestaetigt(a) || this.gesehen.has(a.id);
  }

  standText(a: Loeschauftrag | Loeschantrag): string {
    const geloescht = a.geloescht ? ` ${anzahl(a.geloescht, 'Text', 'Texte')} ganz gelöscht.` : '';
    if (!a.bestaetigt_am) {
      return `Ohne Bestätigung der Person: erst durchsehen.${geloescht}`;
    }
    const am = `Bestätigt am ${this.datum(a.bestaetigt_am)}.${geloescht}`;
    return a.neu_seit_bestaetigung
      ? `${am} Seitdem ${anzahl(a.neu_seit_bestaetigung, 'Text', 'Texte')} neu oder geändert: erst durchsehen.`
      : `${am} Keine Durchsicht nötig.`;
  }

  ausfuehren(auftrag: Loeschauftrag): void {
    if (this.ausfuehrend !== null || !this.darfAbschliessen(auftrag)) {
      return;
    }
    const durchgesehen = !this.bestaetigt(auftrag);
    const frage = durchgesehen ? { ...AUSFUEHREN_FRAGE, text: AUSFUEHREN_FRAGE.text + DURCHGESEHEN } : AUSFUEHREN_FRAGE;
    this.dialog
      .open(BestaetigungsDialogComponent, { data: frage, autoFocus: 'dialog' })
      .afterClosed()
      .pipe(filter((ja) => ja === true))
      .subscribe(() => {
        this.ausfuehrend = auftrag.id;
        this.moderation.loeschauftragAusfuehren(auftrag.id, durchgesehen).subscribe({
          next: (ergebnis) => {
            this.ausfuehrend = null;
            this.snackBar.open(ergebnisText(ergebnis), 'OK', { duration: 8000 });
            this.laden();
          },
          error: (fehler) => {
            this.ausfuehrend = null;
            const text =
              fehler?.error?.detail === DURCHSICHT_FEHLT
                ? 'Es gibt keine gültige Bestätigung: Bitte erst die Texte durchsehen.'
                : fehler?.status === 409 && fehler?.error?.detail === STAND_GEAENDERT
                ? 'Die Person hat währenddessen widerrufen oder neu eingewilligt; der Auftrag bleibt offen. ' +
                  'Bitte erneut ausführen.'
                : fehler?.status === 409
                ? 'Der Löschauftrag ist schon erledigt.'
                : fehler?.status === 404
                  ? 'Den Löschauftrag gibt es nicht mehr, etwa nach einer Kontolöschung.'
                  : 'Löschablauf fehlgeschlagen; der Auftrag bleibt offen. Erneut ausführen holt nach, was fehlt.';
            this.snackBar.open(text, 'OK', { duration: 8000 });
            this.laden();
          },
        });
      });
  }

  erledigt(antrag: Loeschantrag): void {
    if (!this.darfAbschliessen(antrag)) {
      return;
    }
    const durchgesehen = !this.bestaetigt(antrag);
    const frage = durchgesehen
      ? { ...ANTRAG_ERLEDIGT_FRAGE, text: ANTRAG_ERLEDIGT_FRAGE.text + DURCHGESEHEN }
      : ANTRAG_ERLEDIGT_FRAGE;
    this.antragVermerken(antrag, frage, (id) => this.moderation.loeschantragErledigt(id, durchgesehen), 'Löschantrag erledigt.');
  }

  /** Jura 10.12.2026: Rückzug per Mail, es bleibt nur der Tag ohne Kennung. */
  zurueckgezogen(antrag: Loeschantrag): void {
    this.antragVermerken(
      antrag,
      ANTRAG_ZURUECKGEZOGEN_FRAGE,
      (id) => this.moderation.loeschantragZurueckgezogen(id),
      'Rückzug vermerkt. Jetzt die Mail löschen.'
    );
  }

  private antragVermerken(
    antrag: Loeschantrag,
    frage: BestaetigungsDialogDaten,
    vermerken: (id: string) => Observable<void>,
    erfolg: string
  ): void {
    if (this.erledigend !== null) {
      return;
    }
    this.dialog
      .open(BestaetigungsDialogComponent, { data: frage, autoFocus: 'dialog' })
      .afterClosed()
      .pipe(filter((ja) => ja === true))
      .subscribe(() => {
        this.erledigend = antrag.id;
        vermerken(antrag.id).subscribe({
          next: () => {
            this.erledigend = null;
            this.snackBar.open(erfolg, 'OK', { duration: 5000 });
            this.laden();
          },
          error: (fehler) => {
            this.erledigend = null;
            const text =
              fehler?.error?.detail === DURCHSICHT_FEHLT
                ? 'Es gibt keine gültige Bestätigung: Bitte erst die Texte durchsehen.'
                : fehler?.status === 404
                ? 'Den Löschantrag gibt es nicht mehr.'
                : 'Das hat nicht geklappt; der Antrag bleibt. Bitte erneut versuchen.';
            this.snackBar.open(text, 'OK', { duration: 8000 });
            this.laden();
          },
        });
      });
  }

  datum(wert: string): string {
    return new Date(wert).toLocaleString('de-DE', {
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
    });
  }

  /** Nach dem Löschablauf: Liste, Zahl und „Zu tun“ sofort neu holen. */
  private laden(): void {
    this.zuTun.aktualisieren();
  }
}

function anzahl(n: number, eins: string, viele: string): string {
  return n === 1 ? `1 ${eins}` : `${n} ${viele}`;
}

function ergebnisText(e: LoeschauftragAusgefuehrt): string {
  return (
    `Erledigt: ${anzahl(e.beitraege, 'Beitrag', 'Beiträge')} anonymisiert, ` +
    `${anzahl(e.einwuerfe, 'Einwurf', 'Einwürfe')} gelöscht, ` +
    `${anzahl(e.saetze, 'Satz', 'Sätze')} ohne Namen.`
  );
}
