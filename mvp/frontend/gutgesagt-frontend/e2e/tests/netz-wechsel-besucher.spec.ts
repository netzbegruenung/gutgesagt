import type { Page } from '@playwright/test';
import { expect, test } from './fixtures';

/**
 * Wechsel im Netz ohne Sprung: Aussage → Aussage, Aussage → Beitrag, Zurück und Vor.
 * Ohne Stack: jede Anfrage an /api beantwortet der Test (fester Graph, keine echten Daten),
 * also auch gegen `ng serve` ohne Backend oder einen statisch ausgelieferten Build (E2E_BASE_URL).
 *
 * Gemessen wird Bild für Bild (requestAnimationFrame): Das Netz bleibt dasselbe Element, steht
 * in keinem Bild nicht da, rückt nicht weg, und es dreht sich kein Ladekreis. Zurück stellt
 * die Rollposition und den Fokus im Netz wieder her. Die Sitzung prüft die App einmal beim
 * Einstieg, nicht bei jedem Schritt im Netz.
 */
const LATENZ_MS = 150;
const N = 30;
const typ = (i: number) => (i % 3 === 0 ? 'commentary' : 'aussage');
const id = (i: number) => (typ(i) === 'aussage' ? `a-${i}` : `b-${i}`);
const text = (i: number) => (typ(i) === 'aussage' ? `Beispielaussage Nummer ${i}` : `Beispielantwort Nummer ${i}`);
const nachbarnVon = (i: number) => [1, 7, 13, N - 1, N - 7, N - 13].map((d) => (i + d) % N);
const kante = (i: number, j: number) => (typ(i) !== typ(j) ? 'antwort' : 'aehnlich');
const nachbar = (von: number, j: number, tief: boolean): unknown => ({
  id: id(j),
  art: typ(j),
  text: text(j),
  kante: kante(von, j),
  naehe: 0.5,
  weiter: tief ? nachbarnVon(j).filter((k) => k !== von).slice(0, 3).map((k) => nachbar(j, k, false)) : [],
});
const nummer = (s: string) => Number(decodeURIComponent(s).split('-')[1]);

function antwort(pfad: string): unknown {
  if (pfad === '/api/user-info' || pfad === '/api/check-session') return { isAuthenticated: false };
  if (pfad === '/api/v1/funktionen') return { funktionen: { detail_netz: true } };
  let m = pfad.match(/^\/api\/v1\/nachbarn\/aussage\/(.+)$/);
  if (m) {
    const i = nummer(m[1]);
    const antworten = nachbarnVon(i)
      .filter((j) => typ(j) !== 'aussage')
      .map((j) => ({ id: id(j), content_type: 'commentary', titel: text(j), nutzung: 1 }));
    return {
      aktiv: true,
      aussage: { id: id(i), text: text(i), themen: [] },
      antworten,
      nachbarn: nachbarnVon(i).map((j) => nachbar(i, j, true)),
      paare: [],
      gesucht: 3,
      mehr_antworten: false,
    };
  }
  m = pfad.match(/^\/api\/v1\/nachbarn\/beitrag\/(.+)$/);
  if (m) {
    const i = nummer(m[1]);
    return { aktiv: true, nachbarn: nachbarnVon(i).map((j) => nachbar(i, j, true)), paare: [] };
  }
  m = pfad.match(/^\/api\/v1\/content\/beitrag\/(.+)$/);
  if (m) {
    const i = nummer(m[1]);
    const a = nachbarnVon(i).find((j) => typ(j) === 'aussage')!;
    return {
      id: id(i),
      content_type: 'commentary',
      title: text(i),
      text: 'Ein kurzer Beispieltext.',
      created: '2026-11-01T12:00:00Z',
      references: [],
      aussage: { id: id(a), text: text(a), themen: [] },
      weitere_antworten: [],
    };
  }
  return null;
}

/** Mockt /api mit Verzögerung; zählt die Sitzungsprüfungen. */
async function ohneStack(page: Page): Promise<{ sitzungen: () => number }> {
  let sitzungen = 0;
  await page.route('**/api/**', async (anfrage) => {
    const pfad = new URL(anfrage.request().url()).pathname;
    if (pfad === '/api/check-session') sitzungen++;
    const body = antwort(pfad);
    await new Promise((fertig) => setTimeout(fertig, LATENZ_MS));
    return body ? anfrage.fulfill({ json: body }) : anfrage.fulfill({ status: 404, json: {} });
  });
  return { sitzungen: () => sitzungen };
}

interface Messung {
  gleichesNetz: boolean;
  bilderOhneNetz: number;
  bilderMitLadekreis: number;
  netzVersatzMax: number;
  scrollY: number;
  fokus: string | null;
}

/** Zeichnet je Bild Rollposition, Oberkante des Netzes und Ladekreis auf. */
async function beobachten(page: Page): Promise<void> {
  await page.addInitScript(() => {
    const w = window as unknown as { bilder: [number, number | null, boolean][]; netzVorher: Element | null };
    w.bilder = [];
    const schritt = () => {
      const netz = document.querySelector('app-netz');
      w.bilder.push([window.scrollY, netz ? Math.round(netz.getBoundingClientRect().top) : null, !!document.querySelector('mat-spinner')]);
      requestAnimationFrame(schritt);
    };
    requestAnimationFrame(schritt);
  });
}

