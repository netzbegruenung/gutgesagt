import { Component, DestroyRef, OnInit, inject } from '@angular/core';
import { CommonModule } from '@angular/common';
import { Subject } from 'rxjs';
import { MatButtonModule } from '@angular/material/button';
import { MatCardModule } from '@angular/material/card';
import { MatIconModule } from '@angular/material/icon';
import { MatProgressSpinnerModule } from '@angular/material/progress-spinner';
import { MatSnackBar, MatSnackBarModule } from '@angular/material/snack-bar';
import { ohneRechte, selbstNachladen } from '../../shared/selbst-nachladen';
import { NachladeHinweisComponent } from '../../shared/components/nachlade-hinweis/nachlade-hinweis.component';
import {
  AuffaelligeHerkunft,
  HERKUNFT_GRUPPEN,
  HerkunftGruppe,
  HerkunftPruefenService,
  HerkunftPruefenStand,
} from './herkunft-pruefen.service';

/** Symbol und Wort je Ergebnis: nie nur Farbe oder nur Symbol. */
const ART: Record<string, { icon: string; wort: string }> = {
  tot: { icon: 'link_off', wort: 'Nicht gefunden' },
  umgezogen: { icon: 'east', wort: 'Umgezogen' },
  fehler: { icon: 'error_outline', wort: 'Fehler beim Abruf' },
  nicht_erreichbar: { icon: 'cloud_off', wort: 'Nicht erreichbar' },
  zeitueberschreitung: { icon: 'schedule', wort: 'Keine Antwort in der Zeit' },
  robots: { icon: 'shield', wort: 'Nicht geprüft: robots.txt erlaubt es nicht' },
  ausgelassen: { icon: 'schedule', wort: 'Nicht geprüft: Server bremst oder antwortet nicht' },
  gesperrt: { icon: 'block', wort: 'Nicht geprüft: Adresse nicht erlaubt' },
};

/** Je Gruppe Titel, Erklärung, Symbol und ob sie offen steht; echte Fälle offen, Fehlalarme zugeklappt. */
export const GRUPPE: Record<HerkunftGruppe, { titel: string; erklaerung: string; icon: string; offen: boolean }> = {
  kaputt: {
    titel: 'Nicht erreichbar oder Fehler',
    erklaerung: 'Nicht gefunden (404, 410), Serverfehler, keine Antwort: Diese Links sollte jemand ansehen.',
    icon: 'link_off',
    offen: true,
  },
  umgezogen: {
    titel: 'Umgezogen',
    erklaerung: 'Leitet auf eine andere Seite weiter: prüfen, ob das Ziel noch passt.',
    icon: 'east',
    offen: true,
  },
  harmlos: {
    titel: 'Harmlos umgezogen',
    erklaerung: 'Nur die Schreibweise geändert (Groß-/Kleinschreibung, Schrägstrich, http zu https) oder ein DOI, der zum Verlag führt.',
    icon: 'check',
    offen: false,
  },
  nicht_pruefbar: {
    titel: 'Nicht prüfbar (Schutz/Drossel)',
    erklaerung: 'Der Server lässt die Prüfung nicht zu: Bot-Schutz (HTTP 400), Drosselung (429) oder robots.txt. Im Browser geht der Link meist.',
    icon: 'shield',
    offen: false,
  },
};

const DATUM = new Intl.DateTimeFormat('de-DE', { day: 'numeric', month: 'numeric', year: 'numeric' });
const ZEIT = new Intl.DateTimeFormat('de-DE', { day: 'numeric', month: 'numeric', hour: '2-digit', minute: '2-digit' });

/**
 * Herkunft prüfen (#759) auf der Admin-Seite „Links“ (/admin/links): tote oder umgezogene Links
 * unter „Herkunft“, nachts geprüft, eingeordnet in Gruppen (echte Fälle offen, Fehlalarme
 * zugeklappt, oben die Zahlen je Gruppe). Ist der Not-Aus gezogen, sagt die Seite das.
 * Lädt selbst nach; nach „Jetzt prüfen“ sofort und dann im Takt, bis der Lauf fertig ist.
 */
