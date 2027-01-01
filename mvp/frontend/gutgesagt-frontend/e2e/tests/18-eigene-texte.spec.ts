import type { Page, Route } from '@playwright/test';
import { expect, test } from './fixtures';

/**
 * „Was soll ganz weg?“ und die Durchsicht am Löschauftrag (Glossar „Eigene Texte“), 360 und
 * 1280 px, hell und dunkel. Ohne Stack: Jede Anfrage beantwortet der Test in der Form der API,
 * also auch gegen `ng serve` ohne Backend (E2E_BASE_URL). Legt nichts an.
 */
const eintrag = (art: string, typ: string, nr: number, titel: string, felder: [string, string][], mehr = {}) => ({
  art,
  id: `00000000-0000-0000-0000-0000000000${String(nr).padStart(2, '0')}`,
  typ,
  titel,
  felder: felder.map(([name, text]) => ({ name, text })),
  angelegt_am: '2026-12-01T10:00:00Z',
  zustand: 'sichtbar',
  hinweis: null,
  bild_url: null,
  waehlbar: art !== 'einwurf' && art !== 'einreichung',
  bleibt_ohnehin: false,
  ...mehr,
});

const TEXTE = [
  eintrag('beitrag', 'commentary', 1, 'Wärmepumpen heizen auch im Altbau günstig', [
    ['Titel', 'Wärmepumpen heizen auch im Altbau günstig'],
    ['Text', 'Ich sitze im Gemeinderat und habe das selbst durchgerechnet: Auch ungedämmt reicht oft ein größerer Heizkörper.'],
    ['Herkunft mit Notiz', 'https://example.org/studie\nSeite 4'],
  ]),
  eintrag('beitrag', 'generic_text', 2, 'Was eine Jahresarbeitszahl ist', [
    ['Titel', 'Was eine Jahresarbeitszahl ist'],
    ['Text', 'Sie sagt, wie viel Wärme je Kilowattstunde Strom herauskommt.'],
  ]),
  eintrag('aussage', 'statement', 3, 'Wärmepumpen bringen im Altbau nichts', [['Text', 'Wärmepumpen bringen im Altbau nichts']], {
    hinweis: '2 Antworten anderer bleiben stehen, ohne diese Aussage.',
  }),
  eintrag('herkunft', 'reference', 4, 'https://example.org/studie', [['Herkunft', 'https://example.org/studie']], {
    hinweis: 'Auch Quelle bei 1 Beitrag anderer. Dort bleibt die Adresse mit deren Notiz; deine Notiz und deinen Namen entfernen wir.',
  }),
  eintrag('satz', 'satz', 5, 'Bei uns im Haus läuft sie seit drei Wintern', [
    ['Satz', 'Bei uns im Haus läuft sie seit drei Wintern'],
    ['Zum Fundstück', 'Mein Nachbar sagt, das gehe im Altbau nicht.'],
  ]),
  eintrag('einwurf', 'einwurf', 6, 'Zeitungsartikel zur Förderung', [['Hinweis', 'Zeitungsartikel zur Förderung']]),
];

const WIDERRUFEN = {
  eingewilligt: false,
  wortlaut: '2026-11-05',
  eingewilligt_am: '2026-11-05T00:00:00Z',
  widerrufen_am: '2026-12-22T10:00:00Z',
  aktueller_wortlaut: { kennung: '2026-11-05', text: 'Ich willige ein (Testwortlaut).' },
};

async function ohneStack(page: Page, texte: unknown[], bestaetigt: string | null = null): Promise<string[]> {
  const gesendet: string[] = [];
  const liste = { stand: 'stand-1', eintraege: texte };
  const auftrag = (nr: number, name: string, am: string | null) => ({
    id: `10000000-0000-0000-0000-00000000000${nr}`,
    user_id: `person-${nr}`,
    anzeigename: name,
    widerrufen_am: '2026-12-22T10:00:00Z',
    angelegt_am: '2026-12-22T10:00:00Z',
    frist: '2026-12-29T10:00:00Z',
    ueberfaellig: false,
    neu_eingewilligt_am: null,
    bestaetigt_am: am,
    neu_seit_bestaetigung: 0,
    geloescht: am ? 2 : 0,
  });
  const antworten: Record<string, unknown> = {
    '/api/user-info': { isAuthenticated: true, isAdmin: true, userId: 'kim', userName: 'Kim', claims: {} },
    '/api/check-session': { isAuthenticated: true },
    '/api/auth/modes': { keycloakEnabled: false, managedAuthEnabled: true },
    '/api/v1/funktionen': { funktionen: {} },
    '/api/v1/art9-einwilligung': {
      eingewilligt: true,
      wortlaut: '2026-11-05',
      eingewilligt_am: '2026-11-05T00:00:00Z',
      widerrufen_am: null,
      aktueller_wortlaut: { kennung: '2026-11-05', text: 'Ich willige ein (Testwortlaut).' },
    },
    '/api/v1/konto/inhalte': liste,
    '/api/v1/konto/inhalte/loeschen': { geloescht: 1, fehlgeschlagen: [], bestaetigt: true },
    '/api/v1/moderation/loeschauftraege': {
      frist_tage: 7,
      auftraege: [auftrag(1, 'Anna B.', bestaetigt), auftrag(2, 'Ben C.', null)],
      antrag_frist_tage: 30,
      loeschantraege: [],
    },
    '/api/v1/moderation/loeschauftraege/10000000-0000-0000-0000-000000000002/inhalte': liste,
  };
  await page.route(/\/(api|content|recent|getMetrics|report|reports)(\/|\?|$)/, (anfrage: Route) => {
    const pfad = new URL(anfrage.request().url()).pathname;
    if (anfrage.request().method() === 'POST') gesendet.push(`${pfad} ${anfrage.request().postData()}`);
    return pfad in antworten ? anfrage.fulfill({ json: antworten[pfad] }) : anfrage.fulfill({ status: 404, json: {} });
  });
  return gesendet;
}

