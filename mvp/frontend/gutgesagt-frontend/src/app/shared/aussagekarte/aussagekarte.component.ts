import {
  AfterViewInit,
  ChangeDetectionStrategy,
  ChangeDetectorRef,
  Component,
  ElementRef,
  EventEmitter,
  Input,
  NgZone,
  OnChanges,
  OnDestroy,
  Output,
  SimpleChanges,
  QueryList,
  ViewChild, ViewChildren,
} from '@angular/core';
import { CommonModule } from '@angular/common';
import { RouterLink } from '@angular/router';
import { MatButtonModule } from '@angular/material/button';
import { MatIconModule } from '@angular/material/icon';
import { MatMenuModule } from '@angular/material/menu';
import { MatTooltipModule } from '@angular/material/tooltip';
import { MatDialog } from '@angular/material/dialog';
import { hinweisDialogOeffnen } from '../hinweis/hinweis-dialog.component';
import { HINWEIS_TEXTE, hinweisBeschriftung } from '../hinweis/hinweis-texte';
import { AussageBlaseComponent } from '../aussage-blase/aussage-blase.component';

/** content_type einer Aussage in Meldungen und beim Entfernen (ContentType.STATEMENT im Suchdienst). */
export const AUSSAGE_INHALTSTYP = 'statement';

/**
 * Aussagekarte: eine unbeantwortete Aussage als Karte im Stil der Beitragskarte
 * (Kopf, Koerper, Fuss). Seit 17.12.2026 im Blasen-Stil der Startseite: die Aussage als
 * Sprechblase mit Person, darunter seit 22.12.2026 eine Zeile am Kartenrand: Themen-Knopf (von der
 * Seite, Attribut karteZeile), "Antworten ›" gefuellt und das Logo (Maintainer). Inhalte erscheinen als Karten; die
 * Beitragskarte gibt es fuer Beitraege und Einwuerfe, diese hier fuer Aussagen.
 * Zusaetzliches unter der Zeile (etwa die Themenauswahl) kommt per Content Projection.
 * Mehrere Karten stehen in einer ul.aussagekarten (aussagekarten.scss).
 *
 * Der Titel ist eine Ueberschrift (ebene: h2 oder h3, je nach Seite) und zeigt
 * zugeklappt hoechstens vier Zeilen; "Ganz lesen" erscheint nur, wenn etwas fehlt.
 * Gekuerzt wird nur sichtbar: Screenreader hoeren ueber aria-describedby am
 * Knopf immer den vollen Text.
 *
 * Oben rechts in der Blase "Hinweis geben" als Faehnchen (darin der Meldeweg): unabhaengig von der Anmeldung
 * (DSA Art. 16, Entscheidung 09.12.), sobald die Karte ihre aussageId kennt. Ihre Seiten sind
 * derzeit nur angemeldet erreichbar (AuthGuard).
 * "Aussage entfernen" fuer Admins (entfernbar) steht im Menue. Entfernen meldet die Karte
 * nur (entfernen); Rueckfrage und Aufruf macht die Seite.
 */
/**
 * Merkt sich ein Ergebnis je statement_id, etwa die Query-Parameter von "Antworten":
 * Ein neues Objekt bei jedem Durchlauf liesse OnPush in der Karte ins Leere laufen.
 * Haengt das Ergebnis noch an mehr als der ID (etwa der Nachfrage), nennt `schluessel`
 * das mit, sonst bliebe nach dem Nachladen der alte Wert stehen.
 */
export function jeAussage<A extends { statement_id: string }, E>(
  bilden: (aussage: A) => E,
  schluessel: (aussage: A) => string = (aussage) => aussage.statement_id,
): (aussage: A) => E {
  const gemerkt = new Map<string, E>();
  return (aussage) => {
    const s = schluessel(aussage);
    let wert = gemerkt.get(s);
    if (wert === undefined) {
      wert = bilden(aussage);
      gemerkt.set(s, wert);
    }
    return wert;
  };
}

