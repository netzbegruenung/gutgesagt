import { Component, DestroyRef, OnInit, inject } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { MatButtonModule } from '@angular/material/button';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatInputModule } from '@angular/material/input';
import { MatIconModule } from '@angular/material/icon';
import { MatProgressSpinnerModule } from '@angular/material/progress-spinner';
import { MatButtonToggleChange, MatButtonToggleGroup, MatButtonToggleModule } from '@angular/material/button-toggle';
import { MatSnackBar, MatSnackBarModule } from '@angular/material/snack-bar';
import { MatDialog } from '@angular/material/dialog';
import { filter } from 'rxjs/operators';
import {
  BestaetigungsDialogComponent,
  BestaetigungsDialogDaten,
} from '../../shared/components/bestaetigungs-dialog/bestaetigungs-dialog.component';
import {
  Einstellung,
  InternEintrag,
  WiderspruchEintrag,
  ModerationService,
  Schalter,
  SchalterListe,
  Stufe,
} from '../../services/moderation.service';
import { UEBUNG_EINREICHEN_SCHALTER } from '../../services/uebung-einreichen.service';
import { UebungWunschService } from '../../services/uebung-wunsch.service';
import { kurzeKennung } from '../content-moderation/kennung';
import { ohneRechte, selbstNachladen } from '../../shared/selbst-nachladen';
import { SaisonsComponent } from '../saisons/saisons.component';

/**
 * Bereiche der Seite in der Reihenfolge des Servers (schalter_service.GRUPPEN, Schalter
 * zusammenlegen 09.12.2026); unbekannte zeigen ihren technischen Namen.
 */
const BEREICH_NAME: Record<string, string> = {
  teams: 'Teams',
  spielen: 'Spielen',
  beitraege: 'Beiträge und Startseite',
  zaehlen: 'Zählen und Mail',
  veranstaltung: 'Veranstaltung (BDK)',
};

/** Abgelaufene oder seltene Bereiche: zugeklappt (BDK vorbei). */
const ZUGEKLAPPT = new Set(['veranstaltung']);

/** Einstellungen je Bereich; „saisons“ steht im Reiter Saisons, unbekannte unter „Weitere“. */
const EINSTELLUNG_BEREICH: Record<string, string> = {
  aktuelle_saison: 'saisons',
  team_live_von: 'veranstaltung',
  team_live_bis: 'veranstaltung',
  bdk_hinweis_von: 'veranstaltung',
  bdk_hinweis_bis: 'veranstaltung',
  satz_feed_wartezeit_stunden: 'beitraege',
};

/** Status je Schalter für die Pille (siehe status()). */
export type SchalterStatus = 'an' | 'intern' | 'haelfte' | 'frei' | 'recht' | 'gesperrt';

/** Stufen in aufsteigender Folge (Glossar „Stufe“); „haelfte“ heißt auf der Seite 50/50. */
export const STUFEN: readonly Stufe[] = ['aus', 'intern', 'haelfte', 'an'];

/** Nicht gestaffelte Schalter (Versand an alle, Paarung von Teams) kennen nur diese. */
const NUR_AUS_AN: readonly Stufe[] = ['aus', 'an'];

export const STUFE_TEXT: Record<Stufe, string> = {
  aus: 'aus',
  intern: 'intern',
  haelfte: '50/50',
  an: 'an',
};

export type Reiter = 'schalter' | 'saisons';

const STATUS_TEXT: Record<SchalterStatus, string> = {
  an: 'an',
  intern: 'intern',
  haelfte: '50/50',
  frei: 'frei einschaltbar',
  recht: 'wartet auf Recht',
  gesperrt: 'gesperrt (Server)',
};

/** Ohne Bereich vom Server (älterer Dienst) landet ein Schalter hier. */
const OHNE_GRUPPE = 'weitere';

/** Die zwei Abschnitte der Seite (Glossar „Instanz-Option“, „Release-Schalter“), Optionen zuerst. */
export const ABSCHNITTE = [
  {
    zweck: 'option',
    titel: 'Optionen dieser Instanz',
    erklaerung: 'Diese Schalter bleiben. Damit legst du fest, was es hier gibt.',
  },
  {
    zweck: 'release',
    titel: 'Neue Funktionen einführen',
    erklaerung: 'Release-Schalter: Damit geht Neues Schritt für Schritt an. Später fallen sie weg.',
  },
] as const;

export type Abschnitt = (typeof ABSCHNITTE)[number];

export interface SchalterBereich {
  name: string;
  /** Eindeutig je Abschnitt, denn ein Bereich kann in beiden vorkommen */
  schluessel: string;
  titel: string;
  /** Setzt der Bereichsschalter */
  gemeinsam: Schalter[];
  /** Eigene Schalter (Schalter.einzeln), immer sichtbar */
  einzeln: Schalter[];
  einstellungen: Einstellung[];
  /** Wirksame Schalter des Bereichs */
  an: number;
  gesamt: number;
  zugeklappt: boolean;
}

/** Anzeigenamen der Einstellungen; unbekannte zeigen ihren technischen Namen. */
const EINSTELLUNG_TITEL: Record<string, string> = {
  // Rundgang 2 (28.11.2026): steht im Reiter Saisons, nicht verwechseln mit den Saisons darüber
  aktuelle_saison: 'Rückfall-Saisonname (nur ohne laufende Saison)',
  satz_feed_wartezeit_stunden: 'Wartezeit bis zur Startseite (Stunden)',
  // Team live als Basisfunktion (Jura 19.12.2026, Weg A): Stunden nur an diesen Tagen, sonst Vortag
  team_live_von: 'Team live zur vollen Stunde ab (Veranstaltung)',
  team_live_bis: 'Team live zur vollen Stunde bis (Veranstaltung)',
  // Rundgang 28.11.: Hinweis zum Einladungslink in der Hilfe, nur mit Paket k_begruessung; seit dem
  // Rückkehr-Rundgang 07.12.2026 auch der Titel der Aktionskarte („zur BDK“ nur in diesem Fenster)
  bdk_hinweis_von: 'BDK-Zeitfenster ab (Einladungslink-Hinweis, Aktion „zur BDK“)',
  bdk_hinweis_bis: 'BDK-Zeitfenster bis (Einladungslink-Hinweis, Aktion „zur BDK“)',
};

