import {
  ChangeDetectorRef,
  Component,
  ElementRef,
  HostBinding,
  HostListener,
  NgZone,
  OnDestroy,
  ViewChild,
  effect,
  inject,
  signal,
  untracked,
} from '@angular/core';
import { A11yModule } from '@angular/cdk/a11y';
import { MatIconModule } from '@angular/material/icon';
import { RundgangService, RundgangStand } from './rundgang.service';
import { RundgangSchritt, jeGeraet } from './rundgang-daten';
import { rundgangTaste, schrittAnzeige, zielSelektoren, zielWaehlen } from './rundgang-logik';

/** Wie lange ein Schritt auf sein Ziel wartet (Seite laden, Suche läuft), bevor er ohne Lichtkegel erscheint. */
export const ZIEL_WARTEZEIT_MS = 6000;
/** So lange fängt die Sperre nach dem Ende noch Tipps ab: der zweite eines Doppeltipps auf „Beenden“. */
export const TIPP_SPERRE_MS = 400;
const ZIEL_TAKT_MS = 100;

/** Lage eines Elements im Fenster als Text, zum Vergleichen. */
function lage(el: HTMLElement | null): string {
  const r = el?.getBoundingClientRect();
  return r ? `${r.left},${r.top},${r.width},${r.height}` : '';
}
/** Abstand des Lichtkegels um das Ziel und der Sprechblase zum Rand. */
const POLSTER = 8;
/** Breite des Rands um den Lichtkegel (rundgang.component.css, .kegel); bleibt im Fenster. */
const KEGEL_RAND = 4;
const RAND = 12;
const ABSTAND = 16;

interface Kasten {
  x: number;
  y: number;
  w: number;
  h: number;
}

/** Mobile Sprechblase als Karte am unteren Rand (Klickdummy: 390 px breit). */
const SCHMAL = '(max-width: 599px)';
/** Ab hier zeigt die App den mobilen Kopf und die untere Leiste (app.component.ts). */
const KOPF_MOBIL = '(max-width: 959px)';
const RUHIG = '(prefers-reduced-motion: reduce)';
/** „Mehr“ in der Hauptnavigation (Kopf oder untere Leiste): Dort stehen Hilfe und Rundgänge. */
const HILFE_WEG = 'app-hauptnavigation .mehr-knopf';

/**
 * Selektoren eines Schritts in Rangfolge; mit Ersatzschritt „ohne Treffer“ zählt dessen Ziel
 * schon im ersten Rang: Es erscheint statt des Ziels, nicht als Notlösung danach.
 */
function raenge(schritt: RundgangSchritt): string[] {
  const liste = [...zielSelektoren(schritt)];
  if (schritt.ohneTreffer) liste[0] = `${liste[0]}, ${zielSelektoren(schritt.ohneTreffer).join(', ')}`;
  return liste;
}

/** Das erste sichtbare Element über alle Ränge, ohne Wartezeit (nach dem Neuzeichnen der Seite). */
function ersterTreffer(schritt: RundgangSchritt): HTMLElement | null {
  for (const selektor of raenge(schritt)) {
    const el = sichtbaresElement(selektor);
    if (el) return el;
  }
  return null;
}

/** Liegt das Element in einem festen Rahmen (etwa der unteren Leiste)? Scrollen hilft dann nicht. */
export function liegtFest(el: HTMLElement): boolean {
  for (let e: HTMLElement | null = el; e; e = e.parentElement) {
    if (getComputedStyle(e).position === 'fixed') return true;
  }
  return false;
}

function passt(query: string): boolean {
  return typeof window.matchMedia === 'function' && window.matchMedia(query).matches;
}

/**
 * Der laufende Rundgang (#389): Ein Lichtkegel hebt das echte Element hervor, daneben
 * (mobil: am unteren Rand) eine Sprechblase mit Weiter, Zurück und Beenden. Die Seite
 * darunter ist gesperrt, der Fokus bleibt in der Sprechblase, Escape beendet,
 * Pfeiltasten blättern. Was gezeigt wird, steht in rundgang-daten.ts.
 */
