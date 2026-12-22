import { TestBed } from '@angular/core/testing';
import { ActivatedRoute, Router, convertToParamMap, provideRouter } from '@angular/router';
import { Observable, of, throwError } from 'rxjs';
import { Component } from '@angular/core';

import { MitschreibenFundComponent } from './mitschreiben-fund.component';
import { SortierrundeResponse } from '../services/dtos/themenDtos';
import { FunktionenService } from '../services/funktionen.service';
import { ThemenService } from '../services/themen.service';
import { MeineEinwuerfeComponent } from '../meine-beitraege/meine-einwuerfe.component';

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
  ) {
    const sortierrunde = jasmine.createSpy('sortierrunde').and.returnValue(antwort);
    TestBed.configureTestingModule({
      imports: [MitschreibenFundComponent],
      providers: [
        provideRouter([]),
        { provide: ActivatedRoute, useValue: { queryParamMap: of(convertToParamMap(query)) } },
        { provide: FunktionenService, useValue: { stand$: () => of(schalter) } },
        { provide: ThemenService, useValue: { sortierrunde } },
      ],
    });
    TestBed.overrideComponent(MitschreibenFundComponent, { remove: { imports: [MeineEinwuerfeComponent] }, add: { imports: [MeineEinwuerfeStub] } });
    const navigieren = spyOn(TestBed.inject(Router), 'navigate').and.resolveTo(true);
    const f = TestBed.createComponent(MitschreibenFundComponent);
    f.detectChanges();
    const el = f.nativeElement as HTMLElement;
    return { el, navigieren, sortierrunde, zeile: el.querySelector<HTMLAnchorElement>('[data-testid="fund-themen-runde"]') };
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