/**
 * Schalter (#708, Glossar „Schalter“): je Schalter Erklärung, ob der Server ihn erlaubt
 * (Obergrenze aus der Umgebung) und die Stufe (aus · intern · 50/50 · an, Anteils-Schalter)
 * als Auswahl. Wirksam ist er nur mit beidem. Ist die Obergrenze aus, geht nur „aus“. Darüber
 * die intern-Liste (Glossar „intern“). Die Seite lädt selbst nach,
 * nach dem Umschalten aus der Antwort des Servers.
 *
 * Schalter zusammenlegen (Sebastian 09.12.2026): je Bereich eine Karte mit Bereichsschalter,
 * der alle Schalter des Bereichs auf einmal setzt, außer den eigenen (``einzeln``, immer
 * sichtbar). Die übrigen stehen zum Aufklappen darunter, abgelaufene Bereiche sind ganz
 * zugeklappt. Saisons haben einen eigenen Reiter.
 */
@Component({
  selector: 'app-schalter',
  standalone: true,
  imports: [
    CommonModule,
    FormsModule,
    MatButtonModule,
    MatFormFieldModule,
    MatIconModule,
    MatInputModule,
    MatProgressSpinnerModule,
    MatButtonToggleModule,
    MatSnackBarModule,
    SaisonsComponent,
  ],
  template: `
    <h2>Schalter</h2>
    <div class="reiter" role="tablist" aria-label="Schalter oder Saisons">
      <button type="button" role="tab" id="reiter-schalter" aria-controls="tafel-schalter" data-testid="reiter"
              [attr.aria-selected]="reiter === 'schalter'" [attr.tabindex]="reiter === 'schalter' ? 0 : -1"
              (click)="reiter = 'schalter'" (keydown)="reiterTaste($event)">Schalter</button>
      <button type="button" role="tab" id="reiter-saisons" aria-controls="tafel-saisons" data-testid="reiter"
              [attr.aria-selected]="reiter === 'saisons'" [attr.tabindex]="reiter === 'saisons' ? 0 : -1"
              (click)="reiter = 'saisons'" (keydown)="reiterTaste($event)">Saisons</button>
    </div>

    <div *ngIf="liste === null" class="laedt" role="status">
      <mat-spinner diameter="32"></mat-spinner>
      <span>{{ fehler ? 'Schalter gerade nicht erreichbar, neuer Versuch in Kürze …' : 'Lade Schalter …' }}</span>
    </div>
    <div *ngIf="liste !== null && fehler" class="laedt klein" role="status">
      <mat-spinner diameter="16"></mat-spinner>
      <span>Aktualisieren gerade nicht möglich, neuer Versuch in Kürze …</span>
    </div>

    <div id="tafel-schalter" role="tabpanel" aria-labelledby="reiter-schalter" [hidden]="reiter !== 'schalter'">
      <ng-container *ngIf="liste !== null">
        <p class="hinweis">Wirkt nur, wenn der Server ihn erlaubt. Stufen: aus · intern (Admins und die Liste unten) · 50/50 (dazu die Hälfte der angemeldeten Konten) · an (für alle). Abgemeldete sehen bis „an“ den alten Stand.</p>

        <section class="gruppe mat-elevation-z1" aria-labelledby="intern-titel" data-testid="intern">
          <div class="gruppe-kopf"><h3 id="intern-titel">intern</h3>
            <span class="zaehler">Admins und {{ intern.length }} {{ intern.length === 1 ? 'Konto' : 'Konten' }}</span></div>
          <p class="intern-text">Admins sind immer intern. Weitere Konten (Test-Team) per Kennung; gespeichert wird nur die Kennung.</p>
          <p class="intern-text" data-testid="intern-zustimmung"><strong>Nur mit Zustimmung der Person eintragen:</strong> Diese Konten sehen ungeprüfte Funktionen. Vorher absprechen, nicht still eintragen.</p>
          <ul *ngIf="intern.length > 0" class="zeilen">
            <li *ngFor="let e of intern; trackBy: nachKennung" class="intern-zeile" data-testid="intern-eintrag">
              <span><strong>{{ e.anzeigename || kurzeKennung(e.kennung) }}</strong> <code>{{ e.kennung }}</code></span>
              <button mat-stroked-button type="button" data-testid="intern-austragen" [disabled]="setzend !== null"
                      [attr.aria-label]="'Austragen: ' + (e.anzeigename || kurzeKennung(e.kennung))"
                      (click)="internAustragen(e)">Austragen</button>
            </li>
          </ul>
          <form class="einstellung" (ngSubmit)="internEintragen()">
            <mat-form-field appearance="outline" subscriptSizing="dynamic">
              <mat-label>Kennung</mat-label>
              <input matInput name="intern-kennung" data-testid="intern-kennung" [(ngModel)]="neueKennung" maxlength="255" />
            </mat-form-field>
            <button mat-stroked-button type="submit" data-testid="intern-eintragen"
                    [disabled]="!neueKennung.trim() || setzend !== null">Eintragen</button>
          </form>
        </section>

        <section class="gruppe mat-elevation-z1" aria-labelledby="widerspruch-titel" data-testid="widerspruch">
          <div class="gruppe-kopf"><h3 id="widerspruch-titel">Widerspruch</h3>
            <span class="zaehler">{{ widerspruch.length }} {{ widerspruch.length === 1 ? 'Konto' : 'Konten' }}</span></div>
          <p class="intern-text">Wer per Mail der Zuordnung zu einer Vergleichsgruppe widerspricht (Art. 21 DSGVO), kommt hierher, mit dem Tag des Eingangs; binnen eines Monats antworten. Diese Konten sehen bis „an“ den bisherigen Stand, auch auf 50/50 und auf der intern-Liste.</p>
          <ul *ngIf="widerspruch.length > 0" class="zeilen">
            <li *ngFor="let e of widerspruch; trackBy: nachWiderspruch" class="intern-zeile" data-testid="widerspruch-eintrag">
              <span><strong>{{ e.anzeigename || kurzeKennung(e.kennung) }}</strong> <code>{{ e.kennung }}</code> · eingegangen {{ e.eingegangen_am | date: 'dd.MM.yyyy' }}</span>
              <button mat-stroked-button type="button" data-testid="widerspruch-austragen" [disabled]="setzend !== null"
                      [attr.aria-label]="'Austragen: ' + (e.anzeigename || kurzeKennung(e.kennung))"
                      (click)="widerspruchAustragen(e)">Austragen</button>
            </li>
          </ul>
          <form class="einstellung" (ngSubmit)="widerspruchEintragen()">
            <mat-form-field appearance="outline" subscriptSizing="dynamic">
              <mat-label>Kennung</mat-label>
              <input matInput name="widerspruch-kennung" data-testid="widerspruch-kennung" [(ngModel)]="widerspruchKennung" maxlength="255" />
            </mat-form-field>
            <mat-form-field appearance="outline" subscriptSizing="dynamic">
              <mat-label>Eingang</mat-label>
              <input matInput type="date" name="widerspruch-tag" data-testid="widerspruch-tag" [(ngModel)]="widerspruchTag" [max]="heute()" />
            </mat-form-field>
            <button mat-stroked-button type="submit" data-testid="widerspruch-eintragen"
                    [disabled]="!widerspruchKennung.trim() || setzend !== null">Eintragen</button>
          </form>
        </section>

        <ng-container *ngFor="let a of abschnitte">
          <ng-container *ngIf="bereiche(a.zweck) as liste_">
            <section *ngIf="liste_.length > 0" class="abschnitt" [attr.aria-labelledby]="'abschnitt-' + a.zweck"
                     [attr.data-testid]="'abschnitt-' + a.zweck">
              <h3 [id]="'abschnitt-' + a.zweck">{{ a.titel }}</h3>
              <p class="abschnitt-text">{{ a.erklaerung }}</p>
              <ng-container *ngFor="let b of liste_; trackBy: nachBereich">
                <section *ngIf="!b.zugeklappt" class="gruppe mat-elevation-z1" [attr.aria-labelledby]="'bereich-' + b.schluessel"
                         data-testid="bereich">
                  <ng-container *ngTemplateOutlet="bereichInhalt; context: { $implicit: b }"></ng-container>
                </section>
                <details *ngIf="b.zugeklappt" class="gruppe abgelaufen mat-elevation-z1" data-testid="bereich-zugeklappt">
                  <summary><span [id]="'bereich-' + b.schluessel">{{ b.titel }}</span> <span class="zaehler">{{ b.an }} von {{ b.gesamt }} an</span></summary>
                  <ng-container *ngTemplateOutlet="bereichInhalt; context: { $implicit: b }"></ng-container>
                </details>
              </ng-container>
            </section>
          </ng-container>
        </ng-container>
      </ng-container>
    </div>

    <div id="tafel-saisons" role="tabpanel" aria-labelledby="reiter-saisons" [hidden]="reiter !== 'saisons'">
      <ng-container *ngIf="reiter === 'saisons'">
        <app-saisons></app-saisons>
        <ng-container *ngFor="let e of einstellungenFuer('saisons')">
          <ng-container *ngTemplateOutlet="einstellungZeile; context: { $implicit: e }"></ng-container>
        </ng-container>
      </ng-container>
    </div>

    <ng-template #bereichInhalt let-b>
      <div class="gruppe-kopf" [class.ohne-titel]="b.zugeklappt">
        <h4 *ngIf="!b.zugeklappt" class="bereich-titel" [id]="'bereich-' + b.schluessel">{{ b.titel }}</h4>
        <ng-container *ngIf="b.gemeinsam.length > 0">
          <span class="zaehler" data-testid="bereich-zaehler" [id]="'bereich-stand-' + b.schluessel">{{ bereichText(b) }}</span>
          <div class="bereich-knoepfe" role="group" [attr.aria-labelledby]="'bereich-' + b.schluessel + ' bereich-stand-' + b.schluessel"
               data-testid="bereich-schalter">
            <button mat-stroked-button type="button" data-testid="bereich-an"
                    [disabled]="setzend !== null || !bereichEinschaltbar(b)" (click)="bereichAn(b)">Alle an</button>
            <button mat-stroked-button type="button" data-testid="bereich-aus"
                    [disabled]="setzend !== null || !bereichAusschaltbar(b)" (click)="bereichAus(b)">Alle aus</button>
          </div>
        </ng-container>
      </div>
      <ul *ngIf="b.einzeln.length > 0" class="zeilen" data-testid="einzeln">
        <ng-container *ngFor="let s of b.einzeln; trackBy: nachName">
          <ng-container *ngTemplateOutlet="zeile; context: { $implicit: s }"></ng-container>
        </ng-container>
      </ul>
      <details *ngIf="b.gemeinsam.length > 0" class="aufklapp" data-testid="bereich-schalter-liste"
               [open]="aufgeklappt.has(b.schluessel)" (toggle)="bereichKlappen(b, $event)">
        <summary>Einzeln ansehen ({{ b.gemeinsam.length }})</summary>
        <ul class="zeilen">
          <ng-container *ngFor="let s of b.gemeinsam; trackBy: nachName">
            <ng-container *ngTemplateOutlet="zeile; context: { $implicit: s }"></ng-container>
          </ng-container>
        </ul>
      </details>
      <details *ngIf="b.einstellungen.length > 0" class="aufklapp" data-testid="bereich-einstellungen">
        <summary>Einstellungen ({{ b.einstellungen.length }})</summary>
        <ng-container *ngFor="let e of b.einstellungen">
          <ng-container *ngTemplateOutlet="einstellungZeile; context: { $implicit: e }"></ng-container>
        </ng-container>
      </details>
    </ng-template>

    <ng-template #zeile let-s>
      <li class="schalter" data-testid="schalter">
        <div class="zeile">
          <h5>{{ titel(s) }}</h5>
          <div class="steuer">
            <span class="pille" [ngClass]="rechtOffenAn(s) ? 'pille-recht' : 'pille-' + status(s)" data-testid="status">{{ statusText(s) }}</span>
            <button
              mat-icon-button
              type="button"
              class="aufklappen"
              data-testid="aufklappen"
              [attr.aria-expanded]="offen.has(s.name)"
              [attr.aria-controls]="'details-' + s.name"
              [attr.aria-label]="'Details zu ' + titel(s)"
              (click)="umklappen(s)"
            >
              <mat-icon aria-hidden="true">{{ offen.has(s.name) ? 'expand_less' : 'expand_more' }}</mat-icon>
            </button>
            <mat-button-toggle-group
              #gruppe="matButtonToggleGroup"
              class="stufen"
              data-testid="stufen"
              hideSingleSelectionIndicator
              [value]="stufeVon(s)"
              [disabled]="setzend !== null"
              [attr.aria-label]="titel(s) + ', Stufe'"
              [attr.aria-describedby]="'zustand-' + s.name"
              (change)="stufeWaehlen(s, $event, gruppe)"
            >
              <mat-button-toggle *ngFor="let st of stufenFuer(s)" [value]="st" [attr.data-testid]="'stufe-' + st"
                                 [disabled]="st !== 'aus' && !s.obergrenze">{{ stufeText(st) }}</mat-button-toggle>
            </mat-button-toggle-group>
          </div>
        </div>
        <!-- Sichtbar, wenn aufgeklappt oder wenn der Admin-Wert an ist, aber nicht wirkt -->
        <p class="zustand" [id]="'zustand-' + s.name" [class.wirkt]="s.wirksam" [hidden]="!zustandSichtbar(s)" data-testid="zustand">
          {{ zustand(s) }}
        </p>
        <div class="details" [id]="'details-' + s.name" [hidden]="!offen.has(s.name)" data-testid="details">
          <p>{{ s.erklaerung }}</p>
          <p class="obergrenze" [class.aus]="!s.obergrenze">
            <mat-icon aria-hidden="true">{{ s.obergrenze ? 'check_circle' : 'block' }}</mat-icon>
            Server erlaubt: {{ s.obergrenze ? 'ja' : 'nein' }}
            <code>{{ s.umgebungsvariable }}</code>
          </p>
          <p *ngIf="!s.obergrenze" class="gesperrt" data-testid="gesperrt">
            Gesperrt: Erst wenn der Server ihn erlaubt, lässt er sich hier einschalten.
          </p>
          <p *ngIf="s.einzeln" class="kopplung" data-testid="eigener-schalter">
            <mat-icon aria-hidden="true">tune</mat-icon>
            <span>Eigener Schalter: Der Bereichsschalter setzt ihn nicht mit.</span>
          </p>
          <p *ngIf="kopplung(s) as k" class="kopplung">
            <mat-icon aria-hidden="true">link</mat-icon>
            <span data-testid="kopplung">{{ k }}</span>
          </p>
          <p *ngIf="s.dsfa_hinweis" class="dsfa" data-testid="dsfa-hinweis">
            <mat-icon aria-hidden="true">gavel</mat-icon>
            {{ s.dsfa_hinweis }}
          </p>
          <!-- Steht „Übungen einreichen“ für alle auf „an“, gehören danach die Stimmen aus „Das will ich“ gelöscht -->
          <button *ngIf="s.name === UEBUNG_EINREICHEN" mat-stroked-button type="button" data-testid="stimmen-loeschen"
                  [disabled]="setzend !== null" (click)="stimmenLoeschen()">Alle „Das will ich“-Stimmen löschen</button>
        </div>
      </li>
    </ng-template>

    <!-- Einstellung mit Textwert; ersetzt eine laufende Saison den Wert, ist er zugeklappt
         (Rundgang 2, 28.11.2026) -->
    <ng-template #einstellungZeile let-e>
      <div class="einstellung-block" data-testid="einstellung">
        <h4 [id]="'einstellung-titel-' + e.name">{{ einstellungTitel(e) }}</h4>
        <p *ngIf="e.hinweis" class="dsfa" data-testid="einstellung-hinweis">
          <mat-icon aria-hidden="true">info</mat-icon>
          {{ e.hinweis }}
        </p>
        <details *ngIf="e.ersetzt; else einstellungOffen" class="zugeklappt" data-testid="einstellung-zugeklappt">
          <summary>Gilt gerade nicht · ansehen oder ändern</summary>
          <ng-container *ngTemplateOutlet="einstellungInhalt; context: { $implicit: e }"></ng-container>
        </details>
        <ng-template #einstellungOffen>
          <ng-container *ngTemplateOutlet="einstellungInhalt; context: { $implicit: e }"></ng-container>
        </ng-template>
      </div>
    </ng-template>
    <ng-template #einstellungInhalt let-e>
      <p>{{ e.erklaerung }}</p>
      <form class="einstellung" (ngSubmit)="einstellungSpeichern(e)">
        <mat-form-field appearance="outline" subscriptSizing="dynamic">
          <mat-label>{{ einstellungTitel(e) }}</mat-label>
          <input matInput [name]="e.name" [(ngModel)]="entwuerfe[e.name]" [maxlength]="e.max_laenge" required />
          <mat-hint>Standard: {{ e.standard }} · höchstens {{ e.max_laenge }} Zeichen</mat-hint>
        </mat-form-field>
        <button mat-stroked-button type="submit" data-testid="einstellung-speichern"
                [disabled]="!einstellungGeaendert(e) || setzend !== null">Speichern</button>
      </form>
      <p class="zustand" role="status" data-testid="einstellung-stand">Gespeichert: {{ e.wert }}</p>
    </ng-template>
  `,
  styles: [`
    h2 { margin: 0 0 8px; }
    .hinweis { margin: 0 0 16px; }
    .laedt { display: flex; align-items: center; gap: 12px; margin: 16px 0; }
    .laedt.klein { margin: 0 0 8px; font-size: 0.875rem; color: var(--text-leise); }

    /* Reiter Schalter | Saisons */
    .reiter { display: flex; gap: 4px; margin: 0 0 12px; border-bottom: 1px solid var(--linie); }
    .reiter button {
      min-height: 44px; padding: 8px 16px; font: inherit; font-size: var(--schrift-text); color: var(--text);
      background: none; border: 0; border-bottom: 3px solid transparent; cursor: pointer;
    }
    .reiter button[aria-selected="true"] { border-bottom-color: var(--primaer-text); font-weight: 700; color: var(--akzent-schrift); }
    .reiter button:focus-visible, .aufklappen:focus-visible, summary:focus-visible { outline: 2px solid var(--primaer-text); outline-offset: 2px; }
    .aufklapp > summary, .abgelaufen > summary {
      min-height: 44px; display: flex; align-items: center; gap: 12px; padding: 4px 16px; cursor: pointer;
      color: var(--akzent-schrift); font-weight: 600; border-top: 1px solid var(--linie);
    }
    .aufklapp > summary::before, .abgelaufen > summary::before { content: '▸'; width: 1em; }
    .aufklapp[open] > summary::before, .abgelaufen[open] > summary::before { content: '▾'; }
    .abgelaufen > summary { border-top: 0; font-size: 17px; font-weight: 700; background: var(--karte-kommentar); }
    .bereich-knoepfe { display: flex; gap: 8px; margin-left: auto; }
    .gruppe-kopf.ohne-titel { background: none; }
    .gruppe-kopf.ohne-titel .zaehler { margin-left: 0; }
    .einstellung-block { padding: 8px 0; border-top: 1px solid var(--linie); }
    .einstellung-block h4 { margin: 4px 16px; font-size: var(--schrift-text); font-weight: 600; }
    .einstellung-block p { margin: 4px 16px; }

    /* Je Gruppe eine Karte, Kopf als Band in Klee-zart wie die übrigen Admin-Karten (Admin-Design 21.11.) */
    .gruppe, .karte { overflow: hidden; margin-bottom: 16px; overflow-wrap: anywhere; background: var(--flaeche); }
    .gruppe-kopf h3, .gruppe-kopf h4 { margin: 0; font: inherit; }
    .abschnitt > h3 { margin: 8px 0 4px; }
    .abschnitt-text { margin: 0 0 12px; color: var(--text-leise); }
    .gruppe-kopf {
      display: flex; align-items: center; justify-content: space-between; gap: 4px 12px; flex-wrap: wrap;
      margin: 0; padding: 10px 16px; background: var(--karte-kommentar);
      font-family: inherit; font-size: 17px; font-weight: 700; color: var(--akzent-schrift);
    }
    .zaehler { font-size: 0.875rem; font-weight: 500; color: var(--text); }
    .zeilen { list-style: none; margin: 0; padding: 0; }
    .schalter { padding: 4px 8px 4px 16px; border-top: 1px solid var(--linie); }
    .schalter:first-child { border-top: 0; }
    .zeile { display: flex; align-items: center; flex-wrap: wrap; gap: 4px 8px; min-height: 48px; }
    /* Name links, Pille, Aufklappen und Umschalter rechts; schmal rutschen sie in eine zweite Zeile */
    .zeile h5 { flex: 1 1 180px; margin: 0; font-size: var(--schrift-text); font-weight: 600; }
    /* Am Handy rutschen die Stufen unter Pille und Aufklappen, sonst wären „50/50“ und „an“ abgeschnitten */
    .steuer { display: flex; align-items: center; justify-content: flex-end; flex-wrap: wrap; gap: 4px; min-width: 0; margin-left: auto; }
    .steuer .pille { margin-right: 4px; }
    .pille {
      display: inline-block; padding: 2px 10px; border-radius: 12px; border: 1px solid transparent;
      font-size: var(--schrift-meta); line-height: 1.4; color: var(--text); white-space: nowrap;
    }
    .pille-an { background: var(--primaer-tint); border-color: var(--primaer-text); font-weight: 600; }
    .pille-intern, .pille-haelfte { background: var(--info-tint); border-color: var(--primaer-text); font-weight: 600; }
    .stufen { font-size: var(--schrift-meta); }
    .stufen mat-button-toggle { min-width: 44px; }
    .intern-text { margin: 8px 16px; }
    .intern-zeile { display: flex; align-items: center; justify-content: space-between; gap: 8px; flex-wrap: wrap;
      padding: 4px 8px 4px 16px; border-top: 1px solid var(--linie); }
    .intern-zeile code { font-size: var(--schrift-meta); color: var(--text-leise); }
    .pille-frei { background: var(--info-tint); border-color: var(--info-rand); }
    .pille-recht { background: var(--hinweis-tint); border-color: var(--hinweis-rand); }
    .pille-gesperrt { background: var(--mulde); border-color: var(--feldrand); color: var(--text-leise); }
    .schalter p { margin: 4px 0; }
    .details { padding: 0 0 8px; }
    .zustand { font-weight: 500; color: var(--text-leise); }
    .zustand.wirkt { color: inherit; }
    .obergrenze, .dsfa, .kopplung { display: flex; align-items: center; gap: 6px; flex-wrap: wrap; }
    .kopplung { flex-wrap: nowrap; align-items: flex-start; }
    .kopplung mat-icon { flex-shrink: 0; }
    .obergrenze code { font-size: var(--schrift-meta); color: var(--text-leise); }
    .obergrenze.aus, .gesperrt { color: var(--text-leise); }
    .dsfa {
      align-items: flex-start; flex-wrap: nowrap; margin-top: 8px; padding: 8px 12px;
      font-size: 0.875rem; background: var(--hinweis-tint); color: var(--text); border-radius: var(--border-radius-medium);
    }
    .dsfa mat-icon { flex-shrink: 0; font-size: 20px; width: 20px; height: 20px; color: var(--hinweis-text); }

    .karte { padding: 0 0 12px; }
    .karte p { margin: 4px 16px; }
    .kopf {
      display: flex; align-items: center; justify-content: space-between; gap: 12px; flex-wrap: wrap;
      min-height: 48px; margin-bottom: 8px; padding: 4px 8px 4px 16px; background: var(--karte-kommentar);
    }
    .kopf h3 { margin: 0; font-family: inherit; font-size: 17px; font-weight: 700; color: var(--akzent-schrift); }
    .einstellung { display: flex; flex-wrap: wrap; align-items: baseline; gap: 12px; margin: 8px 16px 4px; }
    .einstellung mat-form-field { flex: 1 1 220px; max-width: 320px; }
    .zugeklappt { margin: 4px 16px; }
    .zugeklappt summary { min-height: 24px; padding: 4px 0; cursor: pointer; color: var(--akzent-schrift); font-weight: 500; }
    .zugeklappt > p { margin: 4px 0; }
    .zugeklappt .einstellung { margin: 8px 0 4px; }
  `],
})
export class SchalterComponent implements OnInit {
  protected readonly UEBUNG_EINREICHEN = UEBUNG_EINREICHEN_SCHALTER;
  /** null: noch nie geladen. */
  liste: Schalter[] | null = null;
  fehler = false;
  /** Name des Schalters, der gerade gesetzt wird. */
  setzend: string | null = null;
  einstellungen: Einstellung[] = [];
  /** intern-Liste vom Server; Admins sind ohne Eintrag intern. */
  intern: InternEintrag[] = [];
  /** Eingabe für eine neue Kennung der intern-Liste. */
  neueKennung = '';
  /** Widerspruchsliste vom Server (Art. 21); fehlt bei älteren Servern. */
  widerspruch: WiderspruchEintrag[] = [];
  /** Eingaben für einen neuen Widerspruch: Kennung und Tag des Eingangs (leer: heute). */
  widerspruchKennung = '';
  widerspruchTag = '';
  readonly kurzeKennung = kurzeKennung;
  /** Eingaben je Einstellung; Nachladen überschreibt nur, was niemand geändert hat. */
  entwuerfe: Record<string, string> = {};
  reiter: Reiter = 'schalter';
  /** Namen der aufgeklappten Schalter; bleibt beim Nachladen erhalten. */
  readonly offen = new Set<string>();
  /** Bereiche, deren Schalterliste aufgeklappt ist; bleibt beim Nachladen erhalten. */
  readonly aufgeklappt = new Set<string>();

