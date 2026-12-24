import { Locator } from '@playwright/test';
import { farben, kontrast } from './darstellung';
import { expect, test } from './fixtures';

/**
 * Kanten und Fluchten auf 360, 390, 1280 und 1440 px, hell und dunkel, und der Umschalter
 * hell/dunkel: Befunde der Designrunde vom 12.11. Liest nur (der Umschalter schreibt nur in
 * den localStorage des Browsers). Die Suche nutzt das Beispiel der Startseite, zu dem der Seed
 * schon eine Aussage hat.
 */

/** Linke und rechte Kante in px, gerundet. */
async function kanten(element: Locator): Promise<[number, number]> {
  const box = (await element.boundingBox())!;
  return [Math.round(box.x), Math.round(box.x + box.width)];
}

const DESKTOP = { viewport: { width: 1280, height: 900 }, isMobile: false, hasTouch: false, deviceScaleFactor: 1 };
const ANONYM = { cookies: [], origins: [] };

for (const modus of ['light', 'dark'] as const) {
  test.describe(`Darstellung Kanten, ${modus}`, () => {
    test.use({ colorScheme: modus, reducedMotion: 'reduce' });

    test.describe('1280 px', () => {
      test.use(DESKTOP);

      test('Direkt verfassen: „Antwort“ steht offen da, der Rest hinter „Weitere Formen“', async ({ page }) => {
        await page.goto('/mitschreiben/fund');
        await expect(page.getByTestId('fund-commentary')).toBeVisible();
        const post = page.getByTestId('fund-post');
        await expect(post).toBeHidden();
        await page.locator('[data-testid="fund-weitere"] > summary').click();
        await expect(post).toBeVisible();
      });

      test('Version im Profilmenü ist lesbar (AA)', async ({ page }) => {
        await page.goto('/search');
        await page.locator('.profil-knopf').click();
        await expect(page.getByTestId('menue-version')).toBeVisible();
        const { vorne, hinten } = await farben(page, '[data-testid="menue-version"]');
        expect(kontrast(vorne, hinten)).toBeGreaterThanOrEqual(4.5);
      });
    });

    test.describe('1440 px', () => {
      test.use({ ...DESKTOP, viewport: { width: 1440, height: 900 } });

      // Seitenrahmen (styles.css): Der Inhalt beginnt --page-margin rechts vom Rand von <main>,
      // wie die Kopfzeile. Gemessen wird der aeussere Kasten des Inhalts.
      for (const [name, pfad, inhalt] of [
        ['Kommentarformular', '/workflow/add-commentary', '.workflow-container > *'],
        ['Mitschreiben, Fund', '/mitschreiben/fund', '.typ-zeile'],
      ] as const) {
        test(`${name}: linke Kante wie die Kopfzeile`, async ({ page }) => {
          await page.goto(pfad);
          const element = page.locator(inhalt).first();
          await expect(element).toBeVisible();
          const soll = await page.evaluate(() => {
            const main = document.querySelector('main')!.getBoundingClientRect();
            return main.left + parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--page-margin'));
          });
          // Linkeste sichtbare Teil der Kopfzeile (Zurueck-Pfeil oder Logo)
          const kopfLinks = await page.locator('.header').evaluate((kopf) =>
            Math.min(...[...kopf.querySelectorAll('button, a, img')].map((e) => e.getBoundingClientRect())
              .filter((r) => r.width > 0).map((r) => r.left)),
          );
          expect(Math.abs(kopfLinks - soll)).toBeLessThanOrEqual(1);
          expect(Math.abs((await element.boundingBox())!.x - soll)).toBeLessThanOrEqual(1);
        });
      }

      // Ausrichtung 17.11.: Einwerfen und Rechtstexte (je 720 px) stehen als Spalte
      // (.inhalt-spalte) mittig in <main>, nicht mehr links an der Kopfzeile
      for (const [name, pfad, breite] of [
        ['Einwerfen', '/einwerfen', 720],
        ['Datenschutz', '/datenschutz', 720],
      ] as const) {
        test(`${name}: Inhaltsspalte ${breite} px mittig`, async ({ page }) => {
          await page.goto(pfad);
          const spalte = page.locator('.inhalt-spalte').first();
          await expect(spalte).toBeVisible();
          const { mitteMain, mitteSpalte, inhalt } = await spalte.evaluate((el) => {
            const main = document.querySelector('main')!.getBoundingClientRect();
            const r = el.getBoundingClientRect();
            const stil = getComputedStyle(el);
            return {
              mitteMain: main.left + main.width / 2,
              mitteSpalte: r.left + r.width / 2,
              inhalt: r.width - parseFloat(stil.paddingLeft) - parseFloat(stil.paddingRight),
            };
          });
          expect(Math.abs(mitteSpalte - mitteMain)).toBeLessThanOrEqual(1);
          expect(Math.abs(inhalt - breite)).toBeLessThanOrEqual(1);
        });
      }

      // Einzelansicht gegen eine gemockte Antwort: Das Dev-Backend kennt die Route nicht immer
      test('Beitrag-Ansicht: Karte höchstens 480 px breit, an der linken Kante der Spalte', async ({ page }) => {
        await page.route('**/api/v1/content/beitrag/**', (anfrage) =>
          anfrage.fulfill({
            json: {
              id: 'e2e-ansicht',
              content_type: 'commentary',
              title: 'Windräder schützen das Klima',
              text: 'Jede Kilowattstunde aus Wind ersetzt Strom aus Kohle.',
              references: [],
              created_at: '2025-09-01T00:00:00Z',
            },
          }),
        );
        await page.goto('/beitrag/e2e-ansicht');
        const karte = page.locator('.beitrag-ansicht app-beitragskarte');
        await expect(karte).toBeVisible();
        const soll = await page.locator('.beitrag-ansicht').evaluate(
          (spalte) => spalte.getBoundingClientRect().left + parseFloat(getComputedStyle(spalte).paddingLeft),
        );
        const box = (await karte.boundingBox())!;
        expect(Math.abs(box.x - soll)).toBeLessThanOrEqual(1);
        expect(box.width).toBeLessThanOrEqual(480.5);
      });
    });

    test.describe('390 px', () => {
      test.use({ viewport: { width: 390, height: 844 } });

      test('Zweck-Umschalter: beide Beschriftungen vertikal mittig', async ({ page }) => {
        await page.goto('/workflow/add-commentary');
        // Zweck steht unter "Mehr Angaben" (Rueckmeldung 30.11.)
        await page.locator('.mehr-angaben-link').click();
        const segmente = page.locator('.zweck-wahl mat-button-toggle');
        await expect(segmente).toHaveCount(2);
        for (const segment of await segmente.all()) {
          const aussen = (await segment.boundingBox())!;
          const text = (await segment.locator('.mat-button-toggle-label-content').boundingBox())!;
          const versatz = text.y + text.height / 2 - (aussen.y + aussen.height / 2);
          expect.soft(Math.abs(versatz), `${await segment.textContent()}`).toBeLessThanOrEqual(1);
        }
      });
    });

    for (const breite of [360, 1280]) {
      test.describe(`${breite} px, anonym`, () => {
        test.use({ storageState: ANONYM, ...(breite > 360 ? DESKTOP : {}), viewport: { width: breite, height: 900 } });

        test('Startseite: Marke „mit Konto“ steht in beiden Kacheln neben dem Titel', async ({ page }) => {
          // Die Kacheln gehören zur Startseite ohne den Schalter start_einfach
          await page.route('**/api/v1/funktionen', async (anfrage) => {
            const antwort = await anfrage.fetch();
            const daten = await antwort.json();
            await anfrage.fulfill({ response: antwort, json: { ...daten, funktionen: { ...daten.funktionen, start_einfach: false } } });
          });
          await page.goto('/search');
          // Themen im Ueberblick braucht kein Konto und traegt keine Marke (Startseite 28.11.)
          const kacheln = page.locator('.start-kachel:has(.kachel-konto)');
          await expect(kacheln).toHaveCount(2);
          // Breiten haengen an der Schrift: erst messen, wenn sie geladen ist
          await page.evaluate(() => document.fonts.ready.then(() => undefined));
          const lagen = await kacheln.evaluateAll((alle) =>
            alle.map((kachel) => {
              const titel = kachel.querySelector('.kachel-titel')!.getBoundingClientRect();
              const marke = kachel.querySelector('.kachel-konto')!.getBoundingClientRect();
              return { abstand: Math.round(marke.top - titel.top), daneben: marke.left > titel.left + 40 };
            }),
          );
          expect(lagen[0]).toEqual(lagen[1]);
          expect(lagen[0].daneben).toBe(true);
        });
      });
    }
  });
}

