import { expect, test as setup } from '@playwright/test';
import { KONTO, SITZUNG } from './konto';

/**
 * Einmal anmelden (Direktanmeldung, docs/DEV-SETUP.md) und die Sitzung fuer alle
 * Tests speichern. Ueber den Ursprung der App (nginx bzw. ng-serve-Proxy leitet /api weiter),
 * damit das Sitzungs-Cookie dort gilt.
 */
setup('anmelden', async ({ page }) => {
  await page.goto('/search');
  const antwort = await page.request.post('/api/auth/login/managed', {
    data: { email: KONTO.email, password: KONTO.passwort },
  });
  expect(antwort.status()).toBe(200);
  const sitzung = await page.request.get('/api/check-session');
  expect(sitzung.status()).toBe(200);
  expect((await sitzung.json()).isAuthenticated).toBe(true);
  // Ohne Art.-9-Einwilligung fuehrt die App auf /einwilligung und sperrt Beitragen und
  // Bewerten (#489). Das Testkonto willigt einmal in den aktuellen Wortlaut ein.
  const stand = await page.request.get('/api/v1/art9-einwilligung');
  expect(stand.status()).toBe(200);
  const { aktueller_wortlaut, nutzungsbedingungen } = await stand.json();
  // Vorher die Nutzungsbedingungen, auf derselben Seite gefragt; ohne sie sperrt das Backend ebenso.
  expect(
    (await page.request.post('/api/v1/nutzungsbedingungen', { data: { stand: nutzungsbedingungen.aktueller_stand.kennung } })).status(),
  ).toBe(204);
  expect(
    (await page.request.post('/api/v1/art9-einwilligung', { data: { wortlaut: aktueller_wortlaut.kennung } })).status(),
  ).toBe(204);
  // Die Rundgänge, die beim ersten Öffnen ihres Bereichs von selbst starten (07.12.2026), legten
  // sich sonst über die übrigen Tests; rundgang-angemeldet.spec.ts startet sie über den Startlink.
  await page.evaluate((schluessel) => schluessel.forEach((s) => localStorage.setItem(s, '1')), [
    'gutgesagt-mitmachen-angeboten',
    'gutgesagt-rundgang-fangkorb-gesehen',
    'gutgesagt-rundgang-fortschritt-gesehen',
    'gutgesagt-rundgang-moderation-gesehen',
  ]);
  await page.context().storageState({ path: SITZUNG });
});
