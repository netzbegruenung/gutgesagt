import { ComponentFixture, TestBed } from '@angular/core/testing';
import { Router, provideRouter } from '@angular/router';

import { NetzNachbar } from './netz';
import { NetzComponent } from './netz.component';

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
