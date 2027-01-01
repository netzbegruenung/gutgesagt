import { HttpClient } from '@angular/common/http';
import { Injectable, Signal, computed, inject, signal } from '@angular/core';
import { Observable, of } from 'rxjs';
import { catchError, finalize, map, shareReplay, tap, timeout } from 'rxjs/operators';

import { environment } from '../../environments/environment';

/**
 * Antwort von GET /api/v1/funktionen: je oeffentlichem Schalter (Name wie auf der
 * Admin-Seite, etwa „sharepic“), ob er wirkt.
 */
export interface FunktionenAntwort {
  funktionen: Record<string, boolean>;
  /**
   * Öffentliche Listen zu einem Schalter, nur solange er wirkt (etwa `k_gruss`: die Wörter
   * des Grußes); ältere Server schicken das Feld nicht.
   */
  listen?: Record<string, string[]>;
  /**
   * Je öffentlichem Schalter, ob er für irgendwen wirkt (ab Stufe intern), für alle gleich:
   * Danach richtet sich die Datenschutzerklärung (Art. 13 DSGVO, Jura 19.12.2026). Ältere
   * Server schicken das Feld nicht; dann gilt der Wert aus `funktionen`.
   */
  laeuft?: Record<string, boolean>;
  /** null ohne Link in der Konfiguration; ältere Server schicken das Feld nicht. */
  umfrage?: UmfrageAngabe | null;
}

/** Die Einladung zur Nutzerumfrage (Glossar „Umfrage-Einladung“), nur mit Link in der Konfiguration. */
export interface UmfrageAngabe {
  link: string;
  /** Ob heute die schmale Zeile nach einer erledigten Aufgabe stehen darf. */
  zeile: boolean;
  /** Beginn des laufenden Zeitfensters (JJJJ-MM-TT), daran erkennt der Browser die Runde; ohne Zeile null. */
  runde: string | null;
}

/** So lange wartet frisch() auf den Server, dann gilt aus. */
export const FUNKTIONEN_FRISCH_WARTEN_MS = 3000;

/** So alt darf der Stand werden; danach fragt die nächste Karte, die ihn braucht, neu. */
export const FUNKTIONEN_NACHLADEN_MS = 5 * 60 * 1000;

/** Nach einem Fehler fragt stand$() so lange nicht neu, sondern meldet unbekannt. */
export const FUNKTIONEN_FEHLER_PAUSE_MS = 60_000;

/** true/false für einen bekannten Namen, null für einen, den der Server nicht meldet. */
function wert(funktionen: FunktionenAntwort['funktionen'], name: string): boolean | null {
  return Object.hasOwn(funktionen, name) ? funktionen[name] === true : null;
}

/**
 * Welche Funktionen hinter einem Schalter an sind (Glossar „Schalter“, #708), für
 * Funktionen, die nur im Browser laufen oder die die App ohne eigenen Abruf ausblendet. Gefragt wird beim ersten
 * Zugriff und wieder, wenn der Stand älter als FUNKTIONEN_NACHLADEN_MS ist und eine
 * Komponente ihn braucht: So kommt ein Umschalten auf der Admin-Seite an, ohne dass
 * jemand neu lädt, und ohne dauernd laufenden Takt. Bis zur ersten Antwort gilt aus: Eine
 * Funktion, die nicht sicher an ist, zeigt die App nicht. Nach einem Fehler bleibt der
 * letzte bekannte Stand. Karten mit eigenem Endpunkt fragen über stand$() zuerst hier und
 * ihren Endpunkt nur, wenn der Schalter nicht sicher aus ist.
 *
 * Je Person (Anteils-Schalter, Glossar „Stufe“): Angemeldet schickt der Browser das
 * Anmelde-Cookie mit, und der Server meldet die Werte für diese Person (Stufen intern und
 * 50/50). Wechselt die Anmeldung ohne Neuladen (Anmelden mit Adresse, anderes Konto in einem
 * anderen Reiter), ruft AuthService anmeldungGewechselt(), und der Stand kommt neu. Die
 * Vergleichsgruppe liegt nur im Speicher dieser Seite, nie in localStorage, sessionStorage oder Cookie
 * (§ 25 TDDDG); der Server schickt `Cache-Control: private, no-store`.
 */
