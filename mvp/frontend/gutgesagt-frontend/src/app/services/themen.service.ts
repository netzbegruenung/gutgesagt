import { Injectable } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { Observable, Subject, of } from 'rxjs';
import { catchError, concatMap, map, shareReplay, tap } from 'rxjs/operators';
import { environment } from '../../environments/environment';
import { entwurfKontext } from './art9-einwilligung-zustand';
import { stillerKontext } from '../shared/selbst-nachladen';
import {
  AussageMitThemen,
  AussagenMitThemenResponse,
  Thema,
  ThemenResponse,
  ThemenTestsetResponse,
  ThemenVorschlagRequest,
  ThemenVorschlagResponse,
  ThemenZuordnenRequest,
  ThemenZuordnenResponse,
  SortierrundeResponse,
  SortierrundeZuordnenResponse,
  ThemenStimmeResponse,
} from './dtos/themenDtos';

/** Wie im Backend (domain/themen.py): eine Aussage hat hoechstens drei Themen. */
export const HOECHSTENS_THEMEN_JE_AUSSAGE = 3;

/** Eine angezeigte Aussage mit ihren Themen, wie sie die Listen fuehren. */
export interface AussageMitThemenFeld {
  statement_id: string;
  themen: Thema[];
}

/** Die Schluessel von Themen, fuer <app-themen-auswahl [gewaehlt]>. */
export function schluesselVon(themen: Thema[]): string[] {
  return themen.map((t) => t.schluessel);
}

/**
 * Die Themen: die feste Liste und ihre Zuordnung zu Aussagen. Zuordnen darf jede
 * angemeldete Person; die Liste aller Aussagen zum Zuordnen und das Testset
 * sehen nur Admins.
 */
@Injectable({ providedIn: 'root' })
export class ThemenService {
  private readonly basis = `${environment.baseUrl}/api/v1/statement/themen`;
  private antwort$?: Observable<ThemenResponse>;
  /** Je angezeigter Aussage die Warteschlange ihrer Aenderungen (aendern). */
  private readonly warteschlangen = new WeakMap<AussageMitThemenFeld, Subject<string[]>>();

  constructor(private http: HttpClient) {}

  /** Die feste Liste, einmal je Sitzung geladen; sie aendert sich nur mit einem Release. */
  liste(): Observable<Thema[]> {
    return this.antwort().pipe(map((antwort) => antwort.themen));
  }

  /**
   * Ob Themenvorschlaege (#401) an sind; aus derselben Antwort wie die Liste. Aus (Standard,
   * bis es etwa 200 Zuordnungen von Hand gibt) fragt niemand nach ihnen.
   */
  vorschlaegeAn(): Observable<boolean> {
    return this.antwort().pipe(
      map((antwort) => antwort.vorschlaege === true),
      catchError(() => of(false)),
    );
  }

  private antwort(): Observable<ThemenResponse> {
    // Still: Ein 401 (Sitzung abgelaufen) laesst die Auswahl leer, statt auf /login umzuleiten.
    this.antwort$ ??= this.http
      .get<ThemenResponse>(this.basis, { context: stillerKontext() })
      .pipe(shareReplay({ bufferSize: 1, refCount: false }));
    return this.antwort$;
  }

  /**
   * Die Themen einer vorhandenen Aussage nachsehen, etwa wenn das Beitragsformular sie
   * gewaehlt hat. Still: Scheitert es, fehlt nur die Anzeige.
   */
  vonAussage(statementId: string): Observable<Thema[]> {
    return this.http
      .get<ThemenZuordnenResponse>(`${this.basis}/von`, {
        params: { statement_id: statementId },
        context: stillerKontext(),
      })
      .pipe(map((antwort) => antwort.themen));
  }

  /**
   * Die Aussagen fuer eine Themen-Runde: ohne Thema, die mit den meisten
   * Antworten zuerst, ohne die eigenen, ab der Stelle `ab`. Still: Die Seite zeigt selbst,
   * wenn es scheitert.
   */
  sortierrunde(ab = 0): Observable<SortierrundeResponse> {
    // ab: nur die Zahl der in diesem Besuch übersprungenen, keine IDs
    return this.http.get<SortierrundeResponse>(`${this.basis}/sortierrunde`, {
      params: ab > 0 ? { ab: String(ab) } : {},
      context: stillerKontext(),
    });
  }

  /**
   * Themen in der Themen-Runde setzen, nur wenn die Aussage noch keine hat; die Antwort sagt,
   * ob es die gewaehlten sind. Gespeichert wird nur die Zuordnung, nicht, wer sie gewaehlt hat.
   */
  inDerRundeZuordnen(statementId: string, themen: string[], wahl = false): Observable<SortierrundeZuordnenResponse> {
    const request: ThemenZuordnenRequest = { statement_id: statementId, themen, ...(wahl ? { wahl } : {}) };
    return this.http.post<SortierrundeZuordnenResponse>(`${this.basis}/sortierrunde/zuordnen`, request);
  }

