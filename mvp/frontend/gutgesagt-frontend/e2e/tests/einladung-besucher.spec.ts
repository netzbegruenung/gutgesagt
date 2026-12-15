import type { Page } from '@playwright/test';
import { farben, kontrast } from './darstellung';
import { expect, test } from './fixtures';

/**
 * Login und Einladung als Besucherin (Persona-Test BDK), ganz ohne Stack: Jede Anfrage an
 * /api beantwortet der Test selbst, also auch gegen `ng serve` ohne Backend
 * (E2E_BASE_URL). Legt nichts an.
 *
 * 1. Von der Login-Seite ohne Aufklappen zu „Einladung einlösen“, Link einfügen, Konto anlegen.
 * 2. Daumen ohne Anmeldung, „Anmelden“ in der Snackbar: Danach zurück auf dieselbe Seite, mit
 *    dem Satz, dass Abstimmen jetzt geht; die Stimme gibt die App nicht von selbst ab.
 */
const BEITRAG = 'e2e-beitrag';

interface Stand {
  angemeldet: boolean;
  stimmen: number;
  einloesen: Array<{ code: string; email: string; vorname?: string; nachname?: string }>;
}

async function ohneStack(page: Page): Promise<Stand> {
  const stand: Stand = { angemeldet: false, stimmen: 0, einloesen: [] };
  await page.route('**/api/**', (anfrage) => {
    const url = new URL(anfrage.request().url());
    const methode = anfrage.request().method();
    const pfad = url.pathname;
    if (pfad === '/api/user-info') {
      return stand.angemeldet
        ? anfrage.fulfill({ json: { isAuthenticated: true, userId: 'e2e-konto', userName: 'Testkonto', claims: {} } })
        : anfrage.fulfill({ json: { isAuthenticated: false, userId: null, userName: null, claims: null } });
    }
    if (pfad === '/api/check-session') {
      // PublicGuard: ohne Sitzung setzt er die Person auf "nicht angemeldet"
      return anfrage.fulfill({ json: { isAuthenticated: stand.angemeldet } });
    }
    if (pfad === '/api/auth/modes') {
      return anfrage.fulfill({ json: { keycloakEnabled: false, managedAuthEnabled: true } });
    }
    if (pfad === '/api/auth/login/managed') {
      stand.angemeldet = true;
      return anfrage.fulfill({ json: { userId: 'e2e-konto', userName: 'Testkonto' } });
    }
    if (pfad === '/api/v1/art9-einwilligung') {
      return anfrage.fulfill({
        json: {
          eingewilligt: true,
          wortlaut: '2026-11-05',
          eingewilligt_am: '2026-11-05T00:00:00Z',
          widerrufen_am: null,
          aktueller_wortlaut: { kennung: '2026-11-05', text: 'Ich willige ein (Testwortlaut).' },
        },
      });
    }
    if (pfad.startsWith('/api/v1/content/beitrag/')) {
      return anfrage.fulfill({
        json: {
          id: BEITRAG,
          content_type: 'commentary',
          title: 'Eine kaputte Heizung darf repariert werden',
          text: 'Niemand muss eine funktionierende Heizung herausreißen.',
          references: [],
          created_at: '2025-09-01T00:00:00Z',
        },
      });
    }
    if (pfad.startsWith('/api/v1/voting/') && methode !== 'GET') {
      stand.stimmen += 1;
      return anfrage.fulfill({ json: {} });
    }
    if (pfad === '/api/v1/einladungen/pruefen') {
      return anfrage.fulfill({ json: { einloesbar: anfrage.request().postDataJSON().code === 'E2eCode_123' } });
    }
    if (pfad === '/api/v1/einladungen/einloesen') {
      stand.einloesen.push(anfrage.request().postDataJSON());
      return anfrage.fulfill({ status: 202, json: { success: true } });
    }
    return anfrage.fulfill({ status: 404, json: {} });
  });
  return stand;
}

