import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { FormControl } from '@angular/forms';
import { Subject, of, throwError } from 'rxjs';

import { ThemenWahl } from './themen-wahl';
import { Thema } from '../services/dtos/themenDtos';
import { ThemenService } from '../services/themen.service';
import { FunktionenService } from '../services/funktionen.service';

const KLIMA: Thema = { schluessel: 'klima', name: 'Klima', motiv: 'themen/klima.svg' };

describe('ThemenWahl: Themen einer vorhandenen Aussage', () => {
  let themenService: jasmine.SpyObj<ThemenService>;
  let wahl: ThemenWahl;

  beforeEach(() => {
    themenService = jasmine.createSpyObj('ThemenService', ['liste', 'vonAussage']);
    themenService.liste.and.returnValue(of([KLIMA]));
    themenService.vonAussage.and.returnValue(of([KLIMA]));
    TestBed.configureTestingModule({ providers: [{ provide: ThemenService, useValue: themenService }] });
    wahl = TestBed.runInInjectionContext(() => new ThemenWahl(new FormControl<string[] | null>([])));
  });

  it('laedt die Themen einer gewaehlten, vorhandenen Aussage, einmal je Aussage', () => {
    wahl.anAussageAnpassen({ id: 'a-1', text: 'Wärmepumpen sind zu teuer' });
    wahl.anAussageAnpassen({ id: 'a-1', text: 'Wärmepumpen sind zu teuer' });

    expect(themenService.vonAussage).toHaveBeenCalledOnceWith('a-1');
    expect(wahl.vorhandene).toEqual({ statement_id: 'a-1', themen: [KLIMA] });
  });

  it('hat ohne vorhandene Aussage keine, auch nach dem Wechsel auf eine neue per Text', () => {
    wahl.anAussageAnpassen({ id: 'a-1', text: 'Wärmepumpen sind zu teuer' });
    wahl.anAussageAnpassen({ id: '', text: 'Wärmepumpen sind zu teuer', neuGewaehlt: true });

    expect(wahl.vorhandene).toBeNull();
  });

  it('zeigt die Themen einer vorigen Aussage nicht, wenn deren Antwort zu spaet kommt', () => {
    const langsam = new Subject<Thema[]>();
    themenService.vonAussage.and.returnValues(langsam, of([]));

    wahl.anAussageAnpassen({ id: 'a-1', text: 'Erste' });
    wahl.anAussageAnpassen({ id: 'a-2', text: 'Zweite' });
    langsam.next([KLIMA]);

    expect(wahl.vorhandene).toEqual({ statement_id: 'a-2', themen: [] });
  });

  it('bietet nach einem Fehler kein Zuordnen an, das vorhandene ersetzte', () => {
    themenService.vonAussage.and.returnValue(throwError(() => new Error('500')));

    wahl.anAussageAnpassen({ id: 'a-1', text: 'Wärmepumpen sind zu teuer' });

    expect(wahl.vorhandene).toBeNull();
  });

  it('vergisst sie beim Zuruecksetzen', () => {
    wahl.anAussageAnpassen({ id: 'a-1', text: 'Wärmepumpen sind zu teuer' });

    wahl.zuruecksetzen();

    expect(wahl.vorhandene).toBeNull();
  });
});

describe('ThemenWahl: Themen des Fundstücks bei „Themen gemeinsam zuordnen“', () => {
  const gemeinsam = signal(false);
  let themen: FormControl<string[] | null>;
  let wahl: ThemenWahl;

  beforeEach(() => {
    gemeinsam.set(false);
    const themenService = jasmine.createSpyObj<ThemenService>('ThemenService', ['liste', 'vonAussage']);
    themenService.liste.and.returnValue(of([KLIMA]));
    TestBed.configureTestingModule({
      providers: [
        { provide: ThemenService, useValue: themenService },
        {
          provide: FunktionenService,
          useValue: { an: (name: string) => (name === 'themen_gemeinsam' ? gemeinsam : signal(false)) },
        },
      ],
    });
    themen = new FormControl<string[] | null>([]);
    wahl = TestBed.runInInjectionContext(() => new ThemenWahl(themen));
  });

  function neueAussage(): void {
    wahl.vorschlagen(['klima']);
    wahl.anAussageAnpassen({ id: '', text: 'Wärmepumpen sind zu teuer', neuGewaehlt: true });
    TestBed.tick();
  }

  it('belegt ohne den Schalter vor wie bisher', () => {
    neueAussage();
    expect(themen.value).toEqual(['klima']);
  });

  it('belegt mit dem Schalter nichts vor: Sonst ginge es als eigene Wahl raus', () => {
    gemeinsam.set(true);
    neueAussage();
    expect(themen.value).toEqual([]);
  });

  it('nimmt die Vorbelegung zurück, wenn der Schalter erst danach bekannt wird, nicht die eigene Wahl', () => {
    neueAussage();
    gemeinsam.set(true);
    TestBed.tick();
    expect(themen.value).toEqual([]);

    gemeinsam.set(false);
    TestBed.tick();
    wahl.setzen(['verkehr']);
    gemeinsam.set(true);
    TestBed.tick();
    expect(themen.value).toEqual(['verkehr']);
  });
});
