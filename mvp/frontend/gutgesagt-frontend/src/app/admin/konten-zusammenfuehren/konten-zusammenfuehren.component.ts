import { Component, inject } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { filter } from 'rxjs';
import { MatButtonModule } from '@angular/material/button';
import { MatCardModule } from '@angular/material/card';
import { MatCheckboxModule } from '@angular/material/checkbox';
import { MatDialog, MatDialogModule } from '@angular/material/dialog';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatIconModule } from '@angular/material/icon';
import { MatInputModule } from '@angular/material/input';
import { MatProgressSpinnerModule } from '@angular/material/progress-spinner';
import {
  BestaetigungsDialogComponent,
  BestaetigungsDialogDaten,
} from '../../shared/components/bestaetigungs-dialog/bestaetigungs-dialog.component';
import { KontenZusammenfuehrenService, ZusammenfuehrenKonto, Zusammenfuehrung } from './konten-zusammenfuehren.service';

/**
 * Bereich je Spalte ("tabelle.spalte"), wo eine Tabelle mehrere Kennungen trägt und sie
 * Verschiedenes bedeuten; geht vor BEREICH.
 */
const BEREICH_SPALTE: Record<string, string> = {
  'raw_inputs.destilled_by': 'Moderationshandlungen',
};

/** Bereich je Tabelle, wie die Seite zählt; Unbekanntes steht mit seinem Namen da. */
const BEREICH: Record<string, string> = {
  users: 'Anzeigename',
  votes: 'Bewertungen',
  merkliste: 'Merkliste',
  raw_inputs: 'Einwürfe',
  raw_input_drafts: 'Sätze an Einwürfen',
  raw_input_content_links: 'Ausformuliert-Verknüpfungen',
  startseite_sperren: 'Satz-Feed-Sperren',
  content_reports: 'Meldungen',
  sperren: 'Sperren und Widersprüche',
  uebung_wuensche: '„Das will ich“ bei den Übungen',
  uebung_einreichungen: 'Eingereichte Übungen',
  themen_stimmen: 'Themenwahlen',
  blockierungen: 'Blockierungen',
  team_mitgliedschaften: 'Teams',
  team_oeffentlich: 'Teams',
  gesehene_nutzung: 'Fortschritt',
  spielgefuehl: 'Einwilligungen und Antworten',
  punkte_einwilligung: 'Einwilligungen und Antworten',
  rangliste_einwilligung: 'Einwilligungen und Antworten',
  rangliste_einladung: 'Fortschritt',
  abzeichen_sichtbarkeit: 'Einwilligungen und Antworten',
  art9_einwilligungen: 'Einwilligungen und Antworten',
  art9_ohne_einwilligung: 'Einwilligungen und Antworten',
  update_mail_einwilligung: 'Einwilligungen und Antworten',
  nutzungsbedingungen_zustimmungen: 'Einwilligungen und Antworten',
  auswertung_widerspruch: 'Einwilligungen und Antworten',
  haeppchen_geuebt: 'Häppchen und Spickzettel',
  spickzettel: 'Häppchen und Spickzettel',
  loeschauftraege: 'Erledigte Löschaufträge',
  schalter: 'Admin-Einstellungen',
  schalter_verlauf: 'Admin-Einstellungen',
  einstellungen: 'Admin-Einstellungen',
};

/** Was bei einer Kollision geschieht (Regeln: services/wartung/kennungen_umstellen.py). */
const KOLLISION: Record<string, string> = {
  'users.user_id': 'Anzeigename: der des Ziels bleibt',
  'votes.user_id': 'Bewertung desselben Beitrags: die des Ziels bleibt',
  'merkliste.user_id': 'Derselbe Beitrag gemerkt: bleibt einmal gemerkt',
  'raw_input_drafts.user_id': 'Satz am selben Einwurf: der Satz der Quelle bleibt unter der Quelle stehen',
  'blockierungen.untereinander': 'Die Konten blockieren sich gegenseitig: die Blockierung entfällt',
  'team_mitgliedschaften.konto_kennung': 'Dasselbe Team in derselben Saison: die Mitgliedschaft des Ziels bleibt',
  'gesehene_nutzung.user_id': 'Fortschritt: die Stände werden zusammengezählt',
};

