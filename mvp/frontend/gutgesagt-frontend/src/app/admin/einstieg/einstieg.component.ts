import { CommonModule } from '@angular/common';
import { Component, DestroyRef, OnInit, inject } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { MetricsService } from '../../services/metrics.service';
import { EinstiegResponse, Einstiegszeile } from '../../services/dtos/metricsDtos';
import { nachladeStrom, ohneRechte } from '../../shared/selbst-nachladen';
import { NachladeHinweisComponent } from '../../shared/components/nachlade-hinweis/nachlade-hinweis.component';
import { tagKurz } from '../bilanz/bilanz-auswertung';

/** Die Zahlen ändern sich langsam. */
export const EINSTIEG_NACHLADEN_MS = 30 * 60 * 1000;

/** So viele Gruppen nebeneinander: Mehr passt bei 360 px nicht. */
const SPALTEN = 4;

/** Die Zahlen kommen gerundet vom Server; hier wird nichts gerechnet. */
export const zahl = (wert: number | null) => (wert === null ? '<5' : `${wert}`);

export const STUFEN: { name: string; wert: (z: Einstiegszeile) => string }[] = [
  { name: 'Zugestimmt', wert: (z) => zahl(z.zugestimmt) },
  { name: 'Eingewilligt', wert: (z) => zahl(z.eingewilligt) },
  { name: 'Beigetragen', wert: (z) => zahl(z.beigetragen) },
  { name: 'An verschiedenen Tagen', wert: (z) => zahl(z.mehrtaegig) },
  { name: 'In der dritten oder vierten Woche wieder da', wert: (z) => (z.wieder_offen ? 'noch offen' : zahl(z.wieder)) },
  { name: 'Tage bis zum ersten Beitrag (Median)', wert: (z) => (z.median_tage === null ? '–' : `${z.median_tage}`) },
];

/** „Wie weit kommen Leute?“ (GLOSSARY.md „Einstiegs-Auswertung“), nur mit Schalter. */
@Component({
  selector: 'app-einstieg',
  standalone: true,
  imports: [CommonModule, NachladeHinweisComponent],
  templateUrl: './einstieg.component.html',
  styleUrls: ['../bilanz/bilanz-dashboard.component.css', '../wochenzahlen/wochenzahlen.component.css'],
})
export class EinstiegComponent implements OnInit {
  daten: EinstiegResponse | null = null;
  fehler = false;
  readonly stufen = STUFEN;
  readonly tagKurz = tagKurz;

  private readonly destroyRef = inject(DestroyRef);
  private readonly metrics = inject(MetricsService);

  ngOnInit() {
    nachladeStrom(() => this.metrics.getEinstieg(true), {
      sofort: true,
      ms: EINSTIEG_NACHLADEN_MS,
      aufhoerenBei: ohneRechte,
    })
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe((lauf) => {
        this.fehler = lauf.fehler !== null;
        if (lauf.fehler === null) this.daten = lauf.daten;
      });
  }

  get zeilen(): Einstiegszeile[] {
    return this.daten?.zeilen.slice(0, SPALTEN) ?? [];
  }

  get satz(): string {
    const z = this.zeilen[0];
    if (!z) {
      return this.daten?.ab
        ? `Noch keine Gruppe mit mindestens 10 neuen Konten seit ${tagKurz(this.daten.ab)}.`
        : 'Noch nichts auszuwerten.';
    }
    return (
      `Eintritte ${tagKurz(z.von)} bis ${tagKurz(z.bis)}: ${zahl(z.zugestimmt)} zugestimmt, ` +
      `${zahl(z.eingewilligt)} eingewilligt, ${zahl(z.beigetragen)} beigetragen.`
    );
  }
}