  private readonly destroyRef = inject(DestroyRef);
  private readonly moderation = inject(ModerationService);
  private readonly wuensche = inject(UebungWunschService);
  private readonly snackBar = inject(MatSnackBar);
  private readonly dialog = inject(MatDialog);

  ngOnInit(): void {
    const folgen = {
      next: (daten: SchalterListe) => this.uebernehmen(daten),
      error: () => (this.fehler = true),
    };
    this.moderation.getSchalter().subscribe(folgen);
    selbstNachladen(() => this.moderation.getSchalter(true), this.destroyRef, folgen, { aufhoerenBei: ohneRechte });
  }

  titel(s: Schalter): string {
    return s.titel || s.name;
  }

  /**
   * Status für die Pille: wirksam → an; sonst wartet ein Schalter mit offenem
   * rechtlichen Hinweis auf Recht (auch wenn der Server ihn noch sperrt, das ist meist der
   * Grund); sonst gesperrt, wenn der Server ihn nicht erlaubt; sonst frei einschaltbar.
   */
  status(s: Schalter): SchalterStatus {
    if (s.wirksam) {
      return 'an';
    }
    const stufe = this.stufeVon(s);
    if ((stufe === 'intern' || stufe === 'haelfte') && s.obergrenze) {
      return stufe;
    }
    if (s.wartet_auf_recht) {
      return 'recht';
    }
    return s.obergrenze ? 'frei' : 'gesperrt';
  }

