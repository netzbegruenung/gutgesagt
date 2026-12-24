import { Locator, Page } from '@playwright/test';
import { expect, test } from './fixtures';

/**
 * Teilen (B7): "Teilen" im ⋮-Menue der Karte, auch auf der Beitragsseite am Handy; dazu, dass
 * "Kopieren" daneben ganz lesbar bleibt (320 bis 390 px, auch mit groesserer Schrift). Alle Anfragen an /api sind gemockt (route.fulfill), es braucht nur ein
 * ng serve (E2E_BASE_URL); der Dev-Stack wird nicht gefragt, nichts wird angelegt.
 *
 * Mobil (390 px) ersetzt ein Init-Skript navigator.share und merkt sich die Aufrufe;
 * am Desktop (1280 px) gibt es kein navigator.share, dann liegt der Link in der
 * Zwischenablage und die Snackbar sagt es.
 */
const ERKANNT = { id: '22222222-2222-4333-8444-555555555555', text: 'Windräder töten die Vögel!' };
const SUCHE = 'Windräder töten Vögel';
const KOMMENTAR_ID = '33333333-2222-4333-8444-555555555555';

const KOMMENTAR = {
  id: KOMMENTAR_ID,
  content_type: 'commentary',
  title: 'Windräder kosten weniger Vögel als Glasfassaden',
  text: 'An Glasscheiben sterben in Deutschland jedes Jahr über 100 Millionen Vögel, an Windrädern ein Bruchteil davon.',
  created: '2026-11-01T10:00:00Z',
  status: 'visible',
  references: [],
  references_count: 0,
  usage_count: 12,
  // Stimmzaehler sichtbar: die breiteste Kartenleiste (Review zu #675)
  guete: null,
  stimmen_hilfreich: 12,
  stimmen_nicht_hilfreich: 3,
};

/** Ein Bild: der Kopieren-Knopf heisst hier "Bildunterschrift kopieren", der laengste. */
const BILD = {
  ...KOMMENTAR,
  id: '44444444-2222-4333-8444-555555555555',
  content_type: 'image',
  title: 'Vogelschlag an Glas und Windrad im Vergleich',
  text: 'Vogelschlag im Vergleich',
  image_url: '/marke/icon-512.png',
};

const ANTWORT = {
  query_was_newly_added_as_statement: false,
  statement_id: '11111111-2222-4333-8444-555555555555',
  statement_text: SUCHE,
  commentary_search_results_count: 1,
  commentary_search_results: [
    {
      score: 0.95,
      statement_id: ERKANNT.id,
      statement_text: ERKANNT.text,
      statement_similarity_score: 0.9,
      reply_relevance: 0.8,
      themen: [],
      commentary_result: KOMMENTAR,
    },
  ],
  generictext_search_results_count: 0,
  generictext_search_results: [],
  image_search_results_count: 1,
  image_search_results: [
    {
      score: 0.8,
      statement_id: ERKANNT.id,
      statement_text: ERKANNT.text,
      statement_similarity_score: 0.9,
      reply_relevance: 0.8,
      themen: [],
      image_result: BILD,
    },
  ],
  post_search_results_count: 0,
  post_search_results: [],
};

/** Mockt jede Anfrage an /api; liefert die Zahl der Nutzungs-Meldungen (POST …/usage). */
async function mocken(page: Page): Promise<{ nutzungen: () => number }> {
  let nutzungen = 0;
  await page.route('**/api/**', (r) => {
    const url = r.request().url();
    if (url.includes('/search/searchByText')) return r.fulfill({ json: ANTWORT });
    if (url.includes('/statement/aehnliche')) return r.fulfill({ json: { results: [] } });
    if (url.includes(`/content/beitrag/${KOMMENTAR_ID}`)) {
      return r.fulfill({ json: { ...KOMMENTAR, aussage: ERKANNT, weitere_antworten: [] } });
    }
    if (r.request().method() === 'POST' && /\/usage\/content\/[^/]+\/usage/.test(url)) {
      nutzungen++;
      return r.fulfill({ json: { success: true, message: 'ok', usage_count: 13 } });
    }
    return r.fulfill({ status: 404, json: {} });
  });
  return { nutzungen: () => nutzungen };
}

