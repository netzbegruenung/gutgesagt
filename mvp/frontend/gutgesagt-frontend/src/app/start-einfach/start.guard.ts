import { inject } from '@angular/core';
import { CanActivateFn } from '@angular/router';
import { of } from 'rxjs';
import { catchError, map, timeout } from 'rxjs/operators';

import { PublicGuard } from '../auth/public.guard';
import { FUNKTIONEN_FRISCH_WARTEN_MS, FunktionenService } from '../services/funktionen.service';
import { START_EINFACH } from './weg.service';

/**
 * Für /search: Die Seite wartet nicht auf die Sitzungsprüfung (wie `sitzungNebenher`), nur beim
 * ersten Öffnen auf den Schalterstand, den die App ohnehin gerade holt. Sonst stünde kurz die alte
 * Startseite da. Der Programmteil der Seite lädt in dieser Zeit schon. Steht der Schalter als an
 * fest, geht es sofort weiter, also bei jeder Rückkehr.
 */
export const startGuard: CanActivateFn = () => {
  inject(PublicGuard).nebenherPruefen();
  void import('../search-view/search-view.component').catch(() => undefined); // Einen Fehler meldet der Router
  const funktionen = inject(FunktionenService);
  if (funktionen.an(START_EINFACH)()) {
    return true;
  }
  return funktionen.stand$(START_EINFACH).pipe(
    timeout(FUNKTIONEN_FRISCH_WARTEN_MS),
    catchError(() => of(null)),
    map(() => true),
  );
};
