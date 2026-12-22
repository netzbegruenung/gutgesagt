import {
  ChangeDetectionStrategy,
  ChangeDetectorRef,
  Component,
  Input,
  OnChanges,
  OnDestroy,
  SimpleChanges,
  inject,
} from '@angular/core';
import { CommonModule } from '@angular/common';

import { FarbschemaService } from '../../../services/farbschema.service';
import { HAND, SCHATTEN } from '../../marke/hand';
import { HOECHSTE_GUETE, ZIPFEL, normierteGuete, siegelFarbe, siegelRand, siegelText, siegelWinkel } from './siegel-zeichnung';

/** Wie lange die Funken nach einem Aufstieg im DOM bleiben (ms), etwas länger als ihre Animation samt Verzögerung. */
const FUNKEN_DAUER_MS = 950;
/** Dasselbe für den Schwung der großen Hand (`nurHand`). */
export const SCHWUNG_DAUER_MS = 1700;
const FUNKEN_ANZAHL = 9;

interface Funke {
  /** Flug in Prozent der eigenen Breite. */
  dx: number;
  dy: number;
  groesse?: number;
  /** Fliegt über die Blase, sonst daneben. */
  innen?: boolean;
}

/**
 * Die Funken der großen Hand, einzeln gesetzt: Jeder liegt ganz auf oder ganz neben der Blase, rechts
 * reicht keiner über den Bildrand und oben keiner unter die Kopfzeile, auch am schmalen Handy.
 */
const SCHWUNG_FUNKEN: readonly Funke[] = [
  { dx: 170, dy: -8 },
  { dx: 160, dy: 112, groesse: 0.65 },
  { dx: -62, dy: 165, groesse: 0.65, innen: true },
  { dx: -188, dy: 104, innen: true },
  { dx: -236, dy: -8, groesse: 0.65, innen: true },
  { dx: -165, dy: -125, groesse: 0.78 },
  { dx: 133, dy: -125, groesse: 0.78 },
];

let naechsteId = 0;

/**
 * Das Siegel: die kleine Fassung des Logos, die die Güte eines Beitrags zeigt (#416).
 * Ohne Güte (`null`) grau und waagrecht, mit steigender Güte dreht der Daumen nach oben
 * und wird von Grau über Gelb tannengrün. Steigt die Güte, dreht die Hand mit leichtem
 * Überschwingen und es sprühen kurz Funken; bei `prefers-reduced-motion` wechselt nur
 * die Farbe und der Winkel.
 *
 * Glanz (der Beitrag hat viel Wirkung) ist ein eigenes Abzeichen, keine Stufe der Güte:
 * Er kann bei jeder Güte auftreten, auch bei „neu“ (#351). Das Siegel beschreibt nur den
 * Beitrag, nie die Person (Entscheidung 14.11.).
 *
 * Die Größe setzt die einbindende Komponente über `width` am Element (Standard 24 px).
 */
@Component({
  selector: 'app-siegel',
  standalone: true,
  imports: [CommonModule],
  templateUrl: './siegel.component.html',
  styleUrls: ['./siegel.component.scss'],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { '[class.springt]': 'funken.length > 0', '[class.nur-hand]': 'nurHand', '[class.frei]': 'frei' },
})
export class SiegelComponent implements OnChanges, OnDestroy {
  /** Güte 1–10; `null` (oder 0) für einen neuen Beitrag ohne Daten. */
  @Input() guete: number | null = null;
  /** Abzeichen: Der Beitrag hat viel Wirkung (#351). Unabhängig von der Güte. */
  @Input() glanz = false;
  /**
   * Nur die Hand, ihr Umriss in `currentColor`: Die große Sprechblase der Startseite zeichnet ihre
   * Blase selbst (start-blase.component.ts). Auf die höchste Güte holt die Hand aus und schwingt in
   * einem Zug hoch (`siegel-schwung`), Funken gibt es nur dann; andere Werte stellt sie ohne Bewegung.
   */
  @Input() nurHand = false;
  /**
   * Die Hand allein in der Farbe der Güte, ohne Blase: der große Daumen am Kopf der Beitragskarte
   * (Maintainer 22.12.2026). Bewegung und Glanz wie beim Siegel; die Zahl daneben setzt die Karte.
   */
  @Input() frei = false;

  readonly HAND = HAND;
  readonly SCHATTEN = SCHATTEN;
  readonly ZIPFEL = ZIPFEL;
  /** Eindeutig je Siegel: Mehrere Siegel auf einer Seite teilen sich das Dokument. */
  readonly glanzId = `siegel-glanz-${naechsteId++}`;

  /** Funken des letzten Aufstiegs; leer, solange keiner läuft. */
  funken: readonly Funke[] = [];
  private funkenTimer: ReturnType<typeof setTimeout> | null = null;

  /** Dunkelmodus (#588): Das Siegel endet dann in Klee statt Tannengrün. Ein Signal, OnPush zeichnet bei Wechsel neu. */
  private readonly farbschema = inject(FarbschemaService);

  constructor(private readonly cdr: ChangeDetectorRef) {}

  get winkel(): number {
    return siegelWinkel(this.guete);
  }

  get farbe(): string {
    return siegelFarbe(this.guete, this.farbschema.dunkel());
  }

  get rand(): string {
    return siegelRand(this.guete, this.farbschema.dunkel());
  }

  get text(): string {
    return siegelText(this.guete, this.glanz);
  }

  ngOnChanges(changes: SimpleChanges): void {
    const aenderung = changes['guete'];
    if (!aenderung || aenderung.firstChange) return;
    const vorher = normierteGuete(aenderung.previousValue) ?? 0;
    const jetzt = normierteGuete(aenderung.currentValue) ?? 0;
    if (jetzt > vorher && (!this.nurHand || jetzt === HOECHSTE_GUETE) && !this.bewegungReduziert()) this.funkeln();
    else if (jetzt < vorher) this.aufhoeren();
  }

  ngOnDestroy(): void {
    if (this.funkenTimer) clearTimeout(this.funkenTimer);
  }

  private aufhoeren(): void {
    if (this.funkenTimer) clearTimeout(this.funkenTimer);
    this.funkenTimer = null;
    this.funken = [];
  }

  private funkeln(): void {
    this.aufhoeren();
    this.funken = this.nurHand ? SCHWUNG_FUNKEN : Array.from({ length: FUNKEN_ANZAHL }, (_, i) => {
      const richtung = (i / FUNKEN_ANZAHL) * 2 * Math.PI;
      return { dx: Math.round(Math.cos(richtung) * 300), dy: Math.round(Math.sin(richtung) * 300) };
    });
    this.funkenTimer = setTimeout(() => {
      this.aufhoeren();
      this.cdr.markForCheck();
    }, this.nurHand ? SCHWUNG_DAUER_MS : FUNKEN_DAUER_MS);
  }

  private bewegungReduziert(): boolean {
    return typeof window.matchMedia === 'function' && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  }
}