// Seit dem Realm-Umzug (Entscheidung 20.11.) führt die Login-Seite direkt zum Einlösen
test('Login-Seite: Einladung einlösen, Link einfügen, Konto anlegen', async ({ page, bild }) => {
  const stand = await ohneStack(page);
  await page.goto('/login');

  const weg = page.locator('.konto-weg');
  await expect(weg).toContainText('Noch kein Konto?');
  await expect(weg).toBeInViewport();
  await bild('login-noch-kein-konto');
  await expect(weg.getByRole('button', { name: 'Ich hätte gern eine Einladung' })).toBeEnabled();
  await weg.getByRole('button', { name: 'Ich habe einen Link oder QR-Code' }).click();
  await expect(page).toHaveURL(/\/einladung$/);
  const feld = page.getByLabel('Link der Einladung');
  await expect(feld).toBeVisible();
  await expect(page.locator('app-einladung')).not.toContainText('gilt nicht');
  await bild('einladung-link-eingeben');

  // Kein Link einer Einladung: Hinweis, keine Anfrage
  await feld.fill('Hallo Welt?');
  await page.getByRole('button', { name: 'Weiter' }).click();
  await expect(page.getByRole('alert')).toContainText('kein Link einer Einladung');

  await feld.fill(`  https://gutgesagt.example/einladung#E2eCode_123 `);
  await page.getByRole('button', { name: 'Weiter' }).click();
  const mail = page.getByLabel('Mail-Adresse');
  await expect(mail).toBeVisible();
  await page.getByLabel('Vorname').fill('Erika');
  await page.getByLabel('Nachname').fill('Muster');
  await mail.fill('neu@example.org');
  await page.getByRole('button', { name: 'Konto anlegen' }).click();
  // Sichtbar als Überschrift, nicht nur in der Live-Region für Screenreader
  await expect(page.getByRole('heading', { name: 'Schau in dein Postfach.' })).toBeVisible();
  // Hell und dunkel, Handy und Desktop lesbar (01.12. im Dunkelmodus gemeldet)
  for (const breite of [360, 1280]) {
    await page.setViewportSize({ width: breite, height: 800 });
    for (const modus of ['light', 'dark'] as const) {
      await page.emulateMedia({ colorScheme: modus });
      const { vorne, hinten } = await farben(page, 'app-einladung h2[data-testid="postfach"]');
      expect(kontrast(vorne, hinten), `${breite} px ${modus}: ${vorne} auf ${hinten}`).toBeGreaterThanOrEqual(4.5);
    }
  }
  await page.setViewportSize({ width: 360, height: 740 });
  await page.emulateMedia({ colorScheme: 'light' });
  expect(stand.einloesen).toEqual([{ code: 'E2eCode_123', email: 'neu@example.org', vorname: 'Erika', nachname: 'Muster' }]);

  // Leere Seite ohne horizontales Scrollen bei 360 px
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(360);
});

test('Anmelden aus der Daumen-Snackbar führt zurück auf die Seite, ohne von selbst abzustimmen', async ({ page, bild }) => {
  const stand = await ohneStack(page);
  await page.goto(`/beitrag/${BEITRAG}?quelle=e2e`);
  const karte = page.locator('app-beitragskarte').first();
  await expect(karte).toBeVisible();

  await karte.getByRole('button', { name: /Hilfreich/ }).first().click();
  const snackbar = page.locator('mat-snack-bar-container');
  await expect(snackbar).toContainText('Bitte melde dich an, um abzustimmen');
  await snackbar.getByRole('button', { name: 'Anmelden' }).click();

  await expect(page).toHaveURL(/\/login\?returnUrl=/);
  const ziel = new URL(page.url()).searchParams.get('returnUrl');
  expect(ziel).toBe(`/beitrag/${BEITRAG}?quelle=e2e&anlass=abstimmen`);
  await bild('login-mit-rueckkehrziel');

  await page.locator('.gutgesagt-button').click();
  await page.locator('input[formControlName="email"]').fill('test@example.org');
  await page.locator('input[formControlName="password"]').fill('geheim');
  await page.locator('button[type="submit"]').click();

  // Zurück auf derselben Seite samt Query, der Anlass ist aus der Adresse verschwunden
  await expect(page).toHaveURL(new RegExp(`/beitrag/${BEITRAG}\\?quelle=e2e$`));
  // Ersetzt „Anmeldung erfolgreich!“ der Direktanmeldung
  await expect(page.locator('mat-snack-bar-container', { hasText: 'Jetzt kannst du abstimmen' })).toBeVisible();
  await expect(page.locator('mat-snack-bar-container', { hasText: 'Anmeldung erfolgreich' })).toHaveCount(0);
  await bild('zurueck-jetzt-abstimmen');
  expect(stand.stimmen).toBe(0);
});
