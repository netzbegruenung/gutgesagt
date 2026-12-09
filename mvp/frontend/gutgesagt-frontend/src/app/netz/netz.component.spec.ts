import { ComponentFixture, TestBed, fakeAsync, tick } from '@angular/core/testing';
import { Router, provideRouter } from '@angular/router';

import { NetzNachbar } from './netz';
import { NetzComponent, RANKEN_HOECHSTENS_MS } from './netz.component';

describe('NetzComponent', () => {
  let fixture: ComponentFixture<NetzComponent>;
  let router: Router;

  const nachbarn: NetzNachbar[] = [
    { id: 'k-1', art: 'commentary', text: 'Eine Antwort', kante: 'antwort' },
    { id: 'a-2', art: 'aussage', text: 'Strom ist zu teuer', kante: 'aehnlich' },
    {
      id: 'a-3',
      art: 'aussage',
      text: 'Windräder bringen nichts',
      kante: 'thema',
      thema: { schluessel: 'energie', name: 'Energie', motiv: 'themen/energie.svg' },
    },
  ];

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [NetzComponent],
      providers: [provideRouter([])],
    }).compileComponents();
    router = TestBed.inject(Router);
    spyOn(router, 'navigate').and.resolveTo(true);
    fixture = TestBed.createComponent(NetzComponent);
    fixture.componentRef.setInput('zentrum', { id: 'a-1', art: 'aussage', text: 'Die Wärmepumpe ist teuer' });
    fixture.componentRef.setInput('nachbarn', nachbarn);
    fixture.detectChanges();
  });

  function element(): HTMLElement {
    return fixture.nativeElement as HTMLElement;
  }

  function knoten(): SVGGElement[] {
    return Array.from(element().querySelectorAll<SVGGElement>('.knoten'));
  }

  it('zeigt die Mitte zuerst, dann die Nachbarn; ein Tab-Stopp, die Pfeile wandern', () => {
    const alle = knoten();
    expect(alle.length).toBe(4);
    expect(alle[0].classList).toContain('ist-zentrum');
    expect(alle.map((k) => k.getAttribute('tabindex'))).toEqual(['0', '-1', '-1', '-1']);
    expect(alle[1].getAttribute('aria-label')).toContain('Antwort darauf');
  });

  it('unterscheidet Arten nicht nur durch Farbe: Zeichen und Linienklasse je Art', () => {
    const kanten = Array.from(element().querySelectorAll('.kante'));
    expect(kanten.map((k) => Array.from(k.classList).find((c) => c.startsWith('ka-')))).toEqual([
      'ka-antwort',
      'ka-aehnlich',
      'ka-thema',
    ]);
    // Die Themenkante traegt das Motiv des gemeinsamen Themas
    expect(kanten[2].querySelector('image')?.getAttribute('href')).toBe('themen/energie.svg');
  });

  it('fuehrt mit Enter auf einem Nachbarn zu dessen Seite', async () => {
    spyOn(window, 'matchMedia').and.returnValue({ matches: true } as MediaQueryList);
    knoten()[2].dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter' }));

    expect(router.navigate).toHaveBeenCalledWith(['/aussage', 'a-2']);
  });

  it('meldet Enter auf der Mitte an die Seite', () => {
    let gemeldet = false;
    fixture.componentInstance.zumKopf.subscribe(() => (gemeldet = true));
    knoten()[0].dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter' }));

    expect(gemeldet).toBeTrue();
    expect(router.navigate).not.toHaveBeenCalled();
  });

  it('wandert mit Pfeiltasten im Kreis', () => {
    const alle = knoten();
    alle[3].focus();
    alle[3].dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight' }));

    expect(document.activeElement).toBe(alle[0]);
    alle[0].dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight' }));
    fixture.detectChanges();
    expect(knoten()[1].getAttribute('tabindex')).toBe('0');
    expect(knoten()[0].getAttribute('tabindex')).toBe('-1');
  });

  it('springt mit reduzierter Bewegung sofort', () => {
    spyOn(window, 'matchMedia').and.returnValue({ matches: true } as MediaQueryList);
    knoten()[1].dispatchEvent(new MouseEvent('click'));

    expect(router.navigate).toHaveBeenCalledWith(['/beitrag', 'k-1']);
  });

  it('zeigt dieselben Verbindungen als Liste mit Links', () => {
    const knopf = element().querySelector<HTMLButtonElement>('.ansicht')!;
    knopf.click();
    fixture.detectChanges();

    expect(knopf.getAttribute('aria-pressed')).toBe('true');
    const links = Array.from(element().querySelectorAll<HTMLAnchorElement>('.liste a'));
    expect(links.map((a) => a.getAttribute('href'))).toEqual(['/beitrag/k-1', '/aussage/a-2', '/aussage/a-3']);
    expect(element().querySelector('.liste')?.textContent).toContain('Gleiches Thema: Energie');
  });

  it('blendet eine Art ueber die Legende aus', () => {
    const thema = Array.from(element().querySelectorAll<HTMLButtonElement>('.leg')).find((b) =>
      b.classList.contains('ka-thema'),
    )!;
    thema.click();
    fixture.detectChanges();

    expect(thema.getAttribute('aria-pressed')).toBe('false');
    expect(knoten().length).toBe(3);
  });

  it('beginnt den Weg neu, wenn man nicht aus dem Netz kommt', () => {
    fixture.componentRef.setInput('zentrum', { id: 'a-9', art: 'aussage', text: 'Ganz woanders' });
    fixture.detectChanges();

    expect(element().querySelector('.pfad')).toBeNull();
  });

  it('merkt sich den Weg und zeigt ihn ab dem zweiten Knoten', () => {
    expect(element().querySelector('.pfad')).toBeNull();
    fixture.componentInstance.imNetzWeiter();
    fixture.componentRef.setInput('zentrum', { id: 'a-2', art: 'aussage', text: 'Strom ist zu teuer' });
    fixture.detectChanges();

    const pfad = element().querySelector('.pfad');
    expect(pfad?.textContent).toContain('Die Wärmepumpe ist teuer');
    expect(pfad?.querySelector('[aria-current="location"]')?.textContent).toContain('Strom ist zu teuer');
  });
});

