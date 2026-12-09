import { HttpClient } from '@angular/common/http';
import { inject } from '@angular/core';
import { CanActivateFn, Router } from '@angular/router';
import { combineLatest } from 'rxjs';
import { map } from 'rxjs/operators';
import { AuthService } from '../auth/auth.service';
import { sitzungPruefen } from '../auth/sitzung';
import { FunktionenService } from '../services/funktionen.service';
import { ProbeService, UEBERNEHMEN_PFAD } from './probe.service';

/**
 * /probieren nur mit wirksamem Schalter `probiermodus` und ohne Anmeldung. Angemeldete mit
 * Proben im Tab gehen zur Übernahme, ohne Proben auf den Start. Ist der Schalter aus, endet
 * eine liegengebliebene Probe gleich (der Schlüssel geht).
 */
export const probierenGuard: CanActivateFn = () => {
  const router = inject(Router);
  const auth = inject(AuthService);
  const probe = inject(ProbeService);
  return combineLatest([sitzungPruefen(inject(HttpClient)), inject(FunktionenService).frisch('probiermodus')]).pipe(
    map(([angemeldet, an]) => {
      if (angemeldet) {
        auth.fetchUserInfo().subscribe();
        return router.parseUrl(probe.proben().length ? UEBERNEHMEN_PFAD : '/search');
      }
      auth.setUserInfo({ isAuthenticated: false, userId: null, userName: null, claims: null });
      if (!an) {
        probe.verwerfen();
        return router.parseUrl('/search');
      }
      return true;
    }),
  );
};