/** Ein navigator.share, das sich die Aufrufe merkt; mit abbrechen=true wie "Menue geschlossen". */
async function teilenMenue(page: Page, abbrechen = false): Promise<void> {
  await page.addInitScript((abbruch) => {
    const w = window as unknown as { geteilt: ShareData[] };
    w.geteilt = [];
    Object.defineProperty(navigator, 'share', {
      configurable: true,
      value: (daten: ShareData) => {
        w.geteilt.push(daten);
        return abbruch ? Promise.reject(new DOMException('abgebrochen', 'AbortError')) : Promise.resolve();
      },
    });
    Object.defineProperty(navigator, 'canShare', { configurable: true, value: () => true });
  }, abbrechen);
}

async function ohneTeilenMenue(page: Page): Promise<void> {
  await page.addInitScript(() => {
    Object.defineProperty(navigator, 'share', { configurable: true, value: undefined });
  });
}

/** An der Karte steht Teilen im ⋮-Menue (23.12.2026). */
async function karteTeilen(page: Page, karte: Locator): Promise<void> {
  await karte.locator('.menue-knopf').click();
  await page.locator('.mat-mdc-menu-panel .teilen-eintrag').click();
}

const geteilt = (page: Page) => page.evaluate(() => (window as unknown as { geteilt: ShareData[] }).geteilt);

async function sucheOeffnen(page: Page): Promise<void> {
  await page.goto(`/result?searchQuery=${encodeURIComponent(SUCHE)}`);
  await expect(page.locator('.erkannt-aussage')).toHaveText(`„${ERKANNT.text}“`, { timeout: 45_000 });
}

test.describe('Teilen mobil 390 px', () => {
  test.use({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, deviceScaleFactor: 2 });

  test('Karte ueber das Teilen-Menue', async ({ page, bild }) => {
    const { nutzungen } = await mocken(page);
    await teilenMenue(page);
    await sucheOeffnen(page);

    const karte = page.locator('app-beitragskarte').first();
    await expect(karte.locator('.teilen-knopf')).toHaveCount(0);
    expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(0);
    await bild('teilen-390-ergebnis');
    await karte.scrollIntoViewIfNeeded();
    await bild('teilen-390-karte');

    await karteTeilen(page, karte);
    await expect.poll(() => geteilt(page)).toHaveLength(1);
    const [karteGeteilt] = await geteilt(page);
    expect(karteGeteilt.url).toMatch(new RegExp(`/beitrag/${KOMMENTAR_ID}$`));
    expect(karteGeteilt.text).toBe(KOMMENTAR.text);
    await expect.poll(nutzungen).toBe(1);
  });

  test('Abbruch im Teilen-Menue bleibt still', async ({ page }) => {
    const { nutzungen } = await mocken(page);
    await teilenMenue(page, true);
    await sucheOeffnen(page);

    await karteTeilen(page, page.locator('app-beitragskarte').first());
    await expect.poll(() => geteilt(page)).toHaveLength(1);
    await page.waitForTimeout(500);
    await expect(page.locator('mat-snack-bar-container')).toHaveCount(0);
    expect(nutzungen()).toBe(0);
  });

  test('Beitragsseite: Teilen im ⋮-Menue der Karte, zaehlt als Nutzung', async ({ page, bild }) => {
    const { nutzungen } = await mocken(page);
    await teilenMenue(page);
    await page.goto(`/beitrag/${KOMMENTAR_ID}`);
    const karte = page.locator('app-beitragskarte').first();
    await expect(karte.locator('.menue-knopf')).toBeVisible({ timeout: 45_000 });
    await expect(karte.locator('.teilen-knopf')).toHaveCount(0);
    await bild('teilen-390-beitragsseite');

    await karteTeilen(page, karte);
    await expect.poll(() => geteilt(page)).toHaveLength(1);
    await expect.poll(nutzungen).toBe(1);
  });
});

