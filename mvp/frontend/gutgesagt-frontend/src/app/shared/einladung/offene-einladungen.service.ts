import { DestroyRef, Injectable, inject } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { HttpClient } from '@angular/common/http';
import { NavigationEnd, Router } from '@angular/router';
import { Observable, combineLatest, fromEvent, merge, of } from 'rxjs';
import { catchError, delay, exhaustMap, filter, map, shareReplay, switchMap, tap } from 'rxjs/operators';
import { environment } from '../../../environments/environment';
import { AuthService } from '../../auth/auth.service';
import {
  Art9EinwilligungService,
  ohneEinwilligungsUmleitung,
  zurEinwilligungUmleiten,
} from '../../services/art9-einwilligung.service';
import { stillerKontext } from '../selbst-nachladen';
import { EINLADUNG_PFAD } from './einladung-weg';
import { TeamBeimPruefen } from './team-einladung';

/** Eine noch nicht beantwortete Team-Einladung am Konto (GLOSSARY „Offene Team-Einladung“). */
export interface OffeneEinladung {
  code: string;
  team: TeamBeimPruefen;
}

/**
 * Seiten, von denen die App zusätzlich zu den Rechtsseiten, der Anmeldung, der Einwilligung und
 * der Einladung nicht wegführt, weil man sie für einen Zweck aufruft, der sonst verloren ginge:
 * der Abmeldelink der Update-Mail (Token), das Geteilte aus dem Teilen-Menü (wird beim Öffnen
 * des Formulars verbraucht) und die Übernahme der Proben nach der Anmeldung.
 */
const NICHT_WEGFUEHREN = ['/update-mail/abbestellen', '/teilen', '/einwerfen', '/probieren/uebernehmen'];