// Einzeiliger Kopf (23.11.2026): Bei 1280 und 1440 px rutschten die Ziele je nach Seitentitel
// in eine zweite Zeile. Marke, Ziele und Konto stehen in einer Zeile, der Titel darunter.
for (const breite of [1280, 1440]) {
  test.describe(`Kopf in einer Zeile, ${breite} px`, () => {
    test.use({ ...DESKTOP, viewport: { width: breite, height: 900 } });

    for (const pfad of ['/', '/contributions', '/fangkorb', '/workflow/add-commentary']) {
      test(`${pfad}: Marke, Ziele und Konto auf einer Hoehe`, async ({ page }) => {
        await page.goto(pfad);
        const kopf = page.locator('.header');
        await expect(kopf.locator('.ziel').first()).toBeVisible();
        const { hoehe, soll, mitten } = await kopf.evaluate((k) => ({
          hoehe: Math.round(k.getBoundingClientRect().height),
          soll: parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--header-height-desktop')),
          mitten: [...k.querySelectorAll('.logo-link, .ziel')]
            .map((e) => e.getBoundingClientRect())
            .filter((r) => r.width > 0)
            .map((r) => r.top + r.height / 2),
        }));
        expect(hoehe).toBe(soll);
        expect(Math.max(...mitten) - Math.min(...mitten)).toBeLessThanOrEqual(2);
        await expect(kopf.locator('h1')).toHaveCount(0);
      });
    }
  });
}

