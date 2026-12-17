import {
  ChangeDetectionStrategy,
  ChangeDetectorRef,
  Component,
  ElementRef,
  EventEmitter,
  Input,
  OnChanges,
  OnDestroy,
  Output,
  SimpleChanges,
  inject,
} from '@angular/core';
import { NgFor, NgIf } from '@angular/common';
import { FormControl, ReactiveFormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { Clipboard } from '@angular/cdk/clipboard';
import { MatSnackBar } from '@angular/material/snack-bar';
import { Subject } from 'rxjs';
import { takeUntil } from 'rxjs/operators';

import { BraunbrockenWeg, Einwurf, EinwurfService, Empfehlung, UebertoenenAntwort } from '../services/einwurf.service';
import { LoggingService } from '../services/logging.service';
import { einwilligungFehlt } from '../services/art9-einwilligung.service';
import { Art9EinwilligungZustand } from '../services/art9-einwilligung-zustand';
import { AUSSAGE_MAX_ZEICHEN, AUSSAGE_MIN_ZEICHEN } from '../services/statement.service';
import { inZwischenablageKopieren } from '../beitragskarte/karten-aktionen/zwischenablage';
import { ROUTES } from '../shared/constants/app.constants';
import {
  ANZEIGEN_SCHRITTE,
  BRAUN_TEXTE,
  MELDEN_SCHRITTE,
  RausLink,
  WEGE,
  WegAnzeige,
  andereWege,
  rausLinks,
} from './braunbrocken';

/** Der Grund, aus dem der Server die Aussage ablehnt (422 mit Text), sonst null. */
export function abgelehntWeil(error: unknown): string | null {
  const fehler = error as { status?: number; error?: { detail?: unknown } } | null;
  const grund = fehler?.status === 422 ? fehler.error?.detail : null;
  return typeof grund === 'string' && grund.trim() ? grund : null;
}

/** Was die Arbeit-Spalte gerade zeigt: die Wahl oder einen gewählten Weg. */
export type WegeAnsicht = 'wahl' | BraunbrockenWeg;

/**
 * Die fünf Wege an einem Braunbrocken (Fundstück-Woche, GLOSSARY.md „Braunbrocken-Weg“, Entwurf 2
 * „Dumb it down“): ein großer Knopf für den empfohlenen Weg, darunter ein Satz Grund mit „Vorschlag“,
 * „Andere Wege ›“ klappt die vier anderen als schlichte Zeilen auf. Ein Tipp auf einen Weg zeigt ihn:
 * Übertönen drei Antworten zum Kopieren, Antworten das Feld für die Aussage, Ignorieren den Haken,
 * Melden und Anzeigen die Wege nach draußen. Gut gesagt schickt nichts weiter. Welchen Weg jemand wählt,
 * speichert der Server nicht (Jura 17.12.2026, „C Nur Summen“): Er zählt nur je Monat und Weg, ohne Person.
 * Was hier schon gewählt wurde, weiß nur die Seite, solange sie offen ist.
 *
 * Antworten: Das Feld ist leer, die Person schreibt die Aussage in eigenen Worten. Übernimmt sie den
 * Braunbrocken, lehnt der Server ab (422), und der Grund steht unter dem Feld. Die Aussage erscheint
 * erst nach einer Prüfzeit.
 *
 * Die Empfehlung kommt vom Server (feste Regel, später ein eigenes Modell). Fällt sie aus, stehen
 * alle fünf als Zeilen da.
 */
@Component({
  selector: 'app-braunbrocken-wege',
  standalone: true,
  imports: [NgFor, NgIf, ReactiveFormsModule, RouterLink],
  templateUrl: './braunbrocken-wege.component.html',
  styleUrls: ['./braunbrocken-wege.component.css'],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class BraunbrockenWegeComponent implements OnChanges, OnDestroy {
  @Input({ required: true }) einwurf!: Einwurf;
  /** Ein Weg ist gewählt (die Karte gilt im Stapel als erledigt, sobald es weitergeht). */
  @Output() gewaehlt = new EventEmitter<BraunbrockenWeg>();
  /** „Nächster Fund ›“ nach Ignorieren. */
  @Output() weiter = new EventEmitter<void>();

  readonly texte = BRAUN_TEXTE;
  readonly wege = WEGE;
  readonly hierFehltRoute = ROUTES.HIER_FEHLT_EINE_ANTWORT;
  readonly aussage = new FormControl('', { nonNullable: true });
  readonly aussageMax = AUSSAGE_MAX_ZEICHEN;

  ansicht: WegeAnsicht = 'wahl';
  empfehlung: Empfehlung | null = null;
  antworten: UebertoenenAntwort[] = [];
  laedt = true;
  arbeitet = false;
  fehler: string | null = null;
  /** Die zuletzt kopierte Antwort, für „Kopiert“ am Knopf. */
  kopiert: string | null = null;
  /** Nach „Antwort anfragen“: die Aussage steht bei „Hier fehlt eine Antwort“. */
  aussageFertig = false;

  private readonly destroy$ = new Subject<void>();
  private readonly neuerEinwurf$ = new Subject<void>();
  private readonly cdr = inject(ChangeDetectorRef);
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
  private readonly einwurfService = inject(EinwurfService);
  private readonly logger = inject(LoggingService);
  private readonly einwilligung = inject(Art9EinwilligungZustand);
  private readonly clipboard = inject(Clipboard);
  private readonly snackBar = inject(MatSnackBar);

  ngOnChanges(changes: SimpleChanges): void {
    const vorher = changes['einwurf']?.previousValue as Einwurf | undefined;
    if (vorher?.id === this.einwurf.id) {
      return;
    }
    this.neuerEinwurf$.next();
    this.ansicht = 'wahl';
    this.empfehlung = null;
    this.antworten = [];
    this.fehler = null;
    this.kopiert = null;
    this.aussageFertig = false;
    // Jura 17.12.2026: nie mit dem Zitat vorbelegen
    this.aussage.setValue('');
    this.laedt = true;
    this.einwurfService
      .wegeLaden(this.einwurf.id)
      .pipe(takeUntil(this.neuerEinwurf$), takeUntil(this.destroy$))
      .subscribe({
        next: (wege) => {
          this.empfehlung = wege.empfehlung;
          this.antworten = wege.antworten.slice(0, 3);
          this.laedt = false;
          this.cdr.markForCheck();
        },
        error: (error) => {
          this.logger.warn('Wege zum Braunbrocken nicht geladen', error);
          this.laedt = false;
          this.cdr.markForCheck();
        },
      });
  }

  get empfohlen(): WegAnzeige | null {
    return this.empfehlung ? WEGE[this.empfehlung.weg] : null;
  }

  /** Die Zeilen unter „Andere Wege“; ohne Empfehlung alle fünf. */
  get andere(): BraunbrockenWeg[] {
    return andereWege(this.empfehlung?.weg ?? null);
  }

  get links(): RausLink[] {
    return this.ansicht === 'melden' || this.ansicht === 'anzeigen' ? rausLinks(this.ansicht, this.einwurf.url) : [];
  }

  get schritte(): readonly string[] {
    return this.ansicht === 'anzeigen' ? ANZEIGEN_SCHRITTE : MELDEN_SCHRITTE;
  }

  /** Einen Weg öffnen. Antworten speichert erst mit „Antwort anfragen“, alle anderen sofort. */
  waehlen(weg: BraunbrockenWeg): void {
    this.ansicht = weg;
    this.fehler = null;
    if (weg !== 'antworten') {
      this.festhalten(weg);
    }
    this.fokusSetzen();
  }

  zurWahl(): void {
    this.ansicht = 'wahl';
    this.fehler = null;
    this.fokusSetzen();
  }

  kopieren(antwort: UebertoenenAntwort): void {
    inZwischenablageKopieren(this.clipboard, this.snackBar, antwort.text, () => {
      this.kopiert = antwort.id;
      this.cdr.markForCheck();
    });
  }

  aussageAnfragen(): void {
    const text = this.aussage.value.trim();
    if (this.arbeitet) {
      return;
    }
    if (text.length < AUSSAGE_MIN_ZEICHEN) {
      this.fehler = 'Schreib die Aussage in ein paar Worten.';
      return;
    }
    if (this.einwilligung.wert === 'fehlt') {
      this.einwilligung.hinweisZeigen();
      return;
    }
    this.arbeitet = true;
    this.fehler = null;
    const themen = (this.einwurf.themen ?? []).map((thema) => thema.schluessel);
    this.einwurfService
      .zuAussage(this.einwurf.id, text, themen)
      .pipe(takeUntil(this.destroy$))
      .subscribe({
        next: () => {
          this.arbeitet = false;
          this.aussageFertig = true;
          this.gewaehlt.emit('antworten');
          this.cdr.markForCheck();
          this.fokusSetzen();
        },
        error: (error) => this.fehlgeschlagen(error),
      });
  }

  ngOnDestroy(): void {
    this.neuerEinwurf$.next();
    this.destroy$.next();
    this.destroy$.complete();
  }

  private festhalten(weg: Exclude<BraunbrockenWeg, 'antworten'>): void {
    if (this.einwilligung.wert === 'fehlt') {
      // Ohne Einwilligung bleibt es beim Wegweiser: nichts gespeichert, keine Punkte
      this.gewaehlt.emit(weg);
      return;
    }
    this.einwurfService
      .wegWaehlen(this.einwurf.id, weg)
      .pipe(takeUntil(this.destroy$))
      .subscribe({
        next: () => this.gewaehlt.emit(weg),
        error: (error) => {
          this.logger.warn('Weg am Braunbrocken nicht gespeichert', error);
          // Der Wegweiser bleibt stehen; nur Ignorieren braucht den Server (für alle aus dem Stapel)
          if (weg === 'ignorieren') {
            this.fehlgeschlagen(error);
          } else {
            this.gewaehlt.emit(weg);
          }
        },
      });
  }

  private fehlgeschlagen(error: unknown): void {
    this.arbeitet = false;
    this.logger.warn('Braunbrocken: Aktion fehlgeschlagen', error);
    if (einwilligungFehlt(error)) {
      this.einwilligung.hinweisZeigen();
    } else {
      this.fehler = abgelehntWeil(error) ?? this.texte.fehler;
    }
    this.cdr.markForCheck();
  }

  /** Nach jedem Wechsel steht der Fokus auf dem ersten Element der neuen Ansicht. */
  private fokusSetzen(): void {
    this.cdr.detectChanges();
    this.host.nativeElement.querySelector<HTMLElement>('.wege-fokus')?.focus();
  }
}
