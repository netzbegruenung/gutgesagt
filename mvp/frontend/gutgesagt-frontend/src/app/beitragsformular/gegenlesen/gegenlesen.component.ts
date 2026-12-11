import { ChangeDetectionStrategy, ChangeDetectorRef, Component, DestroyRef, Input, OnChanges, inject } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { CommonModule } from '@angular/common';
import { HttpErrorResponse } from '@angular/common/http';
import { Subject, of } from 'rxjs';
import { catchError, debounceTime, distinctUntilChanged, filter, map, switchMap } from 'rxjs/operators';

import { Art9EinwilligungZustand } from '../../services/art9-einwilligung-zustand';
import { SiegelComponent } from '../../shared/components/siegel/siegel.component';
import { KRITERIUM_ERFUELLT } from '../../shared/components/siegel/siegel-erklaerung';
import { Anmerkung, GEGENLESEN_VERZOEGERUNG_MS, Gegengelesen, GegenlesenService, GegenlesenZweck } from './gegenlesen.service';

/** Was gerade im Formular steht. */
interface Eingabe {
  titel: string;
  text: string;
  aussage: string;
  titelIstBehauptung: boolean;
  hatHerkunft: boolean | null;
  herkunftOhneFundstelle: boolean;
  zweck: GegenlesenZweck | null;
}

/**
 * Hintergrundinfo ohne Herkunft (Persona-Test Gerd, 13.11.): eine feste Regel im Formular,
 * ohne Aufruf beim Dienst. Sie zählt nicht in die Güte, die rechnet der Dienst.
 */
export const HERKUNFT_FEHLT = 'Ohne Herkunft glaubt dir das kaum jemand. Nenn, woher es stammt: ein Link oder eine Fundstelle.';

/**
 * Das Gegenlesen prueft die Form, nicht den Inhalt (18.11.): Darunter stehen die drei
 * Fragen, die nur die schreibende Person beantworten kann, ob mit Anmerkungen oder ohne.
 */
export const FORM_GUT = 'Form: nichts aufgefallen.';
export const NUR_DIE_FORM = 'Die App sieht, wie du schreibst, nicht ob es stimmt.';
export const INHALT_FRAGEN_TITEL = 'Selbst-Check:';
export const INHALT_FRAGEN: readonly string[] = [
  'Steht jede Zahl genau so in der Quelle?',
  'Ein Gedanke?',
  'Bestätigt dein Argument die Aussage?',
];

const NOCH_LEER: Gegengelesen = { guete: null, anmerkungen: [] };

/**
 * Welche erfüllte Regel das Gegenlesen als Stärke nennt (Review 09.12.2026, Fund 7: „das
 * sitzt schon“), in dieser Reihenfolge. Nur Regeln, die bei jedem Gegenlesen geprüft werden;
 * die Verneinung nur bei behauptenden Titeln, die übernommenen Wörter nur mit Aussage, Spott
 * nicht für Gleichgesinnte (dort merkt der Dienst nur Spott gegen die Person an).
 */
const STAERKEN: readonly Anmerkung['art'][] = ['schluesselwoerter', 'verneinung', 'satzlaenge', 'passiv', 'floskel', 'haeme'];

/** Die erste erfüllte Regel aus STAERKEN, positiv gesagt (KRITERIUM_ERFUELLT); sonst null. */
export interface GeprueftMit {
  aussage: string;
  titelIstBehauptung: boolean;
  zweck?: GegenlesenZweck | null;
}

export function staerke(ergebnis: Gegengelesen, { aussage, titelIstBehauptung, zweck = null }: GeprueftMit): string | null {
  if (ergebnis.guete === null) {
    return null;
  }
  const angemerkt = new Set(ergebnis.anmerkungen.map((a) => a.art));
  const art = STAERKEN.find(
    (a) =>
      !angemerkt.has(a) &&
      (a !== 'schluesselwoerter' || !!aussage.trim()) &&
      (a !== 'verneinung' || titelIstBehauptung) &&
      (a !== 'haeme' || zweck !== 'eigene_leute'),
  );
  return art ? KRITERIUM_ERFUELLT[art] : null;
}

/**
 * So lange nach dem letzten Ergebnis und der letzten Eingabe wartet die Ansage fuer
 * Screenreader: Sonst meldete sie sich bei jeder Tipp-Pause von einer Sekunde.
 */
export const ANSAGE_PAUSE_MS = 1500;

/**
 * Die Zahl der Anmerkungen in Worten; leer, solange nichts gegengelesen ist. ``zusaetzlich``
 * zaehlt Anmerkungen des Formulars mit, etwa die fehlende Herkunft (HERKUNFT_FEHLT).
 */
