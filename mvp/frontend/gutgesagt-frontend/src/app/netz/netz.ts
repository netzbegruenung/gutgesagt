import { HttpClient } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { EMPTY, Observable, of, throwError } from 'rxjs';
import { catchError, map, shareReplay, switchMap, take } from 'rxjs/operators';

import { environment } from '../../environments/environment';
import { FunktionenService } from '../services/funktionen.service';
import { stillerKontext } from '../shared/selbst-nachladen';
import { ROUTES } from '../shared/constants/app.constants';

/** Schalter fuer Aussageseite, Netz und Merkmale (services/schalter_service.py). */
export const DETAIL_NETZ_SCHALTER = 'detail_netz';
export const NACHBARN_URL = `${environment.baseUrl}/api/v1/nachbarn`;
/** Mit der zweiten Ebene (je Nachbar seine Nachbarn, leicht und gedeckelt im Suchdienst). */
const TIEFE = '?tiefe=2';
/** So lange gilt Vorgeladenes (Hover, Fokus) als frisch; die Seite nimmt es nur einmal. */
export const VORRAT_MS = 15_000;
const VORRAT_HOECHSTENS = 12;

/** Die Arten der Verbindung, in der Reihenfolge von Legende und Liste. */
export type KantenArt = 'antwort' | 'variante' | 'aehnlich' | 'thema';
export const KANTEN_ARTEN: KantenArt[] = ['antwort', 'variante', 'aehnlich', 'thema'];

/**
 * Name, Zeichen und Linienform je Art: Die Arten unterscheiden sich nie nur in der Farbe
 * (WCAG 1.4.1), sondern auch im Zeichen am Knoten und in der Linie (durchgezogen,
 * doppelt, gestrichelt, gepunktet).
 */
export const KANTE: Record<KantenArt, { name: string; linie: string }> = {
  antwort: { name: 'Antwort', linie: 'durchgezogen' },
  variante: { name: 'Variante', linie: 'doppelt' },
  aehnlich: { name: 'Ähnlich', linie: 'gestrichelt' },
  thema: { name: 'Gleiches Thema', linie: 'gepunktet' },
};

export interface NetzThema {
  schluessel: string;
  name: string;
  motiv: string;
}

export interface NetzNachbar {
  id: string;
  /** 'aussage' oder der Beitragstyp des Backends (commentary, generic_text, post, image). */
  art: string;
  text: string;
  kante: KantenArt;
  motiv?: string | null;
  thema?: NetzThema | null;
  /** Zweite Ebene: die Nachbarn dieses Nachbarn; die Kante gilt zu ihm. */
  weiter?: NetzNachbar[];
  /** Naehe zu dem Knoten, an dem die Kante haengt, 0..1 (GLOSSARY.md "Naehe"); null ohne Anhalt. */
  naehe?: number | null;
}

/** Zwei gezeigte Nachbarn ohne Kante zwischen sich, die sich nah sind (unsichtbare Feder). */
export interface NetzPaar {
  a: string;
  b: string;
  naehe: number;
}

/** Die Nachbarn eines Beitrags und die starken Paare zwischen ihnen. */
export interface BeitragNetz {
  nachbarn: NetzNachbar[];
  paare: NetzPaar[];
}

export interface NetzAntwort {
  id: string;
  content_type: string;
  titel: string;
  nutzung: number;
}

export interface AussageNetz {
  aussage: { id: string; text: string; themen: NetzThema[] };
  /** Alle sichtbaren Antworten, die beste zuerst. */
  antworten: NetzAntwort[];
  nachbarn: NetzNachbar[];
  paare: NetzPaar[];
  gesucht: number | null;
  /** Es gibt mehr Antworten, als die Seite nachschlaegt: "mehr als N". */
  mehr_antworten: boolean;
}

/** Der Weg zu einem Knoten: Aussagen haben ihre eigene Seite, Beitraege ihre. */
export function wegZu(nachbar: Pick<NetzNachbar, 'id' | 'art'>): string[] {
  return nachbar.art === 'aussage' ? [ROUTES.AUSSAGE, nachbar.id] : [ROUTES.BEITRAG, nachbar.id];
}

