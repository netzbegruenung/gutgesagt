import { FunktionenService } from '../services/funktionen.service';
import { TAGESDECKEL_MELDUNG } from '../beitragsformular/speicherfehler';
import { ComponentFixture, TestBed, fakeAsync, tick } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { provideRouter } from '@angular/router';
import { provideNoopAnimations } from '@angular/platform-browser/animations';
import { HierFehltEineAntwortComponent } from './hier-fehlt-eine-antwort.component';
import { Art9EinwilligungZustand } from '../services/art9-einwilligung-zustand';
import { EINWILLIGUNG_HINWEIS_KNOPF } from '../einwilligung/einwilligung-hinweis.component';
import { entwurfSichern } from '../einwilligung/entwurf-vor-einwilligung';
import { environment } from '../../environments/environment';
import { erwarteCc0Hinweis } from '../shared/cc0-hinweis/cc0-hinweis.testing';
import { LADE_TIMEOUT_MS, WIEDERHOLUNG_MS } from '../shared/lade-wiederholung';
import { By } from '@angular/platform-browser';
import { MatDialog, MatDialogRef } from '@angular/material/dialog';
import { of } from 'rxjs';
import { AuthService } from '../auth/auth.service';
import { AussagekarteComponent } from '../shared/aussagekarte/aussagekarte.component';
import { BestaetigungsDialogComponent } from '../shared/components/bestaetigungs-dialog/bestaetigungs-dialog.component';

const SPRACHE_URL = `${environment.baseUrl}/api/v1/spracherkennung`;
const LISTE_URL = `${environment.baseUrl}/api/v1/statement/unbeantwortet`;
const ENTFERNEN_URL = (id: string) => `${environment.baseUrl}/api/v1/moderation/content/statement/${id}`;
const VORAB_URL = `${environment.baseUrl}/api/v1/statement/vorab`;
const THEMEN_URL = `${environment.baseUrl}/api/v1/statement/themen`;
const ZUORDNEN_URL = `${THEMEN_URL}/zuordnen`;
const VORSCHLAG_URL = `${THEMEN_URL}/vorschlaege`;
const THEMEN = [
  { schluessel: 'klima', name: 'Klima' },
  { schluessel: 'energie-heizen', name: 'Energie und Heizen' },
  { schluessel: 'verkehr', name: 'Verkehr' },
];

type Zeile = {
  statement_id: string;
  statement_text: string;
  personen_ohne_treffer: number;
  themen?: Array<{ schluessel: string; name: string }>;
};

