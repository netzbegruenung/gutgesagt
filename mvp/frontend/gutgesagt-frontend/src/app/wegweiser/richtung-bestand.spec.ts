import { DestroyRef, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { BehaviorSubject, of, throwError } from 'rxjs';

import { AuthService, UserInfo } from '../auth/auth.service';
import { EinwurfService } from '../services/einwurf.service';
import { FunktionenService } from '../services/funktionen.service';
import { MeineBeitraegeService } from '../services/meine-beitraege.service';
import { SpielgefuehlService, SpielgefuehlStand } from '../services/spielgefuehl.service';
import { RICHTUNG_MERKER } from '../shared/geraetespeicher-schalter';
import { richtungAusBestand } from './richtung-bestand';
import { RICHTUNG_SCHLUESSEL, RichtungService, fortschrittAusSpielgefuehl } from './richtung.service';

const KIM: UserInfo = { isAuthenticated: true, userId: 'kim', userName: 'Kim', claims: null };
const BESUCHER: UserInfo = { isAuthenticated: false, userId: null, userName: null, claims: null };

function seite(n: number) {
  return of({ results_count: n, results: Array.from({ length: n }, () => ({})), total_records_count: n } as never);
}

describe('Wegweiser beim App-Start: Richtungen aus vorhandenen Daten (Review #1088 Befund 2)', () => {
  let person: BehaviorSubject<UserInfo | null>;
  let einfach: ReturnType<typeof signal<boolean>>;
  let beitraege: jasmine.Spy;
  let einwuerfe: jasmine.Spy;

  function bauen({ eigeneBeitraege = 0, eigeneEinwuerfe = 0, schalter = true, wer = KIM as UserInfo | null, fehler = false } = {}) {
    person = new BehaviorSubject<UserInfo | null>(wer);
    einfach = signal(schalter);
    beitraege = jasmine.createSpy('meineBeitraege').and.callFake(() => seite(eigeneBeitraege));
    einwuerfe = jasmine
      .createSpy('eigeneLaden')
      .and.callFake(() => (fehler ? throwError(() => new Error('503')) : seite(eigeneEinwuerfe)));
    TestBed.configureTestingModule({
      providers: [
        { provide: FunktionenService, useValue: { an: () => einfach.asReadonly(), stand$: () => of(true) } },
        { provide: AuthService, useValue: { userInfo$: person.asObservable() } },
        { provide: MeineBeitraegeService, useValue: { meineBeitraege: beitraege } },
        { provide: EinwurfService, useValue: { eigeneLaden: einwuerfe } },
        { provide: RICHTUNG_MERKER, useValue: true },
      ],
    });
    TestBed.runInInjectionContext(() => richtungAusBestand(TestBed.inject(DestroyRef)));
    TestBed.flushEffects();
    return TestBed.inject(RichtungService);
  }

  beforeEach(() => localStorage.removeItem(RICHTUNG_SCHLUESSEL));
  afterEach(() => localStorage.removeItem(RICHTUNG_SCHLUESSEL));

  it('eigene Beiträge: Fundstücke, Meine und Beitragen stehen auf jeder Seite, ohne Startseite', () => {
    const richtung = bauen({ eigeneBeitraege: 1 });
    expect(richtung.an().has('mitschreiben')).toBeTrue();
    expect(richtung.nav()).toEqual(new Set(['suchen', 'fangkorb', 'meine', 'beitragen']));
    expect(beitraege).toHaveBeenCalledOnceWith(1, 1);
    // Reine Anzeige: kein Neu-Punkt, keine Wahl, nichts im Browser (Jura 17.12.2026)
    expect(richtung.neu().size).toBe(0);
    expect(richtung.jetzt()).toBe('finden');
    expect(localStorage.getItem(RICHTUNG_SCHLUESSEL)).toBeNull();
  });

  it('eigene Fundstücke reichen auch', () => {
    expect(bauen({ eigeneEinwuerfe: 2 }).an().has('mitschreiben')).toBeTrue();
  });

  it('ohne eigene Daten oder bei einem Fehler bleibt Mitschreiben aus', () => {
    expect(bauen().an().has('mitschreiben')).toBeFalse();
    TestBed.resetTestingModule();
    expect(bauen({ fehler: true }).an().has('mitschreiben')).toBeFalse();
  });

  it('ohne Konto oder ohne Schalter fragt nichts', () => {
    bauen({ wer: BESUCHER, eigeneBeitraege: 1 });
    expect(beitraege).not.toHaveBeenCalled();
    TestBed.resetTestingModule();
    const richtung = bauen({ schalter: false, eigeneBeitraege: 1 });
    expect(beitraege).not.toHaveBeenCalled();
    expect(richtung.nav()).toBeNull();
  });

  it('nach Abmelden oder Kontowechsel gilt es je Konto neu', () => {
    const richtung = bauen({ eigeneBeitraege: 1 });
    beitraege.and.callFake(() => seite(0));
    person.next(BESUCHER);
    expect(richtung.an().has('mitschreiben')).toBeFalse();
    person.next({ ...KIM, userId: 'alex' });
    expect(richtung.an().has('mitschreiben')).toBeFalse();
    expect(localStorage.getItem(RICHTUNG_SCHLUESSEL)).toBeNull();
  });

  it('Spielgefühl über „Aus“ oder mit Neu-Frage: Fortschritt in der Navigation, Üben bleibt aus; nichts gespeichert', () => {
    const richtung = bauen();
    const spielgefuehl = TestBed.inject(SpielgefuehlService);
    expect(richtung.nav()?.has('fortschritt')).toBeFalse();
    spielgefuehl.melden({ stufe: 'fuer_mich' } as SpielgefuehlStand);
    expect(richtung.nav()?.has('fortschritt')).toBeTrue();
    expect(richtung.an().has('ueben')).toBeFalse();
    spielgefuehl.melden({ stufe: 'aus' } as SpielgefuehlStand);
    expect(richtung.nav()?.has('fortschritt')).toBeFalse();
    spielgefuehl.melden({ stufe: 'aus', neu_fragen: true } as SpielgefuehlStand);
    expect(richtung.nav()?.has('fortschritt')).toBeTrue();
    expect(richtung.an().has('ueben')).toBeFalse();
    expect(richtung.neu().size).toBe(0);
    expect(localStorage.getItem(RICHTUNG_SCHLUESSEL)).toBeNull();
  });

  it('Üben an (eigenes Tippen): Fortschritt steht weiter in der Navigation, auch mit Spielgefühl „Aus“', () => {
    const richtung = bauen();
    TestBed.inject(SpielgefuehlService).melden({ stufe: 'aus' } as SpielgefuehlStand);
    richtung.waehlen('ueben');
    expect(richtung.an().has('ueben')).toBeTrue();
    expect(richtung.nav()?.has('fortschritt')).toBeTrue();
  });

  it('fortschrittAusSpielgefuehl: nur wirksame Stufe über „Aus“ oder Neu-Frage', () => {
    expect(fortschrittAusSpielgefuehl(undefined)).toBeFalse();
    expect(fortschrittAusSpielgefuehl(null)).toBeFalse();
    expect(fortschrittAusSpielgefuehl({ stufe: null } as SpielgefuehlStand)).toBeFalse();
    expect(fortschrittAusSpielgefuehl({ stufe: 'aus' } as SpielgefuehlStand)).toBeFalse();
    expect(fortschrittAusSpielgefuehl({ stufe: 'rangliste' } as SpielgefuehlStand)).toBeTrue();
    expect(fortschrittAusSpielgefuehl({ stufe: 'fuer_mich', neu_fragen: true } as SpielgefuehlStand)).toBeTrue();
  });
});
