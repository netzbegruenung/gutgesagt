import { Observable, Subject, Subscription, fromEvent, merge, timer } from 'rxjs';
import { filter, takeUntil, timeout } from 'rxjs/operators';

/**
 * Abstaende der Wiederholung nach einem Ladefehler: erst schnell, dann seltener; der
 * letzte gilt fuer alle weiteren Versuche. Niemand muss die Seite neu laden.
 */
export const WIEDERHOLUNG_MS: readonly number[] = [2000, 5000, 15000, 30000, 60000];

/**
 * So lange darf ein Ladeversuch dauern. Danach gilt er als gescheitert (ohne Status,
 * also wiederholbar): Eine haengende Anfrage soll die Wiederholung nicht blockieren.
 */
export const LADE_TIMEOUT_MS = 20000;

/** Optionen der Wiederholung; ohne sie wie bisher feste Abstaende. */
export interface WiederholungOptionen {
  /**
   * Streuung der Abstaende als Anteil (0,3 = bis zu 30 % frueher oder spaeter), damit nach
   * einer Stoerung im Saal-WLAN nicht alle Geraete in derselben Sekunde wiederkommen.
   */
  streuung?: number;
  /** Zufallsquelle zwischen 0 und 1, fuer Tests. */
  zufall?: () => number;
  /**
   * Statt lohntWiederholung: wann ein neuer Versuch sich lohnt. Fuer Anfragen, die nicht
   * wiederholt werden duerfen, wenn sie den Server schon erreicht haben koennten (etwa
   * nurUnbeantwortet). Lohnt er sich nicht, kommt auch mit ``online``/sichtbar keiner.
   */
  lohnt?: (fehler: unknown) => boolean;
}

/**
 * Ob sich ein neuer Versuch von selbst lohnt: ohne Antwort (Netz weg, Status 0 oder
 * kein HTTP-Fehler), Timeout (408), gebremst (429) oder Serverfehler (5xx). Andere
 * 4xx aendern sich nicht durch Warten; dort bleibt nur der Knopf.
 */
export function lohntWiederholung(fehler: unknown): boolean {
  const status = (fehler as { status?: unknown } | null)?.status;
  if (typeof status !== 'number') {
    return true;
  }
  return status === 0 || status === 408 || status === 429 || status >= 500;
}

/**
 * Fuer nicht idempotente Anfragen (POST): nur wiederholen, wenn sicher keine Antwort kam
 * (Status 0, Netz weg) oder der Server gebremst hat (429, nicht verarbeitet). Nicht nach 5xx
 * oder Timeout: Da kann die Anfrage schon verarbeitet sein.
 */
export function nurUnbeantwortet(fehler: unknown): boolean {
  const status = (fehler as { status?: unknown } | null)?.status;
  return status === 0 || status === 429;
}

/**
 * Plant nach einem Ladefehler den naechsten Versuch mit wachsendem Abstand
 * (WIEDERHOLUNG_MS), sofern er sich lohnt (lohntWiederholung). Solange ein Fehler
 * offen ist, startet sie ausserdem sofort einen Versuch, wenn das Netz zurueckkommt
 * (``online``) oder der Tab wieder sichtbar wird; im versteckten Tab ruht sie. Endet mit
 * ``ende$`` (dem destroy$ der Seite).
 *
 * Gebrauch: vor jedem Laden ``abbrechen()`` (und die vorige Anfrage beenden), die
 * Anfrage mit ``timeout({ first: LADE_TIMEOUT_MS })``, nach Erfolg ``erfolg()``, nach einem
 * Fehler ``fehlgeschlagen(fehler, () => this.laden())``.
 */
export class LadeWiederholung {
  private fehlversuche = 0;
  private geplant: Subscription | null = null;
  /** Gesetzt, solange ein Fehler offen ist: was ``online``/sichtbar ausloest. */
  private offen: (() => void) | null = null;

  constructor(
    private readonly ende$: Observable<unknown>,
    private readonly optionen: WiederholungOptionen = {},
  ) {
    merge(
      fromEvent(window, 'online'),
      fromEvent(document, 'visibilitychange').pipe(filter(() => document.visibilityState === 'visible')),
    )
      .pipe(takeUntil(ende$))
      .subscribe(() => this.offen?.());
  }

  /** Merkt den Fehler; gibt zurueck, ob ein Versuch von selbst geplant ist. */
  fehlgeschlagen(fehler: unknown, laden: () => void): boolean {
    this.abbrechen();
    const lohnt = (this.optionen.lohnt ?? lohntWiederholung)(fehler);
    if (!lohnt && this.optionen.lohnt) {
      return false;
    }
    this.offen = laden;
    if (!lohnt) {
      return false;
    }
    const abstand = this.gestreut(WIEDERHOLUNG_MS[Math.min(this.fehlversuche, WIEDERHOLUNG_MS.length - 1)]);
    this.fehlversuche++;
    this.geplant = timer(abstand).pipe(takeUntil(this.ende$)).subscribe(() => {
      // Versteckt fragt niemand; ``offen`` bleibt, das Sichtbarwerden holt den Versuch nach.
      if (document.visibilityState === 'visible') {
        laden();
      }
    });
    return true;
  }

  private gestreut(abstand: number): number {
    const streuung = Math.min(Math.max(this.optionen.streuung ?? 0, 0), 1);
    if (!streuung) {
      return abstand;
    }
    const zufall = (this.optionen.zufall ?? Math.random)();
    return Math.round(abstand * (1 + streuung * (2 * zufall - 1)));
  }

  abbrechen(): void {
    this.geplant?.unsubscribe();
    this.geplant = null;
    this.offen = null;
  }

  /** Nach Erfolg: Zaehler zurueck und nichts mehr geplant. */
  erfolg(): void {
    this.fehlversuche = 0;
    this.abbrechen();
  }
}

/**
 * Ein Abruf, der nach einem Fehler von selbst nachlädt, bis es klappt (LadeWiederholung): zuerst
 * `leer`, die echte Antwort als weiterer Wert. Mit `streuung`, wenn nach einem Ausfall viele
 * zugleich wiederkommen. Jeder Versuch darf LADE_TIMEOUT_MS dauern, dann gilt er als gescheitert.
 * Endet mit dem Abbestellen.
 */
export function mitNachladen<V>(quelle: Observable<V>, leer: V, optionen: WiederholungOptionen = { streuung: 0.3 }): Observable<V> {
  return new Observable<V>((abonnent) => {
    const ende$ = new Subject<void>();
    const wiederholung = new LadeWiederholung(ende$, optionen);
    let abo: Subscription | undefined;
    let gemeldet = false;
    const laden = () => {
      abo?.unsubscribe();
      wiederholung.abbrechen();
      abo = quelle.pipe(timeout({ first: LADE_TIMEOUT_MS })).subscribe({
        next: (wert) => abonnent.next(wert),
        complete: () => {
          wiederholung.erfolg();
          abonnent.complete();
        },
        error: (fehler) => {
          if (!gemeldet) {
            gemeldet = true;
            abonnent.next(leer);
          }
          wiederholung.fehlgeschlagen(fehler, laden);
        },
      });
    };
    laden();
    return () => {
      ende$.next();
      abo?.unsubscribe();
    };
  });
}
