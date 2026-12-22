import { expect, test } from './fixtures';
import { KONTO } from './konto';

/**
 * Besucher: ohne Anmeldung suchen und Ergebnisse lesen; was Mitwirkenden vorbehalten
 * ist, fuehrt zur Anmeldung. Laeuft ohne gespeicherte Sitzung.
 */
test('Besucher: Suche ohne Anmeldung', async ({ page, bild }) => {
  // Kein 401, auch nicht von den Anmelde-Pruefungen: Ein 401 einer Nebenabfrage leitete auf
  // /login um (Themenliste unter der erkannten Aussage, Befund auf Test, v0.9.9), und am
  // Gateway sperrt fail2ban eine IP nach 20 Antworten 401 in 5 Minuten (Saal-WLAN, BDK).
  const abgewiesen: string[] = [];
  page.on('response', (r) => {
    const pfad = new URL(r.url()).pathname;
    if (r.status() === 401) abgewiesen.push(pfad);
  });
  const suche = page.waitForResponse((r) => r.url().includes('/api/v1/search/searchByText'));
  await page.goto(`/result?searchQuery=${encodeURIComponent('Windräder töten Vögel')}`);
  expect((await suche).status()).toBe(200);
  await expect(page.locator('app-kartenliste app-beitragskarte').first()).toBeVisible({ timeout: 45_000 });
  // Erst wenn alles geladen ist, sonst kaeme eine Umleitung nach der Pruefung.
  await page.waitForLoadState('networkidle');
  expect(new URL(page.url()).pathname).toBe('/result');
  expect(abgewiesen).toEqual([]);
  // Ohne Anmeldung kein Autor auf den Karten (beitragskarte: zeigtAutor)
  await expect.soft(page.locator('app-kartenliste [data-testid="karte-name"]')).toHaveCount(0);
  await bild('90-besucher-suche');
});

// Startseite und eine geschuetzte Seite: AppComponent, PublicGuard und AuthGuard fragen die
// Anmelde-Pruefungen und erzeugen dabei keine 401 (fail2ban am Gateway, Saal-WLAN).
test('Besucher: Startseite und geschuetzte Seite ohne 401', async ({ page }) => {
  const abgewiesen: string[] = [];
  page.on('response', (r) => {
    if (r.status() === 401) abgewiesen.push(new URL(r.url()).pathname);
  });
  await page.goto('/search');
  await page.waitForLoadState('networkidle');
  await page.goto('/contributions');
  await page.waitForURL(/\/login\?/);
  await page.waitForLoadState('networkidle');
  expect(abgewiesen).toEqual([]);
});

test('Besucher: von der Startseite suchen und zurueck', async ({ page }) => {
  await page.goto('/search');
  await expect(page).toHaveURL(/\/search$/);
  // Bei 360 px ist das Feld eine textarea (Designrunde 18.11.), daher ohne Tag
  const feld = page.locator('[name="searchQuery"]');
  await feld.fill('Windräder töten Vögel');
  await feld.press('Enter');
  await page.waitForURL(/\/result\?/);
  expect(new URL(page.url()).searchParams.get('searchQuery')).toBe('Windräder töten Vögel');
  await expect(page.locator('app-kartenliste app-beitragskarte').first()).toBeVisible({ timeout: 45_000 });
  await page.goBack();
  await expect(page).toHaveURL(/\/search$/);
});

// Designrunde 17.11.: Das Feld tippt Hot Takes vor; bei reduzierter Bewegung steht das
// Startbeispiel sofort als Platzhalter da, „Antwort finden“ sucht danach (Designrunde 18.11.)
test('Besucher: das Startbeispiel zeigt Treffer (#601)', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto('/search');
  const text = (await page.locator('app-search [name="searchQuery"]').getAttribute('placeholder'))!;
  expect(text).not.toBe('');
  await page.getByRole('button', { name: `Antwort finden, Beispiel: ${text}` }).click();
  await page.waitForURL(/\/result\?/);
  expect(new URL(page.url()).searchParams.get('searchQuery')).toBe(text);
  await expect(page.locator('app-kartenliste app-beitragskarte').first()).toBeVisible({ timeout: 45_000 });
});

// Der Rundgang trägt das Startbeispiel ein, nicht den vorgetippten Hot Take
test('Besucher: Rundgang füllt das Startbeispiel vor, Schritt 2 zeigt Treffer (#601)', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto('/search');
  await page.locator('app-footer .help-button').click();
  await page.locator('app-help-dialog [data-rundgang-id="antwort-finden"]').click();
  await expect(page.locator('.blase h3')).toHaveText('Aussage eingeben');
  const feld = page.locator('app-search [name="searchQuery"]');
  await expect(page.locator('#rundgang-text')).toContainText('Das Beispiel steht schon drin.');
  const beispiel = (await feld.getAttribute('placeholder'))!;
  expect(beispiel).not.toBe('');
  await expect(feld).toHaveValue(beispiel);
  await page.locator('.blase .weiter').click();
  await expect(page.locator('.blase h3')).toHaveText('Passende Treffer', { timeout: 45_000 });
  await expect(page.locator('app-kartenliste app-beitragskarte').first()).toBeVisible({ timeout: 45_000 });
});

