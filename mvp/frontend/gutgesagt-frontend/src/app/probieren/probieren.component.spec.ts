import { ComponentFixture, TestBed, fakeAsync, flush } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { ActivatedRoute, convertToParamMap, provideRouter, Router } from '@angular/router';
import { BehaviorSubject } from 'rxjs';
import { NoopAnimationsModule } from '@angular/platform-browser/animations';
import { ProbierenComponent } from './probieren.component';
import { ProbeService } from './probe.service';
import { PROBE_SCHLUESSEL } from './probe-speicher';
import { PROBE_TEXTE, VERBOTENE_HINWEIS_WOERTER } from './probe-texte';

/**
 * Jura-Akte 09.12.2026: Im Probiermodus geht keine Anfrage an den Server (Bedingung 2), auch
 * nicht zum Gegenlesen (Bedingung 3). HttpTestingController.verify() schlägt bei jeder
 * Anfrage fehl, egal welche Methode und welcher Pfad.
 */
describe('ProbierenComponent (Probiermodus ohne Anfrage an den Server)', () => {
  let fixture: ComponentFixture<ProbierenComponent>;
  let http: HttpTestingController;
  let params: BehaviorSubject<ReturnType<typeof convertToParamMap>>;
  let router: Router;

  function ansicht(name: string | null): void {
    params.next(convertToParamMap(name ? { ansicht: name } : {}));
    fixture.detectChanges();
  }

  function el(): HTMLElement {
    return fixture.nativeElement as HTMLElement;
  }

  function tippen(selektor: string, wert: string): void {
    const feld = el().querySelector(selektor) as HTMLInputElement | HTMLTextAreaElement;
    feld.value = wert;
    feld.dispatchEvent(new Event('input'));
    fixture.detectChanges();
  }

  function klick(selektor: string): void {
    (el().querySelector(selektor) as HTMLElement).click();
    fixture.detectChanges();
  }

  beforeEach(async () => {
    sessionStorage.removeItem(PROBE_SCHLUESSEL);
    params = new BehaviorSubject(convertToParamMap({}));
    await TestBed.configureTestingModule({
      imports: [ProbierenComponent, NoopAnimationsModule],
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        provideRouter([]),
        {
          provide: ActivatedRoute,
          useValue: {
            paramMap: params.asObservable(),
            snapshot: { paramMap: convertToParamMap({}), queryParamMap: convertToParamMap({}) },
          },
        },
      ],
    }).compileComponents();
    http = TestBed.inject(HttpTestingController);
    router = TestBed.inject(Router);
    spyOn(router, 'navigate').and.callFake((befehl: unknown[]) => {
      ansicht((befehl as string[])[1] ?? null);
      return Promise.resolve(true);
    });
    fixture = TestBed.createComponent(ProbierenComponent);
    fixture.detectChanges();
  });

  afterEach(() => {
    http.verify();
    sessionStorage.removeItem(PROBE_SCHLUESSEL);
  });

  it('beginnt den Probiermodus und zeigt vier Kacheln', () => {
    expect(TestBed.inject(ProbeService).aktiv()).toBeTrue();
    expect(el().querySelectorAll('.kachel').length).toBe(4);
  });

  it('Kommentar: Gegenlesen nur am Beispiel, ablegen nur im Tab, keine Anfrage', fakeAsync(() => {
    ansicht('kommentar');
    expect(el().querySelector('[data-testid="probe-gegenlesen-gesperrt"]')!.textContent).toContain(PROBE_TEXTE.gegenlesenMitKonto);
    const beispiel = el().querySelector('[data-testid="probe-gegenlesen-beispiel"]') as HTMLDetailsElement;
    expect(beispiel.querySelector('summary')!.textContent).toContain(PROBE_TEXTE.soLiest);
    beispiel.open = true;
    tippen('#probe-titel', 'Im Altbau läuft sie längst');
    tippen('#probe-text', 'Verstehe ich, niemand will frieren. Die Förderung zahlt viel dazu.');
    flush();
    // Gegenlesen läuft sonst beim Tippen: hier nicht
    http.expectNone(() => true);
    klick('[data-testid="probe-kommentar-ablegen"]');
    flush();
    const roh = JSON.parse(sessionStorage.getItem(PROBE_SCHLUESSEL)!);
    expect(roh.proben).toEqual([
      { art: 'kommentar', titel: 'Im Altbau läuft sie längst', text: 'Verstehe ich, niemand will frieren. Die Förderung zahlt viel dazu.' },
    ]);
    // Danach „Meine Probe“ mit der Karte oben (die eine automatische Einblendung)
    expect(el().querySelector('[data-testid="probe-hinweis"]')).not.toBeNull();
    expect(el().querySelector('.karte.probe')).not.toBeNull();
    expect(el().querySelector('.karte.probe app-siegel')).toBeNull();
  }));

  it('Kommentar zu kurz: nichts abgelegt', () => {
    ansicht('kommentar');
    klick('[data-testid="probe-kommentar-ablegen"]');
    expect(sessionStorage.getItem(PROBE_SCHLUESSEL)).toEqual(JSON.stringify({ proben: [], hinweis: false }));
    expect(el().querySelector('.fehler')).not.toBeNull();
  });

  it('Einwerfen landet im Beispiel-Fangkorb: eigene Probe gestrichelt, Beispiele mit Siegel und Marke', () => {
    ansicht('einwerfen');
    tippen('#probe-link', 'https://example.org/waermepumpe');
    tippen('#probe-hinweis', 'Drei Winter im Altbau');
    klick('[data-testid="probe-einwerfen"]');
    expect(el().querySelector('.karte.probe')!.textContent).toContain('Drei Winter im Altbau');
    const beispiele = el().querySelectorAll('[data-testid="beispiel-karte"]');
    expect(beispiele.length).toBeGreaterThan(0);
    beispiele.forEach((k) => {
      expect(k.textContent).toContain(PROBE_TEXTE.beispiel);
      expect(k.querySelector('app-siegel')).not.toBeNull();
    });
  });

  it('Abstimmen und Häppchen bleiben in der Seite, nichts im Speicher', () => {
    ansicht('abstimmen');
    klick('.daumen');
    expect(el().querySelector('.daumen')!.getAttribute('aria-pressed')).toBe('true');
    ansicht('haeppchen');
    klick('.wahl button');
    expect(el().textContent).toContain('Knapp daneben');
    expect(JSON.parse(sessionStorage.getItem(PROBE_SCHLUESSEL)!).proben).toEqual([]);
  });

  it('der Hinweis: zwei gleiche Knöpfe, Weg zur Einladung, keine Schuld- oder Verlustsprache', () => {
    TestBed.inject(ProbeService).ablegen({ art: 'kommentar', titel: 'Titel', text: 'Ein Text mit genug Zeichen.' });
    ansicht('meine');
    const karte = el().querySelector('[data-testid="probe-hinweis"]')!;
    const knoepfe = Array.from(karte.querySelectorAll('button'));
    expect(knoepfe.map((k) => k.textContent!.trim())).toEqual([PROBE_TEXTE.anmelden, PROBE_TEXTE.verwerfen]);
    expect(knoepfe[0].className).toBe(knoepfe[1].className);
    const link = karte.querySelector('[data-testid="probe-einladung"]') as HTMLAnchorElement;
    expect(link.textContent).toContain(PROBE_TEXTE.einladung);
    expect(link.getAttribute('href')).toBe('/login#noch-kein-konto');
    const text = karte.textContent!.toLowerCase();
    for (const wort of VERBOTENE_HINWEIS_WOERTER) expect(text).not.toContain(wort);
  });

  it('„Verwerfen“ löscht den Schlüssel sofort, ohne Nachfrage', () => {
    const navigateByUrl = spyOn(router, 'navigateByUrl').and.resolveTo(true);
    const confirm = spyOn(window, 'confirm');
    TestBed.inject(ProbeService).ablegen({ art: 'kommentar', titel: 'Titel', text: 'Ein Text mit genug Zeichen.' });
    ansicht('meine');
    klick('[data-testid="probe-verwerfen"]');
    expect(sessionStorage.getItem(PROBE_SCHLUESSEL)).toBeNull();
    expect(confirm).not.toHaveBeenCalled();
    expect(navigateByUrl).toHaveBeenCalledWith('/search');
  });

  it('setzt kein beforeunload (Entscheidung 09.12.: „Nichts zeigen“)', () => {
    const vorher = window.onbeforeunload;
    ansicht('kommentar');
    tippen('#probe-titel', 'Titel');
    // Den Listener selbst kann man in Karma nicht auslösen (Karma trennt dann); der Bestand
    // registriert ihn nur über HostListener oder onbeforeunload, beides gibt es hier nicht.
    expect(window.onbeforeunload).toBe(vorher);
  });
});