const HINDERNIS: Record<string, string> = {
  gleiches_konto: 'Beide Eingaben führen zum selben Konto.',
  ziel_inaktiv: 'Das Ziel ist deaktiviert. Zuerst in Keycloak aktivieren oder die Richtung tauschen.',
  keine_person: 'Eine der Kennungen bezeichnet keine Person.',
  offener_loeschantrag: 'Ein Konto hat einen offenen Löschantrag. Zuerst erledigen oder zurückziehen lassen.',
  offener_loeschauftrag: 'Ein Konto hat einen offenen Löschauftrag (Widerruf). Zuerst ausführen.',
  art9_unterschiedlich:
    'Die Einwilligung zu politischen Ansichten steht in beiden Konten verschieden (eingewilligt, widerrufen oder ohne). ' +
    'Die Person muss erst in einem Konto neu entscheiden.',
};

const HINWEIS: Record<string, string> = {
  quelle_schon_stillgelegt: 'Die Quelle ist schon deaktiviert: Dieser Lauf holt nach, was noch unter ihr steht.',
  quelle_admin: 'Die Quelle ist Admin: Danach die Kennung des Ziels in ADMIN_USER_IDS und SEMANTIC_SEARCH_ADMIN_USERS eintragen.',
  quelle_startkonto: 'Die Quelle ist ein Startkonto: Danach die Kennung des Ziels in STARTKONTEN und SEMANTIC_SEARCH_STARTKONTEN eintragen.',
  saetze_bleiben: 'Sätze der Quelle bleiben stehen, wo das Ziel am selben Einwurf schon einen Satz hat.',
  verknuepfung_bleibt: 'Das Ziel ist mit demselben Anmeldedienst schon verknüpft: Diese Anmeldung der Quelle geht danach nicht mehr.',
};

const ANMELDEDIENST: Record<string, string> = { netzbegruenung: 'Netzbegrünung' };

interface Zeile {
  name: string;
  anzahl: number;
}

/**
 * Konten zusammenführen (/admin/konten, GLOSSARY.md): Hat eine Person zwei Konten, zieht hier
 * ein Admin auf ihren Wunsch alles von der Quelle ins Ziel. Erst ein Probelauf, der zählt und
 * Kollisionen nennt, dann ausführen nach Häkchen und Rückfrage mit beiden Adressen. Lädt nichts
 * von selbst: jede Abfrage geht auf Klick.
 */