@Component({
  selector: 'app-rundgang',
  standalone: true,
  imports: [A11yModule, MatIconModule],
  templateUrl: './rundgang.component.html',
  styleUrls: ['./rundgang-knoepfe.css', './rundgang.component.css'],
})
export class RundgangComponent implements OnDestroy {
  private readonly rundgang = inject(RundgangService);
  private readonly cdr = inject(ChangeDetectorRef);
  private readonly zone = inject(NgZone);
  private readonly host: ElementRef<HTMLElement> = inject(ElementRef);
  /** Elemente, die der Rundgang inert gesetzt hat; am Ende wieder frei. */
  private gesperrt: HTMLElement[] = [];
  /** Startete der Rundgang, ohne dass etwas den Fokus hatte (Autostart, Startlink)? */
  private vonSelbst = false;

  @ViewChild('blase') blase?: ElementRef<HTMLElement>;

  /** Der angezeigte Schritt; erst gesetzt, wenn sein Ziel gefunden (oder die Wartezeit um) ist. */
  readonly stand = signal<RundgangStand | null>(null);
  readonly kegel = signal<Kasten | null>(null);
  readonly blasenOrt = signal<{ left?: number; top?: number }>({});
  /** Schritt zum Tun: Wo die Hand tippt (Mitte von `tunZiel` oder des Ziels). */
  readonly hand = signal<{ x: number; y: number } | null>(null);
  readonly pfeil = signal<{ seite: 'oben' | 'links' | 'unten'; versatz: number } | null>(null);
  /** Mobil: Karte oben statt unten, weil das Ziel fest unten steht (untere Leiste, „Mehr“). */
  readonly karteOben = signal(false);
  /** Nach dem Ende fängt die unsichtbare Sperre noch kurz Tipps ab (TIPP_SPERRE_MS). */
  readonly tippSperre = signal(false);
  private tippSperreTimer: ReturnType<typeof setTimeout> | undefined;
  /** Text für Screenreader, wenn ein Schritt wechselt oder der Rundgang endet. */
  readonly ansage = signal('');

  @HostBinding('class.schmal') schmal = passt(SCHMAL);
  @HostBinding('class.ruhig') ruhig = passt(RUHIG);

  private ziel: HTMLElement | null = null;
  /** Das Element, das vor dem Rundgang den Fokus hatte; danach bekommt es ihn zurück. */
  private vorher: HTMLElement | null = null;
  private kopfMobil = passt(KOPF_MOBIL);
  private lauf = 0;
  private nachsuchen = 0;
  private readonly beimScrollen = () => this.ausrichten();
  /** Mobil: Platz unter dem Inhalt, den ein Ziel am Seitenende braucht (platzSchaffen). */
  private platzUnten: { el: HTMLElement; alt: string } | null = null;
  /**
   * Misst neu, wenn das Ziel oder die Seite die Größe ändert: Das Suchfeld wächst nach dem
   * Einsetzen des Beispiels, Karten darüber laden nach und schieben es (Rundgang 2, V1:
   * der Rahmen stand am Handy neben dem Feld). Scrollen und Fenstergröße fangen die
   * Listener darüber ab.
   */
  private beobachter: ResizeObserver | null = null;
  private einfuegungen: MutationObserver | null = null;

  constructor() {
    effect(() => {
      const s = this.rundgang.aktiv();
      untracked(() => void this.zeigen(s));
    });
    this.zone.runOutsideAngular(() => document.addEventListener('scroll', this.beimScrollen, true));
  }

  get schritt(): RundgangSchritt | null {
    const s = this.stand();
    return s ? s.rundgang.schritte[s.index] : null;
  }

  get text(): string {
    return this.schritt ? jeGeraet(this.schritt.text, this.kopfMobil) : '';
  }

  /** „2/5“ sichtbar, „Schritt 2 von 5“ für Screenreader. */
  get anzeige(): { kurz: string; lang: string } {
    const s = this.stand();
    return s ? schrittAnzeige(s.index, s.rundgang.schritte.length) : { kurz: '', lang: '' };
  }

