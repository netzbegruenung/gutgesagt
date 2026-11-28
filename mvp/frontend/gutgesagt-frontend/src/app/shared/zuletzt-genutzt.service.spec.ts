import { DestroyRef } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { BehaviorSubject } from 'rxjs';

import { AuthService } from '../auth/auth.service';
import { ZULETZT_GENUTZT_MERKER } from './geraetespeicher-schalter';
import { ZuletztGenutztService } from './zuletzt-genutzt.service';
import { ZULETZT_GENUTZT_SCHLUESSEL, bereinigt, tageZwischen, zuletztGenutztEntfernen } from './zuletzt-genutzt-merker';

// Fuer das ganze Testpaket (oberste Ebene, nicht im describe): Karten-Specs kopieren mit
// angemeldetem Ersatz-AuthService und schreiben dabei echt in die Liste. Ohne dieses
// Aufraeumen faende ein spaeterer Spec, der den Speicher auf fremde Eintraege prueft
// (etwa der Rundgang), den Schluessel vor.
afterEach(() => zuletztGenutztEntfernen());

describe('ZuletztGenutztService', () => {
  let angemeldet: boolean;

  function dienst(aktiv = true, heute = '2026-11-28'): ZuletztGenutztService {
    TestBed.resetTestingModule();
    TestBed.configureTestingModule({
      providers: [
        { provide: AuthService, useValue: { getUserInfo: () => ({ isAuthenticated: angemeldet }) } },
        { provide: ZULETZT_GENUTZT_MERKER, useValue: aktiv },
      ],
    });
    const d = TestBed.inject(ZuletztGenutztService);
    d.heute = () => new Date(`${heute}T12:00:00`);
    return d;
  }

  function gespeichert(): unknown {
    const roh = localStorage.getItem(ZULETZT_GENUTZT_SCHLUESSEL);
    return roh === null ? null : JSON.parse(roh);
  }

  beforeEach(() => {
    angemeldet = true;
    localStorage.removeItem(ZULETZT_GENUTZT_SCHLUESSEL);
  });

  afterEach(() => localStorage.removeItem(ZULETZT_GENUTZT_SCHLUESSEL));

  it('merkt nur Nummer und Tag, neueste zuerst, jede Nummer einmal', () => {
    const d = dienst();
    d.merken('b-1');
    d.merken('b-2');
    d.merken('b-1');

    expect(gespeichert()).toEqual([
      { id: 'b-1', tag: '2026-11-28' },
      { id: 'b-2', tag: '2026-11-28' },
    ]);
    expect(d.eintraege().map((e) => e.id)).toEqual(['b-1', 'b-2']);
  });

  it('haelt hoechstens zehn Eintraege', () => {
    const d = dienst();
    for (let i = 1; i <= 12; i++) {
      d.merken(`b-${i}`);
    }

    expect((gespeichert() as unknown[]).length).toBe(10);
    expect(d.eintraege()[0].id).toBe('b-12');
    expect(d.eintraege().map((e) => e.id)).not.toContain('b-1');
  });

  it('verwirft Eintraege ab 14 Tagen beim Lesen und raeumt den Speicher dabei auf', () => {
    localStorage.setItem(
      ZULETZT_GENUTZT_SCHLUESSEL,
      JSON.stringify([
        { id: 'neu', tag: '2026-11-15' },
        { id: 'alt', tag: '2026-11-14' },
      ]),
    );

    expect(dienst().laden().map((e) => e.id)).toEqual(['neu']);
    expect(gespeichert()).toEqual([{ id: 'neu', tag: '2026-11-15' }]);

    expect(dienst(true, '2026-11-29').laden()).toEqual([]);
    expect(gespeichert()).toBeNull();
  });

  it('speichert und liest nichts ohne Anmeldung', () => {
    angemeldet = false;
    const d = dienst();
    d.merken('b-1');

    expect(gespeichert()).toBeNull();
    localStorage.setItem(ZULETZT_GENUTZT_SCHLUESSEL, JSON.stringify([{ id: 'b-1', tag: '2026-11-28' }]));
    expect(d.laden()).toEqual([]);
  });

  it('greift mit Not-Aus nicht auf den Speicher zu', () => {
    const setItem = spyOn(localStorage, 'setItem').and.callThrough();
    const getItem = spyOn(localStorage, 'getItem').and.callThrough();
    const d = dienst(false);
    d.merken('b-1');
    d.laden();

    expect(setItem).not.toHaveBeenCalled();
    expect(getItem).not.toHaveBeenCalled();
  });

  it('„Liste leeren“ entfernt den Eintrag und leert die Anzeige', () => {
    const d = dienst();
    d.merken('b-1');
    d.leeren();

    expect(gespeichert()).toBeNull();
    expect(d.eintraege()).toEqual([]);
  });

  it('entfernt einzelne Eintraege, den letzten samt Schluessel', () => {
    const d = dienst();
    d.merken('b-1');
    d.merken('b-2');
    d.entfernen(['b-1']);
    expect(gespeichert()).toEqual([{ id: 'b-2', tag: '2026-11-28' }]);
    d.entfernen(['b-2']);
    expect(gespeichert()).toBeNull();
    expect(d.eintraege()).toEqual([]);
  });

  it('uebersteht kaputte Eintraege', () => {
    localStorage.setItem(ZULETZT_GENUTZT_SCHLUESSEL, '{kaputt');
    expect(dienst().laden()).toEqual([]);
    expect(bereinigt([{ id: 1, tag: '2026-11-28' }, { id: 'x', tag: 'gestern' }, null, { id: 'y', tag: '2026-11-28' }], '2026-11-28')).toEqual([
      { id: 'y', tag: '2026-11-28' },
    ]);
    // Ein Tag in der Zukunft (Uhr verstellt) zaehlt nicht
    expect(bereinigt([{ id: 'z', tag: '2026-12-01' }], '2026-11-28')).toEqual([]);
  });

  it('zaehlt Tage ohne Uhrzeit und Sommerzeit', () => {
    expect(tageZwischen('2026-10-24', '2026-10-26')).toBe(2);
    expect(tageZwischen('2026-11-28', '2026-11-28')).toBe(0);
  });

  it('verwirft Abgelaufenes beim App-Start, sobald jemand angemeldet ist', () => {
    localStorage.setItem(ZULETZT_GENUTZT_SCHLUESSEL, JSON.stringify([{ id: 'alt', tag: '2026-11-01' }]));
    const info = new BehaviorSubject<{ isAuthenticated: boolean } | null>(null);
    TestBed.resetTestingModule();
    TestBed.configureTestingModule({
      providers: [
        { provide: AuthService, useValue: { userInfo$: info.asObservable() } },
        { provide: ZULETZT_GENUTZT_MERKER, useValue: true },
      ],
    });
    const d = TestBed.inject(ZuletztGenutztService);
    d.heute = () => new Date('2026-11-28T12:00:00');
    d.aufraeumen(TestBed.inject(DestroyRef));
    expect(gespeichert()).not.toBeNull();

    info.next({ isAuthenticated: true });

    expect(gespeichert()).toBeNull();
  });

  it('zuletztGenutztEntfernen fuer Abmelden, Anmelden und Widerruf', () => {
    localStorage.setItem(ZULETZT_GENUTZT_SCHLUESSEL, '[]');
    zuletztGenutztEntfernen();
    expect(gespeichert()).toBeNull();
  });
});
