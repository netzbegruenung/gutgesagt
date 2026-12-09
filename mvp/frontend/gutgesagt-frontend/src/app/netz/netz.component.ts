import {
  AfterViewInit,
  ChangeDetectionStrategy,
  ChangeDetectorRef,
  Component,
  DestroyRef,
  ElementRef,
  EventEmitter,
  Input,
  NgZone,
  OnChanges,
  Output,
  ViewChild,
  inject,
} from '@angular/core';
import { CommonModule } from '@angular/common';
import { Router, RouterLink } from '@angular/router';

import { typEmoji, typLabel } from '../shared/content-type-registry';
import {
  KANTE,
  KANTEN_ARTEN,
  KantenArt,
  NetzNachbar,
  Punkt,
  kantenSatz,
  kreisLage,
  umbrechen,
  wegZu,
} from './netz';
import { VerlaufEintrag, VerlaufService } from './verlauf.service';

/** Das, was in der Mitte steht. */
export interface NetzZentrum {
  id: string;
  /** 'aussage' oder der Beitragstyp. */
  art: string;
  text: string;
  motiv?: string | null;
}

interface Kasten {
  x: number;
  y: number;
  w: number;
  h: number;
}

interface Knoten {
  id: string;
  art: string;
  text: string;
  motiv: string | null;
  zentrum: boolean;
  nachbar: NetzNachbar | null;
  /** Ziel der Lage; beim ersten Zeichnen stehen alle noch in der Mitte. */
  lage: Punkt;
  zeilen: string[];
  pille: Kasten;
  ansage: string;
}

interface Kante {
  id: string;
  art: KantenArt;
  d: string;
  chip: Punkt;
  motiv: string | null;
}

const DAUER_MS = 450;
/**
 * Spaetestens dann endet das Ranken (Masken weg), auch wenn der Browser kein animationend
 * meldet; sonst endet es mit der letzten Animation (gut 1,6 s).
 */
export const RANKEN_HOECHSTENS_MS = 8000;

/** Laufende Nummer fuer die IDs der Masken, falls zwei Netze auf einer Seite stehen. */
let naechstesNetz = 0;
const ZEILE_PX = 15;

function zeichenBreite(schmal: boolean): number {
  return schmal ? 6.4 : 6.9;
}

/** 'commentary', 'generic_text' … in den Registry-Namen; 'aussage' bleibt. */
export function artName(art: string): string {
  return art === 'aussage' ? 'Aussage' : typLabel(art);
}

export function artZeichen(art: string): string {
  return art === 'aussage' ? '💭' : typEmoji(art) || '📄';
}

/**
 * Das Netz (GLOSSARY.md "Netz"): der aktuelle Inhalt in der Mitte, um ihn herum die
 * verbundenen Aussagen und Beitraege. Eigenes SVG ohne Bibliothek.
 *
 * Bedienung: Klick, Enter oder Leertaste auf einen Nachbarn ruecken ihn in die Mitte (die
 * Seite wechselt auf seine Adresse); Pfeiltasten wandern im Kreis; Enter auf der Mitte
 * springt zum Seitenkopf. Daneben dieselben Verbindungen als Liste (Umschalter), eine
 * Legende, die Arten ein- und ausblendet, und der Weg bisher. Die Arten unterscheiden sich
 * in Zeichen und Linienform, nicht nur in der Farbe. Mit reduzierter Bewegung springt das
 * Netz ohne Animation.
 */
@Component({
  selector: 'app-netz',
  standalone: true,
  imports: [CommonModule, RouterLink],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './netz.component.html',
  styleUrl: './netz.component.css',
  host: { '[class.rankt]': 'rankt' },
})
export class NetzComponent implements OnChanges, AfterViewInit {
  @Input({ required: true }) zentrum!: NetzZentrum;
  @Input() nachbarn: NetzNachbar[] = [];
  /**
   * Nach dem Einstieg von einer Karte (Variante A): Die Verbindungen wachsen wie Ranken aus der
   * Mitte, die Nachbarn oeffnen sich wie Knospen. Nur beim ersten Zeichnen, nie bei weniger Bewegung.
   */
  @Input() ranken = false;
  /** Enter auf der Mitte: Die Seite setzt den Fokus auf ihren Kopf. */
  @Output() zumKopf = new EventEmitter<void>();

  @ViewChild('buehne') buehne?: ElementRef<HTMLElement>;

