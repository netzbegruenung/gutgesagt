import { Inject, Injectable, OnDestroy, inject } from '@angular/core';
import { Router } from '@angular/router';
import { MatSnackBar, MatSnackBarConfig, MatSnackBarRef } from '@angular/material/snack-bar';
import { Observable, Subject, Subscription, of } from 'rxjs';
import { debounceTime, map, switchMap } from 'rxjs/operators';

import { AuthService } from '../auth/auth.service';
import { Meilenstein, UsageTrackingService } from '../services/usage-tracking.service';
import { FORTSCHRITT_TAB_PARAM, ROUTES } from '../shared/constants/app.constants';
import { MEILENSTEIN_MERKER } from '../shared/geraetespeicher-schalter';
import { gesehenMerken, merkerEntfernen, merkerLesen } from './meilenstein-merker';
import { IconSnackbarComponent } from '../shared/components/icon-snackbar/icon-snackbar.component';
import { BuehneService, Rang } from '../shared/buehne/buehne.service';

/** Höhe einer Snackbar bis drei Zeilen am Handy, für die Frage, ob sie Kopieren verdeckt. */
export const MELDUNG_HOEHE_PX = 104;

/**
 * Wo eine Meldung steht: unten wie immer, oben, wenn sie unten einen Kopieren-Knopf verdeckte
 * (Bühne, Kopieren bleibt frei). Gilt für die Meldungen, die die Bühne kennt.
 */
export function meldungLage(buehne: BuehneService): MatSnackBarConfig {
  return buehne.lage(MELDUNG_HOEHE_PX) === 'oben' ? { verticalPosition: 'top', panelClass: 'meldung-oben' } : {};
}

/**
 * Eine Meldung als Stimme der Bühne (Einführung A+): jetzt oder gar nicht. Hat gerade eine andere
 * das Wort, entfällt sie (null); sonst geht sie mit dem Schließen der Snackbar von der Bühne.
 * `immer`: eine Bestätigung, die stehen muss (fest); sie hält trotzdem Setzling und Wartende auf.
 */
let meldungen = 0;
let offeneMeldung: string | null = null;

export function meldungAufBuehne<T>(
  buehne: BuehneService,
  id: string,
  rang: Rang,
  oeffnen: (lage: MatSnackBarConfig) => MatSnackBarRef<T>,
  immer = false,
): MatSnackBarRef<T> | null {
  // Je Meldung ein eigener Name: Ersetzt eine Snackbar die vorige, geht nur die vorige von der
  // Bühne. Eine neue Meldung löst die vorige ab (die Rückmeldung geht mit der nächsten Handlung),
  // andere Stimmen nicht; entfällt die neue, bleibt die vorige angemeldet
  const vorige = offeneMeldung ? [offeneMeldung] : [];
  const name = `${id}-${++meldungen}`;
  const art = immer ? { fest: true } : {};
  if (!buehne.frei(name, rang, art, vorige)) {
    return null;
  }
  vorige.forEach((v) => buehne.abmelden(v));
  buehne.melden(name, rang, art);
  offeneMeldung = name;
  const ref = oeffnen(meldungLage(buehne));
  ref.afterDismissed().subscribe(() => {
    buehne.abmelden(name);
    if (offeneMeldung === name) offeneMeldung = null;
  });
  return ref;
}

/** So lange steht der Hinweis, wenn niemand ihn wegtippt; wie die Rückmeldung (#349). */
const ANZEIGEDAUER_MS = 8000;

/**
 * So lange sammelt pruefen() Aufrufe: Ausformulieren speichert einen Beitrag und
 * verknüpft den Einwurf, beides ruft pruefen() auf; daraus wird ein Hinweis.
 */
export const SAMMELN_MS = 300;

/** „Meilenstein erreicht: Erster Einwurf“ oder „2 Meilensteine erreicht“. */
export function meilensteinText(neu: Meilenstein[]): string {
  return neu.length === 1 ? `Meilenstein erreicht: ${neu[0].name}` : `${neu.length} Meilensteine erreicht`;
}

