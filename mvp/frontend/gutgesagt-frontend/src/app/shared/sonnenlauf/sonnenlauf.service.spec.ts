import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';

import { FarbschemaService } from '../../services/farbschema.service';
import { ABEND_MS } from './sonnenlauf-bild';
import { SonnenlaufService } from './sonnenlauf.service';

describe('SonnenlaufService', () => {
  const html = document.documentElement;
  let dunkel: ReturnType<typeof signal<boolean>>;
  let umschalten: jasmine.Spy;
  let knopf: HTMLButtonElement;
  let himmel: HTMLElement;
  let wenigerBewegung: boolean;
  let start: jasmine.Spy;
  let ueberspringen: jasmine.Spy;
  let wechsel: () => void;
  let bereit: () => void;
  let animationen: { playbackRate: number; currentTime: number; onfinish: (() => void) | null; cancel: jasmine.Spy }[];
  let ablehnen: () => void;
  let fertig: () => void;

  function animation(): Animation {
    const a = { playbackRate: 1, currentTime: 900, onfinish: null, cancel: jasmine.createSpy('cancel') };
    animationen.push(a);
    return a as unknown as Animation;
  }

  function dienst(): SonnenlaufService {
    const d = TestBed.inject(SonnenlaufService);
    d.himmel = himmel;
    return d;
  }

  /** Der Browser ruft den Wechsel auf und meldet die Ebenen als bereit. */
  async function ersterSchritt(): Promise<void> {
    wechsel();
    bereit();
    await Promise.resolve();
    await Promise.resolve();
  }

  beforeEach(() => {
    dunkel = signal(false);
    umschalten = jasmine.createSpy('umschalten').and.callFake(() => dunkel.update((d) => !d));
    TestBed.configureTestingModule({
      providers: [{ provide: FarbschemaService, useValue: { dunkel, umschalten } }],
    });
    knopf = document.body.appendChild(document.createElement('button'));
    knopf.innerHTML = '<img class="zeichen" alt=""><img class="zeichen" alt="">';
    himmel = document.body.appendChild(document.createElement('div'));
    himmel.innerHTML = '<div class="grund grund--tag"></div><div class="grund grund--nacht"></div><div class="ball"></div>';
    wenigerBewegung = false;
    animationen = [];
    const echt = window.matchMedia.bind(window);
    spyOn(window, 'matchMedia').and.callFake((frage: string) =>
      frage.includes('reduced-motion') ? ({ matches: wenigerBewegung } as MediaQueryList) : echt(frage),
    );
    spyOnProperty(document, 'visibilityState').and.returnValue('visible');
    ueberspringen = jasmine.createSpy('skipTransition');
    start = spyOn(document, 'startViewTransition').and.callFake(((rueckruf: () => void) => {
      wechsel = rueckruf;
      return {
        ready: new Promise<void>((r, n) => {
          bereit = r;
          ablehnen = () => n(new Error('nicht sichtbar'));
        }),
        finished: new Promise<void>((r) => (fertig = r)),
        skipTransition: ueberspringen,
      } as unknown as ViewTransition;
    }) as never);
    spyOn(html, 'animate').and.callFake(animation);
    spyOn(HTMLElement.prototype, 'animate').and.callFake(animation);
  });

  afterEach(() => {
    dienst().beenden();
    knopf.remove();
    himmel.remove();
  });

  it('läuft nicht beim Laden und nicht beim Wechsel durch das Gerät', () => {
    dienst();
    dunkel.set(true);
    expect(start).not.toHaveBeenCalled();
    expect(dienst().dunkel()).toBeTrue();
  });

  it('wechselt bei „weniger Bewegung“ sofort', () => {
    wenigerBewegung = true;
    dienst().umschalten(knopf);
    expect(start).not.toHaveBeenCalled();
    expect(dunkel()).toBeTrue();
  });

  it('wechselt ohne View Transitions sofort', () => {
    Object.defineProperty(document, 'startViewTransition', { value: undefined, configurable: true, writable: true });
    dienst().umschalten(knopf);
    expect(dunkel()).toBeTrue();
    expect(html.classList).not.toContain('gg-lauf');
  });

  it('nimmt ins alte Bild nur den Inhalt ohne Umschalter und bewegt danach Kante und Sonne', async () => {
    dienst().umschalten(knopf);
    expect(html.classList).toContain('gg-vorher');
    await ersterSchritt();
    expect(html.classList).not.toContain('gg-vorher');
    const kante = (html.animate as jasmine.Spy).calls.mostRecent().args[1] as KeyframeAnimationOptions;
    expect(kante.pseudoElement).toBe('::view-transition');
    // Die Kante steht am Ende schon still; samt Haltezeit dauert sie den ganzen Lauf
    expect(Number(kante.delay) + Number(kante.duration) + Number(kante.endDelay)).toBeCloseTo(ABEND_MS, 6);
    const bewegt = (HTMLElement.prototype.animate as jasmine.Spy).calls.all().map((c) => (c.object as HTMLElement).className);
    expect(bewegt).toContain('grund grund--tag');
    expect(bewegt).toContain('ball');
  });

  it('wechselt sofort, solange der Grund der Seite noch nicht steht', () => {
    const d = TestBed.inject(SonnenlaufService);
    d.umschalten(knopf);
    expect(start).not.toHaveBeenCalled();
    expect(dunkel()).toBeTrue();
  });

  it('zeigt das Ziel sofort am Umschalter und räumt am Ende auf', async () => {
    dienst().umschalten(knopf);
    expect(dienst().dunkel()).toBeTrue();
    await ersterSchritt();
    expect(dunkel()).toBeTrue();
    expect(html.classList).toContain('gg-abend');
    expect(document.querySelectorAll('.gg-welle').length).toBe(2);
    animationen[0].onfinish!();
    expect(html.classList).not.toContain('gg-lauf');
    expect(document.querySelector('.gg-welle')).toBeNull();
    expect(dunkel()).toBeTrue();
  });

  it('kehrt beim erneuten Tippen um und stellt das alte Schema wieder her', async () => {
    dienst().umschalten(knopf);
    await ersterSchritt();
    dienst().umschalten(knopf);
    expect(dienst().dunkel()).toBeFalse();
    expect(animationen.every((a) => a.playbackRate === -1)).toBeTrue();
    animationen[0].onfinish!();
    expect(dunkel()).toBeFalse();
    expect(start).toHaveBeenCalledTimes(1);
  });

  it('bleibt bei zweimaligem Tippen vor dem ersten Bild beim alten Schema', async () => {
    dienst().umschalten(knopf);
    dienst().umschalten(knopf);
    await ersterSchritt();
    expect(dunkel()).toBeFalse();
    expect(html.classList).not.toContain('gg-lauf');
  });

  it('endet beim Tippen daneben sofort, nicht beim Tippen auf den Umschalter', async () => {
    dienst().umschalten(knopf);
    await ersterSchritt();
    knopf.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true }));
    expect(ueberspringen).not.toHaveBeenCalled();
    document.body.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true }));
    expect(ueberspringen).toHaveBeenCalled();
    expect(animationen.every((a) => a.cancel.calls.count() === 1)).toBeTrue();
    expect(dunkel()).toBeTrue();
    expect(html.classList).not.toContain('gg-lauf');
  });

  it('läuft bei anderen Tasten nicht weiter, wohl aber bei Enter auf dem Umschalter', async () => {
    dienst().umschalten(knopf);
    await ersterSchritt();
    knopf.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
    expect(ueberspringen).not.toHaveBeenCalled();
    knopf.dispatchEvent(new KeyboardEvent('keydown', { key: 'Tab', bubbles: true }));
    expect(ueberspringen).toHaveBeenCalled();
  });

  it('nimmt das alte Schema, wenn die Umkehr unterbrochen wird', async () => {
    dienst().umschalten(knopf);
    await ersterSchritt();
    dienst().umschalten(knopf);
    window.dispatchEvent(new WheelEvent('wheel'));
    expect(dunkel()).toBeFalse();
  });

  it('wechselt und räumt auf, wenn die Transition nicht zustande kommt', async () => {
    dienst().umschalten(knopf);
    ablehnen();
    await new Promise((r) => setTimeout(r));
    expect(dunkel()).toBeTrue();
    expect(html.classList).not.toContain('gg-lauf');
  });

  it('räumt auf, wenn eine andere Transition den Lauf ablöst', async () => {
    dienst().umschalten(knopf);
    await ersterSchritt();
    fertig();
    await new Promise((r) => setTimeout(r));
    expect(document.querySelector('.gg-welle')).toBeNull();
    expect(dunkel()).toBeTrue();
  });

  it('wechselt auch dann, wenn eine Eingabe noch vor dem ersten Bild kommt', () => {
    dienst().umschalten(knopf);
    window.dispatchEvent(new WheelEvent('wheel'));
    expect(dunkel()).toBeTrue();
    wechsel();
    expect(dunkel()).toBeTrue();
    expect(document.querySelector('.gg-welle')).toBeNull();
  });
});