  readonly arten = KANTEN_ARTEN;
  readonly kante = KANTE;
  readonly artName = artName;
  readonly artZeichen = artZeichen;
  readonly kantenSatz = kantenSatz;
  readonly wegZu = wegZu;

  liste = false;
  aus = new Set<KantenArt>();
  breite = 600;
  hoehe = 460;
  knoten: Knoten[] = [];
  kanten: Kante[] = [];
  weitere = 0;
  /** Erst nach dem ersten Bild fahren die Nachbarn aus der Mitte heraus. */
  bereit = false;
  /** Der Knoten, der gerade in die Mitte wandert, bevor die Seite wechselt. */
  wandert: string | null = null;
  vorschau = '';
  /** Die Ranken wachsen gerade (Masken an den Verbindungen, Knospen an den Knoten). */
  rankt = false;
  private gerankt = false;
  private readonly maskenPraefix = `netz-${naechstesNetz++}-ranke`;
  /** Die Legende ist am Handy zugeklappt, sonst offen. */
  filterOffen = typeof window === 'undefined' || !window.matchMedia?.('(max-width: 599px)').matches;

  readonly verlauf = inject(VerlaufService);
  private readonly router = inject(Router);
  private readonly cdr = inject(ChangeDetectorRef);
  private readonly host = inject(ElementRef<HTMLElement>);
  private readonly destroyRef = inject(DestroyRef);
  private readonly zone = inject(NgZone);

  get zentrumIstAussage(): boolean {
    return this.zentrum?.art === 'aussage';
  }

  get gefiltert(): NetzNachbar[] {
    return this.nachbarn.filter((n) => !this.aus.has(n.kante));
  }

  /** Die Nachbarn je Art fuer die Liste. */
  get gruppen(): { art: KantenArt; nachbarn: NetzNachbar[] }[] {
    return this.arten
      .map((art) => ({ art, nachbarn: this.gefiltert.filter((n) => n.kante === art) }))
      .filter((g) => g.nachbarn.length);
  }

  anzahl(art: KantenArt): number {
    return this.nachbarn.filter((n) => n.kante === art).length;
  }

  get bisher(): VerlaufEintrag[] {
    return this.verlauf.eintraege().slice(-5);
  }

  ngOnChanges(): void {
    if (!this.zentrum) {
      return;
    }
    this.verlauf.merken({ id: this.zentrum.id, art: this.zentrum.art, text: this.zentrum.text });
    this.wandert = null;
    this.bereit = false;
    this.fokusKnoten = null;
    this.legen();
    if (this.ranken && !this.gerankt && !this.reduziert) {
      this.rankenLassen();
      return;
    }
    this.anstossen();
  }

  /** ID der Maske, unter der die Verbindung i waechst. */
  maskeId(i: number): string {
    return `${this.maskenPraefix}-${i}`;
  }

  /**
   * Die Knoten stehen gleich an ihrem Platz (kein Herausfahren aus der Mitte); die Verbindungen
   * wachsen per stroke-dashoffset einer Maske, danach faellt die Maske weg.
   */
  private rankenLassen(): void {
    this.gerankt = true;
    this.rankt = true;
    this.bereit = true;
    // Ausserhalb der Zone: die Sicherung soll whenStable und Hydration nicht 8 s aufhalten.
    const zeit = this.zone.runOutsideAngular(() =>
      setTimeout(() => this.zone.run(() => this.rankenBeenden()), RANKEN_HOECHSTENS_MS),
    );
    this.destroyRef.onDestroy(() => clearTimeout(zeit));
  }

  /** Nach jeder Animation: Laeuft keine mehr, sind Ranken und Knospen fertig. */
  animationEnde(): void {
    if (!this.rankt) {
      return;
    }
    const host = this.host.nativeElement as HTMLElement;
    const laufen = host.getAnimations?.({ subtree: true }).some((a) => a.playState === 'running');
    if (!laufen) {
      this.zone.run(() => this.rankenBeenden());
    }
  }

  private rankenBeenden(): void {
    if (this.rankt) {
      this.rankt = false;
      this.cdr.markForCheck();
    }
  }