describe('NetzComponent: Ranken nach dem Einstieg (Variante A)', () => {
  let weniger: boolean;

  const nachbarn: NetzNachbar[] = [
    { id: 'a-1', art: 'aussage', text: 'Die Aussage dazu', kante: 'antwort' },
    { id: 'k-2', art: 'commentary', text: 'Eine Variante', kante: 'variante' },
  ];

  function zeigen(ranken: boolean): ComponentFixture<NetzComponent> {
    const fixture = TestBed.createComponent(NetzComponent);
    fixture.componentRef.setInput('zentrum', { id: 'k-1', art: 'commentary', text: 'Wärmepumpen sparen Geld' });
    fixture.componentRef.setInput('nachbarn', nachbarn);
    fixture.componentRef.setInput('ranken', ranken);
    fixture.detectChanges();
    return fixture;
  }

  beforeEach(async () => {
    weniger = false;
    const echt = window.matchMedia.bind(window);
    spyOn(window, 'matchMedia').and.callFake((q: string) =>
      q.includes('reduce') ? ({ matches: weniger } as MediaQueryList) : echt(q),
    );
    await TestBed.configureTestingModule({ imports: [NetzComponent], providers: [provideRouter([])] }).compileComponents();
  });

  it('die Verbindungen wachsen unter je einer Maske, die Knoten stehen gleich an ihrem Platz', fakeAsync(() => {
    const fixture = zeigen(true);
    const el = fixture.nativeElement as HTMLElement;
    expect(el.classList).toContain('rankt');
    const kanten = Array.from(el.querySelectorAll('.kante'));
    const masken = kanten.map((k) => k.getAttribute('mask'));
    expect(masken.every((m) => /^url\(#netz-\d+-ranke-\d\)$/.test(m ?? ''))).toBeTrue();
    for (const m of masken) {
      const id = m!.slice(5, -1);
      expect(el.querySelector(`mask[id="${id}"] path.ranke-maske`)?.getAttribute('pathLength')).toBe('1');
    }
    expect(el.querySelectorAll('.knoten.unsichtbar').length).toBe(0);

    tick(RANKEN_HOECHSTENS_MS);
    fixture.detectChanges();
    expect(el.classList).not.toContain('rankt');
    expect(el.querySelector('.kante')!.hasAttribute('mask')).toBeFalse();
    expect(el.querySelector('mask')).toBeNull();
  }));

  it('endet mit der letzten Animation, nicht erst nach der Höchstzeit', () => {
    const fixture = zeigen(true);
    const el = fixture.nativeElement as HTMLElement;
    spyOn(el, 'getAnimations').and.returnValue([{ playState: 'running' } as Animation]);
    el.dispatchEvent(new Event('animationend'));
    fixture.detectChanges();
    expect(el.classList).toContain('rankt');

    (el.getAnimations as jasmine.Spy).and.returnValue([{ playState: 'finished' } as Animation]);
    el.dispatchEvent(new Event('animationend'));
    fixture.detectChanges();
    expect(el.classList).not.toContain('rankt');
    fixture.destroy();
  });

  it('ohne Einstieg und bei weniger Bewegung rankt nichts', () => {
    expect((zeigen(false).nativeElement as HTMLElement).classList).not.toContain('rankt');
    weniger = true;
    const el = zeigen(true).nativeElement as HTMLElement;
    expect(el.classList).not.toContain('rankt');
    expect(el.querySelector('mask')).toBeNull();
  });
});
