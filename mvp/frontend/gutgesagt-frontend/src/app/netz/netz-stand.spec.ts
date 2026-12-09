import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';

import { NetzStandService, STAND_FRISCH_MS } from './netz-stand';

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

  it('gibt ein Bild nur einmal und nur fuer seine Mitte heraus', () => {
    stand.merken({ mitte: 'a-2', punkte: {} });
    expect(stand.nehmen('a-3')).toBeNull();
    stand.merken({ mitte: 'a-2', punkte: {} });
    expect(stand.nehmen('a-2')).not.toBeNull();
    expect(stand.nehmen('a-2')).toBeNull();
  });

  it('meldet einen Sprung im Netz genau einmal', () => {
    expect(stand.sprungNehmen()).toBeFalse();
    stand.halten(netz);
    expect(stand.sprungNehmen()).toBeTrue();
    expect(stand.sprungNehmen()).toBeFalse();
  });

  it('rueckt das Netz nach dem Sprung wieder dorthin, wo es vor dem Klick stand', () => {
    spyOn(netz, 'getBoundingClientRect').and.returnValues({ top: 300 } as DOMRect, { top: 900 } as DOMRect);
    const rollen = spyOn(window, 'scrollTo') as jasmine.Spy;
    stand.halten(netz);

    stand.ausrichten();

    expect(rollen).toHaveBeenCalledWith(jasmine.objectContaining({ top: window.scrollY + 600 }));
    rollen.calls.reset();
    stand.ausrichten();
    expect(rollen).not.toHaveBeenCalled();
  });

  it('wartet, bis das Netz da ist (die Seite laedt noch), aber nicht ewig', () => {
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
});
