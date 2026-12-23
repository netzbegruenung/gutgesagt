import { farben, kontrast } from './darstellung';
import { expect, test } from './fixtures';

/**
 * Darstellung bei 360 px, hell und dunkel: Befunde der Designrunde vom 12.11.
 * Liest nur, legt nichts an.
 */

for (const modus of ['light', 'dark'] as const) {
  test.describe(`Darstellung 360 px, ${modus}`, () => {
    // Ohne Animation: Material blendet das Haekchen ein, gemessen wird nicht mitten im Uebergang.
    test.use({ colorScheme: modus, reducedMotion: 'reduce' });

    test('Kommentarformular: Zweck-Umschalter schneidet nichts ab', async ({ page }) => {
      await page.goto('/workflow/add-commentary');
      // Zweck steht unter "Mehr Angaben" (Rueckmeldung 30.11.)
      await page.locator('.mehr-angaben-link').click();
      const gruppe = page.locator('.zweck-wahl');
      const segmente = gruppe.locator('mat-button-toggle');
      const knoepfe = gruppe.locator('.mat-button-toggle-button');
      await expect(knoepfe).toHaveCount(2);
      // Beide Zustaende: Das gewaehlte Segment bekommt das Haekchen und damit weniger Platz.
      for (const gewaehlt of [0, 1]) {
        await knoepfe.nth(gewaehlt).click();
        await expect(segmente.nth(gewaehlt)).toHaveClass(/mat-button-toggle-checked/);
        // Die Gruppe schneidet mit overflow: hidden ab; ein zu breites rechtes Segment
        // faellt nur am rechten Rand auf, nicht an scrollWidth.
        const rechterRand = (await gruppe.boundingBox())!.x + (await gruppe.boundingBox())!.width;
        for (const knopf of await knoepfe.all()) {
          const name = `${await knopf.textContent()}`.trim();
          const { breit, sichtbar } = await knopf.evaluate((element) => ({
            breit: element.scrollWidth,
            sichtbar: element.clientWidth,
          }));
          expect.soft(breit, name).toBeLessThanOrEqual(sichtbar);
          const box = (await knopf.boundingBox())!;
          expect.soft(box.x + box.width, `${name}: rechter Rand`).toBeLessThanOrEqual(rechterRand + 0.5);
        }
      }
    });

    test('Kommentarformular: langer Link bei „Antwort auf“ sprengt die Seite nicht', async ({ page }) => {
      await page.goto('/workflow/add-commentary');
      await page
        .locator('.antwort-eingabe')
        .fill('Siehe https://www.example.org/ein/sehr/langer/pfad/ohne/jede/moeglichkeit/umzubrechen?parameter=wert');
      await expect(page.locator('.neue-aussage')).toBeVisible();
      const { breit, sichtbar } = await page.locator('main').evaluate((element) => ({
        breit: element.scrollWidth,
        sichtbar: element.clientWidth,
      }));
      expect(breit).toBeLessThanOrEqual(sichtbar);
    });

    test('Gewählter Themen-Chip ist lesbar (AA)', async ({ page }) => {
      await page.goto('/hier-fehlt-eine-antwort');
      const knopf = page.locator('app-themen-filter .themen-knopf');
      await knopf.click();
      await page.locator('.themen-chip').first().click();
      // Ein Thema gewählt: der Knopf ist getönt und nennt es; aufgeklappt ebenso der Chip
      await knopf.click();
      for (const gewaehlt of ['.themen-knopf.an', '.themen-chip.an']) {
        await expect(page.locator(gewaehlt)).toBeVisible();
        const { vorne, hinten } = await farben(page, gewaehlt);
        expect(kontrast(vorne, hinten), gewaehlt).toBeGreaterThanOrEqual(4.5);
      }
    });

    // Designrunde 18.11.: Ein Knopf; seit 10.12.2026 heißt er „Antwort finden“ und nennt das Beispiel im Namen.
    // Bei reduzierter Bewegung steht das Beispiel sofort da; der Text passt in eine Zeile
    test('„Antwort finden“ passt in den Knopf und ist lesbar (AA)', async ({ page }) => {
      await page.emulateMedia({ reducedMotion: 'reduce' });
      await page.goto('/search');
      const knopf = page.locator('app-search.tuer-suche .search-button');
      await expect(knopf).toContainText('Antwort finden');
      const { breit, sichtbar } = await knopf.evaluate((el) => ({ breit: el.scrollWidth, sichtbar: el.clientWidth }));
      expect(breit).toBeLessThanOrEqual(sichtbar);
      const { vorne, hinten } = await farben(page, 'app-search.tuer-suche .search-button');
      expect(kontrast(vorne, hinten)).toBeGreaterThanOrEqual(4.5);
    });

    test('Hinweisbox im Datenschutz ist lesbar (AA)', async ({ page }) => {
      await page.goto('/datenschutz');
      await expect(page.locator('.warning-box p').first()).toBeVisible();
      const { vorne, hinten } = await farben(page, '.warning-box p');
      expect(kontrast(vorne, hinten)).toBeGreaterThanOrEqual(4.5);
    });
  });
}
