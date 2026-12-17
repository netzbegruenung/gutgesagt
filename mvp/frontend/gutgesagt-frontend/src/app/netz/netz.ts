import { HttpClient } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { EMPTY, Observable, of, throwError } from 'rxjs';
import { catchError, map, shareReplay, switchMap, take } from 'rxjs/operators';

import { environment } from '../../environments/environment';
import { FunktionenService } from '../services/funktionen.service';
import { stillerKontext } from '../shared/selbst-nachladen';
import { ROUTES } from '../shared/constants/app.constants';
import { MASSSTAB_MIN, ZOOM_STUFE } from './netz-zoom';

/** Schalter fuer Aussageseite, Netz und Merkmale (services/schalter_service.py). */
export const DETAIL_NETZ_SCHALTER = 'detail_netz';
export const NACHBARN_URL = `${environment.baseUrl}/api/v1/nachbarn`;
/** Mit der zweiten Ebene (je Nachbar seine Nachbarn, leicht und gedeckelt im Suchdienst). */
const TIEFE = '?tiefe=2';
/** So lange gilt Vorgeladenes (Hover, Fokus) als frisch; die Seite nimmt es nur einmal. */
export const VORRAT_MS = 15_000;
const VORRAT_HOECHSTENS = 12;

/** Die Arten der Verbindung, in der Reihenfolge von Zeichenerklaerung und Liste. */
export type KantenArt = 'antwort' | 'variante' | 'aehnlich' | 'thema';
export const KANTEN_ARTEN: KantenArt[] = ['antwort', 'variante', 'aehnlich', 'thema'];

/**
 * Name, Zeichen und Linienform je Art: Die Arten unterscheiden sich nie nur in der Farbe
 * (WCAG 1.4.1), sondern auch im Zeichen am Knoten und in der Linie (durchgezogen,
 * doppelt, gestrichelt, gepunktet).
 */