@Component({
  selector: 'app-herkunft-pruefen',
  standalone: true,
  imports: [CommonModule, MatButtonModule, MatCardModule, MatIconModule, MatProgressSpinnerModule, MatSnackBarModule, NachladeHinweisComponent],
  template: `
    <app-nachlade-hinweis [fehler]="fehler" [geladen]="!!stand" was="Links"></app-nachlade-hinweis>
    <p *ngIf="stand && !stand.aktiv" class="hinweis aus" data-testid="herkunft-aus">
      Herkunft prüfen ist auf diesem Server abgeschaltet (Not-Aus).
    </p>
    <mat-card *ngIf="stand?.aktiv" class="herkunft-pruefen" data-testid="herkunft-pruefen">
      <mat-card-header>
        <!-- Seitentitel der eigenen Seite /admin/links: Überschrift für Screenreader -->
        <mat-card-title role="heading" aria-level="2">
          <mat-icon aria-hidden="true">link_off</mat-icon>
          Links unter „Herkunft“
        </mat-card-title>
        <mat-card-subtitle>
          Nachts geprüft: Links, die nicht mehr gehen oder umgezogen sind. An den Beiträgen ändert sich dadurch nichts.
        </mat-card-subtitle>
      </mat-card-header>
      <mat-card-content>
        <div class="kopfzeile">
          <p class="zusammenfassung" data-testid="zusammenfassung">{{ zusammenfassung(stand!) }}</p>
          <button mat-stroked-button type="button" (click)="anstossen()" [disabled]="stand!.laeuft || startet">
            <mat-icon aria-hidden="true">refresh</mat-icon>
            Jetzt prüfen
          </button>
        </div>
        <p *ngIf="stand!.laeuft" class="laeuft" role="status">
          <mat-spinner diameter="16" aria-hidden="true"></mat-spinner>
          Prüfung läuft, die Liste füllt sich von selbst …
        </p>

        <ul *ngIf="stand!.auffaellig_gesamt" class="zahlen" data-testid="gruppen-zahlen">
          <li *ngFor="let g of gruppen" [class]="'zahl-' + g">
            <mat-icon aria-hidden="true">{{ GRUPPE[g].icon }}</mat-icon>
            <span><strong>{{ anzahl(g) }}</strong> {{ GRUPPE[g].titel }}</span>
          </li>
        </ul>
        <p *ngIf="stand!.auffaellig_gesamt > stand!.auffaellig.length" class="hinweis">
          Gezeigt werden {{ stand!.auffaellig.length }}: echte Fälle zuerst, darin die, die am längsten auffallen.
        </p>

        <ng-container *ngIf="stand!.auffaellig.length; else alleGut">
          <ng-container *ngFor="let g of gruppen">
            <ng-container *ngIf="liste(g) as eintraege">
              <!-- Echte Fälle offen, Fehlalarme zugeklappt (Ausdruck 01.12.: 153 auffällig, viele Fehlalarme) -->
              <section *ngIf="GRUPPE[g].offen && eintraege.length" class="gruppe" [attr.data-testid]="'gruppe-' + g">
                <h3>{{ GRUPPE[g].titel }} ({{ anzahl(g) }})</h3>
                <p class="erklaerung">{{ GRUPPE[g].erklaerung }}{{ gekuerzt(g) }}</p>
                <ng-container *ngTemplateOutlet="liste_; context: { $implicit: eintraege }"></ng-container>
              </section>
              <details *ngIf="!GRUPPE[g].offen && eintraege.length" class="gruppe" [attr.data-testid]="'gruppe-' + g">
                <summary>{{ GRUPPE[g].titel }} ({{ anzahl(g) }})</summary>
                <p class="erklaerung">{{ GRUPPE[g].erklaerung }}{{ gekuerzt(g) }}</p>
                <ng-container *ngTemplateOutlet="liste_; context: { $implicit: eintraege }"></ng-container>
              </details>
            </ng-container>
          </ng-container>
        </ng-container>

        <ng-template #liste_ let-eintraege>
          <ul class="liste">
            <li *ngFor="let h of eintraege; trackBy: kennung" [class]="'eintrag ' + h.ergebnis" data-testid="auffaellig">
              <p class="art">
                <mat-icon aria-hidden="true">{{ art(h).icon }}</mat-icon>
                <span>{{ artText(h) }}</span>
              </p>
              <a class="adresse" [href]="h.adresse" target="_blank" rel="noopener noreferrer nofollow">{{ h.adresse }}</a>
              <p *ngIf="h.ziel" class="ziel">
                <mat-icon aria-hidden="true">subdirectory_arrow_right</mat-icon>
                <span *ngIf="zielVerlinken(h); else zielText">Jetzt: <a [href]="h.ziel" target="_blank" rel="noopener noreferrer nofollow">{{ h.ziel }}</a></span>
                <ng-template #zielText><span>Leitet weiter auf: <span class="ziel-text">{{ h.ziel }}</span></span></ng-template>
              </p>
              <p *ngIf="h.auffaellig_seit" class="seit">Auffällig seit {{ datum(h.auffaellig_seit) }}</p>
            </li>
          </ul>
        </ng-template>
        <ng-template #alleGut>
          <p *ngIf="stand!.geprueft" class="hinweis">
            <mat-icon aria-hidden="true">check_circle</mat-icon>
            Alle geprüften Links gehen.
          </p>
        </ng-template>
      </mat-card-content>
    </mat-card>
  `,
  styles: [`
    .herkunft-pruefen { margin-top: 24px; }
    .kopfzeile { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 8px 16px; }
    .zusammenfassung { margin: 0; }
    .laeuft, .hinweis { display: flex; align-items: center; gap: 8px; margin: 12px 0 0; color: var(--text-leise); }
    .hinweis mat-icon { color: var(--akzent-schrift); }
    .zahlen { list-style: none; display: flex; flex-wrap: wrap; gap: 8px 24px; margin: 12px 0 0; padding: 0; }
    .zahlen li { display: flex; align-items: center; gap: 6px; }
    .zahlen mat-icon { font-size: 20px; width: 20px; height: 20px; }
    .gruppe { margin-top: 16px; }
    .gruppe h3 { margin: 0; font-size: 1rem; }
    .gruppe summary { cursor: pointer; font-weight: 700; padding: 12px 0; }
    .erklaerung { margin: 4px 0 0; color: var(--text-leise); font-size: 0.875rem; }
    .aus { margin-top: 24px; }
    .liste { list-style: none; margin: 8px 0 0; padding: 0; }
    .eintrag { padding: 12px 0; border-bottom: 1px solid var(--linie); overflow-wrap: anywhere; }
    .eintrag:last-child { border-bottom: none; }
    .eintrag p { margin: 0; }
    .art { display: flex; align-items: center; gap: 6px; font-weight: 700; }
    .art mat-icon, .ziel mat-icon { flex-shrink: 0; font-size: 20px; width: 20px; height: 20px; }
    .adresse { display: inline-block; margin: 4px 0 0; }
    .adresse, .ziel a { color: var(--primaer-text); text-decoration: underline; }
    .ziel { display: flex; align-items: flex-start; gap: 6px; margin-top: 4px !important; }
    .seit { margin-top: 4px !important; font-size: 0.875rem; color: var(--text-leise); }
  `],
})
export class HerkunftPruefenComponent implements OnInit {
  stand: HerkunftPruefenStand | null = null;
  /** Laden gescheitert: Die eigene Seite sagt es, statt leer zu bleiben. */
  fehler = false;
  startet = false;
  readonly gruppen = HERKUNFT_GRUPPEN;
  readonly GRUPPE = GRUPPE;