@Injectable({ providedIn: 'root' })
export class FunktionenService {
  // Optional: Ohne HttpClient (Komponenten-Tests ohne Backend) bleibt alles aus.
  private readonly http = inject(HttpClient, { optional: true });
  private readonly stand = signal<FunktionenAntwort['funktionen']>({});
  private readonly listen = signal<NonNullable<FunktionenAntwort['listen']>>({});
  private readonly laeuftStand = signal<NonNullable<FunktionenAntwort['laeuft']>>({});
  private readonly umfrageStand = signal<UmfrageAngabe | null>(null);
  private gefragtUm: number | null = null;
  /** Wann der Server zuletzt geantwortet hat; null: noch nie. */
  private geladenUm: number | null = null;
  /** Wann die letzte Abfrage scheiterte; null nach einer Antwort. */
  private fehlerUm: number | null = null;
  /** Die laufende Abfrage für stand$() und an(), geteilt, damit mehrere Karten nur einmal fragen. */
  private abfrage: Observable<FunktionenAntwort['funktionen'] | null> | null = null;
  /** Zählt Wechsel der Anmeldung; eine Antwort von davor wird verworfen. */
  private anmeldung = 0;
  private readonly wechsel = signal(0);

  /** Ob die Funktion an ist; als Signal, damit OnPush-Vorlagen beim Umschalten neu zeichnen. */
  an(name: string): Signal<boolean> {
    this.auffrischen();
    return computed(() => this.stand()[name] === true);
  }

  /**
   * Ob schon eine Antwort des Servers zur jetzigen Anmeldung da ist (ohne selbst zu fragen).
   * Davor sagt an() nur vorsorglich aus.
   */
  geladen(): boolean {
    return this.geladenUm !== null;
  }

  /**
   * Ob die Funktion für irgendwen läuft (ab Stufe intern), nicht nur für diese Person: für
   * die Absätze der Datenschutzerklärung, die beschreibt, was verarbeitet wird, auch wenn
   * die Person selbst den bisherigen Stand sieht. Ohne Angabe des Servers wie an().
   */
  laeuft(name: string): Signal<boolean> {
    this.auffrischen();
    return computed(() => {
      const laeuft = this.laeuftStand();
      return Object.hasOwn(laeuft, name) ? laeuft[name] === true : this.stand()[name] === true;
    });
  }

  /**
   * Die öffentliche Liste zu einem Schalter (`listen` der Antwort), leer, solange er nicht
   * wirkt oder der Server sie nicht kennt; als Signal wie an().
   */
  liste(name: string): Signal<readonly string[]> {
    this.auffrischen();
    return computed(() => {
      const liste = this.listen()[name];
      return Array.isArray(liste) ? liste : [];
    });
  }

  /** Wie oft die Anmeldung gewechselt hat: Was der vorigen Person galt, vergleicht damit. */
  anmeldungen(): Signal<number> {
    return this.wechsel.asReadonly();
  }

  /** Die Einladung zur Nutzerumfrage, null ohne Link; als Signal wie an(). */
  umfrage(): Signal<UmfrageAngabe | null> {
    this.auffrischen();
    return this.umfrageStand.asReadonly();
  }

  /**
   * Der Stand dieser Funktion direkt vom Server, für Entscheidungen beim Laden einer
   * Adresse (App-Abkürzungen, #757). Antwortet der Server nicht binnen
   * FUNKTIONEN_FRISCH_WARTEN_MS oder mit Fehler, gilt aus.
   */
  frisch(name: string): Observable<boolean> {
    if (!this.http) {
      return of(false);
    }
    return this.http.get<FunktionenAntwort>(`${environment.baseUrl}/api/v1/funktionen`).pipe(
      timeout(FUNKTIONEN_FRISCH_WARTEN_MS),
      tap((antwort) => {
        this.gefragtUm = Date.now();
        this.uebernehmen(antwort?.funktionen ?? {}, antwort?.listen, antwort?.laeuft, antwort?.umfrage);
      }),
      map((antwort) => antwort?.funktionen?.[name] === true),
      catchError(() => of(false)),
    );
  }