/**
 * Ein kurzer Hinweis direkt nach dem eigenen Tun (Einwerfen, Ausformulieren, einen
 * Kommentar speichern oder einen vorhandenen nehmen) oder beim Anmelden, wenn ein
 * Meilenstein neu erreicht wurde (#351). Nach dem Speichern eines Beitrags nennt ihn
 * die Seite „Gespeichert“ selbst als Zeile (neueErreichte, merken), ohne Snackbar darüber.
 *
 * Was schon angezeigt wurde, merkt sich nur der Browser (meilenstein-merker.ts), und
 * zwar erst, wenn es wirklich angezeigt wurde. Bei jedem Anmelden wird der Eintrag
 * gelöscht (anmeldung); ohne Eintrag gilt alles schon Erreichte still als gesehen:
 * Genannt wird nur, was danach neu dazukommt. Kein
 * Server-Eintrag, keine Mail, kein Push. Kein Countdown, keine Serie, keine
 * Erinnerung; wer auf „Fortschritt“ die Meilensteine öffnet, hat alles gesehen. Ohne eingeschaltete
 * Punkte liefert der Server keine Meilensteine, dann passiert hier nichts.
 *
 * Solange MEILENSTEIN_MERKER aus ist (§ 25 TDDDG in Prüfung), gibt es weder Merker noch
 * Hinweise: neueErreichte liefert nichts, ohne Anfrage und ohne Speicherzugriff, und
 * eine Bestätigung kommt als normale Snackbar.
 */
@Injectable({ providedIn: 'root' })
export class MeilensteinHinweisService implements OnDestroy {
  private anstoesse = new Subject<void>();
  private abo: Subscription;
  /** Meilensteine wurden angezeigt (Snackbar): Das Signal an „Fortschritt“ geht dann aus. */
  readonly angezeigt$ = new Subject<void>();
  /** Eine Bestätigung, die mit einem Meilenstein in eine Snackbar zusammengeht. */
  private bestaetigung: { text: string; aktion: string; dauer: number; icon?: string; lob: boolean } | null = null;
  private readonly buehne = inject(BuehneService);

  constructor(
    private usageTrackingService: UsageTrackingService,
    private authService: AuthService,
    private snackBar: MatSnackBar,
    private router: Router,
    @Inject(MEILENSTEIN_MERKER) private merkerAktiv: boolean,
  ) {
    // Mehrere Anstöße kurz hintereinander ergeben eine Abfrage und einen Hinweis.
    this.abo = this.anstoesse
      .pipe(
        debounceTime(SAMMELN_MS),
        switchMap(() => this.neueErreichte()),
      )
      .subscribe((neu) => {
        const bestaetigung = this.bestaetigung;
        this.bestaetigung = null;
        if (neu.length) {
          const meilenstein = meilensteinText(neu);
          const text = bestaetigung ? `${bestaetigung.text} ${meilenstein}` : meilenstein;
          // Mit einer Bestätigung, die etwas mitteilt, steht die Meldung immer; sonst ist sie
          // eine Rückmeldung der Bühne und kann entfallen: Dann bleibt der Meilenstein ungesehen
          // und kommt beim nächsten Mal
          if (this.zeigen(text, bestaetigung?.icon, !bestaetigung || bestaetigung.lob)) {
            this.merken(neu);
          }
        } else if (bestaetigung) {
          this.oeffnen(bestaetigung.text, bestaetigung.aktion, bestaetigung.dauer, bestaetigung.icon, bestaetigung.lob);
        }
      });
  }

  ngOnDestroy(): void {
    this.abo.unsubscribe();
  }

  /**
   * Die erreichten, noch nicht angezeigten Meilensteine. Gemerkt werden sie erst mit
   * merken(), nachdem sie angezeigt wurden. Ohne Konto oder Speicher eine leere Liste,
   * ohne Anfrage.
   */
  neueErreichte(still = false): Observable<Meilenstein[]> {
    if (!this.merkerAktiv || !merkerLesen(this.authService.getCurrentUserId())) {
      return of([]);
    }
    return this.usageTrackingService.getEigeneMeilensteine(still).pipe(
      map((meilensteine) => {
        const kennung = this.authService.getCurrentUserId();
        const merker = merkerLesen(kennung);
        if (!merker) {
          return [];
        }
        if (!merker.vorhanden) {
          // Erster Abruf in diesem Browser: still anlegen, nichts nennen.
          gesehenMerken(kennung, meilensteine);
          return [];
        }
        return meilensteine.filter((m) => m.erreicht && !merker.gesehen.has(m.kennung));
      }),
    );
  }