function pfadVon(url: string): string {
  return url.split(/[?#]/)[0];
}

function bleibtHier(url: string): boolean {
  const pfad = pfadVon(url);
  return (
    ohneEinwilligungsUmleitung(url) || NICHT_WEGFUEHREN.some((seite) => pfad === seite || pfad.startsWith(`${seite}/`))
  );
}

/** Ob das Ereignis aus einem Eingabefeld kommt. */
function ausEingabefeld(ereignis: Event): boolean {
  const ziel = ereignis.target as HTMLElement | null;
  return !!ziel?.matches?.('input, textarea, select, [contenteditable]:not([contenteditable="false"])');
}

/**
 * Die offenen Team-Einladungen der angemeldeten Person, nur im Arbeitsspeicher gehalten. Gibt es
 * welche, führt die App einmal je Seitenaufruf auf die Seite der Einladung, die nacheinander
 * „Ins Team?“ fragt und vor jeder Frage die Liste frisch holt. Nicht von den Rechtsseiten, der
 * Anmeldung, der Einwilligung, der Einladung oder NICHT_WEGFUEHREN aus, erst nach den
 * Einwilligungen und nicht von einer Seite, auf der schon getippt wurde (dann beim nächsten
 * Seitenwechsel). Ein gescheiterter Abruf zählt als „nichts offen“ und hält niemanden auf.
 */
@Injectable({ providedIn: 'root' })
export class OffeneEinladungenService {
  private readonly url = `${environment.baseUrl}/api/v1/teams/offene-einladungen`;
  private readonly http = inject(HttpClient);
  private readonly router = inject(Router);
  private readonly auth = inject(AuthService);
  private readonly art9 = inject(Art9EinwilligungService);

  private liste: OffeneEinladung[] | null = null;
  private abruf: Observable<OffeneEinladung[]> | null = null;
  private kennung: string | null = null;
  /** Zählt die Kontowechsel: Eine Antwort für das frühere Konto wird verworfen. */
  private konto = 0;
  /** Pfad, auf dem zuletzt in ein Feld getippt wurde. */
  private getipptAuf: string | null = null;
  /** In diesem Seitenaufruf schon gefragt (oder nichts offen): Die App führt nicht (mehr) hin. */
  private gefragt = false;
  /** Wo die Person war, als die App sie zur Frage führte. */
  private ziel: string | null = null;

  /** Die noch offenen, soweit schon geholt. */
  anstehend(): OffeneEinladung[] {
    return this.liste ?? [];
  }

  /** Die offenen Einladungen; der Server wird nur gefragt, wenn noch keine Liste da ist. */
  laden(): Observable<OffeneEinladung[]> {
    if (this.liste) {
      return of(this.liste);
    }
    if (!this.abruf) {
      const konto = this.konto;
      this.abruf = this.http
        .get<{ einladungen?: OffeneEinladung[] }>(this.url, { context: stillerKontext() })
        .pipe(
          map((antwort) => antwort?.einladungen ?? []),
          catchError(() => of<OffeneEinladung[]>([])),
          filter(() => konto === this.konto),
          tap((liste) => (this.liste = liste)),
          shareReplay(1),
        );
    }
    return this.abruf;
  }

  /** Frisch vom Server, vor jeder Frage: Ein Team kann inzwischen umbenannt oder abgeschaltet sein. */
  neuLaden(): Observable<OffeneEinladung[]> {
    this.liste = null;
    this.abruf = null;
    return this.laden();
  }

  /** Eine Frage steht auf dem Bildschirm. */
  gezeigt(): void {
    this.gefragt = true;
  }

  /** Beantwortet oder hinfällig. */
  erledigt(code: string): void {
    this.liste = this.anstehend().filter((o) => o.code !== code);
  }

  /**
   * „Nein“: Der Vermerk am Konto geht, sonst wird nichts gespeichert. Auch ohne Vermerk ein
   * Erfolg. Der Code geht im Rumpf, nie im Pfad. Ein Fehler erreicht den Aufrufer: Dann ist
   * nichts erledigt.
   */
  ablehnen(code: string): Observable<unknown> {
    return this.http
      .post(`${this.url}/ablehnen`, { code }, { context: stillerKontext() })
      .pipe(tap(() => this.erledigt(code)));
  }

  /** Das Ziel, zu dem es nach den Fragen geht; nur einmal. */
  zielNehmen(): string | null {
    const ziel = this.ziel;
    this.ziel = null;
    return ziel;
  }

  /** Im Konstruktor der App: angemeldet nach offenen Einladungen fragen und hinführen. */
  starten(destroyRef: DestroyRef): void {
    merge(
      fromEvent(document, 'input', { capture: true }),
      fromEvent(document, 'keydown', { capture: true }),
    )
      .pipe(filter(ausEingabefeld), takeUntilDestroyed(destroyRef))
      .subscribe(() => (this.getipptAuf = pfadVon(this.router.url)));
    const adresse$ = this.router.events.pipe(
      filter((e): e is NavigationEnd => e instanceof NavigationEnd),
      map((e) => e.urlAfterRedirects),
    );
    combineLatest([adresse$, this.auth.userInfo$])
      .pipe(
        filter(([adresse, info]) => {
          if (!info?.isAuthenticated) {
            return false;
          }
          if (this.kennung !== null && this.kennung !== info.userId) {
            // Ein anderes Konto im selben Tab
            this.konto += 1;
            this.liste = null;
            this.abruf = null;
            this.ziel = null;
            this.gefragt = false;
          }
          this.kennung = info.userId ?? null;
          return !this.gefragt && !bleibtHier(adresse);
        }),
        exhaustMap(() =>
          this.laden().pipe(
            switchMap((liste) => {
              if (!liste.length) {
                return of(liste);
              }
              // Erst die Einwilligungen; steht dort noch etwas aus, bei der nächsten Seite
              return this.art9.stand().pipe(
                map((stand) => (zurEinwilligungUmleiten(stand) ? null : liste)),
                catchError(() => of(null)),
              );
            }),
          ),
        ),
        // Aus dem Zwischenspeicher käme die Antwort noch während der Navigation
        delay(0),
        takeUntilDestroyed(destroyRef),
      )
      .subscribe((liste) => {
        if (!liste) {
          return;
        }
        if (!liste.length) {
          this.gefragt = true;
          return;
        }
        // Läuft gerade eine Navigation, entscheidet deren Ende.
        if (this.gefragt || this.router.getCurrentNavigation() || bleibtHier(this.router.url)) {
          return;
        }
        // Getipptes nicht wegreißen: Die Frage kommt beim nächsten Seitenwechsel
        if (pfadVon(this.router.url) === this.getipptAuf) {
          return;
        }
        this.gefragt = true;
        this.ziel = this.router.url;
        void this.router.navigateByUrl(EINLADUNG_PFAD);
      });
  }
}