/** Wie der Nachbar zum Zentrum steht, als kurzer Satz fuer Liste und Screenreader. */
export function kantenSatz(nachbar: NetzNachbar, zentrumIstAussage: boolean): string {
  switch (nachbar.kante) {
    case 'antwort':
      return zentrumIstAussage ? 'Antwort darauf' : 'Die Aussage dazu';
    case 'variante':
      return 'Variante';
    case 'aehnlich':
      return 'Ähnliche Aussage';
    case 'thema':
      return nachbar.thema ? `Gleiches Thema: ${nachbar.thema.name}` : 'Gleiches Thema';
  }
}

function istKante(k: unknown): k is KantenArt {
  return typeof k === 'string' && (KANTEN_ARTEN as string[]).includes(k);
}

function naeheOderNull(n: unknown): number | null {
  return typeof n === 'number' && Number.isFinite(n) ? Math.min(1, Math.max(0, n)) : null;
}

/** Nur vollstaendige Paare mit einer Zahl als Naehe. */
function gueltigePaare(paare: NetzPaar[] | undefined): NetzPaar[] {
  return (paare ?? []).filter((p) => typeof p?.a === 'string' && typeof p?.b === 'string' && naeheOderNull(p.naehe) !== null);
}

/** Nur bekannte Kantenarten, in beiden Ebenen. */
function gueltige(nachbarn: NetzNachbar[] | undefined): NetzNachbar[] {
  return (nachbarn ?? [])
    .filter((n) => istKante(n?.kante))
    .map((n) => ({
      ...n,
      naehe: naeheOderNull(n.naehe),
      weiter: (n.weiter ?? []).filter((w) => istKante(w?.kante)).map((w) => ({ ...w, naehe: naeheOderNull(w.naehe), weiter: [] })),
    }));
}

/**
 * Die Nachbarn fuer Aussage- und Beitragsseite. Meldet FunktionenService den Schalter
 * sicher aus, fragt die App gar nicht; sonst antwortet der Endpunkt auch bei Schalter
 * aus mit 200 (`aktiv: false`), nie 404 (Gateway-fail2ban). null heisst: aus.
 */
@Injectable({ providedIn: 'root' })
export class NachbarnService {
  private readonly http = inject(HttpClient);
  private readonly funktionen = inject(FunktionenService);
  /**
   * Vorgeladenes je Adresse: Der Wechsel im Netz landet ohne Warten. Nur Vorladen legt hinein,
   * die Seite nimmt es einmal heraus; sonst fragt sie frisch (neue Antworten, Moderation).
   */
  private readonly vorrat = new Map<string, { bis: number; antwort$: Observable<unknown> }>();

  /** Die Aussage mit Antworten und Nachbarn; null bei Schalter aus. 404 kommt als Fehler. */
  aussage(id: string): Observable<AussageNetz | null> {
    return this.aussageHolen(id, false);
  }

  private aussageHolen(id: string, vorladen: boolean): Observable<AussageNetz | null> {
    return this.wennAn(() =>
      this.ausVorrat(`${NACHBARN_URL}/aussage/${encodeURIComponent(id)}${TIEFE}`, vorladen, (still) =>
        this.http.get<Partial<AussageNetz> & { aktiv?: boolean }>(`${NACHBARN_URL}/aussage/${encodeURIComponent(id)}${TIEFE}`, {
          context: still ? stillerKontext() : undefined,
        }),
      ).pipe(
        map((antwort) =>
          antwort?.aktiv === false || !antwort?.aussage
            ? null
            : {
                aussage: { ...antwort.aussage, themen: antwort.aussage.themen ?? [] },
                antworten: antwort.antworten ?? [],
                nachbarn: gueltige(antwort.nachbarn),
                paare: gueltigePaare(antwort.paare),
                gesucht: antwort.gesucht ?? null,
                mehr_antworten: antwort.mehr_antworten === true,
              },
        ),
      ),
    );
  }

