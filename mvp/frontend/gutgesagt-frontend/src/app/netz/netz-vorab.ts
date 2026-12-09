import { inject } from '@angular/core';
import { ResolveFn, Router } from '@angular/router';
import { Observable, forkJoin, of } from 'rxjs';
import { catchError, map, switchMap, timeout } from 'rxjs/operators';

import { ContentService } from '../services/content.service';
import { AussageNetz, NachbarnService } from './netz';
import { netzAdresse } from './netz-stand';

/** Laenger wartet ein Wechsel im Netz nicht; danach laedt die Seite selbst (alter Inhalt steht). */
export const VORAB_HOECHSTENS_MS = 3000;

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
 * Die Seite nimmt beides ohne Warten: die Nachbarn aus dem Vorrat des NachbarnService, den
 * Beitrag aus dem Cache (cache.interceptor.ts). Beim Einstieg von einer anderen Seite wartet
 * der Resolver nicht: Dort zeigt die Seite ihren Ladekreis bzw. die mitgebrachte Karte.
 * Fehler und Zeitueberschreitung halten nichts auf; die Seite fragt dann selbst.
 */
export const netzVorab: ResolveFn<boolean> = (route) => {
  const router = inject(Router);
  if (!netzAdresse(router.url)) {
    return of(true);
  }
  const id = route.paramMap.get('id') ?? '';
  const nachbarn = inject(NachbarnService);
  const content = inject(ContentService);
  const holen: Observable<unknown> =
    route.routeConfig?.path === 'aussage/:id'
      ? nachbarn.vorab({ id, art: 'aussage' }).pipe(
          switchMap((netz) => {
            const beste = (netz as AussageNetz | null)?.antworten?.[0];
            return beste ? content.beitragLaden(beste.id) : of(null);
          }),
        )
      : forkJoin([nachbarn.vorab({ id, art: 'beitrag' }), content.beitragLaden(id)]);
  return holen.pipe(
    timeout(VORAB_HOECHSTENS_MS),
    map(() => true),
    catchError(() => of(true)),
  );
};