  private readonly destroyRef = inject(DestroyRef);
  private readonly dienst = inject(HerkunftPruefenService);
  private readonly snackBar = inject(MatSnackBar);
  private readonly anstoss$ = new Subject<void>();

  ngOnInit(): void {
    const folgen = {
      next: (daten: HerkunftPruefenStand) => {
        this.stand = daten;
        this.fehler = false;
      },
      error: () => (this.fehler = true),
    };
    this.dienst.stand().subscribe(folgen);
    selbstNachladen(() => this.dienst.stand(true), this.destroyRef, folgen, {
      // Waehrend eines Laufs oefter, sonst im ueblichen Takt
      ms: () => (this.stand?.laeuft ? 5_000 : 60_000),
      aufhoerenBei: ohneRechte,
      anstoss$: this.anstoss$,
    });
  }

  anstossen(): void {
    this.startet = true;
    this.dienst.anstossen().subscribe({
      next: () => {
        this.startet = false;
        this.anstoss$.next();
      },
      error: (fehler: { status?: number }) => {
        this.startet = false;
        this.anstoss$.next();
        if (fehler?.status !== 409) {
          this.snackBar.open('Prüfung nicht gestartet, bitte gleich noch einmal versuchen.', 'OK', { duration: 6000 });
        }
      },
    });
  }