  /** Die Nachbarn eines Beitrags; null bei Schalter aus. Eine Beigabe: Fehler heissen leer. */
  beitrag(id: string): Observable<BeitragNetz | null> {
    return this.beitragHolen(id, false);
  }

  private beitragHolen(id: string, vorladen: boolean): Observable<BeitragNetz | null> {
    return this.wennAn(() =>
      this.ausVorrat(`${NACHBARN_URL}/beitrag/${encodeURIComponent(id)}${TIEFE}`, vorladen, () =>
        this.http.get<{ aktiv?: boolean; nachbarn?: NetzNachbar[]; paare?: NetzPaar[] }>(`${NACHBARN_URL}/beitrag/${encodeURIComponent(id)}${TIEFE}`, {
          context: stillerKontext(),
        }),
      )
        .pipe(
          map((antwort) =>
            antwort?.aktiv === false ? null : { nachbarn: gueltige(antwort?.nachbarn), paare: gueltigePaare(antwort?.paare) },
          ),
          catchError(() => of(null)),
        ),
    );
  }

  /**
   * Beim Zeigen eines Knotens (Hover, Fokus): sein Netz schon holen, damit der Wechsel
   * ohne Warten landet. Fehler bleiben still; die Seite fragt dann selbst.
   */
  vorladen(knoten: Pick<NetzNachbar, 'id' | 'art'>): void {
    this.vorab(knoten).pipe(catchError(() => EMPTY)).subscribe();
  }

  /**
   * Wie vorladen, aber zum Abwarten (netz-vorab.ts): eine Antwort, dann fertig. Die Seite
   * nimmt sie danach ohne Warten aus dem Vorrat.
   */
  vorab(knoten: Pick<NetzNachbar, 'id' | 'art'>): Observable<AussageNetz | BeitragNetz | null> {
    const abfrage: Observable<AussageNetz | BeitragNetz | null> =
      knoten.art === 'aussage' ? this.aussageHolen(knoten.id, true) : this.beitragHolen(knoten.id, true);
    return abfrage.pipe(take(1));
  }

  /**
   * Vorladen legt (still, ohne Sprung zur Anmeldung) in den Vorrat, solange dort nichts Frisches
   * liegt; die Seite nimmt Frisches einmal heraus oder fragt neu. Fehler bleiben nicht liegen.
   */
  private ausVorrat<T>(url: string, vorladen: boolean, abfrage: (still: boolean) => Observable<T>): Observable<T> {
    const jetzt = Date.now();
    const da = this.vorrat.get(url);
    const frisch = da && da.bis > jetzt ? (da.antwort$ as Observable<T>) : null;
    if (!vorladen) {
      this.vorrat.delete(url);
      return frisch ?? abfrage(false);
    }
    if (frisch) {
      return frisch;
    }
    // Eine 404 bleibt liegen (die Seite fragte sonst gleich noch einmal, und das Gateway zaehlt
    // jede 404); andere Fehler nicht, dort fragt die Seite neu.
    const antwort$ = abfrage(true).pipe(
      map((wert): { wert: T } | { fehler: unknown } => ({ wert })),
      catchError((fehler) => {
        if ((fehler as { status?: number })?.status !== 404) {
          this.vorrat.delete(url);
        }
        return of({ fehler });
      }),
      shareReplay({ bufferSize: 1, refCount: false }),
      switchMap((r) => ('fehler' in r ? throwError(() => r.fehler) : of(r.wert))),
    );
    this.vorrat.set(url, { bis: jetzt + VORRAT_MS, antwort$ });
    if (this.vorrat.size > VORRAT_HOECHSTENS) {
      this.vorrat.delete(this.vorrat.keys().next().value!);
    }
    return antwort$;
  }