@Component({
  selector: 'app-konten-zusammenfuehren',
  standalone: true,
  imports: [
    CommonModule,
    FormsModule,
    MatButtonModule,
    MatCardModule,
    MatCheckboxModule,
    MatDialogModule,
    MatFormFieldModule,
    MatIconModule,
    MatInputModule,
    MatProgressSpinnerModule,
  ],
  template: `
    <mat-card class="konten" data-testid="konten-zusammenfuehren">
      <mat-card-header>
        <mat-card-title role="heading" aria-level="2">
          <mat-icon aria-hidden="true">merge</mat-icon>
          Konten zusammenführen
        </mat-card-title>
        <mat-card-subtitle>
          Nur auf Wunsch der Person, bestätigt von beiden Adressen. Alles aus der Quelle gehört danach zum Ziel; die Quelle wird deaktiviert.
        </mat-card-subtitle>
      </mat-card-header>
      <mat-card-content>
        <!-- Eine dauerhafte Statuszeile für Screenreader: ein per *ngIf entstehendes Element mit aria-live wird oft nicht angesagt. -->
        <p class="visually-hidden" role="status" data-testid="status">{{ status() }}</p>

        <form class="eingabe" (ngSubmit)="probelauf()" #formular="ngForm">
          <mat-form-field appearance="outline" subscriptSizing="dynamic">
            <mat-label>Ziel: Konto, das bleibt</mat-label>
            <input matInput name="ziel" [(ngModel)]="ziel" (ngModelChange)="eingabeGeaendert()" required autocomplete="off" data-testid="ziel" />
            <mat-hint>Mail-Adresse oder Kennung</mat-hint>
          </mat-form-field>
          <mat-form-field appearance="outline" subscriptSizing="dynamic">
            <mat-label>Quelle: Konto, das aufgeht</mat-label>
            <input matInput name="quelle" [(ngModel)]="quelle" (ngModelChange)="eingabeGeaendert()" required autocomplete="off" data-testid="quelle" />
            <mat-hint>Mail-Adresse oder Kennung</mat-hint>
          </mat-form-field>
          <button mat-flat-button color="primary" type="submit" [disabled]="laeuft || !ziel.trim() || !quelle.trim()" data-testid="probelauf">
            <mat-icon aria-hidden="true">search</mat-icon>
            Probelauf
          </button>
        </form>

        <p *ngIf="laeuft" class="laeuft">
          <mat-spinner diameter="16" aria-hidden="true"></mat-spinner>
          {{ ausfuehrend ? 'Wird zusammengeführt …' : 'Probelauf …' }}
        </p>
        <p *ngIf="fehler" class="fehler" role="alert" data-testid="fehler">
          <mat-icon aria-hidden="true">error_outline</mat-icon>
          {{ fehler }}
        </p>
        <p *ngIf="stillgelegtOhneUmzug" class="kennung" data-testid="stillgelegt-kennung">
          Kennung der Quelle für <code>geloeschte-konten.txt</code>: <code>{{ stillgelegtOhneUmzug }}</code>
        </p>

        <section *ngIf="ergebnis as e" class="ergebnis" data-testid="ergebnis">
          <p *ngIf="e.ausgefuehrt" class="erledigt" data-testid="erledigt">
            <mat-icon aria-hidden="true">check_circle</mat-icon>
            Zusammengeführt. Die Quelle ist deaktiviert und im Realm abgemeldet.
          </p>

          <div class="konten-paar">
            <ng-container *ngTemplateOutlet="kontoKarte; context: { $implicit: e.ziel, rolle: 'Ziel (bleibt)' }"></ng-container>
            <mat-icon class="pfeil" aria-hidden="true">west</mat-icon>
            <ng-container *ngTemplateOutlet="kontoKarte; context: { $implicit: e.quelle, rolle: 'Quelle (geht auf)' }"></ng-container>
          </div>

          <ul *ngIf="e.hindernisse.length" class="hindernisse" data-testid="hindernisse">
            <li *ngFor="let h of e.hindernisse">
              <mat-icon aria-hidden="true">block</mat-icon>
              <span>{{ hindernis(h) }}</span>
            </li>
          </ul>

          <ng-container *ngIf="!e.hindernisse.length">
            <h3>{{ e.ausgefuehrt ? 'Umgezogen' : 'Zieht um' }}</h3>
            <ul class="zahlen" data-testid="bereiche">
              <li *ngFor="let z of bereiche(e)"><strong>{{ z.anzahl }}</strong> {{ z.name }}</li>
              <li><strong>{{ e.beitraege }}</strong> Beiträge</li>
              <li *ngFor="let p of e.verknuepfungen_umziehen">Anmeldung über {{ dienst(p) }}</li>
            </ul>
            <p *ngIf="!bereiche(e).length && !e.beitraege" class="leise">Unter der Quelle steht nichts.</p>

            <h3>Kollisionen</h3>
            <ul *ngIf="kollisionen(e).length; else keineKollision" class="kollisionen" data-testid="kollisionen">
              <li *ngFor="let k of kollisionen(e)"><strong>{{ k.anzahl }}×</strong> {{ k.name }}</li>
            </ul>
            <ng-template #keineKollision><p class="leise">Keine: Nichts ist doppelt.</p></ng-template>
          </ng-container>

          <ul *ngIf="e.hinweise.length" class="hinweise" data-testid="hinweise">
            <li *ngFor="let h of e.hinweise">
              <mat-icon aria-hidden="true">info</mat-icon>
              <span>{{ hinweis(h) }}</span>
            </li>
          </ul>

          <div *ngIf="!e.ausgefuehrt && !e.hindernisse.length" class="bestaetigen">
            <mat-checkbox [(ngModel)]="bestaetigt" data-testid="bestaetigt">
              Die Person hat den Wunsch von beiden Adressen bestätigt.
            </mat-checkbox>
            <button mat-flat-button color="warn" type="button" (click)="ausfuehren()" [disabled]="!bestaetigt || laeuft" data-testid="ausfuehren">
              <mat-icon aria-hidden="true">merge</mat-icon>
              Zusammenführen …
            </button>
          </div>

          <div *ngIf="e.ausgefuehrt" class="danach" data-testid="danach">
            <h3>Danach im Betrieb</h3>
            <p>
              Ein Anmelde-Cookie der Quelle gilt sonst bis zu 14 Tage weiter. Diese Kennung als eigene Zeile in
              <code>geloeschte-konten.txt</code> eintragen und nach 14 Tagen wieder austragen:
            </p>
            <p class="kennung"><code data-testid="loeschliste">{{ e.quelle.kennung }}</code></p>
          </div>
        </section>

        <ng-template #kontoKarte let-k let-rolle="rolle">
          <div class="konto" [attr.data-testid]="'konto-' + (rolle.startsWith('Ziel') ? 'ziel' : 'quelle')">
            <p class="rolle">{{ rolle }}</p>
            <p class="adresse">{{ k.email || 'ohne Adresse' }}</p>
            <p *ngIf="k.anzeigename" class="leise">Anzeigename: {{ k.anzeigename }}</p>
            <p class="leise kennung">Kennung: {{ k.kennung }}</p>
            <p class="merkmale">
              <span [class.aus]="!k.aktiv">{{ k.aktiv ? 'aktiv' : 'deaktiviert' }}</span>
              <span *ngFor="let p of k.identity_provider">verknüpft mit {{ dienst(p) }}</span>
            </p>
          </div>
        </ng-template>
      </mat-card-content>
    </mat-card>
  `,
  styles: [`
    .konten { margin-top: 24px; }
    .eingabe { display: flex; flex-wrap: wrap; align-items: flex-start; gap: 12px 16px; margin-top: 8px; }
    .eingabe mat-form-field { flex: 1 1 260px; }
    .eingabe button { margin-top: 8px; }
    .laeuft, .fehler, .erledigt { display: flex; align-items: center; gap: 8px; margin: 16px 0 0; }
    .fehler { color: var(--fehler, #c62828); }
    .erledigt { font-weight: 700; color: var(--akzent-schrift); }
    .konten-paar { display: grid; grid-template-columns: minmax(0, 1fr) auto minmax(0, 1fr); align-items: center; gap: 12px; margin-top: 16px; }
    .konto { border: 1px solid var(--linie); border-radius: var(--border-radius-medium); padding: 12px; overflow-wrap: anywhere; }
    .konto p { margin: 0; }
    .rolle { font-size: 0.875rem; color: var(--text-leise); }
    .adresse { font-weight: 700; margin-top: 4px !important; }
    .merkmale { display: flex; flex-wrap: wrap; gap: 4px 12px; margin-top: 6px !important; font-size: 0.875rem; }
    .merkmale .aus { color: var(--fehler, #c62828); font-weight: 700; }
    .pfeil { color: var(--text-leise); }
    .leise { color: var(--text-leise); font-size: 0.875rem; }
    h3 { margin: 20px 0 4px; font-size: 1rem; }
    ul { margin: 0; padding-left: 20px; }
    .hindernisse, .hinweise { list-style: none; padding: 0; margin-top: 16px; }
    .hindernisse li, .hinweise li { display: flex; align-items: flex-start; gap: 8px; margin-top: 6px; }
    .hindernisse mat-icon { color: var(--fehler, #c62828); flex-shrink: 0; }
    .hinweise mat-icon { color: var(--akzent-schrift); flex-shrink: 0; }
    .bestaetigen { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 12px; margin-top: 20px; padding-top: 12px; border-top: 1px solid var(--linie); }
    .danach code, .kennung code { overflow-wrap: anywhere; }
    @container (max-width: 599px) {
      .konten-paar { grid-template-columns: minmax(0, 1fr); }
      .pfeil { transform: rotate(90deg); justify-self: center; }
    }
  `],
})
export class KontenZusammenfuehrenComponent {
  ziel = '';
  quelle = '';
  ergebnis: Zusammenfuehrung | null = null;
  fehler: string | null = null;
  bestaetigt = false;
  laeuft = false;
  ausfuehrend = false;
  /** Kennung der Quelle, wenn der Lauf nach ihrem Deaktivieren scheiterte (502), sonst null. */
  stillgelegtOhneUmzug: string | null = null;
  /** Eingaben, zu denen der laufende Probelauf gehört: Antworten zu älteren Eingaben verfallen. */
  private angefragt: { ziel: string; quelle: string } | null = null;

