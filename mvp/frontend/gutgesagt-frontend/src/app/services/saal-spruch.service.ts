import { HttpClient } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { Observable, of, throwError } from 'rxjs';
import { catchError, map, switchMap } from 'rxjs/operators';

import { environment } from '../../environments/environment';
import { stillerKontext } from '../shared/selbst-nachladen';
import { FunktionenService } from './funktionen.service';

/** Der Saal-Spruch gehört zum Paket BDK-Begrüßung (services/schalter_service.py, PAKET_SCHALTER). */
export const SAAL_SPRUCH_SCHALTER = 'k_begruessung';

export const SAAL_SPRUCH_HEUTE_URL = `${environment.baseUrl}/api/v1/saal-spruch/heute`;

/** Ein Saal-Spruch auf der Admin-Seite (in der Oberfläche „Aktion“, Glossar). */
export interface SaalSpruch {
  /** ISO-Datum JJJJ-MM-TT, Tag in Europe/Berlin */
  datum: string;
  text: string;
  /** Anlass der Aktion, etwa „❄️ Eis am Windrad“; null oder fehlt: ohne Anlass */
  anlass_titel?: string | null;
}

/** Der heutige Saal-Spruch auf der Startseite. */
export interface SaalSpruchHeute {
  spruch: string;
  /**
   * Findet die Suche zum Spruch etwas? false: „Antworten ansehen“ führte auf „noch nichts
   * drin“, die Karte führt dann zum Beitragen. null: unbekannt (älteres Backend, Suche
   * gescheitert), die Karte bleibt beim Ansehen.
   */
  antworten: boolean | null;
  /**
   * Der Anlass, solange er läuft („bdk“ im BDK-Zeitfenster der Admin-Einstellungen); dann
   * heißt die Karte „Heute im Netz zur BDK:“. Fehlt oder null: „Aussage der Woche:“, und der
   * Spruch ist der jüngste seit Montag (Rückkehr-Rundgang 07.12.2026).
   */
  anlass?: string | null;
  /**
   * Anlass-Titel der Aktion, nur an ihrem eigenen Tag (Server); dann heißt die Karte
   * „Heute im Netz: <anlass_titel>“. An den Folgetagen der Woche null: „Aussage der Woche:“.
   */
  anlass_titel?: string | null;
}

export interface SaalSpruchListe {
  /** Ab heute, nach Datum */
  sprueche: SaalSpruch[];
  schalter_wirksam: boolean;
  /** Der heutige Tag in deutscher Zeit (ISO-Datum), früher lässt sich nichts festlegen */
  heute: string;
  text_max: number;
  /** Höchstlänge des Anlass-Texts ohne das Emoji vorn (älterer Server: fehlt) */
  anlass_max?: number;
  /** Nur in der Antwort aufs Speichern: Treffer der Suche zum gespeicherten Spruch (0: warnen). */
  treffer_gespeichert?: number | null;
}

/** Was ein Import mit einem Tag der Datei täte (Server: ImportZeileAntwort). */
export type ImportStand = 'neu' | 'ersetzt' | 'gleich' | 'vergangen' | 'fehler';

/** Ein Tag mit `aktion: true` aus der Aktionen-Datei, wie ihn die Vorschau zeigt. */
export interface ImportZeile {
  datum: string | null;
  text: string | null;
  anlass_titel: string | null;
  stand: ImportStand;
  hinweis?: string | null;
}

export interface ImportAntwort {
  zeilen: ImportZeile[];
  /** Gespeicherte Tage; 0 bei der Vorschau */
  uebernommen: number;
  /** Nach dem Übernehmen die neue Liste, sonst null */
  liste: SaalSpruchListe | null;
}

/** Größte Aktionen-Datei in Zeichen, wie im Suchdienst (IMPORT_MAX_ZEICHEN). */
export const AKTIONEN_DATEI_MAX_ZEICHEN = 256_000;

/**
 * Saal-Spruch (Paket „k_begruessung“, Glossar „Aktion (früher Saal-Spruch)“): die Aktion für
 * die Startseite und die Pflege für Admins (Seite „Häppchen“, Abschnitt „Aktionen“).
 */
@Injectable({ providedIn: 'root' })
export class SaalSpruchService {
  private readonly http = inject(HttpClient);
  private readonly funktionen = inject(FunktionenService);
  private readonly admin = `${environment.baseUrl}/api/v1/moderation/saal-sprueche`;

  /**
   * Der Spruch für heute; null ohne Spruch oder bei Schalter aus. Meldet FunktionenService
   * den Schalter sicher aus, fragt die Startseite den Endpunkt gar nicht; sonst antwortet
   * er auch bei Schalter aus mit 200 (`aktiv: false`), nie 404 (Gateway-fail2ban,
   * Saal-WLAN). Ein 404 käme nur von einem älteren Backend und gilt ebenso als aus.
   * Mit dem Spruch kommt, ob die Suche dazu Antworten findet.
   */
  heute(): Observable<SaalSpruchHeute | null> {
    return this.funktionen.stand$(SAAL_SPRUCH_SCHALTER).pipe(
      switchMap((an) =>
        an === false
          ? of(null)
          : this.http
              .get<{
                spruch: string | null;
                aktiv?: boolean;
                antworten?: boolean | null;
                anlass?: string | null;
                anlass_titel?: string | null;
              }>(SAAL_SPRUCH_HEUTE_URL, {
                context: stillerKontext(),
              })
              .pipe(
                map((antwort) => {
                  const spruch = antwort?.aktiv === false ? null : antwort?.spruch?.trim() || null;
                  return spruch
                    ? {
                        spruch,
                        antworten: antwort.antworten ?? null,
                        anlass: antwort.anlass ?? null,
                        anlass_titel: antwort.anlass_titel?.trim() || null,
                      }
                    : null;
                }),
                catchError((fehler: { status?: number }) =>
                  fehler?.status === 404 ? of(null) : throwError(() => fehler),
                ),
              ),
      ),
    );
  }

  liste(still = false): Observable<SaalSpruchListe> {
    return this.http.get<SaalSpruchListe>(this.admin, { context: still ? stillerKontext() : undefined });
  }

  /** Anlass leer oder null: ohne Anlass (ein vorhandener fällt weg). */
  festlegen(datum: string, text: string, anlassTitel: string | null = null): Observable<SaalSpruchListe> {
    return this.http.put<SaalSpruchListe>(`${this.admin}/${encodeURIComponent(datum)}`, {
      text,
      anlass_titel: anlassTitel?.trim() || null,
    });
  }

  /** Aktionen-Datei (YAML-Text): Vorschau, mit `uebernehmen` legt der Server die Tage fest. */
  importieren(inhalt: string, uebernehmen: boolean): Observable<ImportAntwort> {
    return this.http.post<ImportAntwort>(`${this.admin}/import`, { inhalt, uebernehmen });
  }

  entfernen(datum: string): Observable<void> {
    return this.http.delete<void>(`${this.admin}/${encodeURIComponent(datum)}`);
  }
}