  /** Wirkt ein Schalter, dessen Recht noch offen ist, sagt die Pille das dazu. */
  rechtOffenAn(s: Schalter): boolean {
    return s.wirksam && s.wartet_auf_recht;
  }

  statusText(s: Schalter): string {
    return this.rechtOffenAn(s) ? 'an, Recht offen' : STATUS_TEXT[this.status(s)];
  }

  readonly abschnitte = ABSCHNITTE;

  /**
   * Bereiche eines Abschnitts in der Reihenfolge des Servers. Die Einstellungen stehen bei den
   * Optionen: Auch sie bleiben.
   */
  bereiche(zweck: Abschnitt['zweck']): SchalterBereich[] {
    const bereiche: SchalterBereich[] = [];
    const holen = (name: string): SchalterBereich => {
      let b = bereiche.find((x) => x.name === name);
      if (!b) {
        b = {
          name, schluessel: zweck === 'option' ? name : `${name}-neu`, titel: BEREICH_NAME[name] ?? name, gemeinsam: [], einzeln: [], einstellungen: [],
          an: 0, gesamt: 0, zugeklappt: ZUGEKLAPPT.has(name),
        };
        bereiche.push(b);
      }
      return b;
    };
    for (const s of (this.liste ?? []).filter((x) => (x.zweck ?? 'option') === zweck)) {
      const b = holen(s.gruppe || OHNE_GRUPPE);
      (s.einzeln ? b.einzeln : b.gemeinsam).push(s);
      b.gesamt++;
      if (s.wirksam) {
        b.an++;
      }
    }
    for (const e of zweck === 'option' ? this.einstellungen : []) {
      const name = EINSTELLUNG_BEREICH[e.name] ?? OHNE_GRUPPE;
      if (name !== 'saisons') {
        holen(name).einstellungen.push(e);
      }
    }
    return bereiche;
  }

