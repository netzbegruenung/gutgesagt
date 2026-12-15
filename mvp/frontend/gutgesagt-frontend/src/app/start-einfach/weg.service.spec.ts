import { TestBed } from '@angular/core/testing';
import { signal } from '@angular/core';

import { FunktionenService } from '../services/funktionen.service';
import { WEG_AUSBLENDEN_MERKER } from '../shared/geraetespeicher-schalter';
import { WEG_AUSGEBLENDET_SCHLUESSEL } from './weg-merker';
import { WegService } from './weg.service';

describe('WegService: nichts gespeichert außer dem „×“ (Jura 13.12.2026)', () => {
  const schalter = signal(false);

  function dienst(merker = true): WegService {
    TestBed.configureTestingModule({
      providers: [
        { provide: FunktionenService, useValue: { an: () => schalter.asReadonly() } },
        { provide: WEG_AUSBLENDEN_MERKER, useValue: merker },
      ],
    });
    return TestBed.inject(WegService);
  }

  /** Alle Einträge der App im Browser. */
  const eintraege = () => Object.keys(localStorage).filter((k) => k.startsWith('gutgesagt-'));

  beforeEach(() => {
    schalter.set(false);
    localStorage.removeItem(WEG_AUSGEBLENDET_SCHLUESSEL);
  });
  afterEach(() => {
    TestBed.resetTestingModule();
    localStorage.removeItem(WEG_AUSGEBLENDET_SCHLUESSEL);
  });

  it('Finden und Kopieren gelten nur im Arbeitsspeicher und schreiben nichts in den Browser', () => {
    schalter.set(true);
    const vorher = eintraege();
    const weg = dienst();
    weg.laden();
    weg.sucht();
    expect(weg.gefundenJetzt()).withContext('noch keine Treffer').toBeFalse();
    weg.trefferGesehen();
    weg.kopiert();
    expect(weg.gefundenJetzt()).toBeTrue();
    expect(weg.kopiertJetzt()).toBeTrue();
    expect(eintraege()).toEqual(vorher);
  });

  it('neu geschafft ist nur, was seit dem letzten Zeigen dazukam', () => {
    const weg = dienst();
    expect(weg.zeigen([true, false, true, false], false)).toEqual([]);
    expect(weg.zeigen([true, true, true, false], false)).toEqual([1]);
    expect(weg.zeigen([true, true, true, false], false)).toEqual([]);
    expect(weg.zeigen([true, true, true, true], true)).withContext('nach der Anmeldung').toEqual([]);
  });

  it('Schalter aus: Finden und Kopieren zählen nicht, der Vermerk wird nicht gelesen', () => {
    localStorage.setItem(WEG_AUSGEBLENDET_SCHLUESSEL, '1');
    const weg = dienst();
    weg.laden();
    weg.sucht();
    weg.trefferGesehen();
    weg.kopiert();
    expect(weg.gefundenJetzt()).toBeFalse();
    expect(weg.kopiertJetzt()).toBeFalse();
    expect(weg.ausgeblendet()).toBeFalse();
  });

  it('„×“ schreibt erst beim Klick und gilt beim nächsten App-Start weiter', () => {
    schalter.set(true);
    const weg = dienst();
    weg.laden();
    expect(localStorage.getItem(WEG_AUSGEBLENDET_SCHLUESSEL)).toBeNull();
    weg.ausblenden();
    expect(weg.ausgeblendet()).toBeTrue();
    expect(localStorage.getItem(WEG_AUSGEBLENDET_SCHLUESSEL)).toBe('1');
    TestBed.resetTestingModule();
    const neu = dienst();
    neu.laden();
    expect(neu.ausgeblendet()).toBeTrue();
  });

  it('Not-Aus WEG_AUSBLENDEN_MERKER: „×“ nur bis zum Neuladen', () => {
    schalter.set(true);
    const weg = dienst(false);
    weg.ausblenden();
    expect(weg.ausgeblendet()).toBeTrue();
    expect(localStorage.getItem(WEG_AUSGEBLENDET_SCHLUESSEL)).toBeNull();
  });
});