  private readonly dienstApi = inject(KontenZusammenfuehrenService);
  private readonly dialog = inject(MatDialog);

  probelauf(): void {
    if (this.laeuft || !this.ziel.trim() || !this.quelle.trim()) return;
    this.starten(false);
    const angefragt = { ziel: this.ziel.trim(), quelle: this.quelle.trim() };
    this.angefragt = angefragt;
    this.dienstApi.probelauf(angefragt.ziel, angefragt.quelle).subscribe({
      next: (e) => {
        if (this.angefragt === angefragt) this.fertig(e);
      },
      error: (f) => {
        if (this.angefragt === angefragt) this.gescheitert(f);
      },
    });
  }

  /**
   * Eine Eingabe hat sich geändert: Ein Probelauf zu den alten Eingaben gilt nicht mehr,
   * sonst führte „Zusammenführen …“ die Kennungen von vorher zusammen. Ein ausgeführter
   * Lauf bleibt stehen (er nennt die Kennung für die Löschliste).
   */
  eingabeGeaendert(): void {
    if (this.laeuft && !this.ausfuehrend) {
      this.angefragt = null;
      this.laeuft = false;
    }
    if (this.ergebnis && !this.ergebnis.ausgefuehrt && !this.laeuft) {
      this.ergebnis = null;
      this.bestaetigt = false;
    }
  }