test.describe('Umschalter hell/dunkel', () => {
  // Ohne Service Worker: Er koennte eine alte index.html ohne das Farbschema-Skript ausliefern
  test.use({ ...DESKTOP, colorScheme: 'light', serviceWorkers: 'block' });

  test('schaltet um, merkt sich die Wahl und gilt nach dem Neuladen ohne Aufblitzen', async ({ page }) => {
    await page.goto('/search');
    const html = page.locator('html');
    await expect(html).toHaveAttribute('data-theme', 'light');
    const knopf = page.getByRole('switch', { name: 'Dunkle Ansicht' });
    await expect(knopf).toHaveAttribute('aria-checked', 'false');
    const grund = () => page.locator('main').evaluate((main) => getComputedStyle(main).backgroundColor);
    const hell = await grund();
    await knopf.click();
    await expect(html).toHaveAttribute('data-theme', 'dark');
    await expect(knopf).toHaveAttribute('aria-checked', 'true');
    // Der Grund selbst wechselt, nicht nur das Attribut
    expect(await grund()).not.toBe(hell);

    // Ohne die Skripte der App: Das Attribut setzt schon das Skript in index.html, vor dem ersten Bild
    await page.route('**/*.js', (anfrage) => anfrage.abort());
    await page.reload();
    await expect(html).toHaveAttribute('data-theme', 'dark');
    await page.unroute('**/*.js');
    await page.reload();

    await page.getByRole('switch', { name: 'Dunkle Ansicht' }).click();
    await expect(html).toHaveAttribute('data-theme', 'light');
  });
});
