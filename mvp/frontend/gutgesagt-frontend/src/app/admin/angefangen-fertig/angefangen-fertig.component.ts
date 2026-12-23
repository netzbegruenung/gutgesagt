import { CommonModule } from '@angular/common';
import { Component, Input, OnChanges, OnDestroy, OnInit, inject } from '@angular/core';
import { Subscription } from 'rxjs';
import { MetricsService } from '../../services/metrics.service';
import { VorgaengeResponse } from '../../services/dtos/metricsDtos';
import { nachladeStrom, ohneRechte } from '../../shared/selbst-nachladen';
import { NachladeHinweisComponent } from '../../shared/components/nachlade-hinweis/nachlade-hinweis.component';
import { tagKurz } from '../bilanz/bilanz-auswertung';
import { TAGE_IM_SATZ, VorgangZeile, jeZeitraum, tageSeitMontag, vorgaengeSatz } from './angefangen-fertig';

/** Die Zahlen ändern sich langsam. */
export const VORGAENGE_NACHLADEN_MS = 5 * 60 * 1000;

/**
 * Angefangen und abgeschlossen je Vorgang (GLOSSARY.md „Vorgangszähler“). Ohne ``ansicht``
 * der Abschnitt der Kennzahlen-Seite mit Satz; mit ``ansicht`` nur die Tabelle, die dem
 * Umschalter „Wochen/Tage“ der Bilanz folgt.
 */
@Component({
  selector: 'app-angefangen-fertig',
  standalone: true,
  imports: [CommonModule, NachladeHinweisComponent],
  templateUrl: './angefangen-fertig.component.html',
  styleUrls: ['../bilanz/bilanz-dashboard.component.css', '../wochenzahlen/wochenzahlen.component.css'],
})
export class AngefangenFertigComponent implements OnChanges, OnInit, OnDestroy {
  @Input() ansicht?: 'wochen' | 'tage';
  /** Wochen oder Tage, je nach ``ansicht``. */
  @Input() zeitraum?: number;

  daten: VorgaengeResponse | null = null;
  fehler = false;
  private abo?: Subscription;

  private readonly metrics = inject(MetricsService);

  ngOnInit() {
    // Ohne Eingaben (Kennzahlen-Seite) ruft Angular ngOnChanges nicht auf.
    if (!this.abo) this.laden();
  }

  ngOnChanges() {
    this.laden();
  }

  ngOnDestroy() {
    this.abo?.unsubscribe();
  }

  get zeilen(): VorgangZeile[] {
    return jeZeitraum(this.daten?.zeilen ?? [], this.ansicht === 'wochen');
  }

  get satz(): string {
    return vorgaengeSatz(this.daten?.zeilen ?? []);
  }

  beschriftung(z: VorgangZeile): string {
    return tagKurz(z.ab);
  }

  private tage(): number {
    if (!this.ansicht) return TAGE_IM_SATZ;
    const zeitraum = this.zeitraum ?? 1;
    return this.ansicht === 'tage' ? zeitraum : tageSeitMontag(zeitraum, new Date());
  }

  private laden() {
    this.abo?.unsubscribe();
    this.daten = null;
    const tage = this.tage();
    this.abo = nachladeStrom(() => this.metrics.getVorgaenge(tage, true), {
      sofort: true,
      ms: VORGAENGE_NACHLADEN_MS,
      aufhoerenBei: ohneRechte,
    }).subscribe((lauf) => {
      this.fehler = lauf.fehler !== null;
      if (lauf.fehler === null) this.daten = lauf.daten;
    });
  }
}
