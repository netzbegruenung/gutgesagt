import { ComponentFixture, TestBed, fakeAsync, tick } from '@angular/core/testing';
import { Event as RouterEvent, NavigationStart, Router, provideRouter } from '@angular/router';
import { Subject } from 'rxjs';

import { LUFT } from './himmel';
import { AussageNetz, LageKnoten, NachbarnService, NetzNachbar, hoeheBrueckeSchmal } from './netz';
import { NetzStandService } from './netz-stand';
import { NetzComponent, RANKEN_HOECHSTENS_MS, VORLADEN_NACH_MS } from './netz.component';
import { MASSSTAB_MIN } from './netz-zoom';

describe('NetzComponent', () => {
  let fixture: ComponentFixture<NetzComponent>;
  let router: Router;
  let vorrat: jasmine.SpyObj<NachbarnService>;
  let adresse: jasmine.Spy;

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
    vorrat = jasmine.createSpyObj<NachbarnService>('NachbarnService', ['vorladen']);
    await TestBed.configureTestingModule({
      imports: [NetzComponent],
      providers: [provideRouter([]), { provide: NachbarnService, useValue: vorrat }],
    }).compileComponents();
    router = TestBed.inject(Router);
    spyOn(router, 'navigate').and.resolveTo(true);
    // Das Netz steht auf einer Seite mit Netz (im Rahmen); die Startseite pruefen eigene Tests
    adresse = spyOnProperty(router, 'url', 'get').and.returnValue('/aussage/a-1');
    fixture = TestBed.createComponent(NetzComponent);
    fixture.componentRef.setInput('zentrum', { id: 'a-1', art: 'aussage', text: 'Die Wärmepumpe ist teuer' });
    fixture.componentRef.setInput('nachbarn', nachbarn);
    fixture.detectChanges();
  });

  it('zeigt hinter Nachbarn mit gemeinsamem Thema einen Nebel', () => {
    const thema = { schluessel: 'energie', name: 'Energie', motiv: 'themen/energie.svg' };
    const gleich = [
      { ...nachbarn[1], motiv: thema.motiv },
      { ...nachbarn[2], motiv: thema.motiv },
    ];
    fixture.componentRef.setInput('nachbarn', gleich);
    fixture.detectChanges();
    expect(element().querySelectorAll('.himmel .nebel').length).toBe(1);
  });

  function element(): HTMLElement {
    return fixture.nativeElement as HTMLElement;
  }

  const klick = () => new MouseEvent('click');
  const enter = () => new KeyboardEvent('keydown', { key: 'Enter' });
  /** Erst hebt das Antippen hervor, das zweite oeffnet (Entscheidung 16.12.). */
  function zweimal(ziel: Element, ereignis: () => Event): void {
    ziel.dispatchEvent(ereignis());
    ziel.dispatchEvent(ereignis());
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
  });

  it('zeichnet nahe Verbindungen kraeftiger und Themen als stillen Hof (Naehe)', () => {
    const thema = { schluessel: 'energie', name: 'Energie', motiv: 'themen/energie.svg' };
    fixture.componentRef.setInput('nachbarn', [
      { ...nachbarn[0], naehe: 0.9 },
      { ...nachbarn[1], naehe: 0.1, motiv: thema.motiv },
      { ...nachbarn[2], naehe: null, motiv: thema.motiv },
    ]);
    fixture.componentRef.setInput('paare', [{ a: 'a-2', b: 'a-3', naehe: 0.8 }]);
    fixture.detectChanges();

    const staerken = Array.from(element().querySelectorAll<SVGGElement>('.kante')).map((k) =>
      parseFloat(k.style.getPropertyValue('--staerke')),
    );
    expect(staerken[0]).toBeGreaterThan(staerken[1]);
    // Ohne Naehe bleibt die Linie wie bisher
    expect(staerken).toContain(1);
    const hof = element().querySelector('.hoefe');
    expect(hof?.getAttribute('aria-hidden')).toBe('true');
    expect(hof?.textContent).toContain('Energie');
    // Der Nebel dazu liegt im stummen Himmel: ein Nebel fuer das eine gemeinsame Thema
    expect(element().querySelectorAll('.himmel .nebel').length).toBe(1);
    expect(element().querySelector('.himmel')?.getAttribute('aria-hidden')).toBe('true');
    // Paare zeichnen keine Linie: nur die drei Verbindungen zur Mitte
    expect(element().querySelectorAll('.kante').length).toBe(3);
  });

  it('ist ruhig: keine Emojis, keine Bilder im Netz, Aussage Kreis, Beitrag Quadrat', () => {
    const graf = element().querySelector('.graf')!;
    expect(graf.textContent).not.toMatch(/\p{Extended_Pictographic}/u);
    expect(graf.querySelector('image')).toBeNull();
    expect(knoten()[0].querySelector('circle.k-form')).not.toBeNull();
    expect(knoten()[1].querySelector('rect.k-form')).not.toBeNull();
  });

  it('zeigt Ring 2 blass, ohne Tab-Stopp und fuer Screenreader verborgen', () => {
    fixture.componentRef.setInput('nachbarn', [
      nachbarn[0],
      { ...nachbarn[1], weiter: [{ id: 'a-7', art: 'aussage', text: 'Weiter weg', kante: 'antwort' }] },
      nachbarn[2],
    ]);
    fixture.detectChanges();

    const weit = element().querySelector<SVGGElement>('.knoten[data-knoten="a-7"]')!;
    expect(weit.classList).toContain('tiefe-2');
    expect(weit.hasAttribute('tabindex')).toBeFalse();
    expect(weit.getAttribute('aria-hidden')).toBe('true');
    expect(element().querySelector('.kante.tiefe-2.ka-antwort')).not.toBeNull();
  });

  describe('Zoom', () => {
    function mitRing2(): void {
      fixture.componentRef.setInput('nachbarn', [
        nachbarn[0],
        { ...nachbarn[1], weiter: [{ id: 'a-7', art: 'aussage', text: 'Weiter weg', kante: 'antwort' }] },
        nachbarn[2],
      ]);
      fixture.detectChanges();
    }

    function knopf(name: string): HTMLButtonElement {
      return element().querySelector<HTMLButtonElement>(`.zoom-knopf[aria-label^="${name}"]`)!;
    }

    function weit(): SVGGElement {
      return element().querySelector<SVGGElement>('.knoten[data-knoten="a-7"]')!;
    }

    it('beschriftet Ring 2 ab 1,5× und macht ihn bedienbar (Tab-Reihe, Screenreader)', () => {
      mitRing2();
      expect(knopf('Einpassen').disabled).toBeTrue();
      knopf('Vergrößern').click();
      fixture.detectChanges();

      expect(element().querySelector('svg.graf')?.classList).toContain('ring2-offen');
      expect(weit().getAttribute('role')).toBe('link');
      expect(weit().getAttribute('tabindex')).toBe('-1');
      expect(weit().getAttribute('aria-label')).toContain('Weiter weg');
      expect(weit().querySelector('.k-label')?.textContent).toContain('Weiter weg');

      knopf('Einpassen').click();
      fixture.detectChanges();
      expect(weit().getAttribute('aria-hidden')).toBe('true');
      expect(weit().querySelector('.k-label')).toBeNull();
    });

    it('vergroessert die Welt, Knoten und Schrift skalieren dagegen', () => {
      knopf('Vergrößern').click();
      fixture.detectChanges();
      const svg = element().querySelector<SVGSVGElement>('svg.graf')!;
      expect(svg.style.getPropertyValue('--k')).toBe('1.5');
      expect((element().querySelector('.welt') as SVGGElement).style.transform).toContain('scale(1.5)');
      expect(element().querySelectorAll('.knoten > .gegen').length).toBe(element().querySelectorAll('.knoten').length);
    });

    it('zoomt mit + − 0 auf einem Knoten', () => {
      mitRing2();
      const mitte = element().querySelector<SVGGElement>('.ist-zentrum')!;
      mitte.dispatchEvent(new KeyboardEvent('keydown', { key: '+' }));
      fixture.detectChanges();
      expect(fixture.componentInstance.sicht.k).toBe(1.5);
      mitte.dispatchEvent(new KeyboardEvent('keydown', { key: '-' }));
      fixture.detectChanges();
      expect(fixture.componentInstance.sicht.k).toBe(1);
      mitte.dispatchEvent(new KeyboardEvent('keydown', { key: '+' }));
      mitte.dispatchEvent(new KeyboardEvent('keydown', { key: '0' }));
      fixture.detectChanges();
      expect(fixture.componentInstance.sicht.k).toBe(1);
    });

    it('zoomt weiter heraus als eingepasst: Netz mittig, Himmel bleibt, Einpassen holt zurueck', () => {
      mitRing2();
      const netz = fixture.componentInstance;
      expect(netz.sicht).toEqual({ k: 1, x: 0, y: 0 });
      expect(knopf('Verkleinern').disabled).toBeFalse();
      expect(knopf('Einpassen').disabled).toBeTrue();
      // Je Klick eine Detailstufe (Sternbild grob, Nachbarschaft fein, grob, dann der kleinste Massstab)
      for (let i = 0; i < 4; i++) {
        knopf('Verkleinern').click();
      }
      fixture.detectChanges();
      expect(netz.sicht.k).toBe(MASSSTAB_MIN);
      expect(knopf('Verkleinern').disabled).toBeTrue();
      expect(knopf('Einpassen').disabled).toBeFalse();
      // Die Mitte der Buehne bleibt die Mitte
      expect((netz.breite / 2) * netz.sicht.k + netz.sicht.x).toBeCloseTo(netz.breite / 2);
      expect((netz.hoehe / 2) * netz.sicht.k + netz.sicht.y).toBeCloseTo(netz.hoehe / 2);
      expect(element().querySelector('svg.himmel-bild')!.getAttribute('style')).toContain('translate(0px, 0px)');
      // Eingepasst rollt ein Finger weiter die Seite: kein touch-action none
      expect(element().querySelector('svg.graf')!.classList).not.toContain('gezoomt');
      // Ring 2 bleibt Ausblick
      expect(weit().getAttribute('aria-hidden')).toBe('true');
      knopf('Einpassen').click();
      fixture.detectChanges();
      expect(netz.sicht).toEqual({ k: 1, x: 0, y: 0 });
    });

    describe('Vollbild', () => {
      function vollKnopf(): HTMLButtonElement {
        return element().querySelector<HTMLButtonElement>('.vollbild-knopf')!;
      }

      let eintrag: jasmine.Spy;
      let zurueck: jasmine.Spy;

      // Der Verlauf des Testfensters bleibt, wie er ist: Eintraege merken, Zurueck nur zaehlen
      beforeEach(() => {
        eintrag = spyOn(history, 'pushState');
        zurueck = spyOn(history, 'back');
      });

      afterEach(() => {
        fixture.componentInstance.vollbildOffen && fixture.componentInstance.vollbildUmschalten();
        document.documentElement.style.overflow = '';
      });

      it('ist ein eigener Knopf neben + und −, unabhaengig vom Zoom bedienbar', () => {
        expect(vollKnopf().disabled).toBeFalse();
        expect(vollKnopf().getAttribute('aria-label')).toBe('Vollbild');
        expect(knopf('Einpassen').querySelector('circle')).not.toBeNull();
      });

      it('nutzt die Fullscreen-API, wo es sie gibt, und folgt dem Browser beim Verlassen', async () => {
        const rahmen = element().querySelector<HTMLElement>('section.netz')!;
        let imVollbild: Element | null = null;
        spyOnProperty(Document.prototype, 'fullscreenElement', 'get').and.callFake(() => imVollbild);
        spyOnProperty(Document.prototype, 'fullscreenEnabled', 'get').and.returnValue(true);
        const anfrage = jasmine.createSpy('requestFullscreen').and.callFake(() => {
          imVollbild = rahmen;
          document.dispatchEvent(new Event('fullscreenchange'));
          return Promise.resolve();
        });
        rahmen.requestFullscreen = anfrage;
        vollKnopf().click();
        await fixture.whenStable();
        fixture.detectChanges();
        expect(anfrage).toHaveBeenCalled();
        expect(rahmen.classList).toContain('vollbild');
        expect(vollKnopf().getAttribute('aria-label')).toBe('Vollbild schließen');
        expect(element().querySelector('.vollbild-zu')).not.toBeNull();
        // Escape oder Zurueck: der Browser verlaesst das Vollbild und meldet es
        imVollbild = null;
        document.dispatchEvent(new Event('fullscreenchange'));
        fixture.detectChanges();
        expect(rahmen.classList).not.toContain('vollbild');
        expect(fixture.componentInstance.vollbildOffen).toBeFalse();
      });

      it('faellt ohne Fullscreen-API (iPhone) auf ein Overlay zurueck: fuellt das Fenster, Schliessen und Escape', () => {
        document.body.appendChild(element());
        const rahmen = element().querySelector<HTMLElement>('section.netz')!;
        for (const name of ['requestFullscreen', 'webkitRequestFullscreen']) {
          Object.defineProperty(rahmen, name, { value: undefined, configurable: true });
        }
        vollKnopf().click();
        fixture.detectChanges();
        expect(rahmen.classList).toContain('vollbild');
        const box = rahmen.getBoundingClientRect();
        expect(box.top).toBe(0);
        expect(Math.round(box.height)).toBe(document.documentElement.clientHeight);
        expect(document.documentElement.style.overflow).toBe('hidden');
        // Die Buehne nimmt die Hoehe des Felds
        const feld = element().querySelector<HTMLElement>('.feld')!;
        expect(Math.abs(fixture.componentInstance.hoehe - feld.clientHeight)).toBeLessThanOrEqual(4);

        document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
        fixture.detectChanges();
        expect(rahmen.classList).not.toContain('vollbild');
        expect(document.documentElement.style.overflow).toBe('');

        vollKnopf().click();
        fixture.detectChanges();
        element().querySelector<HTMLButtonElement>('.vollbild-zu')!.click();
        fixture.detectChanges();
        expect(rahmen.classList).not.toContain('vollbild');
        element().remove();
      });

      it('schliesst das Overlay mit Zurueck', () => {
        const rahmen = element().querySelector<HTMLElement>('section.netz')!;
        for (const name of ['requestFullscreen', 'webkitRequestFullscreen']) {
          Object.defineProperty(rahmen, name, { value: undefined, configurable: true });
        }
        vollKnopf().click();
        fixture.detectChanges();
        expect(eintrag).toHaveBeenCalledTimes(1);
        expect(eintrag.calls.mostRecent().args[0].gutgesagtNetzVollbild).toBeTrue();
        // Zurueck (Geste oder Taste): der Browser meldet popstate, das Overlay schliesst, ohne selbst zurueckzugehen
        window.dispatchEvent(new PopStateEvent('popstate', { state: null }));
        fixture.detectChanges();
        expect(rahmen.classList).not.toContain('vollbild');
        expect(zurueck).not.toHaveBeenCalled();
      });

      function ohneApi(): HTMLElement {
        const rahmen = element().querySelector<HTMLElement>('section.netz')!;
        for (const name of ['requestFullscreen', 'webkitRequestFullscreen']) {
          Object.defineProperty(rahmen, name, { value: undefined, configurable: true });
        }
        return rahmen;
      }

      // Review #1084: Das Overlay ist modal wie das echte Vollbild
      it('haelt im Overlay den Fokus: Schliessen hat ihn, draussen ist inert, danach zurueck zum Knopf', () => {
        document.body.appendChild(element());
        const draussen = document.createElement('button');
        document.body.appendChild(draussen);
        const rahmen = ohneApi();
        vollKnopf().focus();
        vollKnopf().click();
        fixture.detectChanges();
        expect(document.activeElement).toBe(element().querySelector('.vollbild-zu'));
        expect(draussen.inert).toBeTrue();
        expect(rahmen.closest('[inert]')).toBeNull();

        element().querySelector<HTMLButtonElement>('.vollbild-zu')!.click();
        fixture.detectChanges();
        expect(draussen.inert).toBeFalse();
        expect(document.activeElement).toBe(vollKnopf());
        draussen.remove();
        element().remove();
      });

      it('laesst schon Inertes beim Schliessen inert', () => {
        const still = document.createElement('div');
        still.inert = true;
        document.body.appendChild(still);
        ohneApi();
        vollKnopf().click();
        vollKnopf().click();
        expect(still.inert).toBeTrue();
        still.remove();
      });

      it('schliesst das Overlay beim Seitenwechsel und macht seinen Eintrag wieder zum gewoehnlichen', () => {
        const rahmen = ohneApi();
        spyOnProperty(history, 'state', 'get').and.returnValue({ navigationId: 3, gutgesagtNetzVollbild: true });
        const ersetzt = spyOn(history, 'replaceState');
        vollKnopf().click();
        fixture.detectChanges();
        (router.events as Subject<RouterEvent>).next(new NavigationStart(4, '/impressum'));
        fixture.detectChanges();
        expect(rahmen.classList).not.toContain('vollbild');
        expect(document.documentElement.style.overflow).toBe('');
        expect(ersetzt).toHaveBeenCalledOnceWith({ navigationId: 3 }, '');
        // Kein Zurueck: der Wechsel laeuft schon
        expect(zurueck).not.toHaveBeenCalled();
      });

      it('ersetzt beim Sprung aus dem Overlay dessen Eintrag, statt eine gleiche Seite davor zu lassen', () => {
        ohneApi();
        vollKnopf().click();
        fixture.detectChanges();
        zweimal(element().querySelector<SVGGElement>('.knoten[data-knoten="a-2"]')!, klick);
        expect(router.navigate).toHaveBeenCalledWith(['/aussage', 'a-2'], { replaceUrl: true });
      });
    });

    it('laesst Strg/Cmd mit + − 0 dem Browser (Seitenzoom)', () => {
      const mitte = element().querySelector<SVGGElement>('.ist-zentrum')!;
      for (const taste of [{ ctrlKey: true }, { metaKey: true }]) {
        const ereignis = new KeyboardEvent('keydown', { key: '+', cancelable: true, ...taste });
        mitte.dispatchEvent(ereignis);
        expect(ereignis.defaultPrevented).toBeFalse();
      }
      expect(fixture.componentInstance.sicht.k).toBe(1);
    });

    it('passt jede neue Mitte ein, auch ohne Klick (Zurueck/Vor, Liste, Weg)', () => {
      knopf('Vergrößern').click();
      fixture.detectChanges();
      fixture.componentRef.setInput('zentrum', { id: 'a-2', art: 'aussage', text: 'Strom ist zu teuer' });
      fixture.componentRef.setInput('nachbarn', [{ id: 'a-1', art: 'aussage', text: 'Die Wärmepumpe ist teuer', kante: 'aehnlich' }]);
      fixture.detectChanges();
      expect(fixture.componentInstance.sicht).toEqual({ k: 1, x: 0, y: 0 });
    });

    it('gibt beim Herauszoomen den Fokus aus Ring 2 an die Mitte, Ring 2 ist wieder nur Ausblick', () => {
      mitRing2();
      document.body.appendChild(element());
      knopf('Vergrößern').click();
      fixture.detectChanges();
      fixture.componentInstance.fokusKnoten = 'a-7';
      fixture.detectChanges();
      weit().focus();
      expect(document.activeElement).toBe(weit());

      weit().dispatchEvent(new KeyboardEvent('keydown', { key: '0' }));
      fixture.detectChanges();

      expect(weit().getAttribute('aria-hidden')).toBe('true');
      expect(weit().hasAttribute('tabindex')).toBeFalse();
      const mitte = element().querySelector<SVGGElement>('.ist-zentrum')!;
      expect(document.activeElement).toBe(mitte);
      expect(mitte.getAttribute('tabindex')).toBe('0');
      element().remove();
    });

    it('holt gezoomt den Knoten mit dem Fokus in den Ausschnitt', () => {
      mitRing2();
      knopf('Vergrößern').click();
      knopf('Vergrößern').click();
      fixture.detectChanges();
      const netz = fixture.componentInstance;
      const mitte = element().querySelector<SVGGElement>('.ist-zentrum')!;
      // Rueckwaerts ist Ring 2 zuerst dran (Mitte, Ring 1, dann Ring 2)
      mitte.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowLeft' }));
      fixture.detectChanges();
      const k = netz.knoten.find((x) => x.id === netz.fokusKnoten)!;
      expect(k.tiefe).toBe(2);
      const x = k.zx * netz.sicht.k + netz.sicht.x;
      const y = k.zy * netz.sicht.k + netz.sicht.y;
      expect(x).toBeGreaterThanOrEqual(0);
      expect(x).toBeLessThanOrEqual(netz.breite);
      expect(y).toBeGreaterThanOrEqual(0);
      expect(y).toBeLessThanOrEqual(netz.hoehe);
    });

    it('fuehrt gezoomt mit Enter auf Ring 2 zu dessen Seite', () => {
      spyOn(window, 'matchMedia').and.returnValue({ matches: false } as MediaQueryList);
      mitRing2();
      weit().dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter' }));
      expect(router.navigate).not.toHaveBeenCalled();

      knopf('Vergrößern').click();
      fixture.detectChanges();
      zweimal(weit(), enter);
      expect(router.navigate).toHaveBeenCalledWith(['/aussage', 'a-7']);
      // Die neue Mitte steht eingepasst da
      expect(fixture.componentInstance.sicht.k).toBe(1);
    });

    describe('Gesten (d3-zoom)', () => {
      // d3 rechnet Zeigerpositionen ueber die Bildschirmlage des SVG: im Dokument zeichnen
      beforeEach(() => document.body.appendChild(element()));
      afterEach(() => element().remove());

      function svg(): SVGSVGElement {
        return element().querySelector<SVGSVGElement>('svg.graf')!;
      }

      function mitte(): { x: number; y: number } {
        const box = svg().getBoundingClientRect();
        return { x: box.left + box.width / 2, y: box.top + box.height / 2 };
      }

      it('laesst das Mausrad der Seite, bis man ins Netz klickt', () => {
        const buehne = element().querySelector<HTMLElement>('.buehne')!;
        const drehen = () => {
          const rad = new WheelEvent('wheel', { deltaY: -200, ...{ clientX: mitte().x, clientY: mitte().y }, bubbles: true, cancelable: true });
          svg().dispatchEvent(rad);
          return rad;
        };

        expect(drehen().defaultPrevented).toBeFalse();
        expect(fixture.componentInstance.sicht.k).toBe(1);

        buehne.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true }));
        expect(drehen().defaultPrevented).toBeTrue();
        expect(fixture.componentInstance.sicht.k).toBeGreaterThan(1);

        // Ein Klick daneben gibt das Rad der Seite zurueck
        document.body.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true }));
        const k = fixture.componentInstance.sicht.k;
        expect(drehen().defaultPrevented).toBeFalse();
        expect(fixture.componentInstance.sicht.k).toBe(k);
      });

      function ziehen(dx: number, start: Element = svg()): void {
        const { x, y } = mitte();
        start.dispatchEvent(new MouseEvent('mousedown', { clientX: x, clientY: y, bubbles: true, view: window }));
        window.dispatchEvent(new MouseEvent('mousemove', { clientX: x + dx, clientY: y, bubbles: true, view: window }));
        window.dispatchEvent(new MouseEvent('mouseup', { clientX: x + dx, clientY: y, bubbles: true, view: window }));
      }

      function vergroessern(): void {
        knopf('Vergrößern').click();
        fixture.detectChanges();
      }

      it('verschiebt gezoomt mit Ziehen, in den Grenzen; eingepasst bleibt das Bild stehen', () => {
        const netz = fixture.componentInstance;

        ziehen(80);
        expect(netz.sicht).toEqual({ k: 1, x: 0, y: 0 });
        expect((svg() as unknown as { __zooming?: unknown }).__zooming).toBeFalsy();

        vergroessern();
        expect(netz.sicht.k).toBe(1.5);
        const vorher = netz.sicht.x;
        ziehen(40);
        // d3 kennt den Stand des Knopfs: Ziehen verschiebt, ohne den Massstab zu verlieren
        expect(netz.sicht.k).toBe(1.5);
        expect(netz.sicht.x).toBeGreaterThan(vorher);
        // Weit hinaus: die Grenze (Ueberhang von Ring 2) haelt
        ziehen(5000);
        expect(netz.sicht.x).toBeCloseTo(netz.breite * 0.15 * netz.sicht.k, 0);
      });

      it('beginnt nach einer neuen Mitte wieder eingepasst, auch fuer d3', () => {
        const netz = fixture.componentInstance;
        vergroessern();
        ziehen(40);
        fixture.componentRef.setInput('zentrum', { id: 'a-2', art: 'aussage', text: 'Strom ist zu teuer' });
        fixture.detectChanges();
        expect(netz.sicht).toEqual({ k: 1, x: 0, y: 0 });
        // Haette d3 den alten Stand behalten, sprange das Bild beim naechsten Rad dorthin zurueck
        element().querySelector<HTMLElement>('.buehne')!.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true }));
        svg().dispatchEvent(new WheelEvent('wheel', { deltaY: -20, clientX: mitte().x, clientY: mitte().y, bubbles: true, cancelable: true }));
        expect(netz.sicht.k).toBeLessThan(1.2);
      });

      it('laesst gezoomt Klicks auf Knoten durch, nicht aber nach einem Ziehen', async () => {
        const netz = fixture.componentInstance;
        vergroessern();
        const aktiviert = spyOn(netz, 'aktivieren').and.stub();
        const knoten = element().querySelector<SVGGElement>('.knoten[data-knoten="a-2"]')!;

        knoten.dispatchEvent(new MouseEvent('click', { bubbles: true, view: window }));
        expect(aktiviert).toHaveBeenCalledTimes(1);

        ziehen(60, knoten);
        knoten.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true, view: window }));
        expect(aktiviert).toHaveBeenCalledTimes(1);
        await new Promise((fertig) => setTimeout(fertig));
      });

      it('ruht in der Listenansicht', () => {
        const netz = fixture.componentInstance;
        vergroessern();
        const vorher = { ...netz.sicht };
        netz.liste = true;
        ziehen(60);
        expect(netz.sicht).toEqual(vorher);
      });

      it('zoomt mit zwei Fingern; ein Finger rollt eingepasst die Seite', () => {
        const netz = fixture.componentInstance;
        const { x, y } = mitte();
        const finger = (id: number, fx: number) => new Touch({ identifier: id, target: svg(), clientX: fx, clientY: y });
        const tippen = (typ: string, beruehrt: Touch[], geaendert: Touch[]) => {
          const e = new TouchEvent(typ, { touches: beruehrt, changedTouches: geaendert, bubbles: true, cancelable: true });
          svg().dispatchEvent(e);
          return e;
        };

        // Ein Finger, eingepasst: d3 haelt sich heraus, die Seite rollt
        const eins = finger(1, x);
        tippen('touchstart', [eins], [eins]);
        expect(tippen('touchmove', [finger(1, x)], [finger(1, x - 30)]).defaultPrevented).toBeFalse();
        expect((svg() as unknown as { __zooming?: unknown }).__zooming).toBeFalsy();
        tippen('touchend', [], [eins]);
        expect(netz.sicht).toEqual({ k: 1, x: 0, y: 0 });

        // Zwei Finger auseinander: vergroessern
        const a = finger(1, x - 20);
        const b = finger(2, x + 20);
        tippen('touchstart', [a], [a]);
        tippen('touchstart', [a, b], [b]);
        const weiter = [finger(1, x - 60), finger(2, x + 60)];
        tippen('touchmove', weiter, weiter);
        tippen('touchend', [], weiter);
        expect(netz.sicht.k).toBeCloseTo(3, 1);

        // d3 und Sicht stimmen nach der Geste ueberein: der Knopf rechnet von 3 aus (gezeichnet
        // wird im naechsten Frame, hier gleich)
        fixture.detectChanges();
        knopf('Verkleinern').click();
        fixture.detectChanges();
        expect(netz.sicht.k).toBeCloseTo(2, 5);
      });
    });
  });

  it('rueckt beim Klick sofort um und wechselt die Adresse ohne Warten', () => {
    spyOn(window, 'matchMedia').and.returnValue({ matches: false } as MediaQueryList);
    const ziel = element().querySelector<SVGGElement>('.knoten[data-knoten="a-2"]')!;
    // Das erste Antippen hebt hervor (Karte mit „Öffnen“), erst das zweite wechselt
    ziel.dispatchEvent(new MouseEvent('click'));
    fixture.detectChanges();
    expect(router.navigate).not.toHaveBeenCalled();
    expect(element().querySelector('.wahl-karte')?.textContent).toContain('Strom ist zu teuer');
    ziel.dispatchEvent(new MouseEvent('click'));
    fixture.detectChanges();

    expect(router.navigate).toHaveBeenCalledWith(['/aussage', 'a-2']);
    expect(element().querySelector('.ist-zentrum')?.getAttribute('data-knoten')).toBe('a-2');
    // Die alte Mitte bleibt als Nachbar stehen
    expect(element().querySelector('.knoten.tiefe-1[data-knoten="a-1"]')).not.toBeNull();
  });

  it('behaelt beim Wechsel den Knoten und den Fokus, statt neu aufzubauen', () => {
    spyOn(window, 'matchMedia').and.returnValue({ matches: false } as MediaQueryList);
    const ziel = element().querySelector<SVGGElement>('.knoten[data-knoten="a-2"]')!;
    ziel.focus();
    zweimal(ziel, enter);
    fixture.detectChanges();
    expect(document.activeElement).toBe(ziel);
    expect(ziel.getAttribute('tabindex')).toBe('0');

    // Das echte Netz kommt: derselbe Knoten, kein Neuaufbau
    fixture.componentRef.setInput('zentrum', { id: 'a-2', art: 'aussage', text: 'Strom ist zu teuer' });
    fixture.componentRef.setInput('nachbarn', [{ id: 'a-1', art: 'aussage', text: 'Die Wärmepumpe ist teuer', kante: 'aehnlich' }]);
    fixture.detectChanges();
    expect(element().querySelector('.knoten[data-knoten="a-2"]')).toBe(ziel);
    expect(document.activeElement).toBe(ziel);
  });

  it('laedt erst nach kurzem Verweilen auf einem Nachbarn dessen Netz vor', fakeAsync(() => {
    knoten()[3].dispatchEvent(new MouseEvent('mouseenter'));
    tick(VORLADEN_NACH_MS / 2);
    knoten()[3].dispatchEvent(new MouseEvent('mouseleave'));
    knoten()[2].dispatchEvent(new MouseEvent('mouseenter'));
    tick(VORLADEN_NACH_MS);
    knoten()[1].dispatchEvent(new FocusEvent('focus'));
    tick(VORLADEN_NACH_MS);

    expect(vorrat.vorladen.calls.allArgs().map(([n]) => n.id)).toEqual(['a-2', 'k-1']);
  }));

  it('laedt fuer Ring 2 nichts vor, und Ring 2 nimmt keine Klicks', fakeAsync(() => {
    fixture.componentRef.setInput('nachbarn', [
      nachbarn[0],
      { ...nachbarn[1], weiter: [{ id: 'a-7', art: 'aussage', text: 'Weiter weg', kante: 'antwort' }] },
    ]);
    fixture.detectChanges();
    const weit = element().querySelector<SVGGElement>('.knoten[data-knoten="a-7"]')!;
    weit.dispatchEvent(new MouseEvent('mouseenter'));
    tick(VORLADEN_NACH_MS);
    zweimal(weit, klick);

    expect(vorrat.vorladen).not.toHaveBeenCalled();
    expect(router.navigate).not.toHaveBeenCalled();
  }));

  it('sagt nach dem Wechsel an, was jetzt in der Mitte steht', () => {
    spyOn(window, 'matchMedia').and.returnValue({ matches: false } as MediaQueryList);
    const live = element().querySelector('[aria-live="polite"]')!;
    expect(live.textContent?.trim()).toBe('');
    knoten()[2].dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter' }));
    fixture.detectChanges();
    expect(live.textContent).toContain('Hervorgehoben: Strom ist zu teuer');
    knoten()[2].dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter' }));
    fixture.detectChanges();

    expect(live.textContent).toContain('Jetzt in der Mitte: Strom ist zu teuer');
  });

  it('rueckt bei Zurueck/Vor die Mitte sofort um, ohne selbst zu navigieren', () => {
    spyOn(window, 'matchMedia').and.returnValue({ matches: false } as MediaQueryList);
    TestBed.inject(NetzStandService).vorruecken.next({ id: 'a-2', fokus: false });
    fixture.detectChanges();

    expect(element().querySelector('.ist-zentrum')?.getAttribute('data-knoten')).toBe('a-2');
    expect(router.navigate).not.toHaveBeenCalled();
  });

  it('setzt nach Zurueck/Vor mit Fokus im Netz den Fokus auf die neue Mitte', async () => {
    spyOn(window, 'matchMedia').and.returnValue({ matches: false } as MediaQueryList);
    document.body.appendChild(element());
    // Die Mitte, zu der es zurueckgeht, ist hier kein Nachbar: Der Fokus folgt, sobald ihr Netz da ist
    TestBed.inject(NetzStandService).vorruecken.next({ id: 'a-9', fokus: true });
    fixture.componentRef.setInput('zentrum', { id: 'a-9', art: 'aussage', text: 'Bahn ist zu teuer' });
    fixture.componentRef.setInput('nachbarn', nachbarn);
    fixture.detectChanges();
    await fixture.whenStable();

    expect(document.activeElement?.getAttribute('data-knoten')).toBe('a-9');
    element().remove();
  });

  it('bleibt bei einem neuen Netz derselbe und gleitet (kein Neuaufbau beim Wechsel)', () => {
    spyOn(window, 'matchMedia').and.returnValue({ matches: false } as MediaQueryList);
    const mitteVorher = element().querySelector('[data-knoten="a-1"]');
    fixture.componentRef.setInput('zentrum', { id: 'a-2', art: 'aussage', text: 'Strom ist zu teuer' });
    fixture.componentRef.setInput('nachbarn', [{ id: 'a-1', art: 'aussage', text: 'Die Wärmepumpe ist teuer', kante: 'aehnlich' }]);
    fixture.detectChanges();

    // Der alte Mittelknoten ist dasselbe Element, jetzt als Nachbar
    expect(element().querySelector('[data-knoten="a-1"]')).toBe(mitteVorher);
    expect(element().querySelector('.ist-zentrum')?.getAttribute('data-knoten')).toBe('a-2');
  });

  it('fuehrt mit Enter auf einem Nachbarn zu dessen Seite', async () => {
    spyOn(window, 'matchMedia').and.returnValue({ matches: true } as MediaQueryList);
    zweimal(knoten()[2], enter);

    expect(router.navigate).toHaveBeenCalledWith(['/aussage', 'a-2']);
  });

  it('meldet Enter auf der Mitte an die Seite', () => {
    let gemeldet = false;
    fixture.componentInstance.zumKopf.subscribe(() => (gemeldet = true));
    knoten()[0].dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter' }));

    expect(gemeldet).toBeTrue();
    expect(router.navigate).not.toHaveBeenCalled();
  });

  it('wandert mit Pfeiltasten im Kreis: Mitte, ihre Antworten, dann die Nachbarn', () => {
    document.body.appendChild(element());
    const besucht: string[] = [];
    let jetzt = knoten()[0];
    jetzt.focus();
    for (let i = 0; i < 4; i++) {
      jetzt.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight' }));
      fixture.detectChanges();
      jetzt = document.activeElement as SVGGElement;
      besucht.push(jetzt.getAttribute('data-knoten')!);
    }
    expect(besucht[0]).toBe('k-1');
    expect([...besucht].sort()).toEqual(['a-1', 'a-2', 'a-3', 'k-1']);
    expect(besucht[3]).toBe('a-1');
    expect(jetzt.getAttribute('tabindex')).toBe('0');
    element().remove();
  });

  it('springt mit reduzierter Bewegung sofort', () => {
    spyOn(window, 'matchMedia').and.returnValue({ matches: true } as MediaQueryList);
    zweimal(knoten()[1], klick);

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

  function zeichen(): HTMLLIElement[] {
    return Array.from(element().querySelectorAll<HTMLLIElement>('.zeichen li.zeichen-art'));
  }

  it('erklaert die Zeichen still: keine Knoepfe, kein Filter, Name und Linienprobe in Textgroesse', () => {
    const liste = element().querySelector('.zeichen')!;
    expect(liste.tagName).toBe('UL');
    expect(liste.getAttribute('aria-label')).toBe('Zeichenerklärung');
    expect(liste.querySelector('button, [aria-pressed], [tabindex]')).toBeNull();
    expect(zeichen().map((z) => z.textContent!.split(',')[0].trim())).toEqual(['Antwort', 'Ähnlich', 'Gleiches Thema']);
    // Die gerichtete Art traegt den kleinen Pfeil auch in der Erklaerung, die ungerichteten nicht
    expect(zeichen()[0].querySelector('.k-pfeil')).not.toBeNull();
    expect(zeichen()[1].querySelector('.k-pfeil')).toBeNull();
    // Für Screenreader: die Richtung und, wie früher an der Legende, wie viele direkt verbunden sind
    expect(zeichen()[0].querySelector('.cdk-visually-hidden')!.textContent).toBe(', Pfeil zeigt zur Aussage, 1 direkt verbunden');
    expect(zeichen()[1].querySelector('.cdk-visually-hidden')!.textContent).toBe(', 1 direkt verbunden');
    expect(zeichen()[0].querySelector('svg .k-linie')).not.toBeNull();
    // Ein Klick tut nichts: alle Linien bleiben
    zeichen()[2].dispatchEvent(new MouseEvent('click'));
    fixture.detectChanges();
    expect(element().querySelectorAll('.kante').length).toBe(3);
  });

  it('erklaert auch die Punkte: Aussage hell mit Rand (Gold nur fuer den Fund), Beitrag als Quadrat', () => {
    const punkte = Array.from(element().querySelectorAll('.zeichen .zeichen-punkt'));
    expect(punkte.map((p) => p.textContent!.trim())).toEqual(['Aussage', 'Beitrag']);
    expect(punkte[0].querySelector('.l-typ.k-aussage')!.getAttribute('aria-hidden')).toBe('true');
    const stil = getComputedStyle(punkte[0].querySelector('.l-typ')!);
    expect(stil.borderTopWidth).toBe('2px');
  });

  it('gibt den Zoom-Knoepfen eine Flaeche, einen Rand und einen Namen', () => {
    const knoepfe = Array.from(element().querySelectorAll<HTMLButtonElement>('.zoom-knopf'));
    expect(knoepfe.length).toBe(4);
    for (const k of knoepfe) {
      expect(k.getAttribute('aria-label')).toBeTruthy();
      const stil = getComputedStyle(k);
      expect(stil.borderTopStyle).toBe('solid');
      expect(stil.backgroundColor).not.toBe('rgba(0, 0, 0, 0)');
      expect(k.getBoundingClientRect().width).toBeGreaterThanOrEqual(44);
    }
  });

  it('nennt nur Arten, deren Linien gerade im Bild sind (Ring 2 erst gezoomt)', () => {
    // Ohne Gleiten: die neuen Linien stehen gleich da
    spyOn(window, 'matchMedia').and.returnValue({ matches: true } as MediaQueryList);
    const weiter: NetzNachbar[] = [{ id: 'a-7', art: 'aussage', text: 'Weiter weg', kante: 'variante' }];
    fixture.componentRef.setInput('nachbarn', [nachbarn[0], { ...nachbarn[1], weiter }]);
    fixture.detectChanges();
    const arten = () => zeichen().map((z) => Array.from(z.classList).find((c) => c.startsWith('ka-')));
    // Eingepasst ist Ring 2 nicht im Bild, also auch seine Art nicht
    expect(arten()).toEqual(['ka-antwort', 'ka-aehnlich']);
    fixture.componentInstance.zoomSchritt(1);
    fixture.componentInstance.zoomSchritt(1);
    fixture.detectChanges();
    expect(fixture.componentInstance.ring2Offen).toBeTrue();
    expect(arten()).toEqual(['ka-antwort', 'ka-variante', 'ka-aehnlich']);
    // Die Variante haengt weiter aussen, nicht an der Mitte: keine „0 direkt verbunden“
    expect(zeichen()[1].querySelector('.cdk-visually-hidden')!.textContent).toBe(', Pfeil zeigt zum Original');
  });

  it('zeigt ohne Verbindungen keine Zeichenerklaerung', () => {
    fixture.componentRef.setInput('nachbarn', []);
    fixture.detectChanges();
    expect(element().querySelector('.zeichen')).toBeNull();
  });

  it('zeigt die Richtung: „antwortet auf“ mit kleinem Pfeil zur Aussage, ähnlich und Thema ungerichtet', () => {
    const kanten = Array.from(element().querySelectorAll('.kante'));
    const pfeil = (art: string) => kanten.find((k) => k.classList.contains(`ka-${art}`))!.querySelector('.k-pfeil');
    expect(pfeil('aehnlich')).toBeNull();
    expect(pfeil('thema')).toBeNull();
    const spitze = pfeil('antwort')!.getAttribute('d')!;
    // Die Spitze (erster Punkt) liegt an der Aussage in der Mitte, nicht an der Antwort
    const [sx, sy] = spitze.slice(1).split(' ')[0].split(',').map(Number);
    const netz = fixture.componentInstance;
    const mitte = netz.knoten.find((k) => k.id === 'a-1')!;
    const antwort = netz.knoten.find((k) => k.id === 'k-1')!;
    expect(Math.hypot(sx - mitte.x, sy - mitte.y)).toBeLessThan(Math.hypot(sx - antwort.x, sy - antwort.y));
  });

  it('zeigt bei Varianten zum Original', () => {
    // Ohne Gleiten: die Linien stehen gleich an ihrem Ziel
    spyOn(window, 'matchMedia').and.returnValue({ matches: true } as MediaQueryList);
    adresse.and.returnValue('/beitrag/b-1');
    fixture.componentRef.setInput('zentrum', { id: 'b-1', art: 'commentary', text: 'Der Beitrag' });
    fixture.componentRef.setInput('nachbarn', [
      { id: 'o', art: 'commentary', text: 'Original', kante: 'variante', original: true },
      { id: 'v', art: 'commentary', text: 'Variante', kante: 'variante', original: false },
    ]);
    fixture.detectChanges();
    const netz = fixture.componentInstance;
    const spitze = (id: string) => {
      const d = netz.kanten.find((k) => k.zu === id)!.p;
      return d.slice(1).split(' ')[0].split(',').map(Number);
    };
    const bei = (p: number[], id: string) => {
      const k = netz.knoten.find((x) => x.id === id)!;
      return Math.hypot(p[0] - k.x, p[1] - k.y);
    };
    expect(bei(spitze('o'), 'o')).toBeLessThan(bei(spitze('o'), 'b-1'));
    expect(bei(spitze('v'), 'b-1')).toBeLessThan(bei(spitze('v'), 'v'));
    expect(knotenMit('o').getAttribute('aria-label')).toContain('Das Original, auf dem dies beruht');
  });

  function knotenMit(id: string): SVGGElement {
    return element().querySelector<SVGGElement>(`.knoten[data-knoten="${id}"]`)!;
  }

  it('hat die Ueberschrift nur fuer Screenreader; im DOM folgen Netz, Zoom, Zeichenerklaerung, Ansicht', () => {
    const titel = element().querySelector('h2')!;
    expect(titel.textContent).toBe('Verbunden');
    expect(titel.classList).toContain('cdk-visually-hidden');
    expect(element().querySelector('section')!.getAttribute('aria-labelledby')).toBe(titel.id);

    const folge = Array.from(element().querySelectorAll('.graf, .zoom, .liste, .zeichen, .ansicht')).map((e) => e.classList[0]);
    expect(folge).toEqual(['graf', 'zoom', 'liste', 'zeichen', 'ansicht']);
  });

  it('setzt den Fokus in der Liste auf ihren ersten Eintrag (der Knopf steht darunter)', fakeAsync(() => {
    element().querySelector<HTMLButtonElement>('.ansicht')!.click();
    fixture.detectChanges();
    tick();

    expect(document.activeElement).toBe(element().querySelector('.liste a'));
  }));

  it('beginnt der weiche Rand erst ausserhalb von Mitte und Ring 1 mit Beschriftung, in jeder Breite', () => {
    const netz = fixture.componentInstance;
    const viele: NetzNachbar[] = Array.from({ length: 10 }, (_, i) => ({
      id: `v-${i}`,
      art: i % 2 ? 'aussage' : 'commentary',
      text: 'Ein recht langer Text zu einer Verbindung',
      kante: 'antwort',
      naehe: (i % 3) / 2,
    }));
    for (const breite of [360, 600, 768, 1280]) {
      for (const n of [0, 1, 3, 6, 10]) {
        netz.breite = breite;
        netz.ring = viele.slice(0, n);
        netz.legen(false);
        const { oben, unten, seite } = netz.rand;
        expect(oben).withContext(`${breite}/${n} oben`).toBeGreaterThan(15);
        expect(unten).withContext(`${breite}/${n} unten`).toBeGreaterThan(40);
        for (const k of netz.knoten) {
          expect(k.zy + k.ly - 12).withContext(`${breite}/${n} ${k.id}`).toBeGreaterThanOrEqual(oben);
          expect(k.zy + k.ly + (k.zeilen.length - 1) * 17).withContext(`${breite}/${n} ${k.id}`).toBeLessThanOrEqual(netz.hoehe - unten);
          // Seitlich laeuft keine Beschriftung aus dem Bild (7 px je Zeichen), breit auch nicht in den Verlauf
          if (k.anker !== 'middle') {
            const ende = k.zx + k.lx + (k.anker === 'start' ? 7 : -7) * k.zeilen[0].length;
            expect(ende).withContext(`${breite}/${n} ${k.id}`).toBeGreaterThanOrEqual(seite);
            expect(ende).withContext(`${breite}/${n} ${k.id}`).toBeLessThanOrEqual(breite - seite);
          }
        }
      }
    }
  });

  it('laeuft auch links und rechts weich aus, so weit Platz ist; gezoomt bleibt ein schmaler Rand', () => {
    const netz = fixture.componentInstance;
    netz.breite = 2000;
    fixture.componentRef.setInput('nachbarn', [...nachbarn]);
    fixture.detectChanges();
    expect(netz.rand.seite).toBe(110);
    netz.zoomSchritt(1);
    expect(netz.rand.seite).toBe(28);
  });

  it('blendet als ruhiges Oval aus: breit rund, Beschriftetes immer im deckenden Kern', () => {
    const netz = fixture.componentInstance;
    netz.breite = 1280;
    fixture.componentRef.setInput('nachbarn', [...nachbarn]);
    fixture.detectChanges();
    const graf = element().querySelector<SVGElement>('svg.graf')!;
    expect(graf.style.getPropertyValue('--oval-x')).toBe(String(netz.oval.x));
    expect(netz.oval).toEqual({ x: 1, y: 1 });
    // Schmal mit vielen Nachbarn reicht die Schrift weit nach aussen: Das Oval waechst, bleibt aber ein Oval
    for (const n of [3, 6]) {
      netz.breite = 360;
      netz.ring = Array.from({ length: n }, (_, i) => ({ id: `o-${i}`, art: 'aussage', text: 'Ein recht langer Text dazu', kante: 'aehnlich' }));
      netz.legen(false);
      const { x, y } = netz.oval;
      expect(x).toBeGreaterThanOrEqual(1);
      expect(y).toBeGreaterThanOrEqual(1);
      expect(x).toBeLessThanOrEqual(1.8);
      const mx = netz.breite / 2;
      const my = netz.hoehe / 2;
      for (const k of netz.knoten.filter((z) => z.tiefe < 2)) {
        const r = Math.hypot((k.zx - mx) / (mx * x), (k.zy - my) / (my * y));
        expect(r).withContext(`${n} ${k.id}`).toBeLessThanOrEqual(0.74);
      }
    }
    netz.zoomSchritt(1);
    expect(netz.oval).toEqual({ x: 1.22, y: 1.22 });
  });

  it('haelt den Himmel als reine Zierde: eigene Ebene, stumm, ohne Bedienung, nie nahe am Netz', () => {
    const netz = fixture.componentInstance;
    netz.breite = 1280;
    fixture.componentRef.setInput('nachbarn', [...nachbarn]);
    fixture.detectChanges();
    const himmel = element().querySelector<HTMLElement>('.himmel')!;
    expect(himmel.getAttribute('aria-hidden')).toBe('true');
    expect(getComputedStyle(himmel).pointerEvents).toBe('none');
    expect(himmel.querySelector('[tabindex], [role], text, a')).toBeNull();
    const gezeigt = netz.himmel.bilder.filter((b) => netz.freieBilder.has(b.id));
    expect(himmel.querySelectorAll('.sternbild:not(.verdeckt)').length).toBe(gezeigt.length);
    expect(gezeigt.some((b) => b.linien)).toBeTrue();
    for (const b of gezeigt) {
      for (const s of b.sterne) {
        for (const k of netz.knoten) {
          expect(Math.hypot(s.x - k.zx, s.y - k.zy)).withContext(k.id).toBeGreaterThanOrEqual(LUFT.strecke);
        }
      }
    }
  });

  it('blendet ein Sternbild aus, wenn das Netz ihm nahe kommt, und danach wieder ein', () => {
    const netz = fixture.componentInstance;
    const voll: NetzNachbar[] = Array.from({ length: 8 }, (_, i) => ({
      id: `s-${i}`,
      art: 'aussage',
      text: 'Ein recht langer Text zu einer Verbindung',
      kante: 'aehnlich',
      weiter: [{ id: `w-${i}`, art: 'aussage', text: 'Weiter weg', kante: 'aehnlich' }],
    }));
    netz.breite = 1280;
    netz.ring = [];
    netz.legen(false);
    const leer = netz.freieBilder.size;
    netz.ring = voll;
    netz.legen(false);
    expect(netz.freieBilder.size).toBeLessThan(leer);
    netz.ring = [];
    netz.legen(false);
    expect(netz.freieBilder.size).toBe(leer);
  });

  it('behaelt den Nebel beim Zoomen, solange die Mitglieder still stehen (nichts wird neu gezeichnet)', () => {
    const thema = { schluessel: 'energie', name: 'Energie', motiv: 'themen/energie.svg' };
    fixture.componentRef.setInput('nachbarn', [
      { ...nachbarn[1], motiv: thema.motiv },
      { ...nachbarn[2], motiv: thema.motiv },
    ]);
    fixture.detectChanges();
    const netz = fixture.componentInstance;
    const vorher = netz.hoefe[0].nebel;
    netz.zoomSchritt(1);
    expect(netz.hoefe[0].nebel).toBe(vorher);
  });

  it('laesst auch die Namen der Hoefe ausserhalb des weichen Rands', () => {
    const netz = fixture.componentInstance;
    const thema = { schluessel: 'energie', name: 'Energie', motiv: 'themen/energie.svg' };
    let namen = 0;
    for (const breite of [768, 1280, 1920]) {
      for (const n of [2, 3, 5, 8]) {
        netz.breite = breite;
        netz.ring = Array.from({ length: n }, (_, i) => ({ id: `h-${i}`, art: 'aussage', text: 'Strom ist teuer', kante: 'thema', naehe: null, motiv: thema.motiv, thema }));
        netz.legen(false);
        for (const h of netz.hoefe.filter((x) => x.name)) {
          namen++;
          expect(h.y + h.ry - 6).withContext(`${breite}/${n}`).toBeLessThanOrEqual(netz.hoehe - netz.rand.unten);
          expect(h.y + h.ry - 18).withContext(`${breite}/${n}`).toBeGreaterThanOrEqual(netz.rand.oben);
        }
      }
    }
    expect(namen).toBeGreaterThan(0);
  });

  it('beginnt den Weg neu, wenn man nicht aus dem Netz kommt', () => {
    fixture.componentRef.setInput('zentrum', { id: 'a-9', art: 'aussage', text: 'Ganz woanders' });
    fixture.detectChanges();

    expect(element().querySelector('.pfad')).toBeNull();
  });

  it('haelt auch bei einem Link aus Liste oder Weg das Netz an seiner Stelle', () => {
    const halten = spyOn(TestBed.inject(NetzStandService), 'halten');
    fixture.componentInstance.ansichtWechseln();
    fixture.detectChanges();
    element().querySelector<HTMLAnchorElement>('.l-zeile')!.dispatchEvent(new MouseEvent('click', { cancelable: true }));

    expect(halten).toHaveBeenCalledWith(element());
  });

  // Review #1084: Auf dem Start fuehrt der Knoten auf eine neue Seite, die oben oeffnet
  it('haelt und rueckt auf der Startseite nicht, die Zielseite oeffnet oben', () => {
    spyOn(window, 'matchMedia').and.returnValue({ matches: false } as MediaQueryList);
    adresse.and.returnValue('/search');
    fixture.componentRef.setInput('mitteOeffnet', true);
    fixture.detectChanges();
    const halten = spyOn(TestBed.inject(NetzStandService), 'halten');
    zweimal(element().querySelector<SVGGElement>('.knoten[data-knoten="a-2"]')!, klick);
    fixture.detectChanges();

    expect(router.navigate).toHaveBeenCalledWith(['/aussage', 'a-2']);
    expect(halten).not.toHaveBeenCalled();
    // Kein vorlaeufiges Umruecken: die alte Mitte bleibt, bis die Seite wechselt
    expect(element().querySelector('.ist-zentrum')?.getAttribute('data-knoten')).toBe('a-1');
    fixture.componentInstance.imNetzWeiter();
    expect(halten).not.toHaveBeenCalled();
  });

  it('haelt auch ohne mitteOeffnet nicht, wenn die Seite kein Netz hat', () => {
    adresse.and.returnValue('/search');
    const halten = spyOn(TestBed.inject(NetzStandService), 'halten');
    zweimal(element().querySelector<SVGGElement>('.knoten[data-knoten="a-2"]')!, klick);

    expect(halten).not.toHaveBeenCalled();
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
    await TestBed.configureTestingModule({
      imports: [NetzComponent],
      providers: [provideRouter([]), { provide: NachbarnService, useValue: { vorladen: () => undefined } }],
    }).compileComponents();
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

describe('NetzComponent: Sternbild je Aussage', () => {
  let fixture: ComponentFixture<NetzComponent>;
  let router: Router;

  const antwort = (i: number, nutzung: number): NetzNachbar => ({ id: `k-${i}`, art: 'commentary', text: `Antwort ${i}`, kante: 'antwort', nutzung });
  const nachbar = (i: number): NetzNachbar => ({ id: `a-${i}`, art: 'aussage', text: `Aussage ${i}`, kante: i % 2 ? 'aehnlich' : 'thema' });

  function anlegen(nachbarn: NetzNachbar[], hier: string | null = null): void {
    fixture = TestBed.createComponent(NetzComponent);
    fixture.componentRef.setInput('zentrum', { id: 'a-0', art: 'aussage', text: 'Die Mitte' });
    fixture.componentRef.setInput('nachbarn', nachbarn);
    fixture.componentRef.setInput('hier', hier);
    fixture.detectChanges();
  }

  function element(): HTMLElement {
    return fixture.nativeElement as HTMLElement;
  }

  function knoten(id: string): SVGGElement {
    return element().querySelector<SVGGElement>(`.knoten[data-knoten="${id}"]`)!;
  }

  const wenige = [antwort(1, 2), antwort(2, 9), nachbar(1), nachbar(2)];
  const viele = [...Array.from({ length: 12 }, (_, i) => antwort(i + 1, 20 - i)), ...Array.from({ length: 14 }, (_, i) => nachbar(i + 1))];

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [NetzComponent],
      providers: [provideRouter([]), { provide: NachbarnService, useValue: jasmine.createSpyObj('NachbarnService', ['vorladen']) }],
    }).compileComponents();
    router = TestBed.inject(Router);
    spyOn(router, 'navigate').and.resolveTo(true);
    spyOnProperty(router, 'url', 'get').and.returnValue('/aussage/a-0');
  });

  it('hebt beim Antippen den Punkt und sein Sternbild hervor, dimmt den Rest; Escape und Leere heben auf', () => {
    anlegen(wenige);
    const graf = element().querySelector('svg.graf')!;
    knoten('a-1').dispatchEvent(new MouseEvent('click'));
    fixture.detectChanges();

    expect(graf.classList).toContain('hat-wahl');
    expect(knoten('a-1').classList).toContain('gewaehlt');
    // Seine Verbindung zur Mitte gehoert dazu, die anderen Nachbarn nicht
    expect(knoten('a-0').classList).toContain('hervor');
    expect(knoten('a-2').classList).not.toContain('hervor');
    const karte = element().querySelector('.wahl-karte')!;
    expect(karte.textContent).toContain('Aussage 1');
    expect(karte.querySelector('button')?.textContent?.trim()).toBe('Öffnen');
    expect(router.navigate).not.toHaveBeenCalled();

    knoten('a-1').dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
    fixture.detectChanges();
    expect(graf.classList).not.toContain('hat-wahl');
    expect(element().querySelector('.wahl-karte')).toBeNull();

    knoten('a-1').dispatchEvent(new MouseEvent('click'));
    fixture.detectChanges();
    graf.dispatchEvent(new MouseEvent('click', { bubbles: true }));
    fixture.detectChanges();
    expect(graf.classList).not.toContain('hat-wahl');
  });

  it('oeffnet ueber den Knopf der Karte', () => {
    anlegen(wenige);
    knoten('k-2').dispatchEvent(new MouseEvent('click'));
    fixture.detectChanges();
    element().querySelector<HTMLButtonElement>('.wahl-oeffnen')!.click();
    expect(router.navigate).toHaveBeenCalledWith(['/beitrag', 'k-2']);
  });

  it('zeigt die Antworten meistgenutzt zuerst, groesser je oefter genutzt, ohne eigene Liste darunter', () => {
    anlegen(wenige);
    const kern = fixture.componentInstance.knoten.filter((k) => k.rolle === 'kern');
    expect(kern.map((k) => k.id)).toEqual(['k-2', 'k-1']);
    expect(kern[0].r).toBeGreaterThan(kern[1].r);
    // Die Liste „Weitere Antworten“ steht auf der Seite (Aussage- bzw. Beitragsseite), nicht im Netz
    expect(element().querySelector('.kurzliste')).toBeNull();
    // Die Listenansicht nennt die Antworten wie das Sternbild: meistgenutzt zuerst
    expect(fixture.componentInstance.gruppen[0].nachbarn.map((n) => n.id)).toEqual(['k-2', 'k-1']);
  });

  it('hebt den Punkt hervor, solange eine Zeile der Liste der Seite markiert ist (NetzStandService)', () => {
    anlegen(wenige);
    const stand = TestBed.inject(NetzStandService);
    stand.markiert.set('k-1');
    fixture.detectChanges();
    expect(element().querySelector('svg.graf')!.classList).toContain('hat-wahl');
    expect(knoten('k-1').classList).toContain('hervor');
    expect(knoten('a-0').classList).toContain('hervor');
    expect(knoten('k-2').classList).not.toContain('hervor');

    // Eine unbekannte Zeile (nicht im Bild) hebt nichts hervor
    stand.markiert.set('k-99');
    fixture.detectChanges();
    expect(element().querySelector('svg.graf')!.classList).not.toContain('hat-wahl');
    stand.markiert.set(null);
    fixture.detectChanges();
    expect(element().querySelector('svg.graf')!.classList).not.toContain('hat-wahl');
  });

  it('Escape auf „Öffnen“ hebt die Auswahl auf, der Fokus geht zurueck auf den Knoten', () => {
    anlegen(wenige);
    document.body.appendChild(element());
    knoten('a-1').dispatchEvent(new MouseEvent('click'));
    fixture.detectChanges();
    const oeffnen = element().querySelector<HTMLButtonElement>('.wahl-oeffnen')!;
    oeffnen.focus();
    oeffnen.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    fixture.detectChanges();
    expect(element().querySelector('.wahl-karte')).toBeNull();
    expect(document.activeElement?.getAttribute('data-knoten')).toBe('a-1');
    element().remove();
  });

  it('10 Antworten, keine Nachbarn: herauszoomen macht die weiteren Antworten erreichbar statt alles stumm', () => {
    anlegen(Array.from({ length: 10 }, (_, i) => antwort(i + 1, 30 - i)));
    document.body.appendChild(element());
    const netz = fixture.componentInstance;
    // Schmal 6, breit 8 Antworten in Ebene 1; die weiteren liegen innen und erscheinen ab Ebene 2
    const innen = netz.knoten.filter((k) => k.rolle === 'kern' && k.ebene === 2).map((k) => k.id);
    expect(innen.length).toBeGreaterThan(0);
    expect(innen).toContain('k-10');
    // Draussen liegen nur diese Antworten: der Hinweis steht, und er ist ein Knopf
    const hinweis = element().querySelector<SVGGElement>('.knoten.ist-hinweis')!;
    expect(hinweis.getAttribute('role')).toBe('button');

    hinweis.focus();
    hinweis.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter' }));
    fixture.detectChanges();
    expect(element().querySelector('svg.graf')!.getAttribute('data-stufe')).toBe('e2-fein');
    // Alle zehn Antworten sind antippbar und fokussierbar, auch die weiteren innen
    for (let i = 1; i <= 10; i++) {
      expect(knoten(`k-${i}`).getAttribute('role')).withContext(`k-${i}`).toBe('link');
      expect(knoten(`k-${i}`).getAttribute('tabindex')).withContext(`k-${i}`).not.toBeNull();
    }
    knoten('k-10').dispatchEvent(new MouseEvent('click'));
    fixture.detectChanges();
    expect(element().querySelector('.wahl-karte')?.textContent).toContain('Antwort 10');

    // Ohne Nachbarschaft geht es nicht weiter hinaus als bis dorthin, wo die Antworten bedienbar sind
    const verkleinern = element().querySelector<HTMLButtonElement>('.zoom-knopf[aria-label^="Verkleinern"]')!;
    verkleinern.click();
    verkleinern.click();
    fixture.detectChanges();
    expect(element().querySelector('svg.graf')!.getAttribute('data-stufe')).toBe('e2-fein');
    expect(knoten('k-10').getAttribute('role')).toBe('link');
    element().remove();
  });

  it('ohne Nachbarn und ohne weitere Antworten steht kein Hinweis am Rand', () => {
    anlegen([antwort(1, 3), antwort(2, 1)]);
    expect(element().querySelector('.knoten.ist-hinweis')).toBeNull();
  });

  it('sagt den Stufenwechsel per Knopf an', () => {
    anlegen(viele);
    element().querySelector<HTMLButtonElement>('.zoom-knopf[aria-label^="Verkleinern"]')!.click();
    fixture.detectChanges();
    expect(element().querySelector('[aria-live="polite"]')?.textContent).toContain('Zoom: Sternbild, nur der meistgenutzte Titel');
  });

  it('nimmt den Titel „erster“ nach der Nutzung, auch nach dem Neuzentrieren (nicht nach der DOM-Reihenfolge)', () => {
    spyOn(window, 'matchMedia').and.returnValue({ matches: false } as MediaQueryList);
    anlegen([antwort(1, 9), antwort(2, 3), nachbar(1)]);
    const netz = fixture.componentInstance;
    const titel = () => netz.knoten.filter((k) => k.rolle === 'kern' && netz.titelSichtbar(k)).map((k) => k.id);
    element().querySelector<HTMLButtonElement>('.zoom-knopf[aria-label^="Verkleinern"]')!.click();
    fixture.detectChanges();
    expect(element().querySelector('svg.graf')!.getAttribute('data-stufe')).toBe('e1-grob');
    expect(titel()).toEqual(['k-1']);

    // Neue Mitte mit denselben Antworten, nun k-2 meistgenutzt: Im DOM bleibt k-1 vorn (Fokus stabil)
    fixture.componentRef.setInput('zentrum', { id: 'a-9', art: 'aussage', text: 'Neue Mitte' });
    fixture.componentRef.setInput('nachbarn', [antwort(1, 1), antwort(2, 12), nachbar(1)]);
    fixture.detectChanges();
    const kernImDom = netz.knoten.filter((k) => k.rolle === 'kern').map((k) => k.id);
    expect(kernImDom).toEqual(['k-1', 'k-2']);
    element().querySelector<HTMLButtonElement>('.zoom-knopf[aria-label^="Verkleinern"]')!.click();
    fixture.detectChanges();
    expect(titel()).toEqual(['k-2']);
  });

  it('waehlt bei vielen Kandidaten aus und deutet den Rest nur mit einem stummen Punkt am Rand an', () => {
    anlegen(viele);
    const netz = fixture.componentInstance;
    const sichtbar = netz.knoten.filter((k) => netz.darstellung(k).form !== 'aus' && !k.hinweis);
    // Mitte, Antworten und Nachbarn der ersten Ebene, nicht alle 26
    expect(sichtbar.length).toBeLessThan(16);
    const hinweis = element().querySelector<SVGGElement>('.knoten.ist-hinweis')!;
    expect(hinweis.getAttribute('aria-label')).toBe('Weiter herauszoomen');
    expect(hinweis.textContent?.trim()).toBe('');
    expect(hinweis.querySelector('.k-label')).toBeNull();
  });

  it('zoomt mit dem Randhinweis eine Ebene heraus: Verborgenes erscheint, Positionen bleiben, der Fokus geht zur Mitte', () => {
    anlegen(viele);
    document.body.appendChild(element());
    const netz = fixture.componentInstance;
    const vorher = new Map(netz.knoten.map((k) => [k.id, [k.x, k.y]]));
    const ebene2 = netz.knoten.find((k) => k.rolle === 'rand' && k.ebene === 2)!;
    expect(netz.darstellung(ebene2).form).toBe('aus');
    expect(element().querySelector('svg.graf')!.getAttribute('data-stufe')).toBe('e1-fein');

    const hinweis = element().querySelector<SVGGElement>('.knoten.ist-hinweis')!;
    hinweis.focus();
    hinweis.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter' }));
    fixture.detectChanges();

    expect(element().querySelector('svg.graf')!.getAttribute('data-stufe')).toBe('e2-fein');
    expect(netz.darstellung(ebene2).form).toBe('voll');
    expect(element().querySelector('.knoten.ist-hinweis')?.classList).toContain('form-aus');
    for (const k of netz.knoten) {
      expect([k.x, k.y]).toEqual(vorher.get(k.id)!);
    }
    expect(document.activeElement?.getAttribute('data-knoten')).toBe('a-0');
    element().remove();
  });

  it('wechselt die Detailstufe mit dem Massstab, je Knopfdruck eine Stufe', () => {
    anlegen(viele);
    const stufe = () => element().querySelector('svg.graf')!.getAttribute('data-stufe');
    const verkleinern = element().querySelector<HTMLButtonElement>('.zoom-knopf[aria-label^="Verkleinern"]')!;
    const folge: (string | null)[] = [stufe()];
    for (let i = 0; i < 4; i++) {
      verkleinern.click();
      fixture.detectChanges();
      folge.push(stufe());
    }
    expect(folge).toEqual(['e1-fein', 'e1-grob', 'e2-fein', 'e2-grob', 'e2-grob']);
  });

  it('hebt auf der Beitragsseite den Beitrag im Sternbild seiner Aussage deutlich hervor', () => {
    anlegen(viele, 'k-12');
    const netz = fixture.componentInstance;
    const hier = knoten('k-12');
    // Auch wenig genutzt steht er in der ersten Ebene, voll und mit Titel
    expect(netz.knoten.find((k) => k.id === 'k-12')?.ebene).toBe(1);
    expect(hier.classList).toContain('ist-hier');
    expect(hier.getAttribute('aria-current')).toBe('page');
    expect(hier.getAttribute('aria-label')).toContain('Diese Seite');
    expect(hier.querySelector('.hier-ring')).not.toBeNull();

    let kopf = false;
    netz.zumKopf.subscribe(() => (kopf = true));
    hier.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter' }));
    expect(kopf).toBeTrue();

    // Die Aussage in der Mitte ist hier ein Ziel: erst hervorheben, dann oeffnen
    knoten('a-0').dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter' }));
    knoten('a-0').dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter' }));
    expect(router.navigate).toHaveBeenCalledWith(['/aussage', 'a-0']);
  });

  it('wechselt im selben Sternbild nur die Hervorhebung, ohne umzuruecken', () => {
    spyOn(window, 'matchMedia').and.returnValue({ matches: false } as MediaQueryList);
    anlegen(wenige, 'k-1');
    const vorher = fixture.componentInstance.knoten.map((k) => [k.id, k.x, k.y]);
    knoten('k-2').dispatchEvent(new MouseEvent('click'));
    knoten('k-2').dispatchEvent(new MouseEvent('click'));
    fixture.detectChanges();

    expect(router.navigate).toHaveBeenCalledWith(['/beitrag', 'k-2']);
    expect(element().querySelector('.ist-zentrum')?.getAttribute('data-knoten')).toBe('a-0');
    expect(knoten('k-2').classList).toContain('ist-hier');
    expect(fixture.componentInstance.knoten.map((k) => [k.id, k.x, k.y])).toEqual(vorher);
  });
});

