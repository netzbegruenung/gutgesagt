import { Injectable, inject } from '@angular/core';
import { ResolveFn, Router } from '@angular/router';
import { Observable, forkJoin, of, throwError } from 'rxjs';
import { catchError, map, switchMap, tap, timeout } from 'rxjs/operators';

import { BeitragAnsicht, ContentService } from '../services/content.service';
import { AussageNetz, NachbarnService, VORRAT_MS } from './netz';
import { netzAdresse } from './netz-stand';

/** Laenger wartet ein Wechsel im Netz nicht; danach laedt die Seite selbst (alter Inhalt steht). */
export const VORAB_HOECHSTENS_MS = 3000;

/**
 * Was der Resolver fuer die neue Seite geholt hat, samt Fehler (eine 404 bleibt eine 404): Die
 * Seite nimmt es einmal heraus, statt neu zu fragen. Fehler cacht sonst niemand, und am Gateway
 * zaehlt jede 404 (docs/ARCHITECTURE.md).
 */
@Injectable({ providedIn: 'root' })
export class VorabAblage {
  private readonly liegt = new Map<string, { bis: number; wert?: BeitragAnsicht; fehler?: unknown }>();

  /** Legt das Ergebnis des Beitrags ab, sobald es da ist; nur die juengste Seite zaehlt. */
  beitrag(id: string, abfrage: Observable<BeitragAnsicht>): Observable<BeitragAnsicht> {
    this.liegt.clear();
    const bis = () => Date.now() + VORRAT_MS;
    return abfrage.pipe(
      tap({
        next: (wert) => this.liegt.set(id, { bis: bis(), wert }),
        error: (fehler) => this.liegt.set(id, { bis: bis(), fehler }),
      }),
    );
  }

  /** Einmal: der abgelegte Beitrag (oder sein Fehler), solange frisch; sonst null. */
  nehmen(id: string): Observable<BeitragAnsicht> | null {
    const da = this.liegt.get(id);
    this.liegt.delete(id);
    if (!da || da.bis < Date.now()) {
      return null;
    }
    return 'fehler' in da ? throwError(() => da.fehler) : of(da.wert!);
  }
}

/**
 * Resolver der Aussage- und Beitragsseite fuer Wechsel zwischen zwei Seiten mit Netz (Klick
 * im Netz, Liste, Weg, Zurueck/Vor): Er holt, was die neue Seite fuer ihr erstes Bild braucht,
 * bevor der Router sie zeigt. So bleibt der alte Inhalt stehen (der Rahmen nimmt ihn zurueck),
 * bis der neue vollstaendig da ist, und die Seite baut sich in einem Schritt um: kein
 * Ladekreis, kein Zusammenfallen der Hoehe, das Netz verrutscht nicht.
 *
 * - Beitrag: Beitrag und Nachbarn gleichzeitig.
 * - Aussage: das Netz der Aussage, danach ihre beste Antwort (deren ID steht erst in der
 *   Antwort des Netzes).
 *
 * Die Seite nimmt beides ohne neue Anfrage: die Nachbarn aus dem Vorrat des NachbarnService,
 * den Beitrag aus der VorabAblage, beides auch als Fehler. Beim Einstieg von einer anderen
 * Seite wartet der Resolver nicht: Dort zeigt die Seite ihren Ladekreis bzw. die mitgebrachte
 * Karte. Fehler und Zeitueberschreitung halten nichts auf.
 */
export const netzVorab: ResolveFn<boolean> = (route) => {
  const router = inject(Router);
  if (!netzAdresse(router.url)) {
    return of(true);
  }
  const id = route.paramMap.get('id') ?? '';
  const nachbarn = inject(NachbarnService);
  const content = inject(ContentService);
  const ablage = inject(VorabAblage);
  const holen: Observable<unknown> =
    route.routeConfig?.path === 'aussage/:id'
      ? nachbarn.vorab({ id, art: 'aussage' }).pipe(
          switchMap((netz) => {
            const beste = (netz as AussageNetz | null)?.antworten?.[0];
            return beste ? ablage.beitrag(beste.id, content.beitragLaden(beste.id)) : of(null);
          }),
        )
      : forkJoin([
          nachbarn.vorab({ id, art: 'beitrag' }).pipe(catchError(() => of(null))),
          ablage.beitrag(id, content.beitragLaden(id)),
        ]);
  return holen.pipe(
    timeout(VORAB_HOECHSTENS_MS),
    map(() => true),
    catchError(() => of(true)),
  );
};
