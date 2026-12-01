import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { NoopAnimationsModule } from '@angular/platform-browser/animations';
import { HerkunftPruefenComponent } from './herkunft-pruefen.component';
import { AuffaelligeHerkunft, HerkunftPruefenStand } from './herkunft-pruefen.service';
import { environment } from '../../../environments/environment';

const URL = `${environment.baseUrl}/api/v1/herkunft-pruefen`;

const AUS: HerkunftPruefenStand = { aktiv: false, laeuft: false, geprueft: 0, letzter_lauf: null, auffaellig_gesamt: 0, auffaellig: [] };

const AN: HerkunftPruefenStand = {
  aktiv: true,
  laeuft: false,
  geprueft: 12,
  letzter_lauf: '2026-11-22T03:00:00Z',
  auffaellig_gesamt: 2,
  auffaellig: [
    {
      herkunft_id: 'a',
      adresse: 'https://quelle.example/weg',
      ergebnis: 'tot',
      http_status: 404,
      ziel: null,
      geprueft_am: '2026-11-22T03:00:00Z',
      auffaellig_seit: '2026-11-20T03:00:00Z',
    },
    {
      herkunft_id: 'b',
      adresse: 'https://quelle.example/alt',
      ergebnis: 'umgezogen',
      http_status: 200,
      ziel: 'https://neu.example/seite',
      geprueft_am: '2026-11-22T03:00:00Z',
      auffaellig_seit: '2026-11-22T03:00:00Z',
    },
  ],
};