test('Besucher: 401 der Suche fuehrt nicht zur Anmeldung', async ({ page }) => {
  // Die Suche ist oeffentlich (PublicEndpoints): Ein 401 zeigt einen Fehler, statt umzuleiten.
  await page.route('**/api/v1/search/searchByText**', (anfrage) => anfrage.fulfill({ status: 401, json: {} }));
  await page.goto(`/result?searchQuery=${encodeURIComponent('Windräder töten Vögel')}`);
  await expect(page.locator('app-error-message .error-card')).toBeVisible();
  await page.waitForLoadState('networkidle');
  expect(new URL(page.url()).pathname).toBe('/result');
});

test('Besucher: Beitrag per Direktlink (#300)', async ({ page, bild }) => {
  // Irgendein sichtbarer Beitrag; /content/recent ist wie die Adresse selbst oeffentlich.
  const neueste = await (await page.request.get('/api/v1/content/recent?limit=1')).json();
  const beitrag = neueste.results[0];
  expect(beitrag, 'Dev-Stack ohne Beitraege: mvp/run-local.sh seed').toBeTruthy();

  const laden = page.waitForResponse((r) => r.url().includes(`/api/v1/content/beitrag/${beitrag.id}`));
  await page.goto(`/beitrag/${beitrag.id}`);
  expect((await laden).status()).toBe(200);

  const karte = page.locator('app-beitrag-ansicht app-beitragskarte');
  await expect(karte.locator('.karte-titel')).toHaveText(beitrag.title);
  await expect(karte.locator('.kopieren-knopf')).toBeVisible();
  // Kein Umweg ueber die Anmeldung, und die Adresse bleibt stehen.
  expect(new URL(page.url()).pathname).toBe(`/beitrag/${beitrag.id}`);
  await bild('91-besucher-beitrag');
});

test('Besucher: Direktlink auf einen Beitrag, den es nicht gibt', async ({ page }) => {
  await page.goto('/beitrag/00000000-0000-0000-0000-000000000000');
  await expect(page.getByText('Dieser Beitrag ist nicht verfügbar.')).toBeVisible();
  await expect(page.locator('app-beitrag-ansicht app-beitragskarte')).toHaveCount(0);
  expect(new URL(page.url()).pathname).toBe('/beitrag/00000000-0000-0000-0000-000000000000');
});

// Vorschau mit Konto (17.11.): Einwerfen, Beitragen und Fangkorb zeigen Besuchern erst, was sie
// mit Konto erwartet; Meine Beiträge führt weiter direkt zur Anmeldung
for (const pfad of ['/mitschreiben/fund', '/einwerfen', '/fangkorb']) {
  test(`Besucher: ${pfad} fuehrt zur Vorschau mit Konto`, async ({ page }) => {
    await page.goto(pfad);
    await page.waitForURL(/\/mit-konto\?/);
    expect(new URL(page.url()).searchParams.get('ziel')).toBe(pfad);
    await expect(page.locator('.mk-titel')).toHaveText('Mit Konto kannst du hier mitmachen');
  });
}

test('Besucher: /contributions fuehrt zur Anmeldung', async ({ page }) => {
  await page.goto('/contributions');
  await page.waitForURL(/\/login\?/);
  expect(new URL(page.url()).searchParams.get('returnUrl')).toBe('/contributions');
});

test('Besucher: nach der Anmeldung zurueck, wohin es gehen sollte', async ({ page }) => {
  await page.goto('/fangkorb');
  await page.waitForURL(/\/mit-konto\?/);
  // Im Dev-Stack ohne Keycloak fuehrt der Knopf zur Login-Auswahl, mit dem Ziel
  await page.locator('.mk-anmelden').click();
  await page.waitForURL(/\/login\?/);
  expect(new URL(page.url()).searchParams.get('returnUrl')).toBe('/fangkorb');
  // E-Mail und Passwort stehen gleich auf /login
  await page.locator('input[formControlName="email"]').fill(KONTO.email);
  await page.locator('input[formControlName="password"]').fill(KONTO.passwort);
  await page.locator('form.login-form button[type="submit"]').click();
  await page.waitForURL(/\/fangkorb/);
  await expect(page.locator('app-fangkorb-stapel')).toBeVisible();
});