  /**
   * Bei jedem Anmelden (auch beim App-Start mit Sitzung, RueckmeldungService): löscht
   * den Merker, damit kein Konto den eines anderen erbt, und legt ihn still neu an.
   * Gilt auch bei ausgeschaltetem Merker als Aufräumen (nur removeItem).
   */
  anmeldung(): Observable<void> {
    merkerEntfernen();
    // Der erste Abruf legt den Merker still an: Genannt wird nur, was danach dazukommt.
    return this.neueErreichte().pipe(map(() => undefined));
  }

  /** Diese Meilensteine als angezeigt merken. */
  merken(meilensteine: Meilenstein[]): void {
    if (!this.merkerAktiv) {
      return;
    }
    gesehenMerken(this.authService.getCurrentUserId(), meilensteine);
    this.angezeigt$.next();
  }

  /** Nach einer gespeicherten Handlung aufrufen; Aufrufe kurz hintereinander zählen einmal. */
  pruefen(): void {
    if (this.merkerAktiv) {
      this.anstoesse.next();
    }
  }

  /**
   * Eine Bestätigung zeigen; ist dabei ein Meilenstein neu, in derselben Snackbar,
   * damit der Hinweis die Bestätigung nicht verdrängt. ``lob``: Sie ist nur ein Lob (der Dank
   * nach einer Stimme) und damit eine Rückmeldung der Bühne, die entfällt, wenn gerade eine
   * andere spricht, etwa der Setzling nach derselben Stimme. Was etwas mitteilt, steht immer.
   */
  bestaetigen(text: string, aktion = 'OK', dauer = 5000, icon?: string, lob = false): void {
    if (!this.merkerAktiv) {
      this.oeffnen(text, aktion, dauer, icon, lob);
      return;
    }
    this.bestaetigung = { text, aktion, dauer, icon, lob };
    this.anstoesse.next();
  }

  /**
   * Ein Hinweis mit „Ansehen“, das zur Seite „Fortschritt“ (Reiter Meilensteine) führt. Er ist
   * eine Rückmeldung der Bühne (``aufBuehne``): Spricht gerade eine andere, entfällt er (false).
   */
  zeigen(text: string, icon?: string, aufBuehne = true): boolean {
    const ref = this.oeffnen(text, 'Ansehen', ANZEIGEDAUER_MS, icon, aufBuehne);
    ref?.onAction().subscribe(() => this.ansehen());
    return !!ref;
  }

  /**
   * Die Snackbar; mit ``icon`` vorn ein dekoratives Symbol, das Screenreader nicht
   * vorlesen (IconSnackbarComponent), sonst die einfache von Material. Immer so, dass sie keinen
   * Kopieren-Knopf verdeckt; mit ``aufBuehne`` nur, wenn sie das Wort bekommt (sonst null).
   */
  private oeffnen(text: string, aktion: string, dauer: number, icon?: string, aufBuehne = false): MatSnackBarRef<unknown> | null {
    const auf = (lage: MatSnackBarConfig): MatSnackBarRef<unknown> =>
      icon
        ? this.snackBar.openFromComponent(IconSnackbarComponent, { ...lage, data: { icon, text, aktion }, duration: dauer })
        : this.snackBar.open(text, aktion, { ...lage, duration: dauer });
    // Auch eine Bestätigung, die immer steht, steht auf der Bühne: Solange sie offen ist, kommt kein
    // Setzling und keine wartende Stimme dazu
    return meldungAufBuehne(this.buehne, 'meldung', 'rueckmeldung', auf, !aufBuehne);
  }

  ansehen(): void {
    this.router.navigateByUrl(`${ROUTES.FORTSCHRITT}?${FORTSCHRITT_TAB_PARAM}=meilensteine`);
  }
}