const ohneQuerscrollen = (page: Page) =>
  page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth);

for (const breite of [360, 1280]) {
  for (const schema of ['light', 'dark'] as const) {
    const lage = `${breite}-${schema === 'dark' ? 'dunkel' : 'hell'}`;

    test.describe(`Eigene Texte ${lage}`, () => {
      test.use({ viewport: { width: breite, height: 800 }, colorScheme: schema, reducedMotion: 'reduce' });

      test('Liste, Auswahl, Zusammenfassung, Pflichthäkchen', async ({ page, bild }) => {
        const gesendet = await ohneStack(page, TEXTE);
        // Die Seite zum Widerruf gibt es nur nach einem Widerruf; die spätere Route gewinnt
        await page.route('**/api/v1/art9-einwilligung', (anfrage) => anfrage.fulfill({ json: WIDERRUFEN }));
        await page.goto('/einwilligung/texte?anlass=widerruf');

        await expect(page.getByRole('heading', { name: 'Was soll ganz weg?' })).toBeFocused();
        await expect(page.getByTestId('eigener-text')).toHaveCount(TEXTE.length);
        expect(await ohneQuerscrollen(page), 'kein Querscrollen').toBe(true);
        await bild(`181-liste-${lage}`, true);

        // Mit der Tastatur anhaken
        const haken = page.getByRole('checkbox', { name: /Ganz löschen ?: Antwort/ });
        await haken.focus();
        await page.keyboard.press('Space');
        await expect(haken).toBeChecked();
        await bild(`182-auswahl-${lage}`);

        await page.getByRole('button', { name: 'Weiter mit meiner Auswahl' }).click();
        const bestaetigen = page.getByTestId('eigene-texte-bestaetigen');
        await expect(bestaetigen).toBeDisabled();
        expect(await ohneQuerscrollen(page), 'kein Querscrollen').toBe(true);
        await bild(`183-zusammenfassung-${lage}`, true);

        await page.getByTestId('eigene-texte-zustimmung').getByRole('checkbox').check();
        await bestaetigen.click();
        await expect(page.getByTestId('eigene-texte-fertig')).toBeVisible();
        expect(gesendet).toHaveLength(1);
        expect(gesendet[0]).toContain('"rest_bestaetigt":true');
      });

      test('ohne Texte', async ({ page, bild }) => {
        await ohneStack(page, []);
        await page.goto('/einwilligung/texte?anlass=konto');

        await expect(page.getByTestId('eigene-texte-leer')).toBeVisible();
        await bild(`184-leer-${lage}`);
      });

      test('Löschauftrag mit und ohne Bestätigung', async ({ page, bild }) => {
        await ohneStack(page, TEXTE, '2026-12-23T09:00:00Z');
        await page.goto('/admin/moderation?ansicht=loeschauftraege');

        const karten = page.getByTestId('loeschauftrag');
        await expect(karten).toHaveCount(2);
        await expect(karten.nth(0)).toContainText('Keine Durchsicht nötig.');
        await expect(karten.nth(1)).toContainText('Ohne Bestätigung der Person: erst durchsehen.');
        const ausfuehren = karten.nth(1).getByRole('button', { name: 'Löschablauf ausführen' });
        await expect(ausfuehren).toBeDisabled();
        await karten.nth(0).scrollIntoViewIfNeeded();
        await bild(`185-auftraege-${lage}`, true);

        await karten.nth(1).getByRole('button', { name: 'Texte ansehen' }).click();
        await expect(karten.nth(1).getByTestId('auftrag-text')).toHaveCount(TEXTE.length);
        await expect(ausfuehren).toBeEnabled();
        expect(await ohneQuerscrollen(page), 'kein Querscrollen').toBe(true);
        await bild(`186-auftrag-ohne-bestaetigung-${lage}`, true);
      });
    });
  }
}