describe('HierFehltEineAntwortComponent', () => {
  let fixture: ComponentFixture<HierFehltEineAntwortComponent>;
  let http: HttpTestingController;

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [HierFehltEineAntwortComponent],
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        { provide: FunktionenService, useValue: { stand$: () => of(false) } },
        provideRouter([]),
        provideNoopAnimations(),
      ],
    }).compileComponents();

    TestBed.inject(Art9EinwilligungZustand).setzen('eingewilligt');
    fixture = TestBed.createComponent(HierFehltEineAntwortComponent);
    http = TestBed.inject(HttpTestingController);
    fixture.detectChanges();
    // Themenvorschlaege (#401) an, damit die Seite sie zeigt; Standard im Dienst ist aus.
    http.expectOne(THEMEN_URL).flush({ themen: THEMEN, vorschlaege: true });
  });

  afterEach(() => http.verify());

  function element(): HTMLElement {
    return fixture.nativeElement as HTMLElement;
  }

  function text(): string {
    return element().textContent ?? '';
  }

  function aussagen(): HTMLElement[] {
    return Array.from(element().querySelectorAll('[data-testid="unbeantwortete-aussage"]'));
  }

  function liefern(liste: Zeile[], url = LISTE_URL) {
    http.expectOne(url).flush({ aussagen: liste.map((z) => ({ themen: [], ...z })) });
    fixture.detectChanges();
  }

  function knopf(bereich: Element, name: string): HTMLButtonElement {
    const knoepfe = Array.from(bereich.querySelectorAll('button')) as HTMLButtonElement[];
    return knoepfe.find((k) => k.textContent?.trim() === name)!;
  }

  it('zeigt über dem Knopf zum Anlegen einer Aussage den CC0-Hinweis mit Links auf CC0 und die Nutzungsbedingungen (#415)', () => {
    liefern([]);

    const hinweis = erwarteCc0Hinweis(element().querySelector('.vorab')!);
    expect(hinweis.nextElementSibling!.classList).toContain('aussage-anlegen');
  });

  it('zeigt die unbeantworteten Aussagen in der gelieferten Reihenfolge', () => {
    liefern([
      { statement_id: 'a-1', statement_text: 'Wärmepumpen sind zu teuer', personen_ohne_treffer: 3 },
      { statement_id: 'a-2', statement_text: 'Windräder sind hässlich', personen_ohne_treffer: 0 },
    ]);

    const zeilen = aussagen();
    expect(zeilen.length).toBe(2);
    expect(zeilen[0].textContent).toContain('Wärmepumpen sind zu teuer');
    expect(zeilen[1].textContent).toContain('Windräder sind hässlich');
  });

  // Geschwaetzigkeit 09.12.: eine Zeile Einleitung, kein Etikett „Unbeantwortete Aussage“ je Karte
  it('sagt in einer Zeile, was hier steht, und trägt kein Etikett an den Karten', () => {
    liefern([{ statement_id: 'a-1', statement_text: 'Wärmepumpen sind zu teuer', personen_ohne_treffer: 3 }]);

    const einleitung = element().querySelector('p.einleitung')!;
    expect(einleitung.textContent?.replace(/\s+/g, ' ').trim()).toBe('Antwort fehlt · oft gesucht zuerst');
    expect(text()).not.toMatch(/unbeantwortete aussage/i);
  });

  it('markiert, wonach ohne Treffer gesucht wurde, mit der Zahl der Personen, sonst ohne Zahl (#645)', () => {
    liefern([
      { statement_id: 'a-1', statement_text: 'Wärmepumpen sind zu teuer', personen_ohne_treffer: 3 },
      { statement_id: 'a-2', statement_text: 'Windräder sind hässlich', personen_ohne_treffer: 0 },
    ]);

    const [gesucht, ohneKommentar] = aussagen();
    expect(gesucht.querySelector('.gesucht-text')?.textContent?.trim()).toBe(
      '3 Personen suchten das ohne Treffer',
    );
    expect(ohneKommentar.querySelector('.gesucht')).toBeNull();
    expect(ohneKommentar.textContent).not.toMatch(/\d/);
  });

  it('zeigt eine einzelne Person im Singular', () => {
    liefern([{ statement_id: 'a-1', statement_text: 'Wärmepumpen sind zu teuer', personen_ohne_treffer: 1 }]);

    expect(aussagen()[0].querySelector('.gesucht-text')?.textContent?.trim()).toBe(
      '1 Person suchte das ohne Treffer',
    );
  });

  it('"Antwort schreiben" steht als leere Antwort-Blase unter der Aussage und führt ins Kommentarformular (#645)', () => {
    liefern([{ statement_id: 'a-1', statement_text: 'Wärmepumpen sind zu teuer', personen_ohne_treffer: 0 }]);

    const zeile = aussagen()[0];
    const knopf = zeile.querySelector('a.antworten') as HTMLAnchorElement;
    expect(knopf.querySelector('span')!.textContent?.trim()).toBe('Antwort schreiben');
    // Nicht gefüllt (17.12.2026): sonst stünden vier gefüllte Knöpfe auf einem Bildschirm (Gefüllt = tun)
    expect(knopf.classList).not.toContain('dark-green-button');
    expect(knopf.getAttribute('href')).toBe('/workflow/add-commentary?aussage=a-1&von=hier-fehlt-eine-antwort');
    // Die Tür steht als Antwort-Blase in der Aussagekarte, und Screenreader hören, worauf sie antwortet.
    expect(knopf.closest('app-aussagekarte .aussagekarte-antwort')).not.toBeNull();
    const text = element().querySelector('#' + knopf.getAttribute('aria-describedby'));
    expect(text?.textContent).toContain('Wärmepumpen sind zu teuer');
  });

  it('klappt "Aussage vorab anlegen" erst auf Wunsch auf (#645)', () => {
    liefern([]);

    const vorab = element().querySelector('details.vorab') as HTMLDetailsElement;
    expect(vorab.open).toBeFalse();
    expect(vorab.querySelector('summary')?.textContent?.trim()).toBe('Aussage vorab anlegen');
  });

  it('sagt, wenn gerade nichts fehlt', () => {
    liefern([]);

    expect(aussagen().length).toBe(0);
    expect(text()).toContain('Gerade fehlt keine Antwort');
  });

  it('meldet einen Ladefehler, ohne zum Neuladen aufzufordern', () => {
    http.expectOne(LISTE_URL).flush('kaputt', { status: 500, statusText: 'Server Error' });
    fixture.detectChanges();

    expect(text()).toContain('konnten gerade nicht geladen werden');
    expect(text()).toContain('Die Seite versucht es weiter.');
    expect(text()).not.toMatch(/neu laden/i);
    expect(element().querySelector('[aria-live="polite"]')?.textContent?.trim()).toBe(
      'Die Aussagen konnten gerade nicht geladen werden.',
    );
  });

  it('versucht es nach einem Serverfehler von selbst erneut und sagt die Rückkehr an', fakeAsync(() => {
    http.expectOne(LISTE_URL).flush('kaputt', { status: 503, statusText: 'Unavailable' });
    fixture.detectChanges();
    tick(WIEDERHOLUNG_MS[0]);
    liefern([{ statement_id: 'a-1', statement_text: 'Wärmepumpen sind zu teuer', personen_ohne_treffer: 0 }]);

    expect(aussagen().length).toBe(1);
    expect(element().querySelector('.ladefehler')).toBeNull();
    expect(element().querySelector('[aria-live="polite"]')?.textContent?.trim()).toBe('Die Aussagen sind wieder da.');
    fixture.destroy();
  }));

  it('plant bei einem Fehler, den Warten nicht behebt (403), keinen Versuch; der Knopf lädt sofort', fakeAsync(() => {
    http.expectOne(LISTE_URL).flush('nein', { status: 403, statusText: 'Forbidden' });
    fixture.detectChanges();
    expect(text()).not.toContain('Die Seite versucht es weiter.');
    tick(WIEDERHOLUNG_MS[WIEDERHOLUNG_MS.length - 1]);
    http.expectNone(LISTE_URL);

    (element().querySelector('button.erneut-versuchen') as HTMLButtonElement).click();
    fixture.detectChanges();
    expect(text()).toContain('Neuer Versuch läuft');
    liefern([]);
    expect(element().querySelector('.ladefehler')).toBeNull();
    fixture.destroy();
  }));

  it('wertet eine hängende Anfrage nach dem Timeout als Fehler und versucht es erneut', fakeAsync(() => {
    liefern([]);
    // Neue Anfrage innerhalb von fakeAsync, damit der Timeout auf der Testuhr laeuft
    fixture.componentInstance.filtern(null);
    http.expectOne(LISTE_URL);
    tick(LADE_TIMEOUT_MS);
    fixture.detectChanges();
    expect(text()).toContain('konnten gerade nicht geladen werden');
    tick(WIEDERHOLUNG_MS[0]);
    liefern([]);
    expect(element().querySelector('.ladefehler')).toBeNull();
    fixture.destroy();
  }));

  describe('Themen', () => {
    const themenKnopf = () => aussagen()[0].querySelector('.aussagekarte-antwort > .themen-umschalter') as HTMLButtonElement;

    it('Knopf ohne Thema: „Thema“; bei mehreren das erste und „+n“, die übrigen Namen für Screenreader', () => {
      const motiv = { motiv: 'themen/klima.svg' };
      liefern([
        { statement_id: 'a-1', statement_text: 'x', personen_ohne_treffer: 0 },
        { statement_id: 'a-2', statement_text: 'y', personen_ohne_treffer: 0, themen: [{ ...THEMEN[0], ...motiv }, { ...THEMEN[1], ...motiv }] },
      ]);
      expect(themenKnopf().textContent!.replace(/\s+/g, ' ').trim()).toBe('Thema zuordnen');
      const zwei = aussagen()[1].querySelector('.themen-umschalter')!;
      expect(zwei.querySelectorAll('img').length).toBe(1);
      expect(zwei.querySelector('.thema-name')!.textContent).toBe('Klima');
      expect(zwei.querySelector('.thema-mehr')!.textContent).toBe('+1');
      expect(zwei.querySelector('.cdk-visually-hidden')!.textContent).toBe(', Energie und Heizen');
    });

    it('filtert nach einem Thema und lädt die Liste dafür neu', () => {
      liefern([{ statement_id: 'a-1', statement_text: 'Wärmepumpen sind zu teuer', personen_ohne_treffer: 0 }]);

      element().querySelector<HTMLButtonElement>('app-themen-filter .themen-knopf')!.click();
      fixture.detectChanges();
      knopf(element().querySelector('app-themen-filter')!, 'Verkehr').click();
      fixture.detectChanges();

      liefern([], `${LISTE_URL}?thema=verkehr`);
      expect(text()).toContain('Zu diesem Thema fehlt gerade keine Antwort');
    });

    it('zeigt die Themen jeder Aussage', () => {
      liefern([
        {
          statement_id: 'a-1',
          statement_text: 'Wärmepumpen sind zu teuer',
          personen_ohne_treffer: 0,
          themen: [THEMEN[1]],
        },
      ]);

      const marken = Array.from(aussagen()[0].querySelectorAll('.thema-marke')).map((m) => m.textContent?.trim());
      expect(marken).toEqual(['Energie und Heizen']);
      expect(themenKnopf().textContent).toContain('Themen ändern');
      expect(themenKnopf().querySelector('.thema-name')!.classList).not.toContain('cdk-visually-hidden');
    });

    it('ordnet einer vorhandenen Aussage nachträglich ein Thema zu', () => {
      liefern([{ statement_id: 'a-1', statement_text: 'Wärmepumpen sind zu teuer', personen_ohne_treffer: 0 }]);

      themenKnopf().click();
      fixture.detectChanges();
      knopf(aussagen()[0].querySelector('app-themen-auswahl')!, 'Energie und Heizen').click();

      const anfrage = http.expectOne(ZUORDNEN_URL);
      expect(anfrage.request.method).toBe('PUT');
      expect(anfrage.request.body).toEqual({ statement_id: 'a-1', themen: ['energie-heizen'] });
      anfrage.flush({ statement_id: 'a-1', themen: [THEMEN[1]] });
      fixture.detectChanges();

      expect(aussagen()[0].querySelector('.thema-marke')?.textContent?.trim()).toBe('Energie und Heizen');
    });

    it('baut einen zweiten schnellen Klick auf dem ersten auf und speichert der Reihe nach', () => {
      liefern([{ statement_id: 'a-1', statement_text: 'Wärmepumpen sind zu teuer', personen_ohne_treffer: 0 }]);
      themenKnopf().click();
      fixture.detectChanges();
      const auswahl = () => aussagen()[0].querySelector('app-themen-auswahl')!;

      knopf(auswahl(), 'Klima').click();
      fixture.detectChanges();
      knopf(auswahl(), 'Energie und Heizen').click();
      fixture.detectChanges();

      const erste = http.expectOne(ZUORDNEN_URL);
      expect(erste.request.body.themen).toEqual(['klima']);
      erste.flush({ statement_id: 'a-1', themen: [THEMEN[0]] });
      fixture.detectChanges();
      // Zwischen den beiden Antworten zeigt die Seite schon beide Themen.
      expect(aussagen()[0].querySelector('.thema-mehr')!.textContent).toBe('+1');

      const zweite = http.expectOne(ZUORDNEN_URL);
      expect(zweite.request.body.themen).toEqual(['klima', 'energie-heizen']);
      zweite.flush({ statement_id: 'a-1', themen: [THEMEN[0], THEMEN[1]] });
      fixture.detectChanges();

      expect(aussagen()[0].querySelector('.thema-marke')!.textContent!.trim()).toBe('Klima');
      expect(themenKnopf().textContent).toContain('Energie und Heizen');
    });

    it('meldet, wenn das Zuordnen scheitert', () => {
      liefern([{ statement_id: 'a-1', statement_text: 'Wärmepumpen sind zu teuer', personen_ohne_treffer: 0 }]);

      themenKnopf().click();
      fixture.detectChanges();
      knopf(aussagen()[0].querySelector('app-themen-auswahl')!, 'Klima').click();
      http.expectOne(ZUORDNEN_URL).flush('kaputt', { status: 500, statusText: 'Server Error' });
      fixture.detectChanges();

      expect(text()).toContain('Themen nicht gespeichert.');
      expect(aussagen()[0].querySelector('.thema-marke')).toBeNull();
    });
  });

  describe('Aussage vorab anlegen', () => {
    function eingeben(wert: string) {
      const feld = element().querySelector('textarea[name="aussage"]') as HTMLTextAreaElement;
      feld.value = wert;
      feld.dispatchEvent(new Event('input'));
      fixture.detectChanges();
    }

    function anlegen() {
      (element().querySelector('button.aussage-anlegen') as HTMLButtonElement).click();
      fixture.detectChanges();
    }

    beforeEach(() => liefern([]));

    it('legt die Aussage an und lädt die Liste neu', () => {
      eingeben('  Das Heizungsgesetz enteignet uns  ');
      anlegen();

      const anfrage = http.expectOne(VORAB_URL);
      expect(anfrage.request.method).toBe('POST');
      expect(anfrage.request.body).toEqual({ text: 'Das Heizungsgesetz enteignet uns', themen: [] });
      anfrage.flush({
        statement_was_new: true,
        statement_id: 'neu-1',
        statement_text: 'Das Heizungsgesetz enteignet uns',
        themen: [],
      });
      fixture.detectChanges();

      liefern([{ statement_id: 'neu-1', statement_text: 'Das Heizungsgesetz enteignet uns', personen_ohne_treffer: 0 }]);
      expect(text()).toContain('Aussage angelegt');
      expect((element().querySelector('textarea[name="aussage"]') as HTMLTextAreaElement).value).toBe('');
      expect(aussagen().length).toBe(1);
    });

    it('schickt die gewählten Themen mit', () => {
      eingeben('Das Heizungsgesetz enteignet uns');
      const auswahl = element().querySelector('.vorab app-themen-auswahl')!;
      knopf(auswahl, 'Energie und Heizen').click();
      fixture.detectChanges();
      anlegen();

      const anfrage = http.expectOne(VORAB_URL);
      expect(anfrage.request.body).toEqual({
        text: 'Das Heizungsgesetz enteignet uns',
        themen: ['energie-heizen'],
      });
      anfrage.flush({ statement_was_new: true, statement_id: 'neu-1', statement_text: 'x', themen: [THEMEN[1]] });
      fixture.detectChanges();
      liefern([]);
      expect(text()).toContain('Aussage angelegt.');
      expect(text()).not.toContain('nicht gespeichert');
    });

    it('sagt, wenn die neue Aussage ihre Themen nicht bekam', () => {
      eingeben('Das Heizungsgesetz enteignet uns');
      knopf(element().querySelector('.vorab app-themen-auswahl')!, 'Klima').click();
      fixture.detectChanges();
      anlegen();

      http.expectOne(VORAB_URL).flush({ statement_was_new: true, statement_id: 'neu-1', statement_text: 'x', themen: [] });
      fixture.detectChanges();
      liefern([]);

      expect(text()).toContain('Aussage angelegt. Themen nicht gespeichert.');
    });

    it('nennt bei einer vorhandenen Aussage die Themen, die sie hat, ohne auf die Liste zu verweisen', () => {
      eingeben('Das Heizungsgesetz enteignet uns');
      knopf(element().querySelector('.vorab app-themen-auswahl')!, 'Klima').click();
      fixture.detectChanges();
      anlegen();

      http.expectOne(VORAB_URL).flush({
        statement_was_new: false,
        statement_id: 'alt-1',
        statement_text: 'Heizungsgesetz = Enteignung',
        themen: [THEMEN[1]],
      });
      fixture.detectChanges();
      liefern([]);

      expect(text()).toContain('Diese Aussage gibt es schon. Themen: Energie und Heizen.');
      expect(text()).not.toContain('in der Liste');
    });

    it('nennt eine schon vorhandene ähnliche Aussage', () => {
      eingeben('Das Heizungsgesetz enteignet uns');
      anlegen();

      http.expectOne(VORAB_URL).flush({
        statement_was_new: false,
        statement_id: 'alt-1',
        statement_text: 'Heizungsgesetz = Enteignung',
        themen: [],
      });
      fixture.detectChanges();
      liefern([]);

      expect(text()).toContain('Diese Aussage gibt es schon.');
    });

    it('zeigt einen Sprachhinweis zu einer offenbar nicht deutschen Aussage, anlegen bleibt möglich (#405)', fakeAsync(() => {
      eingeben('Heat pumps are far too expensive');
      tick(1000);
      const anfrage = http.expectOne(SPRACHE_URL);
      expect(anfrage.request.body).toEqual({ text: 'Heat pumps are far too expensive' });
      anfrage.flush({ sprache: 'en' });
      http.expectOne(VORSCHLAG_URL).flush({ themen: [] });
      fixture.detectChanges();

      expect(element().querySelector('.vorab .sprachhinweis')!.textContent).toContain(
        'Diese Aussage ist offenbar nicht auf Deutsch',
      );
      expect((element().querySelector('button.aussage-anlegen') as HTMLButtonElement).disabled).toBeFalse();
    }));

    it('schickt ohne Art.-9-Einwilligung beim Tippen nichts hinaus', fakeAsync(() => {
      TestBed.inject(Art9EinwilligungZustand).setzen('fehlt');
      eingeben('Heat pumps are far too expensive');
      tick(1000);

      http.expectNone(SPRACHE_URL);
      http.expectNone(VORSCHLAG_URL);
    }));

    it('zeigt ohne Art.-9-Einwilligung den Hinweis, mit ihr nicht', () => {
      const kasten = () => element().querySelector('.vorab [data-testid="einwilligung-hinweis"]');
      expect(kasten()).toBeNull();

      TestBed.inject(Art9EinwilligungZustand).setzen('fehlt');
      fixture.detectChanges();
      expect(kasten()!.textContent).toContain(EINWILLIGUNG_HINWEIS_KNOPF);
    });

    it('setzt nach dem Weg über die Einwilligung die begonnene Aussage aufgeklappt wieder ein', fakeAsync(() => {
      entwurfSichern('/', { aussage: 'Das Tempolimit bringt nichts', themen: ['verkehr'] }, null);
      const zurueck = TestBed.createComponent(HierFehltEineAntwortComponent);
      zurueck.detectChanges();
      tick(1000);
      http.match(() => true);

      const seite = zurueck.nativeElement as HTMLElement;
      expect((seite.querySelector('details.vorab') as HTMLDetailsElement).open).toBeTrue();
      expect((seite.querySelector('textarea[name="aussage"]') as HTMLTextAreaElement).value).toBe(
        'Das Tempolimit bringt nichts',
      );
      expect(zurueck.componentInstance.neueThemen).toEqual(['verkehr']);
      zurueck.destroy();
    }));

    it('holt beim Anlegen ohne Einwilligung den Hinweis in den Blick, statt zum Wiederholen zu raten', () => {
      const zeigen = spyOn(TestBed.inject(Art9EinwilligungZustand), 'hinweisZeigen');
      eingeben('Das Tempolimit bringt nichts');
      knopf(element(), 'Aussage anlegen').click();
      http.expectOne(VORAB_URL).flush({ detail: 'art9_einwilligung_fehlt' }, { status: 403, statusText: 'Forbidden' });
      fixture.detectChanges();

      expect(zeigen).toHaveBeenCalledTimes(1);
      expect((element().querySelector('details.vorab') as HTMLDetailsElement).open).toBeTrue();
      expect(text()).not.toContain('Bitte versuche es erneut');
    });

    it('schlaegt Themen zum Text vor, ohne sie zu waehlen; ein Tipp uebernimmt (#401)', fakeAsync(() => {
      eingeben('Das Tempolimit bringt nichts');
      tick(1000);
      const anfrage = http.expectOne(VORSCHLAG_URL);
      expect(anfrage.request.body).toEqual({ text: 'Das Tempolimit bringt nichts', hoechstens: 3 });
      anfrage.flush({ themen: ['verkehr'] });
      fixture.detectChanges();

      const vorschlag = element().querySelector('.vorab-themen .vorschlag-chip') as HTMLButtonElement;
      expect(vorschlag.getAttribute('aria-label')).toBe('Verkehr übernehmen');
      const verkehr = Array.from(element().querySelectorAll('.vorab-themen .thema-chip')).find(
        (c) => c.textContent?.trim() === 'Verkehr',
      ) as HTMLButtonElement;
      expect(verkehr.getAttribute('aria-pressed')).toBe('false');
      vorschlag.click();
      fixture.detectChanges();
      expect(verkehr.getAttribute('aria-pressed')).toBe('true');
      expect(element().querySelector('.vorab-themen .themen-vorschlag')).toBeNull();
    }));

    it('schickt zu kurze Aussagen nicht ab', () => {
      eingeben('ab');

      expect((element().querySelector('button.aussage-anlegen') as HTMLButtonElement).disabled).toBeTrue();
    });

    it('meldet, wenn das Anlegen scheitert, und behält den Text', () => {
      eingeben('Das Heizungsgesetz enteignet uns');
      anlegen();

      http.expectOne(VORAB_URL).flush('kaputt', { status: 500, statusText: 'Server Error' });
      fixture.detectChanges();

      expect(text()).toContain('konnte nicht angelegt werden');
      expect((element().querySelector('textarea[name="aussage"]') as HTMLTextAreaElement).value)
        .toBe('Das Heizungsgesetz enteignet uns');
    });

    it('sagt am Tagesdeckel freundlich, dass morgen wieder geht', () => {
      eingeben('Das Heizungsgesetz enteignet uns');
      anlegen();

      http.expectOne(VORAB_URL).flush(
        { detail: 'x', error: 'TAGESDECKEL' },
        { status: 429, statusText: 'Too Many Requests' },
      );
      fixture.detectChanges();

      expect(text()).toContain(TAGESDECKEL_MELDUNG);
      expect(text()).not.toContain('versuche es erneut');
    });
  });
  describe('Melden und Entfernen', () => {
    const ZWEI: Zeile[] = [
      { statement_id: 'a-1', statement_text: 'Wärmepumpen sind zu teuer', personen_ohne_treffer: 3 },
      { statement_id: 'a-2', statement_text: 'Windräder sind hässlich', personen_ohne_treffer: 0 },
    ];

    function als(rolle: { isAdmin?: boolean }) {
      spyOn(TestBed.inject(AuthService), 'getUserInfo').and.returnValue({ isAuthenticated: true, ...rolle } as never);
    }

    function karten(): AussagekarteComponent[] {
      return fixture.debugElement.queryAll(By.directive(AussagekarteComponent)).map((d) => d.componentInstance);
    }

    function rueckfrage(antwort: boolean) {
      return spyOn(TestBed.inject(MatDialog), 'open').and.returnValue({
        afterClosed: () => of(antwort),
      } as MatDialogRef<unknown>);
    }

    it('gibt jeder Karte ihre Aussage für Melden mit, Entfernen nicht', () => {
      als({});
      liefern(ZWEI);

      expect(karten().map((k) => [k.aussageId, k.entfernbar])).toEqual([
        ['a-1', false],
        ['a-2', false],
      ]);
      expect(fixture.nativeElement.querySelectorAll('.aussagekarte-ecke button.menue-knopf').length).toBe(2);
    });

    it('bietet Admins "Aussage entfernen" an', () => {
      als({ isAdmin: true });
      liefern(ZWEI);

      expect(karten().every((k) => k.entfernbar)).toBeTrue();
    });

    it('fragt vor dem Entfernen nach, sagt "endgültig" und nimmt die Karte ohne Neuladen weg', fakeAsync(() => {
      als({ isAdmin: true });
      liefern(ZWEI);
      const offen = rueckfrage(true);

      karten()[0].entfernen.emit();
      const [dialog, konfig] = offen.calls.mostRecent().args;
      const daten = konfig?.data as { titel: string; text: string };
      expect(dialog).toBe(BestaetigungsDialogComponent);
      expect(daten.titel).toContain('endgültig');
      expect(daten.text).toContain('„Wärmepumpen sind zu teuer“');
      expect(daten.text).toContain('nicht rückgängig');
      expect((daten as { warnung?: boolean }).warnung).toBeTrue();

      const anfrage = http.expectOne(ENTFERNEN_URL('a-1'));
      expect(anfrage.request.method).toBe('DELETE');
      anfrage.flush({ success: true, message: 'ok' });
      fixture.detectChanges();

      expect(aussagen().length).toBe(1);
      expect(aussagen()[0].textContent).toContain('Windräder sind hässlich');
      tick();
      expect(element().querySelector('[aria-live="polite"]')?.textContent).toContain('Aussage entfernt: „Wärmepumpen sind zu teuer“');
      expect(document.activeElement).toBe(element().querySelector('ul.aussagen'));
    }));

    it('setzt den Fokus nach der letzten Karte auf die Einleitung', fakeAsync(() => {
      als({ isAdmin: true });
      liefern([ZWEI[0]]);
      rueckfrage(true);

      karten()[0].entfernen.emit();
      http.expectOne(ENTFERNEN_URL('a-1')).flush({ success: true, message: 'ok' });
      fixture.detectChanges();
      tick();

      expect(aussagen().length).toBe(0);
      expect(document.activeElement).toBe(element().querySelector('p.einleitung'));
    }));

    it('nimmt die Karte auch weg, wenn die Aussage schon entfernt war (404)', fakeAsync(() => {
      als({ isAdmin: true });
      liefern(ZWEI);
      rueckfrage(true);

      karten()[0].entfernen.emit();
      http.expectOne(ENTFERNEN_URL('a-1')).flush('weg', { status: 404, statusText: 'Not Found' });
      fixture.detectChanges();
      tick();

      expect(aussagen().length).toBe(1);
      expect(element().querySelector('.entfernen-fehler')).toBeNull();
    }));

    it('entfernt nichts, wenn der Admin abbricht', () => {
      als({ isAdmin: true });
      liefern(ZWEI);
      rueckfrage(false);

      karten()[0].entfernen.emit();
      http.expectNone(ENTFERNEN_URL('a-1'));
      expect(aussagen().length).toBe(2);
    });

    it('meldet einen Fehler beim Entfernen und lässt die Karte stehen', () => {
      als({ isAdmin: true });
      liefern(ZWEI);
      rueckfrage(true);

      karten()[0].entfernen.emit();
      http.expectOne(ENTFERNEN_URL('a-1')).flush('kaputt', { status: 500, statusText: 'Server Error' });
      fixture.detectChanges();

      expect(aussagen().length).toBe(2);
      expect(element().querySelector('[role="alert"].entfernen-fehler')?.textContent).toContain('konnte nicht entfernt werden');
    });
  });
});
