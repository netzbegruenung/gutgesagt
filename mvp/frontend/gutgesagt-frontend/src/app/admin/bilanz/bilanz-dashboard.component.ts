import { Component, DestroyRef, OnInit, inject } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { CommonModule } from '@angular/common';
import { RouterLink } from '@angular/router';
import { MatButtonToggleModule } from '@angular/material/button-toggle';
import { Observable, Subject } from 'rxjs';
import { MetricsService } from '../../services/metrics.service';
import {
  BilanzResponse,
  BilanzTageResponse,
  GepostetResponse,
  HaeppchenWiederkehrResponse,
  SuchenOhneTrefferResponse,
  TeamlinksResponse,
} from '../../services/dtos/metricsDtos';
import { SITZUNG_ABGELAUFEN, nachladeStrom, ohneRechte } from '../../shared/selbst-nachladen';
import { NachladeHinweisComponent } from '../../shared/components/nachlade-hinweis/nachlade-hinweis.component';
import {
  PersonenBlick,
  Trichter,
  Vergleich,
  HAEPPCHEN_AUS,
  fehltSatz,
  linkSatz,
  personenBlick,
  tagKurz,
  trichter,
  vergleich,
  vergroebert,
  wiederkehrSatz,
  zahl,
} from './bilanz-auswertung';

/** Wie oft das Dashboard nachlädt: Die Zahlen ändern sich langsam. */
export const DASHBOARD_NACHLADEN_MS = 60_000;
/** Wochen für Trichter und Verlauf „ohne Treffer“. */
export const DASHBOARD_WOCHEN = 8;
export const TEAMLINK_TAGE = 15;
export const HAEPPCHEN_WOCHEN = 6;
export const FEHLT_TOP = 5;

/** Je Quelle ein Stand und ob das letzte Laden scheiterte (der Stand bleibt dann stehen). */
interface Quelle<T> {
  daten: T | null;
  fehler: boolean;
}

/**
 * Admin-Dashboard der Bilanz (Auftrag 12.12.): fünf Bereiche, je eine Frage, mit aktuellem
 * Wert, Vergleich mit dem Zeitraum davor, Verlauf und einem Satz, der aus den Zahlen entsteht.
 * Nur Summen aus vorhandenen Endpunkten; Diagramme als schlichtes CSS, ohne Bibliothek.
 * Jede Quelle lädt für sich selbst nach; scheitert eine, bleiben die anderen stehen.
 */
@Component({
  selector: 'app-bilanz-dashboard',
  standalone: true,
  imports: [CommonModule, RouterLink, MatButtonToggleModule, NachladeHinweisComponent],
  templateUrl: './bilanz-dashboard.component.html',
  styleUrls: ['./bilanz-dashboard.component.css'],
})
export class BilanzDashboardComponent implements OnInit {
  readonly tageZeitraeume = [14, 21, 42];
  tage = 21;
  /** Trichter: laufende (0) oder letzte volle Woche (1). */
  trichterWoche: 0 | 1 = 0;

  tagesQuelle: Quelle<BilanzTageResponse> = { daten: null, fehler: false };
  wochenQuelle: Quelle<BilanzResponse> = { daten: null, fehler: false };
  gepostetQuelle: Quelle<GepostetResponse> = { daten: null, fehler: false };
  linkQuelle: Quelle<TeamlinksResponse> = { daten: null, fehler: false };
  haeppchenQuelle: Quelle<HaeppchenWiederkehrResponse> = { daten: null, fehler: false };
  fehltQuelle: Quelle<SuchenOhneTrefferResponse> = { daten: null, fehler: false };

  personen: PersonenBlick | null = null;
  /** 401/403: Die Abfragen haben aufgehört, nur neues Anmelden hilft. */
  sitzungAbgelaufen = false;
  readonly sitzungAbgelaufenText = SITZUNG_ABGELAUFEN;
  readonly haeppchenAus = HAEPPCHEN_AUS;
  readonly vergroebert = vergroebert;

  private readonly tageAnstoss = new Subject<void>();
  private readonly destroyRef = inject(DestroyRef);

  readonly zahl = zahl;
  readonly tagKurz = tagKurz;

  constructor(private metricsService: MetricsService) {}

