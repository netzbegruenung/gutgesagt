import { DestroyRef, Injectable, inject } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { HttpClient } from '@angular/common/http';
import { NavigationEnd, Router } from '@angular/router';
import { Observable, combineLatest, of } from 'rxjs';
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
 * Die offenen Team-Einladungen der angemeldeten Person, einmal je Seitenaufruf geholt und nur
 * im Arbeitsspeicher gehalten. Gibt es welche, führt die App auf die Seite der Einladung, die
 * nacheinander „Ins Team?“ fragt: nicht von den Rechtsseiten, der Anmeldung, der Einwilligung
 * oder der Einladung aus, und erst nach den Einwilligungen. Ein gescheiterter Abruf zählt als
 * „nichts offen“ und hält niemanden auf.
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
  /** In diesem Seitenaufruf schon gefragt (oder nichts offen): Die App führt nicht (mehr) hin. */
  private gefragt = false;
  /** Wo die Person war, als die App sie zur Frage führte. */
  private ziel: string | null = null;

  /** Die noch offenen, soweit schon geholt. */
  anstehend(): OffeneEinladung[] {
    return this.liste ?? [];
  }

  /** Die offenen Einladungen; der Server wird je Seitenaufruf nur einmal gefragt. */
  laden(): Observable<OffeneEinladung[]> {
    if (this.liste) {
      return of(this.liste);
    }
    this.abruf ??= this.http
      .get<{ einladungen?: OffeneEinladung[] }>(this.url, { context: stillerKontext() })
      .pipe(
        map((antwort) => antwort?.einladungen ?? []),
        catchError(() => of<OffeneEinladung[]>([])),
        tap((liste) => (this.liste = liste)),
        shareReplay(1),
      );
    return this.abruf;
  }

  /** Noch einmal holen, etwa weil sich der Wortlaut geändert hat. */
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

  /** „Nein“: Der Vermerk am Konto geht, sonst wird nichts gespeichert. */
  ablehnen(code: string): Observable<unknown> {
    return this.http.delete(`${this.url}/${encodeURIComponent(code)}`, { context: stillerKontext() }).pipe(
      // Scheitert das Löschen, geht es trotzdem weiter; der Eintrag läuft sonst von selbst ab.
      catchError(() => of(null)),
      tap(() => this.erledigt(code)),
    );
  }

  /** Das Ziel, zu dem es nach den Fragen geht; nur einmal. */
  zielNehmen(): string | null {
    const ziel = this.ziel;
    this.ziel = null;
    return ziel;
  }

  /** Im Konstruktor der App: angemeldet nach offenen Einladungen fragen und hinführen. */
  starten(destroyRef: DestroyRef): void {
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
            this.liste = null;
            this.abruf = null;
            this.gefragt = false;
          }
          this.kennung = info.userId ?? null;
          return !this.gefragt && !ohneEinwilligungsUmleitung(adresse);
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
        if (this.gefragt || this.router.getCurrentNavigation() || ohneEinwilligungsUmleitung(this.router.url)) {
          return;
        }
        this.gefragt = true;
        this.ziel = this.router.url;
        void this.router.navigateByUrl(EINLADUNG_PFAD);
      });
  }
}
