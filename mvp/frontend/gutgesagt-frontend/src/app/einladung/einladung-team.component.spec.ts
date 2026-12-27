import { Location } from '@angular/common';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { provideNoopAnimations } from '@angular/platform-browser/animations';
import { ActivatedRoute, Router, provideRouter } from '@angular/router';
import { EinladungComponent } from './einladung.component';
import { environment } from '../../environments/environment';
import { TeamBeimPruefen } from '../shared/einladung/team-einladung';
import { TEAM_MERKER_SCHLUESSEL, teamMerkerAblegen, teamMerkerLesen } from './team-merker';
import { VERHALTENSREGELN } from '../shared/leitbild';
import { BuehneService } from '../shared/buehne/buehne.service';
import { of, throwError, Observable } from 'rxjs';
import { HaeppchenGeraet } from '../haeppchen/haeppchen-geraet';
import { HaeppchenService, HaeppchenWoche } from '../services/haeppchen.service';

const URL = `${environment.baseUrl}/api/v1/einladungen`;
const SITZUNG = `${environment.baseUrl}/api/check-session`;
const FUNKTIONEN = `${environment.baseUrl}/api/v1/funktionen`;
const OFFENE = `${environment.baseUrl}/api/v1/teams/offene-einladungen`;

function team(anders: Partial<TeamBeimPruefen> = {}): TeamBeimPruefen {
  return {
    name: 'BDK 26 Berlin',
    motiv: 'vogel',
    saison: '2026',
    mitglieder: 36,
    naechste_nummer: 37,
    eigene_nummer: null,
    einwilligung_kennung: 'team-2026-11-26',
    einwilligung_text: 'Ich willige ausdrücklich ein, dass Gut gesagt an meinem Konto speichert, dass ich im Team BDK 26 Berlin bin …',
    knopf_ja: 'Ja, speichert, dass ich im Team BDK 26 Berlin bin',
    knopf_nein: 'Nein, ohne Team weiter',
    oeffentlich_kennung: null,
    oeffentlich_text: null,
    ...anders,
  };
}

const OEFFENTLICH = {
  oeffentlich_kennung: 'team-oeffentlich-2026-11-25',
  oeffentlich_text: 'Ich willige ausdrücklich ein, dass andere Angemeldete an meinem Namen sehen …',
};

