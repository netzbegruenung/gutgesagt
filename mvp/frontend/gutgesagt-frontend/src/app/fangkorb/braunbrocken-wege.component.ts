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
import { Router } from '@angular/router';
import { Clipboard } from '@angular/cdk/clipboard';
import { MatSnackBar } from '@angular/material/snack-bar';
import { Subject } from 'rxjs';
import { takeUntil } from 'rxjs/operators';

import { BraunbrockenWeg, Einwurf, EinwurfService, Empfehlung, UebertoenenAntwort } from '../services/einwurf.service';
import { LoggingService } from '../services/logging.service';
import { einwilligungFehlt } from '../services/art9-einwilligung.service';
import { Art9EinwilligungZustand } from '../services/art9-einwilligung-zustand';
import { EinwilligungHinweisComponent } from '../einwilligung/einwilligung-hinweis.component';
import { BuehneService } from '../shared/buehne/buehne.service';
import { inZwischenablageKopieren } from '../beitragskarte/karten-aktionen/zwischenablage';
import { FORMULAR_PFAD } from '../shared/formular-adresse';
import {
  THEMEN_PARAM,
  VON_BRAUNBROCKEN,
  VON_PARAM,
} from '../beitragsformular/beitrag-gespeichert/gespeichert-adresse';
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
import { ZeichenComponent } from '../shared/zeichen/zeichen.component';

/** Was die Arbeit-Spalte gerade zeigt: die Wahl oder einen gewählten Weg. */
export type WegeAnsicht = 'wahl' | BraunbrockenWeg;

/**
 * Die fünf Wege an einem Braunbrocken (Fundstück-Feature, GLOSSARY.md „Braunbrocken-Weg“, Entwurf 2
 * „Dumb it down“): ein großer Knopf für den empfohlenen Weg, darunter ein Satz Grund mit „Vorschlag“,
 * „Andere Wege ›“ klappt die vier anderen als schlichte Zeilen auf. Ein Tipp auf einen Weg zeigt ihn:
 * Übertönen drei Antworten zum Kopieren, Ignorieren den Haken,
 * Melden und Anzeigen die Wege nach draußen. Gut gesagt schickt nichts weiter. Welchen Weg jemand wählt,
 * speichert der Server nicht (Jura 17.12.2026, „C Nur Summen“): Er zählt nur je Monat und Weg, ohne Person.
 * Was hier schon gewählt wurde, weiß nur die Seite, solange sie offen ist.
 *
 * Antworten führt ins normale Beitragsformular (Sebastian 18.12.2026): Aussage und Antwort entstehen
 * dort in einem Schritt, mit Gegenlesen wie bei jedem Beitrag, ohne Wartezeit. Die Adresse trägt nur
 * die Themen des Braunbrockens, nie das Zitat; das Aussagefeld bleibt leer mit dem Hinweis „in deinen
 * Worten“, und die Vorschläge zeigen ähnliche vorhandene Aussagen, an die die Antwort dann geht.
 *
 * Die Empfehlung kommt vom Server (feste Regel, später ein eigenes Modell). Fällt sie aus, stehen
 * alle fünf als Zeilen da; ebenso ohne Einwilligung, dann fragt die Seite sie nicht an (#1148).
 */
