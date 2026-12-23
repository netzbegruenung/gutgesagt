import { Component, DestroyRef, OnDestroy, OnInit, inject } from '@angular/core';
import { CommonModule } from '@angular/common';
import { selbstNachladen } from '../../shared/selbst-nachladen';
import { NachladeHinweisComponent } from '../../shared/components/nachlade-hinweis/nachlade-hinweis.component';
import { MatCardModule } from '@angular/material/card';
import { MatIconModule } from '@angular/material/icon';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatSelectModule } from '@angular/material/select';
import { MatButtonToggleModule } from '@angular/material/button-toggle';
import { EMPTY, Observable, Subscription } from 'rxjs';
import { filter, finalize } from 'rxjs/operators';
import { MetricsService } from '../../services/metrics.service';
import { AngefangenFertigComponent } from '../angefangen-fertig/angefangen-fertig.component';
import { WochenzahlenComponent } from '../wochenzahlen/wochenzahlen.component';
import {
  BilanzResponse,
  BilanzTag,
  BilanzTageResponse,
  BilanzWoche,
  GepostetWoche,
} from '../../services/dtos/metricsDtos';

export type Ansicht = 'wochen' | 'tage';

/**
 * Bilanz (#467): die Kennzahlen aus #417 je Kalenderwoche. Bewusst ohne Zielwerte,
 * verglichen wird mit der Basislinie aus dem internen Launch.
 *
 * Erste Zahlenspalte ist der Nordstern „Öffentlich gekontert“ aus /metrics/gepostet: Er
 * soll auch am Handy und im Ausdruck zu sehen sein. Am schmalen Rahmen wird jede Woche eine
 * Karte statt einer Tabellenzeile (Ausdruck 01.12.: rechts abgeschnitten).
 *
 * Umschalter „Tage“: dieselben Kennzahlen je UTC-Tag, ohne Nordstern (den gibt es nur je
 * Woche). Wochen verwischen einen Andrang wie die BDK; Tage zeigen, wer danach bleibt.
 */
@Component({
  selector: 'app-bilanz',
  standalone: true,
  imports: [
    CommonModule,
    MatCardModule,
    MatIconModule,
    MatFormFieldModule,
    MatSelectModule,
    MatButtonToggleModule,
    NachladeHinweisComponent,
    AngefangenFertigComponent,
    WochenzahlenComponent,
  ],
  templateUrl: './bilanz.component.html',
  styleUrls: ['./bilanz.component.css'],
})
export class BilanzComponent implements OnInit, OnDestroy {
  // Die Basislinie (Wochen 2 bis 4 des internen Launchs) liegt bei der Bilanz
  // mindestens zwoelf Wochen zurueck; 8 Wochen reichen nur fuer den laufenden Blick.
  readonly zeitraeume = [8, 13, 26, 52];
  wochen = 8;
  readonly tageZeitraeume = [14, 21, 42];
  tage = 21;
  ansicht: Ansicht = 'wochen';
  daten: BilanzResponse | null = null;
  tagesDaten: BilanzTageResponse | null = null;
  /** Nordstern je Woche (Montag JJJJ-MM-TT); fehlt eine Woche oder die Antwort, steht „–“. */
  nordstern = new Map<string, GepostetWoche>();
  fehler = false;
  private anfrage?: Subscription;

  private readonly destroyRef = inject(DestroyRef);

  constructor(private metricsService: MetricsService) {}

  /** Laedt selbst nach, solange der Reiter sichtbar ist; still, ohne die Tabelle zu leeren. */
  ngOnInit() {
    this.laden();
    // Still: bricht keine laufende Anfrage nach einem Zeitraumwechsel ab, und eine Antwort
    // zu einem inzwischen gewechselten Zeitraum zaehlt nicht.
    selbstNachladen(
      () => {
        if (this.anfrageLaeuft) return EMPTY;
        const auswahl = this.auswahl();
        return this.abfrage(true).pipe(filter(() => auswahl === this.auswahl() && !this.anfrageLaeuft));
      },
      this.destroyRef,
      {
        next: (antwort) => this.uebernehmen(antwort, true),
        error: () => (this.fehler = true),
      }
    );
  }

  ngOnDestroy() {
    this.anfrage?.unsubscribe();
  }

