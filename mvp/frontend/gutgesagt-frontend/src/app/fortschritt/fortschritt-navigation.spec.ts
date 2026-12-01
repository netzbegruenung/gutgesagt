import { TestBed } from '@angular/core/testing';
import { BehaviorSubject, Observable, of } from 'rxjs';
import { distinctUntilChanged, map } from 'rxjs/operators';

import { FORTSCHRITT_NACHLADEN_MS, FortschrittStandService, punkteSichtbar } from './fortschritt-navigation';
import { SpielgefuehlService } from '../services/spielgefuehl.service';
import { PUNKTE_NICHT_GELADEN, UsageTrackingService } from '../services/usage-tracking.service';
import { MeilensteinHinweisService } from '../meine-beitraege/meilenstein-hinweis.service';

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
  let punkteLaden: jasmine.Spy;
  let neueErreichte: jasmine.Spy;
  let spielLaden: jasmine.Spy;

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
        { provide: MeilensteinHinweisService, useValue: { neueErreichte } },
      ],
    });
    return TestBed.inject(FortschrittStandService);
  }

  beforeEach(() => {
    stand$ = new BehaviorSubject<any>({ stufe: 'fuer_mich' });
    punkteLaden = jasmine.createSpy('getEigenePunkte').and.returnValue(of({ gesamt: 12, sammelt: true }));
    neueErreichte = jasmine.createSpy('neueErreichte').and.returnValue(of([]));
    spielLaden = jasmine.createSpy('laden').and.returnValue(of(null));
  });

  function letzter<T>(quelle: Observable<T>): T {
    let wert!: T;
    quelle.subscribe((w) => (wert = w)).unsubscribe();
    return wert;
  }

  it('liefert die Punkte, solange sie mit der Stufe zählen', () => {
    const d = dienst();
    d.aktualisieren(true);
    expect(letzter(d.punkte$)).toBe(12);

    stand$.next({ stufe: 'aus' });
    expect(letzter(d.punkte$)).toBeNull();
  });

  it('nimmt keine Punkte für Konten, die nicht sammeln, und behält bei Fehlern den Stand', () => {
    const d = dienst();
    d.aktualisieren(true);
    punkteLaden.and.returnValue(of(PUNKTE_NICHT_GELADEN));
    d.aktualisieren(true);
    expect(letzter(d.punkte$)).toBe(12);

    punkteLaden.and.returnValue(of({ gesamt: 3, sammelt: false }));
    d.aktualisieren(true);
    expect(letzter(d.punkte$)).toBeNull();
  });

  it('fragt beim Seitenwechsel höchstens alle FORTSCHRITT_NACHLADEN_MS', () => {
    jasmine.clock().install();
    jasmine.clock().mockDate(new Date(2026, 11, 1, 12));
    try {
      const d = dienst();
      d.aktualisieren();
      d.aktualisieren();
      expect(punkteLaden).toHaveBeenCalledTimes(1);

      jasmine.clock().tick(FORTSCHRITT_NACHLADEN_MS);
      d.aktualisieren();
      expect(punkteLaden).toHaveBeenCalledTimes(2);
    } finally {
      jasmine.clock().uninstall();
    }
  });

  it('lädt den Spielgefühl-Stand nur, solange er unbekannt ist', () => {
    stand$.next(undefined);
    const d = dienst();
    d.aktualisieren(true);
    expect(spielLaden).toHaveBeenCalledOnceWith(true);

    stand$.next({ stufe: 'rangliste' });
    spielLaden.calls.reset();
    d.aktualisieren(true);
    expect(spielLaden).not.toHaveBeenCalled();
  });

  it('fragt sofort neu, wenn sich die Stufe ändert', () => {
    dienst();
    stand$.next({ stufe: 'rangliste' });
    expect(punkteLaden).toHaveBeenCalledTimes(1);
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

    it('meldet nichts, solange Punkte nicht zählen', () => {
      neueErreichte.and.returnValue(of([{ kennung: 'einwurf-1' }]));
      stand$.next({ stufe: 'aus' });
      const d = dienst();
      d.aktualisieren(true);
      expect(letzter(d.neuerMeilenstein$)).toBeFalse();
    });
  });
});
