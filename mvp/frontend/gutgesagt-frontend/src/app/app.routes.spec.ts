import { TestBed } from '@angular/core/testing';
import { ActivatedRouteSnapshot, Router, UrlTree, convertToParamMap, provideRouter } from '@angular/router';

import { alteTabsWeiterleiten, routes } from './app.routes';
import { AuthGuard } from './auth/auth.guard';
import { PublicGuard, sitzungNebenher } from './auth/public.guard';
import { gespeichertEltern } from './beitragsformular/beitrag-gespeichert/gespeichert-adresse';
import { EINWURF_PARAM, alteEinwurfAdresseUmleiten } from './destillieren/einwurf-adresse';

/** Die Elternziel-Funktion einer Route holen, wie goBack sie aufruft. */
function elternFunktion(pfad: string): (snapshot: ActivatedRouteSnapshot) => string | unknown[] {
  const eintrag = routes.find((route) => route.path === pfad);
  expect(eintrag).withContext(`Route ${pfad} fehlt`).toBeTruthy();
  const parent = eintrag!.data?.['parent'];
  expect(typeof parent).withContext(`Route ${pfad} hat keine Elternziel-Funktion`).toBe('function');
  return parent as (snapshot: ActivatedRouteSnapshot) => string | unknown[];
}

function snapshotMit(params: Record<string, string>): ActivatedRouteSnapshot {
  return { queryParamMap: convertToParamMap(params) } as ActivatedRouteSnapshot;
}