export function zusammenfassung(ergebnis: Gegengelesen, zusaetzlich = 0): string {
  if (ergebnis.guete === null) {
    return '';
  }
  const anzahl = ergebnis.anmerkungen.length + zusaetzlich;
  if (!anzahl) {
    return 'Nichts aufgefallen';
  }
  // „Tipps“ statt „Anmerkungen“ (Review 09.12.2026): Coaching, kein Rotstift
  return anzahl === 1 ? '1 Tipp' : `${anzahl} Tipps`;
}

/** Zu viele Anfragen: Das letzte Ergebnis bleibt stehen, statt dass der Block verschwindet. */
const ZU_VIELE = 'zu-viele';

/**
 * Gegenlesen beim Schreiben (#358), unter der Vorschau eines Beitragsformulars: etwa
 * eine Sekunde nach der letzten Eingabe liest der Dienst Titel und Text gegen feste
 * Regeln. Das Siegel zeigt den Kriterienanteil der Güte und dreht sich mit, wenn der
 * Text besser wird; darunter stehen die Anmerkungen. Nur die schreibende Person sieht
 * das, und Speichern geht immer. Antwortet der Dienst nicht, verschwindet der Block,
 * bis das nächste Gegenlesen gelingt; beim Rate-Limit bleibt das letzte Ergebnis stehen.
 * Ohne Art.-9-Einwilligung geht kein Entwurf hinaus und der Block fehlt.
 */
