import * as fs from 'fs';
import * as path from 'path';
import { Page, Route } from '@playwright/test';
import { expect, test } from './fixtures';

/**
 * Dunkelmodus im Produktions-Build: Der Build inlined nur das kritische CSS und laedt das
 * volle Stylesheet nachtraeglich. Bis es da ist, sind auf der einfachen Startseite Grund, Kopf,
 * Suchkarte und untere Leiste schon dunkel (Inline-Style in index.html); der Rest kommt mit dem
 * Stylesheet. Braucht keinen Stack: Die Dateien kommen aus dem Build; ohne Konto, mit Schalter
 * start_einfach, jede andere API-Anfrage bekommt 404. Nur mit E2E_DIST (Pfad zu dist/.../browser nach `ng build`), sonst uebersprungen.
 */
const DIST = process.env['E2E_DIST'] && path.resolve(process.env['E2E_DIST']);
const URSPRUNG = 'http://gutgesagt-build.test';

const TYPEN: Record<string, string> = {
  '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json',
  '.svg': 'image/svg+xml', '.png': 'image/png', '.woff2': 'font/woff2', '.woff': 'font/woff',
  '.ttf': 'font/ttf', '.otf': 'font/otf', '.ico': 'image/x-icon', '.webmanifest': 'application/manifest+json',
};

function ausDemBuild(route: Route): Promise<void> {
  const pfad = decodeURIComponent(new URL(route.request().url()).pathname);
  // Der Build traegt vor /api noch den Platzhalter, den erst der Container ersetzt (replace-env.sh)
  if (pfad.endsWith('/api/user-info')) return route.fulfill({ json: { isAuthenticated: false, userId: null, userName: null, claims: null } });
  if (pfad.endsWith('/api/v1/funktionen')) return route.fulfill({ json: { funktionen: { start_einfach: true } } });
  if (pfad.includes('/api/')) return route.fulfill({ status: 404, body: '' });
  let datei = path.join(DIST!, pfad);
  if (!datei.startsWith(DIST!) || !fs.existsSync(datei) || fs.statSync(datei).isDirectory()) {
    datei = path.join(DIST!, 'index.html'); // Router der App
  }
  return route.fulfill({ body: fs.readFileSync(datei), contentType: TYPEN[path.extname(datei)] ?? 'application/octet-stream' });
}

test.describe('Dunkelmodus ohne Aufblitzen (Produktions-Build)', () => {
  test.skip(!DIST, 'E2E_DIST nicht gesetzt');
  test.use({ baseURL: URSPRUNG, storageState: { cookies: [], origins: [] }, colorScheme: 'dark', serviceWorkers: 'block' });

  /** Die Flaechen, die der Inline-Style schon dunkel macht. */
  const flaechen = (page: Page): Promise<Record<string, string>> =>
    page.evaluate(() => {
      const grund = (auswahl: string): string => getComputedStyle(document.querySelector(auswahl)!).backgroundColor;
      return { body: grund('body'), kopf: grund('.mobile-header'), suchkarte: grund('app-start-einfach .suche'), leiste: grund('.hauptnavigation--leiste') };
    });
  const stylesheetDa = (page: Page): Promise<boolean> =>
    page.evaluate(() => [...document.styleSheets].some((blatt) => /styles-[^/]*\.css$/.test(blatt.href ?? '')));

  test('Grundflaechen dunkel, bis das Stylesheet da ist', async ({ page }) => {
    let freigeben: () => void = () => undefined;
    const freigabe = new Promise<void>((weiter) => (freigeben = weiter));
    await page.route(`${URSPRUNG}/**`, ausDemBuild);
    // Das volle Stylesheet haengt, bis der Test es freigibt
    await page.route(/\/styles-[^/]*\.css$/, async (route) => {
      await freigabe;
      await ausDemBuild(route);
    });

    await page.goto('/search', { waitUntil: 'domcontentloaded' });
    await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
    // Die App rendert ohne das volle Stylesheet
    await expect(page.locator('app-start-einfach .suche')).toBeAttached({ timeout: 15_000 });
    const vorher = await flaechen(page);
    expect(await stylesheetDa(page)).toBe(false);
    expect(vorher).toEqual({
      body: 'rgb(10, 14, 22)', // --bg-main
      kopf: 'rgb(17, 25, 36)', // --flaeche
      suchkarte: 'rgb(14, 27, 41)', // --kopf
      leiste: 'rgb(17, 25, 36)',
    });

    // Nach dem Stylesheet dieselben Flaechen: Inline-Style und Theme sagen dasselbe
    freigeben();
    await expect.poll(() => stylesheetDa(page)).toBe(true);
    expect(await flaechen(page)).toEqual(vorher);
  });
});