  get letzter(): boolean {
    const s = this.stand();
    return !!s && s.index === s.rundgang.schritte.length - 1;
  }

  weiter(): void {
    this.rundgang.weiter();
  }

  zurueck(): void {
    this.rundgang.zurueck();
  }

  beenden(): void {
    void this.rundgang.beenden();
  }

  /**
   * Tipp auf die gesperrte Seite: Im Lichtkegel eines Schritts zum Tun ist das die Handlung
   * selbst (wie „Suchen“ im Knopf), sonst bleibt er ohne Wirkung. Die Seite darunter bleibt
   * gesperrt; der Rundgang führt die Handlung mit dem nächsten Schritt aus.
   */
  sperreTipp(e: MouseEvent): void {
    const k = this.kegel();
    if (!this.schritt?.tun || !k) return;
    if (e.clientX >= k.x && e.clientX <= k.x + k.w && e.clientY >= k.y && e.clientY <= k.y + k.h) this.weiter();
  }

  @HostListener('document:keydown', ['$event'])
  taste(e: KeyboardEvent): void {
    if (!this.stand()) return;
    const aktion = rundgangTaste(e.key);
    if (aktion === 'ende') {
      e.preventDefault();
      this.beenden();
      return;
    }
    const inBlase = !!this.blase?.nativeElement.contains(document.activeElement);
    if (!inBlase || !aktion) return;
    e.preventDefault();
    if (aktion === 'weiter') this.weiter();
    else this.zurueck();
  }

  @HostListener('window:resize')
  beiGroesse(): void {
    this.schmal = passt(SCHMAL);
    this.kopfMobil = passt(KOPF_MOBIL);
    this.ausrichten();
  }

  /**
   * Zurück zum Ausgangspunkt. Kam der Start aus der Hilfe, gibt es deren Knopf nicht
   * mehr; dann auf den Weg, über den man die Hilfe wieder öffnet.
   */
  private fokusZurueck(): void {
    // Nach einem Autostart hatte meist niemand den Fokus (body): dann auf den Seiteninhalt
    const vorher = this.vorher?.isConnected && this.vorher !== document.body ? this.vorher : null;
    const ziel = vorher ?? (this.vonSelbst ? document.getElementById('hauptinhalt') : sichtbaresElement(HILFE_WEG));
    if (ziel && ziel.id === 'hauptinhalt' && !ziel.hasAttribute('tabindex')) ziel.setAttribute('tabindex', '-1');
    ziel?.focus();
  }

  /**
   * Die Seite hinter der Sprechblase wird inert: Weder Tab noch Screenreader erreichen sie (der
   * Fokus bleibt ohnehin in der Blase, cdkTrapFocus). Gesperrt werden die Geschwister aller
   * Vorfahren dieser Komponente bis zum body, so bleibt nur sie selbst offen.
   */
  private seiteSperren(): void {
    if (this.gesperrt.length) return;
    for (let el: HTMLElement | null = this.host.nativeElement; el && el !== document.body; el = el.parentElement) {
      for (const geschwister of Array.from(el.parentElement?.children ?? [])) {
        if (geschwister === el || !(geschwister instanceof HTMLElement) || geschwister.inert) continue;
        if (geschwister.tagName === 'SCRIPT' || geschwister.tagName === 'STYLE') continue;
        geschwister.inert = true;
        this.gesperrt.push(geschwister);
      }
    }
  }

  private seiteFreigeben(): void {
    for (const el of this.gesperrt) el.inert = false;
    this.gesperrt = [];
  }

  /** Ein Doppeltipp auf „Beenden“ träfe sonst, was unter dem Knopf liegt (am Handy die untere Leiste). */
  private tippsAbfangen(): void {
    clearTimeout(this.tippSperreTimer);
    this.tippSperre.set(true);
    this.tippSperreTimer = setTimeout(() => this.tippSperre.set(false), TIPP_SPERRE_MS);
  }