export const KANTE: Record<KantenArt, { name: string; linie: string; richtung?: string }> = {
  // Gerichtet (Entscheidung 17.12.): ein sehr kleiner Pfeil an der Linie, kein Text im Bild
  antwort: { name: 'Antwort', linie: 'durchgezogen', richtung: 'Pfeil zeigt zur Aussage' },
  variante: { name: 'Variante', linie: 'doppelt', richtung: 'Pfeil zeigt zum Original' },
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
  /** Wie oft eine Antwort genutzt wurde (nur Antworten einer Aussage, aus `antworten`); sonst fehlt sie. */
  nutzung?: number | null;
  /** Kante „Variante“: Dieser ist das Original, auf dem der andere beruht; sonst eine Variante davon. */
  original?: boolean;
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
  /** Das Sternbild seiner Aussage (wie auf der Aussageseite); null ohne Aussage oder bei Fehler. */
  sternbild: AussageNetz | null;
  /**
   * Antwortet er auf mehrere Aussagen: je Aussage ein Sternbild (nur ihre besten Antworten, ohne
   * ihn), die Seite legt sie nebeneinander, ihn als Bruecke dazwischen. Sonst leer.
   */
  sternbilder: AussageNetz[];
  /** Die Naehe der Aussagen dieser Sternbilder untereinander: nahe stehen dichter (17.12.). */
  sternbildPaare: NetzPaar[];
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
      return nachbar.original ? 'Das Original, auf dem dies beruht' : 'Variante';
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

type RohesAussageNetz = Partial<AussageNetz> & { aktiv?: boolean };

/** Eine Aussage mit Antworten und Nachbarn, wie der Suchdienst sie schickt; null ohne Aussage. */
function alsAussageNetz(antwort: RohesAussageNetz | null | undefined): AussageNetz | null {
  if (!antwort?.aussage) {
    return null;
  }
  return {
    aussage: { ...antwort.aussage, themen: antwort.aussage.themen ?? [] },
    antworten: antwort.antworten ?? [],
    nachbarn: gueltige(antwort.nachbarn),
    paare: gueltigePaare(antwort.paare),
    gesucht: antwort.gesucht ?? null,
    mehr_antworten: antwort.mehr_antworten === true,
  };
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
        this.http.get<RohesAussageNetz>(`${NACHBARN_URL}/aussage/${encodeURIComponent(id)}${TIEFE}`, {
          context: still ? stillerKontext() : undefined,
        }),
      ).pipe(
        map((antwort) => (antwort?.aktiv === false ? null : alsAussageNetz(antwort))),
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
        this.http.get<{
          aktiv?: boolean;
          nachbarn?: NetzNachbar[];
          paare?: NetzPaar[];
          sternbild?: RohesAussageNetz | null;
          sternbilder?: RohesAussageNetz[] | null;
          sternbild_paare?: NetzPaar[];
        }>(`${NACHBARN_URL}/beitrag/${encodeURIComponent(id)}${TIEFE}`, {
          context: stillerKontext(),
        }),
      )
        .pipe(
          map((antwort) =>
            antwort?.aktiv === false
              ? null
              : {
                  nachbarn: gueltige(antwort?.nachbarn),
                  paare: gueltigePaare(antwort?.paare),
                  sternbild: alsAussageNetz(antwort?.sternbild),
                  sternbilder: (Array.isArray(antwort?.sternbilder) ? antwort.sternbilder : [])
                    .map((s) => alsAussageNetz(s))
                    .filter((s): s is AussageNetz => s !== null),
                  sternbildPaare: gueltigePaare(antwort?.sternbild_paare),
                },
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
  /** Wofuer der Knoten im Sternbild steht (Detailstufen entscheiden danach, wie er erscheint). */
  rolle: Rolle;
  /** Nutzung im Vergleich zur meistgenutzten gezeigten, 0..1 (Groesse); null ohne Zahl. */
  gewicht: number | null;
  /**
   * Ab welcher Ebene des semantischen Zooms der Knoten erscheint: Was ueber die Auswahl der
   * Ebene 1 hinausgeht, liegt schon an seinem Platz, erscheint aber erst beim Herauszoomen.
   */
  ebene: 1 | 2;
  /** Der stumme Hinweis am Rand, dass weiter draussen mehr liegt (Antippen zoomt heraus). */
  hinweis: boolean;
  /** Mehrere Sternbilder (brueckenLage): zu welchem der Knoten gehoert, 0, 1 oder 2. */
  bild?: number;
  /** Mehrere Sternbilder: die Aussage in der Mitte ihres Sternbilds. */
  kopf?: boolean;
}

export interface LageKante {
  id: string;
  von: string;
  zu: string;
  art: KantenArt;
  tiefe: 1 | 2;
  /** Naehe der beiden Enden, 0..1; null ohne Anhalt (dann mittlere Laenge und Staerke). */
  naehe: number | null;
  /** Die Rolle des Knotens am Ende (`zu`). */
  rolle: Rolle;
}

export interface NetzLage {
  knoten: LageKnoten[];
  kanten: LageKante[];
}

/** Ab dieser Breite der Buehne gilt sie als breit (Beschriftung nach aussen, mehr Knoten). */
export const BREIT_AB = 600;
/**
 * Ab dieser Breite der Buehne (Desktop) nutzt das Netz das Feld: hoehere Buehne, weitere Ringe.
 * Die Seiten wechseln per Media-Query ab 1024 px Fensterbreite auf Desktop; die Buehne ist so breit
 * wie main, also das Fenster ohne Scrollleiste (gut 17 px). Damit beides zugleich umschaltet,
 * gilt hier 1024 minus Scrollleiste.
 */
export const GROSS_AB = 1004;

/**
 * Die Rolle eines Knotens im Sternbild (GLOSSARY.md "Netz"): die Mitte, der Kern (ihr Sternbild:
 * auf einer Aussage ihre Antworten, sonst die Aussage, auf die der Beitrag antwortet), der Rand
 * (Nachbarn: aehnlich, gleiches Thema, Varianten; nur angedeutet) und deren Nachbarn (zweite Ebene).
 */
export type Rolle = 'mitte' | 'kern' | 'rand' | 'weiter';

/** Wie eine Rolle in einer Detailstufe erscheint. */
export interface Darstellung {
  /** voll: deckend; blass: angedeutet; punkt: zu einem kleinen Punkt verdichtet; aus: nicht im Bild. */
  form: 'voll' | 'blass' | 'punkt' | 'aus';
  /** alle: jeder Knoten mit Titel; erster: nur der erste (meistgenutzte); keiner. */
  titel: 'alle' | 'erster' | 'keiner';
  /** Mit Tastatur, Screenreader und Zeiger erreichbar. */
  bedienbar: boolean;
}

/**
 * Eine Detailstufe des semantischen Zooms: drei Ebenen (1 Aussage mit Antworten, 2 Nachbarschaft
 * und Themen-Gegend, 3 Himmel), je grob und fein. Herauszoomen wechselt die Stufe, die Lage bleibt
 * (ruhige Lage): Eine Stufe bestimmt nur, wie Knoten erscheinen, nie wo sie stehen.
 */
export interface Detailstufe {
  id: 'e1-fein' | 'e1-grob' | 'e2-fein' | 'e2-grob' | 'e3-fein' | 'e3-grob';
  ebene: 1 | 2 | 3;
  /** Kurz fuer Screenreader, wenn Knopf oder Taste die Stufe wechseln. */
  name: string;
  /** Ab diesem Massstab (einschliesslich) gilt die Stufe, bis zur naechsthoeheren. */
  ab: number;
  /** Auf diesen Massstab springen Knopf und Taste, wenn sie diese Stufe ansteuern. */
  bei: number;
  /** Je Rolle; `weiter` gilt fuer die Nachbarn der Randknoten (die des Kerns zeigt `geschwister`). */
  rollen: Record<Exclude<Rolle, 'mitte'>, Darstellung>;
  /**
   * Die zweite Ebene hinter dem Kern, wenn die Mitte ein Beitrag ist: die weiteren Antworten seiner
   * Aussage (das Sternbild, um das es geht), angedeutet statt verborgen.
   */
  geschwister: Darstellung;
  /** Die Namen der Themen-Gegenden (Nebel) auch am Handy. */
  gegenden: boolean;
}

const D = (form: Darstellung['form'], titel: Darstellung['titel'], bedienbar: boolean): Darstellung => ({ form, titel, bedienbar });

/**
 * Die Stufen, feinste zuerst. Die einzige Stelle, die den Massstab auf eine Stufe abbildet
 * (detailstufe). Ebene 3 (Himmel mit Themen-Sternbildern) ist angelegt, aber noch nicht erreichbar:
 * MASSSTAB_MIN liegt darueber, solange die Daten dafuer fehlen (keine Aussagen ausserhalb der
 * Nachbarschaft, keine Lage aus Einbettungen). Oberhalb von RING2_AB (netz-zoom.ts) ist in
 * Ebene 1 fein zusaetzlich die zweite Ebene beschriftet und bedienbar (Nahsicht).
 */
export const DETAILSTUFEN: readonly Detailstufe[] = [
  {
    id: 'e1-fein', ebene: 1, name: 'Sternbild, alle Titel', ab: 1, bei: 1, geschwister: D('blass', 'keiner', true), gegenden: false,
    rollen: { kern: D('voll', 'alle', true), rand: D('blass', 'keiner', true), weiter: D('aus', 'keiner', false) },
  },
  {
    id: 'e1-grob', ebene: 1, name: 'Sternbild, nur der meistgenutzte Titel', ab: 0.78, bei: 0.86, geschwister: D('blass', 'keiner', true), gegenden: false,
    rollen: { kern: D('voll', 'erster', true), rand: D('blass', 'keiner', true), weiter: D('aus', 'keiner', false) },
  },
  {
    id: 'e2-fein', ebene: 2, name: 'Nachbarschaft', ab: 0.6, bei: 0.68, geschwister: D('punkt', 'keiner', false), gegenden: false,
    rollen: { kern: D('punkt', 'keiner', true), rand: D('voll', 'alle', true), weiter: D('punkt', 'keiner', false) },
  },
  {
    id: 'e2-grob', ebene: 2, name: 'Nachbarschaft mit Themen', ab: 0.45, bei: 0.5, geschwister: D('punkt', 'keiner', false), gegenden: true,
    rollen: { kern: D('punkt', 'keiner', false), rand: D('voll', 'keiner', true), weiter: D('aus', 'keiner', false) },
  },
  {
    id: 'e3-fein', ebene: 3, name: 'Himmel', ab: 0.3, bei: 0.36, geschwister: D('aus', 'keiner', false), gegenden: true,
    rollen: { kern: D('aus', 'keiner', false), rand: D('punkt', 'keiner', true), weiter: D('aus', 'keiner', false) },
  },
  {
    id: 'e3-grob', ebene: 3, name: 'Himmel', ab: 0, bei: 0.25, geschwister: D('aus', 'keiner', false), gegenden: true,
    rollen: { kern: D('aus', 'keiner', false), rand: D('aus', 'keiner', false), weiter: D('aus', 'keiner', false) },
  },
];

/**
 * Die Detailstufe zu einem Massstab. Ohne Rand (keine Nachbarn) gibt es keine Nachbarschaft zu
 * zeigen: Dann bleibt es beim Sternbild (Ebene 1 grob), statt die Antworten nur zu verdichten;
 * liegen weitere Antworten innen (`mitKernWeiter`), endet es bei Ebene 2 fein, wo sie antippbar sind.
 */
export function detailstufe(k: number, mitRand = true, mitKernWeiter = false): Detailstufe {
  const stufe = DETAILSTUFEN.find((s) => k >= s.ab - 1e-6) ?? DETAILSTUFEN[DETAILSTUFEN.length - 1];
  if (mitRand || stufe.ebene < 2) {
    return stufe;
  }
  return mitKernWeiter ? DETAILSTUFEN[2] : DETAILSTUFEN[1];
}

/**
 * Der naechste Massstab fuer Knopf und Taste: unterhalb von 1 je ein Schritt eine Detailstufe
 * (soweit erreichbar), darueber wie bisher je Schritt ZOOM_STUFE.
 */
export function naechsterMassstab(k: number, richtung: 1 | -1): number {
  const marken = DETAILSTUFEN.map((s) => s.bei).filter((b) => b <= 1 && b >= MASSSTAB_MIN - 1e-6);
  if (richtung > 0) {
    const groesser = marken.filter((b) => b > k + 1e-3);
    return k < 1 - 1e-3 && groesser.length ? Math.min(...groesser) : k * ZOOM_STUFE;
  }
  if (k > 1 + 1e-3) {
    return Math.max(1, k / ZOOM_STUFE);
  }
  const kleiner = marken.filter((b) => b < k - 1e-3);
  return kleiner.length ? Math.max(...kleiner) : MASSSTAB_MIN;
}

/**
 * So viele Knoten je Rolle stehen in Ebene 1 im Bild und wie viele dazu erst ab Ebene 2 ([schmal,
 * breit]). Was darueber hinausgeht, steht nur in der Liste. Kein „+N“ (Entscheidung 16.12.): Mehr
 * zeigt das Herauszoomen.
 */
export const PLAETZE: Record<'kern' | 'rand', { ebene1: [number, number]; ebene2: [number, number] }> = {
  kern: { ebene1: [6, 8], ebene2: [4, 6] },
  rand: { ebene1: [4, 6], ebene2: [6, 10] },
};

/** ID des stummen Randhinweises. */
export const HINWEIS_ID = 'netz:weiter-draussen';

/**
 * Die Antworten einer Aussage (alle, mit Nutzung) als Nachbarn: Wer schon unter den Nachbarn
 * steht (mit Naehe und zweiter Ebene), bleibt so und bekommt die Nutzung dazu; die uebrigen kommen
 * als Antwort ohne Naehe hinzu. Ohne Antwortenliste bleiben die Nachbarn, wie sie sind.
 */
export function mitAntworten(nachbarn: NetzNachbar[], antworten: NetzAntwort[] | null | undefined): NetzNachbar[] {
  if (!antworten?.length) {
    return nachbarn;
  }
  const je = new Map(nachbarn.map((n) => [n.id, n]));
  const schon = new Set<string>();
  const aus = antworten.map((a): NetzNachbar => {
    schon.add(a.id);
    const da = je.get(a.id);
    return da
      ? { ...da, nutzung: a.nutzung }
      : { id: a.id, art: a.content_type, text: a.titel, kante: 'antwort', naehe: null, weiter: [], nutzung: a.nutzung };
  });
  return [...nachbarn.filter((n) => n.kante === 'antwort' && !schon.has(n.id)), ...aus, ...nachbarn.filter((n) => n.kante !== 'antwort')];
}

/** Meistgenutzt zuerst; ohne Zahl hinten, sonst bleibt die Reihenfolge (stabil). */
export function nachNutzung(nachbarn: NetzNachbar[]): NetzNachbar[] {
  const wert = (n: NetzNachbar) => (typeof n.nutzung === 'number' ? n.nutzung : -1);
  return nachbarn.map((n, i) => ({ n, i })).sort((a, b) => wert(b.n) - wert(a.n) || a.i - b.i).map((x) => x.n);
}

/**
 * Kern und Rand: Der Kern sind die Antworten (Kante "Antwort"), meistgenutzt zuerst; gibt es keine,
 * ist alles Kern (sonst bliebe die Mitte allein). Der Rand ist der Rest in der Reihenfolge des Suchdiensts.
 */
export function kernUndRand(ring: NetzNachbar[]): { kern: NetzNachbar[]; rand: NetzNachbar[] } {
  const antworten = ring.filter((n) => n.kante === 'antwort');
  return antworten.length
    ? { kern: nachNutzung(antworten), rand: ring.filter((n) => n.kante !== 'antwort') }
    : { kern: ring, rand: [] };
}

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

/** Geometrie der Lage, fuer Feinlage und Beschriftung. */
interface Mass {
  cx: number;
  cy: number;
  r1: number;
  rr: number;
  sy: number;
  schmal: boolean;
}

/**
 * Die Lage im Netz, „Sternbild je Aussage“ (Entscheidung 16.12.): die Mitte, um sie ihr Kern
 * (die Antworten, meistgenutzt zuerst ab oben im Uhrzeigersinn, groesser je mehr genutzt), aussen
 * der Rand (Nachbarn, nach Naehe: Nahes dichter, Verwandte nebeneinander, starke Paare ziehen sich
 * an), dahinter die zweite Ebene der Randknoten. Je Rolle steht nur eine Auswahl in Ebene 1
 * (PLAETZE); weitere liegen schon an ihrem Platz (Kern innen verdichtet, Rand weiter draussen) und
 * erscheinen erst ab Ebene 2. Ein stummer Hinweis am Rand sagt, dass draussen mehr liegt.
 * Alles ohne Zufall: gleiche Daten, gleiches Bild, in jeder Stufe dieselbe Lage (die Detailstufe
 * entscheidet nur, wie Knoten erscheinen). Kein Knoten kommt doppelt.
 */
export function netzLage(
  mitte: NetzMitte,
  nachbarn: NetzNachbar[],
  breite: number,
  hoehe: number,
  paare: NetzPaar[] = [],
  vorn: string | null = null,
): NetzLage {
  const schmal = breite < BREIT_AB;
  const gross = breite >= GROSS_AB;
  const cx = breite / 2;
  const cy = hoehe / 2 - 10;
  // Am Desktop nutzt das Netz das Feld: weiterer Ring, mehr Abstand nach aussen
  const r1 = schmal ? 105 : Math.min(gross ? 270 : 215, Math.max(140, breite / 2 - 150));
  const rr = schmal ? 162 : r1 + (gross ? 165 : 135);
  const sy = schmal ? 1.18 : 0.68;
  const m: Mass = { cx, cy, r1, rr, sy, schmal };
  const ring = nachbarn;
  const paarNaehe = new Map(paare.map((p) => [paarSchluessel(p.a, p.b), p.naehe]));
  const { kern: alleKern, rand } = kernUndRand(ring);
  const i = schmal ? 0 : 1;
  // Was vorn stehen muss (der Beitrag dieser Seite), steht in Ebene 1, auch wenn wenig genutzt
  const vornIndex = vorn ? alleKern.findIndex((n) => n.id === vorn) : -1;
  const kern =
    vornIndex >= PLAETZE.kern.ebene1[i]
      ? [...alleKern.slice(0, PLAETZE.kern.ebene1[i] - 1), alleKern[vornIndex], ...alleKern.slice(PLAETZE.kern.ebene1[i] - 1).filter((n) => n.id !== vorn)]
      : alleKern;
  const kern1 = kern.slice(0, PLAETZE.kern.ebene1[i]);
  const kern2 = kern.slice(kern1.length, kern1.length + PLAETZE.kern.ebene2[i]);
  const rand1 = ringFolge(rand.slice(0, PLAETZE.rand.ebene1[i]), paarNaehe);
  const rand2 = ringFolge(rand.slice(rand1.length, rand1.length + PLAETZE.rand.ebene2[i]), paarNaehe);
  const hoechsteNutzung = Math.max(0, ...[...kern1, ...kern2].map((n) => n.nutzung ?? 0));
  const gewicht = (n: NetzNachbar) =>
    typeof n.nutzung === 'number' && hoechsteNutzung > 0 ? Math.sqrt(Math.max(0, n.nutzung) / hoechsteNutzung) : null;
  // Wie weit ein Randknoten von der Mitte steht: nah naeher (Faktor auf den Radius)
  const abstand = (naehe: number | null | undefined) => {
    const n = naehe ?? NAEHE_UNBEKANNT;
    return schmal ? 1.1 - 0.2 * n : 1.16 - 0.32 * n;
  };
  const knoten: LageKnoten[] = [
    { ...mitte, tiefe: 0, x: cx, y: cy, winkel: 0, eltern: null, kante: null, nachbar: null, rolle: 'mitte', gewicht: null, ebene: 1, hinweis: false },
  ];
  const kanten: LageKante[] = [];
  const schon = new Set([mitte.id, ...[...kern1, ...kern2, ...rand1, ...rand2].map((n) => n.id)]);
  const setzen = (n: NetzNachbar, rolle: 'kern' | 'rand', ebene: 1 | 2, rad: number, w: number): LageKnoten => {
    const k: LageKnoten = {
      id: n.id, art: n.art, text: n.text, tiefe: 1,
      x: cx + rad * Math.cos(w), y: cy + rad * sy * Math.sin(w), winkel: w,
      eltern: mitte.id, kante: n.kante, nachbar: n, rolle, gewicht: rolle === 'kern' ? gewicht(n) : null, ebene, hinweis: false,
    };
    knoten.push(k);
    kanten.push({ id: n.id, von: mitte.id, zu: n.id, art: n.kante, tiefe: 1, naehe: n.naehe ?? null, rolle });
    return k;
  };

  // Kern: gleichmaessig ab oben (schmal) bzw. versetzt (breit, Beschriftung aussen), in Reihenfolge
  // der Nutzung; die weiteren innen dazwischen, verdichtet (erst ab Ebene 2)
  const kernSektor = (2 * Math.PI) / Math.max(kern1.length, 1);
  const kernStart = kern1.length === 1 ? -Math.PI / 2 : -Math.PI / 2 + (schmal ? 0 : 0.5 * kernSektor);
  kern1.forEach((n, j) => setzen(n, 'kern', 1, r1, kernStart + j * kernSektor));
  const innenSektor = (2 * Math.PI) / Math.max(kern2.length, 1);
  kern2.forEach((n, j) => setzen(n, 'kern', 2, r1 * 0.6, kernStart + 0.5 * kernSektor + j * innenSektor));

  // Rand: aussen, zwischen den Kern versetzt; Verwandte ruecken zusammen, Fremde bekommen Luft
  const randLegen = (liste: NetzNachbar[], ebene: 1 | 2, faktor: number, versatz: number): LageKnoten[] => {
    const luecken = liste.map((n, j) => 1 - 0.35 * verwandtschaft(n, liste[(j + 1) % liste.length], paarNaehe));
    const summe = luecken.reduce((a, b) => a + b, 0) || 1;
    let w = -Math.PI / 2 + (liste.length > 1 ? Math.PI / liste.length : 0) + versatz;
    return liste.map((n, j) => {
      const k = setzen(n, 'rand', ebene, rr * faktor * abstand(n.naehe), w);
      w += (luecken[j] / summe) * 2 * Math.PI;
      return k;
    });
  };
  const randKnoten = randLegen(rand1, 1, 1, 0.5 * kernSektor);
  randLegen(rand2, 2, 1.32, 0.5 * kernSektor + Math.PI / Math.max(rand2.length, 1));

  // Der stumme Hinweis: Liegt draussen mehr (weitere Nachbarn oder Antworten, in Ebene 2 fein
  // bedienbar), steht unten am Rand ein blasser Punkt ohne Zahl
  if (rand2.length || kern2.length) {
    const w = Math.PI / 2;
    knoten.push({
      id: HINWEIS_ID, art: 'hinweis', text: '', tiefe: 1,
      x: cx + rr * 1.05 * Math.cos(w), y: cy + rr * 1.05 * sy * Math.sin(w), winkel: w,
      eltern: null, kante: null, nachbar: null, rolle: 'rand', gewicht: null, ebene: 1, hinweis: true,
    });
  }

  // Zweite Ebene: hinter den Randknoten; hinter dem Kern nur, wenn die Mitte keine Aussage ist
  // (dann ist der Kern die Aussage dazu, und ihre weiteren Antworten gehoeren zum Bild), und hinter
  // dem, was vorn stehen muss (der Beitrag dieser Seite mit seinen Varianten)
  const jeNachbar = schmal ? 2 : 3;
  const eltern = [
    ...knoten.filter((x) => x.rolle === 'kern' && x.ebene === 1 && (mitte.art !== 'aussage' || x.id === vorn)),
    ...randKnoten,
  ];
  const faecher = Math.min((2 * Math.PI) / Math.max(rand1.length, kern1.length, 1), 1.1);
  eltern.forEach((p) => {
    const kinder = (p.nachbar!.weiter ?? []).filter((x) => !schon.has(x.id)).slice(0, jeNachbar);
    const vonMitte = Math.hypot(p.x - cx, (p.y - cy) / sy);
    kinder.forEach((kind, j) => {
      schon.add(kind.id);
      const winkel = p.winkel + (kinder.length === 1 ? 0 : (j / (kinder.length - 1) - 0.5) * faecher);
      const rad = vonMitte + (schmal ? 58 : 80) * (1.2 - 0.4 * (kind.naehe ?? NAEHE_UNBEKANNT));
      knoten.push({
        id: kind.id, art: kind.art, text: kind.text, tiefe: 2,
        x: cx + rad * Math.cos(winkel), y: cy + rad * sy * Math.sin(winkel), winkel,
        eltern: p.id, kante: kind.kante, nachbar: kind, rolle: 'weiter', gewicht: null, ebene: p.ebene, hinweis: false,
      });
      kanten.push({ id: `${p.id}>${kind.id}`, von: p.id, zu: kind.id, art: kind.kante, tiefe: 2, naehe: kind.naehe ?? null, rolle: 'weiter' });
    });
  });
  feinlage(knoten, paarNaehe, m);
  return { knoten, kanten };
}

/** So viele Sternbilder stehen hoechstens nebeneinander (Suchdienst AUSSAGEN_HOECHSTENS). */
export const STERNBILDER_HOECHSTENS = 3;

/**
 * Mehrere Sternbilder: so viele Antworten je Sternbild in Ebene 1 und dazu erst ab Ebene 2
 * ([schmal, breit]), nach Zahl der Sternbilder. Zusammen nicht mehr als ein Sternbild allein.
 */
export const PLAETZE_BRUECKE: Record<2 | 3, { ebene1: [number, number]; ebene2: [number, number] }> = {
  2: { ebene1: [4, 5], ebene2: [3, 2] },
  3: { ebene1: [3, 4], ebene2: [1, 0] },
};

/**
 * Der Ring fuer die Beitragsseite mit mehreren Aussagen: je Aussage ein Nachbar (Kante „Antwort“),
 * ihre Antworten als ihre zweite Ebene, meistgenutzt zuerst und ohne den Beitrag selbst; dazu
 * seine Varianten. So findet auch der Weg in die Mitte (vorlaeufig) die Nachbarn des Ziels.
 */
export function brueckenRing(nachbarn: NetzNachbar[], sternbilder: AussageNetz[], hier: string): NetzNachbar[] {
  const je = new Map(nachbarn.map((n) => [n.id, n]));
  const koepfe = sternbilder.slice(0, STERNBILDER_HOECHSTENS).map((s): NetzNachbar => {
    const da = je.get(s.aussage.id);
    const antworten = nachNutzung(
      mitAntworten(
        s.nachbarn.filter((n) => n.kante === 'antwort'),
        s.antworten,
      ).filter((n) => n.kante === 'antwort' && n.id !== hier && n.id !== s.aussage.id),
    ).map((n) => ({ ...n, weiter: [] }));
    return {
      id: s.aussage.id,
      art: 'aussage',
      text: s.aussage.text,
      kante: 'antwort',
      motiv: da?.motiv ?? s.aussage.themen[0]?.motiv ?? null,
      naehe: da?.naehe ?? null,
      weiter: antworten,
    };
  });
  return [...koepfe, ...nachbarn.filter((n) => n.kante === 'variante').map((n) => ({ ...n, weiter: [] }))];
}

/**
 * So viel Winkel (Bogenmass) bleibt um jede Aussage zur Bruecke hin frei ([schmal, breit]); dort
 * laufen ihre Linie und ihr Titel. Am Handy breiter, die Titel stehen dort enger am Punkt.
 */
const BRUECKEN_LUECKE: [number, number] = [2.2, 1.4];

/**
 * Am Handy stehen mehrere Sternbilder untereinander: so hoch ist die Buehne dann (zwei, drei).
 * Breit reicht die gewohnte Hoehe.
 */
export function hoeheBrueckeSchmal(anzahl: number): number {
  return anzahl >= 3 ? 880 : 720;
}

/**
 * Wie dicht nahe Sternbilder zusammenruecken (Entscheidung 17.12.: Geteilte Antwort = nah): Bei
 * Naehe 1 steht eine Aussage beim Anteil BRUECKE_NAH ihres festen Abstands zur Bruecke (breit, schmal),
 * bei 0 oder ohne Angabe am festen Platz wie bisher. Nie naeher als ihr Ring plus BRUECKE_RAND:
 * So ueberlappt nichts, auch am Handy nicht.
 */
export const BRUECKE_NAH: [number, number] = [0.8, 0.7];
const BRUECKE_RAND: [number, number] = [60, 90];

/**
 * Wo die Sternbilder stehen und die Bruecke: breit nebeneinander (drei im Dreieck), schmal
 * versetzt untereinander; die Bruecke in ihrer Mitte, am Handy bei dreien zwischen dem ersten
 * und den beiden anderen.
 */
function bildOrte(
  anzahl: number,
  breite: number,
  hoehe: number,
  schmal: boolean,
  nah: number[] = [],
  ring = 0,
): { orte: Punkt[]; bruecke: Punkt } {
  const fest = bildOrteOhneBruecke(anzahl, breite, hoehe, schmal);
  const bruecke =
    schmal && anzahl === 3
      ? { x: breite / 2, y: hoehe * 0.42 }
      : { x: fest.reduce((s, p) => s + p.x, 0) / fest.length, y: fest.reduce((s, p) => s + p.y, 0) / fest.length };
  const i = schmal ? 0 : 1;
  const orte = fest.map((p, bild) => {
    const dx = p.x - bruecke.x;
    const dy = p.y - bruecke.y;
    const weit = Math.hypot(dx, dy);
    if (!weit) {
      return p;
    }
    const n = Math.min(1, Math.max(0, nah[bild] ?? 0));
    const ziel = Math.max(Math.min(weit, ring + BRUECKE_RAND[i]), weit * (1 - (1 - BRUECKE_NAH[i]) * n));
    return { x: bruecke.x + (dx * ziel) / weit, y: bruecke.y + (dy * ziel) / weit };
  });
  return { orte, bruecke };
}

/** Je Aussage ihre mittlere Naehe zu den anderen; ohne Angabe 0 (fester Platz). */
function naeheDerKoepfe(koepfe: NetzNachbar[], paare: NetzPaar[]): number[] {
  const je = new Map(paare.map((p) => [paarSchluessel(p.a, p.b), p.naehe]));
  return koepfe.map((k) => {
    const andere = koepfe.filter((x) => x.id !== k.id);
    return andere.length ? andere.reduce((s, x) => s + (je.get(paarSchluessel(k.id, x.id)) ?? 0), 0) / andere.length : 0;
  });
}

function bildOrteOhneBruecke(anzahl: number, breite: number, hoehe: number, schmal: boolean): Punkt[] {
  const cx = breite / 2;
  const cy = hoehe / 2 - 10;
  if (schmal) {
    if (anzahl === 2) {
      const ay = hoehe * 0.28;
      return [
        { x: cx - breite * 0.08, y: cy - ay },
        { x: cx + breite * 0.08, y: cy + ay },
      ];
    }
    // Drei: oben eins, darunter zwei schraeg versetzt (nebeneinander waere am Handy zu eng)
    return [
      { x: cx, y: hoehe * 0.15 },
      { x: breite * 0.27, y: hoehe * 0.64 },
      { x: breite * 0.73, y: hoehe * 0.86 },
    ];
  }
  const ax = Math.min(breite * 0.29, 420);
  if (anzahl === 2) {
    return [
      { x: cx - ax, y: cy },
      { x: cx + ax, y: cy },
    ];
  }
  const ay = hoehe * 0.25;
  return [210, 330, 90].map((g) => ({ x: cx + ax * Math.cos((g * Math.PI) / 180), y: cy + ay * Math.sin((g * Math.PI) / 180) }));
}

/**
 * Die Lage, wenn ein Beitrag auf mehrere Aussagen antwortet (Entscheidung 17.12.): je Aussage ihr
 * Sternbild, breit nebeneinander, schmal versetzt untereinander; der Beitrag (die Mitte) als
 * Bruecke dazwischen, mit jeder seiner Aussagen verbunden. Die Antworten stehen um ihre Aussage,
 * meistgenutzt zuerst und groesser, die Luecke zur Bruecke hin frei; weitere liegen innen und
 * erscheinen erst ab Ebene 2. Steht eine Antwort in zwei Sternbildern, steht sie nur im ersten,
 * ohne zweite Linie quer ueber das Bild; dass die Aussagen sie teilen, zeigt die Naehe (paare).
 * Seine Varianten haengen blass an ihm (zweite Ebene). Ohne Zufall und ohne Feinlage: gleiche Daten, gleiches Bild, in jeder Stufe dieselbe Lage.
 */
export function brueckenLage(
  mitte: NetzMitte,
  ring: NetzNachbar[],
  breite: number,
  hoehe: number,
  paare: NetzPaar[] = [],
): NetzLage {
  const schmal = breite < BREIT_AB;
  const i = schmal ? 0 : 1;
  const koepfe = ring.filter((n) => n.kante === 'antwort' && n.art === 'aussage').slice(0, STERNBILDER_HOECHSTENS);
  const anzahl = Math.max(2, koepfe.length);
  const plaetze = PLAETZE_BRUECKE[anzahl === 3 ? 3 : 2];
  const r = schmal ? (anzahl === 3 ? 66 : 92) : Math.min(anzahl === 3 ? 130 : 170, breite * 0.12);
  const { orte, bruecke } = bildOrte(anzahl, breite, hoehe, schmal, naeheDerKoepfe(koepfe, paare), r);
  const bx = bruecke.x;
  const by = bruecke.y;
  const knoten: LageKnoten[] = [
    { ...mitte, tiefe: 0, x: bx, y: by, winkel: 0, eltern: null, kante: null, nachbar: null, rolle: 'mitte', gewicht: null, ebene: 1, hinweis: false },
  ];
  const kanten: LageKante[] = [];
  const schon = new Set<string>([mitte.id, ...koepfe.map((k) => k.id)]);
  let mehr = false;
  koepfe.forEach((kopf, bild) => {
    const ort = orte[bild];
    knoten.push({
      id: kopf.id, art: kopf.art, text: kopf.text, tiefe: 1, x: ort.x, y: ort.y, winkel: -Math.PI,
      eltern: mitte.id, kante: 'antwort', nachbar: kopf, rolle: 'kern', gewicht: null, ebene: 1, hinweis: false, bild, kopf: true,
    });
    kanten.push({ id: kopf.id, von: mitte.id, zu: kopf.id, art: 'antwort', tiefe: 1, naehe: kopf.naehe ?? null, rolle: 'kern' });
    // Schon in einem frueheren Sternbild: steht nur dort (eine Linie quer ueber das Bild verwirrte)
    const eigene = (kopf.weiter ?? []).filter((a) => a.kante === 'antwort' && !schon.has(a.id));
    const ebene1 = eigene.slice(0, plaetze.ebene1[i]);
    const ebene2 = eigene.slice(ebene1.length, ebene1.length + plaetze.ebene2[i]);
    mehr ||= ebene2.length > 0;
    const hoechste = Math.max(0, ...[...ebene1, ...ebene2].map((n) => n.nutzung ?? 0));
    // Die Luecke zeigt zur Bruecke (dort laufen ihre Linie und der Titel der Aussage): von dort
    // aus im Uhrzeigersinn, eine allein gegenueber
    const zurBruecke = Math.atan2(by - ort.y, bx - ort.x);
    const legen = (liste: NetzNachbar[], ebene: 1 | 2, rad: number, luecke: number) => {
      const sektor = liste.length > 1 ? (2 * Math.PI - luecke) / (liste.length - 1) : 0;
      liste.forEach((a, j) => {
        schon.add(a.id);
        const w = zurBruecke + (liste.length > 1 ? luecke / 2 + j * sektor : Math.PI);
        knoten.push({
          id: a.id, art: a.art, text: a.text, tiefe: 1, x: ort.x + rad * Math.cos(w), y: ort.y + rad * Math.sin(w), winkel: winkelImRing(w),
          eltern: kopf.id, kante: 'antwort', nachbar: a, rolle: 'kern',
          gewicht: typeof a.nutzung === 'number' && hoechste > 0 ? Math.sqrt(Math.max(0, a.nutzung) / hoechste) : null,
          ebene, hinweis: false, bild,
        });
        kanten.push({ id: `${kopf.id}>${a.id}`, von: kopf.id, zu: a.id, art: 'antwort', tiefe: 1, naehe: a.naehe ?? null, rolle: 'kern' });
      });
    };
    legen(ebene1, 1, r, BRUECKEN_LUECKE[i]);
    legen(ebene2, 2, r * 0.55, Math.min(BRUECKEN_LUECKE[i] * 1.6, 4));
  });

  // Seine Varianten: blass ueber ihm, erst in der Nahsicht beschriftet
  const varianten = ring.filter((n) => n.kante === 'variante' && !schon.has(n.id)).slice(0, 4);
  varianten.forEach((v, j) => {
    schon.add(v.id);
    const w = -Math.PI / 2 + (varianten.length === 1 ? 0 : (j / (varianten.length - 1) - 0.5) * 1.4);
    const rad = schmal ? 46 : 54;
    knoten.push({
      id: v.id, art: v.art, text: v.text, tiefe: 2, x: bx + rad * Math.cos(w), y: by + rad * Math.sin(w), winkel: winkelImRing(w),
      eltern: mitte.id, kante: 'variante', nachbar: v, rolle: 'weiter', gewicht: null, ebene: 1, hinweis: false,
    });
    kanten.push({ id: `${mitte.id}>${v.id}`, von: mitte.id, zu: v.id, art: 'variante', tiefe: 2, naehe: v.naehe ?? null, rolle: 'weiter' });
  });

  // Der stumme Hinweis: Liegen innen weitere Antworten (Ebene 2), unten ein blasser Punkt ohne Zahl
  if (mehr) {
    const unten = Math.max(...knoten.map((k) => k.y));
    knoten.push({
      id: HINWEIS_ID, art: 'hinweis', text: '', tiefe: 1, x: bx, y: Math.min(hoehe - 36, unten + (schmal ? 56 : 48)), winkel: Math.PI / 2,
      eltern: null, kante: null, nachbar: null, rolle: 'rand', gewicht: null, ebene: 1, hinweis: true,
    });
  }
  return { knoten, kanten };
}

/** Rang je Rolle: Wer weiter innen steht, weicht nicht aus (die Mitte gar nicht). */
const RANG: Record<Rolle, number> = { mitte: 0, kern: 1, rand: 2, weiter: 3 };

/**
 * Die Feinlage: wenige feste Schritte, in denen starke Paare sich anziehen und zu dichte Knoten
 * sich abstossen. Die Mitte bleibt stehen, Kern und Rand bleiben in ihrem Band um die Mitte (sonst
 * ragten Beschriftungen hinaus, und die Rollen mischten sich). Danach gilt der Winkel des Ergebnisses
 * (Pfeiltasten im Uhrzeigersinn, Beschriftung nach aussen).
 */
function feinlage(knoten: LageKnoten[], paare: Map<string, number>, m: Mass): void {
  const beweglich = knoten.filter((k) => k.tiefe > 0);
  const je = new Map(beweglich.map((k) => [k.id, k]));
  // Nach Schluessel geordnet: dieselben Paare in anderer Reihenfolge ergeben dasselbe Bild
  const federn = [...paare.entries()]
    .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))
    .map(([schluessel, naehe]) => {
      const [a, b] = schluessel.split('|');
      return { a: je.get(a), b: je.get(b), naehe };
    })
    .filter((f): f is { a: LageKnoten; b: LageKnoten; naehe: number } => !!f.a && !!f.b && f.a.rolle === f.b.rolle);
  const mindest = (a: LageKnoten, b: LageKnoten) =>
    a.ebene !== b.ebene
      ? 24
      : a.rolle === 'kern' && b.rolle === 'kern'
      ? m.schmal ? 62 : 56
      : a.rolle === 'rand' && b.rolle === 'rand'
        ? m.schmal ? 44 : 48
        : a.tiefe === 2 && b.tiefe === 2
          ? 16
          : 30;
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
        if (a.rolle === b.rolle && a.ebene === b.ebene && a.tiefe === 1) {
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
        // Wer weiter innen steht, weicht nicht aus: Der Rand macht dem Kern Platz, die zweite Ebene allen
        const anteilA = RANG[a.rolle] < RANG[b.rolle] ? 0 : RANG[b.rolle] < RANG[a.rolle] ? 2 : 1;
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
      // Im Band um die Mitte halten: der Kern um r1, der Rand um rr
      const ex = k.x - m.cx;
      const ey = (k.y - m.cy) / m.sy;
      const r = Math.hypot(ex, ey) || 1;
      const [unten, oben] =
        k.rolle === 'kern'
          ? k.ebene === 1
            ? [m.r1 * (m.schmal ? 0.92 : 0.72), m.r1 * (m.schmal ? 1.16 : 1.28)]
            : [m.r1 * 0.45, m.r1 * 0.75]
          : k.ebene === 1
            ? [m.rr * (m.schmal ? 0.86 : 0.8), m.rr * (m.schmal ? 1.12 : 1.18)]
            : [m.rr * 1.2, m.rr * 1.5];
      const ziel = Math.min(Math.max(r, unten), oben);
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
  // Auch die Richtung „beruht auf“ kehrt sich um: War das Ziel eine Variante, ist die alte Mitte ihr Original
  const alteMitte = (kante: KantenArt, naehe: number | null | undefined, weiter: NetzNachbar[], zielOriginal?: boolean): NetzNachbar => ({
    ...mitte,
    kante,
    naehe: naehe ?? null,
    weiter,
    ...(kante === 'variante' ? { original: !zielOriginal } : {}),
  });
  const ziel = nachbarn.find((n) => n.id === zielId);
  if (ziel) {
    return {
      mitte: { id: ziel.id, art: ziel.art, text: ziel.text },
      nachbarn: [
        alteMitte(ziel.kante, ziel.naehe, nachbarn.filter((n) => n.id !== zielId).slice(0, 3).map(ohneWeiter), ziel.original),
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
    nachbarn: [
      {
        ...eltern,
        kante: weit.kante,
        naehe: weit.naehe ?? null,
        ...(weit.kante === 'variante' ? { original: !weit.original } : {}),
        weiter: [alteMitte(eltern.kante, eltern.naehe, [], eltern.original)],
      },
    ],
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
