import { HttpClient } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { Observable, of, throwError } from 'rxjs';
import { catchError, map, switchMap, tap } from 'rxjs/operators';

import { environment } from '../../environments/environment';
import { stillerKontext } from '../shared/selbst-nachladen';
import { FunktionenService } from './funktionen.service';
import { PunkteflugMeldungService } from '../shared/punkteflug/punkteflug-meldung.service';
import type { PunkteflugAntwort } from '../shared/punkteflug/punkteflug';
import { TeamMotivEintrag, TeamMotivKategorie } from '../shared/teams/teams';

/** Schalter des Kontern-Häppchens (services/schalter_service.py, EINZEL_SCHALTER). */
export const HAEPPCHEN_SCHALTER = 'haeppchen';

export const HAEPPCHEN_WOCHE_URL = `${environment.baseUrl}/api/v1/haeppchen/woche`;

/** Regel, beste Antwort und Masche aller freigegebenen Häppchen (Reiter „Spickzettel“). */
export const HAEPPCHEN_REGELN_URL = `${environment.baseUrl}/api/v1/haeppchen/regeln`;

/** Eine Regel mit bester Antwort und Masche, wie GET /api/v1/haeppchen/regeln sie liefert. */
export interface SpickzettelRegel {
  regel: string;
  antwort: string;
  masche?: string | null;
  masche_motiv?: string | null;
  /** Das neueste Häppchen mit dieser Regel (für die Übernahme ins Konto); fehlt, wenn unbekannt. */
  woche?: string | null;
  art?: HaeppchenArt | null;
}

/** Schalter der Wochen-Serie (wirkt nur mit haeppchen_punkte; ADR 0004, Ergänzung 09.12.2026). */
export const WOCHEN_SERIE_SCHALTER = 'wochen_serie';
export const HAEPPCHEN_SERIE_URL = `${environment.baseUrl}/api/v1/haeppchen/serie`;

/** Je Woche, die letzte ist die laufende: gespielt, Pause, verpasst, noch offen (nur die laufende). */
export type SerienWoche = 'ja' | 'pause' | 'nein' | 'offen';

/**
 * Die eigene Wochen-Serie (GET /api/v1/haeppchen/serie), gerechnet am Server. Die Tür „Üben“
 * liest seit 13.12.2026 nur die laufende Woche (letzter Eintrag von `wochen`); Zahl, Rekord und
 * Pause bleiben im Typ, solange der Server sie liefert (Fachfrage Jura in #1037).
 */
export interface WochenSerie {
  zahl: number;
  rekord: number;
  pause_genutzt: boolean;
  wochen: SerienWoche[];
}

/** Die drei Arten in der Reihenfolge der App (services/haeppchen_service.py ARTEN). */
export const HAEPPCHEN_ARTEN = ['antworten', 'nachfragen', 'einladen'] as const;
export type HaeppchenArt = (typeof HAEPPCHEN_ARTEN)[number];

export type Buchstabe = 'a' | 'b' | 'c';

export interface HaeppchenAntwort {
  text: string;
  /** Kurzurteil, etwa „wirkt“ oder „klingt nach Befehl“ */
  urteil: string;
  /** Bei Nachfragen die Art der Frage, etwa „↩️ Gegenfrage“ */
  etikett?: string | null;
  mit_quelle?: boolean;
}

/** Der Inhalt in einem Formular: Die beste Antwort ist null, bis die Person selbst gewählt hat. */
export type HaeppchenEntwurf = Omit<HaeppchenInhalt, 'beste'> & { beste: Buchstabe | null };

/** Was ein Admin je Woche und Art pflegt (HaeppchenInhalt im Suchdienst). */
export interface HaeppchenInhalt {
  kontext: string;
  aussage: string;
  antworten: HaeppchenAntwort[];
  beste: Buchstabe;
  restsatz?: string | null;
  regel: string;
  beispiel: string;
  warum_begriff: string;
  /** Absätze, getrennt durch eine Leerzeile */
  warum: string;
  /** Nur der Werktitel */
  quelle: string;
  /** Welche Masche die Aussage nutzt, etwa „Angst vor Kosten“ (optional) */
  masche?: string | null;
  /** Motiv der Masche aus der festen Emoji-Liste (ohne: 🎭) */
  masche_motiv?: string | null;
  /** Hilfe beim zweiten Versuch, ohne Urteil (ohne: allgemeiner Satz je Art) */
  hilfe?: string | null;
}

