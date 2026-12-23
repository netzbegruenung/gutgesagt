import type { Page, Route } from '@playwright/test';
import { expect, test } from './fixtures';

/**
 * „Fundstück ablegen“ am Handy bei offener Bildschirmtastatur: Das Feld, in das man tippt, bleibt
 * sichtbar, auch wenn nur 415 px bleiben. Ohne Stack: /api ist gemockt, die Tastatur ist ein
 * nachgebauter visualViewport (nur er wird kleiner, wie in Chrome am Android-Handy).
 */
const SICHTBAR = 415;

async function vorbereiten(page: Page): Promise<void> {
  await page.addInitScript(() => {
    const ersatz = Object.assign(new EventTarget(), { hoehe: 0, offsetTop: 0, offsetLeft: 0, scale: 1 });
    Object.defineProperty(ersatz, 'height', { get: () => ersatz.hoehe || window.innerHeight });
    Object.defineProperty(ersatz, 'width', { get: () => window.innerWidth });
    Object.defineProperty(window, 'visualViewport', { get: () => ersatz });
  });
  await page.route('**/api/**', (anfrage: Route) => {
    const pfad = new URL(anfrage.request().url()).pathname;
    if (pfad === '/api/user-info') {
      return anfrage.fulfill({ json: { isAuthenticated: true, userId: 'u', userName: 'Testkonto', claims: {} } });
    }
    if (pfad === '/api/check-session') return anfrage.fulfill({ json: { isAuthenticated: true } });
    if (pfad === '/api/auth/modes') return anfrage.fulfill({ json: { keycloakEnabled: false, managedAuthEnabled: true } });
    if (pfad === '/api/v1/funktionen') return anfrage.fulfill({ json: { funktionen: {} } });
    if (pfad === '/api/v1/art9-einwilligung') {
      return anfrage.fulfill({
        json: {
          eingewilligt: true,
          wortlaut: '2026-11-05',
          eingewilligt_am: '2026-11-05T00:00:00Z',
          widerrufen_am: null,
          aktueller_wortlaut: { kennung: '2026-11-05', text: 'Testwortlaut.' },
        },
      });
    }
    return anfrage.fulfill({ status: 404, json: {} });
  });
}

async function tastatur(page: Page, sichtbar: number): Promise<void> {
  await page.evaluate((hoehe) => {
    const ausschnitt = window.visualViewport as unknown as EventTarget & { hoehe: number };
    ausschnitt.hoehe = hoehe;
    ausschnitt.dispatchEvent(new Event('resize'));
  }, sichtbar);
}

/** Ob oberer und unterer Rand des Elements im sichtbaren Ausschnitt liegen und nichts darüber liegt. */
function unverdeckt(page: Page, selektor: string, sichtbar: number) {
  return page.locator(selektor).evaluate((feld, hoehe) => {
    const r = feld.getBoundingClientRect();
    return [r.top + 3, r.bottom - 3].every(
      (y) => y > 0 && y < hoehe && feld.contains(document.elementFromPoint(r.left + r.width / 2, y)),
    );
  }, sichtbar);
}