test.describe('Teilen 360 px', () => {
  test.use({ viewport: { width: 360, height: 740 }, isMobile: true, hasTouch: true, deviceScaleFactor: 3 });

  test('Kartenleiste passt: ⋮ und Kopieren liegen in der Karte, mit Stimmzaehlern', async ({ page, bild }) => {
    await mocken(page);
    await teilenMenue(page);
    await sucheOeffnen(page);

    const karten = page.locator('app-beitragskarte');
    await expect(karten).toHaveCount(2);
    // Die zweite Karte steht eingeklappt (V3): aufklappen
    await karten.nth(1).locator('.aufklapp-knopf').click();
    await expect(karten.first().locator('.stimm-zahl').first()).toHaveText('12');
    for (let n = 0; n < 2; n++) {
      const karte = karten.nth(n);
      await karte.scrollIntoViewIfNeeded();
      const rahmen = (await karte.locator('article.karte').boundingBox())!;
      for (const knopf of ['.menue-knopf', '.kopieren-knopf']) {
        const box = (await karte.locator(knopf).boundingBox())!;
        expect(box.x, `${knopf} links in Karte ${n}`).toBeGreaterThanOrEqual(rahmen.x);
        expect(box.x + box.width, `${knopf} rechts in Karte ${n}`).toBeLessThanOrEqual(rahmen.x + rahmen.width);
      }
    }
    expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(0);

    // Kommentarkarte: "Kopieren" ungekuerzt neben den Zaehlern
    const kommentarWort = karten.first().locator('.kopieren-wort:visible');
    await expect(kommentarWort).toHaveText('Kopieren');
    expect(await kommentarWort.evaluate((e) => e.scrollWidth - e.clientWidth), 'Kopieren am Kommentar nicht gekuerzt').toBeLessThanOrEqual(0);

    // Bildkarte: sichtbar nur "Kopieren", ungekuerzt; vorgelesen "Bildunterschrift kopieren" (Entscheidung 14.11.)
    const bildKopieren = karten.nth(1).getByRole('button', { name: 'Bildunterschrift kopieren' });
    await expect(bildKopieren).toBeVisible();
    const sichtbar = bildKopieren.locator('.kopieren-wort:visible');
    await expect(sichtbar).toHaveCount(1);
    await expect(sichtbar).toHaveText('Kopieren');
    expect(await sichtbar.evaluate((e) => e.scrollWidth - e.clientWidth), 'Kurzwort nicht gekuerzt').toBeLessThanOrEqual(0);

    await karten.nth(1).scrollIntoViewIfNeeded();
    await bild('teilen-360-karten');
  });
});

/** Angemeldet mit Merkliste: die vollste Kartenzeile (Daumen mit Zaehlern, Lesezeichen, ⋮). */
async function angemeldet(page: Page): Promise<void> {
  await mocken(page);
  const antworten: Record<string, unknown> = {
    '/api/user-info': { isAuthenticated: true, userId: 'testkonto', userName: 'Testkonto', claims: {} },
    '/api/check-session': { isAuthenticated: true },
    '/api/v1/funktionen': { funktionen: { merkliste: true } },
    '/api/v1/art9-einwilligung': {
      eingewilligt: true,
      wortlaut: '2026-11-05',
      eingewilligt_am: '2026-11-05T00:00:00Z',
      widerrufen_am: null,
      aktueller_wortlaut: { kennung: '2026-11-05', text: 'Testwortlaut' },
    },
  };
  await page.route(
    (url) => url.pathname in antworten,
    (r) => r.fulfill({ json: antworten[new URL(r.request().url()).pathname] }),
  );
}

/** Nur die Schrift groesser, wie die Textvergroesserung des Geraets: die Breite bleibt. */
async function schriftVergroessern(karte: Locator, faktor: number): Promise<void> {
  await karte.locator('app-karten-aktionen').evaluate((zeile, f) => {
    // Die Symbole sind Ligaturen fester Groesse, keine Schrift zum Lesen
    const alle = ([zeile, ...Array.from(zeile.querySelectorAll<HTMLElement>('*'))] as HTMLElement[]).filter((e) => e.tagName !== 'MAT-ICON');
    const groessen = alle.map((e) => parseFloat(getComputedStyle(e).fontSize));
    alle.forEach((e, i) => e.style.setProperty('font-size', `${groessen[i] * f}px`, 'important'));
  }, faktor);
}