  ngOnInit() {
    // Zwei gleich lange Zeiträume: der gewählte und der davor, für den Vergleich.
    this.folgen(
      () => this.metricsService.getBilanzTage(2 * this.tage, true),
      this.tagesQuelle,
      (d) => {
        // Eine Antwort zu einem inzwischen gewechselten Zeitraum zählt nicht.
        if (d.tage !== 2 * this.tage) return false;
        this.personen = personenBlick(d.taeglich, this.tage);
        return true;
      },
      this.tageAnstoss,
    );
    this.folgen(() => this.metricsService.getBilanz(DASHBOARD_WOCHEN, true), this.wochenQuelle);
    this.folgen(() => this.metricsService.getGepostet(DASHBOARD_WOCHEN, true), this.gepostetQuelle);
    this.folgen(() => this.metricsService.getTeamlinks(TEAMLINK_TAGE, true), this.linkQuelle);
    this.folgen(() => this.metricsService.getHaeppchenWiederkehr(HAEPPCHEN_WOCHEN, true), this.haeppchenQuelle);
    this.folgen(
      () => this.metricsService.getSuchenOhneTreffer(true, { wochen: 1, nurOeffentliche: true }),
      this.fehltQuelle,
    );
  }

  private folgen<T>(
    holen: () => Observable<T>,
    quelle: Quelle<T>,
    pruefen: (daten: T) => boolean = () => true,
    anstoss$?: Observable<unknown>,
  ) {
    nachladeStrom(holen, { sofort: true, ms: DASHBOARD_NACHLADEN_MS, anstoss$, aufhoerenBei: ohneRechte })
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe((lauf) => {
        if (lauf.fehler !== null) {
          quelle.fehler = true;
          if (ohneRechte(lauf.fehler)) this.sitzungAbgelaufen = true;
        } else if (pruefen(lauf.daten as T)) {
          quelle.daten = lauf.daten as T;
          quelle.fehler = false;
        }
      });
  }

  adresse(): string {
    return window.location.pathname + window.location.search;
  }

  /** Noch nichts geladen und kein Fehler: dezent „lädt …“. */
  laedt(quelle: Quelle<unknown>): boolean {
    return !quelle.daten && !quelle.fehler && !this.sitzungAbgelaufen;
  }

  tageWaehlen(tage: number) {
    this.tage = tage;
    this.personen = null;
    this.tagesQuelle.daten = null;
    this.tageAnstoss.next();
  }

  // ------------------------------------------------------------ 1 Wer kommt noch?

  /** Höhe eines Balkens in Prozent der höchsten im Zeitraum; 0 bleibt als dünne Linie sichtbar. */
  hoehe(wert: number, alle: number[]): number {
    const max = Math.max(1, ...alle);
    return Math.round((wert / max) * 1000) / 10;
  }

  get personenWerte(): number[] {
    return this.personen?.balken.map((b) => b.personen) ?? [];
  }

  /** Datum nur an jedem n-ten Balken, sonst wird es am schmalen Rahmen unlesbar. */
  datumZeigen(i: number, anzahl: number): boolean {
    const schritt = anzahl > 21 ? 7 : anzahl > 14 ? 3 : 2;
    return (anzahl - 1 - i) % schritt === 0;
  }

  // ------------------------------------------------------------ 2 Wo bricht der Weg ab?

  get trichterDaten(): Trichter | null {
    const woche = this.wochenQuelle.daten?.woechentlich[this.trichterWoche];
    if (!woche) return null;
    const gepostet = this.gepostetQuelle.daten?.woechentlich.find((w) => w.woche === woche.woche_ab);
    return trichter(woche, gepostet);
  }

  get trichterZeitraum(): string {
    const woche = this.wochenQuelle.daten?.woechentlich[this.trichterWoche];
    return woche ? `ab ${tagKurz(woche.woche_ab)}${woche.tage < 7 ? `, ${woche.tage} von 7 Tagen` : ''}` : '';
  }

  breite(wert: number | null, erster: number | null): number {
    if (!wert || !erster) return 0;
    return Math.max(1, Math.round((wert / erster) * 1000) / 10);
  }

  // ------------------------------------------------------------ 3 Was bringt welcher Link?

  get linkSatz(): string {
    return linkSatz(this.linkQuelle.daten?.links ?? []);
  }

  summe(werte: number[] | null): number {
    return (werte ?? []).reduce((a, b) => a + b, 0);
  }

