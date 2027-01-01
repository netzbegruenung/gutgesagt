import { TestBed, discardPeriodicTasks, fakeAsync, tick } from '@angular/core/testing';
import { ActivatedRoute, Router, convertToParamMap, provideRouter } from '@angular/router';
import { Observable, of, throwError } from 'rxjs';
import { Component, signal } from '@angular/core';

import { MitschreibenFundComponent } from './mitschreiben-fund.component';
import { SortierrundeResponse } from '../services/dtos/themenDtos';
import { FunktionenService } from '../services/funktionen.service';
import { ThemenService } from '../services/themen.service';
import { MeineEinwuerfeComponent } from '../meine-beitraege/meine-einwuerfe.component';
import { EinwurfService } from '../services/einwurf.service';
import { MeineBeitraegeService } from '../services/meine-beitraege.service';

@Component({ selector: 'app-meine-einwuerfe', standalone: true, template: '' })
class MeineEinwuerfeStub {}

describe('MitschreibenFundComponent: Schritt „Fund“', () => {
  const runde = (anzahl: number, aktiv = true): SortierrundeResponse => ({
    aktiv,
    aussagen: Array.from({ length: anzahl }, (_, i) => ({ statement_id: `a${i}`, statement_text: `Aussage ${i}`, antworten: 0 })),
  });

  function bauen(
    query: Record<string, string> = {},
    schalter: boolean | null = false,
    antwort: Observable<SortierrundeResponse> = of(runde(3)),
    nachUndNach: { an?: boolean; geladen?: boolean; beitraege?: Observable<{ total_records_count: number }>; funde?: number } = {},
  ) {
    const meineBeitraege = jasmine.createSpy('meineBeitraege').and.returnValue(nachUndNach.beitraege ?? of({ total_records_count: 0 }));
    const eigeneLaden = jasmine.createSpy('eigeneLaden').and.returnValue(of({ total_records_count: nachUndNach.funde ?? 0 }));
    const sortierrunde = jasmine.createSpy('sortierrunde').and.returnValue(antwort);
    const an = signal(!!nachUndNach.an);
    TestBed.configureTestingModule({
      imports: [MitschreibenFundComponent],
      providers: [
        provideRouter([]),
        { provide: ActivatedRoute, useValue: { queryParamMap: of(convertToParamMap(query)) } },
        { provide: FunktionenService, useValue: { stand$: () => of(schalter), an: () => an, geladen: () => nachUndNach.geladen ?? true } },
        { provide: MeineBeitraegeService, useValue: { meineBeitraege } },
        { provide: EinwurfService, useValue: { eigeneLaden } },
        { provide: ThemenService, useValue: { sortierrunde } },
      ],
    });
    TestBed.overrideComponent(MitschreibenFundComponent, { remove: { imports: [MeineEinwuerfeComponent] }, add: { imports: [MeineEinwuerfeStub] } });
    const navigieren = spyOn(TestBed.inject(Router), 'navigate').and.resolveTo(true);
    const f = TestBed.createComponent(MitschreibenFundComponent);
    f.detectChanges();
    TestBed.tick();
    f.detectChanges();
    const el = f.nativeElement as HTMLElement;
    const neuZeichnen = () => {
      TestBed.tick();
      f.detectChanges();
    };
    return { el, an, neuZeichnen, navigieren, sortierrunde, meineBeitraege, eigeneLaden, zeile: el.querySelector<HTMLAnchorElement>('[data-testid="fund-themen-runde"]') };
  }

  it('oben Einwerfen, darunter die vier Formulare, darunter die eigenen Funde', () => {
    const { el } = bauen();

    expect(el.querySelector('[data-testid="fund-einwerfen"]')!.getAttribute('href')).toBe('/einwerfen');
    for (const typ of ['commentary', 'generictext', 'image', 'post']) {
      expect(el.querySelector(`[data-testid="fund-${typ}"]`)!.getAttribute('href')).withContext(typ).toMatch(/^\/.+/);
    }
    expect(el.querySelectorAll('.typ-zeile').length).toBe(4);
    // Nur „Antwort“ steht offen; die drei anderen Formen liegen hinter „Weitere Formen“ (zugeklappt)
    const weitere = el.querySelector<HTMLDetailsElement>('[data-testid="fund-weitere"]')!;
    expect(weitere.open).toBeFalse();
    expect(weitere.querySelector('summary')!.textContent!.trim()).toBe('Weitere Formen');
    expect(el.querySelectorAll('ul.typ-liste:not(details *) .typ-zeile').length).toBe(1);
    expect(weitere.querySelectorAll('.typ-zeile').length).toBe(3);
    expect(weitere.querySelector('[data-testid="fund-commentary"]')).toBeNull();
    expect(el.querySelector('app-meine-einwuerfe')).not.toBeNull();
    expect(el.textContent).not.toMatch(/Spruch|Sprüche|Vom Fundstück zur Antwort|Deins/);
  });

  it('führt ?form= und ?panel= der alten Beitragen-Seite ins Formular', () => {
    const { navigieren } = bauen({ form: 'commentary' });
    expect(navigieren).toHaveBeenCalledWith(['/workflow/add-commentary'], jasmine.objectContaining({ replaceUrl: true }));
  });

  it('bleibt ohne Formular-Parameter stehen', () => {
    const { navigieren } = bauen({});
    expect(navigieren).not.toHaveBeenCalled();
  });

  describe('erstes Mitschreiben (Schalter nach_und_nach)', () => {
    const rest = (el: HTMLElement) => el.querySelector<HTMLDetailsElement>('[data-testid="fund-rest"]');
    const folgt = (a: Element, b: Element) => !!(a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING);

    it('ohne Schalter wie bisher, ohne Abfrage der eigenen Beiträge und Funde', () => {
      const { el, meineBeitraege, eigeneLaden } = bauen({}, true);
      expect(rest(el)).toBeNull();
      expect(meineBeitraege).not.toHaveBeenCalled();
      expect(eigeneLaden).not.toHaveBeenCalled();
    });

    it('oben Einwerfen und Themen-Runde, darunter „Direkt verfassen“ zugeklappt, keine Funde', () => {
      const { el, zeile } = bauen({}, true, of(runde(3)), { an: true });
      const block = rest(el)!;
      expect(block.open).toBeFalse();
      // Die Aufklappzeile ist die Überschrift selbst, wie die anderen der Seite
      const titel = block.querySelector('summary h2')!;
      expect(titel.textContent!.trim()).toBe('Direkt verfassen');
      expect(titel.classList).toContain('fund-titel');
      // Luft für den Fokusrahmen, die Überschrift bleibt in der Flucht
      const zeilenStil = getComputedStyle(block.querySelector('summary')!);
      expect([zeilenStil.paddingLeft, zeilenStil.marginLeft]).toEqual(['8px', '-8px']);
      expect(getComputedStyle(titel).fontSize).toBe(getComputedStyle(el.querySelector('#fund-einwerfen-titel')!).fontSize);
      expect(el.querySelectorAll('#fund-verfassen-titel').length).toBe(1);
      expect(Array.from(el.querySelectorAll('h2')).filter((h) => h.textContent!.includes('Direkt verfassen')).length).toBe(1);
      expect(el.textContent).not.toContain('Direkt verfassen und deine Funde');
      expect(block.querySelector('summary .aufklapp-pfeil')!.getAttribute('aria-hidden')).toBe('true');
      expect(folgt(el.querySelector('[data-testid="fund-einwerfen"]')!, zeile!)).toBeTrue();
      expect(folgt(zeile!, block)).toBeTrue();
      expect(block.contains(zeile!)).toBeFalse();
      expect(block.querySelector('[data-testid="fund-commentary"]')).not.toBeNull();
      expect(block.querySelector('[data-testid="fund-weitere"]')).not.toBeNull();
      expect(el.querySelector('app-meine-einwuerfe')).toBeNull();
      expect(el.querySelector('#fund-eigene')).toBeNull();
      // Der Rundgang zeigt auf das Sichtbare
      expect(Array.from(el.querySelectorAll('[data-rundgang="kommentar-schreiben"]'))).toEqual([block]);
    });

    it('ein Tipp auf die Überschrift öffnet die Formulare', () => {
      const { el } = bauen({}, false, of(runde(3)), { an: true });
      rest(el)!.querySelector<HTMLElement>('summary h2')!.click();
      expect(rest(el)!.open).toBeTrue();
    });

    for (const [wer, stand] of [
      ['mit eigenem Beitrag', { an: true, beitraege: of({ total_records_count: 2 }) }],
      ['mit eigenem Fund', { an: true, funde: 1 }],
      ['wenn der Abruf scheitert', { an: true, beitraege: throwError(() => new Error('500')) }],
    ] as const) {
      it(`${wer}: alles wie bisher`, () => {
        const { el } = bauen({}, true, of(runde(3)), stand);
        expect(rest(el)).toBeNull();
        expect(el.querySelector('#fund-verfassen-titel')).not.toBeNull();
        expect(el.querySelector('app-meine-einwuerfe')).not.toBeNull();
      });
    }

    it('Schalter noch nicht geladen: offen wie ohne Schalter und bleibt so, auch wenn er dann an ist', () => {
      const { el, an, neuZeichnen, meineBeitraege, eigeneLaden } = bauen({}, true, of(runde(3)), { geladen: false });
      const verfassen = el.querySelector('#fund-verfassen-titel');
      const funde = el.querySelector('app-meine-einwuerfe');
      expect(verfassen).not.toBeNull();
      expect(funde).not.toBeNull();

      an.set(true);
      neuZeichnen();

      expect(rest(el)).toBeNull();
      expect(el.querySelector('#fund-verfassen-titel')).toBe(verfassen);
      expect(el.querySelector('app-meine-einwuerfe')).toBe(funde);
      expect(meineBeitraege).not.toHaveBeenCalled();
      expect(eigeneLaden).not.toHaveBeenCalled();
    });

    it('die Entscheidung fällt einmal: Ein späteres Umschalten baut nichts um', () => {
      const { el, an, neuZeichnen } = bauen({}, true, of(runde(3)), { an: true });
      const block = rest(el);

      an.set(false);
      neuZeichnen();

      expect(rest(el)).toBe(block);
    });

    it('bleibt die Antwort aus, steht nach vier Sekunden alles offen', fakeAsync(() => {
      const { el, neuZeichnen } = bauen({}, false, of(runde(3)), { an: true, beitraege: new Observable(() => undefined) });

      tick(3999);
      neuZeichnen();
      expect(el.querySelector('#fund-verfassen-titel')).toBeNull();

      tick(1);
      neuZeichnen();
      expect(el.querySelector('#fund-verfassen-titel')).not.toBeNull();
      expect(el.querySelector('app-meine-einwuerfe')).not.toBeNull();
      expect(rest(el)).toBeNull();
      discardPeriodicTasks();
    }));

    it('solange die Antwort fehlt, steht nur Einwerfen da', () => {
      const { el } = bauen({}, false, of(runde(3)), { an: true, beitraege: new Observable(() => undefined) });
      expect(el.querySelector('[data-testid="fund-einwerfen"]')).not.toBeNull();
      expect(el.querySelector('#fund-verfassen-titel')).toBeNull();
      expect(rest(el)).toBeNull();
    });
  });

  describe('Zeile zur Themen-Runde', () => {
    it('steht zwischen „Direkt verfassen“ und „Deine Funde“ und führt zur Runde', () => {
      const { el, zeile } = bauen({}, true);

      expect(zeile!.getAttribute('href')).toBe('/sortieren');
      expect(zeile!.querySelector('.typ-titel')!.textContent).toBe('3 Aussagen einordnen');
      expect(zeile!.querySelector('.typ-satz')!.textContent).toBe('Hilft, die Themen zu füllen.');
      const folgt = (a: Element, b: Element) => !!(a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING);
      expect(folgt(el.querySelector('[data-testid="fund-weitere"]')!, zeile!)).toBeTrue();
      expect(folgt(zeile!, el.querySelector('#fund-eigene')!)).toBeTrue();
    });

    it('fehlt ohne Schalter, und niemand fragt den Server', () => {
      const { zeile, sortierrunde } = bauen({}, false);
      expect(zeile).toBeNull();
      expect(sortierrunde).not.toHaveBeenCalled();
    });

    it('fragt bei unbekanntem Schalter und glaubt dem Server', () => {
      const { zeile, sortierrunde } = bauen({}, null, of(runde(0, false)));
      expect(sortierrunde).toHaveBeenCalledTimes(1);
      expect(zeile).toBeNull();
    });

    it('fehlt bei weniger als drei Aussagen ohne Thema', () => {
      expect(bauen({}, true, of(runde(2))).zeile).toBeNull();
    });

    it('fehlt, wenn der Abruf scheitert', () => {
      expect(bauen({}, true, throwError(() => new Error('500'))).zeile).toBeNull();
    });

    it('fragt nicht, wenn die Adresse gleich ins Formular weiterleitet', () => {
      expect(bauen({ form: 'commentary' }, true).sortierrunde).not.toHaveBeenCalled();
    });
  });
});
