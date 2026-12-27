import type { Page, Route } from '@playwright/test';
import { expect, test } from './fixtures';

/**
 * Teams über Einladungslinks (Glossar „Team“, „Teamlink“, „Mitgliedschaft“), am Handy
 * (360 px). Ohne Stack: Jede Anfrage an /api beantwortet ein kleiner Nachbau des Servers
 * im Test, der Mitgliedschaften je Konto führt, also auch gegen `ng serve` ohne Backend
 * (E2E_BASE_URL). Legt nichts an.
 *
 * Geprüft wird, was die Seite schickt und zeigt:
 * - neu einlösen: ohne Konto keine Frage, nur der Hinweis auf später, keine Teamfelder in der
 *   Anfrage, der Merker trägt nur den Code; nach Mail und Anmeldung zurück auf
 *   /einladung mit der Frage, erst „Ja“ macht Mitglied („Neu in deiner Sammlung … Nr. N“,
 *   Team unter „Meine Teams“);
 * - in einem anderen Browser (ohne Merker) fragt die App nach der Anmeldung selbst: Am neuen
 *   Konto liegt die offene Team-Einladung;
 * - dasselbe mit „Nein“ nach der Anmeldung: keine Mitgliedschaft, Merker weg;
 * - angemeldet beitreten, zweimal = „Du bist schon dabei“ ohne zweiten Beitritt;
 * - „Team verlassen“ mit Rückfrage löscht sofort, die Karte lädt selbst nach;
 * - Schalter teams aus: die Seite wie vor den Teams, ohne Teamfelder in der Anfrage;
 *   vorhandene Mitgliedschaften stehen weiter unter „Meine Teams“ und lassen sich verlassen;
 * - Schalter teams_oeffentlich aus: keine zweite Frage, kein Umschalter in „Meine Teams“;
 * - Team nach Gruppe: der Satz zur Zustimmung der Gruppe direkt über der Frage (angemeldet);
 *   bei einem Team nach Anlass, Ort oder Saison nicht.
 */
const CODE = 'E2eTeamCode_42';
const TEAM = { name: 'BDK 26 Berlin', motiv: 'vogel', saison: '2026' };
const KENNUNG = 'team-2026-11-28';
const KNOPF_JA = `Ja, speichert, dass ich im Team ${TEAM.name} bin`;
const KNOPF_NEIN = 'Nein, ohne Team weiter';
const MERKER = 'gutgesagt-einladung-team';
const OFFENE = '/api/v1/teams/offene-einladungen';
/** Schon im Team, bevor der Test beginnt (andere Konten): die nächste Nummer ist 4. */
const ANDERE = 3;
/** Team nach Gruppe (Teamart „gruppe“): Name der Gruppe und der Satz über der Frage. */
const GRUPPE = 'Netzfeuerwehr';
const GRUPPE_SATZ = `Dieses Team ist mit Zustimmung von ${GRUPPE} nach ihr benannt. Verantwortlich für Gut gesagt ist allein die Netzbegrünung; ${GRUPPE} bekommt keine Daten über dich.`;

interface Mitgliedschaft {
  id: string;
  konto: string;
  nummer: number;
  eingetreten_am: string;
}

interface Stand {
  /** Schalter teams wirkt (Admin-Wert und Env-Obergrenze). */
  teamsAn: boolean;
  /** Teamart an der Einladung; bei „gruppe“ heißt das Team GRUPPE. */
  art: 'anlass' | 'gruppe';
  /** Angemeldetes Konto oder null (Besucherin). */
  konto: string | null;
  mitgliedschaften: Mitgliedschaft[];
  /** Zuletzt vergebene Nummer; Nummern werden nie neu vergeben. */
  letzteNummer: number;
  einloesen: Array<Record<string, unknown>>;
  beitreten: Array<Record<string, unknown>>;
  verlassen: string[];
  /** Am Konto "neu-konto" liegt die offene Team-Einladung. */
  offen: boolean;
}

function eigene(stand: Stand): Mitgliedschaft | undefined {
  return stand.mitgliedschaften.find((m) => m.konto === stand.konto);
}

