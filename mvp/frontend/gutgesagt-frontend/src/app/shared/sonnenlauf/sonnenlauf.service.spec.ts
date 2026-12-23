import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';

import { FarbschemaService } from '../../services/farbschema.service';
import { SonnenlaufService } from './sonnenlauf.service';

describe('SonnenlaufService', () => {
  const html = document.documentElement;
  let dunkel: ReturnType<typeof signal<boolean>>;
  let umschalten: jasmine.Spy;
  let knopf: HTMLButtonElement;
  let wenigerBewegung: boolean;
  let start: jasmine.Spy;
  let ueberspringen: jasmine.Spy;
  let wechsel: () => void;
  let bereit: () => void;
  let animationen: { playbackRate: number; currentTime: number; onfinish: (() => void) | null }[];

  function animation(): Animation {
    const a = { playbackRate: 1, currentTime: 900, onfinish: null };
    animationen.push(a);
    return a as unknown as Animation;
  }

  function dienst(): SonnenlaufService {
    return TestBed.inject(SonnenlaufService);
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
        ready: new Promise<void>((r) => (bereit = r)),
        finished: new Promise<void>(() => undefined),
        skipTransition: ueberspringen,
      } as unknown as ViewTransition;
    }) as never);
    spyOn(html, 'animate').and.callFake(animation);
    spyOn(HTMLElement.prototype, 'animate').and.callFake(animation);
  });

  afterEach(() => {
    dienst().beenden();
    knopf.remove();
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
    expect(dunkel()).toBeTrue();
    expect(html.classList).not.toContain('gg-lauf');
  });

  it('wechselt auch dann, wenn eine Eingabe noch vor dem ersten Bild kommt', () => {
    dienst().umschalten(knopf);
    window.dispatchEvent(new WheelEvent('wheel'));
    wechsel();
    expect(dunkel()).toBeTrue();
    expect(document.querySelector('.gg-welle')).toBeNull();
  });
});
