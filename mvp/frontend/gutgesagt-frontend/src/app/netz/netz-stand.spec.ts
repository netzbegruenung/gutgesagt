import { TestBed } from '@angular/core/testing';
import { Event, NavigationCancel, NavigationEnd, NavigationStart, Router, Scroll, provideRouter } from '@angular/router';
import { Subject } from 'rxjs';

import { NetzStandService, STAND_FRISCH_MS, netzAdresse } from './netz-stand';

describe('NetzStandService', () => {
  let stand: NetzStandService;
  let netz: HTMLElement;

  beforeEach(() => {
    TestBed.configureTestingModule({ providers: [provideRouter([])] });
    stand = TestBed.inject(NetzStandService);
    netz = document.createElement('app-netz');
    document.body.appendChild(netz);
  });

  afterEach(() => netz.remove());

  it('erkennt die Adressen der Seiten mit Netz', () => {
    expect(netzAdresse('/aussage/a-1')).toEqual({ art: 'aussage', id: 'a-1' });
    expect(netzAdresse('/beitrag/b%2D1?x=1')).toEqual({ art: 'beitrag', id: 'b-1' });
    expect(netzAdresse('/result?searchQuery=x')).toBeNull();
    expect(netzAdresse('/beitrag/b-1/mehr')).toBeNull();
  });

  it('haelt das Netz an seiner Stelle, bis der Router fertig gerollt hat', () => {
    spyOn(netz, 'getBoundingClientRect').and.returnValues(
      { top: 300 } as DOMRect,
      { top: 900 } as DOMRect,
      { top: 500 } as DOMRect,
    );
    const rollen = spyOn(window, 'scrollTo') as jasmine.Spy;
    stand.halten(netz);

    stand.ausrichten();
    expect(rollen).toHaveBeenCalledWith(jasmine.objectContaining({ top: window.scrollY + 600 }));
    // Noch einmal (die Hoehe darueber aendert sich weiter), dann zum letzten Mal
    stand.ausrichten(true);
    expect(rollen).toHaveBeenCalledWith(jasmine.objectContaining({ top: window.scrollY + 200 }));
    rollen.calls.reset();
    stand.ausrichten();
    expect(rollen).not.toHaveBeenCalled();
  });

  it('haelt unter dem Netz Platz frei, wenn der neue Inhalt zu niedrig zum Rollen ist', () => {
    const luft = document.createElement('div');
    document.body.appendChild(luft);
    stand.luft = luft;
    spyOn(netz, 'getBoundingClientRect').and.returnValues({ top: 300 } as DOMRect, { top: 300 + 5000 } as DOMRect);
    spyOn(window, 'scrollTo');
    stand.halten(netz);

    stand.ausrichten(true);

    expect(parseFloat(luft.style.height)).toBeGreaterThan(0);
    luft.remove();
  });

  it('wartet nicht ewig auf das Netz', () => {
    const rollen = spyOn(window, 'scrollTo') as jasmine.Spy;
    spyOn(netz, 'getBoundingClientRect').and.returnValue({ top: 300 } as DOMRect);
    stand.halten(netz);
    netz.remove();
    stand.ausrichten();
    expect(rollen).not.toHaveBeenCalled();

    jasmine.clock().install();
    jasmine.clock().mockDate(new Date(Date.now() + STAND_FRISCH_MS + 1));
    try {
      document.body.appendChild(netz);
      stand.ausrichten();
      expect(rollen).not.toHaveBeenCalled();
    } finally {
      jasmine.clock().uninstall();
    }
  });

  it('nimmt auf, was die Seite zeigt, und leert es', () => {
    const inhalt = {
      zentrum: { id: 'a-1', art: 'aussage', text: 'Satz' },
      nachbarn: [],
      paare: [],
      ranken: false,
      zumKopf: () => undefined,
    };
    stand.zeigen(inhalt);
    expect(stand.inhalt()).toBe(inhalt);
    stand.leeren();
    expect(stand.inhalt()).toBeNull();
  });
});

describe('NetzStandService am Router', () => {
  let ereignisse: Subject<Event>;
  let url: string;
  let stand: NetzStandService;
  let netz: HTMLElement;

  beforeEach(() => {
    ereignisse = new Subject<Event>();
    url = '/aussage/a-1';
    TestBed.configureTestingModule({
      providers: [{ provide: Router, useValue: { events: ereignisse, get url() { return url; } } }],
    });
    stand = TestBed.inject(NetzStandService);
    netz = document.createElement('app-netz');
    document.body.appendChild(netz);
  });

  afterEach(() => netz.remove());

  const mikro = () => new Promise<void>((fertig) => queueMicrotask(fertig));

  it('meldet einen Wechsel nur zwischen Seiten mit Netz, bis die Navigation endet oder abbricht', () => {
    ereignisse.next(new NavigationStart(1, '/beitrag/b-2', 'imperative'));
    expect(stand.wechselt()).toBeTrue();
    ereignisse.next(new NavigationCancel(1, '/beitrag/b-2', ''));
    expect(stand.wechselt()).toBeFalse();

    ereignisse.next(new NavigationStart(2, '/result?searchQuery=x', 'imperative'));
    expect(stand.wechselt()).toBeFalse();
  });

  it('rueckt bei Zurueck/Vor sofort um und haelt das Netz, bei einem Klick nicht (das macht der Knoten)', () => {
    const ruecken = jasmine.createSpy('vorruecken');
    stand.vorruecken.subscribe(ruecken);

    ereignisse.next(new NavigationStart(1, '/beitrag/b-2', 'imperative'));
    expect(ruecken).not.toHaveBeenCalled();

    ereignisse.next(new NavigationStart(2, '/beitrag/b-2', 'popstate'));
    expect(ruecken).toHaveBeenCalledWith({ id: 'b-2', fokus: false });
  });

  it('stellt bei Zurueck/Vor die gemerkte Rollposition wieder her', async () => {
    const rollen = spyOn(window, 'scrollTo') as jasmine.Spy;
    ereignisse.next(new NavigationStart(1, '/beitrag/b-2', 'popstate'));
    ereignisse.next(new Scroll(new NavigationEnd(1, '/beitrag/b-2', '/beitrag/b-2'), [0, 640], null));
    await mikro();
    expect(rollen).toHaveBeenCalledWith(jasmine.objectContaining({ top: 640 }));
  });

  it('richtet nach einem Klick im Netz das Netz an seiner alten Stelle aus, statt nach oben zu rollen', async () => {
    spyOn(netz, 'getBoundingClientRect').and.returnValues({ top: 300 } as DOMRect, { top: 700 } as DOMRect);
    const rollen = spyOn(window, 'scrollTo') as jasmine.Spy;
    stand.halten(netz);
    ereignisse.next(new NavigationStart(1, '/beitrag/b-2', 'imperative'));
    ereignisse.next(new Scroll(new NavigationEnd(1, '/beitrag/b-2', '/beitrag/b-2'), null, null));
    await mikro();
    expect(rollen).toHaveBeenCalledWith(jasmine.objectContaining({ top: window.scrollY + 400 }));
  });
});
