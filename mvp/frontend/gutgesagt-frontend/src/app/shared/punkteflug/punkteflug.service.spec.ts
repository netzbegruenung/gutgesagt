import { TestBed } from '@angular/core/testing';
import { signal } from '@angular/core';
import { BehaviorSubject } from 'rxjs';

import { PunkteflugService } from './punkteflug.service';
import { Levelstand, PunkteflugAntwort } from './punkteflug';
import { FunktionenService } from '../../services/funktionen.service';
import { FortschrittStandService } from '../../fortschritt/fortschritt-navigation';

describe('PunkteflugService: Stand und Flüge (#564)', () => {
  let level$: BehaviorSubject<Levelstand | null>;
  let dienst: PunkteflugService;

  function bauen(stand: Levelstand | null): void {
    level$ = new BehaviorSubject<Levelstand | null>(stand);
    TestBed.configureTestingModule({
      providers: [
        { provide: FunktionenService, useValue: { an: () => signal(true) } },
        { provide: FortschrittStandService, useValue: { level$ } },
      ],
    });
    dienst = TestBed.inject(PunkteflugService);
  }

  const aufstieg: PunkteflugAntwort = { punkte_dazu: 1, level_vorher: 2, level: 3, level_punkte: 0, level_spanne: 70 };

  it('zwei Antworten mit demselben Stand vorher feiern das Level nur einmal', () => {
    bauen({ level: 2, punkte: 49, spanne: 50 });
    dienst.melden(aufstieg);
    const erster = dienst.flug()!;
    expect(erster.nachher.level).toBe(3);
    // Die zweite Antwort (zweite Stimme kurz danach) hat denselben Stand vorher gelesen: kein
    // neuer Flug, der laufende landet auf ihrem Stand
    dienst.melden({ ...aufstieg, level_punkte: 1 });
    expect(dienst.flug()).toBe(erster);
    dienst.angekommen(erster);
    expect(dienst.stand()).toEqual({ level: 3, punkte: 1, spanne: 70 });
    dienst.melden({ ...aufstieg, level_punkte: 2 });
    expect(dienst.flug()).toBeNull();
    expect(dienst.stand()).toEqual({ level: 3, punkte: 2, spanne: 70 });
  });

  it('eine verspätete Antwort mit tieferem Level stuft den laufenden Aufstieg nicht zurück', () => {
    bauen({ level: 2, punkte: 49, spanne: 50 });
    dienst.melden(aufstieg);
    const flug = dienst.flug()!;
    dienst.melden({ punkte_dazu: 1, level_vorher: 2, level: 2, level_punkte: 48, level_spanne: 50 });
    dienst.angekommen(flug);
    expect(dienst.stand()).toEqual({ level: 3, punkte: 0, spanne: 70 });
  });

  it('Punkte ohne neues Level fliegen nicht, der Stand zählt still mit', () => {
    bauen({ level: 1, punkte: 10, spanne: 30 });
    dienst.melden({ punkte_dazu: 1, level_vorher: 1, level: 1, level_punkte: 11, level_spanne: 30 });
    expect(dienst.flug()).toBeNull();
    expect(dienst.stand()).toEqual({ level: 1, punkte: 11, spanne: 30 });
  });

  it('abgemeldet während eines Flugs: kein Stand, kein Flug, auch nicht nach der Landung', () => {
    bauen({ level: 2, punkte: 49, spanne: 50 });
    dienst.melden(aufstieg);
    const flug = dienst.flug()!;
    level$.next(null);
    expect(dienst.flug()).toBeNull();
    dienst.angekommen(flug);
    expect(dienst.stand()).toBeNull();
  });

  it('ohne Grundstand vom Server zählt keine Meldung', () => {
    bauen(null);
    dienst.melden(aufstieg);
    expect(dienst.flug()).toBeNull();
    expect(dienst.stand()).toBeNull();
  });

  it('ein neuer Grundstand ersetzt den gemeldeten, auch wenn er tiefer liegt', () => {
    bauen({ level: 2, punkte: 10, spanne: 50 });
    dienst.melden({ punkte_dazu: 0, level_vorher: 2, level: 2, level_punkte: 12, level_spanne: 50 });
    expect(dienst.stand()?.punkte).toBe(12);
    level$.next({ level: 1, punkte: 20, spanne: 30 });
    expect(dienst.stand()).toEqual({ level: 1, punkte: 20, spanne: 30 });
  });
});
