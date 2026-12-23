import { CUSTOM_ELEMENTS_SCHEMA } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { provideNoopAnimations } from '@angular/platform-browser/animations';
import { AngefangenFertigComponent } from '../angefangen-fertig/angefangen-fertig.component';
import { WochenzahlenComponent } from '../wochenzahlen/wochenzahlen.component';
import { BilanzComponent } from './bilanz.component';
import { BilanzResponse, BilanzTageResponse, GepostetResponse } from '../../services/dtos/metricsDtos';
import { environment } from '../../../environments/environment';

const URL = `${environment.baseUrl}/api/v1/metrics/bilanz?wochen=8`;

const ANTWORT: BilanzResponse = {
  wochen: 8,
  woechentlich: [
    {
      woche_ab: '2026-10-26',
      tage: 4,
      suchen: 40,
      personen_pro_tag: 2.5,
      nutzungen: 12,
      anteil_ohne_treffer: 37.5,
      nutzungen_je_suche: 0.3,
    },
    {
      woche_ab: '2026-10-19',
      tage: 7,
      suchen: 0,
      personen_pro_tag: 0,
      nutzungen: null,
      anteil_ohne_treffer: null,
      nutzungen_je_suche: null,
    },
  ],
};

const TAGE_URL = `${environment.baseUrl}/api/v1/metrics/bilanz/tage`;

const TAGE: BilanzTageResponse = {
  tage: 21,
  taeglich: [
    {
      tag: '2026-12-12',
      unvollstaendig: true,
      suchen: 9,
      personen: 3,
      nutzungen: 2,
      anteil_ohne_treffer: 11.1,
      nutzungen_je_suche: 0.22,
    },
    {
      tag: '2026-12-11',
      unvollstaendig: false,
      suchen: 0,
      personen: 0,
      nutzungen: null,
      anteil_ohne_treffer: null,
      nutzungen_je_suche: null,
    },
  ],
};

const GEPOSTET_LEER: GepostetResponse = { aktiv: true, ohne_konto_aktiv: false, woechentlich: [] };

