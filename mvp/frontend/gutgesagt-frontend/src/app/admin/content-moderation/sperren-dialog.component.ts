import { Component, Inject } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { MatDialogModule, MAT_DIALOG_DATA, MatDialogRef } from '@angular/material/dialog';
import { MatButtonModule } from '@angular/material/button';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatSelectModule } from '@angular/material/select';
import { MatInputModule } from '@angular/material/input';
import { MatCheckboxModule } from '@angular/material/checkbox';
import { SPERRGRUENDE, SperrgrundWert } from '../../shared/sperrgruende';
import type { VerwandterPost } from '../../services/moderation.service';
import {
  NACHRICHT_AN_ALLE,
  NACHRICHT_AN_MELDER_MAX,
  NACHRICHT_HINWEIS,
  NACHRICHT_LABEL,
  NACHRICHT_LABEL_MEHRZAHL,
  NACHRICHT_VORSCHLAG,
} from './nachricht-an-melder';

/** Höchstlänge der Begründung, wie im Suchdienst. */
export const BEGRUENDUNG_MAX = 2000;

/**
 * 'sperren': Sperrgrund und Begründung für eine neue Sperre.
 * 'bestaetigen': nach einem Widerspruch nur die Begründung, warum die Sperre bleibt.
 */
export interface SperrenDialogDaten {
  art: 'sperren' | 'bestaetigen';
  titel: string;
  /** Der Text des Beitrags, damit vor der Entscheidung gelesen werden kann, worum es geht. */
  text?: string | null;
  /** Beim Bestätigen: der Widerspruch des Autors (null: ohne Text). */
  widerspruch?: string | null;
  /** Beim Sperren eines Posts (#804): verwandte Posts, die die Meldung miterfasst. */
  verwandte?: VerwandterPost[];
  /** Beim Sperren: Trägt eine offene Meldung zum Beitrag eine Adresse? Dann das Feld für die Nachricht. */
  mitMail?: boolean;
  /** Beim Sperren: Tragen mehrere offene Meldungen zum Inhalt eine Adresse? Dann das Feld in Mehrzahl. */
  mehrereMeldende?: boolean;
}

export interface SperrenDialogErgebnis {
  sperrgrund: SperrgrundWert | null;
  begruendung: string;
  /** IDs der verwandten Posts, die mitgesperrt werden sollen; leer: keine. */
  verwandte?: string[];
  /** Eigene Nachricht an die meldenden Personen mit Adresse; fehlt: keine. Getrennt von der Begründung. */
  nachricht?: string;
}

/** Warum ein Post verwandt ist, in Worten. */
export function verwandtGrund(post: VerwandterPost): string {
  const link = post.gruende.includes('link');
  const konto = post.gruende.includes('gepostet_von');
  return link && konto ? 'gleicher Link und gleiches „Gepostet von“' : link ? 'gleicher Link' : 'gleiches „Gepostet von“';
}

/**
 * Fragt vor dem Sperren Sperrgrund und Begründung ab (#448); ohne beides lässt er
 * nicht sperren. Beides liest der Autor in seiner Sperrnachricht, deshalb steht der
 * Hinweis darauf über dem Feld.
 */
