import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { NoopAnimationsModule } from '@angular/platform-browser/animations';
import { of, throwError } from 'rxjs';

import { BraunbrockenWegeComponent } from './braunbrocken-wege.component';
import { BRAUN_TEXTE } from './braunbrocken';
import { Einwurf, EinwurfService, Wege } from '../services/einwurf.service';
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
    service = jasmine.createSpyObj('EinwurfService', ['wegeLaden', 'wegWaehlen', 'zuAussage']);
    service.wegeLaden.and.returnValue(wege ? of(wege) : throwError(() => new Error('weg')));
    service.wegWaehlen.and.returnValue(of(FUND));
    service.zuAussage.and.returnValue(of({ ...FUND, aussage_ids: ['s'] }));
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
    expect(service.wegWaehlen).toHaveBeenCalledWith('b', 'uebertoenen');
    expect(el().querySelector('.wege-tipp')!.textContent).toContain(BRAUN_TEXTE.uebertoenenTipp);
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
    expect(service.wegWaehlen).toHaveBeenCalledWith('b', 'melden');
  });

  it('Melden und Anzeigen: „keine Rechtsberatung“ und keine Wertung', async () => {
    await erstellen({ empfehlung: { weg: 'anzeigen', grund: 'x', quelle: 'regel' }, antworten: [] });
    klicken('.wege-gross');
    expect(el().querySelector('[data-testid="keine-rechtsberatung"]')!.textContent).toContain('keine Rechtsberatung');
    expect(el().textContent!.toLowerCase()).not.toContain('strafbar');
  });

  it('Antworten: Feld leer mit der Frage, eigene Worte mit den Themen angefragt, dann der Hinweis auf die Prüfzeit', async () => {
    await erstellen({ empfehlung: { weg: 'antworten', grund: 'x', quelle: 'regel' }, antworten: [] });
    klicken('.wege-gross');
    const feld = el().querySelector<HTMLTextAreaElement>('#wege-aussage')!;
    expect(feld.value).toBe('');
    expect(el().textContent).toContain(BRAUN_TEXTE.aussageFrage);
    expect(service.wegWaehlen).not.toHaveBeenCalled();
    feld.value = 'Wärmepumpen sollen im Altbau nichts taugen.';
    feld.dispatchEvent(new Event('input'));
    klicken('.wege-gross');
    expect(service.zuAussage).toHaveBeenCalledWith('b', 'Wärmepumpen sollen im Altbau nichts taugen.', ['energie-heizen']);
    expect(el().querySelector('.wege-fertig')!.textContent).toContain(BRAUN_TEXTE.aussageFertig);
  });

  it('Antworten: lehnt der Server das Zitat ab (422), steht sein Grund unter dem Feld', async () => {
    await erstellen({ empfehlung: { weg: 'antworten', grund: 'x', quelle: 'regel' }, antworten: [] });
    service.zuAussage.and.returnValue(throwError(() => ({ status: 422, error: { detail: 'In deinen Worten, bitte.' } })));
    klicken('.wege-gross');
    const feld = el().querySelector<HTMLTextAreaElement>('#wege-aussage')!;
    feld.value = FUND.content!;
    feld.dispatchEvent(new Event('input'));
    klicken('.wege-gross');
    expect(el().querySelector('#wege-fehler')!.textContent).toContain('In deinen Worten, bitte.');
    expect(el().querySelector('.wege-fertig')).toBeNull();
  });
});