@Component({
  selector: 'app-gegenlesen',
  standalone: true,
  imports: [CommonModule, SiegelComponent],
  templateUrl: './gegenlesen.component.html',
  styleUrls: ['./gegenlesen.component.css'],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class GegenlesenComponent implements OnChanges {
  @Input() titel: string | null = '';
  @Input() text: string | null = '';
  /** Die Aussage, auf die der Beitrag antwortet; leer, wenn er auf keine antwortet. */
  @Input() aussage: string | null = '';
  /** Kommentar und Hintergrundinfo behaupten im Titel; ein Post-Titel beschreibt, ohne Verneinungsregel. */
  @Input() titelIstBehauptung = true;
  /**
   * Ob eine Herkunft eingetragen ist, fuer die Regel zu Zahlen ohne Herkunft; ``null``,
   * wenn das Formular kein Herkunftsfeld hat (Post, Bild). Aendert es sich, liest der
   * Dienst neu, denn die Regel und damit die Guete haengen daran.
   */
  @Input() hatHerkunft: boolean | null = null;
  /**
   * Eingetragen ist nur eine Startseite oder ein lokaler Pfad (herkunftsangaben.ts): Das
   * zaehlt als fehlende Herkunft und bekommt eine eigene Anmerkung.
   */
  @Input() herkunftOhneFundstelle = false;
  /** Zweck eines Kommentars; fuer Gleichgesinnte zieht die Parteistimme nicht ab. */
  @Input() zweck: GegenlesenZweck | null = null;
  /**
   * Fehlt die Herkunft, sagt das ein eigener Hinweis (HERKUNFT_FEHLT), auch ohne Zahl im
   * Text; nur die Hintergrundinfo setzt das (Persona-Test Gerd).
   */
  @Input() herkunftEmpfohlen = false;

  readonly herkunftHinweis = HERKUNFT_FEHLT;
  readonly formGut = FORM_GUT;
  readonly nurDieForm = NUR_DIE_FORM;
  readonly inhaltFragenTitel = INHALT_FRAGEN_TITEL;
  readonly inhaltFragen = INHALT_FRAGEN;
  /**
   * Kompakt direkt unter dem Textfeld, wenn das Formular einspaltig ist: eine Zeile mit
   * Siegel und Zahl der Anmerkungen, aufklappbar. Sonst neben der Vorschau, ganz offen.
   */
  @Input() kompakt = false;

  ergebnis: Gegengelesen = NOCH_LEER;
  verfuegbar = true;
  private readonly einwilligung = inject(Art9EinwilligungZustand);
  readonly einwilligung$ = this.einwilligung.zustand$;
  /**
   * Kompakt: ob die Anmerkungen aufgeklappt sind. Mit der ersten Anmerkung klappt die
   * Zeile von selbst auf, zugeklappt wurde "1 Anmerkung" uebersehen (Persona-Runde 2,
   * P33); hat die Person selbst umgeschaltet, bleibt es bei ihrer Wahl.
   */
  offen = false;
  private vonHandGeschaltet = false;
  /** Was die Live-Region ansagt: nur die Zahl, entprellt (ANSAGE_PAUSE_MS). */
  ansage = '';

  private readonly eingabe = new Subject<Eingabe>();
  /** Jede Eingabe (null) und jedes Ergebnis (die Zahl) schiebt die Ansage auf. */
  private readonly ansageTakt = new Subject<string | null>();

  /**
   * Erst, wenn schon etwas geschrieben ist: Ein leeres Formular soll nicht mahnen. Merkt
   * der Dienst Zahlen ohne Herkunft an, sagt das dasselbe genauer; dann nur das.
   */
  get zeigtHerkunftHinweis(): boolean {
    return (
      this.herkunftEmpfohlen &&
      this.hatHerkunft === false &&
      this.ergebnis.guete !== null &&
      !this.ergebnis.anmerkungen.some((a) => a.art === 'zahl_ohne_herkunft')
    );
  }

  get istGut(): boolean {
    return this.ergebnis.guete !== null && !this.ergebnis.anmerkungen.length && !this.zeigtHerkunftHinweis;
  }

  /**
   * Eine erfüllte Regel, positiv, über den Tipps (staerke): gerechnet mit der Eingabe, gegen
   * die das stehende Ergebnis geprüft wurde, nicht mit der aktuellen (sonst lobte etwa eine
   * neu eingetragene Aussage nach einem 429 übernommene Wörter, die nie geprüft wurden).
   */
  get staerke(): string | null {
    return this.geprueftMit ? staerke(this.ergebnis, this.geprueftMit) : null;
  }

  /** Die Eingabe der laufenden Anfrage (switchMap: nur die letzte kann antworten). */
  private angefragt: GeprueftMit | null = null;
  /** Die Eingabe, zu der `ergebnis` gehört. */
  private geprueftMit: GeprueftMit | null = null;

  /** Die kompakte Zeile: die Zahl; vor dem ersten Gegenlesen leer, dann steht nur „Gegenlesen“ (09.12.). */
  get zeile(): string {
    return zusammenfassung(this.ergebnis, this.herkunftZusatz);
  }

  /** Der Herkunftshinweis zaehlt in Zeile und Ansage als eine Anmerkung mit. */
  private get herkunftZusatz(): number {
    return this.zeigtHerkunftHinweis ? 1 : 0;
  }

  constructor(service: GegenlesenService, cdr: ChangeDetectorRef) {
    this.ansageTakt
      .pipe(
        debounceTime(ANSAGE_PAUSE_MS),
        filter((text): text is string => text !== null),
        distinctUntilChanged(),
        takeUntilDestroyed(inject(DestroyRef)),
      )
      .subscribe((text) => {
        this.ansage = text;
        cdr.markForCheck();
      });

    this.eingabe
      .pipe(
        debounceTime(GEGENLESEN_VERZOEGERUNG_MS),
        map((e) => ({ ...e, titel: e.titel.trim(), text: e.text.trim(), aussage: e.aussage.trim() })),
        distinctUntilChanged(
          (a, b) =>
            a.titel === b.titel &&
            a.text === b.text &&
            a.aussage === b.aussage &&
            a.titelIstBehauptung === b.titelIstBehauptung &&
            a.hatHerkunft === b.hatHerkunft &&
            a.herkunftOhneFundstelle === b.herkunftOhneFundstelle &&
            a.zweck === b.zweck,
        ),
        switchMap((e) => {
          this.angefragt = { aussage: e.aussage, titelIstBehauptung: e.titelIstBehauptung, zweck: e.zweck };
          return !e.titel && !e.text
            ? of(NOCH_LEER)
            : this.einwilligung.entwurfErlaubt$.pipe(
                switchMap((erlaubt) =>
                  !erlaubt
                    ? of(NOCH_LEER)
                    : service
                        .gegenlesen(e.titel, e.text, e.aussage, e.titelIstBehauptung, {
                          hatHerkunft: e.hatHerkunft,
                          herkunftOhneFundstelle: e.herkunftOhneFundstelle,
                          zweck: e.zweck,
                        })
                        .pipe(
                          catchError((fehler: unknown) =>
                            of<typeof ZU_VIELE | null>(
                              fehler instanceof HttpErrorResponse && fehler.status === 429 ? ZU_VIELE : null,
                            ),
                          ),
                        ),
                ),
              );
        }),
        takeUntilDestroyed(inject(DestroyRef)),
      )
      .subscribe((ergebnis) => {
        if (ergebnis === ZU_VIELE) return;
        this.verfuegbar = ergebnis !== null;
        if (ergebnis) {
          this.ergebnis = ergebnis;
          this.geprueftMit = this.angefragt;
          if (this.kompakt && !this.vonHandGeschaltet && (ergebnis.anmerkungen.length || this.zeigtHerkunftHinweis)) {
            this.offen = true;
          }
          this.ansageTakt.next(zusammenfassung(ergebnis, this.herkunftZusatz));
        }
        cdr.markForCheck();
      });
  }

  umschalten(): void {
    this.offen = !this.offen;
    this.vonHandGeschaltet = true;
  }

  ngOnChanges(): void {
    this.ansageTakt.next(null);
    this.eingabe.next({
      titel: this.titel ?? '',
      text: this.text ?? '',
      aussage: this.aussage ?? '',
      titelIstBehauptung: this.titelIstBehauptung,
      hatHerkunft: this.hatHerkunft,
      herkunftOhneFundstelle: this.herkunftOhneFundstelle,
      zweck: this.zweck,
    });
  }
}
