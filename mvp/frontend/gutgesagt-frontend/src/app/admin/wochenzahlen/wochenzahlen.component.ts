import { Component, Input, OnChanges, OnDestroy, OnInit, inject } from '@angular/core';
import { CommonModule } from '@angular/common';
import { Observable, Subscription } from 'rxjs';
import { map } from 'rxjs/operators';
import { MetricsService } from '../../services/metrics.service';
import { nachladeStrom, ohneRechte } from '../../shared/selbst-nachladen';
import { NachladeHinweisComponent } from '../../shared/components/nachlade-hinweis/nachlade-hinweis.component';
import { tagKurz } from '../bilanz/bilanz-auswertung';
import { wochenSatz } from './wochenzahlen-satz';

/** Die Wochenzahlen ändern sich langsam. */
export const WOCHENZAHLEN_NACHLADEN_MS = 5 * 60 * 1000;

/** Eine Zeile der Tabelle: ein Tag oder eine Woche. */
export interface EintraegeZeile {
  ab: string;
  laeuft: boolean;
  beitraege: number;
  einwuerfe: number;
  saetze: number;
  haeppchen?: number | null;
}

/**
 * Neue Einträge: Beiträge, Einwürfe, Sätze und geübte Häppchen (GLOSSARY.md „Wochenzahlen“).
 * Gezählt werden Einträge, keine Konten. Ohne ``ansicht`` der Abschnitt der Kennzahlen-Seite
 * mit Satz; mit ``ansicht`` nur die Tabelle, die dem Umschalter „Wochen/Tage“ der Bilanz
 * folgt. Häppchen gibt es nur je Woche.
 */
@Component({
  selector: 'app-wochenzahlen',
  standalone: true,
  imports: [CommonModule, NachladeHinweisComponent],
  templateUrl: './wochenzahlen.component.html',
  styleUrls: ['../bilanz/bilanz-dashboard.component.css', './wochenzahlen.component.css'],
})
export class WochenzahlenComponent implements OnChanges, OnInit, OnDestroy {
  @Input() ansicht?: 'wochen' | 'tage';
  /** Wochen oder Tage, je nach ``ansicht``. */
  @Input() zeitraum?: number;

  zeilen: EintraegeZeile[] | null = null;
  satz = '';
  fehler = false;
  private abo?: Subscription;

  private readonly metrics = inject(MetricsService);
  readonly tagKurz = tagKurz;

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

  /** Je Tag erst, wenn der Server Häppchen je Tag zählt. */
  get mitHaeppchen(): boolean {
    return this.ansicht !== 'tage' || !!this.zeilen?.some((z) => z.haeppchen != null);
  }

  private abfrage(): Observable<EintraegeZeile[]> {
    if (this.ansicht === 'tage') {
      return this.metrics
        .getTageszahlen(this.zeitraum ?? 21, true)
        .pipe(map((antwort) => antwort.tage.map((t) => ({ ...t, ab: t.tag }))));
    }
    return this.metrics.getWochenzahlen(true, this.zeitraum ?? 8).pipe(
      map((antwort) => {
        this.satz = wochenSatz(antwort.wochen);
        return antwort.wochen.map((w) => ({ ...w, ab: w.woche_ab }));
      }),
    );
  }

  private laden() {
    this.abo?.unsubscribe();
    this.zeilen = null;
    this.abo = nachladeStrom(() => this.abfrage(), {
      sofort: true,
      ms: WOCHENZAHLEN_NACHLADEN_MS,
      aufhoerenBei: ohneRechte,
    }).subscribe((lauf) => {
      this.fehler = lauf.fehler !== null;
      if (lauf.fehler === null) this.zeilen = lauf.daten ?? null;
    });
  }
}