  einstellungenFuer(bereich: string): Einstellung[] {
    return this.einstellungen.filter((e) => EINSTELLUNG_BEREICH[e.name] === bereich);
  }

  nachBereich(_: number, b: SchalterBereich): string {
    return b.name;
  }

  /** Schalter, die „Alle an“ einschaltet: aus und vom Server erlaubt. */
  gehenAn(b: SchalterBereich): Schalter[] {
    return b.gemeinsam.filter((s) => !s.admin_wert && s.obergrenze);
  }

  bereichEinschaltbar(b: SchalterBereich): boolean {
    return this.gehenAn(b).length > 0;
  }

  /** Ausschalten geht, sobald einer nicht aus ist (auch intern oder 50/50), auch ohne Obergrenze. */
  bereichAusschaltbar(b: SchalterBereich): boolean {
    return b.gemeinsam.some((s) => this.stufeVon(s) !== 'aus');
  }

  /** Stand des Bereichsschalters: Stufen der Schalter, die er setzt (intern und 50/50 eigens genannt). */
  bereichText(b: SchalterBereich): string {
    const an = b.gemeinsam.filter((s) => this.stufeVon(s) === 'an').length;
    const teil = b.gemeinsam.filter((s) => this.stufeVon(s) === 'intern' || this.stufeVon(s) === 'haelfte').length;
    const zusatz = teil > 0 ? ` · ${teil} auf intern oder 50/50` : '';
    if (an === 0) {
      return teil > 0 ? `keiner für alle an${zusatz}` : 'alle aus';
    }
    return (an === b.gemeinsam.length ? 'alle an' : `${an} von ${b.gemeinsam.length} an`) + zusatz;
  }