function mitgliedWerden(stand: Stand, konto: string): Mitgliedschaft {
  stand.letzteNummer += 1;
  const m = { id: `m-${stand.letzteNummer}`, konto, nummer: stand.letzteNummer, eingetreten_am: '2026-11-25' };
  stand.mitgliedschaften.push(m);
  return m;
}

/** Das Team in der Antwort von /pruefen, wie api/v1/einladungen.py es baut (teams_oeffentlich aus). */
function teamBeimPruefen(stand: Stand) {
  const name = stand.art === 'gruppe' ? GRUPPE : TEAM.name;
  return {
    ...TEAM,
    name,
    art: stand.art,
    mitglieder: stand.mitgliedschaften.length,
    naechste_nummer: stand.letzteNummer + 1,
    eigene_nummer: stand.konto ? (eigene(stand)?.nummer ?? null) : null,
    einwilligung_kennung: KENNUNG,
    einwilligung_text: `Gut gesagt speichert auf Wunsch an deinem Konto: Team ${name}, Nummer, Beitrittstag. Widerruf jederzeit: „Meine Teams“ → „Team verlassen“, wir löschen sofort. (Testwortlaut)`,
    knopf_ja: `Ja, speichert, dass ich im Team ${name} bin`,
    knopf_nein: KNOPF_NEIN,
    oeffentlich_kennung: null,
    oeffentlich_text: null,
  };
}