  ngAfterViewInit(): void {
    // animationend ausserhalb der Zone: Jede Knospe meldet mehrere, das soll nicht jedes Mal
    // die ganze App pruefen. Nur das Ende des Rankens laeuft wieder in der Zone.
    const host = this.host.nativeElement as HTMLElement;
    const ende = () => {
      if (this.rankt) {
        this.animationEnde();
      }
    };
    this.zone.runOutsideAngular(() => host.addEventListener('animationend', ende));
    this.destroyRef.onDestroy(() => host.removeEventListener('animationend', ende));
    const buehne = this.buehne?.nativeElement;
    if (!buehne || typeof ResizeObserver === 'undefined') {
      return;
    }
    const beobachter = new ResizeObserver(() => {
      const breite = buehne.clientWidth;
      if (breite && Math.abs(breite - this.breite) > 4) {
        this.breite = breite;
        this.legen();
        this.cdr.markForCheck();
      }
    });
    beobachter.observe(buehne);
    this.destroyRef.onDestroy(() => beobachter.disconnect());
  }

  private get reduziert(): boolean {
    return typeof window !== 'undefined' && !!window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
  }

  private anstossen(): void {
    if (typeof requestAnimationFrame === 'undefined' || this.reduziert) {
      this.bereit = true;
      return;
    }
    requestAnimationFrame(() =>
      requestAnimationFrame(() => {
        this.bereit = true;
        this.cdr.markForCheck();
      }),
    );
  }

  /** Lage, Beschriftung und Kanten neu, etwa nach Filter oder anderer Breite. */
  legen(): void {
    const schmal = this.breite < 480;
    this.hoehe = schmal ? 470 : 460;
    const max = schmal ? 6 : 8;
    const sichtbar = this.gefiltert.slice(0, max);
    this.weitere = this.gefiltert.length - sichtbar.length;
    const lage = kreisLage(sichtbar.length, this.breite, this.hoehe);
    const zeichen = schmal ? 14 : 20;

    const mitte: Knoten = this.knotenAus(
      { id: this.zentrum.id, art: this.zentrum.art, text: this.zentrum.text, motiv: this.zentrum.motiv ?? null },
      null,
      lage.zentrum,
      zeichen,
      schmal,
    );
    const ringsum = sichtbar.map((n, i) =>
      this.knotenAus({ id: n.id, art: n.art, text: n.text, motiv: n.motiv ?? n.thema?.motiv ?? null }, n, lage.nachbarn[i], zeichen, schmal),
    );
    this.knoten = [mitte, ...ringsum];
    this.kanten = ringsum.map((k) => this.kanteZu(mitte, k));
  }

  private knotenAus(
    daten: { id: string; art: string; text: string; motiv: string | null },
    nachbar: NetzNachbar | null,
    lage: Punkt,
    zeichen: number,
    schmal: boolean,
  ): Knoten {
    const zentrum = nachbar === null;
    const zeilen = umbrechen(daten.text, zeichen);
    const y0 = zentrum ? 52 : 42;
    const w = Math.max(...zeilen.map((z) => z.length)) * zeichenBreite(schmal) + 14;
    const pille = { x: -w / 2, y: y0 - 13, w, h: zeilen.length * ZEILE_PX + 6 };
    const name = artName(daten.art);
    const ansage = zentrum
      ? `In der Mitte: ${name}, ${daten.text}. Enter springt zum Seitenanfang.`
      : `${kantenSatz(nachbar, this.zentrumIstAussage)}: ${name}, ${daten.text}. Enter rückt es in die Mitte.`;
    return { ...daten, zentrum, nachbar, lage, zeilen, pille, ansage };
  }

  private kanteZu(mitte: Knoten, k: Knoten): Kante {
    const p = mitte.lage;
    const q = k.lage;
    const dx = q.x - p.x;
    const dy = q.y - p.y;
    const l = Math.hypot(dx, dy) || 1;
    const ux = dx / l;
    const uy = dy / l;
    const x1 = p.x + ux * 44;
    const y1 = p.y + uy * 44;
    const x2 = q.x - ux * 32;
    const y2 = q.y - uy * 32;
    // Das Zeichen der Art auf der Linie, wo keine Beschriftung liegt
    const kaesten = [mitte, k].map((n) => ({
      x: n.lage.x + n.pille.x * (n.zentrum ? 1.25 : 1),
      y: n.lage.y + n.pille.y * (n.zentrum ? 1.25 : 1),
      w: n.pille.w * (n.zentrum ? 1.25 : 1),
      h: n.pille.h * (n.zentrum ? 1.25 : 1),
    }));
    const frei =
      [0.5, 0.58, 0.42, 0.66, 0.34, 0.74, 0.26, 0.82, 0.9].find((t) => {
        const px = x1 + (x2 - x1) * t;
        const py = y1 + (y2 - y1) * t;
        return !kaesten.some((b) => px > b.x - 13 && px < b.x + b.w + 13 && py > b.y - 13 && py < b.y + b.h + 13);
      }) ?? 0.5;
    return {
      id: k.id,
      art: k.nachbar!.kante,
      d: `M${x1.toFixed(1)},${y1.toFixed(1)} L${x2.toFixed(1)},${y2.toFixed(1)}`,
      chip: { x: x1 + (x2 - x1) * frei, y: y1 + (y2 - y1) * frei },
      motiv: k.nachbar!.kante === 'thema' ? (k.nachbar!.thema?.motiv ?? null) : null,
    };
  }