  zeitraumWaehlen(wert: number) {
    if (this.ansicht === 'tage') this.tage = wert;
    else this.wochen = wert;
    this.laden();
  }

  ansichtWaehlen(ansicht: Ansicht) {
    this.ansicht = ansicht;
    this.laden();
  }

  /** Ist die gewaehlte Ansicht geladen (fuer den Spinner)? */
  get geladen(): boolean {
    return this.ansicht === 'tage' ? !!this.tagesDaten : !!this.daten;
  }

  /** Ansicht und Zeitraum: nur die Antwort zur aktuellen Auswahl zaehlt. */
  private auswahl(): string {
    return this.ansicht === 'tage' ? `tage:${this.tage}` : `wochen:${this.wochen}`;
  }

  private abfrage(still: boolean): Observable<BilanzResponse | BilanzTageResponse> {
    return this.ansicht === 'tage'
      ? this.metricsService.getBilanzTage(this.tage, still)
      : this.metricsService.getBilanz(this.wochen, still);
  }

  private uebernehmen(antwort: BilanzResponse | BilanzTageResponse, still: boolean) {
    this.fehler = false;
    if ('taeglich' in antwort) {
      this.tagesDaten = antwort;
    } else {
      this.daten = antwort;
      this.nordsternLaden(still);
    }
  }

  /** Eine Anfrage nach Zeitraumwahl oder beim Start laeuft; das stille Nachladen wartet. */
  private anfrageLaeuft = false;

  private laden() {
    // Nur die Antwort zum gewaehlten Zeitraum zaehlt: eine aeltere, die spaeter
    // ankommt, darf die Tabelle nicht ueberschreiben.
    this.anfrage?.unsubscribe();
    this.fehler = false;
    this.anfrageLaeuft = true;
    this.anfrage = this.abfrage(false)
      .pipe(finalize(() => (this.anfrageLaeuft = false)))
      .subscribe({
        next: (antwort) => this.uebernehmen(antwort, false),
        error: () => {
          // Keine Tabelle eines anderen Zeitraums neben der Fehlermeldung.
          if (this.ansicht === 'tage') this.tagesDaten = null;
          else this.daten = null;
          this.fehler = true;
        },
      });
  }

  /** Ein Fehler hier laesst nur die Spalte leer („–“), nie die Bilanz. */
  private nordsternLaden(still: boolean) {
    const wochen = this.wochen;
    this.metricsService
      .getGepostet(wochen, still)
      .pipe(filter(() => wochen === this.wochen))
      .subscribe({
        next: (antwort) => (this.nordstern = new Map(antwort.woechentlich.map((w) => [w.woche, w]))),
        error: () => (this.nordstern = new Map()),
      });
  }

  /** Verschiedene Personen mit Konto, die in der Woche „Ja, gepostet“ gemeldet haben. */
  widersprechen(w: BilanzWoche): string {
    const eintrag = this.nordstern.get(w.woche_ab);
    return eintrag ? this.zahl(eintrag.personen) : '–';
  }

  /** Geübte Kontern-Häppchen der Woche (#935): reine Summe, ohne Personenbezug. */
  haeppchen(w: BilanzWoche): string {
    const eintrag = this.nordstern.get(w.woche_ab);
    return eintrag ? this.zahl(eintrag.haeppchen_geuebt ?? 0) : '–';
  }

  woche(w: BilanzWoche): string {
    // Als UTC lesen: woche_ab ist ein Datum ohne Uhrzeit.
    const montag = new Date(`${w.woche_ab}T00:00:00Z`).toLocaleDateString('de-DE', {
      day: '2-digit',
      month: '2-digit',
      year: 'numeric',
      timeZone: 'UTC',
    });
    return w.tage < 7 ? `ab ${montag} (laufend, ${w.tage} Tage)` : `ab ${montag}`;
  }

  tag(t: BilanzTag): string {
    const datum = new Date(`${t.tag}T00:00:00Z`).toLocaleDateString('de-DE', {
      weekday: 'short',
      day: '2-digit',
      month: '2-digit',
      year: 'numeric',
      timeZone: 'UTC',
    });
    return t.unvollstaendig ? `${datum} – heute (läuft)` : datum;
  }

  zahl(wert: number | null, einheit = ''): string {
    return wert === null ? '–' : `${wert.toLocaleString('de-DE', { maximumFractionDigits: 2 })}${einheit}`;
  }
}
