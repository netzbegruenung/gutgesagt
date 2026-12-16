import { TestBed, fakeAsync, tick } from '@angular/core/testing';
import { signal } from '@angular/core';
import { ActivatedRouteSnapshot, RouterStateSnapshot } from '@angular/router';
import { Observable, Subject } from 'rxjs';

import { PublicGuard } from '../auth/public.guard';
import { routes } from '../app.routes';
import { FUNKTIONEN_FRISCH_WARTEN_MS, FunktionenService } from '../services/funktionen.service';
import { startGuard } from './start.guard';

describe('startGuard (/search)', () => {
  let nebenherPruefen: jasmine.Spy;
  let stand: Subject<boolean | null>;

  function betreten(an: boolean): boolean[] {
    nebenherPruefen = jasmine.createSpy('nebenherPruefen');
    stand = new Subject();
    TestBed.configureTestingModule({
      providers: [
        { provide: PublicGuard, useValue: { nebenherPruefen } },
        { provide: FunktionenService, useValue: { an: () => signal(an), stand$: () => stand } },
      ],
    });
    const ergebnis = TestBed.runInInjectionContext(() => startGuard({} as ActivatedRouteSnapshot, {} as RouterStateSnapshot));
    const durch: boolean[] = [];
    if (ergebnis === true) {
      durch.push(true);
    } else {
      (ergebnis as Observable<boolean>).subscribe((d) => durch.push(d));
    }
    return durch;
  }

  it('hängt an der Startseite', () => {
    expect(routes.find((route) => route.path === 'search')!.canActivate).toEqual([startGuard]);
  });

  it('steht der Schalter fest, geht es sofort weiter; die Sitzung wird nebenher geprüft', () => {
    expect(betreten(true)).toEqual([true]);
    expect(nebenherPruefen).toHaveBeenCalledTimes(1);
  });

  for (const antwort of [true, false, null]) {
    it(`wartet beim ersten Öffnen auf den Schalterstand und lässt immer durch (${antwort})`, () => {
      const durch = betreten(false);
      expect(durch).toEqual([]);
      stand.next(antwort);
      expect(durch).toEqual([true]);
    });
  }

  it('wartet nicht ewig', fakeAsync(() => {
    const durch = betreten(false);
    tick(FUNKTIONEN_FRISCH_WARTEN_MS);
    expect(durch).toEqual([true]);
  }));
});