/** Eine Frage zum Auffrischen aus der Vorwoche: Aussage, ihre Masche und eine zweite zur Wahl. */
export interface AuffrischenFrage {
  art: HaeppchenArt;
  aussage: string;
  masche: string;
  masche_motiv?: string | null;
  /** Die Regel des Häppchens der Vorwoche (Spickzettel) */
  regel: string;
  andere_masche: string;
  andere_motiv?: string | null;
}

/** Stand nach einem geübten Häppchen (POST /api/v1/haeppchen/geuebt, #931). */
export interface HaeppchenStand {
  /** false: Schalter haeppchen_punkte wirkt nicht */
  aktiv?: boolean;
  /** false: keine Punkte (Spielgefühl „Aus“, Startkonto) */
  sammelt: boolean;
  /** Mit diesem Häppchen neu; 0: diese Woche und Art schon gezählt */
  punkte_dazu: number;
  /** Alle eigenen Punkte dieser Woche; null: nicht lesbar */
  punkte_woche: number | null;
  punkte_beste: number;
  punkte_dranbleiben: number;
  haeppchen_gesamt: number;
  meilenstein_name: string;
  meilenstein_schwelle: number;
  meilenstein_neu: boolean;
  erledigt_diese_woche: HaeppchenArt[];
  /** Flug und Level (Schalter punkteflug, #564); null ohne */
  punkteflug?: PunkteflugAntwort | null;
}

export interface Haeppchen {
  /** Montag der Woche, JJJJ-MM-TT */
  woche: string;
  art: HaeppchenArt;
  inhalt: HaeppchenInhalt;
  /** Nur in der Admin-Liste: Entwurf (false) oder freigegeben. Öffentlich gibt es nur Freigegebene. */
  freigegeben?: boolean;
  /** Aus einer Einreichung: dazu gehört der Link „Melden“. */
  eingereicht?: boolean;
  /** Montag der Woche, aus der ein Ersatz stammt; ohne Ersatz null. */
  ersatz_aus?: string | null;
}

/** Die Häppchen dieser Woche; null, solange der Schalter aus ist. */
export interface HaeppchenWoche {
  woche: string;
  haeppchen: Haeppchen[];
  /** Verschiedene Regeln aller Häppchen bis heute (Spickzettel „N von M“) */
  regeln_gesamt: number;
  /** Fragen zum Auffrischen aus der Vorwoche; leer ohne Vorwoche */
  auffrischen?: AuffrischenFrage[];
}

export interface HaeppchenAdminListe {
  haeppchen: Haeppchen[];
  /** Aus Einreichungen, aus früheren Wochen: nur zum Löschen */
  eingereichte_fruehere?: Haeppchen[];
  schalter_wirksam: boolean;
  /** Montag dieser Woche; früher lässt sich nichts festlegen */
  woche: string;
  arten: HaeppchenArt[];
  grenzen: Record<string, number>;
  /** Je Art das nächste Häppchen aus dem Vorrat, das noch nicht gelaufen ist; null: aufgebraucht */
  vorlagen: Record<HaeppchenArt, HaeppchenInhalt | null>;
  /** Je Art, wie viele im Vorrat noch nicht gelaufen sind (älterer Suchdienst: fehlt) */
  vorrat_uebrig?: Partial<Record<HaeppchenArt, number>>;
  /** Motive für die Masche: die feste Emoji-Liste der Team-Motive */
  motive?: TeamMotivEintrag[];
  motiv_kategorien?: TeamMotivKategorie[];
}