async function messen(page: Page, aktion: () => Promise<unknown>, url: RegExp): Promise<Messung> {
  await page.evaluate(() => {
    const w = window as unknown as { bilder: unknown[]; netzVorher: Element | null };
    w.bilder = [];
    w.netzVorher = document.querySelector('app-netz');
  });
  await aktion();
  await expect(page).toHaveURL(url);
  // Bis die Mitte steht und die Seite fertig ist (kein aria-busy mehr)
  await expect(page.locator('app-netz-rahmen .seite[aria-busy]')).toHaveCount(0);
  await page.waitForTimeout(800);
  return page.evaluate(() => {
    const w = window as unknown as { bilder: [number, number | null, boolean][]; netzVorher: Element | null };
    const erstes = w.bilder[0]?.[1] ?? null;
    return {
      gleichesNetz: w.netzVorher === document.querySelector('app-netz'),
      bilderOhneNetz: w.bilder.filter(([, oben]) => oben === null).length,
      bilderMitLadekreis: w.bilder.filter(([, , kreis]) => kreis).length,
      netzVersatzMax: Math.max(0, ...w.bilder.map(([, oben]) => (oben === null || erstes === null ? 9999 : Math.abs(oben - erstes)))),
      scrollY: window.scrollY,
      fokus: document.activeElement?.getAttribute('data-knoten') ?? null,
    };
  });
}

const knoten = (page: Page, art: 'k-aussage' | 'k-beitrag') =>
  page.locator(`app-netz g.knoten.tiefe-1.${art}`).first();

test.describe('Netz: Wechsel ohne Sprung (1280 px)', () => {
  test.use({ viewport: { width: 1280, height: 900 }, isMobile: false, hasTouch: false });

  test('Aussage → Aussage → Beitrag, Zurück und Vor: dasselbe Netz, kein Sprung', async ({ page, bild }) => {
    const { sitzungen } = await ohneStack(page);
    await beobachten(page);
    await page.goto('/aussage/a-1');
    await expect(page.locator('app-netz [data-knoten]').first()).toBeVisible({ timeout: 45_000 });
    await page.locator('app-netz').scrollIntoViewIfNeeded();
    const sitzungenBeimEinstieg = sitzungen();

    const aussage = knoten(page, 'k-aussage');
    const zielAussage = await aussage.getAttribute('data-knoten');
    const klickAussage = await messen(page, async () => {
      // Der erste Tipp hebt hervor, „Öffnen“ führt hin
      await aussage.locator('circle.treffer').click();
      await page.locator('app-netz .wahl-oeffnen').click();
    }, new RegExp(`/aussage/${zielAussage}$`));
    expect(klickAussage).toMatchObject({ gleichesNetz: true, bilderOhneNetz: 0, bilderMitLadekreis: 0 });

    const beitrag = knoten(page, 'k-beitrag');
    const zielBeitrag = await beitrag.getAttribute('data-knoten');
    await beitrag.focus();
    const scrollVorBeitrag = await page.evaluate(() => window.scrollY);
    const klickBeitrag = await messen(page, async () => {
      await page.keyboard.press('Enter');
      await page.keyboard.press('Enter');
    }, new RegExp(`/beitrag/${zielBeitrag}$`));
    // Der Wechsel der Seitenart baut weder Seite noch Netz neu auf, das Netz bleibt an seiner Stelle
    expect(klickBeitrag).toMatchObject({ gleichesNetz: true, bilderOhneNetz: 0, bilderMitLadekreis: 0, fokus: zielBeitrag });
    expect(klickBeitrag.netzVersatzMax).toBeLessThanOrEqual(4);
    await bild('netz-wechsel-beitrag');

    const zurueck = await messen(page, () => page.goBack(), new RegExp(`/aussage/${zielAussage}$`));
    expect(zurueck).toMatchObject({ gleichesNetz: true, bilderOhneNetz: 0, bilderMitLadekreis: 0, fokus: zielAussage });
    expect(Math.abs(zurueck.scrollY - scrollVorBeitrag)).toBeLessThanOrEqual(4);

    const vor = await messen(page, () => page.goForward(), new RegExp(`/beitrag/${zielBeitrag}$`));
    expect(vor).toMatchObject({ gleichesNetz: true, bilderOhneNetz: 0, bilderMitLadekreis: 0 });

    // Aus der Liste: ebenso ohne Sprung nach oben
    await page.getByRole('button', { name: 'Als Liste anzeigen' }).click();
    const listeZiel = (await page.locator('app-netz .l-zeile').first().getAttribute('href'))!;
    const zeile = page.locator(`app-netz .l-zeile[href="${listeZiel}"]`);
    await zeile.evaluate((a) => a.scrollIntoView({ block: 'center' }));
    const ausListe = await messen(page, () => zeile.click(), new RegExp(`${listeZiel}$`));
    expect(ausListe).toMatchObject({ gleichesNetz: true, bilderOhneNetz: 0, bilderMitLadekreis: 0 });
    expect(ausListe.netzVersatzMax).toBeLessThanOrEqual(4);

    // Die Sitzung prüft die App beim Einstieg, nicht bei jedem Schritt im Netz
    expect(sitzungen()).toBe(sitzungenBeimEinstieg);
  });
});