  /** Schalter auf intern oder 50/50, die der Bereichsschalter mitsetzt. */
  private aufTeil(b: SchalterBereich): Schalter[] {
    return b.gemeinsam.filter((s) => this.stufeVon(s) === 'intern' || this.stufeVon(s) === 'haelfte');
  }

  bereichKlappen(b: SchalterBereich, ereignis: Event): void {
    if ((ereignis.target as HTMLDetailsElement).open) {
      this.aufgeklappt.add(b.schluessel);
    } else {
      this.aufgeklappt.delete(b.schluessel);
    }
  }

  /**
   * „Alle an“: Ist der Bereich teils an, erst nachfragen und nennen, was angeht, damit
   * bewusst ausgeschaltete Schalter nicht unbemerkt mit angehen (Sebastian 09.12.2026).
   */
  bereichAn(b: SchalterBereich): void {
    const gehenAn = this.gehenAn(b);
    if (gehenAn.length === 0) {
      return;
    }
    if (!this.bereichAusschaltbar(b)) {
      this.bereichSetzen(b, true);
      return;
    }
    const teil = this.aufTeil(b).filter((s) => gehenAn.includes(s));
    const vonTeil = teil.length > 0 ? ` Davon stehen auf intern oder 50/50 und gelten danach für alle: ${teil.map((s) => this.titel(s)).join(', ')}.` : '';
    this.dialog
      .open(BestaetigungsDialogComponent, {
        data: {
          titel: `${b.titel}: alle an?`,
          text: `Dadurch gehen an: ${gehenAn.map((s) => this.titel(s)).join(', ')}.${vonTeil}`,
          ja: 'Einschalten',
          nein: 'Abbrechen',
        } satisfies BestaetigungsDialogDaten,
        autoFocus: 'dialog',
      })
      .afterClosed()
      .pipe(filter((ja) => ja === true))
      .subscribe(() => this.bereichSetzen(b, true));
  }

  /** „Alle aus“: Stehen Schalter auf intern oder 50/50, erst nachfragen und sie nennen. */
  bereichAus(b: SchalterBereich): void {
    const teil = this.aufTeil(b);
    if (teil.length === 0) {
      this.bereichSetzen(b, false);
      return;
    }
    this.dialog
      .open(BestaetigungsDialogComponent, {
        data: {
          titel: `${b.titel}: alle aus?`,
          text: `Auch intern oder 50/50 gehen aus: ${teil.map((s) => this.titel(s)).join(', ')}.`,
          ja: 'Ausschalten',
          nein: 'Abbrechen',
        } satisfies BestaetigungsDialogDaten,
        autoFocus: 'dialog',
      })
      .afterClosed()
      .pipe(filter((ja) => ja === true))
      .subscribe(() => this.bereichSetzen(b, false));
  }