  /** Zusammenfassung für die Statuszeile (Screenreader). */
  status(): string {
    if (this.laeuft) return this.ausfuehrend ? 'Wird zusammengeführt …' : 'Probelauf …';
    const e = this.ergebnis;
    if (!e) return '';
    if (e.ausgefuehrt) return 'Zusammengeführt. Die Quelle ist deaktiviert.';
    if (e.hindernisse.length) {
      return `Probelauf fertig: nicht möglich, ${e.hindernisse.length === 1 ? 'ein Hindernis' : `${e.hindernisse.length} Hindernisse`}.`;
    }
    const eintraege = this.bereiche(e).reduce((summe, z) => summe + z.anzahl, 0);
    const kollisionen = this.kollisionen(e).reduce((summe, z) => summe + z.anzahl, 0);
    return (
      `Probelauf fertig: ${eintraege} Einträge und ${e.beitraege} Beiträge ziehen um, ` +
      `${kollisionen === 1 ? 'eine Kollision' : `${kollisionen} Kollisionen`}.`
    );
  }

  ausfuehren(): void {
    const e = this.ergebnis;
    if (!e || !this.bestaetigt || this.laeuft) return;
    const frage: BestaetigungsDialogDaten = {
      titel: 'Konten zusammenführen?',
      text:
        `Alles aus ${this.anzeige(e.quelle)} zieht in ${this.anzeige(e.ziel)}. ` +
        `${this.anzeige(e.quelle)} wird danach deaktiviert. Das lässt sich nicht rückgängig machen; Doppeltes der Quelle geht verloren.`,
      ja: 'Zusammenführen',
      nein: 'Abbrechen',
      warnung: true,
    };
    this.dialog
      .open(BestaetigungsDialogComponent, { data: frage, autoFocus: 'dialog' })
      .afterClosed()
      .pipe(filter((ja) => ja === true))
      .subscribe(() => {
        this.starten(true);
        this.dienstApi.ausfuehren(e.ziel.kennung, e.quelle.kennung).subscribe({
          next: (neu) => this.fertig(neu),
          error: (f) => this.gescheitert(f),
        });
      });
  }