/** „Kopieren“ steht ganz da: nichts gekuerzt, nichts abgeschnitten, alles in der Karte. */
async function kopierenGanzLesbar(page: Page, karte: Locator, fall: string): Promise<void> {
  await karte.scrollIntoViewIfNeeded();
  const wort = karte.locator('.kopieren-wort:visible');
  await expect(wort, fall).toHaveCount(1);
  for (const teil of [wort, karte.locator('.kopieren-knopf')]) {
    expect(await teil.evaluate((e) => e.scrollWidth - e.clientWidth), `${fall}: nicht gekuerzt`).toBeLessThanOrEqual(0);
  }
  const rahmen = (await karte.locator('article.karte').boundingBox())!;
  const knopf = (await karte.locator('.kopieren-knopf').boundingBox())!;
  const text = (await wort.boundingBox())!;
  expect(text.x, `${fall}: Wort links im Knopf`).toBeGreaterThanOrEqual(knopf.x - 0.5);
  expect(text.x + text.width, `${fall}: Wort rechts im Knopf`).toBeLessThanOrEqual(knopf.x + knopf.width + 0.5);
  for (const k of await karte.locator('app-karten-aktionen button:visible').all()) {
    const box = (await k.boundingBox())!;
    expect(box.x, `${fall}: Knopf links in der Karte`).toBeGreaterThanOrEqual(rahmen.x - 0.5);
    expect(box.x + box.width, `${fall}: Knopf rechts in der Karte`).toBeLessThanOrEqual(rahmen.x + rahmen.width + 0.5);
  }
  expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth), fall).toBeLessThanOrEqual(0);
}

for (const breite of [320, 360, 390]) {
  for (const faktor of [1, 1.3, 2]) {
    test.describe(`Kopieren lesbar ${breite} px, Schrift ${faktor}`, () => {
      test.use({ viewport: { width: breite, height: 740 }, isMobile: true, hasTouch: true });

      test('auf Ergebnis- und Beitragsseite, mit Zaehlern und Lesezeichen', async ({ page }) => {
        await angemeldet(page);
        await teilenMenue(page);
        await sucheOeffnen(page);
        const karten = page.locator('app-beitragskarte');
        await karten.nth(1).locator('.aufklapp-knopf').click();
        await expect(karten.first().locator('.menue-knopf')).toBeVisible();
        await expect(karten.first().locator('app-merken-knopf button')).toBeVisible();
        for (let n = 0; n < 2; n++) {
          await schriftVergroessern(karten.nth(n), faktor);
          await kopierenGanzLesbar(page, karten.nth(n), `Karte ${n}`);
        }

        await page.goto(`/beitrag/${KOMMENTAR_ID}`);
        const einzeln = page.locator('app-beitragskarte').first();
        await expect(einzeln.locator('app-merken-knopf button')).toBeVisible({ timeout: 45_000 });
        await schriftVergroessern(einzeln, faktor);
        await kopierenGanzLesbar(page, einzeln, 'Beitragsseite');
      });
    });
  }
}

/** Ersetzt die Stimmenzahlen der Kommentar-Karte (Suche und Beitragsseite). */
async function stimmen(page: Page, hilfreich: number, nicht: number): Promise<void> {
  const komm = { ...KOMMENTAR, stimmen_hilfreich: hilfreich, stimmen_nicht_hilfreich: nicht };
  const [treffer] = ANTWORT.commentary_search_results;
  await page.route('**/api/**/searchByText*', (r) =>
    r.fulfill({ json: { ...ANTWORT, commentary_search_results: [{ ...treffer, commentary_result: komm }] } }),
  );
  await page.route(`**/content/beitrag/${KOMMENTAR_ID}*`, (r) => r.fulfill({ json: { ...komm, aussage: ERKANNT, weitere_antworten: [] } }));
}