  /** Ob der Schalter nicht sicher aus ist (fuer die Aussageseite: sonst gleich "nicht da"). */
  an$(): Observable<boolean | null> {
    return this.funktionen.stand$(DETAIL_NETZ_SCHALTER);
  }

  private wennAn<T>(abfrage: () => Observable<T | null>): Observable<T | null> {
    return this.an$().pipe(
      switchMap((an) => (an === false ? of(null) : abfrage())),
      catchError((fehler) => throwError(() => fehler)),
    );
  }
}

export interface Punkt {
  x: number;
  y: number;
}

/** Das, was in der Mitte steht (Aussage oder Beitrag). */
export interface NetzMitte {
  id: string;
  /** 'aussage' oder der Beitragstyp. */
  art: string;
  text: string;
}

export interface LageKnoten {
  id: string;
  art: string;
  text: string;
  /** 0 Mitte, 1 Nachbar, 2 Nachbar eines Nachbarn (blass, ragt ueber den Rand). */
  tiefe: 0 | 1 | 2;
  x: number;
  y: number;
  winkel: number;
  eltern: string | null;
  kante: KantenArt | null;
  nachbar: NetzNachbar | null;
}

export interface LageKante {
  id: string;
  von: string;
  zu: string;
  art: KantenArt;
  tiefe: 1 | 2;
  /** Naehe der beiden Enden, 0..1; null ohne Anhalt (dann mittlere Laenge und Staerke). */
  naehe: number | null;
}

export interface NetzLage {
  knoten: LageKnoten[];
  kanten: LageKante[];
  /** So viele Nachbarn passen nicht in den Ring; sie stehen in der Liste. */
  weitere: number;
}

/** Ab dieser Breite der Buehne gilt sie als breit (Beschriftung nach aussen, mehr Knoten). */
export const BREIT_AB = 600;

/** Ohne Naehe (alter Suchdienst, Fehler) gilt dieser Wert: alles wie ein mittlerer Abstand. */
const NAEHE_UNBEKANNT = 0.5;
/** So oft schiebt die Feinlage Knoten auseinander und Paare zueinander; fest, ohne Zufall. */
const SCHRITTE = 40;

/** Wie sehr zwei Nachbarn zusammengehoeren: Paar-Naehe, sonst ein gemeinsames Thema. */
function verwandtschaft(a: NetzNachbar, b: NetzNachbar, paare: Map<string, number>): number {
  const paar = paare.get(paarSchluessel(a.id, b.id));
  if (paar !== undefined) {
    return paar;
  }
  const ta = themaVon(a);
  return ta && ta === themaVon(b) ? 0.5 : 0;
}

function paarSchluessel(a: string, b: string): string {
  return a < b ? `${a}|${b}` : `${b}|${a}`;
}

/** Das Thema eines Knotens fuer Gruppe und Hof: das gemeinsame Thema, sonst sein erstes (Motiv). */
export function themaVon(n: Pick<NetzNachbar, 'thema' | 'motiv'>): string | null {
  return n.thema?.motiv ?? n.motiv ?? null;
}

/**
 * Die Reihenfolge im Ring: der erste Nachbar (der beste) bleibt vorn, dann immer der, der dem
 * letzten am naechsten steht. So liegen Verwandte nebeneinander; bei Gleichstand bleibt die
 * Reihenfolge des Suchdiensts (stabil, kein Springen).
 */
export function ringFolge(nachbarn: NetzNachbar[], paare: Map<string, number>): NetzNachbar[] {
  if (nachbarn.length < 3) {
    return [...nachbarn];
  }
  const offen = nachbarn.slice(1);
  const folge = [nachbarn[0]];
  while (offen.length) {
    const letzter = folge[folge.length - 1];
    let beste = 0;
    for (let i = 1; i < offen.length; i++) {
      if (verwandtschaft(letzter, offen[i], paare) > verwandtschaft(letzter, offen[beste], paare)) {
        beste = i;
      }
    }
    folge.push(offen.splice(beste, 1)[0]);
  }
  return folge;
}