  ngOnDestroy(): void {
    clearTimeout(this.tippSperreTimer);
    this.seiteFreigeben();
    document.removeEventListener('scroll', this.beimScrollen, true);
    this.beobachten(null);
    this.platzFreigeben();
  }

  /**
   * Puls und Hand fangen je Schritt von vorn an; Kegel und Puls bleiben dieselben Elemente. Eine
   * abgelaufene CSS-Animation lässt sich nicht zurückspulen: kurz abschalten und neu setzen.
   */
  private bewegungNeu(): void {
    for (const el of Array.from(this.host.nativeElement.querySelectorAll<HTMLElement>('.puls, .hand'))) {
      el.style.animation = 'none';
      void el.offsetWidth; // Stil anwenden, sonst bleibt es dieselbe Animation
      el.style.animation = '';
    }
  }

  /** Beobachtet Ziel und Seite auf Größenänderungen; null hört auf. */
  private beobachten(ziel: HTMLElement | null): void {
    this.beobachter?.disconnect();
    this.beobachter = null;
    this.einfuegungen?.disconnect();
    this.einfuegungen = null;
    if (!ziel) return;
    this.zone.runOutsideAngular(() => {
      if (typeof ResizeObserver !== 'undefined') {
        this.beobachter = new ResizeObserver(() => this.ausrichten());
        this.beobachter.observe(ziel);
        // Der Hauptinhalt, nicht body: body ist auf die Fensterhöhe festgelegt (styles.css)
        this.beobachter.observe(document.getElementById('hauptinhalt') ?? document.body);
      }
      // Rückt etwas über dem Ziel nach (etwa die Zeile „Zu tun“ über der Moderation), ändert sich
      // oft keine beobachtete Größe, nur die Lage: Neue oder entfernte Elemente lösen dann aus
      if (typeof MutationObserver !== 'undefined') {
        let vorher = lage(ziel);
        this.einfuegungen = new MutationObserver(() => {
          const jetzt = lage(this.ziel);
          if (jetzt !== vorher) {
            vorher = jetzt;
            this.ausrichten();
          }
        });
        this.einfuegungen.observe(document.getElementById('hauptinhalt') ?? document.body, { childList: true, subtree: true });
      }
    });
  }

  private async zeigen(s: RundgangStand | null): Promise<void> {
    const lauf = ++this.lauf;
    this.nachsuchen = 0;
    this.platzFreigeben();
    if (!s) {
      this.beobachten(null);
      if (this.stand()) {
        this.stand.set(null);
        this.ziel = null;
        this.seiteFreigeben();
        this.tippsAbfangen();
        this.ansage.set('Rundgang beendet.');
        this.cdr.detectChanges();
        this.fokusZurueck();
      }
      this.vorher = null; // auch, wenn schon beim Suchen des ersten Ziels beendet
      // Am Link hinge sonst seine ganze Seite samt Text weiter im Speicher
      this.rundgang.ausloeser = null;
      return;
    }
    if (!this.stand() && !this.vorher) {
      // Aus einer Erklärung gestartet ist deren Seite schon abgestellt und der Fokus weg
      const vorher = this.rundgang.ausloeser ?? document.activeElement;
      if (vorher instanceof HTMLElement) this.vorher = vorher;
    }
    if (!this.stand()) this.vonSelbst = !this.vorher || this.vorher === document.body;
    this.ruhig = passt(RUHIG);
    this.kopfMobil = passt(KOPF_MOBIL);
    const schritt = s.rundgang.schritte[s.index];
    const sonst = schritt.ohneTreffer;
    const ziel = await this.zielFinden(schritt, lauf);
    if (lauf !== this.lauf) return; // inzwischen weitergeklickt
    if (sonst && ziel && !ziel.matches(zielSelektoren(schritt)[0])) {
      // Keine Treffer: Der Dienst setzt den Ersatzschritt, das zeigt diese Methode erneut
      this.rundgang.ohneTreffer();
      return;
    }
    if (ziel && schritt.vorbelegen) {
      // Erst nach dem ersten Schreiben von ngModel (asynchron nach dem Laden der Seite),
      // sonst überschriebe es das Beispiel im Feld mit dem leeren Modell
      await new Promise((weiter) => setTimeout(weiter));
      if (lauf !== this.lauf) return;
      vorbelegen(ziel, schritt.vorbelegen);
    }
    this.ziel = ziel;
    this.beobachten(ziel);
    this.stand.set(s);
    // Den Schrittwechsel meldet die Statuszeile in der Blase; die Live-Region ausserhalb nur das Ende
    this.ansage.set('');
    this.cdr.detectChanges();
    this.seiteSperren();
    if (ziel) this.insBild(ziel);
    this.ausrichten();
    this.bewegungNeu();
    // Beim ersten Schritt in die Blase; danach bleibt der Fokus, wo er ist (etwa auf „Weiter“),
    // und die Statuszeile sagt den neuen Schritt an
    const blase = this.blase?.nativeElement;
    if (blase && !blase.contains(document.activeElement)) blase.focus({ preventScroll: true });
  }

