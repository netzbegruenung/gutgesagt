import { TestBed } from '@angular/core/testing';
import { signal } from '@angular/core';

import { FunktionenService } from '../services/funktionen.service';
import { WEG_MERKER } from '../shared/geraetespeicher-schalter';
import { WEG_BESUCHE_MAX } from './weg';
import { BESUCHE_DECKEL, WEG_SCHLUESSEL } from './weg-merker';
import { WegService } from './weg.service';

describe('WegService: Vermerk der Weg-Zeile nur mit Schalter start_einfach', () => {
  const schalter = signal(false);

  function dienst(merker = true): WegService {
    TestBed.configureTestingModule({
      providers: [
        { provide: FunktionenService, useValue: { an: () => schalter.asReadonly() } },
        { provide: WEG_MERKER, useValue: merker },
      ],
    });
    return TestBed.inject(WegService);
  }

  const gespeichert = () => JSON.parse(localStorage.getItem(WEG_SCHLUESSEL) ?? 'null');

  beforeEach(() => {
    schalter.set(false);
    localStorage.removeItem(WEG_SCHLUESSEL);
  });
  afterEach(() => {
    TestBed.resetTestingModule();
    localStorage.removeItem(WEG_SCHLUESSEL);
  });

  it('Schalter aus: Kopieren und Besuch lesen und schreiben nichts', () => {
    localStorage.setItem(WEG_SCHLUESSEL, JSON.stringify({ kopiert: true, besuche: 3 }));
    const weg = dienst();
    weg.laden();
    weg.besuchZaehlen();
    weg.kopiert();
    expect(weg.vermerk()).toEqual({ kopiert: false, besuche: 0 });
    expect(gespeichert()).toEqual({ kopiert: true, besuche: 3 });
  });

  it('zählt den Besuch einmal je App-Start und behält ein Kopieren', () => {
    schalter.set(true);
    localStorage.setItem(WEG_SCHLUESSEL, JSON.stringify({ kopiert: false, besuche: 2 }));
    const weg = dienst();
    weg.kopiert();
    weg.besuchZaehlen();
    weg.besuchZaehlen();
    expect(weg.vermerk()).toEqual({ kopiert: true, besuche: 3 });
    expect(gespeichert()).toEqual({ kopiert: true, besuche: 3 });
  });

  it(`hört am Deckel (${WEG_BESUCHE_MAX} + 1) auf zu zählen und zu schreiben`, () => {
    schalter.set(true);
    localStorage.setItem(WEG_SCHLUESSEL, JSON.stringify({ kopiert: true, besuche: BESUCHE_DECKEL }));
    const weg = dienst();
    const schreiben = spyOn(Storage.prototype, 'setItem').and.callThrough();
    weg.besuchZaehlen();
    expect(weg.vermerk().besuche).toBe(BESUCHE_DECKEL);
    expect(schreiben).not.toHaveBeenCalled();
  });

  it('Not-Aus WEG_MERKER: nur im Arbeitsspeicher', () => {
    schalter.set(true);
    const weg = dienst(false);
    weg.besuchZaehlen();
    weg.kopiert();
    expect(weg.vermerk()).toEqual({ kopiert: true, besuche: 1 });
    expect(gespeichert()).toBeNull();
  });

  it('aufräumen nimmt den Vermerk aus dem Browser', () => {
    localStorage.setItem(WEG_SCHLUESSEL, JSON.stringify({ kopiert: true, besuche: 4 }));
    const weg = dienst();
    weg.aufraeumen();
    expect(gespeichert()).toBeNull();
    expect(weg.vermerk()).toEqual({ kopiert: false, besuche: 0 });
  });
});
