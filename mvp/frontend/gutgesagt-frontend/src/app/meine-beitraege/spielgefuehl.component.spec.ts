import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { provideNoopAnimations } from '@angular/platform-browser/animations';
import { provideRouter } from '@angular/router';
import { Subject, of } from 'rxjs';

import { SpielgefuehlComponent } from './spielgefuehl.component';
import { SpielgefuehlService, SpielgefuehlStand } from '../services/spielgefuehl.service';
import { EinwilligungsBudgetService } from '../shared/einwilligungs-budget/einwilligungs-budget.service';
import { EinwilligungsMoment } from '../shared/einwilligungs-budget/einwilligungs-budget';
import { environment } from '../../environments/environment';
import { FunktionenService } from '../services/funktionen.service';

const URL = `${environment.baseUrl}/api/v1/usage/users/me/spielgefuehl`;
const KENNUNG = 'spielgefuehl-2026-11-26';

function stand(teil: Partial<SpielgefuehlStand> = {}): SpielgefuehlStand {
  return {
    stufe: null,
    mit_anzeigename: null,
    ranglistenname: null,
    anzeigename: 'Kim B.',
    abzeichen_hinweis: null,
    aktueller_wortlaut: {
      kennung: KENNUNG,
      ueberschrift: 'Spielgefühl: Wie möchtest du mitspielen?',
      einleitung: 'Aus deiner Mitwirkung …',
      stufen: [
        { stufe: 'rangliste', titel: 'In der Saison-Rangliste mitspielen', text: 'Ich willige ausdrücklich ein … Rangliste' },
        { stufe: 'fuer_mich', titel: 'Nur für mich', text: 'Ich willige ausdrücklich ein … nur ich' },
        { stufe: 'aus', titel: 'Aus', text: 'Wir berechnen nichts für dich und zeigen nichts.' },
      ],
      absprachen: 'Für ‚Nur für mich‘ und ‚In der Saison-Rangliste mitspielen‘ willige ich außerdem ein: … Absprachen …',
      namenswahl: {
        frage: 'In der Rangliste als:',
        anzeigename: 'mein Anzeigename',
        zufallsname: 'ein Zufallsname',
        tipp: 'Datenschutz-Tipp: …',
        warnung: '',
        vorbelegung_anzeigename: null,
      },
      fuss: 'Verantwortlich ist …',
      speichern_satz: 'Mit „Speichern“ willige ich in die gewählte Stufe ein (Art. 9 DSGVO). Jederzeit änderbar.',
    },
    ...teil,
  };
}