  bereiche(e: Zusammenfuehrung): Zeile[] {
    return this.summieren(e.zeilen, (schluessel) => this.bereich(schluessel));
  }

  kollisionen(e: Zusammenfuehrung): Zeile[] {
    return this.summieren(e.kollisionen, (schluessel) => {
      return KOLLISION[schluessel] ?? `${this.bereich(schluessel)}: der Eintrag des Ziels bleibt`;
    });
  }

  hindernis(code: string): string {
    return HINDERNIS[code] ?? code;
  }

  hinweis(code: string): string {
    return HINWEIS[code] ?? code;
  }

  dienst(alias: string): string {
    return ANMELDEDIENST[alias] ?? alias;
  }

  private bereich(schluessel: string): string {
    return BEREICH_SPALTE[schluessel] ?? BEREICH[schluessel.split('.')[0]] ?? schluessel;
  }

  private anzeige(k: ZusammenfuehrenKonto): string {
    return k.email ? `„${k.email}“` : `das Konto ${k.kennung}`;
  }

  private summieren(werte: Record<string, number>, name: (schluessel: string) => string): Zeile[] {
    const summen = new Map<string, number>();
    for (const [schluessel, anzahl] of Object.entries(werte)) {
      if (!anzahl) continue;
      const n = name(schluessel);
      summen.set(n, (summen.get(n) ?? 0) + anzahl);
    }
    return [...summen].map(([n, anzahl]) => ({ name: n, anzahl }));
  }

  private starten(ausfuehrend: boolean): void {
    this.laeuft = true;
    this.ausfuehrend = ausfuehrend;
    this.fehler = null;
    this.stillgelegtOhneUmzug = null;
    if (!ausfuehrend) {
      this.ergebnis = null;
      this.bestaetigt = false;
    }
  }

  private fertig(e: Zusammenfuehrung): void {
    this.laeuft = false;
    this.angefragt = null;
    this.ergebnis = e;
    this.bestaetigt = false;
  }

  private gescheitert(f: { status?: number; error?: { detail?: unknown } }): void {
    this.laeuft = false;
    this.angefragt = null;
    const detail = f?.error?.detail as
      | { code?: string; welches?: string; gruende?: string[]; quelle_stillgelegt?: boolean; quelle?: string }
      | string
      | undefined;
    if (f?.status === 502 && typeof detail === 'object' && detail?.quelle_stillgelegt) {
      // Die Quelle ist schon deaktiviert, ihre Daten stehen (zum Teil) noch unter ihr.
      this.fehler = 'Quelle schon deaktiviert, die Daten sind noch nicht ganz umgezogen. Bitte erneut ausführen.';
      this.stillgelegtOhneUmzug = detail.quelle ?? this.ergebnis?.quelle.kennung ?? null;
      this.bestaetigt = false;
    } else if (f?.status === 404 && typeof detail === 'object' && detail?.welches) {
      this.fehler = detail.welches === 'ziel' ? 'Zum Ziel gibt es kein Konto.' : 'Zur Quelle gibt es kein Konto.';
    } else if (f?.status === 409 && typeof detail === 'object' && detail?.gruende && this.ergebnis) {
      // Seit dem Probelauf kam ein Hindernis dazu: zeigen, nichts ist geschrieben
      this.ergebnis = { ...this.ergebnis, hindernisse: detail.gruende };
      this.fehler = 'Nicht zusammengeführt, siehe unten.';
    } else if (f?.status === 503) {
      this.fehler = 'Auf diesem Server fehlt der Zugang zu Keycloak; zusammenführen geht hier nicht.';
    } else if (f?.status === 429) {
      this.fehler = 'Zu viele Versuche. Bitte in ein paar Minuten noch einmal.';
    } else {
      this.fehler = 'Das ging nicht. Bitte noch einmal versuchen; ein zweiter Lauf holt nach, was fehlt.';
    }
  }
}