  /**
   * Ob die Funktion an ist, sobald der Stand bekannt ist: aus dem frischen Stand
   * (jünger als FUNKTIONEN_NACHLADEN_MS) ohne Abfrage, sonst nach einer geteilten Abfrage.
   * null heißt unbekannt: Der Server antwortet nicht oder mit Fehler (auch wenn es einen
   * älteren Stand gibt), oder er kennt den Namen nicht. Dann darf der Aufrufer seinen
   * Endpunkt selbst fragen, der im Leerfall 200 antwortet. So fragen Karten hinter einem
   * Schalter ihren Endpunkt nur, wenn er nicht sicher aus ist, und sparen bei
   * ausgeschaltetem Schalter jeden Abruf (docs/ARCHITECTURE.md, Gateway-fail2ban). Nach
   * einem Fehler fragt stand$() FUNKTIONEN_FEHLER_PAUSE_MS lang nicht neu, sondern meldet
   * unbekannt, damit ein gestörter Server nicht doppelt so viele Abrufe bekommt.
   */
  stand$(name: string): Observable<boolean | null> {
    if (!this.http) {
      return of(false);
    }
    const jetzt = Date.now();
    if (this.geladenUm !== null && jetzt - this.geladenUm < FUNKTIONEN_NACHLADEN_MS) {
      return of(wert(this.stand(), name));
    }
    if (!this.abfrage && this.fehlerUm !== null && jetzt - this.fehlerUm < FUNKTIONEN_FEHLER_PAUSE_MS) {
      return of(null);
    }
    return this.laden().pipe(map((funktionen) => (funktionen === null ? null : wert(funktionen, name))));
  }

  /**
   * Die Anmeldung hat gewechselt: Der bisherige Stand galt für eine andere Person (oder
   * niemanden). Er bleibt sichtbar, bis die neue Antwort da ist, damit nichts aufblitzt; eine
   * noch laufende Abfrage von vorher zählt nicht mehr.
   */
  anmeldungGewechselt(): void {
    // Noch nie gefragt: nichts Veraltetes, die erste Abfrage kommt mit der neuen Anmeldung
    const gefragt = this.gefragtUm !== null || this.abfrage !== null;
    this.anmeldung++;
    this.wechsel.set(this.anmeldung);
    if (!gefragt) {
      return;
    }
    this.abfrage = null;
    this.gefragtUm = null;
    this.geladenUm = null;
    this.fehlerUm = null;
    if (this.http) {
      this.laden().subscribe();
    }
  }

  /**
   * Die geteilte Abfrage für stand$() und an(): Läuft schon eine, hängen sich weitere
   * Aufrufer an. Nach einem Fehler null; an() behält
   * dann seinen letzten Stand (das Signal ändert sich nur bei einer Antwort).
   */
  private laden(): Observable<FunktionenAntwort['funktionen'] | null> {
    if (!this.abfrage) {
      this.gefragtUm = Date.now();
      const anmeldung = this.anmeldung;
      const abfrage: Observable<FunktionenAntwort['funktionen'] | null> = this.http!.get<FunktionenAntwort>(
        `${environment.baseUrl}/api/v1/funktionen`,
      ).pipe(
        // Ohne eigenes timeout: Ein Timer hielte die Zone der App bis zu seinem Ablauf
        // unruhig (whenStable, Tests); bis zur Antwort warten Saisonbalken und Garten.
        tap((antwort) => {
          if (anmeldung === this.anmeldung) {
            this.uebernehmen(antwort?.funktionen ?? {}, antwort?.listen, antwort?.laeuft, antwort?.umfrage);
          }
        }),
        // Wer sich an eine Abfrage von vor dem Wechsel gehängt hat, bekommt „unbekannt“
        map((antwort) => (anmeldung === this.anmeldung ? antwort?.funktionen ?? {} : null)),
        catchError(() => {
          if (anmeldung === this.anmeldung) {
            this.fehlerUm = Date.now();
          }
          return of(null);
        }),
        finalize(() => {
          if (this.abfrage === abfrage) {
            this.abfrage = null;
          }
        }),
        shareReplay(1),
      );
      this.abfrage = abfrage;
    }
    return this.abfrage;
  }

  private uebernehmen(
    funktionen: FunktionenAntwort['funktionen'],
    listen?: FunktionenAntwort['listen'],
    laeuft?: FunktionenAntwort['laeuft'],
    umfrage?: FunktionenAntwort['umfrage'],
  ): void {
    this.geladenUm = Date.now();
    this.fehlerUm = null;
    this.stand.set(funktionen);
    this.listen.set(listen ?? {});
    this.laeuftStand.set(laeuft ?? {});
    this.umfrageStand.set(umfrage ?? null);
  }

  private auffrischen(): void {
    if (!this.http || this.abfrage) {
      return;
    }
    if (this.gefragtUm !== null && Date.now() - this.gefragtUm < FUNKTIONEN_NACHLADEN_MS) {
      return;
    }
    this.laden().subscribe();
  }
}
