import { TestBed } from '@angular/core/testing';
import { signal } from '@angular/core';

import { FunktionenService } from '../services/funktionen.service';
import { START_EINFACH, WegService } from './weg.service';

describe('WegService: nur der Schalter, nichts im Browser (seit 19.12.2026 ohne „×“)', () => {
  const schalter = signal(false);
  const an = jasmine.createSpy('an').and.callFake(() => schalter.asReadonly());

  beforeEach(() => {
    schalter.set(false);
    TestBed.configureTestingModule({ providers: [{ provide: FunktionenService, useValue: { an } }] });
  });
  afterEach(() => TestBed.resetTestingModule());

  it('folgt dem Schalter start_einfach ohne Neuladen und schreibt nichts in den Browser', () => {
    const vorher = Object.keys(localStorage).filter((k) => k.startsWith('gutgesagt-'));
    const weg = TestBed.inject(WegService);
    expect(an).toHaveBeenCalledWith(START_EINFACH);
    expect(weg.an()).toBeFalse();
    schalter.set(true);
    expect(weg.an()).toBeTrue();
    expect(Object.keys(localStorage).filter((k) => k.startsWith('gutgesagt-'))).toEqual(vorher);
  });
});
