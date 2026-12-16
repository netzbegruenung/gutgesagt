import { fakeAsync, tick } from '@angular/core/testing';
import { NEVER, Subject, defer, of } from 'rxjs';

import { LADE_TIMEOUT_MS, LadeWiederholung, WIEDERHOLUNG_MS, lohntWiederholung, mitNachladen, nurUnbeantwortet } from './lade-wiederholung';

describe('LadeWiederholung', () => {
  it('plant nach einem lohnenden Fehler einen Versuch, den Erfolg wieder abraeumt', fakeAsync(() => {
    const ende$ = new Subject<void>();
    const wiederholung = new LadeWiederholung(ende$);
    const laden = jasmine.createSpy('laden');

    expect(wiederholung.fehlgeschlagen({ status: 503 }, laden)).toBeTrue();
    wiederholung.erfolg();
    tick(WIEDERHOLUNG_MS[WIEDERHOLUNG_MS.length - 1]);
    window.dispatchEvent(new Event('online'));

    expect(laden).not.toHaveBeenCalled();
    ende$.next();
  }));

  it('fragt im versteckten Reiter nicht weiter und holt den Versuch beim Sichtbarwerden sofort nach', fakeAsync(() => {
    let sichtbarkeit: DocumentVisibilityState = 'hidden';
    spyOnProperty(document, 'visibilityState', 'get').and.callFake(() => sichtbarkeit);
    const ende$ = new Subject<void>();
    const wiederholung = new LadeWiederholung(ende$);
    const laden = jasmine.createSpy('laden');
    wiederholung.fehlgeschlagen({ status: 503 }, laden);

    tick(WIEDERHOLUNG_MS[WIEDERHOLUNG_MS.length - 1]);
    expect(laden).not.toHaveBeenCalled();

    sichtbarkeit = 'visible';
    document.dispatchEvent(new Event('visibilitychange'));
    expect(laden).toHaveBeenCalledTimes(1);
    ende$.next();
  }));

  it('wiederholt nur ohne Status, bei 0, 408, 429 und 5xx', () => {
    expect([undefined, 0, 408, 429, 500, 503].map((status) => lohntWiederholung(status === undefined ? new Error('x') : { status }))).toEqual([
      true, true, true, true, true, true,
    ]);
    expect([400, 401, 403, 404].map((status) => lohntWiederholung({ status }))).toEqual([false, false, false, false]);
  });

  it('streut die Abstaende auf Wunsch, ohne Streuung wie bisher fest', fakeAsync(() => {
    const ende$ = new Subject<void>();
    const laden = jasmine.createSpy('laden');
    // zufall 0: 30 % frueher
    const frueh = new LadeWiederholung(ende$, { streuung: 0.3, zufall: () => 0 });
    frueh.fehlgeschlagen({ status: 503 }, laden);
    tick(WIEDERHOLUNG_MS[0] * 0.7 - 1);
    expect(laden).not.toHaveBeenCalled();
    tick(1);
    expect(laden).toHaveBeenCalledTimes(1);

    // zufall 1: 30 % spaeter
    const spaet = new LadeWiederholung(ende$, { streuung: 0.3, zufall: () => 1 });
    spaet.fehlgeschlagen({ status: 503 }, laden);
    tick(WIEDERHOLUNG_MS[0] * 1.3 - 1);
    expect(laden).toHaveBeenCalledTimes(1);
    tick(1);
    expect(laden).toHaveBeenCalledTimes(2);

    const fest = new LadeWiederholung(ende$);
    fest.fehlgeschlagen({ status: 503 }, laden);
    tick(WIEDERHOLUNG_MS[0]);
    expect(laden).toHaveBeenCalledTimes(3);
    ende$.next();
  }));
});

describe('mitNachladen', () => {
  it('gibt eine hängende Anfrage nach LADE_TIMEOUT_MS auf und versucht es erneut', fakeAsync(() => {
    let versuche = 0;
    const quelle = defer(() => (++versuche === 1 ? NEVER : of('da')));
    const werte: (string | null)[] = [];
    const abo = mitNachladen(quelle, null, { streuung: 0 }).subscribe((w) => werte.push(w));

    tick(LADE_TIMEOUT_MS);
    expect(werte).toEqual([null]);
    tick(WIEDERHOLUNG_MS[0]);
    expect(versuche).toBe(2);
    expect(werte).toEqual([null, 'da']);
    abo.unsubscribe();
  }));

  it('mit nurUnbeantwortet: kein neuer Versuch nach Timeout', fakeAsync(() => {
    let versuche = 0;
    const abo = mitNachladen(defer(() => (versuche++, NEVER)), null, { streuung: 0, lohnt: nurUnbeantwortet }).subscribe();
    tick(LADE_TIMEOUT_MS + WIEDERHOLUNG_MS[4]);
    expect(versuche).toBe(1);
    abo.unsubscribe();
  }));
});

describe('nurUnbeantwortet', () => {
  it('nur bei 0 und 429', () => {
    expect([0, 429].map((status) => nurUnbeantwortet({ status }))).toEqual([true, true]);
    expect([408, 500, 502, 503, 403].map((status) => nurUnbeantwortet({ status }))).toEqual([false, false, false, false, false]);
    expect(nurUnbeantwortet(new Error('timeout'))).toBeFalse();
  });
});