describe('SpielgefuehlComponent', () => {
  let fixture: ComponentFixture<SpielgefuehlComponent>;
  let http: HttpTestingController;
  let moment: EinwilligungsMoment | null;
  let faellig: boolean;
  let budget: jasmine.SpyObj<EinwilligungsBudgetService> & { gewinn$: Subject<void> };
  /** Stand des Schalters laut FunktionenService: null unbekannt, false sicher aus. */
  let schalter: boolean | null;

  function erstellen(): void {
    fixture = TestBed.createComponent(SpielgefuehlComponent);
    http = TestBed.inject(HttpTestingController);
    fixture.detectChanges();
  }

  beforeEach(async () => {
    // Das Budget gilt immer (Schalter-Umbau 27.11.); die meisten Fälle haben die Frage frei.
    moment = { abgestimmt: true, beantwortet: 0, konto_seit: null };
    faellig = true;
    schalter = null;
    budget = Object.assign(jasmine.createSpyObj<EinwilligungsBudgetService>('Budget', ['moment', 'punkteFaellig', 'gezeigt']), {
      gewinn$: new Subject<void>(),
    });
    budget.moment.and.callFake(() => of(moment));
    budget.punkteFaellig.and.callFake(() => faellig);
    await TestBed.configureTestingModule({
      imports: [SpielgefuehlComponent],
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        provideNoopAnimations(),
        provideRouter([]),
        { provide: EinwilligungsBudgetService, useValue: budget },
        { provide: FunktionenService, useValue: { stand$: () => of(schalter) } },
      ],
    }).compileComponents();
  });

  afterEach(() => {
    fixture.destroy();
    http.verify();
  });

  function el(): HTMLElement {
    return fixture.nativeElement as HTMLElement;
  }

  function laden(daten: SpielgefuehlStand | (SpielgefuehlStand & { aktiv: false })): void {
    http.expectOne((r) => r.method === 'GET' && r.url === URL).flush(daten);
    fixture.detectChanges();
  }

  function knopf(testid: string): HTMLButtonElement {
    return el().querySelector(`[data-testid="${testid}"]`) as HTMLButtonElement;
  }

  function radio(testid: string): HTMLInputElement {
    return el().querySelector(`[data-testid="${testid}"]`) as HTMLInputElement;
  }

  it('zeigt nichts ohne Schalter (aktiv false)', () => {
    erstellen();
    laden({ ...stand(), aktiv: false });

    expect(el().querySelector('[data-testid="spielgefuehl"]')).toBeNull();
  });

  it('fragt den Endpunkt nicht, wenn der Schalter sicher aus ist', () => {
    schalter = false;
    erstellen();

    http.expectNone(URL);
    expect(el().querySelector('[data-testid="spielgefuehl"]')).toBeNull();
  });

  it('setzt die Namenswahl nach einem Fehler auf die gespeicherte zurück und behält den Fokus', () => {
    erstellen();
    laden(stand({ stufe: 'rangliste', mit_anzeigename: false, ranglistenname: 'Kluge Eule 11' }));

    radio('name-anzeigename').focus();
    radio('name-anzeigename').click();
    http.expectOne((r) => r.method === 'PUT' && r.url === URL).flush('', { status: 500, statusText: 'Fehler' });
    fixture.detectChanges();

    expect(radio('name-anzeigename').checked).toBeFalse();
    expect(radio('name-zufallsname').checked).toBeTrue();
    expect(document.activeElement).toBe(radio('name-anzeigename'));
    expect(el().textContent).toContain('Das hat nicht geklappt');
  });

  function stufenRadios(): HTMLInputElement[] {
    return Array.from(el().querySelectorAll<HTMLInputElement>('[data-testid="stufen"] .spielgefuehl-option input[type="radio"]'));
  }

  function waehlen(stufe: string): void {
    radio('stufe-' + stufe).click();
    fixture.detectChanges();
  }

  // 17.12.2026 (Klickfalle): Auswahl plus „Speichern“ statt drei sofort speichernder Knöpfe; Jura 17.12.2026
  it('fragt mit einer Auswahl aus drei gleich großen Stufen ohne Vorauswahl, Gemeinschaft zuerst', () => {
    erstellen();
    laden(stand());

    const gruppe = el().querySelector('[data-testid="stufen"]')!;
    expect(gruppe.tagName).toBe('FIELDSET');
    expect(gruppe.querySelector('legend')!.textContent).toContain('Wie möchtest du mitspielen?');
    expect(stufenRadios().map((r) => r.getAttribute('data-testid'))).toEqual(['stufe-rangliste', 'stufe-fuer_mich', 'stufe-aus']);
    expect(stufenRadios().some((r) => r.checked)).toBeFalse();
    expect(knopf('speichern').disabled).toBeTrue();
    // Kurzzeilen je Stufe kommen nur aus dem Wortlaut (Nachweis); der dieser Attrappe hat keine
    // (frühere Fassung): Dann steht keine, nie ein Text der App (Review #1088 Befund 8)
    const zeilen = (o: Element) =>
      Array.from(o.querySelectorAll('.spielgefuehl-kurz-zeile')).map((z) => z.textContent!.replace(/, $/, '').trim());
    const optionen = Array.from(el().querySelectorAll('.spielgefuehl-option'));
    expect(optionen.map((o) => o.querySelector('.spielgefuehl-option-titel')!.textContent)).toEqual([
      'In der Saison-Rangliste mitspielen',
      'Nur für mich',
      'Aus',
    ]);
    expect(optionen.map(zeilen)).toEqual([[], [], []]);
    // Nie mehr „Abzeichen an deinem Anzeigenamen“ (Abzeichen stehen nur in der Rangliste)
    expect(el().querySelector('.spielgefuehl-stufen')!.textContent).not.toContain('Anzeigenamen');
    // Die Symbole sind Zierde
    expect(Array.from(el().querySelectorAll('.spielgefuehl-symbol')).every((z) => z.getAttribute('aria-hidden') === 'true')).toBeTrue();
    // Die Kurzzeile beschreibt den Kreis für Screenreader
    expect(radio('stufe-aus').getAttribute('aria-describedby')).toBe(el().querySelectorAll('.spielgefuehl-kurz')[2].id);
    expect(el().textContent).not.toContain('empfohlen');
    expect(el().querySelector('[data-testid="namenswahl"]')).toBeNull();
  });

  it('der ganze Wortlaut steht wörtlich im DOM, hinter „Ganzen Wortlaut lesen“', () => {
    erstellen();
    laden(stand());

    const wortlaut = el().querySelector('details[data-testid="wortlaut"]') as HTMLDetailsElement;
    expect(wortlaut.open).toBeFalse();
    expect(wortlaut.querySelector('summary')!.textContent).toBe('Ganzen Wortlaut lesen');
    const text = wortlaut.textContent!;
    expect(text).toContain('Aus deiner Mitwirkung …');
    expect(text).toContain('Ich willige ausdrücklich ein … Rangliste');
    expect(text).toContain('Ich willige ausdrücklich ein … nur ich');
    expect(text).toContain('Wir berechnen nichts für dich und zeigen nichts.');
    expect(wortlaut.querySelector('[data-testid="absprachen"]')!.textContent).toContain('Absprachen');
    expect(text).toContain('Verantwortlich ist …');
  });

  it('offene Frage als abgesetzte Karte, die drei Stufen gleich groß (Rundgang 28.11.)', () => {
    erstellen();
    laden(stand());

    const karte = el().querySelector('[data-testid="spielgefuehl"]') as HTMLElement;
    expect(karte.classList).toContain('spielgefuehl--frage');
    expect(getComputedStyle(karte).backgroundColor).not.toBe(getComputedStyle(document.body).backgroundColor);
    const optionen = Array.from(el().querySelectorAll<HTMLElement>('.spielgefuehl-option'));
    expect(new Set(optionen.map((k) => k.getBoundingClientRect().width)).size).toBe(1);
    expect(optionen.every((k) => k.getBoundingClientRect().height >= 48)).toBeTrue();
  });

  it('beantwortet: kleine Karte, die Gruppe zeigt den gespeicherten Stand, „Aus“ in derselben Gruppe', () => {
    erstellen();
    laden(stand({ stufe: 'fuer_mich' }));

    const karte = el().querySelector('[data-testid="spielgefuehl"]') as HTMLElement;
    expect(karte.classList).toContain('spielgefuehl--stand');
    expect(radio('stufe-fuer_mich').checked).toBeTrue();
    expect(radio('stufe-aus')).not.toBeNull();
    expect(knopf('speichern').disabled).toBeTrue();
    // „So funktioniert’s“ klappt die Erklärung auch nach der Wahl auf
    const wortlaut = el().querySelector('details[data-testid="wortlaut"]')!;
    expect(wortlaut.querySelector('summary')!.textContent).toBe('So funktioniert’s');
    expect(wortlaut.querySelector('h3')!.textContent).toContain('Wie möchtest du mitspielen?');
  });

  it('übernimmt einen schon geladenen Stand ohne zweiten Abruf', () => {
    TestBed.inject(SpielgefuehlService).melden(stand({ stufe: 'aus' }));
    erstellen();

    expect(knopf('stand').textContent).toContain('Aus');
    http.expectNone((r) => r.method === 'GET' && r.url === URL);
  });

  it('nennt einmal den Hinweis zu den Abzeichen', () => {
    erstellen();
    laden(stand({ abzeichen_hinweis: 'Abzeichen zeigen wir jetzt nur noch in der Rangliste.' }));

    expect(knopf('abzeichen-hinweis').textContent).toContain('nur noch in der Rangliste');
  });

  it('eine Stufe antippen speichert nichts; erst „Speichern“ setzt sie, mit der Kennung', () => {
    erstellen();
    laden(stand());

    waehlen('fuer_mich');
    waehlen('aus');
    waehlen('fuer_mich');
    http.expectNone((r) => r.method === 'PUT');
    expect(knopf('speichern').disabled).toBeFalse();

    knopf('speichern').click();
    const put = http.expectOne((r) => r.method === 'PUT' && r.url === URL);
    expect(put.request.body).toEqual({ stufe: 'fuer_mich', mit_anzeigename: null, wortlaut: KENNUNG });
    put.flush(null);
    http.expectOne((r) => r.method === 'GET' && r.url === URL).flush(stand({ stufe: 'fuer_mich' }));
    fixture.detectChanges();

    expect(knopf('stand').textContent).toContain('Nur für mich');
    expect(el().querySelector('[role="status"]')!.textContent).toContain('nur für dich');
  });

  it('nennt über „Speichern“ die Einwilligung, nur bei einer Stufe außer „Aus“', () => {
    erstellen();
    laden(stand());
    expect(el().querySelector('[data-testid="einwilligungs-satz"]')).toBeNull();

    waehlen('fuer_mich');
    const satz = el().querySelector('[data-testid="einwilligungs-satz"]')!;
    expect(satz.textContent).toBe('Mit „Speichern“ willige ich in die gewählte Stufe ein (Art. 9 DSGVO). Jederzeit änderbar.');
    expect(knopf('speichern').getAttribute('aria-describedby')).toBe(satz.id);
    // Direkt über dem Knopf
    expect(satz.nextElementSibling).toBe(knopf('speichern'));

    waehlen('aus');
    expect(el().querySelector('[data-testid="einwilligungs-satz"]')).toBeNull();
    expect(knopf('speichern').getAttribute('aria-describedby')).toBeNull();
  });

  it('Rangliste verlangt die Namenswahl ohne Vorauswahl, „Speichern“ erst danach', () => {
    erstellen();
    laden(stand());

    waehlen('rangliste');
    http.expectNone((r) => r.method === 'PUT');

    const wahl = el().querySelector('[data-testid="namenswahl"]')!;
    expect(wahl.tagName).toBe('FIELDSET');
    const optionen = Array.from(wahl.querySelectorAll('input[type="radio"]')) as HTMLInputElement[];
    expect(optionen.map((o) => o.getAttribute('data-testid'))).toEqual(['wahl-anzeigename', 'wahl-zufallsname']);
    expect(optionen.some((o) => o.checked)).toBeFalse();
    expect(wahl.textContent).toContain('Datenschutz-Tipp');
    expect(knopf('speichern').disabled).toBeTrue();

    radio('wahl-zufallsname').click();
    fixture.detectChanges();
    http.expectNone((r) => r.method === 'PUT');
    expect(knopf('speichern').disabled).toBeFalse();
    knopf('speichern').click();
    const put = http.expectOne((r) => r.method === 'PUT' && r.url === URL);
    expect(put.request.body).toEqual({ stufe: 'rangliste', mit_anzeigename: false, wortlaut: KENNUNG });
    put.flush(null);
    http
      .expectOne((r) => r.method === 'GET' && r.url === URL)
      .flush(stand({ stufe: 'rangliste', mit_anzeigename: false, ranglistenname: 'Kluge Eule 11' }));
    fixture.detectChanges();

    expect(radio('name-zufallsname').checked).toBeTrue();
    expect(el().textContent).toContain('Kluge Eule 11');
    expect(knopf('wuerfeln')).not.toBeNull();
  });

  it('ändern und widerrufen nur mit „Speichern“, „Aus“ so leicht wie die Einwilligung', () => {
    erstellen();
    laden(stand({ stufe: 'fuer_mich' }));

    waehlen('rangliste');
    expect(el().querySelector('[data-testid="namenswahl"]')).not.toBeNull();
    // Zurück auf die gespeicherte Stufe: nichts zu speichern
    waehlen('fuer_mich');
    expect(knopf('speichern').disabled).toBeTrue();

    waehlen('aus');
    http.expectNone((r) => r.method === 'PUT');
    knopf('speichern').click();
    const put = http.expectOne((r) => r.method === 'PUT' && r.url === URL);
    expect(put.request.body).toEqual({ stufe: 'aus', mit_anzeigename: null, wortlaut: KENNUNG });
    put.flush(null);
    http.expectOne((r) => r.method === 'GET' && r.url === URL).flush(stand({ stufe: 'aus' }));
    fixture.detectChanges();
    expect(knopf('stand').textContent).toContain('Aus');
  });

  it('Kurzzeilen aus dem Wortlaut (ab -12-18, J7): Text und Reihenfolge vom Server, Symbole aus der App', () => {
    erstellen();
    const daten = stand();
    daten.aktueller_wortlaut.stufen[1].kurz = ['Zeile B vom Server', 'Zeile A vom Server'];
    daten.aktueller_wortlaut.stufen[2].kurz = ['Nur eine Zeile', 'Zweite ohne Symbol'];
    laden(daten);

    const optionen = Array.from(el().querySelectorAll('.spielgefuehl-option'));
    const zeilen = (o: Element) =>
      Array.from(o.querySelectorAll('.spielgefuehl-kurz-zeile')).map((z) => z.textContent!.replace(/, $/, '').trim());
    expect(zeilen(optionen[1])).toEqual(['📊 Zeile B vom Server', '🔒 Zeile A vom Server']);
    expect(zeilen(optionen[2])).toEqual(['⭕ Nur eine Zeile', 'Zweite ohne Symbol']);
    // Ohne Zeilen im Wortlaut (frühere Fassung) keine (Review #1088 Befund 8)
    expect(zeilen(optionen[0])).toEqual([]);
  });

  it('Namenswahl mit Warnung (ab -12-18): die Warnung sichtbar, der Tipp im aufklappbaren Wortlaut (J10)', () => {
    erstellen();
    const daten = stand();
    daten.aktueller_wortlaut.namenswahl.warnung = 'Ein Zufallsname schützt nicht sicher davor, erkannt zu werden.';
    laden(daten);

    waehlen('rangliste');
    const wahl = el().querySelector('[data-testid="namenswahl"]')!;
    expect(wahl.querySelector('[data-testid="namens-hinweis"]')!.textContent).toBe(
      'Ein Zufallsname schützt nicht sicher davor, erkannt zu werden.',
    );
    expect(wahl.textContent).not.toContain('Datenschutz-Tipp');
    expect(el().querySelector('details [data-testid="wortlaut-tipp"]')!.textContent).toContain('Datenschutz-Tipp');
  });

  describe('neu fragen, die bisherige Wahl wirkt weiter (Jura 17.12.2026, b1 und J9)', () => {
    function mitModus(modus: 'frage' | 'stand'): void {
      fixture = TestBed.createComponent(SpielgefuehlComponent);
      fixture.componentRef.setInput('modus', modus);
      http = TestBed.inject(HttpTestingController);
      fixture.detectChanges();
    }

    for (const modus of ['frage', 'stand'] as const) {
      it(`${modus}: „Deine Wahl“, der Satz für Bestehende und die Frage ohne Vorauswahl`, () => {
        mitModus(modus);
        laden(stand({ stufe: 'fuer_mich', neu_fragen: true }));

        const karte = el().querySelector('[data-testid="spielgefuehl"]') as HTMLElement;
        expect(karte.classList).toContain('spielgefuehl--frage');
        expect(el().querySelector('[data-testid="stand"]')).toBeNull();
        expect(knopf('neu-fragen').textContent).toBe(
          'Wir haben den Text kürzer und einfacher gefasst und nennen jetzt auch die Übungen. Bitte wähl noch einmal – bis dahin gilt deine bisherige Wahl: „Nur für mich“.',
        );
        expect(stufenRadios().some((r) => r.checked)).toBeFalse();
        expect(knopf('speichern').disabled).toBeTrue();
        expect(radio('stufe-aus')).not.toBeNull();
      });
    }

    for (const [bisher, neu] of [
      ['spielgefuehl-2026-12-18', 'Wir nennen im Text jetzt auch die Übungen.'],
      ['spielgefuehl-2026-12-09', 'Wir haben den Text kürzer und einfacher gefasst und nennen jetzt auch die Übungen.'],
    ]) {
      it(`sagt, was sich seit ${bisher} geändert hat (Jura 23.12.2026)`, () => {
        mitModus('frage');
        laden(stand({ stufe: 'fuer_mich', neu_fragen: true, bisheriger_wortlaut: bisher }));

        expect(knopf('neu-fragen').textContent).toBe(
          `${neu} Bitte wähl noch einmal – bis dahin gilt deine bisherige Wahl: „Nur für mich“.`,
        );
      });
    }

    it('bisherige Stufe gerade nicht angeboten: der Satz ohne Titel, dazu der Ersatztext', () => {
      mitModus('frage');
      const daten = stand({ stufe: 'rangliste', mit_anzeigename: false, neu_fragen: true });
      daten.aktueller_wortlaut.stufen = daten.aktueller_wortlaut.stufen.filter((st) => st.stufe !== 'rangliste');
      laden(daten);

      expect(knopf('neu-fragen').textContent).toBe(
        'Wir haben den Text kürzer und einfacher gefasst und nennen jetzt auch die Übungen. Bitte wähl noch einmal – bis dahin gilt deine bisherige Wahl.',
      );
      expect(knopf('neu-fragen').textContent).not.toContain('„“');
      expect(knopf('stand-nicht-angeboten').textContent).toContain('Die Rangliste ist gerade ausgeschaltet');
      expect(stufenRadios().some((r) => r.checked)).toBeFalse();
    });

    it('die gleiche Stufe noch einmal wählen speichert sie zum neuen Wortlaut', () => {
      mitModus('frage');
      laden(stand({ stufe: 'fuer_mich', neu_fragen: true }));

      waehlen('fuer_mich');
      expect(knopf('speichern').disabled).toBeFalse();
      expect(el().querySelector('[data-testid="einwilligungs-satz"]')).not.toBeNull();
      knopf('speichern').click();
      const put = http.expectOne((r) => r.method === 'PUT' && r.url === URL);
      expect(put.request.body).toEqual({ stufe: 'fuer_mich', mit_anzeigename: null, wortlaut: KENNUNG });
      put.flush(null);
      http.expectOne((r) => r.method === 'GET' && r.url === URL).flush(stand({ stufe: 'fuer_mich' }));
      fixture.detectChanges();

      expect(el().querySelector('[data-testid="neu-fragen"]')).toBeNull();
      expect(el().querySelector('[data-testid="spielgefuehl"]')!.classList).toContain('spielgefuehl--stand');
    });

    it('meldet die wirksame Stufe an die anderen Karten (Fortschritt, Punkte)', () => {
      mitModus('frage');
      let stufe: string | null | undefined;
      TestBed.inject(SpielgefuehlService).stufe$.subscribe((s) => (stufe = s));
      laden(stand({ stufe: 'rangliste', mit_anzeigename: false, neu_fragen: true }));

      expect(stufe).toBe('rangliste');
      // Kein Namensumstellen vor der neuen Antwort: das wäre eine Antwort ohne die Frage
      expect(el().querySelector('[data-testid="name-umstellen"]')).toBeNull();
    });
  });

  it('veralteter Wortlaut (422): lädt den neuen selbst nach und sagt es, ohne „neu laden“', () => {
    erstellen();
    laden(stand());

    waehlen('fuer_mich');
    knopf('speichern').click();
    http
      .expectOne((r) => r.method === 'PUT' && r.url === URL)
      .flush({ detail: 'Unbekannter Wortlaut' }, { status: 422, statusText: 'Unprocessable Entity' });
    const neu = stand();
    neu.aktueller_wortlaut.kennung = 'spielgefuehl-2026-12-18';
    http.expectOne((r) => r.method === 'GET' && r.url === URL).flush(neu);
    fixture.detectChanges();

    const fehler = el().querySelector('[data-testid="fehler"]')!;
    expect(fehler.getAttribute('role')).toBe('alert');
    expect(fehler.textContent).toBe('Der Text hat sich gerade geändert. Lies ihn bitte und wähl noch einmal.');
    expect(fehler.textContent).not.toMatch(/neu lad/i);
    expect(stufenRadios().some((r) => r.checked)).toBeFalse();

    waehlen('fuer_mich');
    knopf('speichern').click();
    const put = http.expectOne((r) => r.method === 'PUT' && r.url === URL);
    expect(put.request.body.wortlaut).toBe('spielgefuehl-2026-12-18');
    put.flush(null);
    http.expectOne((r) => r.method === 'GET' && r.url === URL).flush(stand({ stufe: 'fuer_mich' }));
  });

  it('meldet einen Fehler beim Speichern per role="alert" und behält die Wahl', () => {
    erstellen();
    laden(stand());

    waehlen('fuer_mich');
    knopf('speichern').click();
    http.expectOne((r) => r.method === 'PUT' && r.url === URL).flush('', { status: 500, statusText: 'Fehler' });
    fixture.detectChanges();

    const fehler = el().querySelector('[data-testid="fehler"]')!;
    expect(fehler.getAttribute('role')).toBe('alert');
    expect(fehler.textContent).toContain('Das hat nicht geklappt');
    expect(radio('stufe-fuer_mich').checked).toBeTrue();
    expect(knopf('speichern').disabled).toBeFalse();
  });

  it('stellt den Namen mit einem Klick um und würfelt neu', () => {
    erstellen();
    laden(stand({ stufe: 'rangliste', mit_anzeigename: false, ranglistenname: 'Kluge Eule 11' }));

    radio('name-anzeigename').click();
    const put = http.expectOne((r) => r.method === 'PUT' && r.url === URL);
    expect(put.request.body).toEqual({ stufe: 'rangliste', mit_anzeigename: true, wortlaut: KENNUNG });
    put.flush(null);
    http
      .expectOne((r) => r.method === 'GET' && r.url === URL)
      .flush(stand({ stufe: 'rangliste', mit_anzeigename: true, ranglistenname: 'Kluge Eule 11' }));
    fixture.detectChanges();

    knopf('wuerfeln').click();
    http.expectOne((r) => r.method === 'POST' && r.url === `${URL}/ranglistenname`).flush({ ranglistenname: 'Mutige Biene 12' });
    fixture.detectChanges();
    expect(el().textContent).toContain('Mutige Biene 12');
    expect(el().textContent).not.toContain('Kluge Eule 11');
  });

  it('Stufe Rangliste, aber Rangliste nicht angeboten: Ersatztext statt leerer Wahl, kein Namensblock', () => {
    const ohneRangliste = stand({ stufe: 'rangliste', mit_anzeigename: false, ranglistenname: 'Kluge Eule 11' });
    ohneRangliste.aktueller_wortlaut.stufen = ohneRangliste.aktueller_wortlaut.stufen.filter((x) => x.stufe !== 'rangliste');
    erstellen();
    laden(ohneRangliste);

    expect(knopf('stand')).toBeNull();
    expect(el().textContent).not.toContain('Deine Wahl:');
    expect(el().querySelector('[data-testid="stand-nicht-angeboten"]')!.textContent).toContain('Rangliste ist gerade ausgeschaltet');
    expect(el().querySelector('[data-testid="name-umstellen"]')).toBeNull();
    expect(knopf('wuerfeln')).toBeNull();
    expect(el().textContent).not.toContain('Kluge Eule 11');

    // Herabstufen bleibt möglich: wählen und speichern
    radio('stufe-fuer_mich').click();
    fixture.detectChanges();
    knopf('speichern').click();
    const put = http.expectOne((r) => r.method === 'PUT' && r.url === URL);
    expect(put.request.body.stufe).toBe('fuer_mich');
    put.flush(null);
    http.expectOne((r) => r.method === 'GET' && r.url === URL).flush(stand({ stufe: 'fuer_mich' }));
    fixture.detectChanges();
    expect(knopf('stand').textContent).toContain('Nur für mich');
  });

  it('Würfeln zu schnell (429): eigener freundlicher Text, sonst der allgemeine', () => {
    erstellen();
    laden(stand({ stufe: 'rangliste', mit_anzeigename: false, ranglistenname: 'Kluge Eule 11' }));

    knopf('wuerfeln').click();
    http
      .expectOne((r) => r.method === 'POST' && r.url === `${URL}/ranglistenname`)
      .flush({ detail: 'zu schnell' }, { status: 429, statusText: 'Too Many Requests' });
    fixture.detectChanges();
    expect(el().querySelector('[data-testid="fehler"]')!.textContent).toContain('gerade erst neu gewürfelt');

    knopf('wuerfeln').click();
    http
      .expectOne((r) => r.method === 'POST' && r.url === `${URL}/ranglistenname`)
      .flush({ detail: 'kaputt' }, { status: 500, statusText: 'Server Error' });
    fixture.detectChanges();
    expect(el().querySelector('[data-testid="fehler"]')!.textContent).toContain('Das hat nicht geklappt');
  });

  it('ohne Moment (Fehler oder Zeitüberschreitung) fragt die Seite in diesem Besuch nicht', () => {
    moment = null;
    erstellen();
    laden(stand());
    expect(el().querySelector('[data-testid="spielgefuehl"]')).toBeNull();
    expect(budget.gezeigt).not.toHaveBeenCalled();
  });

  it('mit Einwilligungs-Budget erst, wenn die Frage fällig ist', () => {
    moment = { abgestimmt: false, beantwortet: 0, konto_seit: null };
    faellig = false;
    erstellen();
    laden(stand());
    expect(el().querySelector('[data-testid="spielgefuehl"]')).toBeNull();

    faellig = true;
    budget.gewinn$.next();
    fixture.detectChanges();
    expect(radio('stufe-aus')).not.toBeNull();
    expect(budget.gezeigt).toHaveBeenCalledWith('punkte');
  });

  describe('modus (Sebastian 01.12.)', () => {
    function mitModus(modus: 'frage' | 'stand'): void {
      fixture = TestBed.createComponent(SpielgefuehlComponent);
      fixture.componentRef.setInput('modus', modus);
      http = TestBed.inject(HttpTestingController);
      fixture.detectChanges();
    }

    it('frage: fragt auf „Fortschritt“ ohne Budget, und zählt dort nicht ins Budget', () => {
      faellig = false;
      mitModus('frage');
      laden(stand());

      expect(radio('stufe-aus')).not.toBeNull();
      expect(budget.moment).not.toHaveBeenCalled();
      expect(budget.gezeigt).not.toHaveBeenCalled();
    });

    it('stand: fragt nie', () => {
      mitModus('stand');
      laden(stand());

      expect(el().querySelector('[data-testid="spielgefuehl"]')).toBeNull();
      expect(budget.moment).not.toHaveBeenCalled();
    });

    it('stand: zeigt die gespeicherte Wahl mit „Aus“', () => {
      mitModus('stand');
      laden(stand({ stufe: 'fuer_mich' }));

      expect(el().querySelector('[data-testid="spielgefuehl"]')!.classList).toContain('spielgefuehl--stand');
      expect(radio('stufe-aus')).not.toBeNull();
    });
  });
});
