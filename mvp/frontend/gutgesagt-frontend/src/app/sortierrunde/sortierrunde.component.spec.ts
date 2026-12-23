import { signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { provideRouter } from '@angular/router';
import { provideNoopAnimations } from '@angular/platform-browser/animations';
import { of } from 'rxjs';

import { environment } from '../../environments/environment';
import { FEIER_BEWEGUNG } from '../shared/feier/feier-keim.component';
import { Art9EinwilligungZustand } from '../services/art9-einwilligung-zustand';
import { FunktionenService } from '../services/funktionen.service';
import { SortierrundeComponent } from './sortierrunde.component';
import { SORTIERRUNDE_NAME, SORTIERRUNDE_TEXTE } from './sortierrunde-texte';

const THEMEN_URL = `${environment.baseUrl}/api/v1/statement/themen`;
const RUNDE_URL = `${THEMEN_URL}/sortierrunde`;
const ZUORDNEN_URL = `${RUNDE_URL}/zuordnen`;
const THEMEN = [
  { schluessel: 'klima', name: 'Klima', motiv: 'themen/klima.svg' },
  { schluessel: 'verkehr', name: 'Verkehr', motiv: 'themen/verkehr.svg' },
];

function aussage(n: number, antworten = 0) {
  return { statement_id: `a-${n}`, statement_text: `Aussage ${n}`, antworten };
}

describe('SortierrundeComponent', () => {
  let fixture: ComponentFixture<SortierrundeComponent>;
  let http: HttpTestingController;
  let hinweisZeigen: jasmine.Spy;
  let schalter: boolean | null;
  let gemeinsam = false;

  function element(): HTMLElement {
    return fixture.nativeElement as HTMLElement;
  }

  function knopf(name: string): HTMLButtonElement | undefined {
    return (Array.from(element().querySelectorAll('button')) as HTMLButtonElement[]).find(
      (k) => k.textContent?.trim() === name,
    );
  }

  function tippen(name: string): void {
    knopf(name)!.click();
    fixture.detectChanges();
  }

  function spruch(): string {
    return element().querySelector('[data-testid="sortierrunde-spruch"] blockquote')?.textContent ?? '';
  }

  function starten(aussagen: ReturnType<typeof aussage>[], aktiv = true, weitere = false): void {
    fixture.detectChanges();
    http.expectOne(THEMEN_URL).flush({ themen: THEMEN });
    http.expectOne(RUNDE_URL).flush({ aktiv, aussagen, weitere });
    fixture.detectChanges();
  }

  /** Die nächste Abfrage der Runde mit ihrem ab. */
  function runde(ab: number) {
    return http.expectOne((r) => r.url === RUNDE_URL && (r.params.get('ab') ?? '0') === String(ab));
  }

  /** Thema wählen, Weiter, Antwort des Servers. */
  function zuordnen(schluessel = 'klima', uebernommen = true, themen = [THEMEN[0]]): void {
    tippen(THEMEN.find((t) => t.schluessel === schluessel)!.name);
    tippen(SORTIERRUNDE_TEXTE.weiter);
    const anfrage = http.expectOne(ZUORDNEN_URL);
    expect(anfrage.request.method).toBe('POST');
    anfrage.flush({ statement_id: anfrage.request.body.statement_id, themen, uebernommen });
    fixture.detectChanges();
  }

  beforeEach(async () => {
    hinweisZeigen = jasmine.createSpy('hinweisZeigen');
    schalter = true;
    gemeinsam = false;
    await TestBed.configureTestingModule({
      imports: [SortierrundeComponent],
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        provideRouter([]),
        provideNoopAnimations(),
        { provide: FEIER_BEWEGUNG, useValue: false },
        { provide: FunktionenService, useValue: { stand$: () => of(schalter), an: () => signal(gemeinsam) } },
      ],
    }).compileComponents();
    const zustand = TestBed.inject(Art9EinwilligungZustand);
    zustand.hinweisZeigen = hinweisZeigen;
    fixture = TestBed.createComponent(SortierrundeComponent);
    http = TestBed.inject(HttpTestingController);
  });

  afterEach(() => http.verify());

  it('zeigt die erste Aussage mit Antworten, Themen-Chips und dem Fortschritt', () => {
    starten([aussage(1, 4), aussage(2), aussage(3)]);

    expect(spruch()).toContain('Aussage 1');
    expect(element().textContent).toContain('4 Antworten');
    expect(element().textContent).toContain(SORTIERRUNDE_TEXTE.fortschritt(1));
    expect(element().querySelectorAll('.thema-chip').length).toBe(2);
    expect(element().querySelector('.thema-chip img')?.getAttribute('src')).toBe('themen/klima.svg');
  });

  describe('„Themen gemeinsam zuordnen“', () => {
    beforeEach(() => {
      gemeinsam = true;
      fixture = TestBed.createComponent(SortierrundeComponent);
    });

    it('behauptet leer nicht, alle Aussagen hätten ein Thema', () => {
      starten([]);
      expect(element().textContent).toContain('für dich nichts einzuordnen');
      expect(element().textContent).not.toContain('haben schon ein Thema');
    });

    it('deckt nach der eigenen Wahl auf, ohne „falsch“, und zählt erst dann weiter', () => {
      starten([aussage(1), aussage(2), aussage(3)]);
      expect(element().querySelector('[data-testid="sortierrunde-aufgedeckt"]')).toBeNull();
      tippen('Klima');
      tippen(SORTIERRUNDE_TEXTE.weiter);
      const anfrage = http.expectOne(ZUORDNEN_URL);
      expect(anfrage.request.body.wahl).toBeTrue();
      anfrage.flush({
        statement_id: aussage(1).statement_id,
        themen: [],
        uebernommen: true,
        stimme: { meine: ['klima'], andere: [{ ...THEMEN[1], anzahl: 2 }], eigene: false },
      });
      fixture.detectChanges();

      const aufgedeckt = element().querySelector('[data-testid="sortierrunde-aufgedeckt"]')!;
      expect(aufgedeckt.textContent).toContain('Deine Wahl: Klima.');
      expect(aufgedeckt.textContent).toContain('(2)');
      expect(element().textContent).not.toMatch(/falsch/i);
      expect(spruch()).toContain('Aussage 1');
      tippen('Nächste Aussage');
      expect(spruch()).toContain('Aussage 2');
    });
  });

  it('Weiter erst mit mindestens einem Thema', () => {
    starten([aussage(1), aussage(2), aussage(3)]);

    expect(knopf(SORTIERRUNDE_TEXTE.weiter)!.disabled).toBeTrue();
    tippen('Klima');
    expect(knopf(SORTIERRUNDE_TEXTE.weiter)!.disabled).toBeFalse();
  });

  it('nach drei zugeordneten Aussagen der Abschluss, ohne Punkte', () => {
    starten([aussage(1), aussage(2), aussage(3), aussage(4)]);

    zuordnen();
    expect(spruch()).toContain('Aussage 2');
    expect(element().textContent).toContain(SORTIERRUNDE_TEXTE.fortschritt(2));
    zuordnen('verkehr', true, [THEMEN[1]]);
    zuordnen();

    const abschluss = element().querySelector('[data-testid="sortierrunde-abschluss"]');
    expect(abschluss?.textContent).toContain(SORTIERRUNDE_TEXTE.fertigTitel);
    expect(abschluss?.textContent).toContain(SORTIERRUNDE_TEXTE.fertigSatz(3));
    expect(abschluss?.textContent).not.toMatch(/Punkt/);
    expect(knopf(SORTIERRUNDE_TEXTE.nochEineRunde)).toBeDefined();
    const zurueck = abschluss!.querySelector('a')!;
    expect(zurueck.textContent!.trim()).toBe('Zurück zu Mitschreiben');
    expect(zurueck.getAttribute('href')).toBe('/mitschreiben/fund');
  });

  it('schickt nur Aussage und Themen, nichts über die Person', () => {
    starten([aussage(1), aussage(2), aussage(3)]);
    tippen('Klima');
    tippen('Verkehr');
    tippen(SORTIERRUNDE_TEXTE.weiter);

    const anfrage = http.expectOne(ZUORDNEN_URL);
    expect(anfrage.request.body).toEqual({ statement_id: 'a-1', themen: ['klima', 'verkehr'] });
    anfrage.flush({ statement_id: 'a-1', themen: THEMEN, uebernommen: true });
  });

  it('„Passt keins“ holt den nächsten und speichert nichts', () => {
    starten([aussage(1), aussage(2), aussage(3), aussage(4)]);

    tippen(SORTIERRUNDE_TEXTE.passtKeins);

    http.expectNone(ZUORDNEN_URL);
    expect(spruch()).toContain('Aussage 2');
    // Übersprungen zählt nicht: weiter Aussage 1 von 3
    expect(element().textContent).toContain(SORTIERRUNDE_TEXTE.fortschritt(1));
  });

  it('war jemand schneller, sagt die Seite es und zählt den Aussage trotzdem', () => {
    starten([aussage(1), aussage(2), aussage(3)]);

    zuordnen('klima', false, [THEMEN[1]]);

    expect(element().querySelector('[data-testid="sortierrunde-meldung"]')?.textContent).toContain(
      SORTIERRUNDE_TEXTE.schneller('Verkehr'),
    );
    expect(element().textContent).toContain(SORTIERRUNDE_TEXTE.fortschritt(2));
  });

  it('„Noch eine Runde?“ lädt neu, ohne schon gesehene Aussagen', () => {
    starten([aussage(1), aussage(2), aussage(3), aussage(4)]);
    tippen(SORTIERRUNDE_TEXTE.passtKeins);
    zuordnen();
    zuordnen();
    zuordnen();

    tippen(SORTIERRUNDE_TEXTE.nochEineRunde);
    // Nur die Zahl der übersprungenen geht mit; liefert der Server ihn trotzdem, filtert die Seite
    runde(1).flush({ aktiv: true, aussagen: [aussage(1), aussage(5)] });
    fixture.detectChanges();

    expect(spruch()).toContain('Aussage 5');
    expect(element().textContent).toContain(SORTIERRUNDE_TEXTE.fortschritt(1));
  });

  it('gibt es wirklich keine weiteren, endet die Runde vor drei mit dem Gesagten', () => {
    starten([aussage(1), aussage(2)], true, false);
    zuordnen();
    tippen(SORTIERRUNDE_TEXTE.passtKeins);

    const abschluss = element().querySelector('[data-testid="sortierrunde-abschluss"]');
    expect(abschluss?.textContent).toContain(SORTIERRUNDE_TEXTE.fertigSatz(1));
    expect(abschluss?.textContent).toContain(SORTIERRUNDE_TEXTE.fertigAlles);
    expect(knopf(SORTIERRUNDE_TEXTE.nochEineRunde)).toBeUndefined();
  });

  it('nichts einzuordnen: ein freundlicher Satz', () => {
    starten([]);

    expect(element().querySelector('[data-testid="sortierrunde-leer"]')?.textContent).toContain(SORTIERRUNDE_TEXTE.leer);
  });

  it('Schalter aus: ein Satz, keine Runde', () => {
    starten([], false);

    expect(element().querySelector('[data-testid="sortierrunde-aus"]')?.textContent).toContain(
      `Die ${SORTIERRUNDE_NAME} ist gerade nicht eingeschaltet.`,
    );
    expect(element().querySelector('[data-testid="sortierrunde-spruch"]')).toBeNull();
  });

  it('ohne Einwilligung (403) holt der Hinweiskasten sich in den Blick, die Aussage bleibt', () => {
    starten([aussage(1), aussage(2), aussage(3)]);
    tippen('Klima');
    tippen(SORTIERRUNDE_TEXTE.weiter);

    http.expectOne(ZUORDNEN_URL).flush({ detail: 'art9_einwilligung_fehlt' }, { status: 403, statusText: 'Forbidden' });
    fixture.detectChanges();

    expect(hinweisZeigen).toHaveBeenCalled();
    expect(spruch()).toContain('Aussage 1');
    expect(element().querySelector('[data-testid="sortierrunde-meldung"]')).toBeNull();
  });

  it('anderer Fehler beim Speichern: Meldung, die Aussage bleibt', () => {
    starten([aussage(1), aussage(2), aussage(3)]);
    tippen('Klima');
    tippen(SORTIERRUNDE_TEXTE.weiter);

    http.expectOne(ZUORDNEN_URL).flush(null, { status: 500, statusText: 'Server Error' });
    fixture.detectChanges();

    expect(element().textContent).toContain(SORTIERRUNDE_TEXTE.speicherFehler);
    expect(spruch()).toContain('Aussage 1');
    expect(knopf(SORTIERRUNDE_TEXTE.weiter)!.disabled).toBeFalse();
  });

  it('Ladefehler: Erneut versuchen fragt noch einmal', () => {
    fixture.detectChanges();
    http.expectOne(THEMEN_URL).flush({ themen: THEMEN });
    http.expectOne(RUNDE_URL).flush(null, { status: 500, statusText: 'Server Error' });
    fixture.detectChanges();

    tippen(SORTIERRUNDE_TEXTE.erneutVersuchen);
    http.expectOne(RUNDE_URL).flush({ aktiv: true, aussagen: [aussage(1)] });
    fixture.detectChanges();

    expect(spruch()).toContain('Aussage 1');
  });

  it('Schalter sicher aus: fragt den Endpunkt nicht', () => {
    schalter = false;
    fixture.detectChanges();

    http.expectNone(RUNDE_URL);
    http.expectNone(THEMEN_URL);
    expect(element().querySelector('[data-testid="sortierrunde-aus"]')).not.toBeNull();
  });

  it('Schalter unbekannt: fragt und verlässt sich auf aktiv', () => {
    schalter = null;
    starten([aussage(1)]);

    expect(spruch()).toContain('Aussage 1');
  });

  it('Themenliste nicht ladbar: Fehler statt Runde ohne Chips, Erneut versuchen holt beide', () => {
    fixture.detectChanges();
    http.expectOne(THEMEN_URL).flush(null, { status: 500, statusText: 'Server Error' });
    // forkJoin bricht die Abfrage der Runde mit dem Fehler ab
    expect(http.match(RUNDE_URL).every((r) => r.cancelled)).toBeTrue();
    fixture.detectChanges();
    expect(element().querySelector('[data-testid="sortierrunde-spruch"]')).toBeNull();

    tippen(SORTIERRUNDE_TEXTE.erneutVersuchen);
    http.expectOne(THEMEN_URL).flush({ themen: THEMEN });
    http.expectOne(RUNDE_URL).flush({ aktiv: true, aussagen: [aussage(1)] });
    fixture.detectChanges();

    expect(element().querySelectorAll('.thema-chip').length).toBe(2);
  });

  it('alle des Vorrats übersprungen, der Server hat weitere: lädt mit ab nach, statt „nichts mehr“ zu sagen', () => {
    starten([aussage(1), aussage(2)], true, true);

    tippen(SORTIERRUNDE_TEXTE.passtKeins);
    tippen(SORTIERRUNDE_TEXTE.passtKeins);
    runde(2).flush({ aktiv: true, aussagen: [aussage(3), aussage(4)], weitere: false });
    fixture.detectChanges();

    expect(spruch()).toContain('Aussage 3');
    expect(element().textContent).not.toContain(SORTIERRUNDE_TEXTE.leer);
    expect(element().textContent).toContain(SORTIERRUNDE_TEXTE.fortschritt(1));
  });

  it('nach dem letzten zugeordneten des Vorrats mit weiteren: nachladen, die Runde zählt weiter', () => {
    starten([aussage(1)], true, true);

    zuordnen();
    runde(0).flush({ aktiv: true, aussagen: [aussage(2)], weitere: false });
    fixture.detectChanges();

    expect(spruch()).toContain('Aussage 2');
    expect(element().textContent).toContain(SORTIERRUNDE_TEXTE.fortschritt(2));
  });
});