describe('BilanzComponent', () => {
  let fixture: ComponentFixture<BilanzComponent>;
  let http: HttpTestingController;

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [BilanzComponent],
      providers: [provideHttpClient(), provideHttpClientTesting(), provideNoopAnimations()],
    })
      // Eigene Komponenten mit eigenen Abfragen und Specs.
      .overrideComponent(BilanzComponent, {
        remove: { imports: [AngefangenFertigComponent, WochenzahlenComponent] },
        add: { schemas: [CUSTOM_ELEMENTS_SCHEMA] },
      })
      .compileComponents();

    fixture = TestBed.createComponent(BilanzComponent);
    http = TestBed.inject(HttpTestingController);
    fixture.detectChanges();
  });

  // Der Nordstern kommt aus /metrics/gepostet; Tests, die ihn nicht ansehen, beantworten ihn leer.
  afterEach(() => {
    http.match((r) => r.url.endsWith('/api/v1/metrics/gepostet')).forEach((r) => r.flush(GEPOSTET_LEER));
    http.verify();
  });

  // Zeitraum ueber das Auswahlfeld (mat-select wie ueberall, kein Browser-<select>, #512)
  function optionen(): HTMLElement[] {
    (element().querySelector('mat-select .mat-mdc-select-trigger') as HTMLElement).click();
    fixture.detectChanges();
    return Array.from(document.querySelectorAll('mat-option')) as HTMLElement[];
  }

  function waehlen(wochen: number): void {
    optionen().find((o) => o.textContent!.trim() === `${wochen} Wochen`)!.click();
    fixture.detectChanges();
  }

  function ansicht(name: 'Wochen' | 'Tage'): void {
    const knopf = Array.from(element().querySelectorAll('[data-testid="bilanz-ansicht"] button')).find(
      (b) => b.textContent!.trim() === name
    ) as HTMLElement;
    knopf.click();
    fixture.detectChanges();
  }

  function tageszeilen(): string[][] {
    return Array.from(element().querySelectorAll('[data-testid="bilanz-tag"]')).map((z) =>
      Array.from(z.querySelectorAll('th, td')).map((zelle) => zelle.textContent?.trim().replace(/\s+/g, ' ') ?? '')
    );
  }

  /** Was das geschlossene Feld „Zeitraum“ zeigt; mat-select fuellt es erst nach einem Takt. */
  async function zeitraumAnzeige(): Promise<string> {
    // Nicht whenStable: das Nachladen haelt einen Takt offen.
    await Promise.resolve();
    fixture.detectChanges();
    return element().querySelector('mat-select')?.textContent?.trim() ?? '';
  }

  function element(): HTMLElement {
    return fixture.nativeElement as HTMLElement;
  }

  function zeilen(): string[][] {
    return Array.from(element().querySelectorAll('[data-testid="bilanz-woche"]')).map((z) =>
      Array.from(z.querySelectorAll('th, td')).map((zelle) => zelle.textContent?.trim().replace(/\s+/g, ' ') ?? '')
    );
  }

  it('zeigt K1, K2, K3 und H je Woche, die laufende zuerst', () => {
    http.expectOne(URL).flush(ANTWORT);
    fixture.detectChanges();

    expect(zeilen()).toEqual([
      ['ab 26.10.2026 (laufend, 4 Tage)', '–', '–', '2,5', '12', '37,5 %', '0,3', '40'],
      ['ab 19.10.2026', '–', '–', '0', '–', '–', '–', '0'],
    ]);
    const kopf = element().querySelector('thead')?.textContent ?? '';
    expect(kopf).toContain('Personen pro Tag, die suchen');
    expect(kopf).toContain('Nutzungen');
    expect(kopf).toContain('Suchen ohne Treffer');
    expect(kopf).toContain('Nutzungen je Suche');
  });

  it('zeigt den Nordstern „Öffentlich gekontert“ als erste Zahlenspalte, ohne Meldungen ohne Konto', () => {
    http.expectOne(URL).flush(ANTWORT);
    http.expectOne(`${environment.baseUrl}/api/v1/metrics/gepostet?wochen=8`).flush({
      aktiv: true,
      ohne_konto_aktiv: true,
      woechentlich: [{ woche: '2026-10-26', personen: 7, meldungen_ohne_konto: 30 }],
    });
    fixture.detectChanges();

    const kopf = Array.from(element().querySelectorAll('thead th')).map((th) => th.textContent?.trim());
    expect(kopf[1]).toBe('Öffentlich gekontert');
    // Woche ohne Eintrag: nicht bekannt, nicht 0; Klicks ohne Konto sind keine Menschen
    expect(zeilen().map((z) => z[1])).toEqual(['7', '–']);
    expect(element().textContent).toContain('verschiedene Personen mit Konto');
  });

  it('zeigt „Häppchen geübt“ als reine Summe direkt neben dem Nordstern (#935)', () => {
    http.expectOne(URL).flush(ANTWORT);
    http.expectOne(`${environment.baseUrl}/api/v1/metrics/gepostet?wochen=8`).flush({
      aktiv: true,
      ohne_konto_aktiv: true,
      woechentlich: [{ woche: '2026-10-26', personen: 7, meldungen_ohne_konto: 30, haeppchen_geuebt: 23 }],
    });
    fixture.detectChanges();

    const kopf = Array.from(element().querySelectorAll('thead th')).map((th) => th.textContent?.trim());
    expect(kopf[2]).toBe('Häppchen geübt');
    expect(zeilen().map((z) => z[2])).toEqual(['23', '–']);
    expect(element().textContent).toContain('Unter 20 je Woche nach sechs Wochen');
  });

  it('zeigt die Bilanz auch, wenn der Nordstern nicht lädt', () => {
    http.expectOne(URL).flush(ANTWORT);
    http
      .expectOne(`${environment.baseUrl}/api/v1/metrics/gepostet?wochen=8`)
      .flush('kaputt', { status: 500, statusText: 'Server Error' });
    fixture.detectChanges();

    expect(zeilen().length).toBe(2);
    expect(zeilen()[0][1]).toBe('–');
  });

  it('zeigt am schmalen Rahmen jede Woche als Karte mit allen Werten, nichts rechts abgeschnitten', () => {
    const host = element();
    host.style.display = 'block';
    host.style.width = '358px';
    host.style.containerType = 'inline-size';
    document.body.appendChild(host);
    http.expectOne(URL).flush(ANTWORT);
    fixture.detectChanges();

    const tabelle = host.querySelector('.tabelle') as HTMLElement;
    expect(tabelle.scrollWidth).toBeLessThanOrEqual(tabelle.clientWidth);
    const nordstern = host.querySelector('[data-testid="bilanz-nordstern"]') as HTMLElement;
    expect(nordstern.getBoundingClientRect().right).toBeLessThanOrEqual(host.getBoundingClientRect().right);
    expect(getComputedStyle(nordstern, '::before').content).toContain('Öffentlich gekontert');
    host.remove();
  });

  it('zeigt keine Zielwerte', () => {
    http.expectOne(URL).flush(ANTWORT);
    fixture.detectChanges();

    // Der Untertitel sagt ausdruecklich, dass es keine Ziele gibt.
    expect(element().textContent).toContain('Feste Ziele gibt es nicht');
    expect(element().textContent).not.toMatch(/Ziel erreicht|Zielwert|\/ \d/);
  });

  it('erklärt, warum ein Wert fehlt', () => {
    http.expectOne(URL).flush(ANTWORT);
    fixture.detectChanges();

    expect(element().textContent).toContain('– heißt: nicht bekannt');
  });

  it('lädt einen längeren Zeitraum, damit die Basislinie sichtbar bleibt', async () => {
    http.expectOne(URL).flush(ANTWORT);
    fixture.detectChanges();
    expect(await zeitraumAnzeige()).toBe('8 Wochen');

    const angebot = optionen();
    expect(angebot.map((o) => o.textContent!.trim())).toEqual(['8 Wochen', '13 Wochen', '26 Wochen', '52 Wochen']);
    angebot[3].click();
    fixture.detectChanges();

    http.expectOne(`${environment.baseUrl}/api/v1/metrics/bilanz?wochen=52`).flush({ ...ANTWORT, wochen: 52 });
    fixture.detectChanges();
    expect(element().textContent).toContain('die letzten 52');
  });

  it('verwirft die Antwort eines vorher gewählten Zeitraums', () => {
    http.expectOne(URL).flush(ANTWORT);
    fixture.detectChanges();

    waehlen(52);
    const alt = http.expectOne(`${environment.baseUrl}/api/v1/metrics/bilanz?wochen=52`);
    waehlen(13);

    expect(alt.cancelled).toBeTrue();
    http.expectOne(`${environment.baseUrl}/api/v1/metrics/bilanz?wochen=13`).flush({ ...ANTWORT, wochen: 13 });
    fixture.detectChanges();
    expect(element().textContent).toContain('die letzten 13');
  });

  it('zeigt nach einem Ladefehler keine Tabelle eines anderen Zeitraums', () => {
    http.expectOne(URL).flush(ANTWORT);
    fixture.detectChanges();

    waehlen(52);
    http
      .expectOne(`${environment.baseUrl}/api/v1/metrics/bilanz?wochen=52`)
      .flush('kaputt', { status: 500, statusText: 'Server Error' });
    fixture.detectChanges();

    expect(element().textContent).toContain('gerade nicht erreichbar, neuer Versuch in Kürze');
    expect(zeilen()).toEqual([]);
  });

  it('nennt die laufende Woche vorläufig', () => {
    http.expectOne(URL).flush(ANTWORT);
    fixture.detectChanges();

    expect(element().textContent).toContain('Die laufende Woche ist vorläufig');
  });

  it('meldet einen Ladefehler', () => {
    http.expectOne(URL).flush('kaputt', { status: 500, statusText: 'Server Error' });
    fixture.detectChanges();

    expect(element().textContent).toContain('gerade nicht erreichbar, neuer Versuch in Kürze');
  });

  it('zeigt bei „Tage“ die Kennzahlen je Tag, heute zuerst und als laufend markiert', () => {
    http.expectOne(URL).flush(ANTWORT);
    fixture.detectChanges();

    ansicht('Tage');
    http.expectOne(`${TAGE_URL}?tage=21`).flush(TAGE);
    fixture.detectChanges();

    expect(zeilen()).toEqual([]);
    expect(tageszeilen()).toEqual([
      ['Sa., 12.12.2026 – heute (läuft)', '3', '2', '11,1 %', '0,22', '9'],
      ['Fr., 11.12.2026', '0', '–', '–', '–', '0'],
    ]);
    const kopf = element().querySelector('thead')?.textContent ?? '';
    expect(kopf).toContain('Personen, die suchen');
    expect(kopf).not.toContain('pro Tag');
    expect(element().textContent).toContain('die letzten 21');
  });

  it('bietet für Tage eigene Zeiträume an und lädt den gewählten', async () => {
    http.expectOne(URL).flush(ANTWORT);
    fixture.detectChanges();
    ansicht('Tage');
    http.expectOne(`${TAGE_URL}?tage=21`).flush(TAGE);
    fixture.detectChanges();

    expect(await zeitraumAnzeige()).toBe('21 Tage');
    const angebot = optionen();
    expect(angebot.map((o) => o.textContent!.trim())).toEqual(['14 Tage', '21 Tage', '42 Tage']);
    angebot[2].click();
    fixture.detectChanges();

    http.expectOne(`${TAGE_URL}?tage=42`).flush({ ...TAGE, tage: 42 });
    fixture.detectChanges();
    expect(element().textContent).toContain('die letzten 42');
  });

  it('zeigt nach dem Zurückschalten wieder die Wochen', async () => {
    http.expectOne(URL).flush(ANTWORT);
    fixture.detectChanges();
    ansicht('Tage');
    http.expectOne(`${TAGE_URL}?tage=21`).flush(TAGE);
    fixture.detectChanges();

    ansicht('Wochen');
    http.expectOne(URL).flush(ANTWORT);
    fixture.detectChanges();
    expect(await zeitraumAnzeige()).toBe('8 Wochen');

    expect(tageszeilen()).toEqual([]);
    expect(zeilen().length).toBe(2);
  });

  it('verwirft die Wochenantwort, wenn währenddessen auf Tage umgeschaltet wird', () => {
    const woche = http.expectOne(URL);

    ansicht('Tage');

    expect(woche.cancelled).toBeTrue();
    http.expectOne(`${TAGE_URL}?tage=21`).flush(TAGE);
    fixture.detectChanges();
    expect(zeilen()).toEqual([]);
    expect(tageszeilen().length).toBe(2);
  });

  it('meldet einen Ladefehler der Tage, ohne die Wochen zu verlieren', () => {
    http.expectOne(URL).flush(ANTWORT);
    fixture.detectChanges();
    ansicht('Tage');
    http.expectOne(`${TAGE_URL}?tage=21`).flush('kaputt', { status: 500, statusText: 'Server Error' });
    fixture.detectChanges();

    expect(element().textContent).toContain('gerade nicht erreichbar, neuer Versuch in Kürze');
    expect(tageszeilen()).toEqual([]);
    expect(fixture.componentInstance.daten).toEqual(ANTWORT);
  });
});
