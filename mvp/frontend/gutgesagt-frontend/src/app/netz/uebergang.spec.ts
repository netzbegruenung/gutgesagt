import { TestBed } from '@angular/core/testing';
import { ActivatedRouteSnapshot, NavigationEnd, NavigationStart, Router, Scroll, UrlTree, ViewTransitionInfo, convertToParamMap } from '@angular/router';
import { Subject } from 'rxjs';

import type { KartenDaten } from '../beitragskarte/karten-daten';
import { PFEIL_ZURUECK } from '../services/navigation.service';
import { DREHUNG_SCHUTZ_MS, KARTEN_NAME, UebergangService } from './uebergang';

/** Eine Route wie der Router sie meldet: Wurzel, darunter die Seite. */
function route(path: string, id?: string): ActivatedRouteSnapshot {
  const kind = { routeConfig: { path }, paramMap: convertToParamMap(id ? { id } : {}), firstChild: null };
  return { firstChild: kind, routeConfig: null, paramMap: convertToParamMap({}) } as unknown as ActivatedRouteSnapshot;
}

const DATEN = { id: 'b-1', titel: 'Wärmepumpen sparen Geld' } as KartenDaten;

describe('UebergangService (Einstieg Detailseite, Variante A)', () => {
  let service: UebergangService;
  let router: { url: string; ziel: string | null; info?: string; stand: ActivatedRouteSnapshot };
  let ereignisse: Subject<unknown>;
  let weniger: boolean;
  let karte: HTMLElement;
  let enden: (() => void)[] = [];

  function info(von: ActivatedRouteSnapshot, zu: ActivatedRouteSnapshot) {
    let ende!: () => void;
    const finished = new Promise<undefined>((r) => (ende = () => r(undefined)));
    enden.push(ende);
    const transition = { skipTransition: jasmine.createSpy('skipTransition'), finished } as unknown as ViewTransition;
    return { info: { transition, from: von, to: zu } as ViewTransitionInfo, transition, ende };
  }

  const html = () => document.documentElement.classList;

  beforeEach(() => {
    router = { url: '/result?searchQuery=Heizung', ziel: null, stand: route('result') };
    ereignisse = new Subject<unknown>();
    weniger = false;
    TestBed.configureTestingModule({
      providers: [
        {
          provide: Router,
          useValue: {
            get url() {
              return router.url;
            },
            getCurrentNavigation: () => (router.ziel ? { finalUrl: router.ziel as unknown as UrlTree, extras: { info: router.info } } : null),
            serializeUrl: (u: unknown) => String(u),
            events: ereignisse,
            get routerState() {
              return { snapshot: { root: router.stand } };
            },
          },
        },
      ],
    });
    service = TestBed.inject(UebergangService);
    spyOn(window, 'matchMedia').and.callFake((q: string) => ({ matches: weniger && q.includes('reduce') }) as MediaQueryList);
    karte = document.createElement('article');
    document.body.appendChild(karte);
  });

  afterEach(async () => {
    karte.remove();
    // Sonst hoert ein offener Uebergang im naechsten Test noch mit
    enden.forEach((e) => e());
    enden = [];
    await new Promise((r) => setTimeout(r));
    html().remove('vt-aktiv', 'vt-vor', 'vt-zurueck', 'vt-weniger', 'vt-drehen', 'vt-alt');
  });

  it('überspringt jeden Wechsel, der nicht von einer angetippten Karte kommt', () => {
    const { info: i, transition } = info(route('result'), route('beitrag/:id', 'b-1'));
    service.erstellt(i);
    expect(transition.skipTransition).toHaveBeenCalled();
    expect(html()).not.toContain('vt-aktiv');
  });

  it('hin: nur die angetippte Karte trägt den Namen, danach ist alles wieder frei', async () => {
    service.starten(DATEN, 'titel', karte);
    const { info: i, transition, ende } = info(route('result'), route('beitrag/:id', 'b-1'));
    service.erstellt(i);
    expect(transition.skipTransition).not.toHaveBeenCalled();
    expect(karte.style.getPropertyValue('view-transition-name')).toBe(KARTEN_NAME);
    expect(html()).toContain('vt-vor');

    ende();
    await Promise.resolve();
    await Promise.resolve();
    expect(karte.style.getPropertyValue('view-transition-name')).toBe('');
    expect(html()).not.toContain('vt-aktiv');
  });

  it('weniger Bewegung: kein Name, nur die Überblendung', () => {
    weniger = true;
    service.starten(DATEN, 'satz', karte);
    const { info: i, transition } = info(route('result'), route('beitrag/:id', 'b-1'));
    service.erstellt(i);
    expect(transition.skipTransition).not.toHaveBeenCalled();
    expect(karte.style.getPropertyValue('view-transition-name')).toBe('');
    expect(html()).toContain('vt-weniger');
    expect(html()).not.toContain('vt-vor');
  });

  it('die Seite bekommt die Karte vorab, nur kurz nach dem Antippen', () => {
    service.starten(DATEN, 'titel', karte);
    expect(service.vorlaeufig('b-1')).toBe(DATEN);
    expect(service.vorlaeufig('b-2')).toBeNull();
    expect(service.kamUeberEinstieg('b-1')).toBeTrue();
    jasmine.clock().install();
    jasmine.clock().mockDate(new Date(Date.now() + 10_000));
    expect(service.vorlaeufig('b-1')).toBeNull();
    jasmine.clock().uninstall();
  });

  it('zurück (auch Browser-Zurück): Rück-Übergang, der Fokus geht einmal an den Auslöser', () => {
    service.starten(DATEN, 'satz', karte);
    service.erstellt(info(route('result'), route('beitrag/:id', 'b-1')).info);

    router.ziel = '/result?searchQuery=Heizung';
    const { info: i, transition } = info(route('beitrag/:id', 'b-1'), route('result'));
    service.erstellt(i);
    expect(transition.skipTransition).not.toHaveBeenCalled();
    expect(html()).toContain('vt-zurueck');

    const neu = document.createElement('article');
    expect(service.rueckFokusNehmen('b-2', neu)).toBeNull();
    expect(service.rueckFokusNehmen('b-1', neu)).toBe('satz');
    expect(neu.style.getPropertyValue('view-transition-name')).toBe(KARTEN_NAME);
    // Steht der Beitrag zweimal da, nimmt nur die erste Karte Fokus und Namen
    expect(service.rueckFokusNehmen('b-1', document.createElement('article'))).toBeNull();
  });

  it('von der Seite woandershin ist kein Rückweg', () => {
    service.starten(DATEN, 'titel', karte);
    service.erstellt(info(route('result'), route('beitrag/:id', 'b-1')).info);
    router.ziel = '/garten';
    const { info: i, transition } = info(route('beitrag/:id', 'b-1'), route('garten'));
    service.erstellt(i);
    expect(transition.skipTransition).toHaveBeenCalled();
    expect(service.rueckFokusNehmen('b-1', null)).toBeNull();
  });

  it('von Beitrag zu Beitrag (Netz) läuft kein Übergang', () => {
    service.starten(DATEN, 'titel', karte);
    const { info: i, transition } = info(route('beitrag/:id', 'b-1'), route('beitrag/:id', 'b-2'));
    service.erstellt(i);
    expect(transition.skipTransition).toHaveBeenCalled();
  });

  it('eine weitere Karte dreht sich zum neuen Beitrag um; der Name geht mit dem neuen Bild auf ihn über', async () => {
    service.wechselStarten('b-2', karte);
    const { info: i, transition, ende } = info(route('beitrag/:id', 'b-1'), route('beitrag/:id', 'b-2'));
    service.erstellt(i);
    expect(transition.skipTransition).not.toHaveBeenCalled();
    expect(html()).toContain('vt-drehen');
    expect(html()).toContain('vt-alt');
    expect(karte.style.getPropertyValue('view-transition-name')).toBe(KARTEN_NAME);

    expect(service.wechselZu('b-3')).toBeFalse();
    expect(service.wechselZu('b-2')).toBeTrue();
    expect(html()).not.toContain('vt-alt');
    expect(karte.style.getPropertyValue('view-transition-name')).toBe('');
    expect(service.wechselZu('b-2')).toBeFalse();

    ende();
    await new Promise((r) => setTimeout(r));
    expect(html()).not.toContain('vt-aktiv');
  });

  it('eine weitere Karte dreht sich bei weniger Bewegung nicht', () => {
    weniger = true;
    service.wechselStarten('b-2', karte);
    const { info: i, transition } = info(route('beitrag/:id', 'b-1'), route('beitrag/:id', 'b-2'));
    service.erstellt(i);
    expect(transition.skipTransition).toHaveBeenCalled();
    expect(html()).not.toContain('vt-aktiv');
  });

  it('ohne View Transitions: der Rückweg zur Trefferseite gibt den Fokus trotzdem zurück', () => {
    spyOnProperty(UebergangService.prototype, 'mitViewTransitions', 'get').and.returnValue(false);
    service.starten(DATEN, 'satz', karte);
    const herkunft = router.url;
    router.stand = route('beitrag/:id', 'b-1');
    ereignisse.next(new NavigationEnd(1, '/beitrag/b-1', '/beitrag/b-1'));
    expect(service.rueckFokusNehmen('b-1', karte)).toBeNull();

    router.stand = route('result');
    ereignisse.next(new NavigationEnd(2, herkunft, herkunft));
    expect(service.rueckFokusNehmen('b-1', karte)).toBe('satz');
    expect(service.rueckFokusNehmen('b-1', karte)).toBeNull();
  });

  it('ohne View Transitions: woandershin ist kein Rückweg', () => {
    spyOnProperty(UebergangService.prototype, 'mitViewTransitions', 'get').and.returnValue(false);
    service.starten(DATEN, 'titel', karte);
    router.stand = route('beitrag/:id', 'b-1');
    ereignisse.next(new NavigationEnd(1, '/beitrag/b-1', '/beitrag/b-1'));
    router.stand = route('hilfe');
    ereignisse.next(new NavigationEnd(2, '/hilfe', '/hilfe'));
    expect(service.rueckFokusNehmen('b-1', karte)).toBeNull();
  });

  for (const [was, klassen, altZurueck] of [
    ['gleitet', ['vt-aktiv'], 'vt-raus'],
    ['dreht sich', ['vt-aktiv', 'vt-drehen'], 'none'],
  ] as const) {
    it(`die Karte ${was}: hin liegt darunter von Anfang an nur die neue Seite, zurück blendet es über`, async () => {
      // Gemessen im echten Übergang mit den Regeln aus styles.css
      const ebenen = async (richtung: string) => {
        html().add(...klassen, richtung);
        const t = document.startViewTransition(() => undefined);
        await t.ready;
        const ebene = (teil: string) => {
          const { opacity, animationName } = getComputedStyle(document.documentElement, `::view-transition-${teil}(root)`);
          return [opacity, animationName];
        };
        const stand = { alt: ebene('old'), neu: ebene('new') };
        t.skipTransition();
        await t.finished;
        html().remove(...klassen, richtung);
        return stand;
      };
      expect(await ebenen('vt-vor')).toEqual({ alt: ['0', 'none'], neu: ['1', 'none'] });
      expect(await ebenen('vt-zurueck')).toEqual({ alt: ['1', altZurueck], neu: ['0', 'vt-rein'] });
    });
  }

  describe('eine Kachel dreht sich um', () => {
    const DREHUNG = { aussage: { id: 'a-1', text: 'Aussage' } };
    const hin = () => info(route('search'), route('beitrag/:id', 'b-1'));
    const rueck = () => info(route('beitrag/:id', 'b-1'), route('search'));
    const navigation = (wie: 'imperative' | 'popstate') => ereignisse.next(new NavigationStart(1, '/search', wie));

    beforeEach(() => {
      router.url = '/search';
      navigation('popstate');
    });

    it('hin und zurück mit eigener Klasse; eine Trefferkarte gleitet weiter ohne sie', () => {
      service.starten(DATEN, 'titel', karte);
      service.erstellt(hin().info);
      expect(html()).not.toContain('vt-drehen');
      expect(service.drehungZu('b-1')).toBeNull();

      service.starten(DATEN, 'titel', karte, DREHUNG);
      service.erstellt(hin().info);
      expect(html()).toContain('vt-drehen');
      expect(service.drehungZu('b-1')?.aussage?.text).toBe('Aussage');
      expect(service.drehungZu('b-2')).toBeNull();

      router.ziel = '/search';
      service.erstellt(rueck().info);
      expect(html()).toContain('vt-zurueck');
      expect(html()).toContain('vt-drehen');
      expect(service.rueckwegVon).toBe('b-1');
    });

    it('weniger Bewegung: normaler Wechsel, nur Fokus und Scrollposition kehren zurück', () => {
      weniger = true;
      service.starten(DATEN, 'titel', karte, DREHUNG);
      const h = hin();
      service.erstellt(h.info);
      expect(h.transition.skipTransition).toHaveBeenCalled();
      expect(html()).not.toContain('vt-aktiv');
      router.ziel = '/search';
      const r = rueck();
      service.erstellt(r.info);
      expect(r.transition.skipTransition).toHaveBeenCalled();
      expect(service.rueckFokusNehmen('b-1', karte)).toBe('titel');
    });

    it('stellt die Scrollposition wieder her, noch einmal nach dem Sprung des Routers', async () => {
      const y = spyOnProperty(window, 'scrollY').and.returnValue(552);
      const springen = spyOn(window, 'scrollTo') as jasmine.Spy;
      service.starten(DATEN, 'titel', karte, DREHUNG);
      service.erstellt(hin().info);
      router.ziel = '/search';
      service.erstellt(rueck().info);
      service.standZurueck(karte);
      expect(springen.calls.mostRecent().args[0].top).toBe(552);
      springen.calls.reset();
      ereignisse.next(new Scroll(new NavigationEnd(2, '/search', '/search'), null, null));
      await Promise.resolve();
      expect(springen).toHaveBeenCalledTimes(1);

      // Kommt die Kachel erst danach und hat jemand schon gescrollt, bleibt es dabei
      springen.calls.reset();
      y.and.returnValue(90);
      service.standZurueck(karte);
      expect(springen).not.toHaveBeenCalled();
    });

    it('nur das direkte Zurück dreht; ein Link zur Startseite oder der Weg woandershin nicht', () => {
      for (const ziel of ['search', 'about']) {
        service.starten(DATEN, 'titel', karte, DREHUNG);
        service.erstellt(hin().info);
        navigation('imperative');
        const { info: i, transition } = info(route('beitrag/:id', 'b-1'), route(ziel));
        service.erstellt(i);
        expect(transition.skipTransition).toHaveBeenCalled();
        navigation('popstate');
        service.erstellt(rueck().info);
        expect(service.rueckwegVon).toBeNull();
      }
    });

    it('der Zurück-Pfeil im Kopf gilt als Zurück', () => {
      service.starten(DATEN, 'titel', karte, DREHUNG);
      service.erstellt(hin().info);
      router.ziel = '/search';
      router.info = PFEIL_ZURUECK;
      navigation('imperative');
      service.erstellt(rueck().info);
      expect(html()).toContain('vt-zurueck');
    });

    it('hat der Browser das Zurück schon selbst bewegt (Wischen), dreht sich nichts ein zweites Mal', () => {
      service.starten(DATEN, 'titel', karte, DREHUNG);
      service.erstellt(hin().info);
      const ereignis = new PopStateEvent('popstate');
      Object.defineProperty(ereignis, 'hasUAVisualTransition', { value: true });
      window.dispatchEvent(ereignis);
      const r = rueck();
      service.erstellt(r.info);
      expect(r.transition.skipTransition).toHaveBeenCalled();
      expect(service.rueckFokusNehmen('b-1', karte)).toBe('titel');
    });

    describe('ein Tipp während der Drehung', () => {
      let seite: HTMLElement;
      let geklickt: jasmine.Spy;
      let jetzt: number;
      let drehung: string;

      beforeEach(() => {
        jetzt = 1000;
        spyOn(performance, 'now').and.callFake(() => jetzt);
        // Karte 400 × 400 an ihrem Platz, Knopf 100 × 40 in ihrer Mitte
        seite = document.createElement('app-beitrag-ansicht');
        seite.innerHTML =
          '<div class="karte" style="position:fixed;left:0;top:0;width:400px;height:400px">' +
          '<button class="kopieren-knopf" style="position:absolute;left:150px;top:180px;width:100px;height:40px;padding:0;border:0"></button></div>';
        document.body.appendChild(seite);
        geklickt = spyOn(seite.querySelector('button')!, 'click');
        // Im Bild ist sie halb so groß, 500 px weiter rechts, und der Knopf um 60° gedreht halb so breit
        drehung = new DOMMatrix().rotateAxisAngle(0, 1, 0, 60).toString();
        const echt = window.getComputedStyle.bind(window);
        spyOn(window, 'getComputedStyle').and.callFake((el: Element, teil?: string | null) =>
          teil?.startsWith('::view-transition-group') ? ({ transform: 'matrix(1, 0, 0, 1, 500, 100)', width: '200px' } as CSSStyleDeclaration)
            : teil?.startsWith('::view-transition') ? ({ transform: drehung } as CSSStyleDeclaration)
              : echt(el, teil));
      });

      afterEach(() => seite.remove());

      async function laeuft(zurueck = false): Promise<ViewTransition> {
        service.starten(DATEN, 'titel', karte, DREHUNG);
        const erst = hin();
        (erst.transition as { ready: Promise<undefined> }).ready = Promise.resolve(undefined);
        service.erstellt(erst.info);
        let t = erst.transition;
        if (zurueck) {
          erst.ende();
          await new Promise((r) => setTimeout(r));
          const r = rueck();
          (r.transition as { ready: Promise<undefined> }).ready = Promise.resolve(undefined);
          service.erstellt(r.info);
          t = r.transition;
        }
        await Promise.resolve();
        return t;
      }

      function tippen(x: number, y: number, tasten: MouseEventInit = {}): void {
        document.documentElement.dispatchEvent(new MouseEvent('click', { clientX: x, clientY: y, ...tasten }));
      }

      it('erste Hälfte: nichts (der zweite eines Doppeltipps)', async () => {
        const t = await laeuft();
        tippen(600, 200);
        expect(t.skipTransition).not.toHaveBeenCalled();
        expect(geklickt).not.toHaveBeenCalled();
      });

      it('zweite Hälfte: kopiert nur, wo der Knopf gerade zu sehen ist, und beendet die Drehung', async () => {
        const t = await laeuft();
        jetzt += DREHUNG_SCHUTZ_MS;
        // Zu sehen ist er bei 587,5–612,5 × 190–210
        tippen(589, 192);
        expect(geklickt).toHaveBeenCalledTimes(1);
        expect(document.activeElement).toBe(seite.querySelector('button'));
        expect(t.skipTransition).toHaveBeenCalledTimes(1);
        tippen(585, 200);
        tippen(600, 212);
        // Wo er am Ende steht, ist er noch nicht
        tippen(200, 200);
        tippen(600, 200, { ctrlKey: true });
        expect(geklickt).toHaveBeenCalledTimes(1);
        expect(t.skipTransition).toHaveBeenCalledTimes(5);
      });

      it('liegt die untere Leiste über dem Knopf, beendet er sie nur', async () => {
        const leiste = document.createElement('div');
        leiste.className = 'hauptnavigation--leiste';
        leiste.style.cssText = 'position:fixed;left:0;top:195px;width:100%;height:60px';
        seite.appendChild(leiste);
        const t = await laeuft();
        jetzt += DREHUNG_SCHUTZ_MS;
        tippen(600, 200);
        expect(geklickt).not.toHaveBeenCalled();
        expect(t.skipTransition).toHaveBeenCalledTimes(1);
        tippen(600, 192);
        expect(geklickt).withContext('darüber ist er zu sehen').toHaveBeenCalledTimes(1);
      });

      it('ist die Rückseite noch abgewandt oder die Lage unbekannt, beendet er sie nur', async () => {
        const t = await laeuft();
        jetzt += DREHUNG_SCHUTZ_MS;
        drehung = new DOMMatrix().rotateAxisAngle(0, 1, 0, 120).toString();
        tippen(600, 200);
        drehung = 'none';
        tippen(600, 200);
        expect(geklickt).not.toHaveBeenCalled();
        expect(t.skipTransition).toHaveBeenCalledTimes(2);
      });

      it('auf dem Rückweg beendet er sie nur', async () => {
        const t = await laeuft(true);
        jetzt += DREHUNG_SCHUTZ_MS;
        tippen(600, 200);
        expect(geklickt).not.toHaveBeenCalled();
        expect(t.skipTransition).toHaveBeenCalledTimes(1);
      });
    });
  });
});
