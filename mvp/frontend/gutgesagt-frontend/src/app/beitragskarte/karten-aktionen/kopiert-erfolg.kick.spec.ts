import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';

import { KopiertErfolgComponent } from './kopiert-erfolg.component';
import { KopiertErfolgStelle } from './kopiert-erfolg-stelle';

/**
 * Der Kick nach dem ersten Kopieren (Pacing des Einstiegs, 14.12.2026): Beim ersten Kasten
 * des Besuchs wächst im Kasten der Keim, auch ohne Konto; danach nie wieder in diesem Besuch.
 * Gemerkt nur im Arbeitsspeicher.
 */
describe('Kick nach dem ersten Kopieren', () => {
  beforeEach(() => TestBed.configureTestingModule({ providers: [provideRouter([])] }));

  it('nur das erste Kopieren des Besuchs bekommt den Kick, auch nicht dieselbe Karte erneut', () => {
    const stelle = TestBed.inject(KopiertErfolgStelle);
    const a = {};
    const b = {};

    expect(stelle.kick(a)).toBeFalse();
    stelle.zeigen(a);
    expect(stelle.kick(a)).toBeTrue();
    expect(stelle.kick(b)).toBeFalse();

    stelle.zeigen(b);
    expect(stelle.kick(a)).toBeFalse();
    expect(stelle.kick(b)).toBeFalse();

    stelle.zeigen(a);
    expect(stelle.kick(a)).toBeFalse();
  });

  it('ein geschlossener Kasten zeigt keinen Kick mehr', () => {
    const stelle = TestBed.inject(KopiertErfolgStelle);
    const a = {};
    stelle.zeigen(a);
    stelle.schliessen(a);
    expect(stelle.kick(a)).toBeFalse();
  });

  it('nichts davon landet im Browser-Speicher', () => {
    const vorher = { lokal: localStorage.length, sitzung: sessionStorage.length };
    const stelle = TestBed.inject(KopiertErfolgStelle);
    stelle.zeigen({});
    expect(localStorage.length).toBe(vorher.lokal);
    expect(sessionStorage.length).toBe(vorher.sitzung);
  });

  for (const kick of [true, false]) {
    it(`der Kasten zeigt den Keim ${kick ? 'beim Kick' : 'sonst nicht'}, ohne zusätzlichen Text`, () => {
      const fixture = TestBed.createComponent(KopiertErfolgComponent);
      fixture.componentRef.setInput('sichtbar', true);
      fixture.componentRef.setInput('kick', kick);
      fixture.detectChanges();

      const el = fixture.nativeElement as HTMLElement;
      const keim = el.querySelector('[data-testid="kopiert-kick"]');
      expect(!!keim).toBe(kick);
      if (keim) {
        expect(keim.getAttribute('aria-hidden')).toBe('true');
      }
      expect(el.querySelector('.erfolg-satz')!.textContent!.trim()).toBe('Kopiert.');
    });
  }
});
