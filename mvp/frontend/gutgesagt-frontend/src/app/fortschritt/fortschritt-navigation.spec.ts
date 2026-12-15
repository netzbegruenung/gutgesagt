import { TestBed } from '@angular/core/testing';
import { BehaviorSubject, Observable, Subject, of } from 'rxjs';
import { distinctUntilChanged, map } from 'rxjs/operators';

import {
  FORTSCHRITT_DOPPELT_MS,
  FORTSCHRITT_NACHLADEN_MS,
  FortschrittStandService,
  punkteSichtbar,
} from './fortschritt-navigation';
import { SpielgefuehlService } from '../services/spielgefuehl.service';
import { PUNKTE_NICHT_GELADEN, UsageTrackingService } from '../services/usage-tracking.service';
import { MeilensteinHinweisService } from '../meine-beitraege/meilenstein-hinweis.service';
import { AuthService, UserInfo } from '../auth/auth.service';

describe('punkteSichtbar', () => {
  it('zeigt Punkte nur mit Stufe ab „Nur für mich“ oder im bisherigen Modell', () => {
    const stand = (stufe: string | null) => ({ stufe }) as any;
    expect(punkteSichtbar(stand('fuer_mich'), 5)).toBeTrue();
    expect(punkteSichtbar(stand('rangliste'), 0)).toBeTrue();
    expect(punkteSichtbar(stand('aus'), 5)).toBeFalse();
    expect(punkteSichtbar(stand(null), 5)).toBeFalse();
    expect(punkteSichtbar(null, 5)).toBeTrue();
    expect(punkteSichtbar(undefined, 5)).toBeFalse();
    expect(punkteSichtbar(stand('rangliste'), null)).toBeFalse();
  });
});

