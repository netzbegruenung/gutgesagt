import { TestBed } from '@angular/core/testing';
import { signal } from '@angular/core';
import { provideRouter } from '@angular/router';
import { BehaviorSubject, EMPTY, of } from 'rxjs';

import { AuthService } from '../auth/auth.service';
import { StatementService } from '../services/statement.service';

import { FunktionenService } from '../services/funktionen.service';
import { BesuchResponse, UsageTrackingService } from '../services/usage-tracking.service';
import { RichtungService } from './richtung.service';
import { RichtungKopfComponent } from './richtung-kopf.component';

describe('RichtungKopfComponent: die Schrittreihe Fund · Satz · Antwort', () => {
  const schalter = signal(true);
  const stand$ = new BehaviorSubject<Partial<BesuchResponse> | null>(null);

  function bauen(pfad: string, vorher?: (r: RichtungService) => void): HTMLElement {
    TestBed.configureTestingModule({
      imports: [RichtungKopfComponent],
      providers: [provideRouter([]), { provide: UsageTrackingService, useValue: { besuchStand$: stand$ } }, { provide: AuthService, useValue: { userInfo$: of({ isAuthenticated: true, userId: 'p-1' }) } }, { provide: StatementService, useValue: { offeneAussagen$: offene$, unbeantworteteAussagen: liste } }, { provide: FunktionenService, useValue: { an: () => schalter.asReadonly() } }],
    });
    vorher?.(TestBed.inject(RichtungService));
    const f = TestBed.createComponent(RichtungKopfComponent);
    f.componentRef.setInput('pfad', pfad);
    f.detectChanges();
    return f.nativeElement as HTMLElement;
  }

  const offene$ = new BehaviorSubject<number | null>(null);
  const liste = jasmine.createSpy('unbeantworteteAussagen');

  beforeEach(() => {
    schalter.set(true);
    offene$.next(null);
    liste.calls.reset();
    liste.and.returnValue(EMPTY);
    stand$.next(null);
  });

  it('rechts steht „Gesucht“ auf jedem Schritt, außerhalb der Kette, mit der Zahl der offenen Aussagen', () => {
    stand$.next({ unbeantwortete_aussagen: 12 });
    for (const pfad of ['/mitschreiben/fund', '/fangkorb', '/contributions']) {
      TestBed.resetTestingModule();
      const el = bauen(pfad);
      const gesucht = el.querySelector<HTMLAnchorElement>('[data-testid="richtung-gesucht"]')!;
      expect(gesucht.getAttribute('href')).withContext(pfad).toBe('/hier-fehlt-eine-antwort');
      expect(gesucht.closest('ol')).toBeNull();
      expect(gesucht.getAttribute('aria-current')).toBeNull();
      expect(gesucht.querySelector('.zaehler')!.textContent).toBe('12');
      expect(gesucht.querySelector('.visually-hidden')!.textContent).toBe(': Hier fehlt eine Antwort, 12 offen');
    }
  });

  it('auf „Hier fehlt eine Antwort“ steht dieselbe Zeile, „Gesucht“ ist aktiv und kein Schritt', () => {
    stand$.next({ unbeantwortete_aussagen: 50, unbeantwortete_aussagen_mehr: true });
    const el = bauen('/hier-fehlt-eine-antwort?thema=klima');
    const gesucht = el.querySelector('[data-testid="richtung-gesucht"]')!;
    expect(gesucht.getAttribute('aria-current')).toBe('page');
    expect(gesucht.querySelector('.zaehler')!.textContent).toBe('50+');
    expect(el.querySelector('[aria-current="step"]')).toBeNull();
    expect(Array.from(el.querySelectorAll('li .visually-hidden')).map((e) => e.textContent)).toEqual(['', '', '']);
    expect(el.querySelector('[data-testid="richtung-ablegen"]')!.getAttribute('href')).toBe('/einwerfen');
  });

  it('fragt auf Satz die Liste nur ohne Besuchsstand, auf Fund nie', () => {
    bauen('/fangkorb');
    expect(liste).toHaveBeenCalledTimes(1);
    TestBed.resetTestingModule();
    bauen('/mitschreiben/fund');
    expect(liste).toHaveBeenCalledTimes(1);
    TestBed.resetTestingModule();
    stand$.next({ unbeantwortete_aussagen: 3 });
    bauen('/fangkorb');
    expect(liste).toHaveBeenCalledTimes(1);
  });

  it('die zuletzt geladene Liste geht dem Besuch vor (frisch beantwortet)', () => {
    stand$.next({ unbeantwortete_aussagen: 12 });
    offene$.next(11);
    expect(bauen('/hier-fehlt-eine-antwort').querySelector('.zaehler')!.textContent).toBe('11');
  });

  it('ohne offene Aussagen keine Zahl', () => {
    stand$.next({ unbeantwortete_aussagen: 0 });
    expect(bauen('/fangkorb').querySelector('.zaehler')).toBeNull();
  });

  it('drei antippbare Schritte; der aktuelle trägt aria-current="step" und den Zustand als Text', () => {
    const el = bauen('/fangkorb');
    const schritte = Array.from(el.querySelectorAll('li'));
    expect(schritte.map((s) => s.querySelector('.wort')!.textContent)).toEqual(['Fund', 'Satz', 'Antwort']);
    expect(schritte.map((s) => s.querySelector('a')!.getAttribute('href'))).toEqual(['/mitschreiben/fund', '/fangkorb', '/contributions']);
    expect(schritte.map((s) => s.querySelector('a')!.getAttribute('aria-current'))).toEqual([null, 'step', null]);
    expect(schritte.map((s) => s.querySelector('.visually-hidden')!.textContent)).toEqual([': erledigt', ': jetzt', ': noch offen']);
    expect(el.querySelector('nav')!.getAttribute('aria-label')).toBe('So entsteht eine Antwort');
    expect(Array.from(el.querySelectorAll('.kreis img')).map((b) => b.getAttribute('src'))).toEqual(
      ['fund', 'satz', 'antwort', 'gesucht'].map((n) => `perlen/${n}.svg`),
    );
    // Zeichen sind stumm: Wort und Zustand stehen als Text daneben
    expect(Array.from(el.querySelectorAll('.kreis')).every((k) => k.getAttribute('aria-hidden') === 'true')).toBeTrue();
  });

  it('der Schritt folgt der Seite: Fund, Schreibseite = Satz, Antwort', () => {
    const aktuell = (el: HTMLElement) => el.querySelector('[aria-current="step"] .wort')?.textContent;
    expect(aktuell(bauen('/mitschreiben/fund'))).toBe('Fund');
    TestBed.resetTestingModule();
    expect(aktuell(bauen('/destillieren/abc'))).toBe('Satz');
    TestBed.resetTestingModule();
    expect(aktuell(bauen('/contributions'))).toBe('Antwort');
  });

  it('keine Reihe auf Start, Üben und Fortschritt', () => {
    for (const pfad of ['/search', '/haeppchen', '/fortschritt']) {
      TestBed.resetTestingModule();
      expect(bauen(pfad).textContent?.trim()).withContext(pfad).toBe('');
    }
  });

  it('Auf Fund steht keine Ablegen-Pille (der Hauptknopf der Seite reicht)', () => {
    const el = bauen('/mitschreiben/fund');
    expect(el.querySelector('[data-testid="richtung-ablegen"]')).toBeNull();
    expect(el.querySelector('[data-testid="richtung-bildzeile"]')).not.toBeNull();
  });

  it('Ablegen steht auf Satz und Antwort und führt zu /einwerfen', () => {
    for (const pfad of ['/fangkorb', '/destillieren/abc', '/contributions']) {
      TestBed.resetTestingModule();
      const knopf = bauen(pfad).querySelector<HTMLAnchorElement>('[data-testid="richtung-ablegen"]')!;
      expect(knopf).withContext(pfad).not.toBeNull();
      expect(knopf.getAttribute('href')).withContext(pfad).toMatch(/^\/einwerfen/);
      expect(knopf.getAttribute('aria-label')).toBe('Fundstück ablegen');
      expect(knopf.getAttribute('data-rundgang')).toBe('einwerfen');
    }
  });

  it('Am Handy (mitAblegen aus) steht kein Ablegen neben der Reihe; das trägt die untere Leiste', () => {
    TestBed.configureTestingModule({
      imports: [RichtungKopfComponent],
      providers: [provideRouter([]), { provide: UsageTrackingService, useValue: { besuchStand$: stand$ } }, { provide: AuthService, useValue: { userInfo$: of({ isAuthenticated: true, userId: 'p-1' }) } }, { provide: StatementService, useValue: { offeneAussagen$: offene$, unbeantworteteAussagen: liste } }, { provide: FunktionenService, useValue: { an: () => schalter.asReadonly() } }],
    });
    const f = TestBed.createComponent(RichtungKopfComponent);
    f.componentRef.setInput('pfad', '/contributions');
    f.componentRef.setInput('mitAblegen', false);
    f.detectChanges();
    expect((f.nativeElement as HTMLElement).querySelector('[data-testid="richtung-ablegen"]')).toBeNull();
  });

  it('Ablegen vom Satz aus führt danach zurück in den Fangkorb (von=fangkorb)', () => {
    const el = bauen('/fangkorb');
    expect(el.querySelector('[data-testid="richtung-ablegen"]')!.getAttribute('href')).toBe('/einwerfen?von=fangkorb');
  });

  it('Zeigt die Seite ihren eigenen Ablegen-Knopf (Satz, Liste), entfällt die Pille', () => {
    const el = bauen('/fangkorb', (r) => r.ablegenKnopfDa.set(true));
    expect(el.querySelector('[data-testid="richtung-ablegen"]')).toBeNull();
    expect(el.querySelector('[data-testid="richtung-bildzeile"]')).not.toBeNull();
  });

  it('kein Ablegen ohne Reihe', () => {
    expect(bauen('/search').querySelector('[data-testid="richtung-ablegen"]')).toBeNull();
  });

  it('nichts ohne Schalter', () => {
    schalter.set(false);
    expect(bauen('/fangkorb').textContent?.trim()).toBe('');
  });
});
