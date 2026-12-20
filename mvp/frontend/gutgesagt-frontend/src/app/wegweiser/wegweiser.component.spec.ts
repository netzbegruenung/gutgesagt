import { TestBed } from '@angular/core/testing';
import { signal } from '@angular/core';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';

import { FunktionenService } from '../services/funktionen.service';
import { RundgangService } from '../rundgang/rundgang.service';
import { RICHTUNG_MERKER } from '../shared/geraetespeicher-schalter';
import { KampagnenwortService } from '../shared/kampagnenwort.service';
import { RichtungService, RICHTUNG_SCHLUESSEL } from './richtung.service';
import { WegweiserComponent } from './wegweiser.component';

describe('WegweiserComponent: drei Perlen wählen die Richtung', () => {
  let starten: jasmine.Spy;
  let ersterSchritt: jasmine.Spy;

  function bauen(angemeldet = true, merker = true) {
    starten = jasmine.createSpy('starten').and.resolveTo();
    ersterSchritt = jasmine.createSpy('ersterSchritt');
    TestBed.configureTestingModule({
      imports: [WegweiserComponent],
      providers: [
        { provide: FunktionenService, useValue: { an: () => signal(true).asReadonly() } },
        { provide: RundgangService, useValue: { starten } },
        { provide: KampagnenwortService, useValue: { ersterSchritt } },
        { provide: RICHTUNG_MERKER, useValue: merker },
        provideHttpClient(),
        provideHttpClientTesting(),
      ],
    });
    const f = TestBed.createComponent(WegweiserComponent);
    f.componentRef.setInput('angemeldet', angemeldet);
    f.detectChanges();
    return f;
  }

  const perlen = (el: HTMLElement) => Array.from(el.querySelectorAll<HTMLButtonElement>('[role="radio"]'));

  beforeEach(() => localStorage.removeItem(RICHTUNG_SCHLUESSEL));
  afterEach(() => localStorage.removeItem(RICHTUNG_SCHLUESSEL));

  it('ist eine radiogroup „Deine Richtung“, Finden gewählt, nichts im Browser gespeichert', () => {
    const f = bauen();
    const el: HTMLElement = f.nativeElement;
    expect(el.querySelector('[role="radiogroup"]')?.getAttribute('aria-label')).toBe('Deine Richtung');
    const [finden, ueben, mitschreiben] = perlen(el);
    expect(finden.getAttribute('aria-checked')).toBe('true');
    expect(finden.tabIndex).toBe(0);
    expect(ueben.getAttribute('aria-checked')).toBe('false');
    expect(ueben.tabIndex).toBe(-1);
    expect(ueben.textContent).toContain('Üben, dazuwählen');
    expect(mitschreiben.querySelector('.plus')).not.toBeNull();
    expect(localStorage.getItem(RICHTUNG_SCHLUESSEL)).toBeNull();
  });

  // Entscheidung Maintainer 19.12.2026: Die Perlen bleiben immer da; ein „×“ zum Wegklicken gibt es nicht mehr
  it('hat mit Konto kein „×“ und nur die drei Perlen als Knöpfe', () => {
    const el: HTMLElement = bauen(true).nativeElement;
    expect(el.querySelector('[data-testid="weg-zu"]')).toBeNull();
    expect(Array.from(el.querySelectorAll('button')).map((b) => b.getAttribute('role'))).toEqual(['radio', 'radio', 'radio']);
    expect(el.textContent).not.toContain('×');
  });

  it('ein Tipp wählt, merkt erst jetzt, startet einmal den Rundgang und sagt, was dazukam', () => {
    const f = bauen();
    const el: HTMLElement = f.nativeElement;
    perlen(el)[2].click();
    f.detectChanges();
    expect(perlen(el)[2].getAttribute('aria-checked')).toBe('true');
    expect(perlen(el)[0].textContent).toContain('Finden, an');
    expect(starten).toHaveBeenCalledOnceWith('richtung-mitschreiben');
    expect(el.querySelector('[role="status"]')?.textContent).toContain('Mitschreiben: Fundstücke, Meine und Beitragen sind dazugekommen.');
    expect(JSON.parse(localStorage.getItem(RICHTUNG_SCHLUESSEL)!)).toEqual({ jetzt: 'mitschreiben', an: ['finden', 'mitschreiben'], gezeigt: ['mitschreiben'] });
    expect(TestBed.inject(RichtungService).neu()).toEqual(new Set(['fangkorb', 'meine', 'beitragen']));

    perlen(el)[0].click();
    perlen(el)[2].click();
    expect(starten.calls.allArgs()).toEqual([['richtung-mitschreiben'], ['richtung-finden']]);
  });

  it('jeder Tipp meldet die Perle als möglichen ersten Weg (k_erster_weg), auch ohne Konto', () => {
    const f = bauen(false);
    const el: HTMLElement = f.nativeElement;
    perlen(el)[1].click();
    perlen(el)[2].click();
    // Nur der erste zählt; das entscheidet KampagnenwortService.
    expect(ersterSchritt.calls.allArgs()).toEqual([['perle_ueben'], ['perle_mitschreiben']]);
  });

  it('ohne Konto öffnet Mitschreiben die Vorschau und lässt die Richtung, wie sie ist', () => {
    const f = bauen(false);
    const el: HTMLElement = f.nativeElement;
    expect(el.querySelector('[data-testid="weg-zu"]')).toBeNull();
    perlen(el)[2].click();
    f.detectChanges();
    expect(starten).toHaveBeenCalledOnceWith('mitmachen');
    expect(perlen(el)[0].getAttribute('aria-checked')).toBe('true');
    expect(localStorage.getItem(RICHTUNG_SCHLUESSEL)).toBeNull();
  });

  it('Pfeiltasten wandern, ohne zu wählen; Leertaste wählt (über den Knopf)', () => {
    const f = bauen();
    const el: HTMLElement = f.nativeElement;
    perlen(el)[0].focus();
    el.querySelector('[role="radiogroup"]')!.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowLeft', bubbles: true }));
    f.detectChanges();
    expect(document.activeElement).toBe(perlen(el)[2]);
    expect(perlen(el)[2].tabIndex).toBe(0);
    expect(perlen(el)[2].getAttribute('aria-checked')).toBe('false');
    expect(starten).not.toHaveBeenCalled();
  });

  it('Pos1 und Ende springen zur ersten und letzten Perle, ohne zu wählen', () => {
    const f = bauen();
    const el: HTMLElement = f.nativeElement;
    const gruppe = el.querySelector('[role="radiogroup"]')!;
    perlen(el)[0].focus();
    const ende = new KeyboardEvent('keydown', { key: 'End', bubbles: true, cancelable: true });
    gruppe.dispatchEvent(ende);
    f.detectChanges();
    expect(ende.defaultPrevented).toBeTrue();
    expect(document.activeElement).toBe(perlen(el)[2]);
    expect(perlen(el)[2].tabIndex).toBe(0);
    gruppe.dispatchEvent(new KeyboardEvent('keydown', { key: 'Home', bubbles: true }));
    f.detectChanges();
    expect(document.activeElement).toBe(perlen(el)[0]);
    expect(perlen(el)[0].getAttribute('aria-checked')).toBe('true');
    expect(perlen(el)[2].getAttribute('aria-checked')).toBe('false');
    expect(starten).not.toHaveBeenCalled();
  });

  it('Not-Aus RICHTUNG_MERKER: die Wahl gilt nur bis zum Neuladen', () => {
    const f = bauen(true, false);
    perlen(f.nativeElement)[1].click();
    expect(TestBed.inject(RichtungService).jetzt()).toBe('ueben');
    expect(localStorage.getItem(RICHTUNG_SCHLUESSEL)).toBeNull();
  });

  it('ein gemerkter Stand gilt beim nächsten App-Start', () => {
    localStorage.setItem(RICHTUNG_SCHLUESSEL, JSON.stringify({ jetzt: 'ueben', an: ['ueben'], gezeigt: ['ueben'] }));
    const f = bauen();
    const [finden, ueben] = perlen(f.nativeElement);
    expect(ueben.getAttribute('aria-checked')).toBe('true');
    expect(finden.textContent).toContain('Finden, an');
    ueben.click();
    expect(starten).not.toHaveBeenCalled();
  });

  // Bedingungen der Jura-Kurzprüfung 17.12.2026 (§ 25 Abs. 2 Nr. 2 TDDDG): erst der Tipp schreibt, nichts
  // geht an den Server, im Schlüssel nur die drei Felder, ohne Kennung und ohne Zeitpunkt
  it('Jura 17.12.: schreibt nur beim Tipp, sendet nichts und merkt nur jetzt, an und gezeigt', () => {
    const f = bauen();
    const http = TestBed.inject(HttpTestingController);
    const el: HTMLElement = f.nativeElement;
    expect(localStorage.getItem(RICHTUNG_SCHLUESSEL)).toBeNull();

    for (const perle of perlen(el)) {
      perle.click();
      f.detectChanges();
    }
    http.expectNone(() => true);
    http.verify();

    const roh = localStorage.getItem(RICHTUNG_SCHLUESSEL)!;
    const stand = JSON.parse(roh) as Record<string, unknown>;
    expect(Object.keys(stand).sort()).toEqual(['an', 'gezeigt', 'jetzt']);
    expect(stand).toEqual({ jetzt: 'mitschreiben', an: ['finden', 'ueben', 'mitschreiben'], gezeigt: ['finden', 'ueben', 'mitschreiben'] });
    // Keine Kennung, kein Zeitpunkt: nur die Namen der Richtungen stehen darin
    expect(roh).not.toMatch(/\d/);
  });
});
