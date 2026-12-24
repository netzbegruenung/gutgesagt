import { Page } from '@playwright/test';
import {
  Bild,
  Einwurf,
  TESTDATEN_PRAEFIX,
  einwurfAnlegen,
  einwurfStand,
  ergebnisKnoepfe,
  expect,
  lauf,
  speichernUndErgebnis,
  test,
  typwahlStattSatz,
  zumFormular,
} from './fixtures';

/**
 * Destillieren (Satz) und Ausformulieren als Kommentar (Typwahl, Formular), speichern;
 * liefert die Kommentar-ID.
 */
async function ausformulieren(page: Page, bild: Bild, einwurf: Einwurf, satz: string, nr: number): Promise<string> {
  await expect(page.locator('#satz')).toBeVisible();
  await page.locator('#satz').fill(satz);
  await page.locator('.weiter').click();
  await zumFormular(page, 'commentary', async () => {
    await expect.soft(page.locator('section.typwahl .einwurf-kopf .einwurf-kopfsatz')).toHaveText(`„${satz}“`);
    await bild(`4${nr}a-typwahl`);
  });
  await page.waitForURL(new RegExp(`/workflow/add-commentary\\?.*=${einwurf.id}`));

  // Ueber dem Formular derselbe Kopf: Hinweis, Link, Satz; Titel und Herkunft vorbelegt.
  const kopf = page.locator('.einwurf-kopf');
  await expect.soft(kopf.locator('.einwurf-titel')).toHaveText(einwurf.hinweis);
  await expect.soft(kopf.locator('.einwurf-kopfsatz')).toHaveText(`„${satz}“`);
  await expect.soft(kopf.locator('.einwurf-linkzeile')).toBeVisible();
  await expect.soft(page.locator('textarea#title')).toHaveValue(satz);
  await expect.soft(page.locator('.reference-item')).toHaveCount(1);
  await expect.soft(page.locator('.reference-item')).toContainText(einwurf.link);
  await bild(`4${nr}b-formular-einwurf`);

  await page
    .locator('textarea#text')
    .fill(`${TESTDATEN_PRAEFIX} Aus dem Fangkorb ausformuliert: ${satz} – die Herkunft steht im Link.`);
  const id = await speichernUndErgebnis(page);
  await expect.soft(page.locator('.verknuepfen-fehlgeschlagen')).toHaveCount(0);
  // Der eigene Einwurf; der Knopf steht, sobald das Kennzeichen vom Server da ist (F1 in #511).
  await expect.poll(() => ergebnisKnoepfe(page)).toEqual(['Nächstes Fundstück', 'Zu meinen Fundstücken', 'Teilen', 'Meine Antworten']);
  expect.soft(new URL(page.url()).search).toContain(einwurf.id);
  await bild(`4${nr}c-ergebnis-fangkorb`);

  const stand = await einwurfStand(page, einwurf.id);
  expect.soft(stand.status, `Stufe Einwurf ${nr}`).toBe('processed');
  expect.soft(stand.beitraege, `Verknuepfung Einwurf ${nr}`).toContain(id);
  test.info().annotations.push({ type: `Einwurf ${nr}`, description: `${einwurf.id} -> ${stand.status}, Kommentar ${id}` });
  return id;
}

/**
 * „Nächstes Fundstück“ nach dem Ausformulieren: Wartet auf eine Antwort nichts mehr, führt „Hier wartet
 * gerade nichts“ zum Stapel mit den Fundstücken, denen der Satz fehlt.
 */
async function naechstesImStapel(page: Page): Promise<void> {
  await page.locator('.naechster-einwurf').click();
  await page.locator('.leer-gefischt button, .leer-gefischt a').first().click();
  await expect(page.locator('app-fangkorb-stapel')).toBeVisible();
}