function istArt(art: unknown): art is HaeppchenArt {
  return (HAEPPCHEN_ARTEN as readonly unknown[]).includes(art);
}

/**
 * Kontern-Häppchen der Woche (Schalter „haeppchen“, Glossar „Kontern-Häppchen“): die
 * Häppchen dieser Woche für Startseite und Übung, die Pflege für Admins (Seite „Häppchen“).
 */
@Injectable({ providedIn: 'root' })
export class HaeppchenService {
  private readonly http = inject(HttpClient);
  private readonly funktionen = inject(FunktionenService);
  private readonly punkteflug = inject(PunkteflugMeldungService);
  private readonly admin = `${environment.baseUrl}/api/v1/moderation/haeppchen`;
  private readonly punkteUrl = `${environment.baseUrl}/api/v1/haeppchen`;

  /**
   * Die Häppchen dieser Woche; null bei Schalter aus. Meldet FunktionenService den
   * Schalter sicher aus, fragt die App den Endpunkt gar nicht; sonst antwortet er auch bei
   * Schalter aus mit 200 (`aktiv: false`), nie 404 (Gateway-fail2ban). Ein 404 käme nur
   * von einem älteren Suchdienst und gilt ebenso als aus. Unbekannte Arten fallen weg.
   */
  woche(): Observable<HaeppchenWoche | null> {
    return this.funktionen.stand$(HAEPPCHEN_SCHALTER).pipe(
      switchMap((an) =>
        an === false
          ? of(null)
          : this.http
              .get<{
                aktiv?: boolean;
                woche?: string | null;
                haeppchen?: Haeppchen[];
                regeln_gesamt?: number;
                auffrischen?: AuffrischenFrage[];
              }>(
                HAEPPCHEN_WOCHE_URL,
                { context: stillerKontext() },
              )
              .pipe(
                map((antwort) =>
                  antwort?.aktiv === false || !antwort?.woche
                    ? null
                    : {
                        woche: antwort.woche,
                        haeppchen: (antwort.haeppchen ?? []).filter((h) => istArt(h?.art)),
                        regeln_gesamt: antwort.regeln_gesamt ?? 0,
                        auffrischen: (antwort.auffrischen ?? []).filter((f) => istArt(f?.art)),
                      },
                ),
                catchError((fehler: { status?: number }) =>
                  fehler?.status === 404 ? of(null) : throwError(() => fehler),
                ),
              ),
      ),
    );
  }

  /**
   * Regel, beste Antwort und Masche aller freigegebenen Häppchen bis heute (GET /regeln), für
   * den Reiter „Spickzettel“. Nur öffentlicher Übungstext: Welche Regeln im Spickzettel
   * stehen, schickt der Browser nicht mit. Schalter aus, 404 (älterer Suchdienst) oder
   * Fehler: leer, der Reiter zeigt dann nur die Regeln aus dem Browser.
   */
  regeln(): Observable<SpickzettelRegel[]> {
    return this.funktionen.stand$(HAEPPCHEN_SCHALTER).pipe(
      switchMap((an) =>
        an === false
          ? of([])
          : this.http
              .get<{ aktiv?: boolean; regeln?: SpickzettelRegel[] }>(HAEPPCHEN_REGELN_URL, {
                context: stillerKontext(),
              })
              .pipe(
                map((a) => (a?.aktiv === false ? [] : (a?.regeln ?? []).filter((r) => typeof r?.regel === 'string'))),
                catchError(() => of([])),
              ),
      ),
    );
  }