async function ohneStack(page: Page, start: Partial<Stand> = {}): Promise<Stand> {
  const stand: Stand = {
    teamsAn: true,
    art: 'anlass',
    konto: null,
    mitgliedschaften: Array.from({ length: ANDERE }, (_, i) => ({
      id: `m-${i + 1}`,
      konto: `anderes-konto-${i + 1}`,
      nummer: i + 1,
      eingetreten_am: '2026-11-20',
    })),
    letzteNummer: ANDERE,
    einloesen: [],
    beitreten: [],
    verlassen: [],
    offen: false,
    ...start,
  };
  await page.route('**/api/**', (anfrage: Route) => {
    const url = new URL(anfrage.request().url());
    const methode = anfrage.request().method();
    const pfad = url.pathname;
    const angemeldet = stand.konto !== null;
    if (pfad === '/api/user-info') {
      return anfrage.fulfill({
        json: angemeldet
          ? { isAuthenticated: true, userId: stand.konto, userName: 'Testkonto', claims: {} }
          : { isAuthenticated: false, userId: null, userName: null, claims: null },
      });
    }
    if (pfad === '/api/check-session') {
      return anfrage.fulfill({ json: { isAuthenticated: angemeldet } });
    }
    if (pfad === '/api/auth/modes') {
      return anfrage.fulfill({ json: { keycloakEnabled: false, managedAuthEnabled: true } });
    }
    if (pfad === '/api/v1/funktionen') {
      return anfrage.fulfill({ json: { funktionen: { teams: stand.teamsAn } } });
    }
    if (pfad === '/api/v1/art9-einwilligung') {
      return anfrage.fulfill({
        json: {
          eingewilligt: true,
          wortlaut: '2026-11-05',
          eingewilligt_am: '2026-11-05T00:00:00Z',
          widerrufen_am: null,
          aktueller_wortlaut: { kennung: '2026-11-05', text: 'Ich willige ein (Testwortlaut).' },
        },
      });
    }
    if (pfad === '/api/v1/contribution/getContributionsOfUser') {
      // „Meine Beiträge“ ohne eigene Beiträge, damit die Seite keinen Ladefehler zeigt
      return anfrage.fulfill({ json: { results: [], total_records_count: 0 } });
    }
    if (pfad === '/api/v1/einladungen/pruefen') {
      const einloesbar = anfrage.request().postDataJSON().code === CODE;
      // Schalter aus: die Antwort wie vor den Teams, ohne Feld team
      if (!einloesbar || !stand.teamsAn) {
        return anfrage.fulfill({ json: { einloesbar } });
      }
      return anfrage.fulfill({ json: { einloesbar, team: teamBeimPruefen(stand) } });
    }
    if (pfad === '/api/v1/einladungen/einloesen') {
      const body = anfrage.request().postDataJSON();
      stand.einloesen.push(body);
      // Neues Konto "neu-konto"; hier entsteht nie eine Mitgliedschaft, nur die offene Einladung
      stand.offen = stand.teamsAn;
      return anfrage.fulfill({ status: 202, json: { success: true } });
    }
    if (pfad === '/api/v1/einladungen/beitreten') {
      const body = anfrage.request().postDataJSON();
      stand.beitreten.push(body);
      if (!angemeldet) return anfrage.fulfill({ status: 401, json: {} });
      if (!stand.teamsAn) return anfrage.fulfill({ status: 404, json: {} });
      if (body.einwilligung !== true) return anfrage.fulfill({ status: 422, json: {} });
      if (stand.konto === 'neu-konto') stand.offen = false;
      const vorhanden = eigene(stand);
      const m = vorhanden ?? mitgliedWerden(stand, stand.konto!);
      return anfrage.fulfill({ json: { team: TEAM, nummer: m.nummer, neu: !vorhanden } });
    }
    if (pfad === OFFENE && methode === 'GET') {
      if (!angemeldet) return anfrage.fulfill({ status: 401, json: {} });
      const offen = stand.offen && stand.konto === 'neu-konto';
      return anfrage.fulfill({ json: { einladungen: offen ? [{ code: CODE, team: teamBeimPruefen(stand) }] : [] } });
    }
    if (pfad === `${OFFENE}/ablehnen` && methode === 'POST') {
      if (!angemeldet) return anfrage.fulfill({ status: 401, json: {} });
      stand.offen = false;
      return anfrage.fulfill({ status: 204, body: '' });
    }
    if (pfad === '/api/v1/teams/meine' && methode === 'GET') {
      if (!angemeldet) return anfrage.fulfill({ status: 401, json: {} });
      const m = eigene(stand);
      // Schalter aus: 404 nur ohne eigene Mitgliedschaft; vorhandene bleiben sichtbar und
      // lassen sich verlassen (docs/ARCHITECTURE.md, SEMANTIC_SEARCH_TEAMS_AKTIV)
      if (!stand.teamsAn && !m) return anfrage.fulfill({ status: 404, json: {} });
      return anfrage.fulfill({
        json: {
          teams_aktiv: stand.teamsAn,
          aktuelle_saison: TEAM.saison,
          oeffentlich_verfuegbar: false,
          oeffentlich_zeigen: null,
          oeffentlich_kennung: null,
          oeffentlich_text: null,
          teams: m
            ? [
                {
                  id: m.id,
                  team_name: TEAM.name,
                  motiv: TEAM.motiv,
                  motiv_name: 'Vogel',
                  saison: TEAM.saison,
                  nummer: m.nummer,
                  eingetreten_am: m.eingetreten_am,
                  aktuelle_saison: true,
                },
              ]
            : [],
        },
      });
    }
    if (pfad.startsWith('/api/v1/teams/meine/') && methode === 'DELETE') {
      const id = decodeURIComponent(pfad.split('/').pop()!);
      stand.verlassen.push(id);
      const m = eigene(stand);
      if (!m || m.id !== id) return anfrage.fulfill({ status: 404, json: {} });
      stand.mitgliedschaften = stand.mitgliedschaften.filter((x) => x.id !== id);
      return anfrage.fulfill({ status: 204, body: '' });
    }
    return anfrage.fulfill({ status: 404, json: {} });
  });
  return stand;
}

async function formularAusfuellen(page: Page): Promise<void> {
  await page.getByLabel('Vorname').fill('Erika');
  await page.getByLabel('Nachname').fill('Muster');
  await page.getByLabel('Mail-Adresse').fill('neu@example.org');
}

/**
 * Der Link in der Mail führt nach Passwort und Anmeldung auf /einladung/anmelden; die
 * Anmeldung selbst (Keycloak) steht hier für sich: Danach ist das neue Konto angemeldet.
 */
async function nachMailAngemeldet(page: Page, stand: Stand): Promise<void> {
  stand.konto = 'neu-konto';
  await page.goto('/einladung/anmelden');
}

async function keinQuerscrollen(page: Page): Promise<void> {
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(360);
}

