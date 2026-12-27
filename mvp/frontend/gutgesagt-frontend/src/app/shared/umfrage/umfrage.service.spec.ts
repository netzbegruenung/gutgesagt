import { TestBed, fakeAsync, tick } from '@angular/core/testing';
import { signal } from '@angular/core';

import { FunktionenService, UmfrageAngabe } from '../../services/funktionen.service';
import { UMFRAGE_SCHLUESSEL, UmfrageService } from './umfrage.service';

const LINK = 'https://umfrage.example.org/r?tool=gutgesagt';

describe('UmfrageService', () => {
  const angabe = signal<UmfrageAngabe | null>(null);

  function dienst(): UmfrageService {
    TestBed.resetTestingModule();
    TestBed.configureTestingModule({
      providers: [{ provide: FunktionenService, useValue: { umfrage: () => angabe.asReadonly() } }],
    });
    return TestBed.inject(UmfrageService);
  }

  beforeEach(() => {
    localStorage.removeItem(UMFRAGE_SCHLUESSEL);
    angabe.set({ link: LINK, zeile: true, runde: '2027-02-01' });
  });

  afterEach(() => localStorage.removeItem(UMFRAGE_SCHLUESSEL));

  it('ohne Angabe ist alles aus', () => {
    angabe.set(null);
    const umfrage = dienst();
    umfrage.aufgabeErledigt();
    expect(umfrage.link()).toBeNull();
    expect(umfrage.zeileSichtbar()).toBeFalse();
  });

  it('benutzt den Link unverändert', () => {
    expect(dienst().link()).toBe(LINK);
  });

  it('nimmt nur https-Adressen', () => {
    for (const link of ['http://umfrage.example.org', 'javascript:alert(1)']) {
      angabe.set({ link, zeile: true, runde: '2027-02-01' });
      expect(dienst().link()).withContext(link).toBeNull();
    }
  });

  it('zeigt die Zeile erst nach der Aufgabe und speichert dabei nichts', () => {
    const umfrage = dienst();
    expect(umfrage.zeileSichtbar()).toBeFalse();
    umfrage.aufgabeErledigt();
    expect(umfrage.zeileSichtbar()).toBeTrue();
    expect(localStorage.getItem(UMFRAGE_SCHLUESSEL)).toBeNull();
  });

  it('nicht ohne Zeitfenster und nicht ohne Runde', () => {
    for (const werte of [
      { zeile: false, runde: '2027-02-01' },
      { zeile: true, runde: null },
    ]) {
      angabe.set({ link: LINK, ...werte });
      const umfrage = dienst();
      umfrage.aufgabeErledigt();
      expect(umfrage.zeileSichtbar()).withContext(JSON.stringify(werte)).toBeFalse();
    }
  });

  it('nach dem Klick: ein Eintrag mit der Runde, die Zeile bleibt weg', fakeAsync(() => {
    const umfrage = dienst();
    umfrage.aufgabeErledigt();
    const schreiben = spyOn(localStorage, 'setItem').and.callThrough();
    umfrage.weggeklickt();
    tick();
    expect(schreiben).toHaveBeenCalledOnceWith(UMFRAGE_SCHLUESSEL, '2027-02-01');
    expect(umfrage.zeileSichtbar()).toBeFalse();

    const neuGeladen = dienst();
    neuGeladen.aufgabeErledigt();
    expect(neuGeladen.zeileSichtbar()).toBeFalse();
  }));

  it('in einer neuen Runde kommt die Zeile wieder', () => {
    localStorage.setItem(UMFRAGE_SCHLUESSEL, '2026-09-01');
    const umfrage = dienst();
    umfrage.aufgabeErledigt();
    expect(umfrage.zeileSichtbar()).toBeTrue();
  });

  it('höchstens einmal je Seitenaufruf, auch ohne Speicher', fakeAsync(() => {
    spyOn(localStorage, 'getItem').and.throwError('gesperrt');
    spyOn(localStorage, 'setItem').and.throwError('gesperrt');
    const umfrage = dienst();
    umfrage.aufgabeErledigt();
    expect(umfrage.zeileSichtbar()).toBeTrue();
    umfrage.weggeklickt();
    tick();
    umfrage.aufgabeErledigt();
    expect(umfrage.zeileSichtbar()).toBeFalse();
  }));

  it('der Link im Menü vor der Aufgabe: keine Zeile mehr', fakeAsync(() => {
    const umfrage = dienst();
    umfrage.weggeklickt();
    tick();
    umfrage.aufgabeErledigt();
    expect(umfrage.zeileSichtbar()).toBeFalse();
  }));
});
