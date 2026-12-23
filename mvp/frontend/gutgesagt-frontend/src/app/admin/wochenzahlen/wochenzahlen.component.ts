import { Component, DestroyRef, OnInit, inject } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { CommonModule } from '@angular/common';
import { MetricsService } from '../../services/metrics.service';
import { Wochenzahl, WochenzahlenResponse } from '../../services/dtos/metricsDtos';
import { nachladeStrom, ohneRechte } from '../../shared/selbst-nachladen';
import { NachladeHinweisComponent } from '../../shared/components/nachlade-hinweis/nachlade-hinweis.component';
import { tagKurz } from '../bilanz/bilanz-auswertung';
import { wochenSatz } from './wochenzahlen-satz';

/** Die Wochenzahlen ändern sich langsam. */
export const WOCHENZAHLEN_NACHLADEN_MS = 5 * 60 * 1000;

/**
 * Neue Einträge je Woche: Beiträge, Einwürfe, Sätze und geübte Häppchen. Gezählt werden
 * Einträge, keine Konten (GLOSSARY.md „Wochenzahlen“).
 */
@Component({
  selector: 'app-wochenzahlen',
  standalone: true,
  imports: [CommonModule, NachladeHinweisComponent],
  templateUrl: './wochenzahlen.component.html',
  styleUrls: ['../bilanz/bilanz-dashboard.component.css', './wochenzahlen.component.css'],
})
export class WochenzahlenComponent implements OnInit {
  daten: WochenzahlenResponse | null = null;
  fehler = false;

  private readonly destroyRef = inject(DestroyRef);
  private readonly metrics = inject(MetricsService);
  readonly tagKurz = tagKurz;

  ngOnInit() {
    nachladeStrom(() => this.metrics.getWochenzahlen(true), {
      sofort: true,
      ms: WOCHENZAHLEN_NACHLADEN_MS,
      aufhoerenBei: ohneRechte,
    })
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe((lauf) => {
        this.fehler = lauf.fehler !== null;
        if (lauf.fehler === null) this.daten = lauf.daten;
      });
  }

  get wochen(): Wochenzahl[] {
    return this.daten?.wochen ?? [];
  }

  get satz(): string {
    return wochenSatz(this.wochen);
  }
}