  /**
   * Die eigene Wochen-Serie für die Tür „Üben“ (Schalter `wochen_serie`). Meldet
   * FunktionenService den Schalter sicher aus, fragt die App nicht; der Server antwortet
   * immer 200 und ohne Anmeldung oder Spielgefühl ab „Nur für mich“ mit `sichtbar: false`.
   * Dann wie bei Fehlern und 404 (älterer Suchdienst): null, keine Serie.
   */
  serie(): Observable<WochenSerie | null> {
    return this.funktionen.stand$(WOCHEN_SERIE_SCHALTER).pipe(
      switchMap((an) =>
        an === false
          ? of(null)
          : this.http
              .get<{ aktiv?: boolean; sichtbar?: boolean } & Partial<WochenSerie>>(HAEPPCHEN_SERIE_URL, {
                context: stillerKontext(),
              })
              .pipe(
                map((a) =>
                  a?.aktiv === false || !a?.sichtbar
                    ? null
                    : {
                        zahl: a.zahl ?? 0,
                        rekord: a.rekord ?? 0,
                        pause_genutzt: !!a.pause_genutzt,
                        wochen: (a.wochen ?? []).filter((w): w is SerienWoche => ['ja', 'pause', 'nein', 'offen'].includes(w)),
                      },
                ),
                catchError(() => of(null)),
              ),
      ),
    );
  }

  /**
   * Messung (#935): ein geübtes Häppchen zählen, mit oder ohne Konto. Nur Woche und Art,
   * kein Tipp, keine Kennung; still, Fehler zählen einfach nicht.
   */
  gezaehlt(woche: string, art: HaeppchenArt): Observable<void> {
    return this.http
      .post<unknown>(HAEPPCHEN_WOCHE_URL.replace(/\/woche$/, '/gezaehlt'), { woche, art }, { context: stillerKontext() })
      .pipe(
        map(() => undefined),
        catchError(() => of(undefined)),
      );
  }

  /**
   * Punkte (Schalter `haeppchen_punkte`, #931): ein zu Ende geübtes Häppchen melden, mit
   * Woche, Art und ob der erste Tipp der beste war (15 statt 5 Punkte); den Tipp selbst
   * nicht. Antwortet bei Schalter aus mit `aktiv: false`. Fehler: null, das Häppchen bleibt
   * auch ohne Punkte geschafft.
   */
  geuebt(woche: string, art: HaeppchenArt, beste: boolean): Observable<HaeppchenStand | null> {
    return this.http
      .post<HaeppchenStand>(`${this.punkteUrl}/geuebt`, { woche, art, beste }, { context: stillerKontext() })
      .pipe(
        map((stand) => (stand?.aktiv === false ? null : stand)),
        // Nur mit Schalter (`aktiv: false` wird null): sonst gibt es für niemanden Punkte.
        tap((stand) => {
          if (stand) this.punkteflug.melden(stand.punkteflug);
        }),
        catchError(() => of(null)),
      );
  }

  /** Admin: Häppchen ab dieser Woche mit Grenzen und Vorlagen; ``still`` für das Nachladen. */
  liste(still = false): Observable<HaeppchenAdminListe> {
    return this.http.get<HaeppchenAdminListe>(this.admin, still ? { context: stillerKontext() } : {});
  }

  festlegen(woche: string, art: HaeppchenArt, inhalt: HaeppchenInhalt): Observable<HaeppchenAdminListe> {
    return this.http.put<HaeppchenAdminListe>(`${this.admin}/${woche}/${art}`, inhalt);
  }

  /**
   * Der eine Klick (#933): ein Entwurf erscheint ab jetzt. Mit dem Inhalt, den der Admin
   * vor sich hat; hat ihn inzwischen jemand ersetzt, antwortet der Server 409.
   */
  freigeben(woche: string, art: HaeppchenArt, inhalt: HaeppchenInhalt): Observable<HaeppchenAdminListe> {
    return this.http.post<HaeppchenAdminListe>(`${this.admin}/${woche}/${art}/freigabe`, { inhalt });
  }

  /** Schnellweg: das nächste ungelaufene Häppchen aus dem Vorrat festlegen und gleich freigeben. */
  ausVorrat(woche: string, art: HaeppchenArt): Observable<HaeppchenAdminListe> {
    return this.http.post<HaeppchenAdminListe>(`${this.admin}/${woche}/${art}/vorrat`, {});
  }

  entfernen(woche: string, art: HaeppchenArt): Observable<void> {
    return this.http.delete<void>(`${this.admin}/${woche}/${art}`);
  }
}
