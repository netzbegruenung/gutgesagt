import { Injectable } from '@angular/core';
import { HttpContext, HttpContextToken } from '@angular/common/http';
import { BehaviorSubject, Subject } from 'rxjs';
import { distinctUntilChanged, map } from 'rxjs/operators';

/**
 * Was die App über die Art.-9-Einwilligung der angemeldeten Person weiß:
 * ``unbekannt`` (Besucher, noch nicht gefragt oder Stand nicht abrufbar),
 * ``eingewilligt`` oder ``fehlt`` (nie erteilt, widerrufen oder zu einem früheren
 * Wortlaut, der nicht mehr zählt).
 */
export type Art9Zustand = 'unbekannt' | 'eingewilligt' | 'fehlt';

/**
 * Markiert eine Anfrage mit einem Entwurf (Gegenlesen, Spracherkennung, Kürzungsvorschlag,
 * Themenvorschläge): Kennt die App einen Widerruf von anderswo noch nicht, antwortet der
 * Dienst mit 403; der Interceptor zeigt dann keine Snackbar, denn die Person tippt gerade.
 */
export const ENTWURF_ANFRAGE = new HttpContextToken<boolean>(() => false);

/** ``kontext`` (sonst ein neuer) mit ``ENTWURF_ANFRAGE``. */
export function entwurfKontext(kontext = new HttpContext()): HttpContext {
  return kontext.set(ENTWURF_ANFRAGE, true);
}

/**
 * Der Stand der Einwilligung für Formulare und Interceptor, ohne HttpClient: Der
 * Interceptor soll keinen Dienst holen, der selbst HTTP macht. Den Stand setzt
 * ``Art9EinwilligungService`` (Anmelden, Einwilligen, Widerrufen) und der
 * Interceptor bei einem 403 ``art9_einwilligung_fehlt``.
 *
 * Formulare mit eigenem Hinweiskasten (``EinwilligungHinweisComponent``) melden sich
 * hier an; solange einer da ist, zeigt der Interceptor keinen zweiten Hinweis als
 * Snackbar.
 */
@Injectable({ providedIn: 'root' })
export class Art9EinwilligungZustand {
  private readonly stand = new BehaviorSubject<Art9Zustand>('unbekannt');
  private readonly nb = new BehaviorSubject<boolean>(false);
  /**
   * Ob zum Beitragen die Zustimmung zu den Nutzungsbedingungen fehlt (nicht die
   * Einwilligung); dann nennt der Hinweiskasten sie statt der Einwilligung.
   */
  readonly nbFehlt$ = this.nb.asObservable().pipe(distinctUntilChanged());
  readonly zustand$ = this.stand.asObservable().pipe(distinctUntilChanged());
  /**
   * Ob Entwürfe an den Dienst gehen dürfen: nur mit Einwilligung, also auch nicht, solange
   * der Stand unbekannt ist. Meldet jeden Wechsel, damit sich die Hilfen beim Schreiben nach
   * dem Einwilligen ohne Neuladen einschalten.
   */
  readonly entwurfErlaubt$ = this.stand.pipe(
    map((zustand) => zustand === 'eingewilligt'),
    distinctUntilChanged(),
  );
  private hinweise = 0;
  /**
   * Kennung der angemeldeten Person (setzt Art9EinwilligungService.starten), fuer den
   * Pruefwert an Entwuerfen; null ohne Anmeldung.
   */
  kennung: string | null = null;
  private readonly inDenBlick = new Subject<void>();
  /** Ein 403 kam, waehrend ein Hinweiskasten auf der Seite ist: Er soll sich zeigen. */
  readonly hinweisInDenBlick$ = this.inDenBlick.asObservable();

  get wert(): Art9Zustand {
    return this.stand.value;
  }

  setzen(zustand: Art9Zustand): void {
    if (this.stand.value !== zustand) this.stand.next(zustand);
  }

  /** Ob die Zustimmung zu den Nutzungsbedingungen fehlt (setzen Dienst und Interceptor). */
  nbSetzen(fehlt: boolean): void {
    if (this.nb.value !== fehlt) this.nb.next(fehlt);
  }

  get nbFehlt(): boolean {
    return this.nb.value;
  }

  /** Ein Hinweiskasten ist auf der Seite; die Rückgabe meldet ihn wieder ab. */
  hinweisAnmelden(): () => void {
    this.hinweise += 1;
    let abgemeldet = false;
    return () => {
      if (!abgemeldet) {
        abgemeldet = true;
        this.hinweise -= 1;
      }
    };
  }

  /** Den Hinweiskasten der Seite in den Blick holen und fokussieren. */
  hinweisZeigen(): void {
    this.inDenBlick.next();
  }

  /** Ob die Seite einen eigenen Hinweiskasten hat. */
  get hinweisDa(): boolean {
    return this.hinweise > 0;
  }
}