  zusammenfassung(s: HerkunftPruefenStand): string {
    if (!s.letzter_lauf) {
      return s.laeuft ? 'Erste Prüfung läuft.' : 'Noch nicht geprüft; die erste Prüfung läuft in der kommenden Nacht.';
    }
    const zahl = s.auffaellig_gesamt;
    const auffaellig = zahl === 1 ? '1 auffällig' : `${zahl} auffällig`;
    return `${s.geprueft} Links geprüft, ${auffaellig}, zuletzt ${ZEIT.format(new Date(s.letzter_lauf))}`;
  }

  art(h: AuffaelligeHerkunft): { icon: string; wort: string } {
    return ART[h.ergebnis] ?? { icon: 'help_outline', wort: h.ergebnis };
  }

  /** Die Einträge einer Gruppe aus der Liste; ohne Angabe vom Server zählt ein Eintrag als „kaputt“. */
  liste(g: HerkunftGruppe): AuffaelligeHerkunft[] {
    return (this.stand?.auffaellig ?? []).filter((h) => (h.gruppe ?? 'kaputt') === g);
  }

  /** Zahl je Gruppe über alle auffälligen; ältere Server ohne Zahlen: aus der Liste. */
  anzahl(g: HerkunftGruppe): number {
    return this.stand?.gruppen?.[g] ?? this.liste(g).length;
  }

  /** Hinweis, wenn die Liste weniger zeigt, als die Gruppe zählt. */
  gekuerzt(g: HerkunftGruppe): string {
    const gezeigt = this.liste(g).length;
    const alle = this.anzahl(g);
    return gezeigt < alle ? ` Gezeigt: ${gezeigt} von ${alle}.` : '';
  }

  artText(h: AuffaelligeHerkunft): string {
    const wort = this.art(h).wort;
    return h.http_status && h.ergebnis !== 'umgezogen' ? `${wort} (HTTP ${h.http_status})` : wort;
  }

  /**
   * Ein Weiterleitungsziel setzt der fremde Server. Verlinkt wird es nur als http(s) und nicht
   * bei „gesperrt“ (etwa eine interne Adresse); sonst steht es als Text da.
   */
  zielVerlinken(h: AuffaelligeHerkunft): boolean {
    return h.ergebnis !== 'gesperrt' && !!h.ziel && /^https?:\/\//i.test(h.ziel);
  }

  datum(wert: string): string {
    return DATUM.format(new Date(wert));
  }

  kennung(_: number, h: AuffaelligeHerkunft): string {
    return h.herkunft_id;
  }
}