  bereichSetzen(b: SchalterBereich, an: boolean): void {
    if (this.setzend !== null) {
      return;
    }
    const vorher = new Map((this.liste ?? []).map((s) => [s.name, this.stufeVon(s)]));
    this.setzend = b.name;
    this.moderation.bereichSetzen(b.name, an).subscribe({
      next: (daten) => {
        this.setzend = null;
        this.uebernehmen(daten);
        const geaendert = daten.schalter.filter((s) => vorher.has(s.name) && vorher.get(s.name) !== this.stufeVon(s)).length;
        const text =
          geaendert === 0
            ? `${b.titel}: nichts geändert.`
            : `${b.titel}: ${geaendert} Schalter ${an ? 'ein' : 'aus'}geschaltet.`;
        this.snackBar.open(text, 'OK', { duration: 4000 });
      },
      error: () => {
        this.setzend = null;
        this.snackBar.open('Bereich nicht gesetzt, bitte gleich noch einmal versuchen.', 'OK', { duration: 6000 });
        // Der Server kann teilweise gesetzt haben: gleich den Stand holen
        this.moderation.getSchalter(true).subscribe({ next: (daten) => this.uebernehmen(daten), error: () => undefined });
      },
    });
  }

  /** Pfeiltasten, Pos1 und Ende wechseln den Reiter (WAI-ARIA Tabs). */
  reiterTaste(ereignis: KeyboardEvent): void {
    const ziele: Record<string, Reiter> = {
      ArrowLeft: this.reiter === 'schalter' ? 'saisons' : 'schalter',
      ArrowRight: this.reiter === 'schalter' ? 'saisons' : 'schalter',
      Home: 'schalter',
      End: 'saisons',
    };
    if (!(ereignis.key in ziele)) {
      return;
    }
    ereignis.preventDefault();
    this.reiter = ziele[ereignis.key];
    const ziel = (ereignis.currentTarget as HTMLElement)?.parentElement?.querySelector<HTMLElement>(`#reiter-${this.reiter}`);
    ziel?.focus();
  }

  nachName(_: number, s: Schalter): string {
    return s.name;
  }

  /**
   * Zustandszeile: aufgeklappt, oder zugeklappt, wenn der Admin-Wert an ist und nicht wirkt
   * oder der Schalter auf intern oder 50/50 steht (wirkt nur für einen Teil).
   */
  zustandSichtbar(s: Schalter): boolean {
    const teil = this.stufeVon(s) === 'intern' || this.stufeVon(s) === 'haelfte';
    return this.offen.has(s.name) || (s.admin_wert && !s.wirksam) || teil;
  }

  /** Die Stufe; ältere Server ohne Stufe: aus dem Admin-Wert. */
  stufeVon(s: Schalter): Stufe {
    return s.stufe ?? (s.admin_wert ? 'an' : 'aus');
  }

  /** Wählbare Stufen: alle vier, nicht gestaffelte (oder ältere Server) nur aus und an. */
  stufenFuer(s: Schalter): readonly Stufe[] {
    return s.gestaffelt ? STUFEN : NUR_AUS_AN;
  }

  stufeText(stufe: Stufe): string {
    return STUFE_TEXT[stufe];
  }

  nachKennung(_: number, e: InternEintrag): string {
    return e.kennung;
  }

  nachWiderspruch(_: number, e: WiderspruchEintrag): string {
    return e.kennung;
  }

  /** Heute als JJJJ-MM-TT (lokale Zeit), Obergrenze für den Tag des Eingangs. */
  heute(): string {
    const d = new Date();
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  }

  umklappen(s: Schalter): void {
    if (this.offen.has(s.name)) {
      this.offen.delete(s.name);
    } else {
      this.offen.add(s.name);
    }
  }

  /**
   * Admin-Wert und Wirkung in einer Zeile, damit ein eingeschalteter Umschalter neben
   * „aus“ nicht widersprüchlich aussieht: Der Umschalter zeigt den Admin-Wert, die Zeile
   * sagt, ob und warum er nicht wirkt.
   */
  zustand(s: Schalter): string {
    const stufe = this.stufeVon(s);
    if (stufe === 'intern' || stufe === 'haelfte') {
      const fuer =
        stufe === 'intern'
          ? 'wirkt für Admins und die intern-Liste'
          : 'wirkt intern und für die Hälfte der angemeldeten Konten, Abgemeldete sehen den alten Stand';
      return s.obergrenze ? `Stufe: ${STUFE_TEXT[stufe]} · ${fuer}` : `Stufe: ${STUFE_TEXT[stufe]} · wirksam: aus (Server erlaubt nicht)`;
    }
    const admin = `Admin: ${s.admin_wert ? 'an' : 'aus'}`;
    if (s.wirksam) {
      return `${admin} · wirksam: an`;
    }
    if (s.admin_wert && !s.obergrenze) {
      return `${admin} · wirksam: aus (Server erlaubt nicht)`;
    }
    if (s.admin_wert) {
      const voraus = s.voraussetzung ? this.schalter(s.voraussetzung) : undefined;
      if (voraus && !voraus.wirksam) {
        return `${admin} · wirksam: aus, weil ${this.titel(voraus)} aus`;
      }
    }
    return `${admin} · wirksam: aus`;
  }

  /** Mit welchen Schaltern dieser zusammenhängt, für die Details; null ohne Kopplung. */
  kopplung(s: Schalter): string | null {
    if (!s.voraussetzung) {
      return null;
    }
    const voraus = this.schalter(s.voraussetzung);
    return `Wirkt nur zusammen mit: ${voraus ? this.titel(voraus) : s.voraussetzung}.`;
  }

  private schalter(name: string): Schalter | undefined {
    return this.liste?.find((v) => v.name === name);
  }

