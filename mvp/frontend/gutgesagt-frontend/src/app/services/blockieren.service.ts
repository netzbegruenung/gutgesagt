import { HttpClient } from '@angular/common/http';
import { Injectable, inject, signal } from '@angular/core';
import { Observable, tap } from 'rxjs';
import { stillerKontext } from '../shared/selbst-nachladen';
import { environment } from '../../environments/environment';

/** Eine Person, die ich blockiere (Glossar „Blockieren“): nur Anzeigename, nie die Kennung. */
export interface Blockiert {
  id: string;
  /** Ohne gespeicherten Namen null („Mitglied“). */
  name: string | null;
  angelegt_am: string;
}

/** Antwort auf „Person blockieren“: dazu die gezeigten Karten derselben Person. */
export interface BlockiertNeu extends Blockiert {
  ausblenden?: string[];
}

export const BLOCKIEREN_SCHALTER = 'blockieren';

/** So viele gezeigte Karten prüft der Dienst höchstens (api/v1/blockieren.py). */
export const SICHTBAR_HOECHSTENS = 200;

/**
 * Welche Karten gerade zu sehen sind und welche nach „Person blockieren“ sofort verschwinden.
 * Ohne HttpClient, damit jede Karte ihn ohne Weiteres bekommt. Der Dienst nennt die Karten
 * derselben Person; die Kennung erfährt die App dabei nie.
 */
@Injectable({ providedIn: 'root' })
export class BlockiertAusblenden {
  private readonly gezeigt = new Map<string, number>();
  /** Je Seite, was sie ohne eigene Karte zeigt. */
  private readonly ohneKarte = new Map<object, string[]>();
  /** Je Blockierung die Karten, die mit ihr verschwunden sind. */
  private readonly je = new Map<string, string[]>();
  readonly ausgeblendet = signal<ReadonlySet<string>>(new Set());

  anmelden(id: string): void {
    this.gezeigt.set(id, (this.gezeigt.get(id) ?? 0) + 1);
  }

  abmelden(id: string): void {
    const anzahl = (this.gezeigt.get(id) ?? 0) - 1;
    if (anzahl > 0) this.gezeigt.set(id, anzahl);
    else this.gezeigt.delete(id);
  }

  /** Netzknoten und Listenzeilen einer Seite; ersetzt, was sie zuvor gemeldet hat, leer meldet sie ab. */
  seiteMelden(seite: object, ids: string[]): void {
    if (ids.length) this.ohneKarte.set(seite, ids);
    else this.ohneKarte.delete(seite);
  }

  /** Karten zuerst: Über der Obergrenze lehnte der Dienst die ganze Anfrage ab. */
  gezeigte(): string[] {
    return [...new Set([...this.gezeigt.keys(), ...[...this.ohneKarte.values()].flat()])].slice(0, SICHTBAR_HOECHSTENS);
  }

  ausblenden(blockierung: string, ids: string[]): void {
    this.je.set(blockierung, [...(this.je.get(blockierung) ?? []), ...ids]);
    this.neuBerechnen();
  }

  /** Nach dem Aufheben: Die Karten dieser Blockierung kommen wieder, die anderer nicht. */
  zuruecknehmen(blockierung: string): void {
    this.je.delete(blockierung);
    this.neuBerechnen();
  }

  private neuBerechnen(): void {
    this.ausgeblendet.set(new Set([...this.je.values()].flat()));
  }
}

/**
 * Blockieren (Schalter `blockieren`, App-Stores: Apple 1.2, Play UGC). Der Dienst löst die
 * Person am Beitrag selbst auf und lässt ihre Mitwirkung künftig weg. `geaendert` zählt
 * hoch, damit die Liste in „Meine Beiträge“ nachlädt, ohne dass jemand neu lädt.
 */
@Injectable({ providedIn: 'root' })
export class BlockierenService {
  private readonly http = inject(HttpClient);
  private readonly url = `${environment.baseUrl}/api/v1/blockieren`;
  private readonly karten = inject(BlockiertAusblenden);
  readonly geaendert = signal(0);

  /** `still`: im Hintergrund (Wegweiser), ohne Umleitung auf die Anmeldung bei abgelaufener Sitzung. */
  liste(still = false): Observable<{ blockiert: Blockiert[] }> {
    return this.http.get<{ blockiert: Blockiert[] }>(this.url, { withCredentials: true, ...(still ? { context: stillerKontext() } : {}) });
  }

  /** Schickt die gezeigten Karten mit; die der Person verschwinden sofort, nicht erst beim Neuladen. */
  blockieren(inhaltId: string): Observable<BlockiertNeu> {
    const sichtbar = this.karten.gezeigte().filter((id) => id !== inhaltId);
    return this.http
      .post<BlockiertNeu>(this.url, { inhalt_id: inhaltId, sichtbar }, { withCredentials: true })
      .pipe(
        tap((antwort) => {
          this.karten.ausblenden(antwort.id, antwort.ausblenden?.length ? antwort.ausblenden : [inhaltId]);
          this.geaendert.update((n) => n + 1);
        }),
      );
  }

  aufheben(id: string): Observable<void> {
    return this.http
      .delete<void>(`${this.url}/${encodeURIComponent(id)}`, { withCredentials: true })
      .pipe(
        tap(() => {
          this.karten.zuruecknehmen(id);
          this.geaendert.update((n) => n + 1);
        }),
      );
  }
}