/** Daumen, Daumen, Kopieren, Lesezeichen, ⋮ in einer Zeile; jede Zahl mittig unter ihrem Daumen. */
async function eineZeileZahlDarunter(karte: Locator, fall: string): Promise<void> {
  const knoepfe = await karte.locator('app-karten-aktionen button:visible').all();
  expect(knoepfe.length, fall).toBe(5);
  const mitten: number[] = [];
  for (const k of knoepfe) {
    const box = (await k.boundingBox())!;
    mitten.push(box.y + box.height / 2);
  }
  expect(Math.max(...mitten) - Math.min(...mitten), `${fall}: eine Zeile`).toBeLessThanOrEqual(1);
  for (const daumen of await karte.locator('.stimme-knopf').all()) {
    const knopf = (await daumen.boundingBox())!;
    const symbol = (await daumen.locator('mat-icon').boundingBox())!;
    const zahl = (await daumen.locator('.stimm-zahl').boundingBox())!;
    expect(zahl.y, `${fall}: Zahl unter dem Daumen`).toBeGreaterThanOrEqual(symbol.y + symbol.height - 1);
    expect(Math.abs(zahl.x + zahl.width / 2 - (symbol.x + symbol.width / 2)), `${fall}: mittig`).toBeLessThanOrEqual(1);
    expect(zahl.x, `${fall}: Zahl im Knopf`).toBeGreaterThanOrEqual(knopf.x - 0.5);
    expect(zahl.x + zahl.width, `${fall}: Zahl im Knopf`).toBeLessThanOrEqual(knopf.x + knopf.width + 0.5);
    expect(zahl.y + zahl.height, `${fall}: Zahl im Knopf`).toBeLessThanOrEqual(knopf.y + knopf.height + 0.5);
  }
}

for (const breite of [320, 360, 390]) {
  test.describe(`Daumenzahlen ${breite} px`, () => {
    test.use({ viewport: { width: breite, height: 740 }, isMobile: true, hasTouch: true });

    for (const [hilfreich, nicht] of [
      [12, 3],
      [248, 137],
      [1234, 5678],
    ]) {
      test(`${hilfreich}/${nicht}: eine Zeile, Zahl unter dem Daumen`, async ({ page }) => {
        await angemeldet(page);
        await stimmen(page, hilfreich, nicht);
        await sucheOeffnen(page);
        const karte = page.locator('app-beitragskarte').first();
        await expect(karte.locator('app-merken-knopf button')).toBeVisible();
        await karte.scrollIntoViewIfNeeded();
        await eineZeileZahlDarunter(karte, 'Ergebnis');
        await kopierenGanzLesbar(page, karte, 'Ergebnis');

        await page.goto(`/beitrag/${KOMMENTAR_ID}`);
        const einzeln = page.locator('app-beitragskarte').first();
        await expect(einzeln.locator('app-merken-knopf button')).toBeVisible({ timeout: 45_000 });
        await eineZeileZahlDarunter(einzeln, 'Beitragsseite');
        await kopierenGanzLesbar(page, einzeln, 'Beitragsseite');
      });
    }
  });
}

test.describe('Teilen Desktop 1280 px', () => {
  test.use({ viewport: { width: 1280, height: 900 } });

  test('ohne Teilen-Menue: Link kopiert, mit Rueckmeldung; Beitragsseite behaelt den Knopf', async ({ page, context, bild }) => {
    await context.grantPermissions(['clipboard-read', 'clipboard-write']);
    const { nutzungen } = await mocken(page);
    await ohneTeilenMenue(page);
    await sucheOeffnen(page);
    await bild('teilen-1280-ergebnis');

    // Am Desktop steht am Bild das lange Wort (die Bildkarte steht eingeklappt, V3)
    await page.locator('app-beitragskarte').nth(1).locator('.aufklapp-knopf').click();
    await expect(page.locator('app-beitragskarte').nth(1).locator('.kopieren-wort:visible')).toHaveText('Bildunterschrift kopieren');

    await karteTeilen(page, page.locator('app-beitragskarte').first());
    await expect(page.locator('mat-snack-bar-container')).toContainText('Link kopiert – füg ihn ein, wo du teilen willst.');
    expect(await page.evaluate(() => navigator.clipboard.readText())).toMatch(new RegExp(`/beitrag/${KOMMENTAR_ID}$`));
    await expect.poll(nutzungen).toBe(1);
    await bild('teilen-1280-kopiert');

    await page.goto(`/beitrag/${KOMMENTAR_ID}`);
    await expect(page.locator('app-beitragskarte .teilen-knopf').first()).toBeVisible({ timeout: 45_000 });
  });
});
