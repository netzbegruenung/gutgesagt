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
  Injector,
  Output,
  ViewChild,
  afterNextRender,
  inject,
} from '@angular/core';
import { CommonModule } from '@angular/common';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { NavigationStart, Router, RouterLink } from '@angular/router';

import { typEmoji, typLabel } from '../shared/content-type-registry';
import {
  BREIT_AB,
  GROSS_AB,
  Darstellung,
  Detailstufe,
  Hof,
  KANTE,
  KANTEN_ARTEN,
  KantenArt,
  LageKante,
  LageKnoten,
  NachbarnService,
  AussageNetz,
  NetzAntwort,
  NetzMitte,
  NetzNachbar,
  NetzPaar,
  DETAILSTUFEN,
  brueckenLage,
  naeheBaender,
  NaeheBand,
  brueckenRing,
  detailstufe,
  hoeheBrueckeSchmal,
  STERNBILDER_SCHMAL,
  hoefe,
  kantenSatz,
  mitAntworten,
  nachNutzung,
  naechsterMassstab,
  netzLage,
  streckeOhneKaesten,
  umbrechen,
  vorlaeufig,
  wegZu,
} from './netz';
import { Himmel, Hindernisse, Rechteck, STUFE, freieBilder, himmel, strahlen } from './himmel';
import { NEBEL_STUFE, Nebel, nebel } from './nebel';
import { NetzStandService, netzAdresse } from './netz-stand';
import { Selection, select } from 'd3-selection';
import { D3ZoomEvent, ZoomBehavior, zoom } from 'd3-zoom';

import {
  EINGEPASST,
  MASSSTAB_MAX,
  MASSSTAB_MIN,
  RING2_AB,
  Sicht,
  alsTransform,
  eingefasst,
  gleich,
  zoomen,
  zoomenAuf,
} from './netz-zoom';
import { VerlaufEintrag, VerlaufService } from './verlauf.service';
import { OVAL_GEZOOMT, OVAL_RUND, Oval, ovalFuer } from './netz-oval';
import { Vollbild } from './netz-vollbild';

/** Das, was in der Mitte steht. */
export interface NetzZentrum extends NetzMitte {
  motiv?: string | null;
}

/** Ein gezeichneter Knoten: Ziel aus der Lage, dazu der Stand im Bild (x, y, o). */
interface Knoten extends LageKnoten {
  zx: number;
  zy: number;
  zo: number;
  o: number;
  r: number;
  zeilen: string[];
  anker: 'start' | 'middle' | 'end';
  lx: number;
  ly: number;
  ansage: string;
}

interface Kante extends LageKante {
  d: string;
  /** Der Weg ohne Luecken (die Maske der Ranken waechst die ganze Linie entlang). */
  voll: string;
  o: number;
  /** Gerichtete Arten (Antwort, Variante): der kleine Pfeil an dem Ende, auf das sie zeigt; sonst leer. */
  p: string;
  /** Zu welchem Ende der Pfeil zeigt: `zu` oder `von`; null ungerichtet. */
  pfeil: 'zu' | 'von' | null;
  /** Gerichtete Arten: der Weg des wandernden Lichtpunkts in Pfeilrichtung (Sebastian 19.12.2026); sonst leer. */
  lauf: string;
}

/** So viel schwerer wiegt Flaeche auf einem Titel oder Punkt als Linie im Kasten, beim Ausweichen der Antworttitel. */
const TITEL_VOR_LINIE = 4;

/** Laenge und halbe Breite des kleinen Pfeils in Bildpunkten, je Ebene (Ring 2 feiner). */
const PFEIL: Record<1 | 2, [number, number]> = { 1: [6, 3.2], 2: [4.5, 2.4] };

/** Wie kraeftig eine Linie nach ihrer Naehe ist (Faktor auf die Strichstaerke); ohne Naehe 1. */
export function staerke(naehe: number | null): number {
  return naehe === null ? 1 : 0.75 + 0.6 * naehe;
}

/** Weicher Rand in Bildpunkten; links und rechts gleich. */
interface Blende {
  oben: number;
  unten: number;
  seite: number;
}

const DAUER_MS = 450;
/** Eine Linie durch einen Titel wiegt je Pixel Laenge so viel wie ein so hoher Streifen Ueberdeckung. */
const LINIE_IM_TITEL = 12;

/**
 * Hoehe der Buehne in Bildpunkten; im Vollbild die Hoehe des Fensters. Etwas hoeher als der Ring
 * braucht (16.12.: vorher 480/500), damit das Oval oben und unten ruhig auslaufen kann.
 */
export const HOEHE_SCHMAL = 560;
export const HOEHE_BREIT = 600;
/** Am Desktop (ab GROSS_AB) nutzt das Netz das Feld und hat beim Herauszoomen Platz. */
export const HOEHE_GROSS = 760;
/** So weit blendet das Netz an jeder Seite hoechstens aus; Beschriftetes verkuerzt den Verlauf. */
const BLENDE_HOECHSTENS = 110;
/** Gezoomt kann Beschriftetes ueberall stehen: nur ein schmaler weicher Rand. */
const BLENDE_GEZOOMT: Blende = { oben: 28, unten: 28, seite: 28 };
/** Breite eines Zeichens der Beschriftung (14 px), grosszuegig gerechnet. */
const ZEICHEN_PX = 7.5;

interface Kasten {
  l: number;
  r: number;
  o: number;
  u: number;
}
/** Deckkraft je Ebene: Ring 2 blass. Linien in Ring 1 voll, sonst fallen sie unter 3:1. */
const DECK = [1, 1, 0.55];
const KANTEN_DECK = [1, 1, 0.4];
/**
 * Spaetestens dann endet das Ranken (Masken weg), auch wenn der Browser kein animationend
 * meldet; sonst endet es mit der letzten Animation (gut 1,6 s).
 */
export const RANKEN_HOECHSTENS_MS = 8000;

/** Nicht im Bild (Stufe): weder sichtbar noch bedienbar. */
const AUS: Darstellung = { form: 'aus', titel: 'keiner', bedienbar: false };

/** Laufende Nummer fuer die IDs von Masken und Glanz, falls zwei Netze auf einer Seite stehen. */
let naechstesNetz = 0;

/** 'commentary', 'generic_text' … in den Registry-Namen; 'aussage' bleibt. */
export function artName(art: string): string {
  return art === 'aussage' ? 'Aussage' : typLabel(art);
}

export function artZeichen(art: string): string {
  return art === 'aussage' ? '💭' : typEmoji(art) || '📄';
}

/** So lange muss man auf einem Nachbarn verweilen, bis sein Netz vorgeladen wird. */
export const VORLADEN_NACH_MS = 200;