/**
 * Die Lage im Netz (Variante D „Punkte und Himmel“, Klickdummy 09.12.; Naehe 09.12.): die Mitte,
 * Ring 1 auf einer Ellipse ab oben im Uhrzeigersinn, Ring 2 je Nachbar nach aussen aufgefaechert.
 * Die Naehe (GLOSSARY.md "Naehe") formt den Ring: Nahes steht dichter an der Mitte, Verwandte
 * nebeneinander mit kleinerem Abstand, Fremde mit Luft dazwischen; starke Paare ziehen sich wie
 * unsichtbare Federn an. Alles ohne Zufall: gleiche Daten, gleiches Bild. Ring 2 darf ueber den
 * Rand ragen; die Buehne blendet ihn per Maske aus. Kein Knoten kommt doppelt.
 */
export function netzLage(
  mitte: NetzMitte,
  nachbarn: NetzNachbar[],
  breite: number,
  hoehe: number,
  aus: ReadonlySet<KantenArt> = new Set(),
  paare: NetzPaar[] = [],
): NetzLage {
  const schmal = breite < BREIT_AB;
  const cx = breite / 2;
  const cy = hoehe / 2 - 10;
  const r1 = schmal ? 105 : Math.min(215, Math.max(140, breite / 2 - 150));
  const r2 = schmal ? 178 : r1 + 155;
  const sy = schmal ? 1.18 : 0.68;
  const ring = nachbarn.filter((n) => !aus.has(n.kante));
  const paarNaehe = new Map(paare.map((p) => [paarSchluessel(p.a, p.b), p.naehe]));
  const sichtbar = ringFolge(ring.slice(0, schmal ? 6 : 8), paarNaehe);
  const jeNachbar = schmal ? 2 : 3;
  const sektor = (2 * Math.PI) / Math.max(sichtbar.length, 1);
  // Luecken zwischen Nachbarn: verwandte rücken zusammen, fremde bekommen mehr Platz
  const luecken = sichtbar.map((n, i) => 1 - 0.35 * verwandtschaft(n, sichtbar[(i + 1) % sichtbar.length], paarNaehe));
  const summe = luecken.reduce((a, b) => a + b, 0) || 1;
  // Wie weit ein Nachbar von der Mitte steht: nah bei 1, fern bei 0 (Faktor auf den Radius)
  const abstand = (naehe: number | null | undefined) => {
    const n = naehe ?? NAEHE_UNBEKANNT;
    return schmal ? 1.14 - 0.28 * n : 1.24 - 0.48 * n;
  };
  const knoten: LageKnoten[] = [
    { ...mitte, tiefe: 0, x: cx, y: cy, winkel: 0, eltern: null, kante: null, nachbar: null },
  ];
  const kanten: LageKante[] = [];
  const schon = new Set([mitte.id, ...sichtbar.map((n) => n.id)]);
  // Schmal beginnt der Ring oben: So liegt kein Nachbar waagerecht neben der Mitte, deren
  // Beschriftung sonst mit seiner zusammenstiesse. Breit beginnt er versetzt (Beschriftung aussen).
  let w = sichtbar.length === 1 ? -Math.PI / 2 : -Math.PI / 2 + (schmal ? 0 : 0.5 * sektor);
  const ring1 = sichtbar.map((n, i) => {
    const r = r1 * abstand(n.naehe);
    const k: LageKnoten = {
      id: n.id,
      art: n.art,
      text: n.text,
      tiefe: 1,
      x: cx + r * Math.cos(w),
      y: cy + r * sy * Math.sin(w),
      winkel: w,
      eltern: mitte.id,
      kante: n.kante,
      nachbar: n,
    };
    w += (luecken[i] / summe) * 2 * Math.PI;
    knoten.push(k);
    kanten.push({ id: n.id, von: mitte.id, zu: n.id, art: n.kante, tiefe: 1, naehe: n.naehe ?? null });
    return k;
  });
  const faecher = Math.min(sektor * 0.8, 1.3);
  ring1.forEach((p) => {
    const kinder = (p.nachbar!.weiter ?? []).filter((w) => !aus.has(w.kante) && !schon.has(w.id)).slice(0, jeNachbar);
    const vonMitte = Math.hypot(p.x - cx, (p.y - cy) / sy);
    kinder.forEach((k, j) => {
      schon.add(k.id);
      const winkel = p.winkel + (kinder.length === 1 ? 0 : (j / (kinder.length - 1) - 0.5) * faecher);
      const r = vonMitte + (r2 - r1) * abstand(k.naehe);
      knoten.push({
        id: k.id,
        art: k.art,
        text: k.text,
        tiefe: 2,
        x: cx + r * Math.cos(winkel),
        y: cy + r * sy * Math.sin(winkel),
        winkel,
        eltern: p.id,
        kante: k.kante,
        nachbar: k,
      });
      kanten.push({ id: `${p.id}>${k.id}`, von: p.id, zu: k.id, art: k.kante, tiefe: 2, naehe: k.naehe ?? null });
    });
  });
  feinlage(knoten, paarNaehe, { cx, cy, r1, sy, schmal });
  return { knoten, kanten, weitere: ring.length - sichtbar.length };
}