  /**
   * Das Ziel des Schritts; wartet, solange die Seite lädt. Ein Ersatzziel gilt erst, wenn das
   * bessere nach kurzer Zeit noch fehlt (rundgang-logik.ts, zielWaehlen).
   */
  private zielFinden(schritt: RundgangSchritt, lauf: number): Promise<HTMLElement | null> {
    const liste = raenge(schritt);
    return new Promise((fertig) => {
      const start = Date.now();
      const suchen = () => {
        if (lauf !== this.lauf) return fertig(null);
        const vergangen = Date.now() - start;
        const el = zielWaehlen(liste.map((selektor) => sichtbaresElement(selektor)), vergangen);
        if (el || vergangen >= ZIEL_WARTEZEIT_MS) return fertig(el ?? ersterTreffer(schritt));
        setTimeout(suchen, ZIEL_TAKT_MS);
      };
      suchen();
    });
  }

  /**
   * Holt das Ziel in den sichtbaren Bereich: mobil über die Karte am unteren Rand,
   * auf Desktop mit Platz für die Sprechblase. Ohne Animation, damit Kegel und Ziel
   * gleich zusammenpassen.
   */
  private insBild(ziel: HTMLElement): void {
    const r = ziel.getBoundingClientRect();
    const blasenHoehe = this.blase?.nativeElement.offsetHeight ?? 0;
    const unten = document.documentElement.clientHeight - (this.schmal ? blasenHoehe + 2 * RAND : RAND);
    if (r.top >= RAND && r.bottom <= unten) return;
    // Feste Ziele (untere Leiste) lassen sich nicht schieben; dort steht die Karte oben
    if (liegtFest(ziel)) return;
    const oben = this.schmal ? 72 : 112;
    const alt = ziel.style.scrollMarginTop;
    ziel.style.scrollMarginTop = `${oben}px`;
    ziel.scrollIntoView({ block: 'start', behavior: 'auto' });
    if (this.schmal) this.platzSchaffen(ziel, unten);
    ziel.style.scrollMarginTop = alt;
  }

  /**
   * Mobil: Steht das Ziel am Seitenende, laesst sich die Seite nicht weit genug schieben,
   * und die Karte unten deckt es zu (etwa „Meine Beiträge“ auf der Beitragen-Seite). Dann
   * bekommt der Hauptinhalt fuer diesen Schritt so viel Platz unten, wie fehlt.
   */
  private platzSchaffen(ziel: HTMLElement, unten: number): void {
    const fehlt = ziel.getBoundingClientRect().bottom - unten;
    const haupt = document.getElementById('hauptinhalt');
    if (fehlt <= 0 || !haupt) return;
    // Zweimal im selben Schritt (insBild, dann ueberDieKarte): der Ausgangswert bleibt der vor dem ersten Mal
    this.platzUnten = { el: haupt, alt: this.platzUnten?.el === haupt ? this.platzUnten.alt : haupt.style.paddingBottom };
    const bisher = parseFloat(getComputedStyle(haupt).paddingBottom) || 0;
    haupt.style.paddingBottom = `${bisher + fehlt}px`;
    ziel.scrollIntoView({ block: 'start', behavior: 'auto' });
  }