/**
 * Das Netz (GLOSSARY.md "Netz"): der aktuelle Inhalt in der Mitte, um ihn herum die
 * verbundenen Aussagen und Beitraege, dahinter blass deren Nachbarn (Ring 2). Eigenes SVG
 * ohne Bibliothek; Variante D „Punkte und Himmel“ (Klickdummy 09.12.): Aussagen als Kreis,
 * Beitraege als Quadrat, feine Linien je Art, ein leiser Sternenhimmel.
 *
 * Bedienung: Antippen, Enter oder Leertaste heben einen Nachbarn hervor (kleine Karte mit
 * „Öffnen“), ein zweites Mal oeffnet ihn und rueckt ihn in die Mitte, ohne die Seite neu
 * aufzubauen: Das Netz gleitet sofort um (die Nachbarn des Ziels sind aus Ring 2
 * schon bekannt), die Adresse wechselt per Router, kommt das echte Netz, gleitet es an seinen
 * Platz. Das Netz steht im Rahmen von Aussage- und Beitragsseite (NetzRahmenComponent) und
 * bleibt beim Wechsel zwischen ihnen stehen, auch bei Zurueck/Vor. Pfeiltasten wandern durch Mitte und Ring 1; Enter auf der Mitte springt zum
 * Seitenkopf. Daneben dieselben Verbindungen als Liste, eine leise Zeichenerklärung (nicht
 * klickbar, seit 17.12.2026 statt der Legende zum Ein- und Ausblenden) und der Weg bisher. Mit reduzierter Bewegung springt das Netz ohne Animation.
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
  /** Starke Paare zwischen Nachbarn (GLOSSARY.md "Naehe"): ziehen sich an, ohne Linie. */
  @Input() paare: NetzPaar[] = [];
  /**
   * Alle Antworten der Aussage in der Mitte, mit Nutzung (Aussageseite, Startseite): Daraus waehlt
   * das Sternbild die meistgenutzten, weitere liegen innen und erscheinen erst ab Ebene 2 (der Rest
   * nur in der Liste der Seite). Ohne sie zaehlen die Nachbarn.
   */
  @Input() antworten: NetzAntwort[] = [];
  /**
   * Der Inhalt dieser Seite, wenn er nicht in der Mitte steht (Beitragsseite: das Sternbild seiner
   * Aussage, der Beitrag darin deutlich hervorgehoben). Enter auf ihm springt zum Seitenkopf.
   */
  @Input() hier: string | null = null;
  /**
   * Beitragsseite, Beitrag antwortet auf mehrere Aussagen (Entscheidung 17.12.): je Aussage ein
   * Sternbild nebeneinander, der Beitrag in der Mitte als Bruecke (brueckenLage). Ab zwei; mit
   * einer Aussage bleibt es beim Sternbild dieser Aussage.
   */
  @Input() sternbilder: AussageNetz[] = [];
  /**
   * Nach dem Einstieg von einer Karte (Variante A): Die Verbindungen wachsen wie Ranken aus der
   * Mitte, die Nachbarn oeffnen sich wie Knospen. Nur beim ersten Zeichnen, nie bei weniger Bewegung.
   */
  @Input() ranken = false;
  /** Enter auf der Mitte: Die Seite setzt den Fokus auf ihren Kopf. */
  @Output() zumKopf = new EventEmitter<void>();
  /**
   * Die Mitte fuehrt zu ihrer Seite statt zum Kopf (Startseite, start-netz-voll.component.ts): Das
   * Netz steht dort ohne Knopf darunter, die Mitte ist der Weg zur Aussage. Klick, Enter und
   * Antippen auch der Beschriftung melden zumKopf; die Seite navigiert.
   */
  @Input() mitteOeffnet = false;

  @ViewChild('buehne') buehne?: ElementRef<HTMLElement>;
  @ViewChild('rahmen') rahmen?: ElementRef<HTMLElement>;
  @ViewChild('ansicht') ansicht?: ElementRef<HTMLElement>;

  readonly arten = KANTEN_ARTEN;
  readonly kante = KANTE;
  readonly artName = artName;
  readonly artZeichen = artZeichen;
  readonly wegZu = wegZu;
  readonly staerke = staerke;
  readonly strahlen = strahlen;

  liste = false;
  breite = 600;
  hoehe = HOEHE_SCHMAL;
  /** Weicher Rand (Bildpunkte): endet, bevor Mitte und Ring 1 mit Beschriftung beginnen. */
  private blende: Blende = { oben: 0, unten: 0, seite: 0 };
  /** Das Oval fuer eingepasst und kleiner (ovalRechnen). */
  private ovalJetzt: Oval = OVAL_RUND;
  /** Was gerade in der Mitte steht; nach einem Klick schon das Ziel, bevor die Seite es hat. */
  mitte: NetzMitte | null = null;
  /** Mehrere Sternbilder mit der Mitte als Bruecke; nach einem Klick in die Mitte vorbei. */
  bruecke = false;
  ring: NetzNachbar[] = [];
  knoten: Knoten[] = [];
  /** Knoten, die gerade ausblenden (nicht bedienbar, nicht mitgezaehlt). */
  gehende: Knoten[] = [];
  kanten: Kante[] = [];
  /** Zarte Hoefe hinter Nachbarn mit gemeinsamem Thema; folgen den Knoten beim Gleiten. */
  hoefe: (Hof & { nebel: Nebel })[] = [];
  /** Bruecke: ein Nebelband um je zwei nahe Sternbilder (netz.ts naeheBaender). */
  baender: NaeheBand[] = [];
  private nebelGross = 0;
  /** Der Sternenhimmel dahinter (Zierde) und welche seiner Sternbilder das Netz frei laesst. */
  himmel: Himmel = { sterne: [], bilder: [] };
  freieBilder = new Set<number>();
  readonly stufe = STUFE;
  /** Zeilenabstand der Beschriftung. */
  zeile = 17;
  vorschau = '';
  /** Fuer Screenreader: was nach einem Wechsel in der Mitte steht (der Fokus bleibt am Knoten). */
  ansage = '';
  private vorladenZeit: ReturnType<typeof setTimeout> | undefined;
  private himmelFuer = '';
  /** Die Ranken wachsen gerade (Masken an den Verbindungen, Knospen an den Knoten). */
  rankt = false;
  private gerankt = false;
  private gemerkt: string | null = null;
  private lauf = 0;
  private gehendeKanten: Kante[] = [];
  private readonly praefix = `netz-${naechstesNetz++}`;

  readonly verlauf = inject(VerlaufService);
  private readonly router = inject(Router);
  private readonly cdr = inject(ChangeDetectorRef);
  private readonly host = inject(ElementRef<HTMLElement>);
  private readonly destroyRef = inject(DestroyRef);
  private readonly zone = inject(NgZone);
  private readonly vorrat = inject(NachbarnService);
  private readonly stand = inject(NetzStandService);
  private readonly injector = inject(Injector);
  /** Zurueck/Vor mit Fokus im Netz: Kommt diese Mitte, geht der Fokus auf ihren Knoten. */
  private fokusFolgt: string | null = null;
  /** Der Ausschnitt (Zoom); eingepasst bei jeder neuen Mitte. */
  sicht: Sicht = EINGEPASST;
  /** Das Mausrad zoomt erst nach einem Klick ins Netz; ein Klick daneben oder Escape gibt es der Seite zurueck. */
  radAn = false;

  constructor() {
    this.destroyRef.onDestroy(() => {
      this.lauf++;
      clearTimeout(this.vorladenZeit);
    });
    // Zurueck/Vor zwischen Seiten mit Netz: sofort umruecken wie beim Klick, ohne zu navigieren
    this.stand.vorruecken.pipe(takeUntilDestroyed(this.destroyRef)).subscribe(({ id, fokus }) => {
      this.fokusFolgt = fokus ? id : null;
      const k = this.knoten.find((x) => x.id === id && x.id !== this.seitenKnoten);
      if (k && !k.hinweis) {
        this.ruecken(k, fokus);
      }
    });
    // Wechselt die Seite, waehrend das Overlay offen ist: zu, ohne toten Zurueck-Schritt (netz-vollbild.ts)
    this.router.events.pipe(takeUntilDestroyed(this.destroyRef)).subscribe((e) => {
      if (e instanceof NavigationStart) {
        this.vollbild?.verlassen();
      }
    });
  }

  get zentrumIstAussage(): boolean {
    return this.mitte?.art === 'aussage';
  }

  get schmal(): boolean {
    return this.breite < BREIT_AB;
  }

  get glanzId(): string {
    return `${this.praefix}-glanz`;
  }

  /** Der feine Schein um einen Knoten, in seiner Farbe. */
  scheinId(art: string): string {
    return `${this.praefix}-schein-${art === 'aussage' || art === 'stern' ? art : 'beitrag'}`;
  }

  get weltTransform(): string {
    const { k, x, y } = this.sicht;
    return `translate(${x}px, ${y}px) scale(${k})`;
  }

  /** Ab 1,5× ist der aeussere Ring beschriftet und bedienbar. */
  get ring2Offen(): boolean {
    return this.sicht.k >= RING2_AB - 1e-6;
  }

  /** Der weiche Rand, wie er gerade gilt. */
  get rand(): Blende {
    return this.vergroessert ? BLENDE_GEZOOMT : this.blende;
  }

  /**
   * Das Oval des weichen Rands, wie es gerade gilt: eingepasst und kleiner gerechnet aus dem, was
   * beschriftet ist (ovalFuer), vergroessert ein weites festes Oval.
   */
  get oval(): Oval {
    return this.vergroessert ? OVAL_GEZOOMT : this.ovalJetzt;
  }

  get kannGroesser(): boolean {
    return this.sicht.k < MASSSTAB_MAX - 1e-6;
  }

  get kannKleiner(): boolean {
    return this.sicht.k > MASSSTAB_MIN + 1e-6;
  }

  /** Nicht eingepasst (groesser, kleiner oder verschoben): Einpassen hat etwas zu tun. */
  get gezoomt(): boolean {
    return !gleich(this.sicht, EINGEPASST);
  }

  /** Groesser als eingepasst: Dann zieht auch ein Finger das Netz, und Beschriftetes kann ueberall stehen. */
  get vergroessert(): boolean {
    return this.sicht.k > 1 + 1e-6;
  }

  /** Der Himmel waechst mit, schrumpft aber nicht: kleiner als eingepasst bliebe sonst ein leerer Rand. */
  get himmelSicht(): Sicht {
    return this.sicht.k < 1 ? EINGEPASST : this.sicht;
  }

  /**
   * Die Detailstufe zum jetzigen Massstab (semantischer Zoom, netz.ts DETAILSTUFEN): Sie entscheidet,
   * wie Kern, Rand und zweite Ebene erscheinen; die Lage bleibt dieselbe.
   */
  get detail(): Detailstufe {
    return detailstufe(this.sicht.k, this.mitRand, this.mitKernWeiter);
  }

  /** Je Neuzeichnung (legen) einmal gerechnet: Knoten nach ID, Stand der Lage. */
  private jeId = new Map<string, Knoten>();
  /** Es gibt Nachbarn am Rand (ohne den Hinweis) bzw. weitere Antworten innen (Ebene 2). */
  private mitRand = false;
  private mitKernWeiter = false;
  /** Je Rolle der erste Knoten in der Reihenfolge der Lage (der meistgenutzte), nicht im DOM. */
  private ersterJe = new Map<string, string>();

  private knotenSetzen(knoten: Knoten[], lage: LageKnoten[]): void {
    this.knoten = knoten;
    this.jeId = new Map(knoten.map((k) => [k.id, k]));
    this.mitRand = knoten.some((x) => x.rolle === 'rand' && !x.hinweis);
    this.mitKernWeiter = knoten.some((x) => x.rolle === 'kern' && x.ebene === 2);
    this.ersterJe = new Map();
    for (const k of lage) {
      // Mehrere Sternbilder: je Sternbild seine meistgenutzte Antwort (die Aussage traegt ihren Titel ohnehin)
      const schluessel = this.ersterSchluessel(k);
      if (!k.hinweis && !k.kopf && !this.ersterJe.has(schluessel)) {
        this.ersterJe.set(schluessel, k.id);
      }
    }
  }

  private ersterSchluessel(k: Pick<LageKnoten, 'rolle' | 'bild'>): string {
    return k.bild === undefined ? k.rolle : `${k.rolle}:${k.bild}`;
  }

  /** Wie ein Knoten in der jetzigen Stufe erscheint; Nahsicht (ab RING2_AB) macht Ring 2 voll. */
  darstellung(k: Knoten): Darstellung {
    if (k.rolle === 'mitte') {
      return { form: 'voll', titel: 'alle', bedienbar: true };
    }
    if (k.id === this.hierJetzt && k.tiefe > 0) {
      // Der Inhalt dieser Seite bleibt in jeder Stufe deutlich: voll und mit Titel
      return { form: 'voll', titel: 'alle', bedienbar: true };
    }
    if (k.kopf && this.detail.ebene < 3) {
      // Mehrere Sternbilder: Ihre Aussagen bleiben stehen, solange die Sternbilder im Bild sind
      return { form: 'voll', titel: 'alle', bedienbar: true };
    }
    if (k.hinweis) {
      // Der stumme Hinweis gilt, solange draussen etwas verborgen ist (Ebene 1)
      return this.detail.ebene < 2 ? { form: 'blass', titel: 'keiner', bedienbar: true } : AUS;
    }
    if (k.ebene > this.detail.ebene) {
      return AUS;
    }
    if (k.rolle === 'weiter' && this.ring2Offen) {
      return { form: 'voll', titel: 'alle', bedienbar: true };
    }
    if (k.rolle === 'weiter' && k.eltern && this.jeId.get(k.eltern)?.rolle === 'kern') {
      return this.detail.geschwister;
    }
    return this.detail.rollen[k.rolle];
  }

  /**
   * Ob der Knoten in dieser Stufe seinen Titel zeigt („erster“: nur der meistgenutzte des Kerns, nach
   * der Reihenfolge der Lage; die DOM-Reihenfolge bleibt fuer den Fokus stabil und sagt darueber nichts).
   */
  titelSichtbar(k: Knoten): boolean {
    if (!k.zeilen.length) {
      return false;
    }
    // Was erst beim Herauszoomen dazukommt, bleibt ohne Titel (Karte, Liste und Ansage nennen ihn)
    if (k.ebene > 1) {
      return false;
    }
    const titel = this.darstellung(k).titel;
    return titel === 'alle' || (titel === 'erster' && this.ersterJe.get(this.ersterSchluessel(k)) === k.id);
  }

  /** Mit Tastatur, Screenreader und Zeiger erreichbar, je nach Stufe. */
  bedienbar(k: Knoten): boolean {
    return this.darstellung(k).bedienbar;
  }

  /** Ein Schritt mit Knopf oder Taste: auf den fokussierten Knoten, sonst um die Mitte der Buehne. */
  zoomSchritt(richtung: 1 | -1): void {
    // Unterhalb von 1 je Schritt eine Detailstufe, darueber wie bisher je Schritt ZOOM_STUFE
    const k = naechsterMassstab(this.sicht.k, richtung);
    const fokus = this.knoten.find((x) => x.id === this.fokusKnoten && this.istFokussiert(x.id));
    const neu =
      fokus && richtung > 0
        ? zoomenAuf(this.sicht, k, { x: fokus.x, y: fokus.y }, this.breite, this.hoehe)
        : zoomen(this.sicht, k, { x: this.breite / 2, y: this.hoehe / 2 }, this.breite, this.hoehe);
    this.sichtSetzen(neu, true);
  }

  einpassen(): void {
    this.sichtSetzen(EINGEPASST, true);
  }

  /** d3-zoom an der Buehne: Mausrad (nach Klick ins Netz), Ziehen, Zwei-Finger-Zoom. */
  private zoomer: ZoomBehavior<SVGSVGElement, unknown> | null = null;
  private zoomFlaeche: Selection<SVGSVGElement, unknown, null, undefined> | null = null;

  /**
   * Gesten ueber d3-zoom, gerechnet mit netz-zoom.ts (Grenzen ueber `constrain`). d3 haelt nur den
   * Stand der Geste; die Sicht gehoert dieser Komponente, Knoepfe und Tasten gleichen d3 nach.
   * Ausserhalb der Zone: Jede Geste prueft nur dieses Netz, nicht die ganze App.
   */
  private gestenAnmelden(svg: SVGSVGElement): void {
    const zoomer = zoom<SVGSVGElement, unknown>()
      .scaleExtent([MASSSTAB_MIN, MASSSTAB_MAX])
      .constrain((t) => alsTransform(eingefasst({ k: t.k, x: t.x, y: t.y }, this.breite, this.hoehe)))
      .clickDistance(4)
      // Immer auf Beruehrung hoeren (auch Geraete, die maxTouchPoints nicht melden); ohne Finger kommt nichts
      .touchable(() => true)
      .filter((e: Event) => {
        if (this.liste) {
          return false;
        }
        // Das Rad gehoert der Seite, bis man ins Netz klickt; danach auch die Trackpad-Geste
        // (sie kommt als Rad mit Strg), vorher bleibt Strg+Rad der Browser-Zoom
        if (e.type === 'wheel') {
          return this.radAn;
        }
        // Eingepasst rollt ein Finger die Seite; zwei Finger zoomen, gezoomt zieht auch einer
        if (e.type === 'touchstart') {
          return (e as TouchEvent).touches.length > 1 || this.sicht.k > 1;
        }
        // Ziehen mit der Maus nur gezoomt (eingepasst gibt es nichts zu verschieben)
        return !(e as MouseEvent).ctrlKey && !(e as MouseEvent).button && this.sicht.k > 1;
      })
      .on('zoom', (e: D3ZoomEvent<SVGSVGElement, unknown>) => {
        // Nur Gesten; das Nachgleichen (Knopf, Taste, neue Mitte) setzt die Sicht selbst
        if (!e.sourceEvent || this.weg) {
          return;
        }
        const t = e.transform;
        this.sichtSetzen({ k: t.k, x: t.x, y: t.y });
        // Ein Bild je Frame, auch wenn Maus oder Finger oefter melden
        if (!this.bildAngefragt) {
          this.bildAngefragt = true;
          requestAnimationFrame(() => {
            this.bildAngefragt = false;
            if (!this.weg) {
              this.cdr.detectChanges();
            }
          });
        }
      });
    const flaeche = select(svg);
    this.zone.runOutsideAngular(() => flaeche.call(zoomer).on('dblclick.zoom', null));
    this.zoomer = zoomer;
    this.zoomFlaeche = flaeche;
    this.destroyRef.onDestroy(() => {
      this.weg = true;
      flaeche.on('.zoom', null);
    });
  }

  /** Nach dem Abbau: Reste einer laufenden Geste (Fenster-Listener von d3) zeichnen nichts mehr. */
  private weg = false;
  private bildAngefragt = false;

  /** d3 auf den Stand der Sicht bringen, ohne ein Ereignis fuer eine Geste. */
  private gestenNachziehen(): void {
    const flaeche = this.zoomFlaeche;
    if (flaeche && this.zoomer) {
      this.zone.runOutsideAngular(() => this.zoomer!.transform(flaeche, alsTransform(this.sicht)));
    }
  }

  /** Knopf und Taste gleiten (CSS-Uebergang), das Mausrad nicht. */
  sanft = false;
  /** Bis wann das Bild gerade gleitet (dann zeichnet gleiten() die Linien). */
  private gleitetBis = 0;

  private sichtSetzen(neu: Sicht, sanft = false): void {
    const warOffen = this.ring2Offen;
    const warKleiner = this.sicht.k < 1;
    const stufeVorher = this.detail.id;
    this.sicht = neu;
    const stufeNeu = this.detail.id !== stufeVorher;
    if (stufeNeu) {
      // Andere Stufe, andere Titel: Rand und Oval richten sich nach dem, was jetzt beschriftet ist,
      // die Gegenden nach dem, was jetzt im Bild ist
      this.blende = this.raender();
      this.knotenNachStufe();
      this.linien(1);
    }
    if (warKleiner || neu.k < 1 || stufeNeu) {
      this.ovalJetzt = this.ovalRechnen();
    }
    this.sanft = sanft && !this.reduziert;
    if (sanft) {
      this.gestenNachziehen();
      if (stufeNeu) {
        // Knopf und Taste: die neue Stufe ansagen (Gesten nicht, sie wechseln laufend)
        this.ansage = `Zoom: ${this.detail.name}`;
      }
    }
    // Die Linien enden am Rand der Knoten, die ihre Groesse auf dem Bildschirm behalten; gleitet
    // das Bild gerade, zeichnet sie das naechste Bild ohnehin (und die gemerkten bleiben ganz)
    if (Date.now() >= this.gleitetBis) {
      this.linien(1);
    }
    const fokusWeg = this.knoten.some((x) => x.id === this.fokusKnoten && !this.bedienbar(x));
    if ((warOffen !== this.ring2Offen || stufeNeu) && fokusWeg) {
      // Der Fokus stand auf einem Knoten, der in dieser Stufe nicht bedienbar ist: zurueck zur Mitte
      const hatteFokus = this.istFokussiert(this.fokusKnoten ?? '');
      const mitte = this.knoten.find((x) => x.tiefe === 0);
      this.fokusKnoten = mitte?.id ?? null;
      if (mitte && hatteFokus) {
        this.cdr.detectChanges();
        this.knotenElement(mitte.id)?.focus({ preventScroll: true });
      }
    }
    this.cdr.markForCheck();
  }

  /** Gezoomt: Steht der Knoten nicht im Ausschnitt (mit Rand fuer die Beschriftung), rueckt er in die Mitte. */
  private imBlick(k: Knoten): void {
    if (this.sicht.k <= 1) {
      return;
    }
    const x = k.zx * this.sicht.k + this.sicht.x;
    const y = k.zy * this.sicht.k + this.sicht.y;
    const rand = 0.2;
    if (x < this.breite * rand || x > this.breite * (1 - rand) || y < this.hoehe * rand || y > this.hoehe * (1 - rand)) {
      this.sichtSetzen(zoomenAuf(this.sicht, this.sicht.k, { x: k.zx, y: k.zy }, this.breite, this.hoehe), true);
    }
  }

  private istFokussiert(id: string): boolean {
    return typeof document !== 'undefined' && document.activeElement?.getAttribute('data-knoten') === id;
  }

  /** Die Nachbarn je Art fuer die Liste; Antworten wie im Sternbild meistgenutzt zuerst. */
  get gruppen(): { art: KantenArt; nachbarn: NetzNachbar[] }[] {
    return this.arten
      .map((art) => {
        const je = this.ring.filter((n) => n.kante === art);
        return { art, nachbarn: art === 'antwort' ? nachNutzung(je) : je };
      })
      .filter((g) => g.nachbarn.length);
  }

  /**
   * Bruecke: je Aussage ihre Antworten fuer die Liste (Textalternative zum Bild, Review #1089),
   * meistgenutzt zuerst, ohne diese Seite. Eine geteilte Antwort steht unter jeder ihrer Aussagen.
   */
  get brueckenGruppen(): { id: string; text: string; nachbarn: NetzNachbar[] }[] {
    if (!this.bruecke) {
      return [];
    }
    return this.ring
      .filter((n) => n.kante === 'antwort' && n.art === 'aussage')
      .map((a) => ({
        id: a.id,
        text: a.text,
        nachbarn: nachNutzung((a.weiter ?? []).filter((w) => w.kante === 'antwort' && w.id !== this.mitte?.id)),
      }))
      .filter((g) => g.nachbarn.length);
  }

  /**
   * Wie viele Punkte im Ring 1 mit dieser Art verbunden sind (Zusatz der Zeichenerklärung für
   * Screenreader). 0 entfällt dort: Die Linie steht dann weiter außen (etwa Varianten am Beitrag).
   */
  anzahl(art: KantenArt): number {
    return this.ring.filter((n) => n.kante === art).length;
  }

  /** Die Punkte, die gerade im Bild sind, fuer die Zeichenerklaerung: Aussage (Kreis), Beitrag (Quadrat). */
  get zeichenPunkte(): { art: 'aussage' | 'beitrag'; name: string }[] {
    const da = this.knoten.filter((k) => !k.hinweis && this.darstellung(k).form !== 'aus');
    return [
      ...(da.some((k) => k.art === 'aussage') ? [{ art: 'aussage' as const, name: 'Aussage' }] : []),
      ...(da.some((k) => k.art !== 'aussage') ? [{ art: 'beitrag' as const, name: 'Beitrag' }] : []),
    ];
  }

  /**
   * Die Zeichenerklaerung unter dem Netz (Entscheidung 17.12.: kein Filter mehr, der Zoom ist der
   * einzige Regler): nur die Arten, deren Linien gerade im Bild zu sehen sind, in der Reihenfolge
   * der Arten. null: keine, dann auch keine Erklaerung.
   */
  get zeichen(): KantenArt[] | null {
    const sichtbar = new Set(this.kanten.filter((k) => k.d && this.kantenForm(k) !== 'aus').map((k) => k.art));
    const arten = this.arten.filter((a) => sichtbar.has(a));
    return arten.length ? arten : null;
  }

  get bisher(): VerlaufEintrag[] {
    return this.verlauf.eintraege().slice(-5);
  }

  ngOnChanges(): void {
    if (!this.zentrum) {
      return;
    }
    if (this.gemerkt !== this.zentrum.id) {
      this.verlauf.merken({ id: this.zentrum.id, art: this.zentrum.art, text: this.zentrum.text });
      this.gemerkt = this.zentrum.id;
    }
    const erstes = !this.knoten.length;
    if (this.mitte && this.mitte.id !== this.zentrum.id) {
      // Jede neue Mitte steht eingepasst da (auch nach Zurueck/Vor, Liste, Weg), zugeklappt und ohne Auswahl
      this.sicht = EINGEPASST;
      this.sanft = false;
      this.gestenNachziehen();
      this.neuBeginnen();
    }
    this.mitte = { id: this.zentrum.id, art: this.zentrum.art, text: this.zentrum.text };
    this.hierJetzt = this.hier ?? null;
    this.bruecke = this.zentrum.art !== 'aussage' && (this.sternbilder?.length ?? 0) >= 2;
    this.ring = this.bruecke
      ? brueckenRing(this.nachbarn ?? [], this.sternbilder, this.zentrum.id)
      : this.zentrum.art === 'aussage'
        ? mitAntworten(this.nachbarn ?? [], this.antworten)
        : (this.nachbarn ?? []);
    this.fokusNachholen();
    if (!erstes) {
      // Neues Netz (nach einem Klick, aus Liste oder Weg, Zurueck/Vor): vom jetzigen Bild aus gleiten
      this.legen(true);
      return;
    }
    this.legen(false);
    if (this.ranken && !this.gerankt && !this.reduziert) {
      this.rankenLassen();
    }
  }

  /** ID der Maske, unter der die Verbindung i waechst. */
  /** Der Lichtpunkt behaelt beim Zoom seine Groesse auf dem Bildschirm (wie die Knoten). */
  lichtRadius(): number {
    return 2.6 / this.sicht.k;
  }

  maskeId(i: number): string {
    return `${this.praefix}-ranke-${i}`;
  }

  /**
   * Die Knoten stehen gleich an ihrem Platz; die Verbindungen wachsen per stroke-dashoffset
   * einer Maske, danach faellt die Maske weg.
   */
  private rankenLassen(): void {
    this.gerankt = true;
    this.rankt = true;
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
    // Ein Klick neben das Netz gibt das Mausrad der Seite zurueck
    const daneben = (e: PointerEvent) => {
      if (this.radAn && !this.buehne?.nativeElement.contains(e.target as Node)) {
        this.zone.run(() => {
          this.radAn = false;
          this.cdr.markForCheck();
        });
      }
    };
    this.zone.runOutsideAngular(() => document.addEventListener('pointerdown', daneben, true));
    this.destroyRef.onDestroy(() => document.removeEventListener('pointerdown', daneben, true));
    const buehne = this.buehne?.nativeElement;
    if (!buehne) {
      return;
    }
    // Das Rad nicht passiv (sonst kein preventDefault) und ausserhalb der Zone: gewoehnliches
    // Rollen der Seite ueber dem Netz loest keine Pruefung der App aus
    const svg = buehne.querySelector<SVGSVGElement>('svg.graf');
    if (svg) {
      this.gestenAnmelden(svg);
    }
    const rahmen = this.rahmen?.nativeElement;
    if (rahmen) {
      let warOffen = false;
      const vollbild = new Vollbild(rahmen, () =>
        this.zone.run(() => {
          this.cdr.detectChanges();
          // Erst nach dem Umbau messen: Im Vollbild fuellt das Feld das Fenster
          this.groesseMessen();
          if (vollbild.offen !== warOffen) {
            warOffen = vollbild.offen;
            this.vollbildFokus(rahmen, vollbild.offen);
          }
        }),
      );
      this.vollbild = vollbild;
      this.destroyRef.onDestroy(() => vollbild.abbauen());
    }
    if (typeof ResizeObserver === 'undefined') {
      return;
    }
    const beobachter = new ResizeObserver(() => this.groesseMessen());
    beobachter.observe(buehne);
    const feld = buehne.querySelector<HTMLElement>('.feld');
    if (feld) {
      beobachter.observe(feld);
    }
    this.destroyRef.onDestroy(() => beobachter.disconnect());
  }

  /** Vollbild (Knopf unten rechts): Fullscreen-API, sonst ein Overlay ueber das Fenster. */
  private vollbild: Vollbild | null = null;
  /** Im Vollbild die gemessene Hoehe des Felds. */
  private vollHoehe = 0;

  get vollbildOffen(): boolean {
    return !!this.vollbild?.offen;
  }

  vollbildUmschalten(): void {
    this.vollbild?.umschalten();
  }

  /**
   * Beim Oeffnen der Fokus auf „Schliessen“, beim Schliessen zurueck auf den Vollbild-Knopf, wenn er
   * im Netz war oder mit dem Schliessen-Knopf verloren ging (sonst nicht wegnehmen).
   */
  private vollbildFokus(rahmen: HTMLElement, offen: boolean): void {
    if (offen) {
      rahmen.querySelector<HTMLElement>('.vollbild-zu')?.focus({ preventScroll: true });
      return;
    }
    const aktiv = document.activeElement;
    if (!aktiv || aktiv === document.body || rahmen.contains(aktiv)) {
      rahmen.querySelector<HTMLElement>('.vollbild-knopf')?.focus({ preventScroll: true });
    }
  }

  /** Die Hoehe der Buehne: im Vollbild das Feld, sonst fest nach der Breite. */
  private zielHoehe(): number {
    if (this.vollbildOffen && this.vollHoehe > 0) {
      return this.vollHoehe;
    }
    if (this.schmal) {
      // Mehrere Sternbilder stehen am Handy untereinander: hoeher
      return this.bruecke ? hoeheBrueckeSchmal(Math.min(STERNBILDER_SCHMAL, this.ring.filter((n) => n.kante === 'antwort' && n.art === 'aussage').length)) : HOEHE_SCHMAL;
    }
    return this.breite >= GROSS_AB ? HOEHE_GROSS : HOEHE_BREIT;
  }

  /** Breite (und im Vollbild Hoehe) messen; aendert sie sich, neu legen. */
  private groesseMessen(): void {
    const buehne = this.buehne?.nativeElement;
    if (!buehne || this.weg) {
      return;
    }
    const breite = buehne.clientWidth;
    const feld = buehne.querySelector<HTMLElement>('.feld');
    const vollHoehe = this.vollbildOffen ? Math.round(feld?.clientHeight ?? 0) : 0;
    const breiteNeu = !!breite && Math.abs(breite - this.breite) > 4;
    if (!breiteNeu && Math.abs(vollHoehe - this.vollHoehe) <= 4) {
      return;
    }
    if (breiteNeu) {
      this.breite = breite;
    }
    this.vollHoehe = vollHoehe;
    // Der Ausschnitt rechnet in Bildpunkten der Buehne: an die neue Groesse anpassen
    this.sicht = eingefasst(this.sicht, this.breite, this.zielHoehe());
    this.gestenNachziehen();
    this.legen(false);
    this.cdr.markForCheck();
  }

  private get reduziert(): boolean {
    return typeof window !== 'undefined' && !!window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
  }

  /**
   * Lage, Beschriftung und Linien neu (neues Netz, Filter, andere Breite). Mit `sanft` gleitet
   * das Bild vom jetzigen Stand dorthin; neue Knoten wachsen aus ihrem Nachbarn, gehende
   * blenden aus. Sonst steht es gleich da.
   */
  legen(sanft: boolean): void {
    if (!this.mitte) {
      return;
    }
    this.hoehe = this.zielHoehe();
    // Der Himmel haengt nur an der Groesse: sonst baut jeder Filter und Wechsel ihn neu
    if (this.himmelFuer !== `${this.breite}x${this.hoehe}`) {
      this.himmel = himmel(this.breite, this.hoehe);
      this.himmelFuer = `${this.breite}x${this.hoehe}`;
    }
    const alt = new Map(this.knoten.map((k) => [k.id, { x: k.x, y: k.y, o: k.o }]));
    const lage = this.bruecke
      ? brueckenLage(this.mitte, this.ring, this.breite, this.hoehe, this.paare ?? [])
      : netzLage(this.mitte, this.ring, this.breite, this.hoehe, this.paare ?? [], this.hierJetzt);
    this.lageText = new Map(lage.knoten.map((k) => [k.id, k.text]));
    const vorher = this.knoten;
    // Stabile Reihenfolge im DOM: Wer bleibt, bleibt an seiner Stelle (sonst verschiebt ngFor
    // das Element, und ein fokussierter Knoten verliert den Fokus); Neue kommen hinten dazu.
    // Was nach Nutzung zaehlt (Titel „erster“), nimmt die Reihenfolge der Lage (knotenSetzen).
    const stelle = new Map(vorher.map((k, i) => [k.id, i]));
    this.knotenSetzen(
      this.titelnAusweichen(lage.knoten.map((k) => this.knotenAus(k)), lage.kanten).sort((a, b) => (stelle.get(a.id) ?? Infinity) - (stelle.get(b.id) ?? Infinity)),
      lage.knoten,
    );
    this.kanten = lage.kanten.map((k) => ({ ...k, d: '', voll: '', o: 0, p: '', lauf: '', pfeil: this.pfeilFuer(k) }));
    this.baender = this.bruecke ? naeheBaender(lage, this.paare ?? [], this.schmal) : [];
    this.blende = this.raender();
    this.ovalJetzt = this.ovalRechnen();
    this.freieBilder = freieBilder(this.himmel.bilder, this.hindernisse());
    const bleiben = new Set(this.knoten.map((k) => k.id));
    this.gehende = sanft ? vorher.filter((k) => !bleiben.has(k.id)).map((k) => ({ ...k, zo: 0 })) : [];
    this.gehendeKanten = [];
    if (!sanft || this.reduziert || !vorher.length) {
      this.gehende = [];
      for (const k of this.knoten) {
        k.x = k.zx;
        k.y = k.zy;
        k.o = k.zo;
      }
      this.linien(1);
      this.lauf++;
      return;
    }
    const neueKanten = new Set(this.kanten.map((k) => k.id));
    this.gehendeKanten = this.alteKanten.filter((k) => !neueKanten.has(k.id));
    const start = new Map(alt);
    for (const k of this.knoten) {
      if (!start.has(k.id)) {
        // Neu: waechst aus seinem Nachbarn (dessen alter Ort), sonst blendet es am Platz auf
        const von = (k.eltern && alt.get(k.eltern)) || { x: k.zx, y: k.zy };
        start.set(k.id, { x: von.x, y: von.y, o: 0 });
      }
    }
    for (const g of this.gehende) {
      // Gehende ruecken etwas nach aussen
      g.zx = g.x + (g.x - this.breite / 2) * 0.25;
      g.zy = g.y + (g.y - this.hoehe / 2) * 0.25;
    }
    this.gleiten(start, true);
  }

  /** Wo die Beschriftung eines Knotens am Ziel steht, gemessen um den Knoten. */
  private textfeld(k: Knoten): Rechteck {
    if (!this.titelSichtbar(k)) {
      return { links: 0, rechts: 0, oben: 0, unten: 0 };
    }
    const breite = Math.max(0, ...k.zeilen.map((z) => z.length)) * ZEICHEN_PX;
    const links = k.lx - (k.anker === 'start' ? 0 : k.anker === 'end' ? breite : breite / 2);
    return { links, rechts: links + breite, oben: k.ly - 14, unten: k.ly + (k.zeilen.length - 1) * this.zeile + 5 };
  }

  /** Alles, dem die Sternbilder ausweichen: Verbindungen (mit ihren Knoten) und Beschriftungen am Ziel. */
  private hindernisse(): Hindernisse {
    const wo = new Map(this.knoten.map((k) => [k.id, { x: k.zx, y: k.zy }]));
    return {
      strecken: this.kanten.map((k) => [wo.get(k.von)!, wo.get(k.zu)!]),
      flaechen: this.knoten.map((k) => {
        const t = this.textfeld(k);
        // Ring 2 ist erst gezoomt beschriftet; dann ist seine Schrift in der Welt entsprechend kleiner
        const f = k.tiefe === 2 ? 1 / RING2_AB : 1;
        return { links: k.zx + t.links * f, rechts: k.zx + t.rechts * f, oben: k.zy + t.oben * f, unten: k.zy + t.unten * f };
      }),
    };
  }

  /** Der Platz um Mitte, Ring 1 (mit Fokusring und Beschriftung) und Hofnamen, gedeckelt. */
  private raender(): Blende {
    let oben = BLENDE_HOECHSTENS;
    let unten = BLENDE_HOECHSTENS;
    let seite = BLENDE_HOECHSTENS;
    for (const k of this.knoten.filter((x) => x.tiefe < 2 && this.darstellung(x).form !== 'aus')) {
      const t0 = this.titelSichtbar(k);
      oben = Math.min(oben, k.zy - k.r - 10, t0 ? k.zy + k.ly - 14 : Infinity);
      unten = Math.min(unten, this.hoehe - (k.zy + k.r + 10), t0 ? this.hoehe - (k.zy + k.ly + (k.zeilen.length - 1) * this.zeile + 5) : Infinity);
      const t = this.textfeld(k);
      const halb = k.r + 10;
      seite = Math.min(seite, k.zx + Math.min(-halb, t.links), this.breite - (k.zx + Math.max(halb, t.rechts)));
    }
    if (this.hofNamen) {
      // Auch die Namen der Hoefe bleiben lesbar (Lage wie im Template, am Ziel statt unterwegs)
      for (const h of hoefe(this.knoten.filter((k) => this.darstellung(k).form !== 'aus').map((k) => ({ ...k, x: k.zx, y: k.zy }))).filter((x) => x.name)) {
        oben = Math.min(oben, h.y + h.ry - 6 - 12);
        unten = Math.min(unten, this.hoehe - (h.y + h.ry - 6 + 5));
      }
    }
    const ganz = (wert: number) => Math.max(0, Math.floor(wert));
    return { oben: ganz(oben), unten: ganz(unten), seite: ganz(seite) };
  }

  /**
   * Das Oval um alles, was beschriftet ist: die Ecken von Knoten (mit Fokusring) und Beschriftung
   * der Mitte und von Ring 1, dazu die Namen der Hoefe, am Ziel. Kleiner als eingepasst rueckt das
   * Netz zur Mitte, Knoten und Schrift behalten ihre Groesse auf dem Bildschirm.
   */
  private ovalRechnen(): Oval {
    const k = Math.min(1, this.sicht.k);
    const mx = this.breite / 2;
    const my = this.hoehe / 2;
    const punkte: { x: number; y: number }[] = [];
    const ecken = (x: number, y: number, r: Rechteck) => {
      const sx = mx + (x - mx) * k;
      const sy = my + (y - my) * k;
      punkte.push(
        { x: sx + r.links, y: sy + r.oben },
        { x: sx + r.rechts, y: sy + r.oben },
        { x: sx + r.links, y: sy + r.unten },
        { x: sx + r.rechts, y: sy + r.unten },
      );
    };
    for (const n of this.knoten.filter((x) => x.tiefe < 2 && this.darstellung(x).form !== 'aus')) {
      const halb = n.r + 10;
      ecken(n.zx, n.zy, { links: -halb, rechts: halb, oben: -halb, unten: halb });
      if (this.titelSichtbar(n)) {
        const t = this.textfeld(n);
        ecken(n.zx, n.zy, { links: t.links, rechts: t.rechts, oben: t.oben, unten: t.unten });
      }
    }
    if (this.hofNamen) {
      for (const h of hoefe(this.knoten.filter((n) => this.darstellung(n).form !== 'aus').map((n) => ({ ...n, x: n.zx, y: n.zy }))).filter((x) => x.name)) {
        const halb = (h.name!.length * ZEICHEN_PX) / 2;
        ecken(h.x, h.y + h.ry - 6, { links: -halb, rechts: halb, oben: -12, unten: 5 });
      }
    }
    return ovalFuer(punkte, this.breite, this.hoehe);
  }

  /** Die Texte der jetzigen Lage je ID (Ansage einer Antwort nennt ihre Aussage). */
  private lageText = new Map<string, string>();

  /** Die Linien des letzten fertigen Bildes, damit gehende ausblenden koennen. */
  private alteKanten: Kante[] = [];

  private gleiten(start: Map<string, { x: number; y: number; o: number }>, mitGehenden: boolean): void {
    const lauf = ++this.lauf;
    this.gleitetBis = Date.now() + DAUER_MS;
    const neu = new Set(this.knoten.filter((k) => !start.has(k.id) || start.get(k.id)!.o === 0).map((k) => k.id));
    const ausgang = new Map(this.gehende.map((g) => [g.id, { x: g.x, y: g.y, o: g.o }]));
    const t0 = typeof performance !== 'undefined' ? performance.now() : Date.now();
    const setzen = (e: number) => {
      for (const k of this.knoten) {
        const s = start.get(k.id) ?? { x: k.zx, y: k.zy, o: 0 };
        k.x = s.x + (k.zx - s.x) * e;
        k.y = s.y + (k.zy - s.y) * e;
        k.o = s.o + (k.zo - s.o) * e;
      }
      if (mitGehenden) {
        for (const g of this.gehende) {
          const s = ausgang.get(g.id)!;
          g.x = s.x + (g.zx - s.x) * e;
          g.y = s.y + (g.zy - s.y) * e;
          g.o = s.o * (1 - e);
        }
      }
      // Alte Linien gehen in der ersten Haelfte, neue kommen in der zweiten: kein Gewirr
      this.linien(e, neu);
    };
    const schritt = (jetzt: number) => {
      if (lauf !== this.lauf) {
        return;
      }
      const t = Math.min(1, (jetzt - t0) / DAUER_MS);
      setzen(t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);
      if (t < 1) {
        requestAnimationFrame(schritt);
      } else {
        this.gehende = [];
        this.gehendeKanten = [];
        this.linien(1);
      }
      this.cdr.detectChanges();
    };
    // Das erste Bild ist der Ausgangsstand; weiter geht es ausserhalb der Zone
    setzen(0);
    this.zone.runOutsideAngular(() => {
      if (typeof requestAnimationFrame === 'undefined') {
        schritt(t0 + DAUER_MS);
        return;
      }
      requestAnimationFrame(schritt);
    });
  }

  /**
   * Wohin eine Linie zeigt (Entscheidung 17.12.): „antwortet auf“ zur Aussage, „beruht auf“ zum
   * Original. Ähnlich und gleiches Thema bleiben ungerichtet.
   */
  private pfeilFuer(k: LageKante): 'zu' | 'von' | null {
    const von = this.jeId.get(k.von);
    const zu = this.jeId.get(k.zu);
    if (k.art === 'antwort') {
      const zuAussage = zu?.art === 'aussage';
      const vonAussage = von?.art === 'aussage';
      return zuAussage === vonAussage ? null : zuAussage ? 'zu' : 'von';
    }
    if (k.art === 'variante' && zu?.nachbar) {
      return zu.nachbar.original ? 'zu' : 'von';
    }
    return null;
  }

  /** Die Wege der Linien aus dem jetzigen Stand der Knoten, gekuerzt um die Knoten. */
  private linien(e: number, neu: Set<string> = new Set()): void {
    const wo = new Map<string, Knoten>([...this.gehende, ...this.knoten].map((k) => [k.id, k]));
    // Mehrere Sternbilder: Die Linien der Bruecke lassen jeden Titel im Bild aus, durch den sie
    // liefen (Review 2, N1); die Titel der Aussagen weichen ihnen schon in brueckenLage aus
    const titel = this.bruecke ? this.sichtbareTitel() : [];
    const mitteId = this.mitte?.id;
    const f = (v: number) => v.toFixed(1);
    const weg = (k: Kante): string => {
      k.p = '';
      k.lauf = '';
      k.voll = '';
      const a = wo.get(k.von);
      const b = wo.get(k.zu);
      if (!a || !b) {
        return '';
      }
      const dx = b.x - a.x;
      const dy = b.y - a.y;
      const l = Math.hypot(dx, dy) || 1;
      // Die Knoten behalten beim Zoom ihre Groesse auf dem Bildschirm: in der Welt sind sie 1/k so gross
      const ra = (a.r + (a.tiefe === 0 ? 6 : 4)) / this.sicht.k;
      const rb = (b.r + (b.tiefe === 2 ? 2 : 4)) / this.sicht.k;
      if (l < ra + rb + 2) {
        return '';
      }
      const x1 = a.x + (dx / l) * ra;
      const y1 = a.y + (dy / l) * ra;
      const x2 = b.x - (dx / l) * rb;
      const y2 = b.y - (dy / l) * rb;
      if (k.pfeil) {
        // Ein kleines Dreieck an der Spitze, in Bildpunkten gleich gross wie die Knoten (gegen den Zoom)
        const [lang, halb] = PFEIL[k.tiefe].map((v) => v / this.sicht.k);
        const [sx, sy, ux, uy] = k.pfeil === 'zu' ? [x2, y2, dx / l, dy / l] : [x1, y1, -dx / l, -dy / l];
        const bx = sx - ux * lang;
        const by = sy - uy * lang;
        k.p = `M${f(sx)},${f(sy)} L${f(bx - uy * halb)},${f(by + ux * halb)} L${f(bx + uy * halb)},${f(by - ux * halb)} Z`;
        // Der Lichtpunkt laeuft vom anderen Ende zur Spitze; die Spitze bleibt fuer reduzierte Bewegung
        k.lauf = k.pfeil === 'zu' ? `M${f(x1)},${f(y1)} L${f(x2)},${f(y2)}` : `M${f(x2)},${f(y2)} L${f(x1)},${f(y1)}`;
      }
      k.voll = `M${f(x1)},${f(y1)} L${f(x2)},${f(y2)}`;
      if (titel.length && k.tiefe === 1 && (k.von === mitteId || k.zu === mitteId)) {
        return streckeOhneKaesten({ x: x1, y: y1 }, { x: x2, y: y2 }, titel)
          .map(([p, q]) => `M${f(p.x)},${f(p.y)} L${f(q.x)},${f(q.y)}`)
          .join(' ');
      }
      return k.voll;
    };
    const deck = (k: LageKante) => Math.min(wo.get(k.von)?.o ?? 0, wo.get(k.zu)?.o ?? 0) / DECK[k.tiefe];
    for (const k of this.kanten) {
      k.d = weg(k);
      k.o = KANTEN_DECK[k.tiefe] * Math.min(1, deck(k)) * (neu.has(k.zu) ? Math.pow(e, 3) : 1);
    }
    for (const k of this.gehendeKanten) {
      k.d = weg(k);
      k.o = KANTEN_DECK[k.tiefe] * Math.pow(1 - e, 3);
    }
    if (e === 1) {
      this.alteKanten = this.kanten.map((k) => ({ ...k }));
    }
    // Die Wolken folgen den Knoten auch beim Gleiten; breit groesser als schmal. Stehen die
    // Mitglieder still (Zoom, Ziehen), bleibt derselbe Nebel: Angular schreibt dann nichts neu
    const gross = this.schmal ? 40 : 54;
    const vorher = new Map(this.hoefe.map((h) => [h.thema, h]));
    // Nur was in dieser Stufe im Bild ist, bildet eine Gegend (sonst stuende Nebel um Unsichtbares)
    this.hoefe = hoefe(this.knoten.filter((k) => this.darstellung(k).form !== 'aus')).map((h) => {
      const alt = vorher.get(h.thema);
      const gleich = alt && alt.punkte.length === h.punkte.length && alt.punkte.every((p, i) => p.x === h.punkte[i].x && p.y === h.punkte[i].y);
      return { ...h, nebel: gleich && this.nebelGross === gross ? alt.nebel : nebel(h, NEBEL_STUFE, gross) };
    });
    this.nebelGross = gross;
  }

  get alleKanten(): Kante[] {
    return this.gehendeKanten.length ? [...this.gehendeKanten, ...this.kanten] : this.kanten;
  }

  private knotenAus(k: LageKnoten): Knoten {
    // Groesse heisst Nutzung (nur im Kern, wo es sie gibt); der Rand ist kleiner, der stumme Hinweis klein und hohl
    const r =
      k.tiefe === 0 ? 11 : k.kopf ? 9 : k.hinweis ? 6 : k.rolle === 'kern' ? (k.gewicht === null ? 7 : 4.5 + 5 * k.gewicht) : k.rolle === 'rand' ? 5.5 : 3.2;
    let zeilen: string[] = [];
    let anker: Knoten['anker'] = 'middle';
    let lx = 0;
    let ly = r + 20;
    if (k.tiefe === 0) {
      zeilen = umbrechen(k.text, this.schmal ? 18 : 26);
    } else if (k.hinweis) {
      zeilen = [];
    } else if (k.tiefe === 1 && k.bild !== undefined) {
      // Mehrere Sternbilder: kurz unter dem Punkt, im Feld gehalten (Beschriftung nach aussen kreuzte die Bruecke)
      zeilen = umbrechen(k.text, k.kopf ? (this.schmal ? 13 : 22) : this.schmal ? 12 : 16);
      // Liegt die Bruecke unter der Aussage, steht ihr Titel darueber (brueckenLage, titelOben)
      ly = k.titelOben ? -(r + 10) - (zeilen.length - 1) * this.zeile : r + (k.kopf ? 18 : 16);
      const halb = (Math.max(0, ...zeilen.map((z) => z.length)) * ZEICHEN_PX) / 2;
      lx = Math.min(Math.max(0, 6 + halb - k.x), this.breite - 6 - halb - k.x);
    } else if (k.tiefe === 1 && this.schmal) {
      zeilen = umbrechen(k.text, 13);
      ly = r + 18;
    } else if (k.tiefe === 1) {
      // Breit: eine Zeile nach aussen, nur so lang, wie bis zum Rand Platz ist
      const dx = k.x - this.breite / 2;
      anker = Math.abs(dx) < 30 ? 'middle' : dx > 0 ? 'start' : 'end';
      const platz = this.breite / 2 - Math.abs(dx) - (r + 9) - 8;
      const passt = anker === 'middle' ? 30 : Math.max(8, Math.floor(platz / ZEICHEN_PX));
      const z = umbrechen(k.text, 30);
      const zeile = z.length > 1 ? `${z[0]}…` : z[0];
      // Knapp: mitten im Wort kuerzen, sonst bliebe oft nur "Die …"
      zeilen = [zeile.length > passt ? `${zeile.slice(0, passt - 1).trimEnd()}…` : zeile];
      lx = anker === 'middle' ? 0 : dx > 0 ? r + 9 : -(r + 9);
      ly = anker === 'middle' ? (k.y < this.hoehe / 2 ? -(r + 10) : r + 19) : 5;
    } else {
      // Ring 2: beschriftet erst ab 1,5× (die Vorlage blendet sonst aus), kurz, unter dem Punkt
      const z = umbrechen(k.text, 22);
      zeilen = [z.length > 1 ? `${z[0]}…` : z[0]];
      ly = r + 14;
    }
    const name = artName(k.art);
    const hierAnders = !!this.hierJetzt && this.hierJetzt !== this.mitte?.id;
    const ansage =
      this.bruecke && k.tiefe === 0
        ? `Diese Seite: ${name}, ${k.text}. Antwortet auf ${this.ring.filter((n) => n.kante === 'antwort').length} Aussagen. Enter springt zum Seitenanfang.`
        : k.bild !== undefined && k.tiefe === 1
          ? `${this.bildSatz(k)}: ${name}, ${k.text}${typeof k.nachbar?.nutzung === 'number' ? `, ${k.nachbar.nutzung}-mal genutzt` : ''}. Enter hebt hervor, noch einmal Enter öffnet.`
          : k.id === this.hierJetzt && k.tiefe > 0
        ? `Diese Seite: ${name}, ${k.text}. Enter springt zum Seitenanfang.`
        : k.tiefe === 0
        ? `In der Mitte: ${name}, ${k.text}. ${this.mitteOeffnet ? 'Enter öffnet ihre Seite.' : hierAnders ? 'Enter hebt hervor, noch einmal Enter öffnet.' : 'Enter springt zum Seitenanfang.'}`
        : k.hinweis
          ? 'Weiter herauszoomen'
          : k.tiefe === 1
            ? `${kantenSatz(k.nachbar!, this.zentrumIstAussage)}: ${name}, ${k.text}${typeof k.nachbar?.nutzung === 'number' ? `, ${k.nachbar.nutzung}-mal genutzt` : ''}. Enter hebt hervor, noch einmal Enter öffnet.`
            : `Weiter entfernt: ${name}, ${k.text}. Enter hebt hervor, noch einmal Enter öffnet.`;
    return { ...k, zx: k.x, zy: k.y, zo: DECK[k.tiefe], o: DECK[k.tiefe], r, zeilen, anker, lx, ly, ansage };
  }

  /**
   * Die Kaesten der Titel, die gerade zu sehen sind, in Weltkoordinaten: Die Schrift behaelt beim
   * Zoom ihre Groesse auf dem Bildschirm (.gegen), ihr Kasten schrumpft also um 1/k um den Punkt.
   */
  private sichtbareTitel(): Kasten[] {
    const s = this.sicht.k;
    const rand = 2;
    return this.knoten
      .filter((k) => !k.hinweis && k.zeilen.length && this.titelSichtbar(k) && this.darstellung(k).form !== 'aus')
      .map((k) => {
        const b = this.titelKasten(k);
        return {
          l: k.x + (b.l - k.x - rand) / s,
          r: k.x + (b.r - k.x + rand) / s,
          o: k.y + (b.o - k.y - rand) / s,
          u: k.y + (b.u - k.y + rand) / s,
        };
      });
  }

  /** Der Kasten einer Beschriftung im Feld, grob nach Zeichenbreite und Zeilenhoehe. */
  private titelKasten(k: Pick<Knoten, 'x' | 'y' | 'zeilen' | 'anker' | 'lx' | 'ly'>): Kasten {
    const breit = Math.max(0, ...k.zeilen.map((z) => z.length)) * ZEICHEN_PX;
    const x = k.x + k.lx;
    const l = k.anker === 'start' ? x : k.anker === 'end' ? x - breit : x - breit / 2;
    return { l, r: l + breit, o: k.y + k.ly - 13, u: k.y + k.ly + (k.zeilen.length - 1) * this.zeile + 4 };
  }

  /**
   * Mehrere Sternbilder: Die Beschriftung einer Antwort steht unter ihrem Punkt; laege sie dort auf
   * dem Titel einer Aussage oder der Bruecke (am Handy bei drei Sternbildern) oder auf einer schon
   * gesetzten Antwort, steht sie darueber, sonst daneben, im Feld; ist nirgends frei, dort, wo am
   * wenigsten bedeckt ist. Die Titel der Aussagen und der Bruecke bleiben, wo sie sind.
   */
  private titelnAusweichen(knoten: Knoten[], kanten: LageKante[] = []): Knoten[] {
    if (!this.bruecke) {
      return knoten;
    }
    const belegt = knoten.filter((k) => (k.kopf || k.tiefe === 0) && k.zeilen.length).map((k) => this.titelKasten(k));
    // Die Punkte selbst sind auch belegt: Ein Titel liegt nicht auf einem fremden Punkt
    belegt.push(...knoten.filter((k) => k.ebene === 1 && !k.hinweis).map((k) => ({ l: k.x - k.r - 2, r: k.x + k.r + 2, o: k.y - k.r - 2, u: k.y + k.r + 2 })));
    // Linien zaehlen mit (Entscheidung 17.12., Design-Review 2.2): je Pixel Linie im Kasten wie ein Streifen von LINIE_IM_TITEL px
    const wo = new Map(knoten.map((k) => [k.id, k]));
    const linien = kanten
      .map((k) => [wo.get(k.von), wo.get(k.zu)])
      .filter((l): l is [Knoten, Knoten] => !!l[0] && !!l[1]);
    const durchLinien = (a: Kasten) =>
      linien.reduce((s, [p, q]) => {
        const laenge = Math.hypot(q.x - p.x, q.y - p.y);
        const n = Math.max(2, Math.ceil(laenge / 4));
        let drin = 0;
        for (let j = 0; j <= n; j++) {
          const x = p.x + ((q.x - p.x) * j) / n;
          const y = p.y + ((q.y - p.y) * j) / n;
          drin += x > a.l && x < a.r && y > a.o && y < a.u ? 1 : 0;
        }
        return s + (drin * laenge * LINIE_IM_TITEL) / n;
      }, 0);
    const bedeckt = (a: Kasten) =>
      durchLinien(a) +
      // Auf einem Titel oder Punkt zu stehen wiegt schwerer als eine Linie zu kreuzen (am Handy mit zwei
      // langen Sternbildern blieb sonst eine Ecke auf dem Titel der Aussage, 19.12.2026)
      TITEL_VOR_LINIE *
        belegt.reduce((s, b) => s + Math.max(0, Math.min(a.r, b.r) - Math.max(a.l, b.l)) * Math.max(0, Math.min(a.u, b.u) - Math.max(a.o, b.o)), 0) +
      // Ueber den Rand des Felds zaehlt wie bedeckt
      (Math.max(0, -a.l) + Math.max(0, a.r - this.breite)) * (a.u - a.o);
    const ergebnis = new Map<string, Knoten>();
    // Die meistgenutzten zuerst: Sie behalten ihren Platz eher
    const antworten = knoten
      .filter((k) => k.bild !== undefined && !k.kopf && k.tiefe === 1 && k.zeilen.length)
      .sort((a, b) => (b.r - a.r) || (a.ebene - b.ebene));
    for (const k of antworten) {
      const seitlich = 4 - ((k.zeilen.length - 1) * this.zeile) / 2;
      const oben = -(k.r + 8) - (k.zeilen.length - 1) * this.zeile;
      const proben: Pick<Knoten, 'anker' | 'lx' | 'ly'>[] = [
        { anker: k.anker, lx: k.lx, ly: k.ly },
        { anker: k.anker, lx: k.lx, ly: oben },
        { anker: 'start', lx: k.r + 6, ly: seitlich },
        { anker: 'end', lx: -(k.r + 6), ly: seitlich },
        // Schraeg darunter und darueber: wenn gerade darunter eine Linie laeuft
        { anker: 'start', lx: 2, ly: k.ly },
        { anker: 'end', lx: -2, ly: k.ly },
        { anker: 'start', lx: 2, ly: oben },
        { anker: 'end', lx: -2, ly: oben },
      ];
      let beste = proben[0];
      let wenigste = Infinity;
      for (const p of proben) {
        const kasten = this.titelKasten({ ...k, ...p });
        const wert = bedeckt(kasten);
        if (wert < wenigste - 0.5) {
          wenigste = wert;
          beste = p;
        }
        if (wert === 0) {
          break;
        }
      }
      const neu = { ...k, ...beste };
      // Nur Ebene 1 belegt Platz: Ebene 2 steht erst gezoomt im Bild
      if (k.ebene === 1) {
        belegt.push(this.titelKasten(neu));
      }
      ergebnis.set(k.id, neu);
    }
    return knoten.map((k) => ergebnis.get(k.id) ?? k);
  }

  /**
   * Mehrere Sternbilder: wie ein Knoten zur Seite steht, fuer Screenreader und die Zeile unter dem
   * Netz. Die Aussage mit ihrer Nummer, eine Antwort mit dem Anfang ihrer Aussage.
   */
  bildSatz(k: Pick<LageKnoten, 'kopf' | 'bild' | 'eltern' | 'auch'>): string {
    const anzahl = this.ring.filter((n) => n.kante === 'antwort').length;
    if (k.kopf) {
      return `Die Aussage dazu, ${(k.bild ?? 0) + 1} von ${anzahl}`;
    }
    // Eine geteilte Antwort nennt alle ihre Aussagen
    const aussagen = [k.eltern ?? '', ...(k.auch ?? [])].map((id) => {
      const zeilen = umbrechen(this.lageText.get(id) ?? '', 40);
      return `„${zeilen.length > 1 ? `${zeilen[0]} …` : (zeilen[0] ?? '')}“`;
    });
    return `Antwort auf ${aussagen.length > 1 ? `${aussagen.slice(0, -1).join(', ')} und ${aussagen[aussagen.length - 1]}` : aussagen[0]}`;
  }

  /** Roving tabindex: nur ein Knoten ist Tab-Stopp, die Pfeiltasten wandern weiter. */
  fokusKnoten: string | null = null;

  tabStopp(k: Knoten): number | null {
    if (!this.bedienbar(k)) {
      return null;
    }
    const fokus = this.fokusKnoten ? this.jeId.get(this.fokusKnoten) : undefined;
    const aktiv = fokus && this.bedienbar(fokus) ? fokus.id : this.knoten.find((x) => x.tiefe === 0)?.id;
    return k.id === aktiv ? 0 : -1;
  }

  /** Klick auf einen Link in Liste oder Weg: Der Weg geht weiter. */
  imNetzWeiter(): void {
    this.verlauf.sprungAusDemNetz();
    // Wie beim Klick auf einen Knoten: Das Netz bleibt an seiner Stelle, die Seite rollt nicht nach oben
    if (this.imRahmen) {
      this.stand.halten(this.host.nativeElement as HTMLElement);
    }
  }

  /**
   * Das Netz steht auf einer Seite mit Netz (Aussage, Beitrag) und bleibt beim Sprung stehen. Von
   * anderswo (Startseite) fuehrt ein Klick auf eine neue Seite, die oben oeffnet: kein Halten, kein
   * Umruecken (Review #1084: der Knoten-Klick auf dem Start landete mitten auf der Zielseite).
   */
  private get imRahmen(): boolean {
    return !this.mitteOeffnet && !!netzAdresse(this.router.url);
  }

  readonly toene = [0, 1, 2, 3, 4];

  hofId(ton: number, art = 'wolke'): string {
    return `${this.praefix}-hof-${ton}-${art}`;
  }

  nachThema(_: number, h: Hof): string {
    return h.thema;
  }

  nachId(_: number, k: { id: string }): string {
    return k.id;
  }

  /**
   * Antippen, Klick, Enter: Die Mitte fuehrt zum Seitenkopf (bzw. ihrer Seite), der stumme Hinweis
   * zoomt eine Ebene heraus, jeder andere Knoten wird hervorgehoben (mit kleiner Karte „Öffnen“); ein zweites
   * Antippen oder Enter auf dem hervorgehobenen oeffnet ihn.
   */
  aktivieren(k: Knoten): void {
    // Der Inhalt dieser Seite (die Mitte, auf der Beitragsseite der hervorgehobene Beitrag): zum Kopf
    if (k.id === this.seitenKnoten) {
      this.zumKopf.emit();
      return;
    }
    if (!this.bedienbar(k)) {
      // Nicht bedienbar (Stufe, Ring 2 ungezoomt): Tastatur und Screenreader erreichen ihn auch nicht
      return;
    }
    if (k.hinweis) {
      this.herauszoomen();
      return;
    }
    if (this.gewaehlt === k.id) {
      this.oeffnen(k);
      return;
    }
    this.gewaehlt = k.id;
    this.ansage = `Hervorgehoben: ${k.text}. Enter öffnet.`;
    this.cdr.markForCheck();
  }

  /** Eine Linie erscheint wie der Knoten an ihrem Ende (blass am Rand, verdichtet, aus). */
  kantenForm(k: Kante): Darstellung['form'] {
    const ziel = this.jeId.get(k.zu);
    return ziel ? this.darstellung(ziel).form : 'voll';
  }

  /** Der Inhalt dieser Seite im Netz, wenn er nicht die Mitte ist (Input `hier`, beim Wechsel sofort nachgezogen). */
  hierJetzt: string | null = null;

  /** Welcher Knoten fuer die Seite selbst steht: der hervorgehobene, sonst die Mitte. */
  get seitenKnoten(): string | null {
    return this.hierJetzt && this.jeId.has(this.hierJetzt) ? this.hierJetzt : (this.mitte?.id ?? null);
  }

  /** Der hervorgehobene Knoten (Karte mit Titel und „Öffnen“). */
  gewaehlt: string | null = null;
  get gewaehlterKnoten(): Knoten | null {
    return (this.gewaehlt && this.jeId.get(this.gewaehlt)) || null;
  }

  /** Gemerkt je Knoten und Satz Linien: Das Template fragt hervor fuer jeden Knoten und jede Linie. */
  private hervorFuer: { id: string | null; kanten: Kante[]; menge: Set<string> | null } = { id: null, kanten: [], menge: null };

  /**
   * Was gerade hervorgehoben ist: der Knoten und alles, woran er mit einer Linie haengt. Kurz
   * hervorgehoben auch, solange Zeiger oder Fokus auf seiner Zeile in der Liste der Seite steht
   * (NetzStandService.markiert: „Weitere Antworten“ auf Aussage- und Beitragsseite).
   */
  get hervor(): Set<string> | null {
    // Eine Zeile, deren Punkt in dieser Stufe nicht im Bild ist, dimmt nichts
    const markiert = this.stand.markiert();
    const zeile = markiert ? this.jeId.get(markiert) : undefined;
    const id = (zeile && this.darstellung(zeile).form !== 'aus' ? zeile.id : null) ?? this.gewaehlt;
    const merk = this.hervorFuer;
    if (merk.id === id && merk.kanten === this.kanten) {
      return merk.menge;
    }
    let menge: Set<string> | null = null;
    if (id && this.jeId.has(id)) {
      menge = new Set([id]);
      for (const k of this.kanten) {
        if (k.von === id) {
          menge.add(k.zu);
        }
        if (k.zu === id) {
          menge.add(k.von);
        }
      }
    }
    this.hervorFuer = { id, kanten: this.kanten, menge };
    return menge;
  }

  istHervor(id: string): boolean {
    return !!this.hervor?.has(id);
  }

  kanteHervor(k: Kante): boolean {
    const h = this.hervor;
    return !!h && h.has(k.von) && h.has(k.zu);
  }

  /** Auswahl aufheben (Escape, Antippen ins Leere). */
  abwaehlen(): void {
    if (this.gewaehlt) {
      this.gewaehlt = null;
      this.cdr.markForCheck();
    }
  }

  /** Ein Klick ins Leere der Buehne hebt die Auswahl auf (nicht nach einem Ziehen: d3 schluckt den Klick). */
  insLeere(e: MouseEvent): void {
    if (!(e.target as Element | null)?.closest?.('.knoten')) {
      this.abwaehlen();
    }
  }

  /**
   * Der stumme Hinweis am Rand: zoomt heraus bis zur ersten Stufe der naechsten Ebene, wo das
   * Verborgene erscheint; der Fokus geht auf die Mitte (der Hinweis selbst geht dort weg).
   */
  herauszoomen(): void {
    const ziel = DETAILSTUFEN.find((x) => x.ebene === this.detail.ebene + 1);
    if (!ziel) {
      return;
    }
    const fokusImNetz = typeof document !== 'undefined' && (this.host.nativeElement as HTMLElement).contains(document.activeElement);
    this.sichtSetzen(zoomen(this.sicht, ziel.bei, { x: this.breite / 2, y: this.hoehe / 2 }, this.breite, this.hoehe), true);
    const mitte = this.knoten.find((x) => x.tiefe === 0);
    if (mitte && fokusImNetz) {
      this.fokusKnoten = mitte.id;
      this.cdr.detectChanges();
      this.knotenElement(mitte.id)?.focus({ preventScroll: true });
    }
  }

  /** Neue Mitte: ohne Auswahl. */
  private neuBeginnen(): void {
    this.gewaehlt = null;
  }

  /** Escape auf „Öffnen“: Die Auswahl faellt weg, der Fokus geht zurueck auf ihren Knoten. */
  karteEscape(ereignis: Event): void {
    const id = this.gewaehlt;
    if (!id) {
      return;
    }
    ereignis.preventDefault();
    ereignis.stopPropagation();
    this.abwaehlen();
    this.fokusKnoten = id;
    this.cdr.detectChanges();
    this.knotenElement(id)?.focus({ preventScroll: true });
  }

  /** Nach einem Stufenwechsel: Eine Auswahl, die nicht mehr bedienbar ist, faellt weg. */
  private knotenNachStufe(): void {
    const g = this.gewaehlterKnoten;
    if (g && !this.bedienbar(g)) {
      this.gewaehlt = null;
    }
  }

  /** Die Namen der Themen-Gegenden: breit immer, am Handy ab Ebene 2. */
  get hofNamen(): boolean {
    return !this.schmal || this.detail.gegenden;
  }

  /** „Öffnen“: zur Seite des Knotens; im Rahmen rueckt er dabei sofort in die Mitte. */
  oeffnen(k: Knoten): void {
    if (k.hinweis) {
      return;
    }
    this.gewaehlt = null;
    const weg = wegZu(k);
    this.verlauf.sprungAusDemNetz();
    if (this.imRahmen) {
      const host = this.host.nativeElement as HTMLElement;
      const fokusImNetz = typeof document !== 'undefined' && host.contains(document.activeElement);
      this.stand.halten(host);
      this.ruecken(k, fokusImNetz);
    }
    // Aus dem Overlay: Die neue Seite ersetzt dessen Verlaufseintrag, statt eine gleiche Seite davor stehen zu lassen
    if (this.vollbild?.ersatz) {
      this.router.navigate(weg, { replaceUrl: true });
    } else {
      this.router.navigate(weg);
    }
  }

  /**
   * Den Knoten sofort in die Mitte ruecken, bevor die Seite sein Netz hat: Die Nachbarn des
   * Ziels sind aus Ring 2 schon bekannt. Mit reduzierter Bewegung wartet das Bild auf das Netz.
   */
  private ruecken(k: Knoten, fokusImNetz: boolean): void {
    // Das Netz des Ziels holt jetzt der Wechsel selbst; ein spaeteres Vorladen fragte doppelt
    clearTimeout(this.vorladenZeit);
    this.neuBeginnen();
    if (this.zentrumIstAussage && (k.tiefe === 0 || (k.rolle === 'kern' && k.kante === 'antwort'))) {
      // Im selben Sternbild (Aussage und ihre Antworten): nichts rueckt, nur der Inhalt der Seite
      // wechselt; die Beitragsseite zeigt dasselbe Sternbild mit ihm hervorgehoben
      this.ansage = `Jetzt hier: ${k.text}`;
      this.hierJetzt = k.tiefe === 0 ? null : k.id;
      this.fokusKnoten = k.id;
      this.legen(true);
      this.cdr.detectChanges();
      if (fokusImNetz) {
        this.knotenElement(k.id)?.focus({ preventScroll: true });
      }
      return;
    }
    this.ansage = `Jetzt in der Mitte: ${k.text}`;
    if (!this.reduziert && this.mitte) {
      // Die neue Mitte steht eingepasst da; ihr Ring 2 ist ein neuer Ausblick. Mit weniger
      // Bewegung bleibt das Bild wie es ist, bis das neue Netz kommt (ngOnChanges passt dann ein).
      this.sicht = EINGEPASST;
      this.sanft = false;
      this.gestenNachziehen();
      const neu = vorlaeufig(this.mitte, this.ring, k.id);
      this.bruecke = false;
      this.mitte = neu.mitte;
      this.ring = neu.nachbarn;
      this.fokusKnoten = k.id;
      this.legen(true);
      this.cdr.detectChanges();
      if (fokusImNetz) {
        this.knotenElement(k.id)?.focus({ preventScroll: true });
      }
    } else {
      this.cdr.detectChanges();
    }
  }

  /** Nach Zurueck/Vor mit Fokus im Netz: der Fokus auf den Knoten der neuen Mitte. */
  private fokusNachholen(): void {
    const id = this.fokusFolgt;
    if (!id || (this.zentrum.id !== id && this.hier !== id)) {
      return;
    }
    this.fokusFolgt = null;
    this.fokusKnoten = id;
    afterNextRender(() => this.knotenElement(id)?.focus({ preventScroll: true }), { injector: this.injector });
  }

  taste(ereignis: KeyboardEvent, k: Knoten): void {
    if (ereignis.key === 'Enter' || ereignis.key === ' ') {
      ereignis.preventDefault();
      this.aktivieren(k);
      return;
    }
    const zoomTaste = ereignis.key === '+' || ereignis.key === '=' || ereignis.key === '-' || ereignis.key === '0';
    // Strg/Cmd mit + − 0 bleibt der Zoom des Browsers (WCAG 1.4.4)
    if (zoomTaste && !ereignis.ctrlKey && !ereignis.metaKey && !ereignis.altKey) {
      ereignis.preventDefault();
      if (ereignis.key === '0') {
        this.einpassen();
      } else {
        this.zoomSchritt(ereignis.key === '-' ? -1 : 1);
      }
      return;
    }
    if (ereignis.key === 'Escape' && this.gewaehlt) {
      // Erst die Auswahl, dann (naechstes Escape) Rad und Vollbild
      ereignis.preventDefault();
      ereignis.stopPropagation();
      this.abwaehlen();
      return;
    }
    if (ereignis.key === 'Escape' && this.radAn) {
      this.radAn = false;
      return;
    }
    const vor = ereignis.key === 'ArrowRight' || ereignis.key === 'ArrowDown';
    const zurueck = ereignis.key === 'ArrowLeft' || ereignis.key === 'ArrowUp';
    if (!vor && !zurueck) {
      return;
    }
    ereignis.preventDefault();
    // Mitte, dann Ring 1 im Uhrzeigersinn (die Reihenfolge im DOM bleibt stabil, nicht diese)
    // Gezoomt danach Ring 2, ebenfalls im Uhrzeigersinn
    const rang = { mitte: 0, kern: 1, rand: 2, weiter: 3 };
    const bedienbar = this.knoten
      .filter((x) => this.bedienbar(x))
      // Mehrere Sternbilder: je Sternbild erst die Aussage, dann ihre Antworten im Uhrzeigersinn
      .sort((a, b) => rang[a.rolle] - rang[b.rolle] || (a.bild ?? 0) - (b.bild ?? 0) || a.winkel - b.winkel);
    const i = bedienbar.findIndex((x) => x.id === k.id);
    const n = bedienbar.length;
    const naechster = bedienbar[(i + (vor ? 1 : -1) + n) % n];
    this.fokusKnoten = naechster.id;
    this.imBlick(naechster);
    this.cdr.detectChanges();
    this.knotenElement(naechster.id)?.focus({ preventScroll: true });
  }

  /** Hover und Fokus: die Zeile unter dem Netz, und das Netz des Knotens schon holen. */
  zeigen(k: Knoten | null): void {
    if (!k) {
      this.vorschau = '';
      clearTimeout(this.vorladenZeit);
      return;
    }
    this.vorschau =
      k.tiefe === 0 ? `In der Mitte: ${k.text}` : k.hinweis ? '' : k.tiefe === 1 && k.bild !== undefined ? `${this.bildSatz(k)}: ${k.text}` : k.tiefe === 1 ? `${kantenSatz(k.nachbar!, this.zentrumIstAussage)}: ${k.text}` : k.text;
    clearTimeout(this.vorladenZeit);
    if (k.tiefe > 0 && !k.hinweis && this.bedienbar(k)) {
      // Erst nach kurzem Verweilen: Wer nur mit der Maus darueberfaehrt, loest keine Abfragen aus
      this.vorladenZeit = setTimeout(() => this.vorrat.vorladen(k), VORLADEN_NACH_MS);
    }
  }

  private knotenElement(id: string): SVGGElement | null {
    const sicher = typeof CSS !== 'undefined' && CSS.escape ? CSS.escape(id) : id;
    return (this.host.nativeElement as HTMLElement).querySelector<SVGGElement>(`[data-knoten="${sicher}"]`);
  }

  kantenSatz(n: NetzNachbar): string {
    return kantenSatz(n, this.zentrumIstAussage);
  }

  ansichtWechseln(): void {
    if (!this.liste) {
      this.zurListe();
      return;
    }
    this.liste = false;
    this.legen(false);
    // Der Knopf steht unter der Ansicht: Das Netz ist meist niedriger als die Liste, er bleibt im Bild
    afterNextRender(() => this.ansicht?.nativeElement.scrollIntoView({ block: 'nearest' }), { injector: this.injector });
  }

  /** Zur Liste, mit dem Fokus auf ihrem ersten Eintrag: Der Knopf steht darunter, sonst begaenne man am Ende. */
  zurListe(): void {
    this.liste = true;
    this.cdr.markForCheck();
    setTimeout(() => (this.host.nativeElement as HTMLElement).querySelector<HTMLElement>('.liste a')?.focus());
  }
}