describe('Routentabelle', () => {
  it('fuehrt aus dem Destillier-Ablauf zurueck zum Einwurf, sonst nach /contribute', () => {
    const eltern = elternFunktion('workflow/add-commentary');

    expect(eltern(snapshotMit({ [EINWURF_PARAM]: 'e-42' }))).toEqual(['/destillieren', 'e-42']);
    expect(eltern(snapshotMit({}))).toBe('/mitschreiben/fund');
  });

  /**
   * Alte Adressen mit dem frueheren Parameternamen schreibt der Guard um, bevor
   * Formular, Ergebnisseite oder Pfeil ihn lesen; das Verhalten selbst testet
   * einwurf-adresse.spec.ts. Hier: Jede Route, deren Pfeil den Parameter liest,
   * traegt ihn, und zwar vor dem AuthGuard, damit der Login schon die neue Adresse
   * mitnimmt. Die Routen kommen aus der Tabelle, damit eine neue nicht durchrutscht.
   */
  it('leitet alte Einwurf-Adressen auf allen Routen um, die den Parameter lesen', () => {
    const formularEltern = elternFunktion('workflow/add-commentary');
    const lesend = routes.filter(
      (route) => route.data?.['parent'] === formularEltern || route.data?.['parent'] === gespeichertEltern,
    );

    expect(lesend.map((route) => route.path)).toEqual(
      jasmine.arrayContaining([
        'workflow/add-commentary',
        'workflow/add-generictext',
        'workflow/add-commentary/gespeichert/:id',
        'workflow/add-generictext/gespeichert/:id',
        'workflow/add-post',
        'workflow/add-post/gespeichert/:id',
        'workflow/add-image',
      ]),
    );
    for (const eintrag of lesend) {
      expect(eintrag.canActivate?.[0]).withContext(eintrag.path ?? '').toBe(alteEinwurfAdresseUmleiten);
    }
  });

  /**
   * Der Pfeil auf /einwerfen: ohne Parameter auf die Beitragen-Seite, mit
   * ?von=fangkorb zurueck in die Liste. Den Parameter setzt der FAB im Fangkorb
   * (fangkorb.component.ts, zumEinwerfen).
   */
  it('fuehrt von /einwerfen nach /contribute, aus dem Fangkorb aber zurueck', () => {
    const eltern = elternFunktion('einwerfen');

    expect(eltern(snapshotMit({}))).toBe('/mitschreiben/fund');
    expect(eltern(snapshotMit({ von: 'fangkorb' }))).toBe('/fangkorb');
    expect(eltern(snapshotMit({ von: 'suche' }))).toBe('/mitschreiben/fund');
  });

  it('nutzt dieselbe Funktion fuer alle Beitragsformulare', () => {
    for (const pfad of ['workflow/add-commentary', 'workflow/add-generictext', 'workflow/add-image', 'workflow/add-post']) {
      const eltern = elternFunktion(pfad);

      expect(eltern(snapshotMit({ [EINWURF_PARAM]: 'e-1' })))
        .withContext(pfad)
        .toEqual(['/destillieren', 'e-1']);
    }
  });

  it('fuehrt nach "Antworten" aus Formular und Ergebnisseite zurueck auf "Hier fehlt eine Antwort"', () => {
    const von = { von: 'hier-fehlt-eine-antwort' };

    expect(elternFunktion('workflow/add-commentary')(snapshotMit(von))).toBe('/hier-fehlt-eine-antwort');
    expect(gespeichertEltern(snapshotMit(von))).toBe('/hier-fehlt-eine-antwort');

    // Von der Themenseite zurueck zum Thema, nie zu einem unbekannten
    const vomThema = { ...von, thema: 'verkehr' };
    expect(elternFunktion('workflow/add-commentary')(snapshotMit(vomThema))).toBe('/thema/verkehr');
    expect(gespeichertEltern(snapshotMit(vomThema))).toBe('/thema/verkehr');
    expect(gespeichertEltern(snapshotMit({ ...von, thema: '//boese' }))).toBe('/hier-fehlt-eine-antwort');
    expect(gespeichertEltern(snapshotMit({}))).toBe('/contribute');
  });

  it('zeigt einen Beitrag unter /beitrag/:id auch Besuchern (#300)', () => {
    // Beitrag und Aussage haengen am Netz-Rahmen; der prueft die Sitzung einmal beim Einstieg
    const rahmen = routes.find((route) => route.children?.some((kind) => kind.path === 'beitrag/:id'));
    expect(rahmen).withContext('Route fehlt').toBeTruthy();
    expect(rahmen!.canActivate).toEqual([PublicGuard]);
    expect(rahmen!.children!.map((kind) => kind.path)).toEqual(['beitrag/:id', 'aussage/:id']);
    // Von der Themenseite fuehrt der Pfeil der Aussage zum Thema zurueck, sonst zur Suche
    const eltern = rahmen!.children![1].data?.['parent'] as (snapshot: ActivatedRouteSnapshot) => string;
    expect(eltern(snapshotMit({ thema: 'verkehr' }))).toBe('/thema/verkehr');
    expect(eltern(snapshotMit({}))).toBe('/search');
    expect(rahmen!.children!.every((kind) => !kind.canActivate)).toBeTrue();
  });

  it('wartet nur auf /result nicht auf die Sitzungsprüfung', () => {
    const nebenher = routes.filter((route) => route.canActivate?.includes(sitzungNebenher));
    expect(nebenher.map((route) => route.path)).toEqual(['result']);
  });

  it('zeigt die Konter-Probe Besuchern, ohne Schalter (#786, Basisfunktion)', () => {
    const eintrag = routes.find((route) => route.path === 'konter-probe');
    expect(eintrag).withContext('Route fehlt').toBeTruthy();
    expect(eintrag!.canActivate).toEqual([PublicGuard]);
  });

  it('zeigt "Hier fehlt eine Antwort" nur Angemeldeten', () => {
    const eintrag = routes.find((route) => route.path === 'hier-fehlt-eine-antwort');
    expect(eintrag).withContext('Route fehlt').toBeTruthy();
    expect(eintrag!.canActivate).toContain(AuthGuard);
  });

  describe('alte Reiter von /contributions', () => {
    function weiter(query: Record<string, string>): boolean | string {
      const snapshot = { queryParamMap: convertToParamMap(query), queryParams: query } as unknown as ActivatedRouteSnapshot;
      return TestBed.runInInjectionContext(() => {
        const antwort = alteTabsWeiterleiten(snapshot);
        return antwort === true ? true : TestBed.inject(Router).serializeUrl(antwort as UrlTree);
      });
    }

    beforeEach(() => TestBed.configureTestingModule({ providers: [provideRouter([])] }));

    it('lässt die Seite ohne Reiter und mit tab=aussagen stehen', () => {
      expect(weiter({})).toBeTrue();
      expect(weiter({ tab: 'aussagen' })).toBeTrue();
    });

    it('leitet die übrigen Reiter an ihre neuen Orte', () => {
      expect(weiter({ tab: 'einwuerfe' })).toBe('/mitschreiben/fund');
      expect(weiter({ tab: 'gemerkt' })).toBe('/search#gemerkt');
      expect(weiter({ tab: 'spickzettel' })).toBe('/ueben?tab=spickzettel');
    });
  });
});