describe('NetzComponent: mehrere Sternbilder (Beitrag auf mehrere Aussagen)', () => {
  let fixture: ComponentFixture<NetzComponent>;
  let router: Router;

  const bild = (a: string, antworten: [string, number][]): AussageNetz => ({
    aussage: { id: a, text: `Aussage ${a} mit etwas Text`, themen: [] },
    antworten: antworten.map(([id, nutzung]) => ({ id, content_type: 'commentary', titel: `Antwort ${id}`, nutzung })),
    nachbarn: [],
    paare: [],
    gesucht: null,
    mehr_antworten: false,
  });
  const zwei = [
    bild('a1', [['x1', 9], ['b', 4], ['x2', 3], ['x3', 2], ['x4', 1], ['x5', 1], ['x6', 1], ['x7', 1]]),
    bild('a2', [['y1', 5], ['y2', 2]]),
  ];
  const eigene: NetzNachbar[] = [
    { id: 'a1', art: 'aussage', text: 'A1', kante: 'antwort' },
    { id: 'a2', art: 'aussage', text: 'A2', kante: 'antwort' },
  ];

  function anlegen(sternbilder: AussageNetz[], breite = 1200): void {
    fixture = TestBed.createComponent(NetzComponent);
    fixture.componentInstance.breite = breite;
    fixture.componentRef.setInput('zentrum', { id: 'b', art: 'commentary', text: 'Der Beitrag' });
    fixture.componentRef.setInput('nachbarn', eigene);
    fixture.componentRef.setInput('sternbilder', sternbilder);
    fixture.detectChanges();
  }

  function element(): HTMLElement {
    return fixture.nativeElement as HTMLElement;
  }

  function knoten(id: string): SVGGElement {
    return element().querySelector<SVGGElement>(`.knoten[data-knoten="${id}"]`)!;
  }

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [NetzComponent],
      providers: [provideRouter([]), { provide: NachbarnService, useValue: jasmine.createSpyObj('NachbarnService', ['vorladen']) }],
    }).compileComponents();
    router = TestBed.inject(Router);
    spyOn(router, 'navigate').and.resolveTo(true);
    spyOnProperty(router, 'url', 'get').and.returnValue('/beitrag/b');
  });

  it('zeigt in der Liste je Aussage ihre Antworten, meistgenutzt zuerst, ohne diese Seite', () => {
    anlegen(zwei);
    fixture.componentInstance.ansichtWechseln();
    fixture.detectChanges();
    const titel = Array.from(element().querySelectorAll('.liste h3')).map((h) => h.textContent!.replace(/\s+/g, ' ').trim());
    expect(titel).toContain('Antworten auf „Aussage a1 mit etwas Text“ (7)');
    expect(titel).toContain('Antworten auf „Aussage a2 mit etwas Text“ (2)');
    const zeilen = Array.from(element().querySelectorAll('.liste a.l-zeile')).map((a) => a.textContent!);
    expect(zeilen.some((z) => z.includes('Antwort y1') && z.includes('5-mal genutzt'))).toBeTrue();
    expect(zeilen.some((z) => z.includes('Antwort b'))).toBeFalse();
  });

  it('haelt bei 320 px (zwei und drei Sternbilder) alle Punkte im Feld, ohne dass zwei aufeinander liegen', () => {
    spyOn(window, 'matchMedia').and.returnValue({ matches: true } as MediaQueryList);
    const drei = [...zwei, bild('a3', [['z1', 4], ['z2', 3], ['z3', 2], ['y1', 1]])];
    for (const [bilder, nachbarn] of [
      [zwei, eigene],
      [drei, [...eigene, { id: 'a3', art: 'aussage', text: 'A3', kante: 'antwort' }]],
    ] as [AussageNetz[], NetzNachbar[]][]) {
      fixture = TestBed.createComponent(NetzComponent);
      fixture.componentInstance.breite = 320;
      fixture.componentRef.setInput('zentrum', { id: 'b', art: 'commentary', text: 'Der Beitrag' });
      fixture.componentRef.setInput('nachbarn', nachbarn);
      fixture.componentRef.setInput('sternbilder', bilder);
      fixture.detectChanges();
      const netz = fixture.componentInstance;
      const sichtbar = netz.knoten.filter((k) => !k.hinweis && k.ebene === 1);
      expect(sichtbar.length).toBeGreaterThan(bilder.length * 2);
      for (const [i, k] of sichtbar.entries()) {
        expect(k.x - k.r).withContext(`${bilder.length}: ${k.id}`).toBeGreaterThanOrEqual(0);
        expect(k.x + k.r).withContext(`${bilder.length}: ${k.id}`).toBeLessThanOrEqual(320);
        expect(k.y).toBeGreaterThan(0);
        expect(k.y).toBeLessThan(netz.hoehe);
        for (const l of sichtbar.slice(i + 1)) {
          expect(Math.hypot(k.x - l.x, k.y - l.y)).withContext(`${bilder.length}: ${k.id}/${l.id}`).toBeGreaterThan(k.r + l.r);
        }
      }
    }
  });

  it('zeigt je Aussage ihr Sternbild, den Beitrag als Bruecke in der Mitte (Seite, aria-current)', () => {
    anlegen(zwei);
    const netz = fixture.componentInstance;
    expect(netz.bruecke).toBeTrue();
    const mitte = element().querySelector('.ist-zentrum')!;
    expect(mitte.getAttribute('data-knoten')).toBe('b');
    expect(mitte.getAttribute('aria-current')).toBe('page');
    expect(mitte.getAttribute('aria-label')).toContain('Antwortet auf 2 Aussagen');
    expect(knoten('a1').classList).toContain('ist-kopf');
    expect(knoten('a2').getAttribute('aria-label')).toContain('Die Aussage dazu, 2 von 2');
    expect(knoten('y1').getAttribute('aria-label')).toContain('Antwort auf „Aussage a2 mit etwas Text“');
    // Der Beitrag selbst steht nicht noch einmal in einem Sternbild
    expect(element().querySelectorAll('.knoten[data-knoten="b"]').length).toBe(1);

    let kopf = false;
    netz.zumKopf.subscribe(() => (kopf = true));
    mitte.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter' }));
    expect(kopf).toBeTrue();
  });

  it('zeigt auch in der Bruecke jeden Pfeil zur Aussage, die Zeichenerklaerung nur mit Antwort', () => {
    // Ohne Gleiten: die Linien stehen gleich an ihrem Ziel
    spyOn(window, 'matchMedia').and.returnValue({ matches: true } as MediaQueryList);
    anlegen(zwei);
    const netz = fixture.componentInstance;
    const wo = (id: string) => netz.knoten.find((k) => k.id === id)!;
    const spitze = (von: string, zu: string) => {
      const k = netz.kanten.find((x) => (x.von === von && x.zu === zu) || (x.von === zu && x.zu === von))!;
      expect(k.p).withContext(`${von}-${zu}`).not.toBe('');
      return k.p.slice(1).split(' ')[0].split(',').map(Number);
    };
    const abstand = (p: number[], id: string) => Math.hypot(p[0] - wo(id).x, p[1] - wo(id).y);
    // Die Bruecke antwortet auf beide Aussagen: die Spitze liegt an der Aussage, nicht am Beitrag
    for (const a of ['a1', 'a2']) {
      const p = spitze('b', a);
      expect(abstand(p, a)).toBeLessThan(abstand(p, 'b'));
    }
    // Die Antworten im Sternbild zeigen zu ihrer Aussage
    const p = spitze('y1', 'a2');
    expect(abstand(p, 'a2')).toBeLessThan(abstand(p, 'y1'));
    const zeichen = Array.from(element().querySelectorAll('.zeichen-art'));
    expect(zeichen.map((z) => z.textContent!.split(',')[0].trim())).toEqual(['Antwort']);
    expect(zeichen[0].querySelector('.k-pfeil')).not.toBeNull();
  });

  it('zeigt am Handy bei drei Aussagen zwei Sternbilder, die dritte leise am Rand, und keine Antwort auf einem Titel', () => {
    spyOn(window, 'matchMedia').and.returnValue({ matches: true } as MediaQueryList);
    const lang = (a: string, ids: string[]): AussageNetz => ({
      ...bild(a, ids.map((id, i) => [id, 9 - i] as [string, number])),
      aussage: { id: a, text: 'Wärmepumpen funktionieren nur im Neubau', themen: [] },
      antworten: ids.map((id, i) => ({ id, content_type: 'commentary', titel: 'Wer früh plant, zahlt weniger', nutzung: 9 - i })),
    });
    const drei = [lang('a1', ['p1', 'p2', 'p3', 'p4']), lang('a2', ['q1', 'q2', 'q3', 'q4']), lang('a3', ['r1', 'r2', 'r3', 'r4'])];
    fixture = TestBed.createComponent(NetzComponent);
    fixture.componentInstance.breite = 360;
    fixture.componentRef.setInput('zentrum', { id: 'b', art: 'commentary', text: 'Rechenweg: Strom gegen Gas über fünfzehn Jahre' });
    fixture.componentRef.setInput('nachbarn', [...eigene, { id: 'a3', art: 'aussage', text: 'A3', kante: 'antwort' }]);
    fixture.componentRef.setInput('sternbilder', drei);
    fixture.detectChanges();

    const netz = fixture.componentInstance as unknown as {
      knoten: (LageKnoten & { zeilen: string[]; ly: number; anker: string })[];
      titelKasten(k: unknown): { l: number; r: number; o: number; u: number };
    };
    // Sebastian 19.12.2026: am Handy hoechstens zwei Sternbilder, die dritte Aussage als leiser Punkt am Rand
    expect(netz.knoten.filter((k) => k.kopf).map((k) => k.id)).toEqual(['a1', 'a2']);
    const rand = netz.knoten.find((k) => k.id === 'a3')!;
    expect([rand.tiefe, rand.rolle, rand.eltern]).toEqual([2, 'weiter', 'b']);
    expect(netz.knoten.some((k) => k.id === 'r1')).toBeFalse();
    const titel = netz.knoten.filter((k) => (k.kopf || k.tiefe === 0) && k.zeilen.length).map((k) => netz.titelKasten(k));
    const antworten = netz.knoten.filter((k) => k.bild !== undefined && !k.kopf && k.tiefe === 1 && k.ebene === 1 && k.zeilen.length);
    expect(antworten.length).toBeGreaterThan(6);
    for (const k of antworten) {
      const a = netz.titelKasten(k);
      for (const b of titel) {
        // Beruehren (unter 1 px) zaehlt nicht
        expect(a.l < b.r - 1 && b.l < a.r - 1 && a.o < b.u - 1 && b.o < a.u - 1).withContext(k.id).toBeFalse();
      }
    }
    // Ausgewichen wird nach oben oder zur Seite, im Feld
    expect(antworten.some((k) => k.ly < 0 || k.anker !== 'middle')).toBeTrue();
    for (const k of antworten) {
      const a = netz.titelKasten(k);
      expect(a.l).withContext(k.id).toBeGreaterThanOrEqual(0);
      expect(a.r).withContext(k.id).toBeLessThanOrEqual(360);
    }
  });

  it('laesst am Handy (320, 360 px; zwei und drei Sternbilder) keine Linie der Bruecke durch einen Titel laufen', () => {
    spyOn(window, 'matchMedia').and.returnValue({ matches: true } as MediaQueryList);
    const lang = (a: string, ids: string[]): AussageNetz => ({
      ...bild(a, ids.map((id, i) => [id, 9 - i] as [string, number])),
      aussage: { id: a, text: 'Wärmepumpen funktionieren nur im Neubau', themen: [] },
      antworten: ids.map((id, i) => ({ id, content_type: 'commentary', titel: 'Strompreis sinkt mit jedem Jahr', nutzung: 9 - i })),
    });
    const zweiLang = [lang('a1', ['p1', 'p2', 'p3', 'g1']), lang('a2', ['q1', 'q2', 'g1'])];
    const dreiLang = [lang('a1', ['p1', 'p2', 'p3', 'p4']), lang('a2', ['q1', 'q2', 'q3', 'q4']), lang('a3', ['r1', 'r2', 'r3', 'r4'])];
    const a3: NetzNachbar = { id: 'a3', art: 'aussage', text: 'A3', kante: 'antwort' };
    for (const breite of [320, 360]) {
      for (const [bilder, nachbarn] of [
        [zweiLang, eigene],
        [dreiLang, [...eigene, a3]],
      ] as [AussageNetz[], NetzNachbar[]][]) {
        fixture = TestBed.createComponent(NetzComponent);
        fixture.componentInstance.breite = breite;
        fixture.componentRef.setInput('zentrum', { id: 'b', art: 'commentary', text: 'Rechenweg: Strom gegen Gas über fünfzehn Jahre' });
        fixture.componentRef.setInput('nachbarn', nachbarn);
        fixture.componentRef.setInput('sternbilder', bilder);
        fixture.detectChanges();
        const netz = fixture.componentInstance as unknown as {
          kanten: { von: string; zu: string; tiefe: number; d: string; p: string }[];
          sichtbareTitel(): { l: number; r: number; o: number; u: number }[];
        };
        const fall = `${breite} px, ${bilder.length}`;
        const titel = netz.sichtbareTitel();
        // Titel der Bruecke, aller Aussagen und der Antworten
        expect(titel.length).withContext(fall).toBeGreaterThan(bilder.length * 2);
        const linien = netz.kanten.filter((k) => k.von === 'b' && k.tiefe === 1);
        // Am Handy hoechstens zwei Sternbilder (19.12.): die dritte Aussage haengt leise am Rand (Ebene 2)
        expect(linien.map((k) => k.zu).sort()).withContext(fall).toEqual(bilder.slice(0, 2).map((b) => b.aussage.id));
        for (const k of linien) {
          expect(k.d).withContext(`${fall}: ${k.zu}`).not.toBe('');
          expect(k.p).withContext(`${fall}: ${k.zu}`).not.toBe('');
          // Jedes Stueck des Wegs abgetastet: kein Punkt innerhalb eines Titels (1 px Spiel)
          const zahlen = k.d.match(/-?\d+(\.\d+)?/g)!.map(Number);
          for (let j = 0; j < zahlen.length; j += 4) {
            const [x1, y1, x2, y2] = zahlen.slice(j, j + 4);
            for (let t = 0; t <= 1; t += 0.02) {
              const x = x1 + (x2 - x1) * t;
              const y = y1 + (y2 - y1) * t;
              const drin = titel.some((b) => x > b.l + 1 && x < b.r - 1 && y > b.o + 1 && y < b.u - 1);
              expect(drin).withContext(`${fall}: b>${k.zu} bei ${x.toFixed(0)},${y.toFixed(0)}`).toBeFalse();
            }
          }
        }
      }
    }
  });

  it('sagt bei einer geteilten Antwort beide Aussagen an („Antwort auf … und …“)', () => {
    const geteilt = [
      bild('a1', [['x1', 9], ['g', 4]]),
      bild('a2', [['y1', 5], ['g', 2]]),
    ];
    anlegen(geteilt);
    const satz = knoten('g').getAttribute('aria-label')!;
    expect(satz).toContain('Antwort auf „Aussage a1 mit etwas Text“ und „Aussage a2 mit etwas Text“');
    expect(element().querySelectorAll('.knoten[data-knoten="g"]').length).toBe(1);
    // Drei Aussagen: mit Komma und „und“
    fixture = TestBed.createComponent(NetzComponent);
    fixture.componentInstance.breite = 1200;
    fixture.componentRef.setInput('zentrum', { id: 'b', art: 'commentary', text: 'Der Beitrag' });
    fixture.componentRef.setInput('nachbarn', [...eigene, { id: 'a3', art: 'aussage', text: 'A3', kante: 'antwort' }]);
    fixture.componentRef.setInput('sternbilder', [...geteilt, bild('a3', [['g', 1]])]);
    fixture.detectChanges();
    expect(knoten('g').getAttribute('aria-label')).toContain(
      'Antwort auf „Aussage a1 mit etwas Text“, „Aussage a2 mit etwas Text“ und „Aussage a3 mit etwas Text“',
    );
  });

  it('waehlt mit dem ersten Tippen aus, das zweite oeffnet', () => {
    anlegen(zwei);
    knoten('a2').dispatchEvent(new MouseEvent('click'));
    fixture.detectChanges();
    expect(knoten('a2').classList).toContain('gewaehlt');
    expect(router.navigate).not.toHaveBeenCalled();
    knoten('a2').dispatchEvent(new MouseEvent('click'));
    expect(router.navigate).toHaveBeenCalledWith(['/aussage', 'a2']);
  });

  it('behaelt die Lage ueber alle Detailstufen; die Aussagen bleiben voll und beschriftet', () => {
    anlegen(zwei);
    const netz = fixture.componentInstance;
    const lage = () => new Map(netz.knoten.map((k) => [k.id, [k.zx, k.zy]]));
    const vorher = lage();
    const stufe = () => element().querySelector('svg.graf')!.getAttribute('data-stufe');
    const verkleinern = element().querySelector<HTMLButtonElement>('.zoom-knopf[aria-label^="Verkleinern"]')!;
    const folge = [stufe()];
    for (let i = 0; i < 3; i++) {
      verkleinern.click();
      fixture.detectChanges();
      folge.push(stufe());
      expect(knoten('a1').classList).toContain('form-voll');
      expect(knoten('a1').classList).not.toContain('titel-aus');
    }
    // Ohne Rand endet es dort, wo die weiteren Antworten antippbar sind
    expect(folge).toEqual(['e1-fein', 'e1-grob', 'e2-fein', 'e2-fein']);
    expect(lage()).toEqual(vorher);
    // In der Uebersicht traegt je Sternbild nur die meistgenutzte Antwort ihren Titel
    netz.einpassen();
    verkleinern.click();
    fixture.detectChanges();
    expect(knoten('x1').classList).not.toContain('titel-aus');
    expect(knoten('y1').classList).not.toContain('titel-aus');
    expect(knoten('x2').classList).toContain('titel-aus');
  });

  it('wandert mit Pfeiltasten: Beitrag, dann je Sternbild die Aussage und ihre Antworten', () => {
    anlegen(zwei);
    const folge: (string | null)[] = [];
    let aktiv: Element = element().querySelector('.ist-zentrum')!;
    for (let i = 0; i < 10; i++) {
      folge.push(aktiv.getAttribute('data-knoten'));
      aktiv.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight' }));
      aktiv = knoten(fixture.componentInstance.fokusKnoten!);
    }
    expect(folge.slice(0, 2)).toEqual(['b', 'a1']);
    const a2 = folge.indexOf('a2');
    expect(folge.slice(2, a2).every((id) => id!.startsWith('x'))).toBeTrue();
    expect(folge.slice(a2 + 1, a2 + 3).sort()).toEqual(['y1', 'y2']);
  });

  it('rueckt beim Oeffnen einer Aussage sie in die Mitte, die Bruecke ist dann vorbei', () => {
    spyOn(window, 'matchMedia').and.returnValue({ matches: false } as MediaQueryList);
    anlegen(zwei);
    knoten('a1').dispatchEvent(new MouseEvent('click'));
    knoten('a1').dispatchEvent(new MouseEvent('click'));
    fixture.detectChanges();
    const netz = fixture.componentInstance;
    expect(netz.bruecke).toBeFalse();
    expect(element().querySelector('.ist-zentrum')?.getAttribute('data-knoten')).toBe('a1');
    // Ihre Antworten stehen schon um sie, der Beitrag als eine davon
    expect(netz.knoten.some((k) => k.id === 'b' && k.rolle === 'kern')).toBeTrue();
  });

  it('mit nur einem Sternbild bleibt es beim Bisherigen (keine Bruecke)', () => {
    anlegen([zwei[0]]);
    expect(fixture.componentInstance.bruecke).toBeFalse();
    expect(element().querySelector('.ist-kopf')).toBeNull();
  });

  it('ist am Handy hoeher und haelt alle Knoten im Feld', () => {
    anlegen(zwei, 360);
    const netz = fixture.componentInstance;
    expect(netz.hoehe).toBe(hoeheBrueckeSchmal(2));
    for (const k of netz.knoten) {
      expect(k.zx).toBeGreaterThan(0);
      expect(k.zx).toBeLessThan(360);
    }
  });
});
