import { ApplicationRef } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { provideNoopAnimations } from '@angular/platform-browser/animations';
import { MatDialog } from '@angular/material/dialog';
import { of } from 'rxjs';
import { EinladungenComponent } from './einladungen.component';
import { Einladung } from '../../shared/einladung/einladung.service';
import { environment } from '../../../environments/environment';

const URL = `${environment.baseUrl}/api/v1/einladungen`;

/** Heute plus n Tage nach UTC (JJJJ-MM-TT): Anlegen nimmt nur Tage ab heute an. */
function inUtcTagen(tage: number): string {
  const d = new Date();
  d.setUTCDate(d.getUTCDate() + tage);
  return d.toISOString().slice(0, 10);
}
const BALD = inUtcTagen(14);
const SPAETER = inUtcTagen(20);

const GRUPPE: Einladung = {
  id: 'e1',
  code: 'GruppenCode123',
  notiz: 'Kreisverband, Herbsttreffen',
  erlaubte_einloesungen: 50,
  einloesungen: 3,
  gueltig_bis: '2026-11-27',
  abgeschaltet: false,
  angelegt_am: '2026-10-30',
  zustand: 'aktiv',
};

describe('EinladungenComponent', () => {
  let fixture: ComponentFixture<EinladungenComponent>;
  let http: HttpTestingController;
  let dialog: jasmine.SpyObj<MatDialog>;

  beforeEach(async () => {
    dialog = jasmine.createSpyObj('MatDialog', ['open']);
    await TestBed.configureTestingModule({
      imports: [EinladungenComponent],
      providers: [provideHttpClient(), provideHttpClientTesting(), provideNoopAnimations()],
    })
      .overrideProvider(MatDialog, { useValue: dialog })
      .compileComponents();

    fixture = TestBed.createComponent(EinladungenComponent);
    http = TestBed.inject(HttpTestingController);
    fixture.detectChanges();
  });

  afterEach(() => http.verify());

  function el(): HTMLElement {
    return fixture.nativeElement as HTMLElement;
  }

  function laden(einladungen: Einladung[], eingerichtet = true) {
    http.expectOne(URL).flush({ einloesen_eingerichtet: eingerichtet, einladungen });
    fixture.detectChanges();
  }

  it('zeigt Notiz, Zaehler, letzten Tag, Zustand und Link', () => {
    laden([GRUPPE]);

    const zeile = el().querySelector('[data-testid="einladung"]')!;
    expect(zeile.textContent).toContain('Kreisverband, Herbsttreffen');
    expect(zeile.textContent).toContain('3 von 50');
    expect(zeile.textContent).toContain('27.11.2026');
    expect(zeile.textContent).toContain('Aktiv');
    expect(zeile.textContent).toContain(`${window.location.origin}/einladung#GruppenCode123`);
  });

  it('legt eine Einladung mit Notiz, Zahl und letztem Tag an', () => {
    laden([]);
    const komponente = fixture.componentInstance;
    komponente.notiz = 'Persönlicher Link';
    komponente.erlaubteEinloesungen = 1;
    komponente.gueltigBis = BALD;

    komponente.anlegen();

    const anfrage = http.expectOne((r) => r.method === 'POST' && r.url === URL);
    expect(anfrage.request.body).toEqual({
      notiz: 'Persönlicher Link',
      erlaubte_einloesungen: 1,
      gueltig_bis: BALD,
    });
    anfrage.flush({ ...GRUPPE, id: 'e2', notiz: 'Persönlicher Link', erlaubte_einloesungen: 1, einloesungen: 0 });
    fixture.detectChanges();

    expect(el().querySelectorAll('[data-testid="einladung"]').length).toBe(1);
    expect(el().textContent).toContain('0 von 1');
  });

  it('legt eine Einladung abgeschaltet an, zum Vorbereiten', () => {
    laden([]);
    const komponente = fixture.componentInstance;
    komponente.notiz = 'Vorbereitet';
    komponente.erlaubteEinloesungen = 30;
    komponente.gueltigBis = BALD;
    komponente.abgeschaltetAnlegen = true;
    fixture.detectChanges();
    expect(el().querySelector('[data-testid="abgeschaltet-anlegen"]')).not.toBeNull();

    komponente.anlegen();

    const anfrage = http.expectOne((r) => r.method === 'POST' && r.url === URL);
    expect(anfrage.request.body).toEqual({
      notiz: 'Vorbereitet',
      erlaubte_einloesungen: 30,
      gueltig_bis: BALD,
      abgeschaltet: true,
    });
    anfrage.flush({ ...GRUPPE, id: 'e2', notiz: 'Vorbereitet', abgeschaltet: true, zustand: 'abgeschaltet' });
    fixture.detectChanges();

    expect(komponente.abgeschaltetAnlegen).toBeFalse();
    expect(el().querySelector('[data-testid="einladung"]')!.textContent).toContain('Abgeschaltet');
    expect(el().querySelector('[data-testid="schalten"]')!.textContent).toContain('Einschalten');
  });

  it('schaltet eine Einladung ab', () => {
    laden([GRUPPE]);

    (el().querySelector('[data-testid="schalten"]') as HTMLButtonElement).click();

    const anfrage = http.expectOne(`${URL}/e1`);
    expect(anfrage.request.method).toBe('PATCH');
    expect(anfrage.request.body).toEqual({ abgeschaltet: true });
    anfrage.flush({ ...GRUPPE, abgeschaltet: true, zustand: 'abgeschaltet' });
    fixture.detectChanges();

    expect(el().querySelector('[data-testid="einladung"]')!.textContent).toContain('Abgeschaltet');
    expect(el().querySelector('[data-testid="schalten"]')!.textContent).toContain('Einschalten');
  });

  it('meldet, wenn Umschalten scheitert, ohne die Liste zu verlieren', () => {
    laden([GRUPPE]);

    (el().querySelector('[data-testid="schalten"]') as HTMLButtonElement).click();
    http.expectOne(`${URL}/e1`).flush('kaputt', { status: 500, statusText: 'Server Error' });
    fixture.detectChanges();

    expect(el().textContent).toContain('nicht umgeschaltet');
    expect(el().textContent).not.toContain('nicht geladen');
    expect(el().querySelectorAll('[data-testid="einladung"]').length).toBe(1);
  });

  describe('Ändern', () => {
    /** Tag nach UTC plus n Tage, wie die Komponente rechnet. */
    function tagIn(tage: number): string {
      const d = new Date();
      return new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate() + tage)).toISOString().slice(0, 10);
    }

    const LAUFEND: Einladung = { ...GRUPPE, angelegt_am: tagIn(-10), gueltig_bis: tagIn(14) };

    function oeffnen() {
      (el().querySelector('[data-testid="aendern"]') as HTMLButtonElement).click();
      fixture.detectChanges();
    }

    /** Wie nach einem echten Rendern: erst dann laufen die afterNextRender-Haken (Fokus). */
    function rendern() {
      TestBed.inject(ApplicationRef).tick();
    }

    function speichern(): HTMLButtonElement {
      return el().querySelector('[data-testid="aendern-speichern"]') as HTMLButtonElement;
    }

    it('öffnet unter der Zeile mit den heutigen Werten und schließt beim zweiten Klick', () => {
      laden([LAUFEND]);
      expect(el().querySelector('[data-testid="aendern-zeile"]')).toBeNull();

      oeffnen();

      expect(el().querySelector('[data-testid="aendern-zeile"]')).not.toBeNull();
      expect(fixture.componentInstance.neueErlaubte).toBe(50);
      expect(fixture.componentInstance.neuerTag).toBe(LAUFEND.gueltig_bis);
      expect(el().querySelector('[data-testid="aendern"]')!.getAttribute('aria-expanded')).toBe('true');

      oeffnen();
      expect(el().querySelector('[data-testid="aendern-zeile"]')).toBeNull();
    });

    it('schickt nur, was sich geändert hat, und übernimmt die Antwort', () => {
      laden([LAUFEND]);
      oeffnen();
      fixture.componentInstance.neueErlaubte = 80;
      fixture.detectChanges();

      speichern().click();

      const anfrage = http.expectOne(`${URL}/e1`);
      expect(anfrage.request.method).toBe('PATCH');
      expect(anfrage.request.body).toEqual({ erlaubte_einloesungen: 80 });
      anfrage.flush({ ...LAUFEND, erlaubte_einloesungen: 80 });
      fixture.detectChanges();

      expect(el().querySelector('[data-testid="einladung"]')!.textContent).toContain('3 von 80');
      expect(el().querySelector('[data-testid="aendern-zeile"]')).toBeNull();
    });

    it('verlängert eine abgelaufene Einladung, ohne die Zahl mitzuschicken', () => {
      laden([{ ...GRUPPE, angelegt_am: tagIn(-30), gueltig_bis: tagIn(-5), zustand: 'abgelaufen' }]);
      oeffnen();
      fixture.componentInstance.neuerTag = tagIn(30);
      fixture.detectChanges();

      speichern().click();

      expect(http.expectOne(`${URL}/e1`).request.body).toEqual({ gueltig_bis: tagIn(30) });
    });

    it('lässt die Zahl nicht unter die schon eingelösten sinken', () => {
      laden([LAUFEND]);
      oeffnen();
      fixture.componentInstance.neueErlaubte = 2;
      fixture.detectChanges();

      expect(speichern().disabled).toBeTrue();
      expect(el().querySelector('[data-testid="aendern-problem"]')!.textContent).toContain('Schon 3-mal eingelöst');
      fixture.componentInstance.aendernSpeichern(LAUFEND);
      http.expectNone(`${URL}/e1`);
    });

    it('lässt keinen Tag in der Vergangenheit und keinen über ein Jahr ab dem Anlegen zu', () => {
      laden([LAUFEND]);
      oeffnen();
      const k = fixture.componentInstance;

      k.neuerTag = tagIn(-1);
      fixture.detectChanges();
      expect(speichern().disabled).toBeTrue();
      expect(el().textContent).toContain('nicht in der Vergangenheit');

      k.neuerTag = tagIn(-10 + 367);
      fixture.detectChanges();
      expect(speichern().disabled).toBeTrue();
      expect(el().textContent).toContain('ein Jahr ab dem Anlegen');

      k.neuerTag = tagIn(-10 + 366);
      fixture.detectChanges();
      expect(speichern().disabled).toBeFalse();
    });

    it('„Jetzt beenden“ überlässt den letzten Tag (gestern) dem Server', () => {
      laden([LAUFEND]);
      oeffnen();

      (el().querySelector('[data-testid="beenden"]') as HTMLButtonElement).click();

      const anfrage = http.expectOne(`${URL}/e1`);
      // Kein Datum aus der Uhr des Browsers: um Mitternacht oder bei falscher Uhr verrutschte es
      expect(anfrage.request.body).toEqual({ beenden: true });
      anfrage.flush({ ...LAUFEND, gueltig_bis: tagIn(-1), zustand: 'abgelaufen' });
      fixture.detectChanges();
      expect(el().querySelector('[data-testid="einladung"]')!.textContent).toContain('Abgelaufen');
    });

    it('setzt beim Öffnen den Fokus ins Zahlfeld und nach dem Speichern zurück auf „Ändern“', () => {
      laden([LAUFEND]);
      oeffnen();
      rendern();
      expect(document.activeElement).toBe(el().querySelector('[data-testid="neue-erlaubte"]'));

      fixture.componentInstance.neueErlaubte = 80;
      fixture.detectChanges();
      speichern().click();
      http.expectOne(`${URL}/e1`).flush({ ...LAUFEND, erlaubte_einloesungen: 80 });
      fixture.detectChanges();
      rendern();

      expect(el().querySelector('[data-testid="aendern-zeile"]')).toBeNull();
      expect(document.activeElement).toBe(el().querySelector('[data-testid="aendern"]'));
    });

    it('setzt nach Abbrechen den Fokus zurück auf „Ändern“ dieser Zeile', () => {
      laden([LAUFEND]);
      oeffnen();
      const abbrechen = Array.from(el().querySelectorAll('[data-testid="aendern-zeile"] button')).find((b) =>
        b.textContent?.includes('Abbrechen'),
      ) as HTMLButtonElement;
      abbrechen.focus();

      abbrechen.click();
      fixture.detectChanges();
      rendern();

      expect(document.activeElement).toBe(el().querySelector('[data-testid="aendern"]'));
    });

    it('sagt den Grund für das graue Speichern an und verknüpft ihn mit den Feldern', () => {
      laden([LAUFEND]);
      oeffnen();
      const problem = el().querySelector('[data-testid="aendern-problem"]')!;
      const zahl = el().querySelector('[data-testid="neue-erlaubte"]')!;
      expect(problem.getAttribute('aria-live')).toBe('polite');
      expect(problem.textContent?.trim()).toBe('');
      expect(zahl.getAttribute('aria-describedby') ?? '').not.toContain(problem.id);

      fixture.componentInstance.neueErlaubte = 2;
      fixture.detectChanges();

      expect(problem.textContent).toContain('Schon 3-mal eingelöst');
      expect(zahl.getAttribute('aria-describedby')).toContain(problem.id);
      expect(el().querySelector('[data-testid="neuer-tag"]')!.getAttribute('aria-describedby')).toContain(problem.id);
    });

    it('sagt bei noch keiner Einlösung „mindestens 1“ statt „schon 0-mal“', () => {
      laden([{ ...LAUFEND, einloesungen: 0 }]);
      oeffnen();

      const hinweis = el().querySelector('[data-testid="erlaubte-hinweis"]')!.textContent!;
      expect(hinweis).toContain('Noch nicht eingelöst; mindestens 1.');
      expect(hinweis).not.toContain('0-mal');
    });

    it('zeigt bei 422 den Text des Servers und lässt das Ändern offen', () => {
      laden([LAUFEND]);
      oeffnen();
      fixture.componentInstance.neueErlaubte = 4;
      fixture.detectChanges();

      speichern().click();
      http
        .expectOne(`${URL}/e1`)
        .flush({ detail: 'Schon 5-mal eingelöst: so viele Einlösungen sind mindestens nötig.' }, { status: 422, statusText: 'Unprocessable' });
      fixture.detectChanges();

      expect(el().querySelector('[data-testid="aendern-fehler"]')!.textContent).toContain('Schon 5-mal eingelöst');
      expect(el().querySelector('[data-testid="aendern-zeile"]')).not.toBeNull();
    });

    it('übersetzt eine 422-Liste in einen Satz und nennt bei 502 den Grund', () => {
      laden([LAUFEND]);
      oeffnen();
      fixture.componentInstance.neueErlaubte = 4;
      fixture.detectChanges();

      speichern().click();
      http
        .expectOne(`${URL}/e1`)
        .flush({ detail: [{ loc: ['body', 'erlaubte_einloesungen'], msg: 'x', type: 'less_than_equal' }] }, { status: 422, statusText: 'x' });
      fixture.detectChanges();
      const fehler = () => el().querySelector('[data-testid="aendern-fehler"]')!.textContent!;
      expect(fehler()).toContain('Erlaubte Einlösungen: eine ganze Zahl von 1 bis 1000.');

      speichern().click();
      http.expectOne(`${URL}/e1`).flush('', { status: 502, statusText: 'Bad Gateway' });
      fixture.detectChanges();
      expect(fehler()).toContain('Die Einladung konnte nicht geändert werden. Der Server war gerade nicht erreichbar (502).');
    });
  });

  describe('Anlegen: vorab prüfen und Gründe nennen', () => {
    // Feste Uhr: Tests und Komponente rechnen „heute“ sonst getrennt, um Mitternacht (UTC) verschieden
    beforeEach(() => {
      jasmine.clock().install();
      jasmine.clock().mockDate(new Date('2026-12-09T12:00:00Z'));
    });
    afterEach(() => jasmine.clock().uninstall());

    function ausgefuellt() {
      laden([]);
      const k = fixture.componentInstance;
      k.notiz = 'Teamlink';
      k.erlaubteEinloesungen = 30;
      k.gueltigBis = '2026-12-23';
      return k;
    }

    function problem(): string | null {
      fixture.detectChanges();
      return el().querySelector('[data-testid="anlegen-problem"]')?.textContent?.trim() ?? null;
    }

    it('nimmt heute bis ein Jahr voraus an, mit min und max am Datumsfeld', () => {
      const k = ausgefuellt();
      expect(k.kannAnlegen).toBeTrue();
      expect(problem()).toBeNull();
      const feld = el().querySelector('input[name="gueltigBis"]') as HTMLInputElement;
      expect(feld.min).toBe('2026-12-09');
      expect(feld.max).toBe('2027-12-10');

      k.gueltigBis = '2027-12-10';
      expect(k.kannAnlegen).toBeTrue();
    });

    for (const [fall, tag, text] of [
      ['in der Vergangenheit', '2026-12-08', 'darf nicht in der Vergangenheit liegen'],
      ['mehr als ein Jahr voraus', '2027-12-11', 'ein Jahr ab heute'],
      ['leer', '', 'Bitte „Gültig bis“ wählen'],
    ]) {
      it(`hält „Gültig bis“ ${fall} zurück, ohne zu senden`, () => {
        const k = ausgefuellt();
        k.gueltigBis = tag;

        k.anlegen();

        expect(k.kannAnlegen).toBeFalse();
        expect(problem()).toContain(text);
        const feld = el().querySelector('input[name="gueltigBis"]') as HTMLInputElement;
        expect(feld.getAttribute('aria-invalid')).toBe('true');
        http.expectNone((r) => r.method === 'POST');
      });
    }

    for (const zahl of [0, 1001, 2.5, null]) {
      it(`hält „Erlaubte Einlösungen“ ${zahl} zurück, ohne zu senden`, () => {
        const k = ausgefuellt();
        k.erlaubteEinloesungen = zahl as unknown as number;

        k.anlegen();

        expect(k.kannAnlegen).toBeFalse();
        expect(problem()).toBe('Erlaubte Einlösungen: 1 bis 1000.');
        http.expectNone((r) => r.method === 'POST');
      });
    }

    function anlegenMit(body: object | null, status: number) {
      const k = ausgefuellt();
      k.anlegen();
      http.expectOne((r) => r.method === 'POST' && r.url === URL).flush(body, { status, statusText: 'x' });
      fixture.detectChanges();
      return el().querySelector('p.warnung[role="alert"]:not([data-testid])')!.textContent!.trim();
    }

    it('übersetzt eine 422-Liste in einen Satz', () => {
      const text = anlegenMit({ detail: [{ loc: ['body', 'gueltig_bis'], msg: 'Value error, x', type: 'value_error' }] }, 422);
      expect(text).toBe(
        'Die Einladung konnte nicht angelegt werden. Gültig bis: ein Tag von heute bis höchstens 366 Tage voraus (nach UTC).',
      );
    });

    it('nennt fehlende Adminrechte (403)', () => {
      expect(anlegenMit({ detail: 'Admin privileges required' }, 403)).toContain('keine Adminrechte (403)');
    });

    it('nennt einen nicht erreichbaren Server (keine Antwort)', () => {
      expect(anlegenMit(null, 0)).toContain('nicht erreichbar (keine Antwort)');
    });

    it('nennt bei einem Serverfehler den Status', () => {
      expect(anlegenMit({ detail: 'Internal error' }, 500)).toBe('Die Einladung konnte nicht angelegt werden. (Status 500)');
    });
  });

  it('nennt beim Umschalten den Grund aus einer 422-Liste', () => {
    laden([GRUPPE]);

    (el().querySelector('[data-testid="schalten"]') as HTMLButtonElement).click();
    http.expectOne(`${URL}/e1`).flush({ detail: [{ loc: ['body'], msg: 'x', type: 'value_error' }] }, { status: 422, statusText: 'x' });
    fixture.detectChanges();

    expect(el().textContent).toContain('Die Einladung konnte nicht umgeschaltet werden. Die Eingabe ist ungültig.');
  });

  it('warnt, wenn Einloesen nicht eingerichtet ist', () => {
    laden([GRUPPE], false);

    expect(el().textContent).toContain('noch nicht eingerichtet');
  });

  it('meldet einen Ladefehler', () => {
    http.expectOne(URL).flush('kaputt', { status: 500, statusText: 'Server Error' });
    fixture.detectChanges();

    expect(el().textContent).toContain('gerade nicht erreichbar, neuer Versuch in Kürze');
  });
  describe('Teams', () => {
    // Ein Ausschnitt der festen Emoji-Liste (domain/team_emoji.py), wie der Server sie schickt
    const MOTIVE = [
      { schluessel: '🐝', name: 'Biene', kategorie: 'tiere-natur', stichworte: 'insekt honig' },
      { schluessel: '🌱', name: 'Spross', kategorie: 'tiere-natur', stichworte: 'junge pflanze' },
      { schluessel: '🚲', name: 'Fahrrad', kategorie: 'reisen-orte', stichworte: 'rad' },
      { schluessel: '⚖️', name: 'Waage', kategorie: 'gegenstaende', stichworte: 'gerechtigkeit' },
    ];
    const KATEGORIEN = [
      { schluessel: 'tiere-natur', name: 'Tiere & Natur' },
      { schluessel: 'reisen-orte', name: 'Reisen & Orte' },
      { schluessel: 'gegenstaende', name: 'Gegenstände' },
    ];
    const TEAMLINK: Einladung = {
      ...GRUPPE,
      id: 't1',
      notiz: 'Stand BDK',
      team: { name: 'BDK 26 Berlin', motiv: 'vogel', saison: '2026', mitglieder: 36 },
    };

    const VORBEREITET: Einladung = {
      ...GRUPPE,
      id: 'v1',
      notiz: 'Gruppe, Zustimmung angefragt',
      einloesungen: 0,
      gueltig_bis: '2999-12-31',
      angelegt_am: '2999-01-01',
      abgeschaltet: true,
      zustand: 'abgeschaltet',
      team: { name: 'Netzfeuerwehr', motiv: '🌱', saison: '2026', art: 'gruppe', zustimmung_am: null, mitglieder: 0 },
    };

    function mitTeams(einladungen: Einladung[], aktiv = true, saisonVorschlag?: string) {
      http.expectOne(URL).flush({
        einloesen_eingerichtet: true,
        einladungen,
        teams_aktiv: aktiv,
        aktuelle_saison: '2026',
        ...(saisonVorschlag ? { saison_vorschlag: saisonVorschlag } : {}),
        motive: MOTIVE,
        motiv_kategorien: KATEGORIEN,
        teamname_hinweis: 'Nur nach Anlass, Ort oder Saison benennen.',
      });
      fixture.detectChanges();
    }

    it('zeigt ohne Schalter teams weder Teamblock noch Spalten', () => {
      mitTeams([GRUPPE], false);

      expect(el().querySelector('[data-testid="team-block"]')).toBeNull();
      expect(el().querySelector('[data-testid="team"]')).toBeNull();
      expect(el().textContent).not.toContain('Mitglieder');
    });

    it('zeigt den Block „Team (optional)“ mit Saison-Vorschlag, Hinweis und der Motiv-Auswahl mit Suche', () => {
      mitTeams([]);

      const block = el().querySelector('[data-testid="team-block"]') as HTMLElement;
      expect(block.querySelector('legend')!.textContent).toContain('Team (optional)');
      expect(block.textContent).toContain('Nur nach Anlass, Ort oder Saison benennen.');
      // Statt sechs Radioknöpfen eine Combobox mit Suche und ein Filter nach Kategorie
      const suche = block.querySelector('[data-testid="motiv-suche"]') as HTMLInputElement;
      expect(suche.getAttribute('role')).toBe('combobox');
      expect(block.querySelector('[data-testid="motiv-kategorie"]')).not.toBeNull();
      expect(block.querySelector('[data-testid="motiv"]')).toBeNull();
      // Vorauswahl Spross, mit Namen sichtbar
      expect(fixture.componentInstance.teamMotiv).toBe('🌱');
      expect(block.querySelector('[data-testid="motiv-gewaehlt"]')!.textContent).toContain('Gewählt: Spross');
      expect(fixture.componentInstance.teamSaison).toBe('2026');
      expect((block.querySelector('input[name="teamName"]') as HTMLInputElement).maxLength).toBe(40);
    });

    it('nennt am Saisonfeld die vorgeschlagene Saison statt eines festen Beispiels', () => {
      mitTeams([], true, 'Frühjahr 27');

      const hinweis = el().querySelector('[data-testid="saison-hinweis"]')!.textContent!;
      expect(hinweis).toContain('vorgeschlagen „Frühjahr 27“');
      expect(hinweis).not.toContain('Winter 26/27');
    });

    it('schlägt die laufende oder nächste angelegte Saison vor, nicht die Einstellung', () => {
      mitTeams([], true, 'Winter 26/27');

      const feld = el().querySelector('input[name="teamSaison"]') as HTMLInputElement;
      expect(fixture.componentInstance.teamSaison).toBe('Winter 26/27');
      // Freitext bleibt möglich
      expect(feld.readOnly).toBeFalse();
    });

    it('legt einen Teamlink mit Name, Motiv und Saison an', () => {
      mitTeams([]);
      const k = fixture.componentInstance;
      k.notiz = 'Stand BDK';
      k.erlaubteEinloesungen = 50;
      k.gueltigBis = BALD;
      k.teamName = '  BDK 26 Berlin ';
      k.teamMotiv = '⚖️';

      k.anlegen();

      const anfrage = http.expectOne((r) => r.method === 'POST' && r.url === URL);
      expect(anfrage.request.body).toEqual({
        notiz: 'Stand BDK',
        erlaubte_einloesungen: 50,
        gueltig_bis: BALD,
        team_name: 'BDK 26 Berlin',
        team_motiv: '⚖️',
        team_saison: '2026',
        team_art: 'anlass',
      });
      anfrage.flush({ ...TEAMLINK, team: { ...TEAMLINK.team!, mitglieder: 0 } });
      fixture.detectChanges();
      expect(k.teamName).toBe('');
    });

    it('sperrt Anlegen mit Teamname ohne Saison oder mit verbotenen Zeichen', () => {
      mitTeams([]);
      const k = fixture.componentInstance;
      k.notiz = 'Stand';
      k.teamName = 'Team';
      k.teamSaison = ' ';
      expect(k.kannAnlegen).toBeFalse();
      k.teamSaison = '2026';
      expect(k.kannAnlegen).toBeTrue();
      k.teamSaison = 'Winter 26/27';
      expect(k.kannAnlegen).withContext('Saison mit / wie bei den Saisons').toBeTrue();
      k.teamName = 'a/b';
      expect(k.kannAnlegen).toBeFalse();
      k.anlegen();
      http.expectNone((r) => r.method === 'POST');
    });

    it('erlaubt eine Saison mit Schrägstrich wie „Winter 26/27“ (Befund 6)', () => {
      mitTeams([]);
      const k = fixture.componentInstance;
      k.notiz = 'Stand';
      k.teamName = 'BDK';
      k.teamSaison = 'Winter 26/27';
      expect(k.kannAnlegen).toBeTrue();
    });

    it('zeigt bei 422 den Text des Servers, etwa für eine Saison, die es nicht gibt', () => {
      mitTeams([]);
      const k = fixture.componentInstance;
      k.notiz = 'Stand';
      k.teamName = 'BDK';
      k.teamSaison = '2026';
      k.anlegen();
      http
        .expectOne((r) => r.method === 'POST' && r.url === URL)
        .flush({ detail: 'Diese Saison gibt es nicht.' }, { status: 422, statusText: 'Unprocessable' });
      fixture.detectChanges();
      expect(fixture.nativeElement.textContent).toContain(
        'Die Einladung konnte nicht angelegt werden. Diese Saison gibt es nicht.',
      );
    });

    it('Teamart: Standard „Team nach Anlass, Ort oder Saison“, Datum nur bei „Team nach Gruppe“', () => {
      mitTeams([]);
      const block = el().querySelector('[data-testid="team-block"]') as HTMLElement;

      const arten = Array.from(block.querySelectorAll('[data-testid="team-art"]'));
      expect(arten.map((a) => a.textContent!.trim())).toEqual(['Team nach Anlass, Ort oder Saison', 'Team nach Gruppe']);
      expect(fixture.componentInstance.teamArt).toBe('anlass');
      expect(block.querySelector('[data-testid="team-zustimmung"]')).toBeNull();

      fixture.componentInstance.teamArt = 'gruppe';
      fixture.detectChanges();

      const feld = block.querySelector('[data-testid="team-zustimmung"]') as HTMLElement;
      expect(feld.textContent).toContain('Zustimmung der Gruppenleitung liegt schriftlich vor (Datum)');
      expect((feld.querySelector('input') as HTMLInputElement).type).toBe('date');
    });

    it('Team nach Gruppe: das Namensfeld heißt „Name der Gruppe …“ mit Hinweis, sonst „Teamname“', () => {
      mitTeams([]);
      const feld = () => el().querySelector('.team-name') as HTMLElement;
      expect(feld().querySelector('mat-label')!.textContent!.trim()).toBe('Teamname');
      expect(feld().textContent).not.toContain('Ohne Zusätze');

      fixture.componentInstance.teamArt = 'gruppe';
      fixture.detectChanges();

      expect(feld().querySelector('mat-label')!.textContent!.trim()).toBe(
        'Name der Gruppe (genau so, wie sie öffentlich heißt)'
      );
      const hinweis = feld().querySelector('[data-testid="teamname-hinweis"]')!.textContent!;
      expect(hinweis).toContain('Ohne Zusätze wie Ort oder Jahr: Die Begrüßung nennt die Gruppe mit genau diesem Namen.');
      // der allgemeine Hinweis zum Teamnamen bleibt dabei
      expect(hinweis).toContain('Nur nach Anlass, Ort oder Saison benennen.');
    });

    it('zeigt am Teamnamen den Hinweis wortgleich, auch ohne Hinweis vom Server', () => {
      http.expectOne(URL).flush({ einloesen_eingerichtet: true, einladungen: [], teams_aktiv: true, motive: MOTIVE });
      fixture.detectChanges();

      const name = el().querySelector('.team-name') as HTMLElement;
      expect(name.textContent).toContain(
        'Anlass, Ort, Saison oder öffentliche Gruppe mit schriftlicher Zustimmung; keine Namen zu Religion, Gesundheit, sexueller Orientierung, Herkunft oder Gewerkschaft.'
      );
      expect(name.textContent).not.toContain('Nie nach Personen');
    });

    it('Team nach Gruppe: Anlegen nur mit Datum der Zustimmung, höchstens heute; Datum geht mit', () => {
      mitTeams([]);
      const k = fixture.componentInstance;
      k.notiz = 'Gruppe';
      k.teamName = 'Netzfeuerwehr';
      k.teamArt = 'gruppe';
      fixture.detectChanges();
      expect(k.kannAnlegen).toBeFalse();
      expect(el().querySelector('[data-testid="team-zustimmung-fehlt"]')).not.toBeNull();
      k.teamZustimmungAm = '2999-01-01';
      expect(k.kannAnlegen).toBeFalse();
      k.anlegen();
      http.expectNone((r) => r.method === 'POST');

      k.teamZustimmungAm = '2026-11-20';
      expect(k.kannAnlegen).toBeTrue();
      k.anlegen();

      const anfrage = http.expectOne((r) => r.method === 'POST' && r.url === URL);
      expect(anfrage.request.body.team_art).toBe('gruppe');
      expect(anfrage.request.body.team_zustimmung_am).toBe('2026-11-20');
      anfrage.flush({ ...TEAMLINK, team: { ...TEAMLINK.team!, art: 'gruppe', zustimmung_am: '2026-11-20' } });
      fixture.detectChanges();
      expect(k.teamArt).toBe('anlass');
      expect(k.teamZustimmungAm).toBe('');
    });

    it('Team nach Gruppe ohne Zustimmung: nur abgeschaltet anlegen, ohne Datum', () => {
      mitTeams([]);
      const k = fixture.componentInstance;
      k.notiz = 'Gruppe, Zustimmung angefragt';
      k.teamName = 'Netzfeuerwehr';
      k.teamArt = 'gruppe';
      fixture.detectChanges();
      expect(k.kannAnlegen).toBeFalse();
      expect(el().querySelector('[data-testid="team-zustimmung-fehlt"]')!.textContent).toContain('abgeschaltet anlegen');

      k.abgeschaltetAnlegen = true;
      fixture.detectChanges();
      expect(k.kannAnlegen).toBeTrue();
      expect(el().querySelector('[data-testid="team-zustimmung-fehlt"]')).toBeNull();
      k.anlegen();

      const anfrage = http.expectOne((r) => r.method === 'POST' && r.url === URL);
      expect(anfrage.request.body.abgeschaltet).toBeTrue();
      expect(anfrage.request.body.team_art).toBe('gruppe');
      expect('team_zustimmung_am' in anfrage.request.body).toBeFalse();
      anfrage.flush(VORBEREITET);
    });

    it('zeigt an einem vorbereiteten Teamlink „Zustimmung fehlt noch“', () => {
      mitTeams([VORBEREITET]);

      expect(el().querySelector('[data-testid="team-art-zeile"]')!.textContent).toContain(
        'Nach Gruppe, Zustimmung fehlt noch'
      );
    });

    it('„Tag eintragen“ statt Einschalten öffnet das Ändern mit dem Datumsfeld, ohne zu schicken', () => {
      mitTeams([VORBEREITET]);

      const knopf = el().querySelector('[data-testid="schalten"]') as HTMLButtonElement;
      expect(knopf.textContent).toContain('Tag eintragen');
      expect(knopf.getAttribute('aria-expanded')).toBe('false');
      knopf.click();
      fixture.detectChanges();
      TestBed.inject(ApplicationRef).tick();

      http.expectNone((r) => r.method === 'PATCH');
      const feld = el().querySelector('[data-testid="neue-zustimmung"]') as HTMLInputElement;
      expect(feld).not.toBeNull();
      expect(document.activeElement).toBe(feld);
      expect(el().querySelector('[data-testid="aendern-fehler"]')!.textContent).toContain(
        'Erst den Tag der Zustimmung eintragen'
      );
      expect(feld.getAttribute('aria-describedby')).toContain('aendern-fehler-');
      expect(knopf.getAttribute('aria-expanded')).toBe('true');
    });

    it('zeigt beim Umschalten den Grund des Servers', () => {
      mitTeams([{ ...VORBEREITET, team: null }]);

      (el().querySelector('[data-testid="schalten"]') as HTMLButtonElement).click();
      http
        .expectOne(`${URL}/v1`)
        .flush({ detail: 'Erst den Tag der schriftlichen Zustimmung eintragen.' }, { status: 422, statusText: 'x' });
      fixture.detectChanges();

      expect(el().textContent).toContain('Erst den Tag der schriftlichen Zustimmung eintragen.');
    });

    it('sagt bei fehlender Zustimmung, wann der Link zu löschen ist (Jura 08.12.)', () => {
      mitTeams([VORBEREITET]);

      expect(el().querySelector('[data-testid="ablauf-hinweis"]')!.textContent).toContain(
        'Lehnt die Gruppe ab oder antwortet nicht bis zur Frist, lösche diesen Link.'
      );
    });

    it('löscht einen nie eingelösten Link nach Bestätigung', () => {
      mitTeams([VORBEREITET, TEAMLINK]);
      dialog.open.and.returnValue({ afterClosed: () => of(true) } as any);

      // Nur ohne Einlösung gibt es den Knopf
      expect(el().querySelectorAll('[data-testid="loeschen"]').length).toBe(1);
      (el().querySelector('[data-testid="loeschen"]') as HTMLButtonElement).click();

      expect(dialog.open).toHaveBeenCalled();
      expect((dialog.open.calls.mostRecent().args[1] as any).data.warnung).toBeTrue();
      const anfrage = http.expectOne(`${URL}/v1`);
      expect(anfrage.request.method).toBe('DELETE');
      anfrage.flush(null, { status: 204, statusText: 'No Content' });
      fixture.detectChanges();
      TestBed.inject(ApplicationRef).tick();
      expect(el().querySelectorAll('[data-testid="einladung"]').length).toBe(1);
      expect(el().querySelector('[data-testid="loesch-ansage"]')!.textContent).toContain('gelöscht');
      expect(document.activeElement?.id).toBe('aendern-knopf-t1');
    });

    it('nimmt eine schon gelöschte Einladung (404) aus der Liste', () => {
      mitTeams([VORBEREITET]);
      dialog.open.and.returnValue({ afterClosed: () => of(true) } as any);

      (el().querySelector('[data-testid="loeschen"]') as HTMLButtonElement).click();
      http.expectOne(`${URL}/v1`).flush({ detail: 'Invitation not found' }, { status: 404, statusText: 'Not Found' });
      fixture.detectChanges();

      expect(el().querySelectorAll('[data-testid="einladung"]').length).toBe(0);
    });

    it('zeigt den Satz zur Frist nicht, wenn die Zustimmung da ist', () => {
      mitTeams([{ ...VORBEREITET, team: { ...VORBEREITET.team!, zustimmung_am: '2026-12-01' } }, TEAMLINK]);

      expect(el().querySelector('[data-testid="ablauf-hinweis"]')).toBeNull();
    });

    it('löscht nichts ohne Bestätigung und zeigt den Grund bei 409', () => {
      mitTeams([VORBEREITET]);
      dialog.open.and.returnValue({ afterClosed: () => of(false) } as any);
      (el().querySelector('[data-testid="loeschen"]') as HTMLButtonElement).click();
      http.expectNone((r) => r.method === 'DELETE');

      dialog.open.and.returnValue({ afterClosed: () => of(true) } as any);
      (el().querySelector('[data-testid="loeschen"]') as HTMLButtonElement).click();
      http
        .expectOne(`${URL}/v1`)
        .flush({ detail: 'Diese Einladung wurde schon eingelöst.' }, { status: 409, statusText: 'Conflict' });
      fixture.detectChanges();

      expect(el().textContent).toContain('Diese Einladung wurde schon eingelöst.');
      // Die Liste kommt frisch vom Server: jetzt mit Einlösung, ohne „Löschen“
      http.expectOne(URL).flush({
        einloesen_eingerichtet: true,
        einladungen: [{ ...VORBEREITET, einloesungen: 1 }],
        teams_aktiv: true,
        aktuelle_saison: '2026',
        motive: MOTIVE,
        motiv_kategorien: KATEGORIEN,
        teamname_hinweis: 'x',
      });
      fixture.detectChanges();
      expect(el().querySelector('[data-testid="loeschen"]')).toBeNull();
    });

    it('trägt den Tag der Zustimmung nach, danach lässt er sich einschalten', () => {
      mitTeams([VORBEREITET]);
      (el().querySelector('[data-testid="aendern"]') as HTMLButtonElement).click();
      fixture.detectChanges();
      const k = fixture.componentInstance;

      k.neueZustimmung = '2999-01-01';
      fixture.detectChanges();
      expect(k.aendernProblem(VORBEREITET)).toContain('Zukunft');

      k.neueZustimmung = '2026-12-01';
      fixture.detectChanges();
      (el().querySelector('[data-testid="aendern-speichern"]') as HTMLButtonElement).click();
      const anfrage = http.expectOne(`${URL}/v1`);
      expect(anfrage.request.body).toEqual({ team_zustimmung_nachtragen: '2026-12-01' });
      anfrage.flush({ ...VORBEREITET, team: { ...VORBEREITET.team!, zustimmung_am: '2026-12-01' } });
      fixture.detectChanges();

      expect(el().querySelector('[data-testid="team-art-zeile"]')!.textContent).toContain('Zustimmung vom 01.12.2026');
      expect(el().querySelector('[data-testid="schalten"]')!.textContent).toContain('Einschalten');
      (el().querySelector('[data-testid="schalten"]') as HTMLButtonElement).click();
      const schalten = http.expectOne(`${URL}/v1`);
      expect(schalten.request.body).toEqual({ abgeschaltet: false });
      schalten.flush({ ...VORBEREITET, abgeschaltet: false, zustand: 'aktiv' });
    });

    it('Team nach Anlass schickt kein Datum mit, auch wenn eines eingetragen war', () => {
      mitTeams([]);
      const k = fixture.componentInstance;
      k.notiz = 'Stand';
      k.teamName = 'Bayreuth';
      k.teamZustimmungAm = '2026-11-20';

      k.anlegen();

      const anfrage = http.expectOne((r) => r.method === 'POST' && r.url === URL);
      expect(anfrage.request.body.team_art).toBe('anlass');
      expect('team_zustimmung_am' in anfrage.request.body).toBeFalse();
      anfrage.flush(TEAMLINK);
    });

    it('zeigt in der Liste bei einem Team nach Gruppe Art und Tag der Zustimmung, sonst nicht', () => {
      const NACH_GRUPPE: Einladung = {
        ...TEAMLINK,
        id: 't2',
        team: { name: 'Netzfeuerwehr', motiv: 'vogel', saison: '2026', art: 'gruppe', zustimmung_am: '2026-11-20', mitglieder: 4 },
      };
      mitTeams([NACH_GRUPPE, TEAMLINK]);

      const [gruppe, anlass] = Array.from(el().querySelectorAll('[data-testid="einladung"]'));
      expect(gruppe.querySelector('[data-testid="team-art-zeile"]')!.textContent).toContain(
        'Nach Gruppe, Zustimmung vom 20.11.2026'
      );
      expect(anlass.querySelector('[data-testid="team-art-zeile"]')).toBeNull();
      expect(gruppe.querySelector('[data-testid="mitglieder"]')!.textContent!.trim()).toBe('4');
    });

    it('zeigt in der Liste Team mit Motiv und Saison und nur die Zahl der Mitglieder', () => {
      mitTeams([TEAMLINK, GRUPPE]);

      const [mit, ohne] = Array.from(el().querySelectorAll('[data-testid="einladung"]'));
      const team = mit.querySelector('[data-testid="team"]')!;
      expect(team.textContent).toContain('BDK 26 Berlin');
      expect(team.textContent).toContain('2026');
      // Frühere Schlüssel weiter als Bild, mit dem Namen als Alt-Text
      const bild = team.querySelector('img')!;
      expect(bild.getAttribute('src')).toBe('/meilensteine/vogel.svg');
      expect(bild.getAttribute('alt')).toBe('Vogel');
      expect(mit.querySelector('[data-testid="mitglieder"]')!.textContent!.trim()).toBe('36');
      expect(ohne.querySelector('[data-testid="team"]')!.textContent).toContain('kein Team');
      expect(el().textContent).toContain('nur die Zahl der Mitglieder');
    });

    it('zeigt ein Team mit Emoji als Zeichen mit dem deutschen Namen als Alt-Text', () => {
      mitTeams([{ ...TEAMLINK, team: { ...TEAMLINK.team!, motiv: '🚲', motiv_name: 'Fahrrad' } }]);

      const team = el().querySelector('[data-testid="team"]')!;
      const emoji = team.querySelector('[data-testid="motiv-emoji"]')!;
      expect(emoji.textContent!.trim()).toBe('🚲');
      expect(emoji.getAttribute('role')).toBe('img');
      expect(emoji.getAttribute('aria-label')).toBe('Fahrrad');
      expect(team.querySelector('img')).toBeNull();
    });

    it('sperrt Anlegen mit einem Motiv, das nicht in der Liste steht', () => {
      mitTeams([]);
      const k = fixture.componentInstance;
      k.notiz = 'Stand';
      k.teamName = 'Team';
      k.teamSaison = '2026';
      expect(k.kannAnlegen).toBeTrue();
      k.teamMotiv = '✝️';
      expect(k.kannAnlegen).toBeFalse();
      k.teamMotiv = 'vogel';
      expect(k.kannAnlegen).toBeFalse();
    });

    it('übernimmt das in der Auswahl gewählte Motiv', () => {
      mitTeams([]);
      const auswahl = fixture.debugElement.query((d) => d.name === 'app-motiv-auswahl');
      auswahl.componentInstance.waehlen('🚲');
      fixture.detectChanges();

      expect(fixture.componentInstance.teamMotiv).toBe('🚲');
      expect(el().querySelector('[data-testid="motiv-gewaehlt"]')!.textContent).toContain('Gewählt: Fahrrad');
    });

    /** ngModel meldet seine Steuerelemente erst nach einem Microtask an; whenStable wartet wegen
        des Selbst-Nachladens ewig. */
    const ruhe = () => new Promise((fertig) => setTimeout(fertig));

    function tippen(name: string, wert: string) {
      const feld = el().querySelector(`input[name="${name}"]`) as HTMLInputElement;
      feld.value = wert;
      feld.dispatchEvent(new Event('input'));
      feld.dispatchEvent(new Event('blur'));
    }

    it('setzt das Formular nach dem Anlegen auf Standard zurück, ohne Fehleranzeige an der Notiz', async () => {
      // Der Standard der Saison ist der Vorschlag des Servers (laufende oder nächste Saison)
      mitTeams([], true, 'Winter 26/27');
      await ruhe();
      const k = fixture.componentInstance;
      tippen('notiz', 'Selbsttest');
      tippen('erlaubteEinloesungen', '30');
      tippen('gueltigBis', SPAETER);
      tippen('teamName', 'Selbsttest');
      tippen('teamSaison', 'Winter');
      k.teamMotiv = '⚖️';
      fixture.detectChanges();

      const knopf = Array.from(el().querySelectorAll('button[type="submit"]'))[0] as HTMLButtonElement;
      expect(knopf.disabled).toBeFalse();
      knopf.click();
      http
        .expectOne((r) => r.method === 'POST' && r.url === URL)
        .flush({ ...TEAMLINK, id: 't2', notiz: 'Selbsttest', team: { ...TEAMLINK.team!, name: 'Selbsttest', mitglieder: 0 } });
      fixture.detectChanges();
      await ruhe();
      fixture.detectChanges();

      expect(k.notiz).toBe('');
      expect(k.erlaubteEinloesungen).toBe(1);
      expect(k.gueltigBis).not.toBe(SPAETER);
      expect(k.teamName).toBe('');
      expect(k.teamSaison).toBe('Winter 26/27');
      expect(k.teamMotiv).toBe('🌱');
      expect(k.teamArt).toBe('anlass');
      expect(k.abgeschaltetAnlegen).toBeFalse();
      const notiz = el().querySelector('input[name="notiz"]') as HTMLInputElement;
      expect(notiz.value).toBe('');
      expect(notiz.getAttribute('aria-invalid')).not.toBe('true');
      expect(el().querySelector('form .mat-form-field-invalid')).toBeNull();
      expect(el().querySelectorAll('[data-testid="einladung"]').length).toBe(1);
    });

    it('setzt ohne Schalter teams das Formular ebenso ohne Fehleranzeige zurück', async () => {
      mitTeams([], false);
      await ruhe();
      const k = fixture.componentInstance;
      tippen('notiz', 'Persönlicher Link');
      tippen('erlaubteEinloesungen', '5');
      tippen('gueltigBis', SPAETER);
      fixture.detectChanges();

      (el().querySelector('button[type="submit"]') as HTMLButtonElement).click();
      http.expectOne((r) => r.method === 'POST' && r.url === URL).flush({ ...GRUPPE, id: 'e2', notiz: 'Persönlicher Link' });
      fixture.detectChanges();
      await ruhe();
      fixture.detectChanges();

      expect(k.notiz).toBe('');
      expect(k.erlaubteEinloesungen).toBe(1);
      expect(k.gueltigBis).not.toBe(SPAETER);
      expect((el().querySelector('input[name="erlaubteEinloesungen"]') as HTMLInputElement).value).toBe('1');
      expect(el().querySelector('form .mat-form-field-invalid')).toBeNull();
    });

    it('bricht die Team-Pille in einer engen Tabelle nicht mitten im Wort um', () => {
      // Knapp über der Kartenbreite, mit langer Notiz: die Tabelle ist zu eng und gibt jeder
      // Spalte nur ihre Mindestbreite. Vorher war die der Pille ein Buchstabe („Sel / bstt / est“).
      (fixture.nativeElement as HTMLElement).style.display = 'block';
      (fixture.nativeElement as HTMLElement).style.width = '960px';
      mitTeams([
        { ...TEAMLINK, team: { ...TEAMLINK.team!, name: 'Selbsttest' } },
        { ...TEAMLINK, id: 't2', notiz: 'Kreisverband Beispielstadt, Infostand am Wochenmarkt', team: { ...TEAMLINK.team!, name: 'Grüne Jugend Beispielstadt' } },
      ]);

      expect(el().querySelector('thead')!.getBoundingClientRect().height).toBeGreaterThan(0);
      for (const name of Array.from(el().querySelectorAll('[data-testid="team"] app-team-pille .name')) as HTMLElement[]) {
        // Jedes Wort passt in die Breite der Pille: kein Wort ist breiter als sein Kasten
        expect(name.scrollWidth).toBeLessThanOrEqual(name.clientWidth + 1);
      }
      const selbsttest = el().querySelector('[data-testid="team"] app-team-pille .name') as HTMLElement;
      const zeile = parseFloat(getComputedStyle(selbsttest).lineHeight);
      expect(selbsttest.getBoundingClientRect().height).toBeLessThan(zeile * 1.5);
    });

    it('bricht den Teamnamen mit Saison in der Tabelle nur zwischen Wörtern um („Erste Entdecke / r“)', () => {
      // Breite wie die Admin-Seite am Desktop neben der Navigation: Vorher rechnete die Tabelle die
      // Saison mit ihrer Wortbreite, die Spalte wurde zu schmal und der Name brach im Wort.
      (fixture.nativeElement as HTMLElement).style.display = 'block';
      (fixture.nativeElement as HTMLElement).style.width = '956px';
      mitTeams([
        { ...TEAMLINK, team: { ...TEAMLINK.team!, name: 'Erste Entdecker', saison: 'Winter 26/27' } },
        {
          ...TEAMLINK,
          id: 't2',
          notiz: 'Kreisverband Musterland, Infostand',
          team: { ...TEAMLINK.team!, name: 'Radwegretter Musterland', saison: 'Winter 26/27' },
        },
      ]);

      const namen = Array.from(el().querySelectorAll('[data-testid="team"] app-team-pille .name')) as HTMLElement[];
      expect(namen.length).toBe(2);
      for (const name of namen) {
        const text = name.firstChild as Text;
        let anfang = 0;
        for (const wort of text.data.split(' ')) {
          // Jedes Wort steht in einer Zeile: genau ein Rechteck für seinen Bereich
          const bereich = document.createRange();
          bereich.setStart(text, anfang);
          bereich.setEnd(text, anfang + wort.length);
          expect(bereich.getClientRects().length).withContext(wort).toBe(1);
          anfang += wort.length + 1;
        }
      }
      // Die Saison bleibt am Stück
      for (const saison of Array.from(el().querySelectorAll('[data-testid="team"] app-team-pille .saison')) as HTMLElement[]) {
        expect(getComputedStyle(saison).whiteSpace).toBe('nowrap');
      }
    });

    it('zeigt den Kopier-Knopf neben dem gekürzten Link, mit Namen und mindestens 24 px', () => {
      mitTeams([TEAMLINK]);

      const zeile = el().querySelector('[data-testid="einladung"] .link-zeile') as HTMLElement;
      const text = zeile.querySelector('[data-testid="link-text"]') as HTMLElement;
      const knopf = zeile.querySelector('[data-testid="kopieren"]') as HTMLButtonElement;
      expect(getComputedStyle(zeile).display).toBe('flex');
      expect(text.contains(knopf)).toBeFalse();
      expect(text.getAttribute('title')).toBe(`${window.location.origin}/einladung#GruppenCode123`);
      expect(knopf.getAttribute('aria-label')).toBe('Link kopieren: Stand BDK');
      const t = text.getBoundingClientRect();
      const b = knopf.getBoundingClientRect();
      // Nebeneinander, nichts überdeckt
      expect(b.left).toBeGreaterThanOrEqual(t.right);
      expect(b.width).toBeGreaterThanOrEqual(24);
      expect(b.height).toBeGreaterThanOrEqual(24);
    });

    it('folgt beim Nachladen dem neuen Vorschlag, solange die Saison unverändert ist', () => {
      mitTeams([]);
      const k = fixture.componentInstance;
      (k as unknown as { uebernehmen(l: unknown): void }).uebernehmen({
        einloesen_eingerichtet: true,
        einladungen: [],
        teams_aktiv: true,
        aktuelle_saison: '2026',
        saison_vorschlag: 'Winter 26/27',
      });
      expect(k.teamSaison).toBe('Winter 26/27');
    });

    it('übernimmt beim Nachladen einen neuen Saison-Vorschlag nur, wenn niemand die Saison geändert hat', () => {
      mitTeams([]);
      const k = fixture.componentInstance;
      k.teamSaison = 'Winter';
      (k as unknown as { uebernehmen(l: unknown): void }).uebernehmen({
        einloesen_eingerichtet: true,
        einladungen: [],
        teams_aktiv: true,
        aktuelle_saison: '2027',
      });
      expect(k.teamSaison).toBe('Winter');
    });

    describe('Duell der Woche je Team (Jura 10.12.2026)', () => {
      const DUELL = `${URL}/teams/duell`;
      const SATZ = 'Macht euer Team beim freiwilligen Duell der Woche mit, sieht ein zweites Team …';
      // Erfundene Gruppe mit zwei Links desselben Teams
      const GRUPPEN_TEAM: Einladung = {
        ...GRUPPE,
        id: 'g1',
        notiz: 'Gruppe, Link 1',
        team: { name: 'Netzfeuerwehr', motiv: '🌱', saison: '2026', art: 'gruppe', zustimmung_am: '2026-12-01', mitglieder: 9 },
      };
      const ZWEITER_LINK: Einladung = { ...GRUPPEN_TEAM, id: 'g2', notiz: 'Gruppe, Link 2' };
      const heute = () => new Date().toISOString().slice(0, 10);

      function mitSatz(einladungen: Einladung[]) {
        http.expectOne(URL).flush({
          einloesen_eingerichtet: true,
          einladungen,
          teams_aktiv: true,
          aktuelle_saison: '2026',
          motive: MOTIVE,
          motiv_kategorien: KATEGORIEN,
          duell_gruppen_satz: SATZ,
        });
        fixture.detectChanges();
      }

      it('zeigt je Team das Häkchen und bei Gruppen den Stand der Info', () => {
        mitSatz([TEAMLINK, { ...GRUPPEN_TEAM, team: { ...GRUPPEN_TEAM.team!, duell_info_am: '2026-12-09' } }]);

        expect(el().querySelectorAll('[data-testid="nicht-im-duell"]').length).toBe(2);
        const infos = el().querySelectorAll('[data-testid="duell-info"]');
        expect(infos.length).toBe(1);
        expect(infos[0].textContent).toContain('Duell-Info verschickt am 09.12.2026');
        // Der Satz für die Info steht einmal über der Tabelle, weil es ein Team nach Gruppe gibt
        expect(el().querySelector('[data-testid="duell-satz-text"]')!.textContent).toContain(SATZ);
      });

      it('zeigt den Satz nicht ohne Team nach Gruppe, aber im Formular bei „Team nach Gruppe“', () => {
        mitSatz([TEAMLINK]);
        expect(el().querySelector('[data-testid="duell-satz"]')).toBeNull();

        fixture.componentInstance.teamArt = 'gruppe';
        fixture.detectChanges();
        const block = el().querySelector('[data-testid="team-block"]') as HTMLElement;
        expect(block.querySelector('[data-testid="duell-satz-text"]')!.textContent).toContain(SATZ);
      });

      it('setzt „Nicht ins Duell“ für das ganze Team und sagt es an', () => {
        mitSatz([GRUPPEN_TEAM, ZWEITER_LINK]);

        const haekchen = el().querySelector('[data-testid="nicht-im-duell"] input') as HTMLInputElement;
        haekchen.click();
        fixture.detectChanges();

        const anfrage = http.expectOne(DUELL);
        expect(anfrage.request.method).toBe('PUT');
        expect(anfrage.request.body).toEqual({ saison: '2026', name: 'Netzfeuerwehr', nicht_im_duell: true });
        anfrage.flush({ name: 'Netzfeuerwehr', saison: '2026', nicht_im_duell: true, duell_info_am: null });
        fixture.detectChanges();

        const komponente = fixture.componentInstance;
        expect(komponente.einladungen!.every((e) => e.team!.nicht_im_duell)).toBeTrue();
        expect(el().querySelector('[data-testid="duell-ansage"]')!.textContent).toContain(
          'Netzfeuerwehr ist nicht im Duell der Woche.',
        );
      });

      it('vermerkt die Info mit dem heutigen Tag', () => {
        mitSatz([GRUPPEN_TEAM]);

        (el().querySelector('[data-testid="duell-info-vermerken"]') as HTMLButtonElement).click();
        const anfrage = http.expectOne(DUELL);
        expect(anfrage.request.body).toEqual({ saison: '2026', name: 'Netzfeuerwehr', info_am: heute() });
        anfrage.flush({ name: 'Netzfeuerwehr', saison: '2026', nicht_im_duell: false, duell_info_am: heute() });
        fixture.detectChanges();

        expect(el().querySelector('[data-testid="duell-info"]')!.textContent).toContain('Duell-Info verschickt am');
        expect(el().querySelector('[data-testid="duell-info-vermerken"]')).toBeNull();
      });

      it('meldet einen Fehler, ohne den Stand zu ändern', () => {
        mitSatz([GRUPPEN_TEAM]);

        (el().querySelector('[data-testid="nicht-im-duell"] input') as HTMLInputElement).click();
        fixture.detectChanges();
        http.expectOne(DUELL).flush({ detail: 'x' }, { status: 500, statusText: 'Fehler' });
        fixture.detectChanges();

        expect(el().querySelector('[data-testid="duell-fehler"]')!.textContent).toContain(
          'Die Einstellung zum Duell konnte nicht gespeichert werden.',
        );
        expect(fixture.componentInstance.einladungen![0].team!.nicht_im_duell).toBeFalsy();
        // Die Checkbox springt zurück
        const input = el().querySelector('[data-testid="nicht-im-duell"] input') as HTMLInputElement;
        expect(input.checked).toBeFalse();
      });

      it('sperrt während des Speicherns alle Duell-Checkboxen; ein ignorierter Klick springt zurück', () => {
        const ANDERES: Einladung = {
          ...GRUPPEN_TEAM,
          id: 'g3',
          team: { ...GRUPPEN_TEAM.team!, name: 'Sonnenwerk' },
        };
        mitSatz([GRUPPEN_TEAM, ANDERES]);

        (el().querySelector('[data-testid="nicht-im-duell"] input') as HTMLInputElement).click();
        fixture.detectChanges();
        const inputs = Array.from(
          el().querySelectorAll('[data-testid="nicht-im-duell"] input'),
        ) as HTMLInputElement[];
        expect(inputs.every((i) => i.disabled)).toBeTrue();
        expect((el().querySelector('[data-testid="duell-info-vermerken"]') as HTMLButtonElement).disabled).toBeTrue();

        const kasten = { checked: true };
        fixture.componentInstance.duellSetzen(fixture.componentInstance.einladungen![1], true, kasten);
        expect(kasten.checked).toBeFalse();
        http.expectOne(DUELL).flush({ name: 'Netzfeuerwehr', saison: '2026', nicht_im_duell: true, duell_info_am: null });
        fixture.detectChanges();
        const danach = Array.from(
          el().querySelectorAll('[data-testid="nicht-im-duell"] input'),
        ) as HTMLInputElement[];
        expect(danach.every((i) => !i.disabled)).toBeTrue();
      });

      it('zählt Teams nach Gruppe ohne Duell-Info je Team einmal', () => {
        const VERSCHICKT: Einladung = {
          ...GRUPPEN_TEAM,
          id: 'g4',
          team: { ...GRUPPEN_TEAM.team!, name: 'Sonnenwerk', duell_info_am: '2026-12-09' },
        };
        mitSatz([GRUPPEN_TEAM, ZWEITER_LINK, VERSCHICKT, TEAMLINK]);
        expect(el().querySelector('[data-testid="duell-info-offen"]')!.textContent).toContain(
          '1 Team nach Gruppe ohne Duell-Info',
        );
      });

      it('meldet einen Kopierfehler beim Satz mit eigenem Text', async () => {
        mitSatz([GRUPPEN_TEAM]);
        const abgelehnt = Promise.reject(new Error('nein'));
        abgelehnt.catch(() => undefined);
        spyOn(navigator.clipboard, 'writeText').and.returnValue(abgelehnt);
        (el().querySelector('[data-testid="duell-satz-kopieren"]') as HTMLButtonElement).click();
        await new Promise((fertig) => setTimeout(fertig));
        fixture.detectChanges();
        expect(el().querySelector('[data-testid="duell-satz-kopierfehler"]')!.textContent).toContain(
          'Den Satz bitte von Hand markieren',
        );
        expect(fixture.componentInstance.kopierenFehler).toBeFalse();
      });
    });

    describe('Team umbenennen', () => {
      // Erfundene Namen: ein Team nach Anlass mit dem Namen einer Gruppe darin
      const ANLASS: Einladung = {
        ...GRUPPE,
        id: 'u1',
        notiz: 'Stand Sommerfest',
        team: { name: 'Initiative Sonnenfeld Sommer 26', motiv: 'vogel', saison: '2026', art: 'anlass', mitglieder: 12 },
      };
      const UMBENENNEN = `${URL}/teams/umbenennen`;
      const heute = () => new Date().toISOString().slice(0, 10);

      function oeffnen() {
        (el().querySelector('[data-testid="umbenennen"]') as HTMLButtonElement).click();
        fixture.detectChanges();
      }

      function speichern(): HTMLButtonElement {
        return el().querySelector('[data-testid="umbenennen-speichern"]') as HTMLButtonElement;
      }

      it('gibt es nur an Links mit Team und nur mit Schalter teams', () => {
        mitTeams([ANLASS, GRUPPE]);
        expect(el().querySelectorAll('[data-testid="umbenennen"]').length).toBe(1);
      });

      it('öffnet mit dem heutigen Team, ein Ziel je Dialog: Ändern schließt sich', () => {
        mitTeams([ANLASS]);
        (el().querySelector('[data-testid="aendern"]') as HTMLButtonElement).click();
        fixture.detectChanges();

        oeffnen();

        expect(el().querySelector('[data-testid="aendern-zeile"]:not([data-testid="umbenennen-zeile"])')).toBeNull();
        const zeile = el().querySelector('[data-testid="umbenennen-zeile"]')!;
        expect(zeile.textContent).toContain('alle 12 Mitglieder');
        expect(zeile.textContent).toContain('Die Mitglieder gehen mit, ihre Nummern bleiben.');
        expect(fixture.componentInstance.umbenennenName).toBe('Initiative Sonnenfeld Sommer 26');
        expect(fixture.componentInstance.umbenennenArt).toBe('anlass');
        // Unverändert geht nicht
        expect(speichern().disabled).toBeTrue();
      });

      it('in eine Gruppe nur mit Datum der Zustimmung, höchstens heute; schickt Name, Art und Datum', () => {
        mitTeams([ANLASS]);
        oeffnen();
        const k = fixture.componentInstance;
        k.umbenennenName = '  Initiative Sonnenfeld ';
        k.umbenennenArt = 'gruppe';
        fixture.detectChanges();

        expect(el().querySelector('[data-testid="umbenennen-zustimmung"]')).not.toBeNull();
        expect(speichern().disabled).toBeTrue();
        expect(el().querySelector('[data-testid="umbenennen-problem"]')!.textContent).toContain(
          'Erst umbenennen, wenn die schriftliche Zustimmung da ist',
        );
        k.umbenennenZustimmungAm = '2999-01-01';
        fixture.detectChanges();
        expect(speichern().disabled).toBeTrue();

        k.umbenennenZustimmungAm = heute();
        fixture.detectChanges();
        expect(speichern().disabled).toBeFalse();
        expect(el().querySelector('[data-testid="umbenennen-mitglieder-hinweis"]')).not.toBeNull();
        speichern().click();

        const anfrage = http.expectOne((r) => r.method === 'POST' && r.url === UMBENENNEN);
        expect(anfrage.request.body).toEqual({
          saison: '2026',
          alter_name: 'Initiative Sonnenfeld Sommer 26',
          neuer_name: 'Initiative Sonnenfeld',
          art: 'gruppe',
          zustimmung_am: heute(),
        });
        anfrage.flush({ name: 'Initiative Sonnenfeld', saison: '2026', art: 'gruppe', zustimmung_am: heute(), mitglieder: 12 });
        fixture.detectChanges();

        // Danach die Liste frisch vom Server: alle Links des Teams heißen jetzt neu
        http.expectOne(URL).flush({ einloesen_eingerichtet: true, einladungen: [], teams_aktiv: true });
        fixture.detectChanges();
        expect(el().querySelector('[data-testid="umbenennen-zeile"]')).toBeNull();
        expect(el().querySelector('[data-testid="umbenannt-ansage"]')!.textContent).toContain(
          'Team umbenannt in Initiative Sonnenfeld; 12 Mitglieder gehen mit.',
        );
      });

      it('nach einem Widerruf neutral ohne Datum und ohne Hinweis an die Mitglieder', () => {
        mitTeams([
          {
            ...ANLASS,
            team: { ...ANLASS.team!, name: 'Initiative Sonnenfeld', art: 'gruppe', zustimmung_am: '2026-11-30' },
          },
        ]);
        oeffnen();
        const k = fixture.componentInstance;
        expect(k.umbenennenZustimmungAm).toBe('2026-11-30');
        k.umbenennenArt = 'anlass';
        k.umbenennenName = 'Team Winter 26';
        fixture.detectChanges();

        expect(el().querySelector('[data-testid="umbenennen-zustimmung"]')).toBeNull();
        expect(el().querySelector('[data-testid="umbenennen-mitglieder-hinweis"]')).toBeNull();
        speichern().click();

        const anfrage = http.expectOne(UMBENENNEN);
        expect(anfrage.request.body).toEqual({
          saison: '2026',
          alter_name: 'Initiative Sonnenfeld',
          neuer_name: 'Team Winter 26',
          art: 'anlass',
        });
        anfrage.flush({ name: 'Team Winter 26', saison: '2026', art: 'anlass', zustimmung_am: null, mitglieder: 12 });
        http.expectOne(URL).flush({ einloesen_eingerichtet: true, einladungen: [] });
      });

      it('zeigt bei 409 den Text des Servers und lässt den Dialog offen', () => {
        mitTeams([ANLASS]);
        oeffnen();
        fixture.componentInstance.umbenennenName = 'BDK 26 Berlin';
        fixture.detectChanges();
        speichern().click();

        http
          .expectOne(UMBENENNEN)
          .flush({ detail: 'Ein Team mit diesem Namen gibt es in dieser Saison schon.' }, { status: 409, statusText: 'Conflict' });
        fixture.detectChanges();

        expect(el().querySelector('[data-testid="umbenennen-fehler"]')!.textContent).toContain(
          'Ein Team mit diesem Namen gibt es in dieser Saison schon.',
        );
        expect(el().querySelector('[data-testid="umbenennen-zeile"]')).not.toBeNull();
      });

      it('nach einem Widerruf nur mit neuem Namen, und nie in eine andere Gruppe', () => {
        mitTeams([
          {
            ...ANLASS,
            team: { ...ANLASS.team!, name: 'Initiative Sonnenfeld', art: 'gruppe', zustimmung_am: '2026-11-30' },
          },
        ]);
        oeffnen();
        const k = fixture.componentInstance;
        k.umbenennenArt = 'anlass';
        fixture.detectChanges();
        expect(speichern().disabled).toBeTrue();
        expect(el().querySelector('[data-testid="umbenennen-problem"]')!.textContent).toContain('neuen, neutralen Namen');

        k.umbenennenArt = 'gruppe';
        k.umbenennenName = 'Verein Talblick';
        fixture.detectChanges();
        expect(speichern().disabled).toBeTrue();
        expect(el().querySelector('[data-testid="umbenennen-problem"]')!.textContent).toContain(
          'Für eine andere Gruppe einen neuen Teamlink anlegen',
        );
      });

      it('in eine Gruppe nur, wenn der Gruppenname schon im bisherigen Namen steht', () => {
        mitTeams([ANLASS]);
        oeffnen();
        const k = fixture.componentInstance;
        k.umbenennenArt = 'gruppe';
        k.umbenennenZustimmungAm = heute();
        k.umbenennenName = 'Netzfeuerwehr';
        fixture.detectChanges();
        expect(speichern().disabled).toBeTrue();
        expect(el().querySelector('[data-testid="umbenennen-problem"]')!.textContent).toContain(
          'Für eine andere Gruppe einen neuen Teamlink anlegen',
        );

        // Groß/klein, Leerraum und Satzzeichen zählen nicht
        k.umbenennenName = 'INITIATIVE  sonnenfeld!';
        fixture.detectChanges();
        expect(speichern().disabled).toBeFalse();
      });

      it('Schreibkorrektur einer Gruppe: höchstens 2 Zeichen, nur mit Häkchen, ohne neuen Hinweis', () => {
        mitTeams([
          {
            ...ANLASS,
            team: { ...ANLASS.team!, name: 'Initiative Sonnenfeld', art: 'gruppe', zustimmung_am: '2026-11-30' },
          },
        ]);
        oeffnen();
        const k = fixture.componentInstance;
        const problem = () => el().querySelector('[data-testid="umbenennen-problem"]')!.textContent!;
        expect(el().querySelector('[data-testid="umbenennen-nur-schreibweise"]')).toBeNull();

        k.umbenennenName = 'Initiative Sonnental';
        fixture.detectChanges();
        expect(speichern().disabled).toBeTrue();
        expect(problem()).toContain('höchstens 2 Zeichen');

        k.umbenennenName = 'Initiative Sonnen-Feld';
        fixture.detectChanges();
        expect(speichern().disabled).toBeTrue();
        expect(problem()).toContain('Bitte bestätigen');
        expect(el().querySelector('[data-testid="umbenennen-nur-schreibweise"]')).not.toBeNull();
        expect(el().querySelector('[data-testid="umbenennen-mitglieder-hinweis"]')).toBeNull();

        k.umbenennenNurSchreibweise = true;
        fixture.detectChanges();
        expect(speichern().disabled).toBeFalse();
        speichern().click();

        const anfrage = http.expectOne(UMBENENNEN);
        expect(anfrage.request.body).toEqual({
          saison: '2026',
          alter_name: 'Initiative Sonnenfeld',
          neuer_name: 'Initiative Sonnen-Feld',
          art: 'gruppe',
          zustimmung_am: '2026-11-30',
          nur_schreibweise: true,
        });
        anfrage.flush({ name: 'Initiative Sonnen-Feld', saison: '2026', art: 'gruppe', zustimmung_am: '2026-11-30', mitglieder: 12 });
        http.expectOne(URL).flush({ einloesen_eingerichtet: true, einladungen: [] });
      });

      it('sperrt verbotene Zeichen wie beim Anlegen', () => {
        mitTeams([ANLASS]);
        oeffnen();
        fixture.componentInstance.umbenennenName = 'Team / Ort';
        fixture.detectChanges();

        expect(speichern().disabled).toBeTrue();
      });
    });
  });
});
