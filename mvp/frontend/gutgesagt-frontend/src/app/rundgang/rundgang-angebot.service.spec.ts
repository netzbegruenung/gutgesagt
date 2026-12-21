import { TestBed } from '@angular/core/testing';
import { provideRouter, Router } from '@angular/router';
import { MatDialog } from '@angular/material/dialog';
import { BehaviorSubject, Subject } from 'rxjs';
import { signal } from '@angular/core';
import { AuthService } from '../auth/auth.service';
import { FortschrittStandService } from '../fortschritt/fortschritt-navigation';
import { ANGEBOTE } from './rundgang-angebot-logik';
import { RundgangAngebotService } from './rundgang-angebot.service';
import { RUNDGANG_ANGEBOT_MERKER } from '../shared/geraetespeicher-schalter';
import { RundgangService } from './rundgang.service';
import { BuehneService } from '../shared/buehne/buehne.service';

describe('RundgangAngebotService', () => {
  let aktiv: ReturnType<typeof signal<{ rundgang: { id: string } } | null>>;
  let starten: jasmine.Spy;
  let level$: BehaviorSubject<{ level: number; punkte: number; spanne: number } | null>;
  let info$: BehaviorSubject<unknown>;

  let dialog: { openDialogs: unknown[]; afterOpened: Subject<void>; afterAllClosed: Subject<void> };

  function bauen(): RundgangAngebotService {
    return TestBed.inject(RundgangAngebotService);
  }
  async function hin(url: string): Promise<void> {
    await TestBed.inject(Router).navigateByUrl(url);
  }

  beforeEach(() => {
    localStorage.clear();
    dialog = { openDialogs: [], afterOpened: new Subject<void>(), afterAllClosed: new Subject<void>() };
    aktiv = signal<{ rundgang: { id: string } } | null>(null);
    starten = jasmine.createSpy('starten').and.resolveTo();
    level$ = new BehaviorSubject<{ level: number; punkte: number; spanne: number } | null>(null);
    info$ = new BehaviorSubject<unknown>({ isAuthenticated: true, userId: 'u1' });
    TestBed.configureTestingModule({
      providers: [
        provideRouter([{ path: '**', children: [] }]),
        { provide: RundgangService, useValue: { aktiv, starten } },
        { provide: AuthService, useValue: { userInfo$: info$ } },
        { provide: FortschrittStandService, useValue: { level$ } },
        { provide: MatDialog, useValue: dialog },
      ],
    });
  });
  afterEach(() => localStorage.clear());

  it('zeigt nach der ersten Suche einmal das Angebot; Annehmen startet den Rundgang und merkt es', async () => {
    const dienst = bauen();
    await hin('/search');
    expect(dienst.aktuell()).toBeNull();
    await hin('/result?searchQuery=a');
    TestBed.tick();
    expect(dienst.aktuell()).toBeNull(); // auf dem Kernweg hat die Antwort das Wort
    await hin('/ueben');
    TestBed.tick();
    expect(dienst.aktuell()?.ausloeser).toBe('suche');
    await dienst.annehmen();
    expect(starten).toHaveBeenCalledOnceWith('antwort-finden');
    expect(localStorage.getItem(ANGEBOTE.suche.schluessel)).toBe('1');
    expect(dienst.aktuell()).toBeNull();
    await hin('/result?searchQuery=b');
    await hin('/ueben');
    TestBed.tick();
    expect(dienst.aktuell()).toBeNull(); // nie wieder
  });

  it('Wegklicken merkt es, ohne den Rundgang zu starten', async () => {
    const dienst = bauen();
    await hin('/mitschreiben');
    TestBed.tick();
    expect(dienst.aktuell()?.ausloeser).toBe('mitschreiben');
    dienst.wegklicken();
    expect(starten).not.toHaveBeenCalled();
    expect(localStorage.getItem(ANGEBOTE.mitschreiben.schluessel)).toBe('1');
    expect(dienst.aktuell()).toBeNull();
  });

  it('zeigt eins zur Zeit: das zweite erst nach der Antwort auf das erste', async () => {
    const dienst = bauen();
    await hin('/result?searchQuery=a');
    await hin('/fangkorb');
    TestBed.tick();
    expect(dienst.aktuell()?.ausloeser).toBe('suche');
    dienst.wegklicken();
    TestBed.tick();
    expect(dienst.aktuell()?.ausloeser).toBe('fundstueck');
  });

  it('bietet das Level erst ab Level 2 an', async () => {
    const dienst = bauen();
    await hin('/ueben');
    level$.next({ level: 1, punkte: 3, spanne: 20 });
    TestBed.tick();
    expect(dienst.aktuell()).toBeNull();
    level$.next({ level: 2, punkte: 1, spanne: 40 });
    TestBed.tick();
    expect(dienst.aktuell()?.ausloeser).toBe('level');
  });

  it('wartet, solange ein Rundgang läuft, und ein Start über die Hilfe beantwortet das Angebot', async () => {
    const dienst = bauen();
    aktiv.set({ rundgang: { id: 'fangkorb' } });
    await hin('/fangkorb');
    TestBed.tick();
    expect(dienst.aktuell()).toBeNull();
    expect(localStorage.getItem(ANGEBOTE.fundstueck.schluessel)).toBe('1');
    aktiv.set(null);
    TestBed.tick();
    expect(dienst.aktuell()).toBeNull();
  });

  it('ohne Konto kein Angebot zu Mitschreiben; die Suche schon', async () => {
    info$.next({ isAuthenticated: false });
    const dienst = bauen();
    await hin('/mitschreiben');
    TestBed.tick();
    expect(dienst.aktuell()).toBeNull();
    await hin('/result?searchQuery=a');
    await hin('/ueben');
    TestBed.tick();
    expect(dienst.aktuell()?.ausloeser).toBe('suche');
  });

  it('der Reset (gesehenMerkerLoeschen) bringt das Angebot im nächsten Besuch zurück', async () => {
    localStorage.setItem(ANGEBOTE.suche.schluessel, '1');
    const { gesehenMerkerLoeschen } = await import('../shared/components/konto-menue/konto-menue.component');
    gesehenMerkerLoeschen(localStorage);
    const dienst = bauen();
    await hin('/result?searchQuery=a');
    await hin('/ueben');
    TestBed.tick();
    expect(dienst.aktuell()?.ausloeser).toBe('suche');
  });

  it('schweigt, wenn eine andere Stimme der Bühne das Wort hat', async () => {
    const dienst = bauen();
    TestBed.inject(BuehneService).melden('naechster-schritt', 'station', { imInhalt: true });
    await hin('/result?searchQuery=a');
    await hin('/ueben');
    TestBed.tick();
    expect(dienst.aktuell()).toBeNull();
    TestBed.inject(BuehneService).abmelden('naechster-schritt');
    TestBed.tick();
    expect(dienst.aktuell()?.ausloeser).toBe('suche');
  });

  it('verschwindet bei einem offenen Dialog und kommt nach dem Schließen wieder', async () => {
    const dienst = bauen();
    await hin('/mitschreiben');
    TestBed.tick();
    expect(dienst.aktuell()?.ausloeser).toBe('mitschreiben');
    dialog.openDialogs = [{}];
    dialog.afterOpened.next();
    TestBed.tick();
    expect(dienst.aktuell()).toBeNull();
    dialog.openDialogs = [];
    dialog.afterAllClosed.next();
    TestBed.tick();
    expect(dienst.aktuell()?.ausloeser).toBe('mitschreiben');
  });

  it('Level: einmalig, auch bei höheren Levels danach', () => {
    const dienst = bauen();
    level$.next({ level: 2, punkte: 10, spanne: 5 });
    TestBed.tick();
    expect(dienst.aktuell()?.ausloeser).toBe('level');
    dienst.wegklicken();
    level$.next({ level: 3, punkte: 20, spanne: 5 });
    TestBed.tick();
    expect(dienst.aktuell()).toBeNull();
    expect(localStorage.getItem(ANGEBOTE.level.schluessel)).toBe('1');
  });

  it('mit ausgeschaltetem Merker-Schalter: kein Angebot und kein Speicherzugriff', async () => {
    TestBed.overrideProvider(RUNDGANG_ANGEBOT_MERKER, { useValue: false });
    const schreiben = spyOn(Storage.prototype, 'setItem').and.callThrough();
    const lesen = spyOn(Storage.prototype, 'getItem').and.callThrough();
    const dienst = bauen();
    await hin('/mitschreiben');
    TestBed.tick();
    expect(dienst.aktuell()).toBeNull();
    expect(schreiben).not.toHaveBeenCalled();
    expect(lesen.calls.all().filter((c) => String(c.args[0]).includes('angebot'))).toEqual([]);
  });
});
