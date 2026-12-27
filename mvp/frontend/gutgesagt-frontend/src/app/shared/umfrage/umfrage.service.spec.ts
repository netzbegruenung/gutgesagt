import { TestBed, fakeAsync, tick } from '@angular/core/testing';
import { signal } from '@angular/core';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { NavigationEnd, Router } from '@angular/router';
import { Subject } from 'rxjs';

import { FunktionenService, UmfrageAngabe } from '../../services/funktionen.service';
import { UMFRAGE_SCHLUESSEL, UmfrageService } from './umfrage.service';

const LINK = 'https://umfrage.example.org/r?tool=gutgesagt';

describe('UmfrageService', () => {
  const angabe = signal<UmfrageAngabe | null>(null);
  const anmeldungen = signal(0);
  let ereignisse: Subject<unknown>;

  function dienst(): UmfrageService {
    TestBed.resetTestingModule();
    TestBed.configureTestingModule({
      providers: [
        { provide: FunktionenService, useValue: { umfrage: () => angabe.asReadonly(), anmeldungen: () => anmeldungen.asReadonly() } },
        { provide: Router, useValue: { events: ereignisse } },
        provideHttpClient(),
        provideHttpClientTesting(),
      ],
    });
    return TestBed.inject(UmfrageService);
  }

  beforeEach(() => {
    ereignisse = new Subject();
    anmeldungen.set(0);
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

  it('außerhalb des Fensters oder ohne Runde speichert ein Klick nichts', fakeAsync(() => {
    const schreiben = spyOn(localStorage, 'setItem');
    // Vor, nach und bei ungültigem Fenster meldet der Server zeile false und keine Runde
    for (const werte of [
      { zeile: false, runde: null },
      { zeile: false, runde: '2027-02-01' },
      { zeile: true, runde: null },
    ]) {
      angabe.set({ link: LINK, ...werte });
      dienst().weggeklickt();
      tick();
    }
    angabe.set(null);
    dienst().weggeklickt();
    tick();
    expect(schreiben).not.toHaveBeenCalled();
  }));

  it('ein Klick löst keinen HTTP-Aufruf aus', fakeAsync(() => {
    const umfrage = dienst();
    umfrage.aufgabeErledigt();
    umfrage.weggeklickt();
    tick();
    TestBed.inject(HttpTestingController).expectNone(() => true);
  }));

  it('Seitenwechsel: die Zeile geht, ohne zu speichern, und kommt nicht wieder', () => {
    const umfrage = dienst();
    umfrage.aufgabeErledigt();
    const schreiben = spyOn(localStorage, 'setItem');
    ereignisse.next(new NavigationEnd(1, '/search', '/search'));
    expect(umfrage.zeileSichtbar()).toBeFalse();
    expect(umfrage.aufgabeErledigt()).toBeFalse();
    expect(schreiben).not.toHaveBeenCalled();
  });

  it('Abmelden oder Kontowechsel: die Zeile geht, ohne zu speichern', () => {
    const umfrage = dienst();
    umfrage.aufgabeErledigt();
    const schreiben = spyOn(localStorage, 'setItem');
    anmeldungen.set(1);
    expect(umfrage.zeileSichtbar()).toBeFalse();
    expect(umfrage.aufgabeErledigt()).toBeFalse();
    expect(schreiben).not.toHaveBeenCalled();
  });

  it('in einem anderen Reiter weggeklickt: die Zeile geht, geschrieben wird nichts', () => {
    const umfrage = dienst();
    umfrage.aufgabeErledigt();
    const schreiben = spyOn(localStorage, 'setItem');
    window.dispatchEvent(new StorageEvent('storage', { key: 'anderes', newValue: '1' }));
    expect(umfrage.zeileSichtbar()).toBeTrue();
    window.dispatchEvent(new StorageEvent('storage', { key: UMFRAGE_SCHLUESSEL, newValue: '2027-02-01' }));
    expect(umfrage.zeileSichtbar()).toBeFalse();
    expect(schreiben).not.toHaveBeenCalled();
  });
});
