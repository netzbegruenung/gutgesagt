import { TestBed } from '@angular/core/testing';
import { Router } from '@angular/router';
import { NEVER, Subject, of, throwError } from 'rxjs';

import { EinwurfService } from '../services/einwurf.service';
import { MitschreibenLandungComponent, zaehlen } from './mitschreiben-landung.component';

describe('MitschreibenLandungComponent: nächster offener Schritt', () => {
  let navigieren: jasmine.Spy;

  function landen(eigeneLaden: () => unknown): void {
    TestBed.configureTestingModule({
      imports: [MitschreibenLandungComponent],
      providers: [{ provide: EinwurfService, useValue: { eigeneLaden } }],
    });
    navigieren = spyOn(TestBed.inject(Router), 'navigateByUrl').and.resolveTo(true);
    TestBed.createComponent(MitschreibenLandungComponent).detectChanges();
  }

  const seite = (...status: string[]) => of({ results: status.map((s) => ({ status: s })), results_count: status.length, total_records_count: status.length });

  it('zählt offene Funde und Funde mit Satz, Verworfenes und Fertiges nicht', () => {
    expect(zaehlen([{ status: 'open' }, { status: 'in_progress' }, { status: 'discarded' }, { status: 'processed' }])).toEqual({ offen: 1, mitSatz: 1 });
  });

  it('Funde ohne Satz: Satz (Fangkorb), ersetzt sich im Verlauf', () => {
    landen(() => seite('open', 'in_progress'));
    expect(navigieren).toHaveBeenCalledOnceWith('/fangkorb', { replaceUrl: true });
  });

  it('Satz ohne Antwort: Antwort', () => {
    landen(() => seite('in_progress', 'processed'));
    expect(navigieren).toHaveBeenCalledOnceWith('/contributions', { replaceUrl: true });
  });

  it('sonst und bei einem Fehler: Fund', () => {
    landen(() => seite('processed'));
    expect(navigieren).toHaveBeenCalledOnceWith('/mitschreiben/fund', { replaceUrl: true });
    TestBed.resetTestingModule();
    landen(() => throwError(() => new Error('weg')));
    expect(navigieren).toHaveBeenCalledOnceWith('/mitschreiben/fund', { replaceUrl: true });
  });

  it('holt niemanden zurück, wenn die Seite schon verlassen ist und die Antwort spät kommt', () => {
    const antwort = new Subject<unknown>();
    TestBed.configureTestingModule({
      imports: [MitschreibenLandungComponent],
      providers: [{ provide: EinwurfService, useValue: { eigeneLaden: () => antwort } }],
    });
    navigieren = spyOn(TestBed.inject(Router), 'navigateByUrl').and.resolveTo(true);
    const f = TestBed.createComponent(MitschreibenLandungComponent);
    f.detectChanges();
    f.destroy();
    antwort.next({ results: [{ status: 'open' }], results_count: 1, total_records_count: 1 });
    antwort.complete();
    expect(navigieren).not.toHaveBeenCalled();
  });

  it('wartet, solange der Server nicht antwortet', () => {
    landen(() => NEVER);
    expect(navigieren).not.toHaveBeenCalled();
  });
});