/**
 * Die Feinlage: wenige feste Schritte, in denen starke Paare sich anziehen und zu dichte Knoten
 * sich abstossen. Die Mitte bleibt stehen, Ring 1 bleibt in seinem Band um die Mitte (sonst
 * ragten Beschriftungen hinaus). Danach gilt der Winkel des Ergebnisses (Pfeiltasten im
 * Uhrzeigersinn, Beschriftung nach aussen).
 */
function feinlage(
  knoten: LageKnoten[],
  paare: Map<string, number>,
  m: { cx: number; cy: number; r1: number; sy: number; schmal: boolean },
): void {
  const beweglich = knoten.filter((k) => k.tiefe > 0);
  const je = new Map(beweglich.map((k) => [k.id, k]));
  // Nach Schluessel geordnet: dieselben Paare in anderer Reihenfolge ergeben dasselbe Bild
  const federn = [...paare.entries()]
    .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))
    .map(([schluessel, naehe]) => {
      const [a, b] = schluessel.split('|');
      return { a: je.get(a), b: je.get(b), naehe };
    })
    .filter((f): f is { a: LageKnoten; b: LageKnoten; naehe: number } => !!f.a && !!f.b);
  const mindest = (a: LageKnoten, b: LageKnoten) =>
    a.tiefe === 1 && b.tiefe === 1 ? (m.schmal ? 62 : 56) : a.tiefe === 2 && b.tiefe === 2 ? 16 : 30;
  for (let s = 0; s < SCHRITTE; s++) {
    for (const f of federn) {
      const zug = 0.003 * f.naehe;
      const dx = (f.b.x - f.a.x) * zug;
      const dy = (f.b.y - f.a.y) * zug;
      f.a.x += dx;
      f.a.y += dy;
      f.b.x -= dx;
      f.b.y -= dy;
    }
    for (let i = 0; i < beweglich.length; i++) {
      for (let j = i + 1; j < beweglich.length; j++) {
        const a = beweglich[i];
        const b = beweglich[j];
        if (a.tiefe === 1 && b.tiefe === 1) {
          beschriftungTrennen(a, b, m);
        }
        let dx = b.x - a.x;
        let dy = b.y - a.y;
        let d = Math.hypot(dx, dy);
        const soll = mindest(a, b);
        if (d >= soll) {
          continue;
        }
        if (d < 0.01) {
          // Genau aufeinander: fest nach dem Winkel des spaeteren trennen, nie zufaellig
          dx = Math.cos(b.winkel);
          dy = Math.sin(b.winkel);
          d = 1;
        }
        const schub = (soll - d) / d / 2;
        // Ring 1 weicht Ring 2 nicht aus: der blasse Ausblick macht Platz
        const anteilA = a.tiefe < b.tiefe ? 0 : b.tiefe < a.tiefe ? 2 : 1;
        a.x -= dx * schub * anteilA;
        a.y -= dy * schub * anteilA;
        b.x += dx * schub * (2 - anteilA);
        b.y += dy * schub * (2 - anteilA);
      }
    }
    for (const k of beweglich) {
      if (k.tiefe !== 1) {
        continue;
      }
      // Im Band um die Mitte halten
      const ex = k.x - m.cx;
      const ey = (k.y - m.cy) / m.sy;
      const r = Math.hypot(ex, ey) || 1;
      // Schmal steht die Beschriftung der Mitte breit unter ihr: Ring 1 bleibt weiter weg
      const ziel = Math.min(Math.max(r, m.r1 * (m.schmal ? 0.92 : 0.72)), m.r1 * (m.schmal ? 1.16 : 1.28));
      k.x = m.cx + (ex / r) * ziel;
      k.y = m.cy + (ey / r) * ziel * m.sy;
    }
  }
  for (const k of beweglich) {
    k.winkel = winkelImRing(Math.atan2((k.y - m.cy) / m.sy, k.x - m.cx));
  }
}