test.describe('Teams über Einladungslinks', () => {
  test('neu einlösen, nach der Anmeldung „Ja“: Nummer sichtbar, danach unter „Meine Teams“', async ({ page, bild }) => {
    const stand = await ohneStack(page);
    await page.goto(`/einladung#${CODE}`);

    // Ohne Konto: Kopf des Teams oben, keine Frage, nur der Hinweis auf später
    const kasten = page.locator('app-einladung');
    await expect(page.getByTestId('team-spaeter')).toContainText(`Ob du ins Team ${TEAM.name} willst`);
    // Der Code steht nicht mehr in der Adresszeile
    await expect(page).toHaveURL(/\/einladung$/);
    // Keine Navigation, nur das Logo
    await expect(page.locator('app-hauptnavigation')).toHaveCount(0);
    await expect(page.getByTestId('logo-startseite')).toBeVisible();
    // Ohne Leiste kein leerer Streifen in Leistenhöhe unter dem Inhalt
    expect(await page.locator('main').evaluate((m) => getComputedStyle(m).paddingBottom)).toBe('0px');
    await expect(kasten.getByTestId('team-name')).toHaveText(TEAM.name);
    await expect(kasten.getByTestId('team-nummer')).toHaveText(`Du wärst Nr. ${ANDERE + 1}`);
    // Motiv groß, Name als Alt-Text
    await expect(kasten.getByTestId('team-motiv').locator('img')).toHaveAttribute('alt', 'Motiv Vogel');
    for (const testid of ['team-frage', 'team-ja', 'team-nein', 'team-oeffentlich', 'team-aufklapper']) {
      await expect(page.getByTestId(testid)).toHaveCount(0);
    }
    await bild('teams-einladung-kasten', true);

    await formularAusfuellen(page);
    await page.getByRole('button', { name: 'Konto anlegen' }).click();
    await expect(page.getByRole('heading', { name: 'Schau in dein Postfach.' })).toBeVisible();
    await expect(page.getByTestId('team-nach-mail')).toBeVisible();
    expect(stand.einloesen).toEqual([{ code: CODE, email: 'neu@example.org', vorname: 'Erika', nachname: 'Muster' }]);
    expect(stand.mitgliedschaften).toHaveLength(ANDERE);
    // Merker für den Rücksprung: Code und Ablauf, kein Teamname
    const merker = await page.evaluate((s) => localStorage.getItem(s), MERKER);
    expect(Object.keys(JSON.parse(merker!)).sort()).toEqual(['bis', 'code']);
    expect(merker).not.toContain(TEAM.name);

    await nachMailAngemeldet(page, stand);
    await expect(page).toHaveURL(/\/einladung$/);
    await expect(page.getByTestId('team-kasten').getByRole('button', { name: KNOPF_JA })).toBeVisible();
    // Vor der Antwort neu laden: die Frage bleibt, nichts ist beigetreten
    await page.reload();
    const ja = page.getByTestId('team-kasten').getByRole('button', { name: KNOPF_JA });
    await expect(ja).toBeVisible();
    expect(stand.beitreten).toEqual([]);
    await ja.click();
    const ergebnis = page.getByTestId('team-ergebnis');
    await expect(ergebnis).toHaveText(`Neu in deiner Sammlung: Team ${TEAM.name}, Nr. ${ANDERE + 1}`);
    expect(stand.beitreten).toEqual([
      { code: CODE, einwilligung: true, einwilligung_kennung: KENNUNG, oeffentlich: false },
    ]);
    // Der Merker ist nach dem Beitritt weg
    expect(await page.evaluate((s) => localStorage.getItem(s), MERKER)).toBeNull();
    await keinQuerscrollen(page);
    await bild('teams-neu-in-der-sammlung');

    await page.getByRole('link', { name: 'Zu meinen Teams' }).click();
    const meine = page.getByTestId('meine-teams');
    await expect(meine.getByRole('heading', { name: /Meine Teams/ })).toBeVisible();
    const team = meine.getByTestId('team');
    await expect(team).toHaveCount(1);
    await expect(team).toContainText(TEAM.name);
    await expect(team).toContainText(`Nr. ${ANDERE + 1}`);
    await expect(team).toContainText('seit 25.11.2026');
    await expect(meine.getByTestId('sichtbarkeit')).toHaveText('Nur du siehst deine Teams.');
    // teams_oeffentlich aus: kein Umschalter
    await expect(meine.getByTestId('oeffentlich')).toHaveCount(0);
    await keinQuerscrollen(page);
    await bild('teams-meine-teams', true);
  });

  test('neu einlösen, nach der Anmeldung „Nein“: keine Mitgliedschaft', async ({ page, bild }) => {
    const stand = await ohneStack(page);
    await page.goto(`/einladung#${CODE}`);
    await formularAusfuellen(page);
    await page.getByRole('button', { name: 'Konto anlegen' }).click();
    await expect(page.getByRole('heading', { name: 'Schau in dein Postfach.' })).toBeVisible();

    await nachMailAngemeldet(page, stand);
    await page.getByTestId('team-kasten').getByRole('button', { name: KNOPF_NEIN }).click();
    // Offene Einladung am Konto: „Nein“ löscht sie und es geht gleich weiter
    await expect(page).toHaveURL(/\/search$/);
    expect(stand.offen).toBe(false);
    expect(await page.evaluate((s) => localStorage.getItem(s), MERKER)).toBeNull();
    expect(stand.mitgliedschaften).toHaveLength(ANDERE);

    await page.goto('/fortschritt?tab=teams');
    const meine = page.getByTestId('meine-teams');
    await expect(meine.getByTestId('leer')).toBeVisible();
    await expect(meine.getByTestId('team')).toHaveCount(0);
    expect(stand.beitreten).toEqual([]);
    await bild('teams-ohne-team-meine-teams', true);
  });

  test('anderer Browser: nach der Anmeldung fragt die App selbst', async ({ page, bild }) => {
    const stand = await ohneStack(page);
    await page.goto(`/einladung#${CODE}`);
    await formularAusfuellen(page);
    await page.getByRole('button', { name: 'Konto anlegen' }).click();
    await expect(page.getByRole('heading', { name: 'Schau in dein Postfach.' })).toBeVisible();
    // Wie in einem anderen Browser: kein Merker, kein Verlaufseintrag
    await page.evaluate(() => localStorage.clear());

    stand.konto = 'neu-konto';
    await page.goto('/search');
    await expect(page).toHaveURL(/\/einladung$/);
    await page.getByTestId('team-kasten').getByRole('button', { name: KNOPF_JA }).click();
    await expect(page.getByTestId('team-ergebnis')).toContainText(`Team ${TEAM.name}`);
    await bild('teams-anderer-browser');
    await page.getByTestId('weiter').click();
    await expect(page).toHaveURL(/\/search$/);
  });

  test('angemeldet beitreten, beim zweiten Mal „schon dabei“, dann Team verlassen', async ({ page, bild }) => {
    const stand = await ohneStack(page, { konto: 'e2e-konto' });
    await page.goto(`/einladung#${CODE}`);

    // Angemeldet: kein Formular, nur der Kasten mit der Frage
    const kasten = page.getByTestId('team-kasten');
    // Die Nummer steht im Kopf des Teams, noch als „wärst“ (nichts ist zugeteilt)
    await expect(kasten.getByTestId('team-nummer')).toHaveText(`Du wärst Nr. ${ANDERE + 1}`);
    await expect(page.getByLabel('Mail-Adresse')).toHaveCount(0);
    await expect(page.getByTestId('team-oeffentlich')).toHaveCount(0);
    // Vor der Frage sichtbar: der Kurzwortlaut mit Widerruf; im Aufklapper, wer es sieht
    await expect(kasten.locator('#team-erklaerung')).toContainText('„Meine Teams“ → „Team verlassen“');
    await expect(kasten.getByTestId('team-datenschutz')).toBeVisible();
    await expect(kasten.getByTestId('team-aufklapper')).toContainText('Das siehst nur du, auf der Seite „Fortschritt“ im Reiter „Teams“.');
    // Team nach Anlass, Ort oder Saison: kein Satz zur Zustimmung einer Gruppe
    await expect(page.getByTestId('team-gruppe')).toHaveCount(0);
    await bild('teams-angemeldet-frage', true);
    expect(stand.beitreten).toEqual([]);

    await kasten.getByRole('button', { name: KNOPF_JA }).click();
    const ergebnis = page.getByTestId('team-ergebnis');
    await expect(ergebnis).toHaveText(`Neu in deiner Sammlung: Team ${TEAM.name}, Nr. ${ANDERE + 1}`);
    await expect(ergebnis).toBeFocused();
    expect(stand.beitreten).toEqual([
      { code: CODE, einwilligung: true, einwilligung_kennung: KENNUNG, oeffentlich: false },
    ]);
    await keinQuerscrollen(page);

    // Zweites Mal: schon dabei, ohne Frage und ohne zweiten Beitritt
    await page.goto('/');
    await page.goto(`/einladung#${CODE}`);
    await expect(page.getByTestId('team-ergebnis')).toHaveText(`Du bist schon dabei (Nr. ${ANDERE + 1})`);
    await expect(page.locator('app-einladung')).toContainText('Dieser Link zählt für dich nicht noch einmal.');
    await expect(page.getByTestId('team-kasten')).toHaveCount(0);
    expect(stand.beitreten).toHaveLength(1);
    await bild('teams-schon-dabei');

    // Team verlassen: Rückfrage, dann sofort gelöscht
    await page.getByRole('link', { name: 'Zu meinen Teams' }).click();
    const meine = page.getByTestId('meine-teams');
    await expect(meine.getByTestId('team')).toContainText(`Nr. ${ANDERE + 1}`);
    await meine.getByRole('button', { name: `Team verlassen: ${TEAM.name}, Saison ${TEAM.saison}` }).click();
    const dialog = page.getByRole('dialog');
    await expect(dialog).toContainText(`Team ${TEAM.name} verlassen?`);
    await expect(dialog).toContainText('Die Nummer vergeben wir nicht neu.');
    await bild('teams-verlassen-rueckfrage');
    // Abbrechen löscht nichts
    await dialog.getByRole('button', { name: 'Abbrechen' }).click();
    await expect(dialog).toHaveCount(0);
    expect(stand.verlassen).toEqual([]);

    await meine.getByRole('button', { name: /^Team verlassen/ }).click();
    await page.getByRole('dialog').getByRole('button', { name: 'Team verlassen' }).click();
    await expect(meine.getByTestId('team')).toHaveCount(0);
    await expect(meine.getByTestId('leer')).toBeVisible();
    expect(stand.verlassen).toEqual([`m-${ANDERE + 1}`]);
    expect(stand.mitgliedschaften.some((m) => m.konto === 'e2e-konto')).toBe(false);
    await bild('teams-verlassen-leer', true);

    // Danach fragt der Link wieder; die alte Nummer wird nicht neu vergeben
    await page.goto('/');
    await page.goto(`/einladung#${CODE}`);
    await expect(page.getByTestId('team-kasten').getByTestId('team-nummer')).toHaveText(`Du wärst Nr. ${ANDERE + 2}`);
  });

  test('angemeldet mit „Nein“: ohne Team weiter, nichts gespeichert', async ({ page }) => {
    const stand = await ohneStack(page, { konto: 'e2e-konto' });
    await page.goto(`/einladung#${CODE}`);
    await page.getByTestId('team-kasten').getByRole('button', { name: KNOPF_NEIN }).click();
    const ueberschrift = page.getByRole('heading', { name: 'Ohne Team weiter' });
    await expect(ueberschrift).toBeVisible();
    await expect(ueberschrift).toBeFocused();
    expect(stand.beitreten).toEqual([]);
    expect(stand.mitgliedschaften).toHaveLength(ANDERE);
  });

  test('Team nach Gruppe: der Satz direkt über der Frage, erst angemeldet', async ({ page, bild }) => {
    const stand = await ohneStack(page, { art: 'gruppe' });
    await page.goto(`/einladung#${CODE}`);

    // Ohne Konto keine Frage und damit kein Satz
    await expect(page.getByTestId('team-spaeter')).toBeVisible();
    await expect(page.getByTestId('team-gruppe')).toHaveCount(0);

    stand.konto = 'e2e-konto';
    await page.goto('/');
    await page.goto(`/einladung#${CODE}`);
    const kasten = page.getByTestId('team-kasten');
    const satz = kasten.getByTestId('team-gruppe');
    await expect(satz).toHaveText(GRUPPE_SATZ);
    // direkt über der Frage: danach die Sätze vor den Knöpfen
    await expect(satz.locator('xpath=following-sibling::*[1]')).toHaveAttribute('id', 'team-erklaerung');
    await expect(kasten.locator('.team-knoepfe[role="group"]')).toHaveAttribute('aria-describedby', 'team-gruppe team-erklaerung');
    await expect(kasten.getByRole('button', { name: `Ja, speichert, dass ich im Team ${GRUPPE} bin` })).toBeVisible();
    await keinQuerscrollen(page);
    await bild('teams-nach-gruppe-kasten', true);
  });

  test('Schalter teams aus: die Seite wie vor den Teams', async ({ page, bild }) => {
    const stand = await ohneStack(page, { teamsAn: false });
    await page.goto(`/einladung#${CODE}`);
    await expect(page.getByLabel('Mail-Adresse')).toBeVisible();
    await expect(page.getByTestId('team-kasten')).toHaveCount(0);
    await expect(page.locator('app-einladung')).not.toContainText('Team');
    await formularAusfuellen(page);
    await page.getByRole('button', { name: 'Konto anlegen' }).click();
    await expect(page.getByRole('heading', { name: 'Schau in dein Postfach.' })).toBeVisible();
    // Keine Teamfelder in der Anfrage, kein Merker
    expect(stand.einloesen).toEqual([{ code: CODE, email: 'neu@example.org', vorname: 'Erika', nachname: 'Muster' }]);
    expect(await page.evaluate((s) => localStorage.getItem(s), MERKER)).toBeNull();
    await bild('teams-schalter-aus-einloesen');

    // Angemeldet: das Formular wie vorher, kein „Du hast schon ein Konto“, kein Beitritt
    stand.konto = 'e2e-konto';
    await page.goto('/');
    await page.goto(`/einladung#${CODE}`);
    await expect(page.getByLabel('Mail-Adresse')).toBeVisible();
    await expect(page.getByRole('heading', { name: 'Du hast schon ein Konto' })).toHaveCount(0);
    expect(stand.beitreten).toEqual([]);

    // Ohne Schalter keine Karte „Meine Teams“
    await page.goto('/fortschritt?tab=teams');
    await expect(page.getByTestId('meine-teams')).toHaveCount(0);
    await expect(page.getByTestId('teams-leer')).toHaveText('Du bist gerade in keinem Team.');
  });

  test('Schalter teams aus mit eigener Mitgliedschaft: „Meine Teams“ mit Verlassen', async ({ page, bild }) => {
    const stand = await ohneStack(page, { teamsAn: false, konto: 'e2e-konto' });
    const m = mitgliedWerden(stand, 'e2e-konto');
    await page.goto('/fortschritt?tab=teams');
    const meine = page.getByTestId('meine-teams');
    await expect(meine.getByTestId('teams-aus')).toBeVisible();
    await expect(meine.getByTestId('team')).toHaveCount(1);
    await expect(meine.getByTestId('team')).toContainText(`Nr. ${m.nummer}`);
    await bild('teams-schalter-aus-meine-teams', true);

    await meine.getByRole('button', { name: `Team verlassen: ${TEAM.name}, Saison ${TEAM.saison}` }).click();
    await page.getByRole('dialog').getByRole('button', { name: 'Team verlassen' }).click();
    // Die Karte entfernt das Team selbst; ohne Team und bei Schalter aus fehlt sie
    await expect(page.getByTestId('meine-teams')).toHaveCount(0);
    expect(stand.verlassen).toEqual([m.id]);
    expect(stand.mitgliedschaften.some((x) => x.konto === 'e2e-konto')).toBe(false);
    // Neu geladen: der Server antwortet ohne eigene Mitgliedschaft mit 404, die Karte bleibt weg
    await page.reload();
    await expect(page.getByTestId('meine-teams')).toHaveCount(0);
    await expect(page.getByTestId('teams-leer')).toHaveText('Du bist gerade in keinem Team.');
  });
});