@Component({
  selector: 'app-braunbrocken-wege',
  standalone: true,
  imports: [ZeichenComponent, NgFor, NgIf, EinwilligungHinweisComponent],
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

  ansicht: WegeAnsicht = 'wahl';
  empfehlung: Empfehlung | null = null;
  antworten: UebertoenenAntwort[] = [];
  laedt = true;
  fehler: string | null = null;
  /** Die zuletzt kopierte Antwort, für „Kopiert“ am Knopf. */
  kopiert: string | null = null;

  /** In dieser Ansicht ist schon ein Weg gezählt; weitere Tipps zählen nicht mehr (#1148). */
  private gezaehlt = false;
  private beendet = false;

  private readonly destroy$ = new Subject<void>();
  private readonly neuerEinwurf$ = new Subject<void>();
  private readonly cdr = inject(ChangeDetectorRef);
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
  private readonly einwurfService = inject(EinwurfService);
  private readonly logger = inject(LoggingService);
  private readonly einwilligung = inject(Art9EinwilligungZustand);
  private readonly clipboard = inject(Clipboard);
  private readonly snackBar = inject(MatSnackBar);
  private readonly buehne = inject(BuehneService);
  private readonly router = inject(Router);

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
    this.gezaehlt = false;
    // Lesen wie Wählen nur mit Einwilligung (#1148)
    this.laedt = this.einwilligung.wert !== 'fehlt';
    if (!this.laedt) {
      return;
    }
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

  /** Einen Weg öffnen und zählen. Antworten führt danach ins Beitragsformular. */
  waehlen(weg: BraunbrockenWeg): void {
    this.fehler = null;
    if (weg === 'antworten') {
      // Erst gezählt, dann weiter: Das Verlassen der Seite bräche die Anfrage sonst ab
      this.festhalten(weg, () => this.zumFormular());
      return;
    }
    if (weg === 'ignorieren') {
      // Erst bestätigen, wenn der Server es gespeichert hat (Review 19.12.2026): sonst steht
      // „Gute Entscheidung“ da, obwohl der Fund für alle im Stapel bleibt
      this.festhalten(weg, () => {
        this.ansicht = weg;
        this.fokusSetzen();
      });
      return;
    }
    this.festhalten(weg);
    this.ansicht = weg;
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
    }, undefined, this.buehne);
  }

  /**
   * Ins Beitragsformular, mit den Themen des Braunbrockens als Vorauswahl. Nur Schlüssel stehen in
   * der Adresse; das Zitat kommt nie mit (Jura 17.12.2026).
   */
  private zumFormular(): void {
    const themen = (this.einwurf.themen ?? []).map((thema) => thema.schluessel);
    void this.router.navigate([FORMULAR_PFAD.commentary], {
      queryParams: { [VON_PARAM]: VON_BRAUNBROCKEN, ...(themen.length ? { [THEMEN_PARAM]: themen.join(',') } : {}) },
    });
  }

  ngOnDestroy(): void {
    this.beendet = true;
    this.neuerEinwurf$.next();
    this.destroy$.next();
    this.destroy$.complete();
  }

  private festhalten(weg: BraunbrockenWeg, danach: () => void = () => undefined): void {
    if (this.einwilligung.wert === 'fehlt') {
      // Ohne Einwilligung bleibt es beim Wegweiser: nichts gespeichert, keine Punkte
      if (weg === 'ignorieren') {
        // Ignorieren wirkt für alle und braucht die Einwilligung: der Hinweis statt einer Bestätigung
        this.einwilligung.hinweisZeigen();
        this.cdr.markForCheck();
        return;
      }
      this.gewaehlt.emit(weg);
      danach();
      return;
    }
    const zaehlen = !this.gezaehlt;
    if (!zaehlen && weg !== 'ignorieren') {
      // Nur der erste Tipp je Ansicht zählt; allein Ignorieren braucht den Server trotzdem
      this.gewaehlt.emit(weg);
      danach();
      return;
    }
    const id = this.einwurf.id;
    this.gezaehlt = true;
    this.einwurfService
      .wegWaehlen(id, weg, zaehlen)
      // Ohne takeUntil: Ein zweiter Tipp darf die Seite verlassen, ohne das Zählen abzubrechen.
      // Eine späte Antwort gilt nur dem Fund, zu dem sie gehört.
      .subscribe({
        next: () => {
          if (this.beendet || this.einwurf.id !== id) return;
          this.gewaehlt.emit(weg);
          danach();
        },
        error: (error) => {
          this.logger.warn('Weg am Braunbrocken nicht gespeichert', error);
          if (this.beendet || this.einwurf.id !== id) return;
          if (zaehlen) {
            this.gezaehlt = false;
          }
          // Der Wegweiser bleibt stehen; nur Ignorieren braucht den Server (für alle aus dem Stapel)
          if (weg === 'ignorieren') {
            this.fehlgeschlagen(error);
          } else {
            this.gewaehlt.emit(weg);
            danach();
          }
        },
      });
  }

  private fehlgeschlagen(error: unknown): void {
    this.logger.warn('Braunbrocken: Aktion fehlgeschlagen', error);
    if (einwilligungFehlt(error)) {
      this.einwilligung.hinweisZeigen();
    } else {
      const status = (error as { status?: unknown } | null)?.status;
      this.fehler = status === 429 ? this.texte.zuViele : this.texte.fehler;
    }
    this.cdr.markForCheck();
  }

  /** Nach jedem Wechsel steht der Fokus auf dem ersten Element der neuen Ansicht. */
  private fokusSetzen(): void {
    this.cdr.detectChanges();
    this.host.nativeElement.querySelector<HTMLElement>('.wege-fokus')?.focus();
  }
}
