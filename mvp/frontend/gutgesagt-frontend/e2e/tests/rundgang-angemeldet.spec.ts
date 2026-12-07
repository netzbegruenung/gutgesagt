import { expect, test } from './fixtures';

/**
 * Rundgänge für Angemeldete über den Startlink (?rundgang=<id>, 07.12.2026): Jeder Schritt
 * findet sein Ziel (Lichtkegel), der Zähler läuft lückenlos, die Sprechblase steht ganz im
 * Fenster, und die Seite dahinter ist inert. Nur zeigen, nicht klicken: legt nichts an.
 * Moderation braucht ein Admin-Konto und steht deshalb nicht hier.
 */
for (const id of ['antwort-finden', 'mitmachen', 'fangkorb', 'fortschritt']) {
  test(`Rundgang ${id} über den Startlink: jeder Schritt mit Ziel, Zähler lückenlos`, async ({ page }) => {
    await page.goto(`/search?rundgang=${id}`);
    // Der Startlink verschwindet aus der Adresse
    await expect(page).not.toHaveURL(/rundgang=/);
    const blase = page.locator('app-rundgang .blase');
    await expect(blase).toBeVisible({ timeout: 30_000 });
    const gesamt = Number((await blase.locator('.stand').innerText()).split('/')[1]);
    expect(gesamt).toBeGreaterThan(0);
    expect(gesamt).toBeLessThanOrEqual(5);
    for (let i = 1; i <= gesamt; i++) {
      await expect(blase.locator('.stand')).toHaveText(`${i}/${gesamt}`, { timeout: 30_000 });
      await expect(blase.locator('[role="status"]')).toContainText(`Schritt ${i} von ${gesamt}`);
      await expect(page.locator('app-rundgang .kegel')).toBeVisible({ timeout: 10_000 });
      const lage = await blase.evaluate((b) => {
        const r = b.getBoundingClientRect();
        return {
          imFenster: r.left >= 0 && r.top >= 0 && r.right <= innerWidth + 0.5 && r.bottom <= innerHeight + 0.5,
          inert: document.getElementById('hauptinhalt')?.closest('[inert]') !== null,
        };
      });
      expect(lage.imFenster, `Blase im Fenster bei ${i}/${gesamt}`).toBe(true);
      expect(lage.inert, `Seite inert bei ${i}/${gesamt}`).toBe(true);
      await blase.locator('.weiter').click();
    }
    await expect(blase).toHaveCount(0);
    await expect(page.locator('#hauptinhalt')).not.toHaveAttribute('inert');
  });
}
