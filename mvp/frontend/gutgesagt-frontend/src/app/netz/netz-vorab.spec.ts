import { TestBed } from '@angular/core/testing';
import { ActivatedRouteSnapshot, Router, RouterStateSnapshot, convertToParamMap } from '@angular/router';
import { Observable, Subject, firstValueFrom, of } from 'rxjs';

import { BeitragAnsicht, ContentService } from '../services/content.service';
import { AussageNetz, NachbarnService } from './netz';
import { netzVorab } from './netz-vorab';

describe('netzVorab', () => {
  let nachbarn: jasmine.SpyObj<NachbarnService>;
  let content: jasmine.SpyObj<ContentService>;
  let url: string;

  beforeEach(() => {
    nachbarn = jasmine.createSpyObj('NachbarnService', ['vorab']);
    content = jasmine.createSpyObj('ContentService', ['beitragLaden']);
    url = '/aussage/a-1';
    TestBed.configureTestingModule({
      providers: [
        { provide: Router, useValue: { get url() { return url; } } },
        { provide: NachbarnService, useValue: nachbarn },
        { provide: ContentService, useValue: content },
      ],
    });
  });

  function aufloesen(pfad: string, id: string): Observable<boolean> {
    const route = { paramMap: convertToParamMap({ id }), routeConfig: { path: pfad } } as unknown as ActivatedRouteSnapshot;
    return TestBed.runInInjectionContext(() => netzVorab(route, {} as RouterStateSnapshot)) as Observable<boolean>;
  }

  it('wartet beim Einstieg von einer anderen Seite nicht', async () => {
    url = '/result?searchQuery=x';
    expect(await firstValueFrom(aufloesen('beitrag/:id', 'b-1'))).toBeTrue();
    expect(nachbarn.vorab).not.toHaveBeenCalled();
    expect(content.beitragLaden).not.toHaveBeenCalled();
  });

  it('holt fuer einen Beitrag Beitrag und Nachbarn gleichzeitig', async () => {
    const netz = new Subject<null>();
    const beitrag = new Subject<BeitragAnsicht>();
    nachbarn.vorab.and.returnValue(netz);
    content.beitragLaden.and.returnValue(beitrag);
    let fertig = false;
    aufloesen('beitrag/:id', 'b-1').subscribe(() => (fertig = true));

    expect(nachbarn.vorab).toHaveBeenCalledWith({ id: 'b-1', art: 'beitrag' });
    expect(content.beitragLaden).toHaveBeenCalledWith('b-1');
    netz.next(null);
    netz.complete();
    expect(fertig).toBeFalse();
    beitrag.next({} as BeitragAnsicht);
    beitrag.complete();
    expect(fertig).toBeTrue();
  });

  it('holt fuer eine Aussage ihr Netz und danach ihre beste Antwort', async () => {
    nachbarn.vorab.and.returnValue(of({ antworten: [{ id: 'b-7' }] } as unknown as AussageNetz));
    content.beitragLaden.and.returnValue(of({} as BeitragAnsicht));

    expect(await firstValueFrom(aufloesen('aussage/:id', 'a-2'))).toBeTrue();
    expect(nachbarn.vorab).toHaveBeenCalledWith({ id: 'a-2', art: 'aussage' });
    expect(content.beitragLaden).toHaveBeenCalledWith('b-7');
  });

  it('haelt bei einem Fehler nichts auf (die Seite fragt dann selbst)', async () => {
    nachbarn.vorab.and.returnValue(of(null));
    content.beitragLaden.and.returnValue(new Observable((s) => s.error(new Error('weg'))));

    expect(await firstValueFrom(aufloesen('beitrag/:id', 'b-1'))).toBeTrue();
  });
});