@Component({
  selector: 'app-sperren-dialog',
  standalone: true,
  imports: [
    CommonModule,
    FormsModule,
    MatDialogModule,
    MatButtonModule,
    MatFormFieldModule,
    MatSelectModule,
    MatInputModule,
    MatCheckboxModule,
  ],
  template: `
    <h2 mat-dialog-title>{{ daten.art === 'sperren' ? 'Beitrag sperren' : 'Sperre bestätigen' }}</h2>
    <div mat-dialog-content>
      <p class="sperren-titel">„{{ daten.titel }}“</p>
      <!-- Erst lesen, dann entscheiden: Text und Widerspruch stehen im Dialog (Persona-Test 13.11.) -->
      <div *ngIf="daten.text" class="sperren-zitat">
        <p class="zitat-label">Text des Beitrags</p>
        <p class="zitat-text">{{ daten.text }}</p>
      </div>
      <div *ngIf="daten.art === 'bestaetigen'" class="sperren-zitat">
        <p class="zitat-label">Widerspruch des Autors</p>
        <p class="zitat-text">{{ daten.widerspruch ? '„' + daten.widerspruch + '“' : 'ohne Text' }}</p>
      </div>
      <p *ngIf="daten.art === 'sperren'">
        Der Beitrag verschwindet aus Suche und Ansicht, bleibt aber erhalten; die Sperre lässt sich
        aufheben. Alle Meldungen zum Beitrag stehen danach auf bearbeitet.
      </p>
      <p *ngIf="daten.art === 'bestaetigen'">
        Der Autor hat widersprochen. Bleibt die Sperre nach erneuter Prüfung, sag ihm, warum.
        Soll sie nicht bleiben: abbrechen und entsperren.
      </p>
      <!-- Anregungen (#804, Jura-Ampel 09.12.2026): Die Meldung erfasst Posts mit demselben Link oder Konto -->
      <fieldset *ngIf="daten.art === 'sperren' && daten.verwandte?.length" class="sperren-verwandte" data-testid="sperren-verwandte">
        <legend>Verwandte Posts mitsperren</legend>
        <p class="sperren-hinweis">Gleicher Link ist vorausgewählt; gleiches „Gepostet von“ (auf derselben Plattform) bitte einzeln prüfen.</p>
        <mat-checkbox *ngFor="let post of daten.verwandte" class="verwandter" [checked]="gewaehlt.has(post.id)"
                      (change)="umschalten(post.id, $event.checked)">
          „{{ post.title || 'ohne Titel' }}“ ({{ grund(post) }})
        </mat-checkbox>
      </fieldset>
      <p class="sperren-hinweis">
        Der Autor liest {{ daten.art === 'sperren' ? 'Sperrgrund und Begründung' : 'die Begründung' }} in „Meine Antworten“.
      </p>

      <mat-form-field *ngIf="daten.art === 'sperren'" appearance="outline" class="volle-breite">
        <mat-label>Sperrgrund</mat-label>
        <mat-select [(ngModel)]="sperrgrund" required>
          <mat-option *ngFor="let grund of sperrgruende" [value]="grund.value">{{ grund.label }}</mat-option>
        </mat-select>
      </mat-form-field>

      <!-- Art. 17 Abs. 3 DSA: Tatsachen, Anlass und Rechtsgrund gehören in die Begründung -->
      <p *ngIf="daten.art === 'sperren'" id="begruendung-hilfe" class="sperren-hinweis">
        Nenn die Stelle, sag warum, und ob eine Meldung der Anlass war (nicht, von wem). Geht es um
        Recht, nenn auch das Gesetz. Bei „Anderer Verstoß“ nenn den Abschnitt der Nutzungsbedingungen.
      </p>
      <mat-form-field appearance="outline" class="volle-breite">
        <mat-label>Begründung</mat-label>
        <textarea matInput [(ngModel)]="begruendung" rows="4" required
                  [aria-describedby]="daten.art === 'sperren' ? 'begruendung-hilfe' : ''"
                  [maxlength]="BEGRUENDUNG_MAX"
                  placeholder="Was genau am Beitrag nicht in Ordnung ist"></textarea>
        <mat-hint align="end">{{ begruendung.length }} / {{ BEGRUENDUNG_MAX }}</mat-hint>
      </mat-form-field>

      <!-- Nur beim Sperren und nur mit Adresse an einer Meldung (16.12.2026); getrennt von der Begründung für den Autor -->
      <mat-form-field *ngIf="nachrichtFeld" appearance="outline" class="volle-breite" data-testid="nachricht-an-melder">
        <mat-label>{{ daten.mehrereMeldende ? nachrichtLabelMehrzahl : nachrichtLabel }} (optional)</mat-label>
        <textarea matInput [(ngModel)]="nachricht" rows="3" [maxlength]="nachrichtMax"
                  aria-describedby="sperren-nachricht-hinweis"></textarea>
        <mat-hint id="sperren-nachricht-hinweis"><ng-container *ngIf="daten.mehrereMeldende">{{ nachrichtAnAlle }} </ng-container>{{ nachrichtHinweis }}</mat-hint>
      </mat-form-field>
    </div>
    <div mat-dialog-actions align="end">
      <button mat-button type="button" (click)="abbrechen()">Abbrechen</button>
      <button mat-raised-button color="warn" type="button" [disabled]="!vollstaendig" (click)="bestaetigen()">
        {{ daten.art === 'sperren' ? 'Sperren' : 'Sperre bestätigen' }}
      </button>
    </div>
  `,
  styles: [
    `
      .volle-breite { width: 100%; }
      .sperren-verwandte { margin: 0 0 12px; padding: 8px 12px; border: 1px solid var(--linie); border-radius: 4px; }
      .sperren-verwandte legend { padding: 0 4px; font-weight: 500; }
      .verwandter { display: block; }
      .sperren-titel { font-weight: 500; }
      .sperren-hinweis { color: var(--text-leise); }
      .sperren-zitat { margin: 0 0 12px; padding: 8px 12px; border-left: 3px solid var(--linie); }
      .zitat-label { margin: 0 0 4px; font-size: var(--schrift-meta); color: var(--text-leise); }
      .zitat-text { margin: 0; max-height: 12em; overflow-y: auto; white-space: pre-wrap; overflow-wrap: anywhere; }
    `,
  ],
})
export class SperrenDialogComponent {
  readonly sperrgruende = SPERRGRUENDE;
  readonly BEGRUENDUNG_MAX = BEGRUENDUNG_MAX;
  sperrgrund: SperrgrundWert | null = null;
  begruendung = '';
  readonly nachrichtLabel = NACHRICHT_LABEL;
  readonly nachrichtLabelMehrzahl = NACHRICHT_LABEL_MEHRZAHL;
  readonly nachrichtAnAlle = NACHRICHT_AN_ALLE;
  readonly nachrichtHinweis = NACHRICHT_HINWEIS;
  readonly nachrichtMax = NACHRICHT_AN_MELDER_MAX;
  /** Vorbelegt mit einem freundlichen Vorschlag; leer geschickt heißt: keine eigene Nachricht. */
  nachricht: string = NACHRICHT_VORSCHLAG.sperren;

