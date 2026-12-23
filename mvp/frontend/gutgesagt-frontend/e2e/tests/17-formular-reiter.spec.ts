import type { Page, Route } from '@playwright/test';
import { expect, test } from './fixtures';

/**
 * Reiter im Beitragsformular (Glossar „Formular-Reiter“, „Typ-Vorschlag“; Schalter
 * formular_reiter), 360 und 1280 px. Ohne Stack: Jede Anfrage beantwortet der Test, also auch
 * gegen `ng serve` ohne Backend (E2E_BASE_URL). Legt nichts an.
 */
const ID = '11111111-1111-4111-8111-111111111111';
const SATZ = 'Wärmepumpen heizen auch im Altbau günstig';
const FUND = {
  id: ID,
  content: 'Im Altbau bringt eine Wärmepumpe nichts, sagt mein Nachbar.',
  url: null as string | null,
  image_url: null,
  submitted_by: null,
  submitted_by_name: null,
  ist_eigener_einwurf: true,
  source_channel: 'web',
  status: 'in_progress',
  created_at: '2026-12-22T10:00:00Z',
  own_draft: SATZ,
  drafts: [{ id: 's-1', user_id: null, ist_eigener_satz: true, sentence: SATZ, updated_at: '2026-12-22T11:00:00Z' }],
  links: [],
  themen: [{ schluessel: 'energie', name: 'Energie' }],
  art: 'gold',
};

async function ohneStack(page: Page, an: boolean, url: string | null = null): Promise<void> {
  const fund = { ...FUND, url };
  const antworten: Record<string, unknown> = {
    '/api/user-info': { isAuthenticated: true, userId: 'kim', userName: 'Kim', claims: {} },
    '/api/check-session': { isAuthenticated: true },
    '/api/auth/modes': { keycloakEnabled: false, managedAuthEnabled: true },
    '/api/v1/funktionen': { funktionen: { formular_reiter: an } },
    '/api/v1/art9-einwilligung': {
      eingewilligt: true,
      wortlaut: '2026-11-05',
      eingewilligt_am: '2026-11-05T00:00:00Z',
      widerrufen_am: null,
      aktueller_wortlaut: { kennung: '2026-11-05', text: 'Ich willige ein (Testwortlaut).' },
    },
    '/api/v1/statement/themen': { themen: [{ schluessel: 'energie', name: 'Energie' }, { schluessel: 'verkehr', name: 'Verkehr' }] },
    [`/api/v1/rawinput/${ID}`]: fund,
    [`/api/v1/rawinput/${ID}/satz`]: { raw_input_id: ID, sentence: SATZ, updated_at: '2026-12-22T11:00:00Z' },
  };
  await page.route(/\/(api|content|recent|getMetrics|report|reports)(\/|\?|$)/, (anfrage: Route) => {
    const pfad = new URL(anfrage.request().url()).pathname;
    return pfad in antworten ? anfrage.fulfill({ json: antworten[pfad] }) : anfrage.fulfill({ status: 404, json: {} });
  });
}

const reiter = (page: Page, name: string) => page.getByRole('tab', { name, exact: true });

for (const breite of [360, 1280]) {
  test.describe(`Formular-Reiter bei ${breite} px`, () => {
    test.use({ viewport: { width: breite, height: 800 } });

    test('Satz → Formular mit Reitern, Geschriebenes bleibt, Zurück führt zum Satz', async ({ page, bild }) => {
      await ohneStack(page, true);
      await page.goto(`/destillieren/${ID}`);
      await page.locator('.weiter').click();

      await page.waitForURL(/\/workflow\/add-commentary\?/);
      await expect(page.getByRole('tablist', { name: 'Was wird daraus?' })).toBeVisible();
      await expect(reiter(page, 'Antwort')).toHaveAttribute('aria-selected', 'true');
      await expect(page.locator('textarea#title')).toHaveValue(SATZ);
      await page.locator('textarea#text').fill('Auch ungedämmt reicht oft ein größerer Heizkörper.');
      await bild(`171-reiter-antwort-${breite}`);

      await reiter(page, 'Antwort').focus();
      await page.keyboard.press('ArrowRight');
      await page.waitForURL(/\/workflow\/add-generictext\?/);
      await expect(reiter(page, 'Hintergrund')).toBeFocused();
      await expect(page.locator('textarea#text')).toHaveValue('Auch ungedämmt reicht oft ein größerer Heizkörper.');

      await reiter(page, 'Post').click();
      await page.waitForURL(/\/workflow\/add-post\?/);
      await expect(page.locator('textarea#title')).toHaveValue(SATZ);
      await bild(`172-reiter-post-${breite}`);
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), 'kein Querscrollen').toBe(true);

      // Die Reiter stehen nicht im Verlauf: ein Schritt zurück bis zum Satz.
      await page.goBack();
      await page.waitForURL(new RegExp(`/destillieren/${ID}`));
      await expect(page.locator('#satz')).toHaveValue(SATZ);
    });

    test('alter Link auf die Typwahl landet im vorgeschlagenen Reiter', async ({ page }) => {
      await ohneStack(page, true, 'https://example.org/artikel');
      await page.goto('/impressum');
      await page.goto(`/destillieren/${ID}?schritt=typwahl`);

      await page.waitForURL(/\/workflow\/add-generictext\?/);
      await expect(reiter(page, 'Hintergrund')).toHaveAttribute('aria-selected', 'true');
      await page.goBack();
      await expect(page).toHaveURL(/\/impressum/);
    });

    test('Schalter aus: die Typwahl wie bisher, Formular ohne Reiter', async ({ page }) => {
      await ohneStack(page, false, 'https://example.org/artikel');
      await page.goto(`/destillieren/${ID}`);
      await page.locator('.weiter').click();

      await expect(page.locator('section.typwahl')).toBeVisible();
      await page.locator('.formular-oeffnen').click();
      await page.waitForURL(/\/workflow\/add-commentary\?/);
      await expect(page.locator('textarea#title')).toHaveValue(SATZ);
      await expect(page.getByRole('tablist', { name: 'Was wird daraus?' })).toHaveCount(0);
    });
  });
}