test('Fangkorb: zwei Einwuerfe ausformulieren, naechster Einwurf, Meine Einwuerfe', async ({ page, bild }) => {
  const kennung = lauf();
  const erster = await einwurfAnlegen(
    page,
    `${TESTDATEN_PRAEFIX} Einwurf 1: Leserbrief gegen Windräder ${kennung}`,
    `https://example.org/e2e-test/einwurf-1-${kennung}`,
  );
  const zweiter = await einwurfAnlegen(
    page,
    `${TESTDATEN_PRAEFIX} Einwurf 2: Video zu Wärmepumpen ${kennung}`,
    `https://example.org/e2e-test/einwurf-2-${kennung}`,
  );
  await bild('40-einwerfen');

  await test.step('Einwurf 1 aus dem Fangkorb destillieren', async () => {
    // Der Stapel zeigt ein Fundstück; die Liste steht hinter „Alle ansehen“
    await page.goto('/fangkorb');
    await page.locator('.stapel-alle').click();
    await expect(page.locator('.zum-stapel')).toBeVisible();
    const karte = page.locator('app-beitragskarte', { hasText: erster.hinweis });
    await expect(karte).toBeVisible();
    await bild('41-fangkorb');
    await karte.locator('.einwurf-primaer').click();
    await page.waitForURL(new RegExp(`/destillieren/${erster.id}`));
    await ausformulieren(page, bild, erster, `${TESTDATEN_PRAEFIX} Windräder schützen Vögel besser als Kohle ${kennung}`, 1);
  });

  await test.step('System-Zurueck von der Ergebnisseite: Typwahl mit Hinweis', async () => {
    // Davor liegt die Typwahl des jetzt ausformulierten Einwurfs: mit Hinweis, nicht umgeleitet.
    // Mit den Formular-Reitern gibt es sie nicht: Davor liegt der Satz.
    await page.goBack();
    await page.waitForURL(new RegExp(`/destillieren/${erster.id}`));
    if (await typwahlStattSatz(page)) {
      await expect.soft(page.locator('.schon-verknuepft')).toContainText('Zu diesem Fundstück gibt es schon eine Antwort');
      await expect.soft(page.locator('section.typwahl .typen')).toBeVisible();
      await expect.soft(page.locator('.schon-verknuepft .beitrag-ansehen')).toBeVisible();
    }
    await bild('75-fangkorb-system-zurueck');
    await page.goForward();
    await page.waitForURL(/\/gespeichert\//);
    await expect(page.locator('.naechster-einwurf')).toBeVisible();
  });

  await test.step('Naechster Einwurf zeigt den zweiten', async () => {
    // Die Reihenfolge kommt vom Server: eigene zuerst, dann die neuesten.
    await naechstesImStapel(page);
    await expect(page.locator('app-fangkorb-stapel app-fund-karte')).toContainText(zweiter.hinweis);
    await bild('45-naechster-einwurf');
    await page.goto(`/destillieren/${zweiter.id}`);
    await ausformulieren(page, bild, zweiter, `${TESTDATEN_PRAEFIX} Wärmepumpen rechnen sich auch im Altbau ${kennung}`, 2);
  });

  const ergebnis = page.url();

  await test.step('Naechster Einwurf nach dem zweiten: Stapel ohne die beiden', async () => {
    await naechstesImStapel(page);
    await expect(page.locator('app-fangkorb-stapel')).not.toContainText(erster.hinweis);
    await expect(page.locator('app-fangkorb-stapel')).not.toContainText(zweiter.hinweis);
    await bild('46-naechster-nach-zweitem');
  });

  await test.step('Pfeil von der Ergebnisseite', async () => {
    await page.goto(ergebnis);
    await expect(page.locator('.gespeichert-satz, .fund-moment-titel').first()).toBeVisible();
    await page.locator('.back-button').click();
    await page.waitForURL(/\/fangkorb/);
    await bild('76-fangkorb-pfeil');
  });

  await test.step('Zu meinen Einwuerfen: Meine Einwuerfe (#508)', async () => {
    await page.goto(ergebnis);
    // Der eigene Einwurf: Der Knopf heisst danach, wohin er fuehrt (F1 in #511).
    await page.locator('.zu-meinen-einwuerfen').click();
    await page.waitForURL(/\/mitschreiben\/fund$/);
    // Ausformuliertes liegt in keiner Arbeitsliste, sondern unter „Deine Funde“
    const karte = page.locator('app-meine-einwuerfe app-beitragskarte', { hasText: zweiter.hinweis });
    await expect.soft(karte.locator('.einwurf-stufe')).toContainText('Beantwortet');
    await bild('47-meine-einwuerfe-nach-ausformulieren');
  });

  await test.step('Meine Einwuerfe: Noch einen Satz sagen, Formular, System-Zurueck: Typwahl mit Hinweis', async () => {
    await page.goto('/mitschreiben/fund');
    const karte = page.locator('app-meine-einwuerfe app-beitragskarte', { hasText: zweiter.hinweis });
    await expect(karte).toBeVisible();
    await karte.locator('.einwurf-menue').click();
    await page.getByRole('menuitem', { name: 'Noch einen Satz sagen' }).click();
    await page.waitForURL(new RegExp(`/destillieren/${zweiter.id}`));
    await page.locator('.weiter').click();
    // Der Hinweis steht in der Typwahl, mit den Reitern über dem Formular.
    await expect.soft(page.locator('.schon-verknuepft')).toBeVisible();
    await zumFormular(page, 'commentary');
    await page.waitForURL(new RegExp(`/workflow/add-commentary\\?.*=${zweiter.id}`));
    await page.goBack();
    await page.waitForURL(new RegExp(`/destillieren/${zweiter.id}`));
    if (await typwahlStattSatz(page)) {
      await expect.soft(page.locator('.schon-verknuepft')).toContainText('Zu diesem Fundstück gibt es schon eine Antwort');
    }
    await bild('48-weiter-destillieren-zurueck');
  });
});
