import { TestBed } from '@angular/core/testing';
import { WinterSchneeComponent } from './winter-schnee.component';

describe('WinterSchneeComponent', () => {
  beforeEach(() => jasmine.clock().install());
  afterEach(() => jasmine.clock().uninstall());

  function ebeneAm(datum: Date): HTMLElement | null {
    jasmine.clock().mockDate(datum);
    const fixture = TestBed.createComponent(WinterSchneeComponent);
    fixture.detectChanges();
    return (fixture.nativeElement as HTMLElement).querySelector('[data-testid="winter-schnee"]');
  }

  it('schneit im Zeitfenster, verborgen für Screenreader und ohne Klicks zu fangen', () => {
    const ebene = ebeneAm(new Date(2026, 11, 24, 18))!;

    expect(ebene.getAttribute('aria-hidden')).toBe('true');
    expect(getComputedStyle(ebene).pointerEvents).toBe('none');
    expect(ebene.children.length).toBeGreaterThan(0);
    expect(ebene.children.length).toBeLessThanOrEqual(24);
  });

  it('fehlt außerhalb des Zeitfensters', () => {
    expect(ebeneAm(new Date(2027, 0, 2))).toBeNull();
  });
});