  /**
   * Stufe setzen. Aus und an gehen über den bisherigen Weg (PUT /{name}, auch für ältere
   * Server), intern und 50/50 über PUT /{name}/stufe.
   */
  stufeWaehlen(s: Schalter, ereignis: MatButtonToggleChange, gruppe: MatButtonToggleGroup): void {
    const stufe = ereignis.value as Stufe;
    this.setzend = s.name;
    const anfrage =
      stufe === 'an' || stufe === 'aus'
        ? this.moderation.schalterSetzen(s.name, stufe === 'an')
        : this.moderation.stufeSetzen(s.name, stufe);
    anfrage.subscribe({
      next: (daten) => {
        this.setzend = null;
        this.uebernehmen(daten);
      },
      error: (fehler: { status?: number; error?: { detail?: string } }) => {
        this.setzend = null;
        // Auswahl auf den Stand des Servers zurück
        gruppe.value = this.stufeVon(s);
        const text =
          fehler?.status === 409 && fehler.error?.detail
            ? fehler.error.detail
            : 'Schalter nicht gesetzt, bitte gleich noch einmal versuchen.';
        this.snackBar.open(text, 'OK', { duration: 6000 });
      },
    });
  }

  /** Alle „Das will ich“-Stimmen löschen, erst nach Rückfrage. */
  stimmenLoeschen(): void {
    if (this.setzend !== null) {
      return;
    }
    this.dialog
      .open(BestaetigungsDialogComponent, {
        data: {
          titel: 'Alle Stimmen löschen?',
          text: 'Alle Stimmen aus „Das will ich“ werden gelöscht. Das lässt sich nicht rückgängig machen.',
          ja: 'Löschen',
          nein: 'Abbrechen',
        } satisfies BestaetigungsDialogDaten,
        autoFocus: 'dialog',
      })
      .afterClosed()
      .pipe(filter((ja) => ja === true))
      .subscribe(() => this.stimmenLoeschenBestaetigt());
  }

  private stimmenLoeschenBestaetigt(): void {
    this.setzend = UEBUNG_EINREICHEN_SCHALTER;
    this.wuensche.alleLoeschen().subscribe({
      next: ({ geloescht }) => {
        this.setzend = null;
        this.snackBar.open(geloescht === 1 ? '1 Stimme gelöscht.' : `${geloescht} Stimmen gelöscht.`, 'OK', { duration: 6000 });
      },
      error: () => {
        this.setzend = null;
        this.snackBar.open('Nicht gelöscht, bitte gleich noch einmal versuchen.', 'OK', { duration: 6000 });
      },
    });
  }

  internEintragen(): void {
    const kennung = this.neueKennung.trim();
    if (!kennung || this.setzend !== null) {
      return;
    }
    this.setzend = 'intern';
    this.moderation.internEintragen(kennung).subscribe({
      next: (daten) => {
        this.setzend = null;
        this.neueKennung = '';
        this.uebernehmen(daten);
        this.snackBar.open('Auf der intern-Liste.', 'OK', { duration: 4000 });
      },
      error: (fehler: { status?: number }) => {
        this.setzend = null;
        const text = fehler?.status === 422 ? 'Das ist keine Kennung.' : 'Nicht eingetragen, bitte gleich noch einmal versuchen.';
        this.snackBar.open(text, 'OK', { duration: 6000 });
      },
    });
  }

  internAustragen(e: InternEintrag): void {
    if (this.setzend !== null) {
      return;
    }
    this.setzend = 'intern';
    this.moderation.internAustragen(e.kennung).subscribe({
      next: (daten) => {
        this.setzend = null;
        this.uebernehmen(daten);
      },
      error: () => {
        this.setzend = null;
        this.snackBar.open('Nicht ausgetragen, bitte gleich noch einmal versuchen.', 'OK', { duration: 6000 });
      },
    });
  }

  widerspruchEintragen(): void {
    const kennung = this.widerspruchKennung.trim();
    if (!kennung || this.setzend !== null) {
      return;
    }
    this.setzend = 'widerspruch';
    this.moderation.widerspruchEintragen(kennung, this.widerspruchTag || null).subscribe({
      next: (daten) => {
        this.setzend = null;
        this.widerspruchKennung = '';
        this.widerspruchTag = '';
        this.uebernehmen(daten);
        this.snackBar.open('Widerspruch eingetragen.', 'OK', { duration: 4000 });
      },
      error: (fehler: { status?: number }) => {
        this.setzend = null;
        const text =
          fehler?.status === 422
            ? 'Keine Kennung, oder der Tag liegt in der Zukunft.'
            : 'Nicht eingetragen, bitte gleich noch einmal versuchen.';
        this.snackBar.open(text, 'OK', { duration: 6000 });
      },
    });
  }

  widerspruchAustragen(e: WiderspruchEintrag): void {
    if (this.setzend !== null) {
      return;
    }
    this.setzend = 'widerspruch';
    this.moderation.widerspruchAustragen(e.kennung).subscribe({
      next: (daten) => {
        this.setzend = null;
        this.uebernehmen(daten);
      },
      error: () => {
        this.setzend = null;
        this.snackBar.open('Nicht ausgetragen, bitte gleich noch einmal versuchen.', 'OK', { duration: 6000 });
      },
    });
  }

  einstellungTitel(e: Einstellung): string {
    return EINSTELLUNG_TITEL[e.name] ?? e.name;
  }

  einstellungGeaendert(e: Einstellung): boolean {
    const entwurf = (this.entwuerfe[e.name] ?? '').trim();
    return entwurf.length > 0 && entwurf !== e.wert;
  }

  einstellungSpeichern(e: Einstellung): void {
    if (!this.einstellungGeaendert(e) || this.setzend !== null) {
      return;
    }
    this.setzend = e.name;
    this.moderation.einstellungSetzen(e.name, this.entwuerfe[e.name].trim()).subscribe({
      next: (daten) => {
        this.setzend = null;
        // Der gespeicherte Wert gilt, auch wenn der Server ihn bereinigt hat
        delete this.entwuerfe[e.name];
        this.uebernehmen(daten);
        this.snackBar.open(`${this.einstellungTitel(e)} gespeichert.`, 'OK', { duration: 4000 });
      },
      error: (fehler: { status?: number }) => {
        this.setzend = null;
        const text =
          fehler?.status === 422
            ? `Ungültiger Wert: nicht leer, höchstens ${e.max_laenge} Zeichen, keine Steuerzeichen.`
            : 'Einstellung nicht gespeichert, bitte gleich noch einmal versuchen.';
        this.snackBar.open(text, 'OK', { duration: 6000 });
      },
    });
  }

  private uebernehmen(daten: SchalterListe): void {
    this.liste = daten.schalter;
    this.intern = daten.intern ?? [];
    this.widerspruch = daten.widerspruch ?? [];
    const neu = daten.einstellungen ?? [];
    for (const e of neu) {
      const alt = this.einstellungen.find((a) => a.name === e.name);
      const unveraendert = this.entwuerfe[e.name] === undefined || this.entwuerfe[e.name] === alt?.wert;
      if (unveraendert) {
        this.entwuerfe[e.name] = e.wert;
      }
    }
    this.einstellungen = neu;
    this.fehler = false;
  }
}