  /**
   * Mobil: Steht das Ziel schon im Bild, reicht aber unter die Karte am unteren Rand (etwa der Knopf
   * der Ziel-Karte auf der Startseite, Befund im Entwurf Wegweiser 17.12.2026), schiebt die Seite es
   * so weit nach oben, dass es ganz über der Karte steht, ohne dass sein Anfang unter den Kopf rückt.
   * Reicht die Seite dafür nicht, bekommt sie unten Platz (platzSchaffen). Feste Ziele bleiben.
   */
  private ueberDieKarte(ziel: HTMLElement, blasenOben: number): void {
    if (liegtFest(ziel)) return;
    const r = ziel.getBoundingClientRect();
    const zuViel = r.bottom + POLSTER - blasenOben;
    const luft = r.top - POLSTER - (this.schmal ? 72 : 112);
    if (zuViel <= 1 || luft <= 1) return;
    window.scrollBy({ top: Math.min(zuViel, luft), behavior: 'instant' });
    if (ziel.getBoundingClientRect().bottom + POLSTER > blasenOben + 1) {
      const alt = ziel.style.scrollMarginTop;
      ziel.style.scrollMarginTop = `${this.schmal ? 72 : 112}px`;
      this.platzSchaffen(ziel, blasenOben - POLSTER);
      ziel.style.scrollMarginTop = alt;
    }
  }

  /** Nimmt den Platz aus platzSchaffen zurueck: beim naechsten Schritt und am Ende. */
  private platzFreigeben(): void {
    if (!this.platzUnten) return;
    this.platzUnten.el.style.paddingBottom = this.platzUnten.alt;
    this.platzUnten = null;
  }

  /** Versucht es kurz darauf erneut, solange derselbe Schritt steht und die Wartezeit reicht. */
  private spaeterAusrichten(): void {
    const lauf = this.lauf;
    if (this.nachsuchen >= ZIEL_WARTEZEIT_MS / ZIEL_TAKT_MS) return;
    this.nachsuchen++;
    setTimeout(() => {
      if (lauf === this.lauf) this.ausrichten();
    }, ZIEL_TAKT_MS);
  }