  /** „Themen gemeinsam zuordnen“: die eigene Wahl zu einer Aussage. Still: Die Stelle sagt selbst, wenn es scheitert. */
  stimme(statementId: string): Observable<ThemenStimmeResponse> {
    return this.http.get<ThemenStimmeResponse>(`${this.basis}/stimme`, {
      params: { statement_id: statementId },
      context: stillerKontext(),
    });
  }

  /** „Themen gemeinsam zuordnen“: die eigene Wahl setzen (leer: zurücknehmen), samt dem, was gilt. */
  abstimmen(statementId: string, themen: string[]): Observable<ThemenZuordnenResponse> {
    const request: ThemenZuordnenRequest = { statement_id: statementId, themen, wahl: true };
    return this.http.put<ThemenZuordnenResponse>(`${this.basis}/zuordnen`, request);
  }

  /** Die Themen einer Aussage setzen; ersetzt die bisherigen. Liefert, was jetzt gilt. */
  zuordnen(statementId: string, themen: string[]): Observable<Thema[]> {
    const request: ThemenZuordnenRequest = { statement_id: statementId, themen };
    return this.http
      .put<ThemenZuordnenResponse>(`${this.basis}/zuordnen`, request)
      .pipe(map((antwort) => antwort.themen));
  }

  /**
   * Die Themen einer angezeigten Aussage aendern, wie sie ein Themen-Waehler meldet.
   * Die Anzeige folgt sofort, damit ein zweiter schneller Klick auf dem ersten
   * aufbaut. Gespeichert wird der Reihe nach, damit am Ende der letzte Klick gilt;
   * ist nichts mehr offen, zeigt die Aussage den zuletzt gespeicherten Stand. Das
   * ist nach einem Fehler der Stand vor dem gescheiterten Klick, und `fehler` wird gerufen.
   * `fertig` kommt nach jeder Antwort mit der Zahl noch offener Auftraege, etwa fuer einen
   * Spinner und fuer Seiten mit OnPush, die den neuen Stand sonst nicht zeigten.
   */
  aendern(
    aussage: AussageMitThemenFeld,
    schluessel: string[],
    liste: Thema[],
    fehler: (grund: unknown) => void,
    fertig?: (offen: number) => void,
  ): void {
    let warteschlange = this.warteschlangen.get(aussage);
    if (!warteschlange) {
      warteschlange = this.warteschlange(aussage, fehler, fertig);
      this.warteschlangen.set(aussage, warteschlange);
    }
    aussage.themen = schluessel
      .map((s) => liste.find((t) => t.schluessel === s))
      .filter((t): t is Thema => t !== undefined);
    warteschlange.next(schluessel);
  }

  private warteschlange(
    aussage: AussageMitThemenFeld,
    fehler: (grund: unknown) => void,
    fertig?: (offen: number) => void,
  ): Subject<string[]> {
    const auftraege = new Subject<string[]>();
    let gespeichert = aussage.themen;
    let offen = 0;
    let grund: unknown;
    auftraege
      .pipe(
        // Beim Einreihen zaehlen, nicht beim Senden: sonst gaelte die Aussage zwischen
        // zwei Auftraegen als fertig und zeigte kurz den vorletzten Stand.
        tap(() => offen++),
        concatMap((schluessel) =>
          this.zuordnen(aussage.statement_id, schluessel).pipe(
            catchError((e: unknown) => {
              grund = e;
              return of(null);
            }),
          ),
        ),
      )
      .subscribe((themen) => {
        offen--;
        if (themen === null) {
          fehler(grund);
        } else {
          gespeichert = themen;
        }
        if (offen === 0) {
          aussage.themen = gespeichert;
        }
        fertig?.(offen);
      });
    return auftraege;
  }

  /** Admin: alle Aussagen zum Zuordnen, die ohne Thema zuerst. */
  aussagenZumZuordnen(): Observable<AussageMitThemen[]> {
    return this.http
      .get<AussagenMitThemenResponse>(`${this.basis}/aussagen`)
      .pipe(map((antwort) => antwort.aussagen));
  }

  /** Admin: die Zuordnungen von Hand als Testset. */
  testset(): Observable<ThemenTestsetResponse> {
    return this.http.get<ThemenTestsetResponse>(`${this.basis}/testset`);
  }

  /**
   * Themenvorschlaege zu einem Text (#401): Schluessel, das naechste zuerst. Nur ein
   * Vorschlag, gespeichert wird nichts. Still: Scheitert es, gibt es keinen Vorschlag.
   */
  vorschlaege(text: string, hoechstens: number): Observable<string[]> {
    const request: ThemenVorschlagRequest = { text, hoechstens };
    return this.http
      .post<ThemenVorschlagResponse>(`${this.basis}/vorschlaege`, request, { context: entwurfKontext(stillerKontext()) })
      .pipe(
        map((antwort) => antwort.themen),
        catchError(() => of([])),
      );
  }
}
