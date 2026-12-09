import { TestBed } from '@angular/core/testing';
import { ActivatedRouteSnapshot, NavigationEnd, Router, UrlTree, ViewTransitionInfo, convertToParamMap } from '@angular/router';
import { Subject } from 'rxjs';

import type { KartenDaten } from '../beitragskarte/karten-daten';
import { KARTEN_NAME, UebergangService } from './uebergang';

/** Eine Route wie der Router sie meldet: Wurzel, darunter die Seite. */
function route(path: string, id?: string): ActivatedRouteSnapshot {
  const kind = { routeConfig: { path }, paramMap: convertToParamMap(id ? { id } : {}), firstChild: null };
  return { firstChild: kind, routeConfig: null, paramMap: convertToParamMap({}) } as unknown as ActivatedRouteSnapshot;
}

const DATEN = { id: 'b-1', titel: 'Wärmepumpen sparen Geld' } as KartenDaten;

describe('UebergangService (Einstieg Detailseite, Variante A)', () => {
  let service: UebergangService;
  let router: { url: string; ziel: string | null; stand: ActivatedRouteSnapshot };
  let ereignisse: Subject<unknown>;
  let weniger: boolean;
  let karte: HTMLElement;

  function info(von: ActivatedRouteSnapshot, zu: ActivatedRouteSnapshot) {
    let ende!: () => void;
    const finished = new Promise<undefined>((r) => (ende = () => r(undefined)));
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
            getCurrentNavigation: () => (router.ziel ? { finalUrl: router.ziel as unknown as UrlTree } : null),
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

  afterEach(() => {
    karte.remove();
    html().remove('vt-aktiv', 'vt-vor', 'vt-zurueck', 'vt-weniger');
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
    service.starten(DATEN, 'keimling', karte);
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
    service.starten(DATEN, 'keimling', karte);
    service.erstellt(info(route('result'), route('beitrag/:id', 'b-1')).info);

    router.ziel = '/result?searchQuery=Heizung';
    const { info: i, transition } = info(route('beitrag/:id', 'b-1'), route('result'));
    service.erstellt(i);
    expect(transition.skipTransition).not.toHaveBeenCalled();
    expect(html()).toContain('vt-zurueck');

    const neu = document.createElement('article');
    expect(service.rueckFokusNehmen('b-2', neu)).toBeNull();
    expect(service.rueckFokusNehmen('b-1', neu)).toBe('keimling');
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

  it('ohne View Transitions: der Rückweg zur Trefferseite gibt den Fokus trotzdem zurück', () => {
    spyOnProperty(UebergangService.prototype, 'mitViewTransitions', 'get').and.returnValue(false);
    service.starten(DATEN, 'keimling', karte);
    const herkunft = router.url;
    router.stand = route('beitrag/:id', 'b-1');
    ereignisse.next(new NavigationEnd(1, '/beitrag/b-1', '/beitrag/b-1'));
    expect(service.rueckFokusNehmen('b-1', karte)).toBeNull();

    router.stand = route('result');
    ereignisse.next(new NavigationEnd(2, herkunft, herkunft));
    expect(service.rueckFokusNehmen('b-1', karte)).toBe('keimling');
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

  it('der Keimling einer Karte pulsiert nur beim ersten Zeigen', () => {
    expect(service.erstesZeigen('b-1')).toBeTrue();
    expect(service.erstesZeigen('b-1')).toBeFalse();
    expect(service.erstesZeigen('b-2')).toBeTrue();
  });
});