  // ------------------------------------------------------------ 4 Kommen Leute wieder?

  /** Abgeschlossene Wochen, älteste zuerst; die laufende liefert der Dienst nicht (V28). */
  private get haeppchenWochen() {
    return this.haeppchenQuelle.daten?.woechentlich ?? [];
  }

  /** Letzte volle Woche: Zahl oder „unter 5“. */
  get haeppchenJetzt(): string {
    const w = this.haeppchenWochen;
    return w.length ? vergroebert(w[w.length - 1].personen, w[w.length - 1].unter_schwelle) : '–';
  }

  /** Letzte volle Woche gegen die davor; unter der Schwelle kein Vergleich. */
  get haeppchenVergleich(): Vergleich | null {
    const w = this.haeppchenWochen;
    return w.length >= 2 ? vergleich(w[w.length - 1].personen, w[w.length - 2].personen) : null;
  }

  get haeppchenLabel(): string {
    return 'Konten je abgeschlossene Woche: ' + this.haeppchenWochen.map((w) => vergroebert(w.personen, w.unter_schwelle)).join(', ');
  }

  get haeppchenWerte(): number[] {
    return this.haeppchenWochen.map((w) => w.personen ?? 0);
  }

  /** Geübte Häppchen der letzten vollen Woche, auch ohne Konto (Summe aus /gepostet). */
  get uebungenGesamt(): number | null {
    const w = this.gepostetQuelle.daten?.woechentlich;
    return w && w.length >= 2 ? (w[w.length - 2].haeppchen_geuebt ?? 0) : null;
  }

  get wiederkehrSatz(): string {
    return this.haeppchenQuelle.daten ? wiederkehrSatz(this.haeppchenQuelle.daten) : '';
  }

  // ------------------------------------------------------------ 5 Was fehlt?

  get fehltTop() {
    return (this.fehltQuelle.daten?.suchanfragen ?? []).slice(0, FEHLT_TOP);
  }

  /** Anteil ohne Treffer je Woche, älteste zuerst (für den Verlauf). */
  get ohneTrefferVerlauf(): { woche: string; anteil: number | null }[] {
    return [...(this.wochenQuelle.daten?.woechentlich ?? [])]
      .reverse()
      .map((w) => ({ woche: w.woche_ab, anteil: w.anteil_ohne_treffer }));
  }

  /** Letzte volle Woche (die laufende steht nur als „bisher“ daneben). */
  get ohneTrefferJetzt(): number | null {
    return this.wochenQuelle.daten?.woechentlich[1]?.anteil_ohne_treffer ?? null;
  }

  get ohneTrefferBisher(): number | null {
    return this.wochenQuelle.daten?.woechentlich[0]?.anteil_ohne_treffer ?? null;
  }

  get ohneTrefferVergleich(): Vergleich | null {
    const w = this.wochenQuelle.daten?.woechentlich;
    return w && w.length >= 3 ? vergleich(w[1].anteil_ohne_treffer, w[2].anteil_ohne_treffer, 'pp') : null;
  }

  get fehltSatz(): string {
    return fehltSatz(
      this.ohneTrefferJetzt,
      this.ohneTrefferVergleich,
      this.ohneTrefferBisher,
      this.fehltQuelle.daten ? this.fehltTop.length : null,
    );
  }

  get ohneTrefferLabel(): string {
    const werte = this.ohneTrefferVerlauf.map((v) => (v.anteil === null ? '–' : `${zahl(v.anteil)} %`));
    return `Anteil ohne Treffer je Woche, älteste zuerst, die letzte läuft noch: ${werte.join(', ')}`;
  }

  /** Punkte der Linie im viewBox 0..100 × 0..40; Wochen ohne Wert fehlen. */
  get ohneTrefferPunkte(): string {
    const verlauf = this.ohneTrefferVerlauf;
    const max = Math.max(10, ...verlauf.map((v) => v.anteil ?? 0));
    const schritt = verlauf.length > 1 ? 100 / (verlauf.length - 1) : 0;
    return verlauf
      .map((v, i) => (v.anteil === null ? null : `${Math.round(i * schritt * 10) / 10},${Math.round((40 - (v.anteil / max) * 36) * 10) / 10}`))
      .filter((p) => p !== null)
      .join(' ');
  }
}
