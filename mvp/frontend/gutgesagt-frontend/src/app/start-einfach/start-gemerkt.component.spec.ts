import { ComponentFixture, TestBed } from '@angular/core/testing';
import { WritableSignal, signal } from '@angular/core';
import { Router, provideRouter } from '@angular/router';
import { of, throwError } from 'rxjs';

import { ContentService } from '../services/content.service';
import { Gemerkt, MerklisteService } from '../services/merkliste.service';
import { GEMERKT_HOECHSTENS, StartGemerktComponent } from './start-gemerkt.component';

describe('StartGemerktComponent: Abschnitt „Gemerkt“ auf dem Finden-Start', () => {
  let fixture: ComponentFixture<StartGemerktComponent>;
  let eintraege: WritableSignal<Gemerkt[]>;
  let bereit: WritableSignal<boolean>;
  let laden: jasmine.Spy;

  const beitrag = (id: string) => ({ id, content_type: 'generic_text', title: `Titel ${id}`, text: 'Text', created: '2026-11-01T00:00:00Z', aussage: { text: `Aussage ${id}` } });

  function starten(liste: Gemerkt[], istBereit = true, url?: string): HTMLElement {
    eintraege = signal(liste);
    bereit = signal(istBereit);
    laden = jasmine.createSpy('laden').and.callFake(() => of(eintraege()));
    TestBed.configureTestingModule({
      imports: [StartGemerktComponent],
      providers: [
        provideRouter([]),
        { provide: MerklisteService, useValue: { eintraege: eintraege.asReadonly(), bereit: () => bereit(), laden } },
        {
          provide: ContentService,
          useValue: { beitragLaden: (id: string) => (id === 'weg' ? throwError(() => ({ status: 404 })) : of(beitrag(id))) },
        },
      ],
    });
    if (url) spyOnProperty(TestBed.inject(Router), 'url', 'get').and.returnValue(url);
    fixture = TestBed.createComponent(StartGemerktComponent);
    fixture.detectChanges();
    fixture.detectChanges();
    return fixture.nativeElement;
  }

  const eintrag = (id: string, sichtbar?: boolean): Gemerkt => ({ content_id: id, gemerkt_am: '2026-12-01T10:00:00Z', sichtbar });

  it('zeigt die zuletzt gemerkten Antworten als Karten mit Aussage und „Antwort ansehen“, in der Reihenfolge der Merkliste', () => {
    const el = starten([eintrag('b'), eintrag('a')]);
    const karten = Array.from(el.querySelectorAll<HTMLAnchorElement>('[data-testid="gemerkt-karte"]'));
    expect(karten.map((k) => k.getAttribute('href'))).toEqual(['/beitrag/b', '/beitrag/a']);
    expect(karten[0].textContent).toContain('Aussage b');
    expect(karten[0].textContent).toContain('Antwort ansehen');
    expect(el.querySelector('h2')?.textContent).toBe('Gemerkt');
  });

  it('zeigt höchstens drei, nichts Gesperrtes und nichts, was nicht mehr da ist', () => {
    const el = starten([eintrag('weg'), eintrag('gesperrt', false), eintrag('a'), eintrag('b'), eintrag('c'), eintrag('d')]);
    const ids = Array.from(el.querySelectorAll('[data-testid="gemerkt-karte"]')).map((k) => k.getAttribute('href'));
    expect(ids.length).toBeLessThanOrEqual(GEMERKT_HOECHSTENS);
    expect(ids).not.toContain('/beitrag/weg');
    expect(ids).not.toContain('/beitrag/gesperrt');
  });

  it('füllt auf drei auf, wenn eine Antwort fehlt', () => {
    const el = starten([eintrag('weg'), eintrag('a'), eintrag('b'), eintrag('c')]);
    const ids = Array.from(el.querySelectorAll('[data-testid="gemerkt-karte"]')).map((k) => k.getAttribute('href'));
    expect(ids).toEqual(['/beitrag/a', '/beitrag/b', '/beitrag/c']);
  });

  it('rollt bei #gemerkt nach dem Laden zum Abschnitt, sonst nicht', async () => {
    const rollen = spyOn(Element.prototype, 'scrollIntoView');
    starten([eintrag('a')], true, '/search#gemerkt');
    await fixture.whenStable();
    fixture.detectChanges();
    expect(rollen).toHaveBeenCalledTimes(1);
    TestBed.resetTestingModule();
    rollen.calls.reset();
    starten([eintrag('a')], true, '/search');
    await fixture.whenStable();
    expect(rollen).not.toHaveBeenCalled();
  });

  it('steht nichts da ohne Einträge', () => {
    const el = starten([]);
    expect(el.querySelector('[data-testid="gemerkt"]')).toBeNull();
  });

  it('fragt die Merkliste nicht, solange Schalter oder Einwilligung fehlen', () => {
    const el = starten([eintrag('a')], false);
    expect(laden).not.toHaveBeenCalled();
    expect(el.querySelector('[data-testid="gemerkt"]')).toBeNull();
  });
});
