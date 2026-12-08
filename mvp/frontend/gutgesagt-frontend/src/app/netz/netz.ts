import { HttpClient } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { Observable, of, throwError } from 'rxjs';
import { catchError, map, switchMap } from 'rxjs/operators';

import { environment } from '../../environments/environment';
import { FunktionenService } from '../services/funktionen.service';
import { stillerKontext } from '../shared/selbst-nachladen';
import { ROUTES } from '../shared/constants/app.constants';

/** Schalter fuer Aussageseite, Netz und Merkmale (services/schalter_service.py). */
export const DETAIL_NETZ_SCHALTER = 'detail_netz';
export const NACHBARN_URL = `${environment.baseUrl}/api/v1/nachbarn`;

/** Die Arten der Verbindung, in der Reihenfolge von Legende und Liste. */
export type KantenArt = 'antwort' | 'variante' | 'aehnlich' | 'thema';
export const KANTEN_ARTEN: KantenArt[] = ['antwort', 'variante', 'aehnlich', 'thema'];

/**
 * Name, Zeichen und Linienform je Art: Die Arten unterscheiden sich nie nur in der Farbe
 * (WCAG 1.4.1), sondern auch im Zeichen am Knoten und in der Linie (durchgezogen,
 * doppelt, gestrichelt, gepunktet).
 */
export const KANTE: Record<KantenArt, { name: string; zeichen: string; linie: string }> = {
  antwort: { name: 'Antwort', zeichen: '💬', linie: 'durchgezogen' },
  variante: { name: 'Variante', zeichen: '🔀', linie: 'doppelt' },
  aehnlich: { name: 'Ähnlich', zeichen: '≈', linie: 'gestrichelt' },
  thema: { name: 'Gleiches Thema', zeichen: '#', linie: 'gepunktet' },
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

/**
 * Die Nachbarn fuer Aussage- und Beitragsseite. Meldet FunktionenService den Schalter
 * sicher aus, fragt die App gar nicht; sonst antwortet der Endpunkt auch bei Schalter
 * aus mit 200 (`aktiv: false`), nie 404 (Gateway-fail2ban). null heisst: aus.
 */
@Injectable({ providedIn: 'root' })
export class NachbarnService {
  private readonly http = inject(HttpClient);
  private readonly funktionen = inject(FunktionenService);

  /** Die Aussage mit Antworten und Nachbarn; null bei Schalter aus. 404 kommt als Fehler. */
  aussage(id: string): Observable<AussageNetz | null> {
    return this.wennAn(() =>
      this.http.get<Partial<AussageNetz> & { aktiv?: boolean }>(`${NACHBARN_URL}/aussage/${encodeURIComponent(id)}`).pipe(
        map((antwort) =>
          antwort?.aktiv === false || !antwort?.aussage
            ? null
            : {
                aussage: { ...antwort.aussage, themen: antwort.aussage.themen ?? [] },
                antworten: antwort.antworten ?? [],
                nachbarn: (antwort.nachbarn ?? []).filter((n) => istKante(n?.kante)),
                gesucht: antwort.gesucht ?? null,
                mehr_antworten: antwort.mehr_antworten === true,
              },
        ),
      ),
    );
  }

  /** Die Nachbarn eines Beitrags; null bei Schalter aus. Eine Beigabe: Fehler heissen leer. */
  beitrag(id: string): Observable<NetzNachbar[] | null> {
    return this.wennAn(() =>
      this.http
        .get<{ aktiv?: boolean; nachbarn?: NetzNachbar[] }>(`${NACHBARN_URL}/beitrag/${encodeURIComponent(id)}`, {
          context: stillerKontext(),
        })
        .pipe(
          map((antwort) => (antwort?.aktiv === false ? null : (antwort?.nachbarn ?? []).filter((n) => istKante(n?.kante)))),
          catchError(() => of(null)),
        ),
    );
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

/**
 * Die Lage im Netz: das Zentrum in der Mitte, die Nachbarn auf einer Ellipse, ab dem
 * ersten oben rechts im Uhrzeigersinn; ein einzelner steht oben. Wenige Nachbarn ruecken auf breiten Buehnen naeher, damit die
 * Beschriftungen nicht am Rand kleben.
 */
export function kreisLage(anzahl: number, breite: number, hoehe: number): { zentrum: Punkt; nachbarn: Punkt[] } {
  const schmal = breite < 480;
  const zentrum = { x: breite / 2, y: hoehe / 2 - 8 };
  const naeher = anzahl <= 3 && !schmal ? 0.72 : 1;
  const rx = Math.min(breite / 2 - (schmal ? 64 : 90), 300) * naeher;
  const ry = (hoehe / 2 - 72) * naeher;
  const nachbarn = Array.from({ length: anzahl }, (_, i) => {
    // Ein einzelner Nachbar steht oben, nicht unten auf der Beschriftung der Mitte
    const versatz = anzahl === 1 ? 0 : 0.5;
    const winkel = -Math.PI / 2 + (i + versatz) * ((2 * Math.PI) / Math.max(anzahl, 1));
    return { x: zentrum.x + rx * Math.cos(winkel), y: zentrum.y + ry * Math.sin(winkel) };
  });
  return { zentrum, nachbarn };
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
