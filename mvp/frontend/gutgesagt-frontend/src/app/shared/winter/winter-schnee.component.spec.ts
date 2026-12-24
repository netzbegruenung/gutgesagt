import { ComponentFixture, TestBed, fakeAsync, tick } from '@angular/core/testing';
import { NavigationEnd, Router } from '@angular/router';
import { Subject } from 'rxjs';
import { GESTOEBER_MS, WinterSchneeComponent } from './winter-schnee.component';

describe('WinterSchneeComponent', () => {
  let ereignisse: Subject<unknown>;
  let fixture: ComponentFixture<WinterSchneeComponent>;

  beforeEach(() => {
    ereignisse = new Subject();
    TestBed.configureTestingModule({ providers: [{ provide: Router, useValue: { events: ereignisse } }] });
  });

  /** Nur innerhalb von fakeAsync: Dort stellt mockDate die Uhr der Testzone. */
  function starteAm(datum: Date): void {
    jasmine.clock().mockDate(datum);
    fixture = TestBed.createComponent(WinterSchneeComponent);
    fixture.detectChanges();
  }

  function warte(ms: number): void {
    tick(ms);
    fixture.detectChanges();
  }

  function seitenwechsel(): void {
    ereignisse.next(new NavigationEnd(1, '/ueben', '/ueben'));
    fixture.detectChanges();
  }

  function element(testid: string): HTMLElement | null {
    return (fixture.nativeElement as HTMLElement).querySelector(`[data-testid="${testid}"]`);
  }

  const heiligabend = new Date(2026, 11, 24, 18);

  it('stöbert nach dem Start, verborgen für Screenreader und ohne Klicks zu fangen', fakeAsync(() => {
    starteAm(heiligabend);
    const gestoeber = element('winter-gestoeber')!;

    for (const ebene of [gestoeber, element('winter-schein')!]) {
      expect(ebene.getAttribute('aria-hidden')).toBe('true');
      expect(getComputedStyle(ebene).pointerEvents).toBe('none');
    }
    expect(gestoeber.children.length).toBeGreaterThan(0);
    expect(gestoeber.children.length).toBeLessThanOrEqual(24);
    warte(GESTOEBER_MS);
  }));

  it('hört vor fünf Sekunden auf, der Schein bleibt', fakeAsync(() => {
    expect(GESTOEBER_MS).toBeLessThanOrEqual(5000);
    starteAm(heiligabend);

    warte(GESTOEBER_MS - 1);
    expect(element('winter-gestoeber')).not.toBeNull();
    warte(1);
    expect(element('winter-gestoeber')).toBeNull();
    expect(element('winter-schein')).not.toBeNull();
  }));

  it('stöbert nach einem Seitenwechsel neu', fakeAsync(() => {
    starteAm(heiligabend);
    warte(GESTOEBER_MS);

    seitenwechsel();
    expect(element('winter-gestoeber')).not.toBeNull();
    warte(GESTOEBER_MS);
    expect(element('winter-gestoeber')).toBeNull();
  }));

  it('verlängert ein laufendes Gestöber durch Seitenwechsel nicht', fakeAsync(() => {
    starteAm(heiligabend);
    warte(3000);

    seitenwechsel();
    warte(GESTOEBER_MS - 3000);
    expect(element('winter-gestoeber')).toBeNull();
  }));

  it('hört in einer offen gelassenen App nach dem Zeitfenster auf', fakeAsync(() => {
    starteAm(new Date(2027, 0, 1, 23, 59));
    warte(GESTOEBER_MS);

    jasmine.clock().mockDate(new Date(2027, 0, 2, 8));
    seitenwechsel();
    expect(element('winter-gestoeber')).toBeNull();
    expect(element('winter-schein')).toBeNull();
  }));

  it('bleibt außerhalb des Zeitfensters ganz weg', fakeAsync(() => {
    starteAm(new Date(2027, 0, 2));
    seitenwechsel();

    expect(element('winter-gestoeber')).toBeNull();
    expect(element('winter-schein')).toBeNull();
  }));

  it('räumt den Timer beim Abbau auf', fakeAsync(() => {
    starteAm(heiligabend);
    // Ohne clearTimeout scheitert fakeAsync am offenen Timer
    fixture.destroy();
  }));
});