/**
 * Zwei Nachbarn in Ring 1, deren Beschriftungen sich ueberdecken wuerden, senkrecht trennen.
 * Breit steht die Beschriftung einzeilig nach aussen (nur auf derselben Seite ein Konflikt),
 * schmal zweizeilig unter dem Knoten.
 */
function beschriftungTrennen(a: LageKnoten, b: LageKnoten, m: { cx: number; schmal: boolean }): void {
  const gleicheSeite = Math.sign(a.x - m.cx) === Math.sign(b.x - m.cx);
  const [bx, by] = m.schmal ? [104, 46] : gleicheSeite ? [230, 26] : [0, 0];
  const dx = Math.abs(b.x - a.x);
  const dy = b.y - a.y;
  if (dx >= bx || Math.abs(dy) >= by) {
    return;
  }
  // Fest nach Reihenfolge, wenn beide gleich hoch stehen: der spaetere nach unten
  const richtung = dy === 0 ? 1 : Math.sign(dy);
  const schub = (by - Math.abs(dy)) / 2;
  a.y -= richtung * schub;
  b.y += richtung * schub;
}

/** Winkel ab oben im Uhrzeigersinn fortlaufend (−π/2 bis 3π/2), wie der Ring gelegt wird. */
function winkelImRing(w: number): number {
  return w < -Math.PI / 2 ? w + 2 * Math.PI : w;
}

/** Ein zarter Hof hinter Nachbarn mit gemeinsamem Thema. */
export interface Hof {
  /** Das Motiv des Themas; nur Schluessel, der Hof ist reine Zierde (aria-hidden). */
  thema: string;
  x: number;
  y: number;
  rx: number;
  ry: number;
  /** 0..4: einer von fuenf zarten Toenen, fest je Thema. */
  ton: number;
  /** Der Name darunter, wenn ein Nachbar der Gruppe ihn mitbringt (Kante "Gleiches Thema"). */
  name: string | null;
  /** Wo die Mitglieder stehen, in der Reihenfolge des Rings: Der Nebel folgt ihnen. */
  punkte: Punkt[];
}

