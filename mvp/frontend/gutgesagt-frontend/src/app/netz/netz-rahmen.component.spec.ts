import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';

import { NachbarnService } from './netz';
import { NetzRahmenComponent } from './netz-rahmen.component';
import { NetzStandService } from './netz-stand';

describe('NetzRahmenComponent', () => {
  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [NetzRahmenComponent],
      providers: [provideRouter([]), { provide: NachbarnService, useValue: jasmine.createSpyObj('NachbarnService', ['vorladen']) }],
    }).compileComponents();
  });

  it('zeichnet unter der Seite das Netz, das die Seite ablegt, und dasselbe bei einem neuen Inhalt', () => {
    const fixture = TestBed.createComponent(NetzRahmenComponent);
    const stand = TestBed.inject(NetzStandService);
    fixture.detectChanges();
    const el = fixture.nativeElement as HTMLElement;
    expect(el.querySelector('app-netz')).toBeNull();

    const zumKopf = jasmine.createSpy('zumKopf');
    stand.zeigen({
      zentrum: { id: 'a-1', art: 'aussage', text: 'Satz' },
      nachbarn: [{ id: 'b-1', art: 'commentary', text: 'Antwort', kante: 'antwort' }],
      paare: [],
      ranken: false,
      zumKopf,
    });
    fixture.detectChanges();
    const netz = el.querySelector('app-netz');
    expect(netz).not.toBeNull();
    expect(el.querySelector('.seite + .netz-spalte app-netz')).toBe(netz);

    stand.zeigen({
      zentrum: { id: 'b-1', art: 'commentary', text: 'Antwort' },
      nachbarn: [{ id: 'a-1', art: 'aussage', text: 'Satz', kante: 'antwort' }],
      paare: [],
      ranken: false,
      zumKopf,
    });
    fixture.detectChanges();
    // Kein Neuaufbau: dasselbe Element
    expect(el.querySelector('app-netz')).toBe(netz);
  });

  it('nimmt waehrend eines Wechsels den alten Inhalt zurueck (aria-busy)', () => {
    const fixture = TestBed.createComponent(NetzRahmenComponent);
    const stand = TestBed.inject(NetzStandService);
    stand.wechselt.set(true);
    fixture.detectChanges();
    const seite = (fixture.nativeElement as HTMLElement).querySelector('.seite')!;
    expect(seite.classList).toContain('wechselt');
    expect(seite.getAttribute('aria-busy')).toBe('true');
    stand.wechselt.set(false);
  });

  it('vergisst das Netz, wenn man die Seiten mit Netz verlaesst', () => {
    const fixture = TestBed.createComponent(NetzRahmenComponent);
    const stand = TestBed.inject(NetzStandService);
    stand.zeigen({
      zentrum: { id: 'a-1', art: 'aussage', text: 'Satz' },
      nachbarn: [],
      paare: [],
      ranken: false,
      zumKopf: () => undefined,
    });
    fixture.detectChanges();
    fixture.destroy();
    expect(stand.inhalt()).toBeNull();
    expect(stand.luft).toBeNull();
  });
});