  /** Wo ein Knoten gerade steht: vor dem ersten Bild in der Mitte, beim Wandern dort. */
  stelle(k: Knoten): string {
    const mitte = this.knoten[0]?.lage ?? k.lage;
    let ziel = this.bereit ? k.lage : mitte;
    if (this.wandert === k.id) {
      ziel = mitte;
    }
    const skala = k.zentrum ? (this.breite < 480 ? 1.15 : 1.25) : this.wandert === k.id ? 1.15 : 1;
    return `translate(${ziel.x.toFixed(1)}px, ${ziel.y.toFixed(1)}px) scale(${skala})`;
  }

  /** Roving tabindex: nur ein Knoten ist Tab-Stopp, die Pfeiltasten wandern weiter. */
  fokusKnoten: string | null = null;

  tabStopp(k: Knoten): number {
    const aktiv = this.fokusKnoten && this.knoten.some((x) => x.id === this.fokusKnoten) ? this.fokusKnoten : this.knoten[0]?.id;
    return k.id === aktiv ? 0 : -1;
  }

  /** Klick auf einen Link in Liste oder Weg: Der Weg geht weiter. */
  imNetzWeiter(): void {
    this.verlauf.sprungAusDemNetz();
  }

  nachId(_: number, k: { id: string }): string {
    return k.id;
  }

  aktivieren(k: Knoten): void {
    if (k.zentrum) {
      this.zumKopf.emit();
      return;
    }
    const weg = wegZu(k.nachbar!);
    this.verlauf.sprungAusDemNetz();
    if (this.reduziert || typeof setTimeout === 'undefined') {
      this.router.navigate(weg);
      return;
    }
    this.wandert = k.id;
    this.cdr.markForCheck();
    setTimeout(() => this.router.navigate(weg), DAUER_MS);
  }

  taste(ereignis: KeyboardEvent, k: Knoten): void {
    if (ereignis.key === 'Enter' || ereignis.key === ' ') {
      ereignis.preventDefault();
      this.aktivieren(k);
      return;
    }
    const vor = ereignis.key === 'ArrowRight' || ereignis.key === 'ArrowDown';
    const zurueck = ereignis.key === 'ArrowLeft' || ereignis.key === 'ArrowUp';
    if (!vor && !zurueck) {
      return;
    }
    ereignis.preventDefault();
    const i = this.knoten.findIndex((x) => x.id === k.id);
    const n = this.knoten.length;
    const naechster = this.knoten[(i + (vor ? 1 : -1) + n) % n];
    this.fokusKnoten = naechster.id;
    this.cdr.detectChanges();
    (this.host.nativeElement as HTMLElement).querySelector<SVGGElement>(`[data-knoten="${naechster.id}"]`)?.focus();
  }

  zeigen(k: Knoten | null): void {
    this.vorschau = !k
      ? ''
      : k.zentrum
        ? `In der Mitte: ${k.text}`
        : `${KANTE[k.nachbar!.kante].zeichen} ${kantenSatz(k.nachbar!, this.zentrumIstAussage)}: ${k.text}`;
  }

  umschalten(art: KantenArt): void {
    if (this.aus.has(art)) {
      this.aus.delete(art);
    } else {
      this.aus.add(art);
    }
    this.aus = new Set(this.aus);
    this.legen();
  }

  ansichtWechseln(): void {
    this.liste = !this.liste;
    if (!this.liste) {
      this.legen();
    }
  }

  zurListe(): void {
    this.liste = true;
    this.cdr.markForCheck();
    setTimeout(() => (this.host.nativeElement as HTMLElement).querySelector<HTMLElement>('.liste a')?.focus());
  }

  get anFilter(): number {
    return this.arten.length - this.aus.size;
  }
}
