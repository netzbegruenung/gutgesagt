import { DestroyRef, inject } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { NavigationEnd, Router } from '@angular/router';
import { combineLatest } from 'rxjs';
import { filter, map } from 'rxjs/operators';
import { AuthService } from '../auth/auth.service';
import { ohneEinwilligungsUmleitung } from '../services/art9-einwilligung.service';
import { ProbeService, UEBERNEHMEN_PFAD } from './probe.service';

/**
 * Angemeldet mit Proben im Tab (Rückkehr von der Anmeldung, auch über Keycloak: der
 * sessionStorage bleibt im selben Tab): auf die Übernahme, egal wohin die Anmeldung
 * zurückführt. Nicht von der Einwilligung, den Seiten, die sie verlinkt, und der Anmeldung
 * aus: Die Einwilligungen kommen zuerst (Jura Bedingung 5). Ohne Proben endet die Probe still.
 * Nur einmal je Anmeldung: Wer von der Übernahme weggeht, wird nicht zurückgeholt (kein Druck);
 * die Proben bleiben bis zum Abmelden oder Schließen des Tabs, das Band steht nicht mehr.
 */
export function probeNachAnmeldung(destroyRef: DestroyRef): void {
  const router = inject(Router);
  const auth = inject(AuthService);
  const probe = inject(ProbeService);
  const adresse$ = router.events.pipe(
    filter((e): e is NavigationEnd => e instanceof NavigationEnd),
    map((e) => e.urlAfterRedirects),
  );
  let umgeleitet = false;
  combineLatest([adresse$, auth.userInfo$])
    .pipe(takeUntilDestroyed(destroyRef))
    .subscribe(([adresse, info]) => {
      if (!info?.isAuthenticated) {
        umgeleitet = false;
        return;
      }
      if (umgeleitet || !probe.aktiv()) return;
      if (probe.proben().length === 0) {
        probe.verwerfen();
        return;
      }
      if (ohneEinwilligungsUmleitung(adresse)) return;
      umgeleitet = true;
      if (adresse.split(/[?#]/)[0] !== UEBERNEHMEN_PFAD) router.navigateByUrl(UEBERNEHMEN_PFAD);
    });
}
