import { ComponentFixture, TestBed } from '@angular/core/testing';
import { Router, provideRouter } from '@angular/router';
import { NoopAnimationsModule } from '@angular/platform-browser/animations';
import { Subject, of, throwError } from 'rxjs';

import { BraunbrockenWegeComponent } from './braunbrocken-wege.component';
import { BRAUN_TEXTE } from './braunbrocken';
import { Einwurf, EinwurfService, Wege } from '../services/einwurf.service';
import { Art9EinwilligungZustand } from '../services/art9-einwilligung-zustand';
import { LoggingService } from '../services/logging.service';

const FUND: Einwurf = {
  id: 'b',
  content: 'Wärmepumpen gehen im Altbau nicht.',
  url: 'https://www.facebook.com/x/posts/1',
  image_url: null,
  submitted_by: null,
  source_channel: 'web',
  status: 'open',
  created_at: '2026-12-17T10:00:00Z',
  art: 'braun',
  themen: [{ schluessel: 'energie-heizen', name: 'Energie und Heizen' }],
};

const ANTWORTEN = [1, 2, 3].map((i) => ({ id: `a${i}`, content_type: 'commentary', title: `Antwort ${i}`, text: `Text ${i}` }));

describe('BraunbrockenWegeComponent', () => {
  let fixture: ComponentFixture<BraunbrockenWegeComponent>;
  let service: jasmine.SpyObj<EinwurfService>;

  async function erstellen(wege: Wege | null): Promise<void> {
    service = jasmine.createSpyObj('EinwurfService', ['wegeLaden', 'wegWaehlen']);
    service.wegeLaden.and.returnValue(wege ? of(wege) : throwError(() => new Error('weg')));
    service.wegWaehlen.and.returnValue(of(FUND));
    await TestBed.configureTestingModule({
      imports: [BraunbrockenWegeComponent, NoopAnimationsModule],
      providers: [
        provideRouter([]),
        { provide: EinwurfService, useValue: service },
        { provide: LoggingService, useValue: jasmine.createSpyObj('LoggingService', ['warn', 'error', 'debug']) },
      ],
    }).compileComponents();
    fixture = TestBed.createComponent(BraunbrockenWegeComponent);
    fixture.componentRef.setInput('einwurf', FUND);
    fixture.detectChanges();
  }

  const el = (): HTMLElement => fixture.nativeElement;
  const klicken = (auswahl: string): void => {
    el().querySelector<HTMLElement>(auswahl)!.click();
    fixture.detectChanges();
  };

  it('ein großer Knopf für die Empfehlung, Grund mit „Vorschlag“, die anderen vier zugeklappt', async () => {
    await erstellen({ empfehlung: { weg: 'uebertoenen', grund: 'Dazu gibt es schon gute Antworten.', quelle: 'regel' }, antworten: ANTWORTEN });
    expect(el().querySelectorAll('.wege-gross').length).toBe(1);
    expect(el().querySelector('.wege-gross')!.textContent).toContain('Übertönen');
    expect(el().querySelector('.wege-grund')!.textContent).toContain('Vorschlag');
    expect(el().querySelector<HTMLDetailsElement>('.wege-andere')!.open).toBeFalse();
    expect(el().querySelectorAll('.wege-zeile').length).toBe(4);
  });

  it('Übertönen: Kurz-Tipp, drei Antworten, nur die erste mit gefülltem Kopieren; der Weg wird gespeichert', async () => {
    await erstellen({ empfehlung: { weg: 'uebertoenen', grund: 'x', quelle: 'regel' }, antworten: ANTWORTEN });
    klicken('.wege-gross');
    expect(service.wegWaehlen).toHaveBeenCalledWith('b', 'uebertoenen', true);
    expect(el().querySelector('.wege-tipp')!.textContent).toContain(BRAUN_TEXTE.uebertoenenTipp);
    expect(el().querySelector('.wege-tipp')!.textContent).toContain(BRAUN_TEXTE.uebertoenenLiken);
    expect(el().querySelectorAll('.wege-akarte').length).toBe(3);
    expect(el().querySelectorAll('.wege-kopieren--haupt').length).toBe(1);
    expect(el().querySelector('.wege-akarte .wege-kopieren--haupt')).toBeTruthy();
  });

  it('ohne Empfehlung (Server weg) stehen alle fünf als Zeilen aufgeklappt', async () => {
    await erstellen(null);
    expect(el().querySelector('.wege-gross')).toBeNull();
    expect(el().querySelector<HTMLDetailsElement>('.wege-andere')!.open).toBeTrue();
    expect(el().querySelectorAll('.wege-zeile').length).toBe(5);
  });

  it('Melden: Screenshot-Tipp, Facebook zuerst, Online-Wache, HateAid; „Gut gesagt schickt nichts weiter“', async () => {
    await erstellen({ empfehlung: { weg: 'melden', grund: 'x', quelle: 'regel' }, antworten: [] });
    klicken('.wege-gross');
    const links = Array.from(el().querySelectorAll<HTMLAnchorElement>('.wege-raus a'));
    expect(links.map((a) => a.textContent!.replace(/\s+/g, ' ').trim().split('↗')[0].trim())).toEqual([
      '🚩 Bei Facebook melden',
      '⚖️ Online-Wache',
      '⚖️ HateAid',
    ]);
    expect(links.every((a) => a.target === '_blank' && a.rel.includes('noopener'))).toBeTrue();
    expect(el().textContent).toContain(BRAUN_TEXTE.nichtsWeiter);
    expect(service.wegWaehlen).toHaveBeenCalledWith('b', 'melden', true);
  });

  it('Melden und Anzeigen: „keine Rechtsberatung“ und keine Wertung', async () => {
    await erstellen({ empfehlung: { weg: 'anzeigen', grund: 'x', quelle: 'regel' }, antworten: [] });
    klicken('.wege-gross');
    expect(el().querySelector('[data-testid="keine-rechtsberatung"]')!.textContent).toContain('keine Rechtsberatung');
    expect(el().textContent!.toLowerCase()).not.toContain('strafbar');
  });

  it('Antworten: zählt den Weg und öffnet das Beitragsformular mit den Themen, ohne das Zitat', async () => {
    await erstellen({ empfehlung: { weg: 'antworten', grund: 'x', quelle: 'regel' }, antworten: [] });
    const router = TestBed.inject(Router);
    const navigate = spyOn(router, 'navigate').and.resolveTo(true);
    klicken('.wege-gross');
    expect(service.wegWaehlen).toHaveBeenCalledWith('b', 'antworten', true);
    expect(navigate).toHaveBeenCalledWith(['/workflow/add-commentary'], {
      queryParams: { von: 'braunbrocken', themen: 'energie-heizen' },
    });
    expect(JSON.stringify(navigate.calls.mostRecent().args)).not.toContain('Wärmepumpen');
    expect(el().querySelector('textarea')).toBeNull();
  });

  it('Antworten: navigiert erst, wenn der Weg gezählt ist, und auch, wenn das Zählen scheitert', async () => {
    await erstellen({ empfehlung: { weg: 'antworten', grund: 'x', quelle: 'regel' }, antworten: [] });
    const router = TestBed.inject(Router);
    const navigate = spyOn(router, 'navigate').and.resolveTo(true);
    service.wegWaehlen.and.returnValue(throwError(() => ({ status: 500 })));
    klicken('.wege-gross');
    expect(navigate).toHaveBeenCalledTimes(1);
    expect(el().querySelector('#wege-fehler')).toBeNull();
  });

  describe('Schutz (#1148)', () => {
    const MELDEN: Wege = { empfehlung: { weg: 'melden', grund: 'x', quelle: 'regel' }, antworten: [] };
    const zeile = (name: string): HTMLElement =>
      Array.from(el().querySelectorAll<HTMLElement>('.wege-zeile')).find((z) => z.textContent!.includes(name))!;

    it('nur der erste Tipp je Ansicht zählt; ein neuer Fund zählt wieder', async () => {
      await erstellen(MELDEN);
      klicken('.wege-gross');
      klicken('.wege-leise-knopf');
      klicken('.wege-gross');
      expect(service.wegWaehlen).toHaveBeenCalledTimes(1);

      fixture.componentRef.setInput('einwurf', { ...FUND, id: 'c' });
      fixture.detectChanges();
      klicken('.wege-gross');
      expect(service.wegWaehlen.calls.mostRecent().args).toEqual(['c', 'melden', true]);
    });

    it('Ignorieren nach einem anderen Weg geht an den Server, ohne zu zählen', async () => {
      await erstellen(MELDEN);
      klicken('.wege-gross');
      klicken('.wege-leise-knopf');
      zeile('Ignorieren').click();
      fixture.detectChanges();
      expect(service.wegWaehlen.calls.mostRecent().args).toEqual(['b', 'ignorieren', false]);
      expect(el().textContent).toContain(BRAUN_TEXTE.ignoriert);
    });

    it('fehlt die Einwilligung erst laut Server, steht der Hinweis am Mist', async () => {
      await erstellen(null);
      expect(el().querySelector('[data-testid="einwilligung-hinweis"]')).toBeNull();
      TestBed.inject(Art9EinwilligungZustand).setzen('fehlt');
      fixture.detectChanges();
      zeile('Ignorieren').click();
      fixture.detectChanges();
      expect(el().querySelector('[data-testid="einwilligung-hinweis"]')).toBeTruthy();
      expect(service.wegWaehlen).not.toHaveBeenCalled();
    });

    it('Verlassen der Seite bricht das laufende Zählen nicht ab', async () => {
      await erstellen(MELDEN);
      const antwort = new Subject<Einwurf>();
      service.wegWaehlen.and.returnValue(antwort);
      klicken('.wege-gross');
      fixture.destroy();
      expect(antwort.observed).toBeTrue();
    });

    it('eine späte Antwort erledigt nicht den nächsten Fund', async () => {
      await erstellen(MELDEN);
      const antwort = new Subject<Einwurf>();
      service.wegWaehlen.and.returnValue(antwort);
      const gewaehlt = jasmine.createSpy('gewaehlt');
      fixture.componentInstance.gewaehlt.subscribe(gewaehlt);
      klicken('.wege-gross');
      fixture.componentRef.setInput('einwurf', { ...FUND, id: 'c' });
      fixture.detectChanges();
      antwort.next(FUND);
      expect(gewaehlt).not.toHaveBeenCalled();
    });

    it('scheitert das Zählen, zählt der nächste Tipp', async () => {
      await erstellen(MELDEN);
      service.wegWaehlen.and.returnValue(throwError(() => ({ status: 500 })));
      klicken('.wege-gross');
      klicken('.wege-leise-knopf');
      klicken('.wege-gross');
      expect(service.wegWaehlen.calls.allArgs()).toEqual([['b', 'melden', true], ['b', 'melden', true]]);
    });

    it('Ignorieren über der Grenze (429): in ein paar Minuten, nicht „gleich“, und keine Bestätigung', async () => {
      await erstellen(MELDEN);
      service.wegWaehlen.and.returnValue(throwError(() => ({ status: 429 })));
      zeile('Ignorieren').click();
      fixture.detectChanges();
      expect(el().querySelector('#wege-fehler')!.textContent).toBe(
        'Das waren gerade viele. Versuch es in ein paar Minuten noch einmal.',
      );
      expect(el().textContent).not.toContain(BRAUN_TEXTE.ignoriert);
    });

    it('Ignorieren scheitert sonst (500): der allgemeine Fehlertext', async () => {
      await erstellen(MELDEN);
      service.wegWaehlen.and.returnValue(throwError(() => ({ status: 500 })));
      zeile('Ignorieren').click();
      fixture.detectChanges();
      expect(el().querySelector('#wege-fehler')!.textContent).toContain(BRAUN_TEXTE.fehler);
      expect(el().textContent).not.toContain(BRAUN_TEXTE.ignoriert);
    });

    it('ohne Einwilligung keine Anfrage: alle fünf Wege ohne Empfehlung, keine falsche Auskunft', async () => {
      await erstellen(MELDEN);
      service.wegeLaden.calls.reset();
      TestBed.inject(Art9EinwilligungZustand).setzen('fehlt');
      fixture.componentRef.setInput('einwurf', { ...FUND, id: 'c' });
      fixture.detectChanges();
      expect(service.wegeLaden).not.toHaveBeenCalled();
      expect(el().querySelectorAll('.wege-zeile').length).toBe(5);
      expect(el().querySelector('[data-testid="einwilligung-hinweis"]')).toBeTruthy();

      zeile('Übertönen').click();
      fixture.detectChanges();
      expect(el().textContent).not.toContain(BRAUN_TEXTE.keineAntworten);
    });
  });
});