describe('EinladungComponent mit Team', () => {
  let fixture: ComponentFixture<EinladungComponent>;
  let http: HttpTestingController;
  let router: Router;
  let woche: jasmine.Spy<() => Observable<HaeppchenWoche | null>>;
  let geuebt: number;

  function starten(fragment: string | null) {
    TestBed.configureTestingModule({
      imports: [EinladungComponent],
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        provideNoopAnimations(),
        provideRouter([]),
        { provide: ActivatedRoute, useValue: { snapshot: { fragment } } },
        { provide: HaeppchenService, useValue: { woche } },
        { provide: HaeppchenGeraet, useValue: { geuebt: () => geuebt } },
      ],
    });
    fixture = TestBed.createComponent(EinladungComponent);
    http = TestBed.inject(HttpTestingController);
    router = TestBed.inject(Router);
    spyOn(router, 'navigate').and.resolveTo(true);
    fixture.detectChanges();
  }

  beforeEach(() => {
    localStorage.clear();
    woche = jasmine.createSpy('woche').and.returnValue(of(null));
    geuebt = 0;
  });

  afterEach(() => {
    http.verify();
    localStorage.clear();
  });

  function el(): HTMLElement {
    return fixture.nativeElement as HTMLElement;
  }

  function pruefen(
    antwort: { einloesbar: boolean; team: TeamBeimPruefen | null },
    angemeldet = false,
    offen: { code: string; team: TeamBeimPruefen }[] = [],
  ) {
    const anfrage = http.expectOne(`${URL}/pruefen`);
    expect(anfrage.request.body).toEqual({ code: 'Code123' });
    anfrage.flush(antwort);
    http.expectOne(SITZUNG).flush({ isAuthenticated: angemeldet });
    // Angemeldet fragt die Seite einmal nach offenen Einladungen
    http.match(OFFENE).forEach((r) => r.flush({ einladungen: offen }));
    fixture.detectChanges();
  }

  function knopf(testid: string): HTMLButtonElement {
    return el().querySelector<HTMLButtonElement>(`[data-testid="${testid}"]`)!;
  }

  function klick(testid: string) {
    knopf(testid).click();
    fixture.detectChanges();
  }

  /** Antwort auf „Nein“; der Code steht im Rumpf, nie im Pfad. */
  function neinBeantworten(code = 'Code123') {
    const anfrage = http.expectOne(`${OFFENE}/ablehnen`);
    expect(anfrage.request.method).toBe('POST');
    expect(anfrage.request.body).toEqual({ code });
    anfrage.flush(null, { status: 204, statusText: 'No Content' });
    fixture.detectChanges();
  }

  function liste(einladungen: { code: string; team: TeamBeimPruefen }[]) {
    http.expectOne(OFFENE).flush({ einladungen });
    fixture.detectChanges();
  }

  function formularAusfuellen() {
    const c = fixture.componentInstance;
    c.email = 'neu@example.org';
    c.vorname = 'Anna';
    c.nachname = 'Beispiel';
  }

  describe('Team nach Gruppe', () => {
    const SATZ =
      'Dieses Team ist mit Zustimmung von Netzfeuerwehr nach ihr benannt. Verantwortlich für Gut gesagt ist allein die Netzbegrünung; Netzfeuerwehr bekommt keine Daten über dich.';
    const NACH_GRUPPE = {
      name: 'Netzfeuerwehr',
      art: 'gruppe' as const,
      knopf_ja: 'Ja, speichert, dass ich im Team Netzfeuerwehr bin',
      einwilligung_text: 'Ich willige ausdrücklich ein, dass Gut gesagt an meinem Konto speichert, dass ich im Team Netzfeuerwehr bin …',
    };

    function satzDirektUeberDerFrage() {
      const satz = el().querySelector('[data-testid="team-gruppe"]')!;
      expect(satz.textContent!.trim()).toBe(SATZ);
      // direkt über der Frage: das nächste Element sind die Sätze vor den Knöpfen
      expect(satz.nextElementSibling?.id).toBe('team-erklaerung');
      expect(satz.compareDocumentPosition(knopf('team-ja'))).toBe(Node.DOCUMENT_POSITION_FOLLOWING);
      expect(el().querySelector('.team-knoepfe[role="group"]')!.getAttribute('aria-describedby')).toBe(
        'team-gruppe team-erklaerung',
      );
    }

    it('angemeldet beitreten: zeigt den Satz wortgleich direkt über der Frage', () => {
      starten('Code123');
      pruefen({ einloesbar: true, team: team(NACH_GRUPPE) }, true);

      // wirklich der angemeldete Weg: kein Hinweis „Hast du schon ein Konto?“, kein Formular
      expect(el().querySelector('[data-testid="team-schon-konto"]')).toBeNull();
      expect(el().querySelector('input[type="email"]')).toBeNull();
      satzDirektUeberDerFrage();
    });

    it('Team nach Anlass, Ort oder Saison: kein Satz', () => {
      starten('Code123');
      pruefen({ einloesbar: true, team: team({ art: 'anlass' }) }, true);

      expect(el().querySelector('[data-testid="team-gruppe"]')).toBeNull();
      expect(el().textContent).not.toContain('nach ihr benannt');
      expect(el().querySelector('.team-knoepfe[role="group"]')!.getAttribute('aria-describedby')).toBe(
        'team-erklaerung',
      );
    });

    it('angemeldet ohne Art: kein Satz', () => {
      starten('Code123');
      pruefen({ einloesbar: true, team: team() }, true);

      expect(el().querySelector('[data-testid="team-schon-konto"]')).toBeNull();
      expect(el().querySelector('[data-testid="team-gruppe"]')).toBeNull();
    });
  });

  describe('Kurzwortlaut (team-2026-11-28)', () => {
    const KURZ =
      'Gut gesagt speichert auf Wunsch an deinem Konto: Team BDK 26 Berlin, Nummer, Beitrittstag. Weil wir grüne Argumente sammeln, lässt das auf deine politische Haltung und deinen Ort schließen. Du zählst zur Teamsumme. Widerruf jederzeit: „Meine Teams“ → „Team verlassen“, wir löschen sofort.';

    function beschreibung(): string | null {
      return el().querySelector('.team-knoepfe[role="group"]')!.getAttribute('aria-describedby');
    }

    it('zeigt den Wortlaut vom Server ganz vor den Knöpfen; danach Verweis und Aufklapper', () => {
      starten('Code123');
      pruefen({ einloesbar: true, team: team({ einwilligung_kennung: 'team-2026-11-28', einwilligung_text: KURZ }) }, true);

      const text = el().querySelector<HTMLElement>('#team-erklaerung')!;
      expect(text.textContent!.trim()).toBe(KURZ);
      expect(text.closest('details')).toBeNull();
      expect(text.compareDocumentPosition(knopf('team-ja'))).toBe(Node.DOCUMENT_POSITION_FOLLOWING);
      expect(beschreibung()).toBe('team-erklaerung');
      // Sichtbar unter den Knöpfen: der Verweis auf die Datenschutzerklärung, nicht im Aufklapper
      const dse = el().querySelector('[data-testid="team-datenschutz"]')!;
      expect(dse.textContent!.replace(/\s+/g, ' ').trim()).toBe('Mehr dazu in der Datenschutzerklärung unter „Teams“.');
      expect(dse.closest('details')).toBeNull();
      expect(knopf('team-nein').compareDocumentPosition(dse)).toBe(Node.DOCUMENT_POSITION_FOLLOWING);
      // Im Aufklapper wortgleich die beiden Sätze aus der juristischen Prüfung
      const aufklapper = el().querySelector<HTMLDetailsElement>('[data-testid="team-aufklapper"]')!;
      expect(aufklapper.open).toBeFalse();
      expect(Array.from(aufklapper.querySelectorAll('p')).map((p) => p.textContent!.trim())).toEqual([
        'Das siehst nur du, auf der Seite „Fortschritt“ im Reiter „Teams“.',
        'Was bis zum Widerruf geschah, bleibt rechtmäßig.',
      ]);
      // Der frühere Vertrauenssatz steht im Kurzwortlaut („Du zählst zur Teamsumme.“), nicht doppelt
      expect(el().textContent).not.toContain('Beitreten heißt');
    });

    it('Einladung mit Team fragt /funktionen nicht mehr', () => {
      starten('Code123');
      pruefen({ einloesbar: true, team: team({ art: 'anlass' }) });

      http.expectNone(FUNKTIONEN);
    });
  });

  describe('ohne Konto', () => {
    it('zeigt ein Emoji-Motiv groß, mit dem Namen vom Server als Alt-Text', () => {
      starten('Code123');
      pruefen({ einloesbar: true, team: { ...team(), motiv: '🚲', motiv_name: 'Fahrrad' } });

      const scheibe = el().querySelector('[data-testid="team-motiv"]')!;
      const emoji = scheibe.querySelector<HTMLElement>('[data-testid="motiv-emoji"]')!;
      expect(emoji.textContent!.trim()).toBe('🚲');
      expect(emoji.getAttribute('aria-label')).toBe('Motiv Fahrrad');
      expect(emoji.style.fontSize).toBe('48px');
      expect(scheibe.querySelector('img')).toBeNull();
    });

    it('zeigt Kopf, Bildfolge und den Hinweis auf später, aber keine Frage und keine Einwilligung', () => {
      starten('Code123');
      pruefen({ einloesbar: true, team: team(OEFFENTLICH) });

      const kasten = el().querySelector('[data-testid="team-kasten"]')!;
      // Mit Team kein Kartentitel; der Kopf des Teams trägt die Seite
      expect(el().textContent).not.toContain('Einladung zu Gut gesagt');
      const held = kasten.querySelector('[data-testid="team-held"]')!;
      expect(Array.from(held.querySelectorAll('p')).map((p) => p.textContent!.trim())).toEqual([
        'Willkommen im Team',
        'BDK 26 Berlin',
        'Du wärst Nr. 37',
        'Gut gesagt: grüne Antworten, gemeinsam geschärft – fürs Netz, den Stammtisch und das Familienessen.',
      ]);
      expect(kasten.getAttribute('aria-labelledby')).toBe('team-vorzeile team-held-name');
      // Bildfolge Konto → Team → fertig, „jetzt“ beim Konto, die Zeichen nur Zierde
      const schritte = kasten.querySelector('ol[aria-label="Schritte"]')!;
      expect(Array.from(schritte.querySelectorAll('li:not([aria-hidden])')).map((li) => li.textContent!.trim())).toEqual([
        '✉️Konto',
        'Team',
        '✓fertig',
      ]);
      expect(schritte.querySelector('[aria-current="step"]')!.textContent).toContain('Konto');
      expect(schritte.querySelectorAll('.team-schritt-kreis:not([aria-hidden="true"])').length).toBe(0);
      // Motiv groß: Bild mit Namen als Alt-Text
      const bild = held.querySelector('img')!;
      expect(bild.getAttribute('src')).toBe('/meilensteine/vogel.svg');
      expect(bild.getAttribute('alt')).toBe('Motiv Vogel');
      // Wer schon ein Konto hat: am Anfang des Formulars zur Anmeldung
      const schonKonto = el().querySelector('[data-testid="team-schon-konto"]')!;
      expect(schonKonto.textContent!.replace(/\s+/g, ' ').trim()).toBe('Schon ein Konto? Erst anmelden, dann fragen wir dich gleich.');
      // Kein Ja/Nein, kein Häkchen, kein Wortlaut ohne Konto
      for (const testid of ['team-ja', 'team-nein', 'team-frage', 'team-oeffentlich', 'team-wortlaut-text', 'team-aufklapper']) {
        expect(el().querySelector(`[data-testid="${testid}"]`)).withContext(testid).toBeNull();
      }
      const spaeter = el().querySelector('[data-testid="team-spaeter"]')!;
      expect(spaeter.textContent!.replace(/\s+/g, ' ').trim()).toBe(
        'Ob du ins Team BDK 26 Berlin willst, fragen wir dich, wenn du angemeldet bist. Wird dabei ein neues Konto ' +
          'angelegt, merken wir uns daran, dass diese Team-Einladung noch offen ist, bis du antwortest; sonst löschen ' +
          'wir das spätestens am 15. Tag.',
      );
      expect(spaeter.closest('form')).not.toBeNull();
      expect(spaeter.compareDocumentPosition(el().querySelector('[data-testid="konto-anlegen"]')!)).toBe(
        Node.DOCUMENT_POSITION_FOLLOWING,
      );
      expect(el().querySelector('[role="status"]')?.textContent).toContain('Einladung ins Team BDK 26 Berlin gefunden');
    });

    it('legt ohne Team-Antwort an, merkt sich nur den Code und sagt, dass später gefragt wird', () => {
      starten('Code123');
      pruefen({ einloesbar: true, team: team() });
      // Vor dem Absenden ist nichts gespeichert, auch nicht im Browser
      expect(localStorage.getItem(TEAM_MERKER_SCHLUESSEL)).toBeNull();

      formularAusfuellen();
      fixture.componentInstance.einloesen();
      const anfrage = http.expectOne(`${URL}/einloesen`);
      expect(anfrage.request.body).toEqual({ code: 'Code123', email: 'neu@example.org', vorname: 'Anna', nachname: 'Beispiel' });
      anfrage.flush({ success: true }, { status: 202, statusText: 'Accepted' });
      fixture.detectChanges();

      const nachMail = el().querySelector('[data-testid="team-nach-mail"]')!;
      expect(nachMail.textContent!.replace(/\s+/g, ' ').trim()).toBe(
        'Noch ist nicht gespeichert, dass du in diesem Team bist. Nach deiner ersten Anmeldung fragen wir dich. ' +
          'Kommt keine Frage, etwa weil du schon ein Konto hattest, öffne den Link der Einladung angemeldet noch ' +
          'einmal. Gilt er dann nicht mehr, frag nach einem neuen.',
      );
      // „Schon ein Konto“ steht beim Teamlink nur einmal
      const seite = el().textContent!.replace(/\s+/g, ' ');
      expect(seite).toContain('Auch dort nichts? Dann melde dich an');
      expect(seite.match(/schon ein Konto/g)!.length).toBe(1);
      const link = Array.from(el().querySelectorAll('a')).find((a) => a.textContent?.includes('melde dich an'))!;
      link.click();
      expect(router.navigate).toHaveBeenCalledWith(['/login'], { queryParams: { returnUrl: '/einladung' } });
      expect(teamMerkerLesen()).toEqual({ code: 'Code123' });
      expect(localStorage.getItem(TEAM_MERKER_SCHLUESSEL)).not.toContain('BDK');
    });

    it('Schalter aus (kein Team in /pruefen): kein Kasten, kein Hinweis, kein Merker', () => {
      starten('Code123');
      pruefen({ einloesbar: true, team: null });

      expect(el().querySelector('[data-testid="team-kasten"]')).toBeNull();
      expect(el().querySelector('[data-testid="team-spaeter"]')).toBeNull();
      formularAusfuellen();
      fixture.componentInstance.einloesen();
      const anfrage = http.expectOne(`${URL}/einloesen`);
      expect(Object.keys(anfrage.request.body)).toEqual(['code', 'email', 'vorname', 'nachname']);
      anfrage.flush({ success: true }, { status: 202, statusText: 'Accepted' });
      fixture.detectChanges();

      expect(teamMerkerLesen()).toBeNull();
      expect(el().querySelector('[data-testid="team-nach-mail"]')).toBeNull();
    });

    it('„melde dich an“ merkt nur den Code und führt mit Rücksprungziel ohne Code zur Anmeldung', () => {
      starten('Code123');
      pruefen({ einloesbar: true, team: team() });

      const link = Array.from(el().querySelectorAll('a')).find((a) => a.textContent?.includes('Erst anmelden'))!;
      link.click();

      expect(teamMerkerLesen()).toEqual({ code: 'Code123' });
      expect(router.navigate).toHaveBeenCalledWith(['/login'], { queryParams: { returnUrl: '/einladung' } });
    });

    it('lässt den Merker liegen, solange niemand angemeldet ist', () => {
      teamMerkerAblegen({ code: 'Code123' });
      starten('Code123');
      pruefen({ einloesbar: true, team: team() });

      expect(teamMerkerLesen()).not.toBeNull();
    });

    it('nimmt den Code nach dem Lesen aus der Adresszeile, ohne neuen Verlaufseintrag', () => {
      // Am Prototyp: TestBed darf vor starten() noch nichts anlegen.
      const ersetzen = spyOn(Location.prototype, 'replaceState');
      const gehen = spyOn(Location.prototype, 'go');
      const pfad = spyOn(Location.prototype, 'path').and.returnValue('/einladung');
      starten('Code123');

      expect(ersetzen).toHaveBeenCalledTimes(1);
      expect(ersetzen.calls.mostRecent().args.slice(0, 2)).toEqual(['/einladung', '']);
      expect(pfad).toHaveBeenCalledWith(false);
      expect(gehen).not.toHaveBeenCalled();
      // Er liegt jetzt im Verlaufseintrag
      expect(ersetzen.calls.mostRecent().args[2]).toEqual(jasmine.objectContaining({ einladungCode: 'Code123' }));
      // Der Code lebt in der Seite weiter
      pruefen({ einloesbar: true, team: team() });
      formularAusfuellen();
      fixture.componentInstance.einloesen();
      const anfrage = http.expectOne(`${URL}/einloesen`);
      expect(anfrage.request.body.code).toBe('Code123');
      anfrage.flush({ success: true }, { status: 202, statusText: 'Accepted' });
    });
  });

  describe('Code im Verlaufseintrag (Neuladen, Zurück)', () => {
    function verlauf(zustand: unknown) {
      spyOn(Location.prototype, 'getState').and.returnValue(zustand);
      return spyOn(Location.prototype, 'replaceState');
    }

    it('startet ohne Fragment mit dem Code aus dem Verlaufseintrag', () => {
      verlauf({ einladungCode: 'Code123' });
      starten(null);
      pruefen({ einloesbar: true, team: team() }, true);

      expect(el().querySelector('[data-testid="team-ja"]')).not.toBeNull();
    });

    it('legt den Code ab und behält, was schon im Zustand steht', () => {
      const ersetzen = verlauf({ navigationId: 3 });
      starten('Code123');

      expect(ersetzen.calls.mostRecent().args[2]).toEqual({ navigationId: 3, einladungCode: 'Code123' });
      pruefen({ einloesbar: true, team: team() });
    });

    it('nimmt den Code aus dem Fragment vor dem im Zustand', () => {
      const ersetzen = verlauf({ einladungCode: 'Alt456' });
      starten('Code123');

      expect(ersetzen.calls.mostRecent().args[2]).toEqual({ einladungCode: 'Code123' });
      pruefen({ einloesbar: true, team: team() });
    });

    it('„Nein“ nimmt den Code heraus: Neuladen fragt nicht noch einmal', () => {
      const ersetzen = verlauf({ navigationId: 3, einladungCode: 'Code123' });
      starten(null);
      pruefen({ einloesbar: true, team: team() }, true);

      fixture.componentInstance.wahl('nein');
      neinBeantworten();

      expect(ersetzen.calls.mostRecent().args[2]).toEqual({ navigationId: 3 });
    });

    it('„Anderen Link einfügen“ nimmt den Code wieder heraus', () => {
      const ersetzen = verlauf({ navigationId: 3, einladungCode: 'Code123' });
      starten(null);
      pruefen({ einloesbar: false, team: null });

      fixture.componentInstance.andererLink();
      fixture.detectChanges();

      expect(ersetzen.calls.mostRecent().args[2]).toEqual({ navigationId: 3 });
    });
  });

  describe('angemeldet', () => {
    it('zeigt statt des Formulars die Frage und tritt nach „Ja“ bei: neu in der Sammlung', async () => {
      starten('Code123');
      pruefen({ einloesbar: true, team: team() }, true);

      expect(el().querySelector('input[type="email"]')).toBeNull();
      expect(el().querySelector('[data-testid="team-kasten"]')).not.toBeNull();
      expect(el().textContent).toContain('Du wärst Nr. 37');
      // Angemeldet: keine Bildfolge mit „Konto“ und kein Hinweis zur Anmeldung
      expect(el().querySelector('[data-testid="team-schritte"]')).toBeNull();
      expect(el().querySelector('[data-testid="team-schon-konto"]')).toBeNull();
      // Die Frage steht wie bisher im Team-Bereich unter dem Kopf, kein Formular drumherum
      const frage = el().querySelector('[data-testid="team-frage"]')!;
      expect(frage.closest('[data-testid="team-kasten"]')).not.toBeNull();
      expect(el().querySelector('form')).toBeNull();
      expect(el().querySelectorAll('[data-testid="team-frage"]').length).toBe(1);

      klick('team-ja');
      const anfrage = http.expectOne(`${URL}/beitreten`);
      expect(anfrage.request.body).toEqual({
        code: 'Code123',
        einwilligung: true,
        einwilligung_kennung: 'team-2026-11-26',
        oeffentlich: false,
      });
      expect(knopf('team-ja').disabled).toBeTrue();
      anfrage.flush({ team: { name: 'BDK 26 Berlin', motiv: 'vogel', saison: '2026' }, nummer: 37, neu: true });
      fixture.detectChanges();
      await fixture.whenStable();

      const titel = el().querySelector('[data-testid="team-ergebnis"]')!;
      expect(titel.textContent?.trim()).toBe('Neu in deiner Sammlung: Team BDK 26 Berlin, Nr. 37');
      expect(document.activeElement).toBe(titel);
      // „Neu in deiner Sammlung“ nur einmal, in der Überschrift; das Ticket nennt Team und Nummer (UX-Check 28.11.)
      expect(el().textContent!.match(/Neu in deiner Sammlung/g)?.length).toBe(1);
      const ticket = el().querySelector('.team-ticket-text')!;
      expect(Array.from(ticket.children).map((teil) => teil.textContent?.replace(/\s+/g, ' ').trim()))
        .toEqual(['Team BDK 26 Berlin', 'Deine Nummer Nr. 37']);
      expect(el().querySelector('img')?.getAttribute('alt')).toBe('Motiv Vogel');
      expect(el().textContent).toContain('Zu meinen Teams');
      // Nach dem Beitritt hat „Antwort suchen“ das Wort: der Neu-Punkt samt Sprechblase schweigt (#1047)
      expect(TestBed.inject(BuehneService).hatDasWort('einladung')()).toBeTrue();
      expect(TestBed.inject(BuehneService).leise(() => true)()).toBeFalse();
    });

    it('macht nach dem Beitreten „Antwort suchen“ zum Hauptknopf, „Zu meinen Teams“ zum zweiten (UX-Review 25.11.)', () => {
      starten('Code123');
      pruefen({ einloesbar: true, team: team() }, true);
      klick('team-ja');
      http
        .expectOne(`${URL}/beitreten`)
        .flush({ team: { name: 'BDK 26 Berlin', motiv: 'vogel', saison: '2026' }, nummer: 37, neu: true });
      fixture.detectChanges();

      const knoepfe = Array.from(el().querySelectorAll<HTMLAnchorElement>('.team-knoepfe a'));
      expect(knoepfe.map((k) => k.textContent?.trim())).toEqual(['Antwort suchen', 'Zu meinen Teams']);
      expect(knoepfe[0].hasAttribute('mat-raised-button')).toBeTrue();
      expect(knoepfe[0].getAttribute('href')).toBe('/search#suchen');
      expect(knoepfe[1].hasAttribute('mat-stroked-button')).toBeTrue();
      expect(knoepfe[1].getAttribute('href')).toBe('/fortschritt?tab=teams');
      const satz = el().querySelector('[data-testid="erster-spruch-satz"]')?.textContent ?? '';
      expect(satz).toContain('Was hat dich zuletzt sprachlos gemacht?');
      // Gewinn ohne Versprechen: Zum Start der Vorhut ist der Bestand noch klein
      expect(satz).not.toMatch(/meist|immer|verfehlt/i);
    });

    describe('erste Übung', () => {
      const WOCHE = { woche: '2026-12-21', haeppchen: [{ art: 'antworten' }], regeln_gesamt: 1 } as unknown as HaeppchenWoche;

      function beitreten(neu = true) {
        starten('Code123');
        pruefen({ einloesbar: true, team: team() }, true);
        klick('team-ja');
        http
          .expectOne(`${URL}/beitreten`)
          .flush({ team: { name: 'BDK 26 Berlin', motiv: 'vogel', saison: '2026' }, nummer: 37, neu });
        fixture.detectChanges();
      }

      const uebung = () => el().querySelector<HTMLAnchorElement>('[data-testid="erste-uebung"]');

      it('ist der dritte, nachrangige Knopf zum Üben', () => {
        woche.and.returnValue(of(WOCHE));
        beitreten();

        const knoepfe = Array.from(el().querySelectorAll<HTMLAnchorElement>('.team-knoepfe a'));
        expect(knoepfe.map((k) => k.textContent?.trim()))
          .toEqual(['Antwort suchen', 'Zu meinen Teams', 'Erste Übung (1 Minute)']);
        expect(uebung()!.hasAttribute('mat-stroked-button')).toBeTrue();
        expect(uebung()!.getAttribute('href')).toBe('/ueben');
      });

      it('steht auch nach dem Rücksprung vom Anlegen des Kontos da, sobald beigetreten', () => {
        woche.and.returnValue(of(WOCHE));
        teamMerkerAblegen({ code: 'Code123' });
        starten('Code123');
        pruefen({ einloesbar: true, team: team() }, true);
        klick('team-ja');
        http
          .expectOne(`${URL}/beitreten`)
          .flush({ team: { name: 'BDK 26 Berlin', motiv: 'vogel', saison: '2026' }, nummer: 37, neu: true });
        fixture.detectChanges();

        expect(uebung()).not.toBeNull();
      });

      it('fehlt ohne Häppchen (Schalter aus, diese Woche keins)', () => {
        for (const antwort of [null, { ...WOCHE, haeppchen: [] }]) {
          TestBed.resetTestingModule();
          woche.and.returnValue(of(antwort));
          beitreten();
          expect(uebung()).toBeNull();
        }
      });

      it('fehlt, wenn die Häppchen nicht ladbar sind', () => {
        woche.and.returnValue(throwError(() => ({ status: 503 })));
        beitreten();

        expect(uebung()).toBeNull();
      });

      it('fehlt und fragt nicht, wenn dieses Gerät schon geübt hat', () => {
        geuebt = 2;
        woche.and.returnValue(of(WOCHE));
        beitreten();

        expect(uebung()).toBeNull();
        expect(woche).not.toHaveBeenCalled();
      });

      it('fehlt und fragt nicht, wer schon dabei ist', () => {
        woche.and.returnValue(of(WOCHE));
        beitreten(false);

        expect(uebung()).toBeNull();
        expect(woche).not.toHaveBeenCalled();
      });
    });

    it('zeigt neu im Team die vier Verhaltensregeln kurz, je eine Zeile mit Emoji, ohne Bestätigungsklick (14.12.2026)', () => {
      starten('Code123');
      pruefen({ einloesbar: true, team: team() }, true);
      klick('team-ja');
      http
        .expectOne(`${URL}/beitreten`)
        .flush({ team: { name: 'BDK 26 Berlin', motiv: 'vogel', saison: '2026' }, nummer: 37, neu: true });
      fixture.detectChanges();

      const block = el().querySelector('[data-testid="verhaltensregeln"]')!;
      expect(block.querySelector('h3')?.textContent?.trim()).toBe('So gehen wir miteinander um');
      const zeilen = Array.from(block.querySelectorAll('li')).map((li) => li.textContent?.trim());
      expect(zeilen).toEqual(VERHALTENSREGELN.map((r) => `${['antwort', 'finden'].includes(r.emoji) ? '' : r.emoji}${r.text}`));
      expect(block.querySelector('li .anker')?.getAttribute('aria-hidden')).toBe('true');
      expect(block.querySelectorAll('button, input').length).toBe(0);
    });

    it('schickt die zweite Frage mit, wenn sie angehakt ist', () => {
      starten('Code123');
      pruefen({ einloesbar: true, team: team(OEFFENTLICH) }, true);
      fixture.componentInstance.teamOeffentlich = true;
      klick('team-ja');

      const anfrage = http.expectOne(`${URL}/beitreten`);
      expect(anfrage.request.body.oeffentlich).toBeTrue();
      expect(anfrage.request.body.oeffentlich_kennung).toBe('team-oeffentlich-2026-11-25');
      anfrage.flush({ team: { name: 'BDK 26 Berlin', motiv: 'vogel', saison: '2026' }, nummer: 37, neu: true });
      fixture.detectChanges();

      // Wer die Anzeige am Namen gewählt hat, liest nicht „Nur du siehst sie“ (Review #973)
      const sichtbar = el().querySelector('[data-testid="team-sichtbarkeit"]')?.textContent ?? '';
      expect(sichtbar).toContain('Andere Angemeldete sehen sie an deinem Namen.');
      expect(sichtbar).not.toContain('Nur du siehst sie');
    });

    it('ohne die zweite Frage: „Nur du siehst sie“ nach dem Beitritt', () => {
      starten('Code123');
      pruefen({ einloesbar: true, team: team(OEFFENTLICH) }, true);
      klick('team-ja');
      http
        .expectOne(`${URL}/beitreten`)
        .flush({ team: { name: 'BDK 26 Berlin', motiv: 'vogel', saison: '2026' }, nummer: 37, neu: true });
      fixture.detectChanges();

      expect(el().querySelector('[data-testid="team-sichtbarkeit"]')?.textContent).toContain('Nur du siehst sie.');
    });

    it('meldet „schon dabei“ mit der vorhandenen Nummer, wenn /beitreten neu=false sagt', () => {
      starten('Code123');
      pruefen({ einloesbar: true, team: team() }, true);
      klick('team-ja');
      http
        .expectOne(`${URL}/beitreten`)
        .flush({ team: { name: 'BDK 26 Berlin', motiv: 'vogel', saison: '2026' }, nummer: 12, neu: false });
      fixture.detectChanges();

      expect(el().querySelector('[data-testid="team-ergebnis"]')?.textContent?.trim()).toBe('Du bist schon dabei (Nr. 12)');
      expect(el().textContent).toContain('zählt für dich nicht noch einmal');
      // Auch hier zuerst die Suche
      expect(el().querySelector('.team-knoepfe a')?.textContent?.trim()).toBe('Antwort suchen');
      // Die Regeln kennt, wer schon dabei ist
      expect(el().querySelector('[data-testid="verhaltensregeln"]')).toBeNull();
    });

    it('zeigt „schon dabei“ ohne Frage und ohne Anfrage, wenn /pruefen die eigene Nummer kennt', () => {
      starten('Code123');
      pruefen({ einloesbar: true, team: team({ eigene_nummer: 5 }) }, true);

      http.expectNone(`${URL}/beitreten`);
      expect(el().querySelector('[data-testid="team-kasten"]')).toBeNull();
      expect(el().querySelector('[data-testid="team-ergebnis"]')?.textContent?.trim()).toBe('Du bist schon dabei (Nr. 5)');
    });

    it('speichert nach „Nein“ nichts und sagt das', () => {
      starten('Code123');
      pruefen({ einloesbar: true, team: team() }, true);
      klick('team-nein');
      neinBeantworten();

      http.expectNone(`${URL}/beitreten`);
      expect(el().textContent).toContain('Ohne Team weiter');
      expect(el().textContent).toContain('wir speichern kein Team');
    });

    it('Einladung ohne Team bei wirksamem Schalter: Hinweis statt Formular', () => {
      starten('Code123');
      pruefen({ einloesbar: true, team: null }, true);
      http.expectOne(FUNKTIONEN).flush({ funktionen: { teams: true } });
      fixture.detectChanges();

      expect(el().querySelector('input[type="email"]')).toBeNull();
      expect(el().textContent).toContain('Du hast schon ein Konto');
    });

    it('Schalter teams aus: die Seite bleibt wie vorher, mit Formular', () => {
      starten('Code123');
      pruefen({ einloesbar: true, team: null }, true);
      http.expectOne(FUNKTIONEN).flush({ funktionen: { teams: false } });
      fixture.detectChanges();

      expect(el().querySelector('input[type="email"]')).not.toBeNull();
      expect(el().textContent).not.toContain('Du hast schon ein Konto');
    });

    for (const [status, text] of [
      [410, 'gilt nicht'],
      [409, 'Du hast schon ein Konto'],
      [404, 'Du hast schon ein Konto'],
      [429, 'Viertelstunde'],
      [401, 'nicht mehr angemeldet'],
      [500, 'hat nicht geklappt'],
    ] as const) {
      it(`sagt bei ${status} von /beitreten, woran es liegt`, () => {
        starten('Code123');
        pruefen({ einloesbar: true, team: team() }, true);
        klick('team-ja');
        http.expectOne(`${URL}/beitreten`).flush('nein', { status, statusText: 'Fehler' });
        fixture.detectChanges();

        expect(el().textContent).toContain(text);
      });
    }

    it('holt bei 422 an der Kennung von /beitreten den neuen Wortlaut selbst und fragt noch einmal', () => {
      starten('Code123');
      pruefen({ einloesbar: true, team: team() }, true);
      klick('team-ja');
      http
        .expectOne(`${URL}/beitreten`)
        .flush(
          { detail: [{ loc: ['body', 'einwilligung_kennung'], msg: 'Unbekannter Wortlaut' }] },
          { status: 422, statusText: 'Unprocessable Entity' },
        );
      pruefen({ einloesbar: true, team: team({ einwilligung_text: 'Neuer Wortlaut für Team BDK 26 Berlin' }) }, true);

      expect(el().querySelector('[data-testid="team-wortlaut-neu"]')?.textContent).toContain('Gespeichert ist noch nichts');
      expect(el().textContent).toContain('Neuer Wortlaut für Team BDK 26 Berlin');
      expect(el().textContent).not.toContain('hat nicht geklappt');

      klick('team-ja');
      expect(http.expectOne(`${URL}/beitreten`).request.body.einwilligung_kennung).toBe('team-2026-11-26');
    });

    it('führt nach einem Fehler zurück zur Frage', () => {
      starten('Code123');
      pruefen({ einloesbar: true, team: team() }, true);
      klick('team-ja');
      http.expectOne(`${URL}/beitreten`).flush('kaputt', { status: 500, statusText: 'Fehler' });
      fixture.detectChanges();

      Array.from(el().querySelectorAll('button')).find((b) => b.textContent?.includes('Zurück zur Frage'))!.click();
      fixture.detectChanges();
      expect(el().querySelector('[data-testid="team-kasten"]')).not.toBeNull();
    });
  });

  describe('Rücksprung nach dem Anlegen', () => {
    const BEIGETRETEN = { team: { name: 'BDK 26 Berlin', motiv: 'vogel', saison: '2026' }, nummer: 38, neu: true };

    it('fragt mit dem Code aus dem Merker und sendet nichts von selbst', () => {
      teamMerkerAblegen({ code: 'Code123' });
      starten(null);
      pruefen({ einloesbar: true, team: team(OEFFENTLICH) }, true);

      http.expectNone(`${URL}/beitreten`);
      // nichts vorausgewählt, auch die zweite Frage nicht
      expect(fixture.componentInstance.teamOeffentlich).toBeFalse();
      // Neuladen vor der Antwort darf den Code nicht verlieren
      expect(teamMerkerLesen()).toEqual({ code: 'Code123' });

      klick('team-ja');
      const anfrage = http.expectOne(`${URL}/beitreten`);
      expect(anfrage.request.body).toEqual({
        code: 'Code123',
        einwilligung: true,
        einwilligung_kennung: 'team-2026-11-26',
        oeffentlich: false,
      });
      anfrage.flush(BEIGETRETEN);
      fixture.detectChanges();

      expect(el().textContent).toContain('Neu in deiner Sammlung: Team BDK 26 Berlin, Nr. 38');
      expect(teamMerkerLesen()).toBeNull();
    });

    it('behält den Merker nach einem Fehler beim Beitreten', () => {
      teamMerkerAblegen({ code: 'Code123' });
      starten(null);
      pruefen({ einloesbar: true, team: team() }, true);
      klick('team-ja');
      http.expectOne(`${URL}/beitreten`).flush('kaputt', { status: 500, statusText: 'Fehler' });

      expect(teamMerkerLesen()).toEqual({ code: 'Code123' });
    });

    it('löscht den Merker nach „Nein“', () => {
      teamMerkerAblegen({ code: 'Code123' });
      starten(null);
      pruefen({ einloesbar: true, team: team() }, true);
      klick('team-nein');
      neinBeantworten();

      http.expectNone(`${URL}/beitreten`);
      expect(teamMerkerLesen()).toBeNull();
    });

    it('liest einen Merker im früheren Format und fragt, ohne von selbst beizutreten', () => {
      localStorage.setItem(
        TEAM_MERKER_SCHLUESSEL,
        JSON.stringify({ code: 'Code123', kennung: 'team-2026-11-26', oeffentlich: true, bis: Date.now() + 60_000 }),
      );
      starten(null);
      pruefen({ einloesbar: true, team: team(OEFFENTLICH) }, true);

      http.expectNone(`${URL}/beitreten`);
      expect(el().querySelector('[data-testid="team-ja"]')).not.toBeNull();
      expect(fixture.componentInstance.teamOeffentlich).toBeFalse();
    });

    it('sagt bei einer Einladung, die nicht mehr gilt, dass nichts zum Team gespeichert ist', () => {
      teamMerkerAblegen({ code: 'Code123' });
      starten(null);
      pruefen({ einloesbar: false, team: null }, true);

      const text = el().textContent!.replace(/\s+/g, ' ');
      expect(el().querySelector('[data-testid="kein-team"]')?.textContent).toContain('Kein Team gespeichert');
      expect(text).toContain(
        'Diese Einladung gilt inzwischen nicht mehr, deshalb kannst du hier nicht mehr beitreten. ' +
          'Wir haben nicht gespeichert, dass du in diesem Team bist.',
      );
      // Die Auskunft ist gegeben: /einladung führt nicht wieder hierher
      expect(teamMerkerLesen()).toBeNull();
    });

    it('löscht den Merker auch, wenn erst das Beitreten die Einladung nicht mehr gelten lässt', () => {
      teamMerkerAblegen({ code: 'Code123' });
      starten(null);
      pruefen({ einloesbar: true, team: team() }, true);
      klick('team-ja');
      http.expectOne(`${URL}/beitreten`).flush('weg', { status: 410, statusText: 'Gone' });
      fixture.detectChanges();

      expect(el().querySelector('[data-testid="kein-team"]')).not.toBeNull();
      expect(teamMerkerLesen()).toBeNull();
    });

    it('zeigt einem Mitglied auch bei aufgebrauchtem Link das Team und löscht den Merker', () => {
      teamMerkerAblegen({ code: 'Code123' });
      starten(null);
      pruefen({ einloesbar: false, team: team({ eigene_nummer: 37 }) }, true);

      expect(el().querySelector('[data-testid="team-ergebnis"]')?.textContent?.trim()).toBe('Du bist schon dabei (Nr. 37)');
      expect(teamMerkerLesen()).toBeNull();
    });

    it('ohne Merker und ohne Code fragt die Seite wie bisher nach dem Link', () => {
      starten(null);

      http.expectNone(`${URL}/pruefen`);
      expect(el().querySelector('input[name="link"]')).not.toBeNull();
    });
  });

  describe('offene Einladungen am Konto', () => {
    const BEIGETRETEN = { team: { name: 'BDK 26 Berlin', motiv: 'vogel', saison: '2026' }, nummer: 38, neu: true };
    const ZWEITE = { code: 'Code456', team: team({ name: 'Bayreuth', knopf_ja: 'Ja, Bayreuth' }) };

    const frage = () => el().querySelector('[data-testid="team-name"]')?.textContent?.trim();

    it('gewinnt gegen den Merker zum selben Code: keine zweite Zeile im Browser', () => {
      teamMerkerAblegen({ code: 'Code123' });
      starten(null);
      // Die Einladung ist voll: Die offene Zeile bringt die Frage trotzdem
      pruefen({ einloesbar: false, team: null }, true, [{ code: 'Code123', team: team() }]);

      expect(frage()).toBe('BDK 26 Berlin');
      expect(teamMerkerLesen()).toBeNull();
      klick('team-ja');
      const anfrage = http.expectOne(`${URL}/beitreten`);
      expect(anfrage.request.body.code).toBe('Code123');
      anfrage.flush(BEIGETRETEN);
      fixture.detectChanges();
      expect(el().querySelector('[data-testid="weiter"]')).toBeNull();
    });

    const ERSTE = () => ({ code: 'Code123', team: team() });

    it('fragt mehrere nacheinander, jede frisch geholt; „Nein“ löscht und geht zur nächsten, dann weiter', async () => {
      starten('Code123');
      const zur = spyOn(router, 'navigateByUrl').and.resolveTo(true);
      pruefen({ einloesbar: true, team: team() }, true, [ERSTE(), ZWEITE]);

      klick('team-nein');
      neinBeantworten();
      // Vor der nächsten Frage der frische Stand: Das Team heißt inzwischen anders
      liste([{ code: 'Code456', team: team({ name: 'Bamberg' }) }]);
      await fixture.whenStable();

      expect(frage()).toBe('Bamberg');
      expect(document.activeElement).toBe(el().querySelector('[data-testid="team-frage"]'));
      klick('team-nein');
      neinBeantworten('Code456');
      http.expectNone(`${URL}/beitreten`);
      expect(zur).toHaveBeenCalledWith('/search');
    });

    it('nach „Ja“ führt „Weiter“ zur nächsten Frage, mit Fokus auf ihr', async () => {
      starten('Code123');
      pruefen({ einloesbar: true, team: team() }, true, [ERSTE(), ZWEITE]);
      klick('team-ja');
      http.expectOne(`${URL}/beitreten`).flush(BEIGETRETEN);
      fixture.detectChanges();

      klick('weiter');
      liste([ZWEITE]);
      await fixture.whenStable();

      expect(frage()).toBe('Bayreuth');
      expect(document.activeElement).toBe(el().querySelector('[data-testid="team-frage"]'));
      http.expectNone(`${URL}/beitreten`);
    });

    it('fragt nicht, was inzwischen abgeschaltet ist, und führt weiter mit Fokus auf dem Hauptinhalt', async () => {
      const haupt = document.createElement('main');
      haupt.id = 'hauptinhalt';
      document.body.appendChild(haupt);
      starten('Code123');
      const zur = spyOn(router, 'navigateByUrl').and.resolveTo(true);
      pruefen({ einloesbar: true, team: team() }, true, [ERSTE(), ZWEITE]);
      klick('team-nein');
      neinBeantworten();
      liste([]);
      await fixture.whenStable();

      expect(zur).toHaveBeenCalledWith('/search');
      expect(document.activeElement).toBe(haupt);
      haupt.remove();
    });

    for (const [status, text] of [
      [0, 'hat gerade nicht geklappt'],
      [500, 'hat gerade nicht geklappt'],
      [401, 'nicht mehr angemeldet'],
    ] as const) {
      it(`„Nein“ scheitert (${status}): Frage bleibt mit Hinweis, noch ein Klick versucht es wieder`, () => {
        teamMerkerAblegen({ code: 'Code123' });
        starten(null);
        const zur = spyOn(router, 'navigateByUrl').and.resolveTo(true);
        pruefen({ einloesbar: true, team: team() }, true);
        klick('team-nein');
        http.expectOne(`${OFFENE}/ablehnen`).flush('kaputt', { status, statusText: 'Fehler' });
        fixture.detectChanges();

        expect(el().querySelector('[data-testid="nein-fehler"]')!.textContent).toContain(text);
        expect(knopf('team-nein').disabled).toBeFalse();
        expect(teamMerkerLesen()).toEqual({ code: 'Code123' });
        expect(zur).not.toHaveBeenCalled();

        klick('team-nein');
        neinBeantworten();
        expect(el().textContent).toContain('Ohne Team weiter');
        expect(teamMerkerLesen()).toBeNull();
      });
    }

    it('ein eigener Link geht vor; die offene Einladung kommt danach', () => {
      starten('Code123');
      pruefen({ einloesbar: true, team: team() }, true, [ZWEITE]);
      expect(frage()).toBe('BDK 26 Berlin');
      klick('team-ja');
      http.expectOne(`${URL}/beitreten`).flush(BEIGETRETEN);
      fixture.detectChanges();

      klick('weiter');
      liste([ZWEITE]);
      expect(frage()).toBe('Bayreuth');
    });

    it('nimmt bei 410 die Frage zurück und sagt, dass nichts gespeichert ist', () => {
      starten('Code123');
      pruefen({ einloesbar: true, team: team() }, true, [{ code: 'Code123', team: team() }]);
      klick('team-ja');
      http.expectOne(`${URL}/beitreten`).flush('weg', { status: 410, statusText: 'Gone' });
      fixture.detectChanges();

      expect(el().querySelector('[data-testid="kein-team"]')).not.toBeNull();
      expect(el().querySelector('[data-testid="weiter"]')).toBeNull();
    });

    it('holt bei neuem Wortlaut die offenen Einladungen noch einmal', () => {
      starten('Code123');
      pruefen({ einloesbar: true, team: team() }, true, [{ code: 'Code123', team: team() }]);
      klick('team-ja');
      http
        .expectOne(`${URL}/beitreten`)
        .flush({ detail: [{ loc: ['body', 'einwilligung_kennung'] }] }, { status: 422, statusText: 'Unprocessable Entity' });
      http
        .expectOne(OFFENE)
        .flush({ einladungen: [{ code: 'Code123', team: team({ einwilligung_text: 'Neuer Wortlaut' }) }] });
      fixture.detectChanges();

      expect(el().querySelector('[data-testid="team-wortlaut-neu"]')).not.toBeNull();
      expect(el().textContent).toContain('Neuer Wortlaut');
    });

    it('ein gescheiterter Abruf hält die Seite nicht auf', () => {
      starten('Code123');
      http.expectOne(`${URL}/pruefen`).flush({ einloesbar: true, team: team() });
      http.expectOne(SITZUNG).flush({ isAuthenticated: true });
      http.expectOne(OFFENE).flush('kaputt', { status: 500, statusText: 'Fehler' });
      fixture.detectChanges();

      expect(el().querySelector('[data-testid="team-ja"]')).not.toBeNull();
    });
  });
});