@Component({
  selector: 'app-aussagekarte',
  standalone: true,
  imports: [AussageBlaseComponent, CommonModule, RouterLink, MatButtonModule, MatIconModule, MatMenuModule, MatTooltipModule],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './aussagekarte.component.html',
  styleUrls: ['./aussagekarte.component.scss'],
})
export class AussagekarteComponent implements AfterViewInit, OnChanges, OnDestroy {
  /** Text der Aussage, steht als Titel in der Blase. */
  @Input({ required: true }) text = '';
  /** Id des Titels; Karte (aria-labelledby) und "Antworten" (aria-describedby) verweisen darauf. */
  @Input({ required: true }) titelId = '';
  /** Ueberschriftenebene des Titels: 2 direkt unter dem Seitentitel, 3 unter einer Abschnittsueberschrift. */
  @Input() ebene: 2 | 3 = 2;
  /** Nachfrage, etwa "3 Personen suchten das ohne Treffer"; leer = keine Zeile. */
  @Input() gesucht = '';
  /** Ziel von "Antworten" (Kommentarformular) samt Query-Parametern. */
  @Input({ required: true }) antwortenPfad = '';
  @Input() antwortenParams: Record<string, string> = {};
  /** Kennung der Aussage; mit ihr steht "Melden" im ⋮-Menue der Blase, fuer alle. */
  @Input() aussageId = '';
  /** "Aussage entfernen" im Menue; nur fuer Admins (das Backend prueft die Rolle). */
  @Input() entfernbar = false;
  /** Der Admin will die Aussage entfernen; die Seite fragt nach und ruft das Backend. */
  @Output() readonly entfernen = new EventEmitter<void>();

  @ViewChild('menueKnopf', { read: ElementRef }) private menueKnopf?: ElementRef<HTMLElement>;
  @ViewChildren('titel') private titel!: QueryList<ElementRef<HTMLElement>>;

  aufgeklappt = false;
  gekuerzt = false;
  private beobachter?: ResizeObserver;

  constructor(
    private readonly cdr: ChangeDetectorRef,
    private readonly zone: NgZone,
    private readonly dialog: MatDialog,
  ) {}

  readonly hinweisWort = HINWEIS_TEXTE.eintrag;
  readonly hinweisLabel = hinweisBeschriftung('aussage');

  /** „Hinweis geben“ wie bei Beitraegen, mit content_type "statement"; ohne „Passt nicht“. */
  hinweisGeben(): void {
    hinweisDialogOeffnen(this.dialog, { inhaltId: this.aussageId, inhaltTyp: AUSSAGE_INHALTSTYP }, this.menueKnopf?.nativeElement);
  }

  ngOnChanges(changes: SimpleChanges): void {
    // Anderer Text: nach dem Rendern neu messen, ob "Ganz lesen" noch gebraucht wird
    if (changes['text'] && !changes['text'].firstChange) {
      this.spaeterMessen();
    }
  }

  ngAfterViewInit(): void {
    const element = this.titel.first?.nativeElement;
    if (!element) {
      return;
    }
    this.messen(element);
    if (typeof ResizeObserver !== 'undefined') {
      this.beobachter = new ResizeObserver(() => this.zone.run(() => this.messen(element)));
      this.beobachter.observe(element);
    }
  }

  ngOnDestroy(): void {
    this.beobachter?.disconnect();
  }

  umschalten(): void {
    this.aufgeklappt = !this.aufgeklappt;
    this.cdr.markForCheck();
    // Waehrend die Aussage offen war, kann das Fenster breiter geworden sein:
    // nach dem Zuklappen neu messen, sonst bliebe "Ganz lesen" grundlos stehen.
    if (!this.aufgeklappt) {
      this.spaeterMessen();
    }
  }

  /** Nach dem naechsten Rendern messen, wie fassungWaehlen in der Beitragskarte. */
  private spaeterMessen(): void {
    requestAnimationFrame(() =>
      this.zone.run(() => {
        const element = this.titel?.first?.nativeElement;
        if (element) {
          this.messen(element);
        }
      }),
    );
  }

  /** Zugeklappt fehlt etwas, wenn der Text hoeher ist als die vier sichtbaren Zeilen. */
  private messen(element: HTMLElement): void {
    if (this.aufgeklappt) {
      return;
    }
    const gekuerzt = element.scrollHeight > element.clientHeight + 1;
    if (gekuerzt !== this.gekuerzt) {
      this.gekuerzt = gekuerzt;
      this.cdr.markForCheck();
    }
  }
}
