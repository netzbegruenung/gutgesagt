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

/** Nur bekannte Kantenarten, in beiden Ebenen. */
function gueltige(nachbarn: NetzNachbar[] | undefined): NetzNachbar[] {
  return (nachbarn ?? [])
    .filter((n) => istKante(n?.kante))
    .map((n) => ({ ...n, weiter: (n.weiter ?? []).filter((w) => istKante(w?.kante)).map((w) => ({ ...w, weiter: [] })) }));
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
                gesucht: antwort.gesucht ?? null,
                mehr_antworten: antwort.mehr_antworten === true,
              },
        ),
      ),
    );
  }

  /** Die Nachbarn eines Beitrags; null bei Schalter aus. Eine Beigabe: Fehler heissen leer. */
  beitrag(id: string): Observable<NetzNachbar[] | null> {
    return this.beitragHolen(id, false);
  }

  private beitragHolen(id: string, vorladen: boolean): Observable<NetzNachbar[] | null> {
    return this.wennAn(() =>
      this.ausVorrat(`${NACHBARN_URL}/beitrag/${encodeURIComponent(id)}${TIEFE}`, vorladen, () =>
        this.http.get<{ aktiv?: boolean; nachbarn?: NetzNachbar[] }>(`${NACHBARN_URL}/beitrag/${encodeURIComponent(id)}${TIEFE}`, {
          context: stillerKontext(),
        }),
      )
        .pipe(
          map((antwort) => (antwort?.aktiv === false ? null : gueltige(antwort?.nachbarn))),
          catchError(() => of(null)),
        ),
    );
  }

  /**
   * Beim Zeigen eines Knotens (Hover, Fokus): sein Netz schon holen, damit der Wechsel
   * ohne Warten landet. Fehler bleiben still; die Seite fragt dann selbst.
   */
  vorladen(knoten: Pick<NetzNachbar, 'id' | 'art'>): void {
    const abfrage: Observable<unknown> =
      knoten.art === 'aussage' ? this.aussageHolen(knoten.id, true) : this.beitragHolen(knoten.id, true);
    abfrage.pipe(take(1), catchError(() => EMPTY)).subscribe();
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
    const antwort$ = abfrage(true).pipe(
      catchError((fehler) => {
        this.vorrat.delete(url);
        return throwError(() => fehler);
      }),
      shareReplay({ bufferSize: 1, refCount: false }),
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
}

export interface NetzLage {
  knoten: LageKnoten[];
  kanten: LageKante[];
  /** So viele Nachbarn passen nicht in den Ring; sie stehen in der Liste. */
  weitere: number;
}

/** Ab dieser Breite der Buehne gilt sie als breit (Beschriftung nach aussen, mehr Knoten). */
export const BREIT_AB = 600;

/**
 * Die Lage im Netz (Variante D „Punkte und Himmel“, Klickdummy 09.12.): die Mitte, Ring 1 auf
 * einer Ellipse ab oben im Uhrzeigersinn, Ring 2 je Nachbar nach aussen aufgefaechert. Ring 2
 * darf ueber den Rand ragen; die Buehne blendet ihn per Maske aus. Kein Knoten kommt doppelt.
 */
export function netzLage(
  mitte: NetzMitte,
  nachbarn: NetzNachbar[],
  breite: number,
  hoehe: number,
  aus: ReadonlySet<KantenArt> = new Set(),
): NetzLage {
  const schmal = breite < BREIT_AB;
  const cx = breite / 2;
  const cy = hoehe / 2 - 10;
  const r1 = schmal ? 105 : Math.min(215, Math.max(140, breite / 2 - 150));
  const r2 = schmal ? 178 : r1 + 155;
  const sy = schmal ? 1.18 : 0.68;
  const ring = nachbarn.filter((n) => !aus.has(n.kante));
  const sichtbar = ring.slice(0, schmal ? 6 : 8);
  const jeNachbar = schmal ? 2 : 3;
  const sektor = (2 * Math.PI) / Math.max(sichtbar.length, 1);
  const knoten: LageKnoten[] = [
    { ...mitte, tiefe: 0, x: cx, y: cy, winkel: 0, eltern: null, kante: null, nachbar: null },
  ];
  const kanten: LageKante[] = [];
  const schon = new Set([mitte.id, ...sichtbar.map((n) => n.id)]);
  const ring1 = sichtbar.map((n, i) => {
    // Schmal beginnt der Ring oben: So liegt kein Nachbar waagerecht neben der Mitte, deren
    // Beschriftung sonst mit seiner zusammenstiesse. Breit beginnt er versetzt (Beschriftung aussen).
    const versatz = schmal ? 0 : 0.5;
    const w = sichtbar.length === 1 ? -Math.PI / 2 : -Math.PI / 2 + (i + versatz) * sektor;
    const k: LageKnoten = {
      id: n.id,
      art: n.art,
      text: n.text,
      tiefe: 1,
      x: cx + r1 * Math.cos(w),
      y: cy + r1 * sy * Math.sin(w),
      winkel: w,
      eltern: mitte.id,
      kante: n.kante,
      nachbar: n,
    };
    knoten.push(k);
    kanten.push({ id: n.id, von: mitte.id, zu: n.id, art: n.kante, tiefe: 1 });
    return k;
  });
  const faecher = Math.min(sektor * 0.8, 1.3);
  ring1.forEach((p) => {
    const kinder = (p.nachbar!.weiter ?? []).filter((w) => !aus.has(w.kante) && !schon.has(w.id)).slice(0, jeNachbar);
    kinder.forEach((w, j) => {
      schon.add(w.id);
      const winkel = p.winkel + (kinder.length === 1 ? 0 : (j / (kinder.length - 1) - 0.5) * faecher);
      knoten.push({
        id: w.id,
        art: w.art,
        text: w.text,
        tiefe: 2,
        x: cx + r2 * Math.cos(winkel),
        y: cy + r2 * sy * Math.sin(winkel),
        winkel,
        eltern: p.id,
        kante: w.kante,
        nachbar: w,
      });
      kanten.push({ id: `${p.id}>${w.id}`, von: p.id, zu: w.id, art: w.kante, tiefe: 2 });
    });
  });
  return { knoten, kanten, weitere: ring.length - sichtbar.length };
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
  const alteMitte = (kante: KantenArt, weiter: NetzNachbar[]): NetzNachbar => ({ ...mitte, kante, weiter });
  const ziel = nachbarn.find((n) => n.id === zielId);
  if (ziel) {
    return {
      mitte: { id: ziel.id, art: ziel.art, text: ziel.text },
      nachbarn: [
        alteMitte(ziel.kante, nachbarn.filter((n) => n.id !== zielId).slice(0, 3).map(ohneWeiter)),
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
    nachbarn: [{ ...eltern, kante: weit.kante, weiter: [alteMitte(eltern.kante, [])] }],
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