describe('HerkunftPruefenComponent', () => {
  let fixture: ComponentFixture<HerkunftPruefenComponent>;
  let http: HttpTestingController;

  beforeEach(async () => {
    spyOnProperty(document, 'visibilityState', 'get').and.returnValue('hidden');
    await TestBed.configureTestingModule({
      imports: [HerkunftPruefenComponent, NoopAnimationsModule],
      providers: [provideHttpClient(), provideHttpClientTesting()],
    }).compileComponents();
    fixture = TestBed.createComponent(HerkunftPruefenComponent);
    http = TestBed.inject(HttpTestingController);
    fixture.detectChanges();
  });

  afterEach(() => {
    fixture.destroy();
    http.verify();
  });

  function el(): HTMLElement {
    return fixture.nativeElement as HTMLElement;
  }

  it('sagt auf der eigenen Seite, dass die Prüfung abgeschaltet ist, statt leer zu bleiben', () => {
    http.expectOne(URL).flush(AUS);
    fixture.detectChanges();

    expect(el().querySelector('mat-card')).toBeNull();
    expect(el().querySelector('[data-testid="herkunft-aus"]')?.textContent).toContain('abgeschaltet');
  });

  it('listet auffällige Links mit Symbol und Wort, Status und neuem Ziel', () => {
    http.expectOne(URL).flush(AN);
    fixture.detectChanges();

    const eintraege = Array.from(el().querySelectorAll('[data-testid="auffaellig"]'));
    expect(eintraege.length).toBe(2);
    expect(eintraege[0].textContent).toContain('Nicht gefunden (HTTP 404)');
    expect(eintraege[0].querySelector('mat-icon')?.textContent).toContain('link_off');
    expect(eintraege[1].textContent).toContain('Umgezogen');
    expect(eintraege[1].textContent).toContain('Jetzt: https://neu.example/seite');
    const link = eintraege[0].querySelector('a') as HTMLAnchorElement;
    expect(link.getAttribute('href')).toBe('https://quelle.example/weg');
    expect(link.rel).toContain('noopener');
    expect(el().querySelector('[data-testid="zusammenfassung"]')?.textContent).toContain('12 Links geprüft, 2 auffällig');
  });

  it('sagt es, wenn alle Links gehen', () => {
    http.expectOne(URL).flush({ ...AN, auffaellig_gesamt: 0, auffaellig: [] });
    fixture.detectChanges();

    expect(el().textContent).toContain('Alle geprüften Links gehen.');
  });

  it('verlinkt ein gesperrtes Weiterleitungsziel nicht', () => {
    http.expectOne(URL).flush({
      ...AN,
      auffaellig_gesamt: 1,
      auffaellig: [{ ...AN.auffaellig[0], ergebnis: 'gesperrt', http_status: null, ziel: 'http://10.0.0.7/' }],
    });
    fixture.detectChanges();

    const eintrag = el().querySelector('[data-testid="auffaellig"]') as HTMLElement;
    expect(eintrag.textContent).toContain('Leitet weiter auf: http://10.0.0.7/');
    expect(Array.from(eintrag.querySelectorAll('a')).map((a) => a.getAttribute('href'))).toEqual([
      'https://quelle.example/weg',
    ]);
  });

  it('zeigt echte Fälle offen und zuerst, Fehlalarme zugeklappt, oben die Zahlen je Gruppe', () => {
    const eintrag = (id: string, gruppe: AuffaelligeHerkunft['gruppe'], ergebnis: AuffaelligeHerkunft['ergebnis'], http_status: number | null) => ({
      ...AN.auffaellig[0],
      herkunft_id: id,
      adresse: `https://quelle.example/${id}`,
      ergebnis,
      http_status,
      gruppe,
    });
    http.expectOne(URL).flush({
      ...AN,
      auffaellig_gesamt: 5,
      gruppen: { kaputt: 2, umgezogen: 0, harmlos: 1, nicht_pruefbar: 2 },
      auffaellig: [
        eintrag('weg', 'kaputt', 'tot', 404),
        eintrag('server', 'kaputt', 'fehler', 503),
        eintrag('schreibweise', 'harmlos', 'umgezogen', 200),
        eintrag('bot', 'nicht_pruefbar', 'fehler', 400),
        eintrag('drossel', 'nicht_pruefbar', 'fehler', 429),
      ],
    });
    fixture.detectChanges();

    const zahlen = el().querySelector('[data-testid="gruppen-zahlen"]')?.textContent?.replace(/\s+/g, ' ');
    expect(zahlen).toContain('2 Nicht erreichbar oder Fehler');
    expect(zahlen).toContain('0 Umgezogen');
    expect(zahlen).toContain('1 Harmlos umgezogen');
    expect(zahlen).toContain('2 Nicht prüfbar (Schutz/Drossel)');

    const kaputt = el().querySelector('[data-testid="gruppe-kaputt"]') as HTMLElement;
    expect(kaputt.tagName).toBe('SECTION');
    expect(kaputt.querySelectorAll('[data-testid="auffaellig"]').length).toBe(2);
    // Ohne Einträge keine leere Gruppe
    expect(el().querySelector('[data-testid="gruppe-umgezogen"]')).toBeNull();
    const geschuetzt = el().querySelector('[data-testid="gruppe-nicht_pruefbar"]') as HTMLDetailsElement;
    expect(geschuetzt.tagName).toBe('DETAILS');
    expect(geschuetzt.open).toBeFalse();
    expect(geschuetzt.querySelectorAll('[data-testid="auffaellig"]').length).toBe(2);
    expect((el().querySelector('[data-testid="gruppe-harmlos"]') as HTMLDetailsElement).open).toBeFalse();
    // Echte Fälle stehen vor den Fehlalarmen
    const reihenfolge = Array.from(el().querySelectorAll('.gruppe')).map((g) => g.getAttribute('data-testid'));
    expect(reihenfolge).toEqual(['gruppe-kaputt', 'gruppe-harmlos', 'gruppe-nicht_pruefbar']);
  });

  it('sagt es auf der eigenen Seite, wenn der Stand nicht lädt, statt leer zu bleiben', () => {
    http.expectOne(URL).flush('weg', { status: 500, statusText: 'Server Error' });
    fixture.detectChanges();

    expect(el().textContent).toContain('Links gerade nicht erreichbar');
  });

  it('nennt in einer gekürzten Gruppe, wie viele gezeigt sind', () => {
    http.expectOne(URL).flush({
      ...AN,
      auffaellig_gesamt: 90,
      gruppen: { kaputt: 2, umgezogen: 0, harmlos: 0, nicht_pruefbar: 88 },
      auffaellig: [...AN.auffaellig.map((h) => ({ ...h, gruppe: 'kaputt' as const })), { ...AN.auffaellig[0], herkunft_id: 'c', gruppe: 'nicht_pruefbar' as const }],
    });
    fixture.detectChanges();

    expect(el().querySelector('[data-testid="gruppe-nicht_pruefbar"]')?.textContent).toContain('Gezeigt: 1 von 88.');
    expect(el().querySelector('[data-testid="gruppe-kaputt"]')?.textContent).not.toContain('Gezeigt:');
  });

  it('ordnet Einträge älterer Server ohne Gruppe als echte Fälle ein', () => {
    http.expectOne(URL).flush(AN);
    fixture.detectChanges();

    expect(el().querySelectorAll('[data-testid="gruppe-kaputt"] [data-testid="auffaellig"]').length).toBe(2);
  });

  it('stößt mit „Jetzt prüfen“ einen Lauf an und lädt gleich nach', () => {
    http.expectOne(URL).flush(AN);
    fixture.detectChanges();

    (el().querySelector('button') as HTMLButtonElement).click();
    const lauf = http.expectOne(`${URL}/lauf`);
    expect(lauf.request.method).toBe('POST');
    lauf.flush(null, { status: 202, statusText: 'Accepted' });
    http.expectOne(URL).flush({ ...AN, laeuft: true });
    fixture.detectChanges();

    expect(el().textContent).toContain('Prüfung läuft');
    expect((el().querySelector('button') as HTMLButtonElement).disabled).toBeTrue();
  });
});