describe('FortschrittStandService', () => {
  let stand$: BehaviorSubject<any>;
  let person$: BehaviorSubject<UserInfo | null>;
  let angezeigt$: Subject<void>;
  let punkteLaden: jasmine.Spy;
  let neueErreichte: jasmine.Spy;
  let spielLaden: jasmine.Spy;

  const KIM: UserInfo = { isAuthenticated: true, userId: 'u1', userName: 'Kim', claims: null };

  function dienst(): FortschrittStandService {
    TestBed.configureTestingModule({
      providers: [
        {
          provide: SpielgefuehlService,
          useValue: {
            stand$,
            stufe$: stand$.pipe(
              map((s: any) => (s === undefined ? undefined : (s?.stufe ?? null))),
              distinctUntilChanged(),
            ) as Observable<any>,
            laden: spielLaden,
          },
        },
        { provide: UsageTrackingService, useValue: { getEigenePunkte: punkteLaden } },
        { provide: MeilensteinHinweisService, useValue: { neueErreichte, angezeigt$ } },
        { provide: AuthService, useValue: { userInfo$: person$ } },
      ],
    });
    return TestBed.inject(FortschrittStandService);
  }

  beforeEach(() => {
    stand$ = new BehaviorSubject<any>({ stufe: 'fuer_mich' });
    person$ = new BehaviorSubject<UserInfo | null>(KIM);
    angezeigt$ = new Subject<void>();
    punkteLaden = jasmine.createSpy('getEigenePunkte').and.returnValue(of({ gesamt: 12, sammelt: true }));
    neueErreichte = jasmine.createSpy('neueErreichte').and.returnValue(of([]));
    spielLaden = jasmine.createSpy('laden').and.callFake(() => {
      stand$.next({ stufe: 'rangliste' });
      return of({ stufe: 'rangliste' });
    });
    jasmine.clock().install();
    jasmine.clock().mockDate(new Date(2026, 11, 1, 12));
  });

  afterEach(() => jasmine.clock().uninstall());

  function letzter<T>(quelle: Observable<T>): T {
    let wert!: T;
    quelle.subscribe((w) => (wert = w)).unsubscribe();
    return wert;
  }

  it('liefert die Punkte, solange sie mit der Stufe zählen, still abgefragt', () => {
    const d = dienst();
    d.aktualisieren(true);
    expect(letzter(d.punkte$)).toBe(12);
    // Still: kein Sprung zur Anmeldung bei 401, die Navigation fragt auch auf öffentlichen Seiten
    expect(punkteLaden).toHaveBeenCalledWith(true);
    expect(neueErreichte).toHaveBeenCalledWith(true);

    stand$.next({ stufe: 'aus' });
    expect(letzter(d.punkte$)).toBeNull();
  });

  it('fragt bei Spielgefühl aus oder offen gar nicht nach Punkten und Meilensteinen', () => {
    stand$.next({ stufe: 'aus' });
    const d = dienst();
    d.aktualisieren(true);
    stand$.next({ stufe: null });
    jasmine.clock().tick(FORTSCHRITT_NACHLADEN_MS);
    d.aktualisieren();

    expect(punkteLaden).not.toHaveBeenCalled();
    expect(neueErreichte).not.toHaveBeenCalled();
  });

  it('fragt im bisherigen Modell (Schalter aus, Stand null) wie bisher', () => {
    stand$.next(null);
    const d = dienst();
    d.aktualisieren(true);

    expect(punkteLaden).toHaveBeenCalledTimes(1);
  });

  it('nimmt keine Punkte für Konten, die nicht sammeln, und behält bei Fehlern den Stand', () => {
    const d = dienst();
    d.aktualisieren(true);
    punkteLaden.and.returnValue(of(PUNKTE_NICHT_GELADEN));
    jasmine.clock().tick(FORTSCHRITT_DOPPELT_MS);
    d.aktualisieren(true);
    expect(letzter(d.punkte$)).toBe(12);

    punkteLaden.and.returnValue(of({ gesamt: 3, sammelt: false }));
    jasmine.clock().tick(FORTSCHRITT_DOPPELT_MS);
    d.aktualisieren(true);
    expect(letzter(d.punkte$)).toBeNull();
  });

  it('meldet, sobald Punkte und Level feststehen: mit der Antwort, nach einem Fehler, ohne Punkte sofort', () => {
    const antwort$ = new Subject<any>();
    punkteLaden.and.returnValue(antwort$);
    const d = dienst();
    d.aktualisieren(true);
    expect(letzter(d.punkteGeklaert$)).toBeFalse();
    antwort$.next(PUNKTE_NICHT_GELADEN);
    expect(letzter(d.punkteGeklaert$)).toBeTrue();

    person$.next({ ...KIM, userId: 'u2' });
    expect(letzter(d.punkteGeklaert$)).withContext('anderes Konto').toBeFalse();
    stand$.next({ stufe: 'aus' });
    expect(letzter(d.punkteGeklaert$)).withContext('Spielgefühl aus').toBeTrue();
  });

  it('fragt beim Seitenwechsel höchstens alle FORTSCHRITT_NACHLADEN_MS, beim Öffnen einer Seite nicht doppelt', () => {
    const d = dienst();
    d.aktualisieren();
    d.aktualisieren();
    d.aktualisieren(true);
    expect(punkteLaden).toHaveBeenCalledTimes(1);

    jasmine.clock().tick(FORTSCHRITT_DOPPELT_MS);
    d.aktualisieren(true);
    expect(punkteLaden).toHaveBeenCalledTimes(2);

    jasmine.clock().tick(FORTSCHRITT_NACHLADEN_MS);
    d.aktualisieren();
    expect(punkteLaden).toHaveBeenCalledTimes(3);
  });

  it('lädt einen unbekannten Spielgefühl-Stand erst, dann einmal die Punkte', () => {
    stand$.next(undefined);
    const d = dienst();
    d.aktualisieren(true);

    expect(spielLaden).toHaveBeenCalledOnceWith(true);
    expect(punkteLaden).toHaveBeenCalledTimes(1);
    expect(letzter(d.punkte$)).toBe(12);
  });

  it('fragt sofort neu, wenn die Person die Stufe ändert', () => {
    const d = dienst();
    d.aktualisieren(true);
    stand$.next({ stufe: 'rangliste' });
    expect(punkteLaden).toHaveBeenCalledTimes(2);
  });

  it('vergisst beim Kontowechsel ohne Neuladen Punkte und Meilenstein-Punkt und fragt dann frisch', () => {
    neueErreichte.and.returnValue(of([{ kennung: 'einwurf-1' }]));
    const d = dienst();
    d.aktualisieren(true);
    expect(letzter(d.punkte$)).toBe(12);

    person$.next(null);
    expect(letzter(d.punkte$)).toBeNull();
    expect(letzter(d.neuerMeilenstein$)).toBeFalse();

    person$.next({ ...KIM, userId: 'u2' });
    d.aktualisieren();
    expect(punkteLaden).toHaveBeenCalledTimes(2);
  });

  describe('neuer Meilenstein', () => {
    it('meldet erreichte, noch nicht angezeigte Meilensteine aus dem Merker, bis sie gesehen sind', () => {
      neueErreichte.and.returnValue(of([{ kennung: 'einwurf-1' }]));
      const d = dienst();
      d.aktualisieren(true);
      expect(letzter(d.neuerMeilenstein$)).toBeTrue();

      d.meilensteineGesehen();
      expect(letzter(d.neuerMeilenstein$)).toBeFalse();
    });

    it('geht aus, sobald die Snackbar „Meilenstein erreicht“ sie angezeigt hat', () => {
      neueErreichte.and.returnValue(of([{ kennung: 'einwurf-1' }]));
      const d = dienst();
      d.aktualisieren(true);

      angezeigt$.next();
      expect(letzter(d.neuerMeilenstein$)).toBeFalse();
    });
  });
});