test.describe('Ablegen bei offener Tastatur', () => {
  test.beforeEach(async ({ page }) => {
    await vorbereiten(page);
    await page.goto('/einwerfen');
    await page.locator('#einwurf-hinweis').waitFor();
  });

  for (const art of ['gold', 'braun']) {
    test(`Feld mit drei Zeilen sichtbar, flache Kacheln, schlanke Leiste (${art})`, async ({ page, bild }) => {
      await page.locator(`button.art-${art}`).click();
      // Mit Text ist der Knopf aktiv
      await page.locator('#einwurf-hinweis').fill('Ein Hinweis');
      for (const kachel of await page.locator('button.art').all()) {
        await expect.poll(async () => (await kachel.boundingBox())!.height).toBeLessThanOrEqual(56);
        expect((await kachel.boundingBox())!.height).toBeGreaterThanOrEqual(44);
      }

      await page.locator('#einwurf-hinweis').focus();
      await tastatur(page, SICHTBAR);

      await expect.poll(() => unverdeckt(page, '#einwurf-hinweis', SICHTBAR)).toBe(true);
      const zeilen = await page
        .locator('#einwurf-hinweis')
        .evaluate((f) => f.clientHeight / parseFloat(getComputedStyle(f).lineHeight));
      expect(zeilen).toBeGreaterThanOrEqual(3);
      const leiste = page.locator('.einwurf-leiste');
      expect((await leiste.boundingBox())!.height).toBeLessThanOrEqual(104);
      await expect(leiste).toContainText('Dein Text wird CC0 · keine Daten Dritter · Nutzungsbedingungen');
      await expect(leiste.getByRole('link', { name: 'CC0' })).toBeVisible();
      await expect(leiste.getByRole('link', { name: 'Nutzungsbedingungen' })).toBeVisible();
      await expect.poll(() => unverdeckt(page, '.einwerfen-knopf', SICHTBAR)).toBe(true);
      await bild(`ablegen-tastatur-${art}`);

      // Auch das Link-Feld rückt beim Antippen in den freien Bereich
      await page.locator('#einwurf-link').focus();
      await expect.poll(() => unverdeckt(page, '#einwurf-link', SICHTBAR)).toBe(true);
    });
  }

  test('der Knopf bleibt unter dem Finger: Antippen bei offener Tastatur legt ab', async ({ page }) => {
    await page.locator('button.art-gold').click();
    await page.locator('#einwurf-hinweis').fill('Ein Hinweis');
    await page.locator('#einwurf-hinweis').focus();
    await tastatur(page, SICHTBAR);
    await expect.poll(() => unverdeckt(page, '.einwerfen-knopf', SICHTBAR)).toBe(true);
    const gesendet = page.waitForRequest('**/api/v1/rawinput/addRawInput', { timeout: 5000 });
    await page.locator('.einwerfen-knopf').click();
    await gesendet;
  });

  test('ohne Wahl sagt die Leiste, warum „Ablegen“ grau ist; mit Wahl steht dort wieder CC0', async ({ page }) => {
    await page.locator('#einwurf-hinweis').fill('Ein Hinweis');
    await page.locator('#einwurf-hinweis').focus();
    await tastatur(page, SICHTBAR);
    const leiste = page.locator('.einwurf-leiste');
    await expect(leiste).toContainText('Wähl noch Gold oder Mist.');
    await expect(leiste.getByRole('link')).toHaveCount(0);
    await expect(page.locator('.einwerfen-knopf')).toBeDisabled();

    await page.locator('button.art-gold').click();
    await expect(leiste.getByRole('link', { name: 'CC0' })).toHaveCount(1);
    await expect(leiste).not.toContainText('Wähl noch');
    await expect(page.locator('.einwerfen-knopf')).toBeEnabled();
  });

  test('ohne Tastatur klebt wie bisher der ganze Block mit dem vollen Hinweis', async ({ page }) => {
    await page.locator('button.art-gold').click();
    await page.locator('#einwurf-hinweis').focus();
    await tastatur(page, SICHTBAR);
    await expect(page.locator('.einwurf-leiste a')).toHaveCount(2);
    await tastatur(page, 740);
    await expect(page.locator('.einwurf-leiste a')).toHaveCount(0);
    await expect(page.locator('.einwurf-aktionen')).toHaveCSS('position', 'sticky');
    await expect(page.locator('.einwurf-aktionen p.submit-hint')).toBeVisible();
  });
});

test.describe('Formular-Leiste bei offener Tastatur', () => {
  test('„Antwort speichern“ bleibt unter dem Finger und schickt ab', async ({ page }) => {
    await vorbereiten(page);
    await page.goto('/workflow/add-commentary');
    await page.locator('textarea#text').fill('Windräder lohnen sich auch für die Gemeinde, weil Geld vor Ort bleibt.');
    await page.locator('textarea#text').focus();
    await tastatur(page, SICHTBAR);
    await expect.poll(() => unverdeckt(page, '.leiste .submit-btn', SICHTBAR)).toBe(true);
    const gesendet = page.waitForRequest('**/api/v1/commentary/addCommentary', { timeout: 5000 });
    await page.locator('.leiste .submit-btn').tap();
    await gesendet;
  });
});
