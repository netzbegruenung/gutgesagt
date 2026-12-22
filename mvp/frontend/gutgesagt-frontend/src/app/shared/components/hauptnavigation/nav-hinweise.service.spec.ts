import { HaeppchenService } from '../../../services/haeppchen.service';
import { TestBed, fakeAsync, tick } from '@angular/core/testing';
import { Router, provideRouter } from '@angular/router';
import { BehaviorSubject, of } from 'rxjs';

import { AuthService } from '../../../auth/auth.service';
import { HaeppchenGeraet } from '../../../haeppchen/haeppchen-geraet';
import { BuehneService } from '../../buehne/buehne.service';
import {
  BESUCHE_SCHLUESSEL,
  BESUCH_GEZAEHLT_SCHLUESSEL,
  KOPIERT_SCHLUESSEL,
  PERLE_ANGETIPPT_SCHLUESSEL,
  PULS_ANZAHL,
  PULS_DAUER_MS,
  kopiertVermerken,
} from './nav-hinweise-logik';
import { NAV_HINWEISE_MERKER } from '../../geraetespeicher-schalter';
import { NavHinweiseService } from './nav-hinweise.service';

describe('NavHinweiseService', () => {
  let info$: BehaviorSubject<{ isAuthenticated: boolean } | null>;
  let geuebt: boolean | null;

  function alleMerkerLoeschen(): void {
    [BESUCHE_SCHLUESSEL, KOPIERT_SCHLUESSEL, PERLE_ANGETIPPT_SCHLUESSEL].forEach((k) => localStorage.removeItem(k));
    sessionStorage.removeItem(BESUCH_GEZAEHLT_SCHLUESSEL);
  }

  let uebungen: { woche: string; art: string }[];

  function bauen(besuche: number): NavHinweiseService {
    localStorage.setItem(BESUCHE_SCHLUESSEL, String(besuche - 1)); // der Dienst zählt diesen Besuch dazu
    sessionStorage.removeItem(BESUCH_GEZAEHLT_SCHLUESSEL);
    const dienst = TestBed.inject(NavHinweiseService);
    TestBed.tick();
    return dienst;
  }

  beforeEach(() => {
    alleMerkerLoeschen();
    info$ = new BehaviorSubject<{ isAuthenticated: boolean } | null>({ isAuthenticated: true });
    geuebt = false;
    uebungen = [{ woche: '2026-12-21', art: 'antworten' }];
    TestBed.configureTestingModule({
      providers: [
        provideRouter([{ path: '**', children: [] }]),
        { provide: AuthService, useValue: { userInfo$: info$, getCurrentUserId: () => 'u1' } },
        { provide: HaeppchenGeraet, useValue: { dieseWocheGeuebt: () => geuebt, erledigt: () => (geuebt ? ['antworten'] : []) } },
        { provide: HaeppchenService, useValue: { woche: () => of({ woche: '2026-12-21', haeppchen: uebungen }) } },
      ],
    });
  });
  afterEach(alleMerkerLoeschen);

  it('pulst im ersten und zweiten Besuch nicht, im dritten schon', () => {
    expect(bauen(1).perlePulstJetzt()).toBeFalse();
    TestBed.resetTestingModule();
  });

  it('pulst ab dem dritten Besuch, dreimal, und gibt dann den Platz an „Üben“ ab (nie beide zugleich)', fakeAsync(() => {
    const dienst = bauen(3);
    expect(dienst.perlePulstJetzt()).toBeTrue();
    expect(dienst.uebenPunktJetzt()).toBeFalse(); // Rang unter der Perle
    tick(PULS_ANZAHL * PULS_DAUER_MS);
    TestBed.tick();
    expect(dienst.perlePulstJetzt()).toBeFalse();
    expect(dienst.uebenPunktJetzt()).toBeTrue();
  }));

  it('pulst nach dem Kopieren schon im zweiten Besuch', () => {
    const dienst = bauen(2);
    expect(dienst.perlePulstJetzt()).toBeFalse();
    kopiertVermerken(window);
    TestBed.tick();
    expect(dienst.perlePulstJetzt()).toBeTrue();
  });

  it('hört nach dem ersten Antippen für immer auf', () => {
    const dienst = bauen(3);
    expect(dienst.perlePulstJetzt()).toBeTrue();
    dienst.perleAngetippt();
    TestBed.tick();
    expect(dienst.perlePulstJetzt()).toBeFalse();
    expect(localStorage.getItem(PERLE_ANGETIPPT_SCHLUESSEL)).toBe('1');
  });

  it('gilt auch das Öffnen von Mitschreiben auf anderem Weg als Antippen', async () => {
    const dienst = bauen(3);
    await TestBed.inject(Router).navigateByUrl('/mitschreiben');
    TestBed.tick();
    expect(dienst.perlePulstJetzt()).toBeFalse();
  });

  it('schweigt auf dem Kernweg und bei Sprechern der Bühne', async () => {
    const dienst = bauen(3);
    TestBed.inject(BuehneService).melden('naechster-schritt', 'station', { imInhalt: true });
    expect(dienst.perlePulstJetzt()).toBeFalse();
    TestBed.inject(BuehneService).abmelden('naechster-schritt');
    expect(dienst.perlePulstJetzt()).toBeTrue();
    await TestBed.inject(Router).navigateByUrl('/result?searchQuery=a');
    expect(dienst.perlePulstJetzt()).toBeFalse();
  });

  it('kein Punkt an „Üben“, wenn keine Übung da ist (Maintainer 22.12.2026)', () => {
    uebungen = [];
    expect(bauen(1).uebenPunktJetzt()).toBeFalse();
  });

  it('der Punkt an „Üben“ fällt weg, sobald die Übung gemacht ist, und fehlt ohne Konto', async () => {
    const dienst = bauen(1);
    expect(dienst.uebenPunktJetzt()).toBeTrue();
    geuebt = true;
    await TestBed.inject(Router).navigateByUrl('/ueben');
    TestBed.tick();
    expect(dienst.uebenPunktJetzt()).toBeFalse();
    geuebt = false;
    info$.next({ isAuthenticated: false });
    await TestBed.inject(Router).navigateByUrl('/search');
    TestBed.tick();
    expect(dienst.uebenPunktJetzt()).toBeFalse();
  });

  it('bei reduzierter Bewegung bleibt das Zeichen als ruhiger Punkt bis zum Antippen (kein Puls, keine Frist)', fakeAsync(() => {
    spyOn(window, 'matchMedia').and.returnValue({ matches: true } as MediaQueryList);
    const dienst = bauen(3);
    expect(dienst.reduziert).toBeTrue();
    expect(dienst.perlePulstJetzt()).toBeTrue();
    tick(PULS_ANZAHL * PULS_DAUER_MS * 2);
    TestBed.tick();
    expect(dienst.perlePulstJetzt()).toBeTrue();
    expect(dienst.uebenPunktJetzt()).toBeFalse(); // gleicher Rang, nie beide
    dienst.perleAngetippt();
    TestBed.tick();
    expect(dienst.perlePulstJetzt()).toBeFalse();
  }));

  it('mit ausgeschaltetem Merker-Schalter: kein Speicherzugriff und kein Puls', () => {
    TestBed.overrideProvider(NAV_HINWEISE_MERKER, { useValue: false });
    localStorage.setItem(BESUCHE_SCHLUESSEL, '5');
    const schreiben = spyOn(Storage.prototype, 'setItem').and.callThrough();
    const lesen = spyOn(Storage.prototype, 'getItem').and.callThrough();
    const dienst = TestBed.inject(NavHinweiseService);
    TestBed.tick();
    dienst.perleAngetippt();
    kopiertVermerken(window, false);
    expect(dienst.perlePulstJetzt()).toBeFalse();
    expect(schreiben).not.toHaveBeenCalled();
    expect(lesen.calls.all().filter((c) => String(c.args[0]).startsWith('gutgesagt-b') || String(c.args[0]).includes('perle') || String(c.args[0]).includes('kopiert'))).toEqual([]);
  });
});