  /** Setzt Lichtkegel, Sprechblase und Pfeil an das Ziel, wie es gerade im Fenster steht. */
  private ausrichten(): void {
    const blase = this.blase?.nativeElement;
    if (!this.stand() || !blase) return;
    const b = { w: blase.offsetWidth, h: blase.offsetHeight };
    const vw = document.documentElement.clientWidth;
    const vh = document.documentElement.clientHeight;

    if (!this.ziel?.isConnected && this.schritt) {
      // Die Seite hat das Element neu gezeichnet (etwa nach dem Laden der Treffer)
      this.ziel = ersterTreffer(this.schritt);
      this.beobachten(this.ziel);
      if (this.ziel) this.insBild(this.ziel);
      else this.spaeterAusrichten();
    }
    this.karteOben.set(false);
    this.hand.set(null);
    if (!this.ziel) {
      this.kegel.set(null);
      this.pfeil.set(null);
      this.blasenOrt.set(this.schmal ? {} : { left: (vw - b.w) / 2, top: (vh - b.h) / 2 });
      this.cdr.detectChanges();
      return;
    }

    if (this.schmal) this.ueberDieKarte(this.ziel, vh - RAND - b.h - RAND);
    const r = this.ziel.getBoundingClientRect();
    if (this.schritt?.tun) {
      const tipp = (this.schritt.tunZiel && this.ziel.querySelector(this.schritt.tunZiel)?.getBoundingClientRect()) || r;
      // Fingerspitze im unteren Drittel: Die Beschriftung des Knopfs bleibt lesbar
      this.hand.set({ x: tipp.left + tipp.width / 2, y: tipp.top + (tipp.height * 2) / 3 });
    }
    const k: Kasten = { x: r.left - POLSTER, y: r.top - POLSTER, w: r.width + 2 * POLSTER, h: r.height + 2 * POLSTER };
    // Am Fensterrand (etwa „Anmelden“ im Kopf) nicht über den Rand hinaus: Der 4-px-Rand des
    // Kegels bliebe sonst abgeschnitten (UX 08.12.2026); das Polster reicht als Abstand zum Ziel
    const innen = (a: number, l: number, max: number): [number, number] => {
      const anfang = Math.max(a, KEGEL_RAND);
      const ende = Math.min(a + l, max - KEGEL_RAND);
      return [anfang, Math.max(ende - anfang, 0)];
    };
    [k.x, k.w] = innen(k.x, k.w, vw);
    [k.y, k.h] = innen(k.y, k.h, vh);

    if (this.schmal) {
      // Die Karte steht unten; der Kegel endet über ihr. Steht das Ziel fest in der
      // unteren Hälfte (untere Leiste), rückt die Karte nach oben.
      const oben = r.top > vh / 2 && liegtFest(this.ziel);
      this.karteOben.set(oben);
      const blasenOben = vh - RAND - b.h - RAND;
      if (!oben && k.y + k.h > blasenOben) k.h = Math.max(40, blasenOben - k.y);
      this.blasenOrt.set({});
      this.pfeil.set(null);
    } else {
      const mitte = (a: number, l: number) => Math.max(RAND, Math.min(a, vw - l - RAND));
      const pfeilX = (x: number) => Math.max(16, Math.min(k.x + k.w / 2 - x - 8, b.w - 32));
      if (k.y + k.h + ABSTAND + b.h <= vh - RAND) {
        const x = mitte(k.x + k.w / 2 - 60, b.w);
        this.blasenOrt.set({ left: x, top: k.y + k.h + ABSTAND });
        this.pfeil.set({ seite: 'oben', versatz: pfeilX(x) });
      } else if (k.x + k.w + ABSTAND + b.w <= vw - RAND) {
        const y = Math.max(RAND, Math.min(k.y, vh - b.h - RAND));
        this.blasenOrt.set({ left: k.x + k.w + ABSTAND, top: y });
        this.pfeil.set({ seite: 'links', versatz: Math.max(16, Math.min(k.y + Math.min(k.h, 80) / 2 - y - 8, b.h - 32)) });
      } else {
        const x = mitte(k.x + k.w / 2 - 60, b.w);
        this.blasenOrt.set({ left: x, top: Math.max(RAND, k.y - ABSTAND - b.h) });
        this.pfeil.set({ seite: 'unten', versatz: pfeilX(x) });
      }
    }
    this.kegel.set(k);
    this.cdr.detectChanges();
  }
}

/** Das erste Element zum Selektor, das eine Fläche hat (nicht versteckt, nicht display:none). */
export function sichtbaresElement(selektor: string): HTMLElement | null {
  for (const el of Array.from(document.querySelectorAll<HTMLElement>(selektor))) {
    const r = el.getBoundingClientRect();
    if (r.width > 0 && r.height > 0 && getComputedStyle(el).visibility !== 'hidden') return el;
  }
  return null;
}

/**
 * Schreibt den Text in das Eingabefeld im Ziel, wenn es leer ist. Über das
 * input-Ereignis, wie beim Tippen: So übernimmt Angular (ngModel) den Wert.
 */
export function vorbelegen(ziel: HTMLElement, text: string): void {
  const feld = ziel.matches('input, textarea')
    ? (ziel as HTMLInputElement)
    : ziel.querySelector<HTMLInputElement | HTMLTextAreaElement>('input, textarea');
  if (!feld || feld.value.trim()) return;
  feld.value = text;
  feld.dispatchEvent(new Event('input', { bubbles: true }));
}