  /** Das Feld für die Nachricht: nur beim Sperren und nur, wenn jemand mit Adresse gemeldet hat. */
  get nachrichtFeld(): boolean {
    return this.daten.art === 'sperren' && !!this.daten.mitMail;
  }
  /**
   * Die Meldung erfasst verwandte Posts (Jura-Ampel 09.12.2026). Vorausgewählt sind nur die
   * mit gleichem Link; gleiches „Gepostet von“ hakt der Admin einzeln an (Review #959).
   */
  readonly gewaehlt = new Set<string>(
    (this.daten?.verwandte ?? []).filter((post) => post.gruende.includes('link')).map((post) => post.id),
  );

  umschalten(id: string, an: boolean): void {
    if (an) {
      this.gewaehlt.add(id);
    } else {
      this.gewaehlt.delete(id);
    }
  }
  readonly grund = verwandtGrund;

  constructor(
    private dialogRef: MatDialogRef<SperrenDialogComponent, SperrenDialogErgebnis>,
    @Inject(MAT_DIALOG_DATA) public daten: SperrenDialogDaten,
  ) {}

  /** Ohne Begründung nie; beim Sperren auch nicht ohne Sperrgrund. */
  get vollstaendig(): boolean {
    return !!this.begruendung.trim() && (this.daten.art === 'bestaetigen' || !!this.sperrgrund);
  }

  bestaetigen(): void {
    if (!this.vollstaendig) {
      return;
    }
    const verwandte =
      this.daten.art === 'sperren' ? (this.daten.verwandte ?? []).map((post) => post.id).filter((id) => this.gewaehlt.has(id)) : [];
    const nachricht = this.nachrichtFeld ? this.nachricht.trim() : '';
    this.dialogRef.close({
      sperrgrund: this.sperrgrund,
      begruendung: this.begruendung.trim(),
      ...(verwandte.length ? { verwandte } : {}),
      ...(nachricht ? { nachricht } : {}),
    });
  }

  abbrechen(): void {
    this.dialogRef.close();
  }
}