/** Die Hoefe: je Thema, das mindestens zwei Nachbarn in Ring 1 teilen, eine weiche Ellipse um sie. */
export function hoefe(knoten: Pick<LageKnoten, 'tiefe' | 'x' | 'y' | 'nachbar'>[]): Hof[] {
  const gruppen = new Map<string, { x: number; y: number }[]>();
  const namen = new Map<string, string>();
  for (const k of knoten) {
    // Nur Aussagen tragen Themen; Beitraege haben keins und bilden keinen Hof
    const thema = k.tiefe === 1 && k.nachbar ? themaVon(k.nachbar) : null;
    if (thema) {
      gruppen.set(thema, [...(gruppen.get(thema) ?? []), { x: k.x, y: k.y }]);
      if (k.nachbar?.thema?.motiv === thema) {
        namen.set(thema, k.nachbar.thema.name);
      }
    }
  }
  return [...gruppen.entries()]
    .filter(([, punkte]) => punkte.length >= 2)
    .map(([thema, punkte]) => {
      const x = punkte.reduce((s, p) => s + p.x, 0) / punkte.length;
      const y = punkte.reduce((s, p) => s + p.y, 0) / punkte.length;
      const rx = Math.max(...punkte.map((p) => Math.abs(p.x - x))) + 38;
      const ry = Math.max(...punkte.map((p) => Math.abs(p.y - y))) + 38;
      let h = 0;
      for (const c of thema) {
        h = (h * 31 + c.charCodeAt(0)) >>> 0;
      }
      return { thema, x, y, rx, ry, ton: h % 5, name: namen.get(thema) ?? null, punkte };
    });
}

/**
 * Die Lage gleich nach dem Klick, bevor die Seite das Netz des Ziels hat: Das Ziel rueckt in
 * die Mitte, seine bekannten Nachbarn (Ring 2) werden Ring 1, die alte Mitte wird Nachbar und
 * nimmt die uebrigen alten Nachbarn mit. Fuer ein Ziel aus Ring 2 fuehrt der Weg ueber seinen
 * Nachbarn. Kommt das echte Netz, gleitet alles an seinen Platz.
 */
export function vorlaeufig(
  mitte: NetzMitte,
  nachbarn: NetzNachbar[],
  zielId: string,
): { mitte: NetzMitte; nachbarn: NetzNachbar[] } {
  const ohneWeiter = (n: NetzNachbar): NetzNachbar => ({ ...n, weiter: [] });
  // Die Naehe ist ein Wert zwischen zwei Knoten: Sie gilt nach dem Umruecken in die andere Richtung
  const alteMitte = (kante: KantenArt, naehe: number | null | undefined, weiter: NetzNachbar[]): NetzNachbar => ({
    ...mitte,
    kante,
    naehe: naehe ?? null,
    weiter,
  });
  const ziel = nachbarn.find((n) => n.id === zielId);
  if (ziel) {
    return {
      mitte: { id: ziel.id, art: ziel.art, text: ziel.text },
      nachbarn: [
        alteMitte(ziel.kante, ziel.naehe, nachbarn.filter((n) => n.id !== zielId).slice(0, 3).map(ohneWeiter)),
        ...(ziel.weiter ?? []).filter((w) => w.id !== mitte.id).map(ohneWeiter),
      ],
    };
  }
  const eltern = nachbarn.find((n) => n.weiter?.some((w) => w.id === zielId));
  const weit = eltern?.weiter?.find((w) => w.id === zielId);
  if (!eltern || !weit) {
    return { mitte, nachbarn };
  }
  return {
    mitte: { id: weit.id, art: weit.art, text: weit.text },
    nachbarn: [{ ...eltern, kante: weit.kante, naehe: weit.naehe ?? null, weiter: [alteMitte(eltern.kante, eltern.naehe, [])] }],
  };
}

/** Ein Text in hoechstens zwei Zeilen zu je `max` Zeichen, sonst mit Auslassung. */
export function umbrechen(text: string, max: number): string[] {
  const zeilen: string[] = [''];
  for (const wort of (text ?? '').split(/\s+/).filter(Boolean)) {
    const letzte = zeilen[zeilen.length - 1];
    const neu = `${letzte} ${wort}`.trim();
    if (neu.length > max && letzte) {
      zeilen.push(wort);
    } else {
      zeilen[zeilen.length - 1] = neu;
    }
  }
  if (zeilen.length > 2) {
    const zweite = zeilen[1].length > max - 1 ? zeilen[1].slice(0, max - 1) : zeilen[1];
    return [zeilen[0], `${zweite}…`];
  }
  return zeilen.map((z) => (z.length > max ? `${z.slice(0, max - 1)}…` : z));
}
