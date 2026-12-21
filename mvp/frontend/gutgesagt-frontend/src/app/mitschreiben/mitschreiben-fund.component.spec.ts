import { TestBed } from '@angular/core/testing';
import { ActivatedRoute, Router, convertToParamMap, provideRouter } from '@angular/router';
import { of } from 'rxjs';
import { Component } from '@angular/core';

import { MitschreibenFundComponent } from './mitschreiben-fund.component';
import { MeineEinwuerfeComponent } from '../meine-beitraege/meine-einwuerfe.component';

@Component({ selector: 'app-meine-einwuerfe', standalone: true, template: '' })
class MeineEinwuerfeStub {}

describe('MitschreibenFundComponent: Schritt „Fund“', () => {
  function bauen(query: Record<string, string> = {}) {
    TestBed.configureTestingModule({
      imports: [MitschreibenFundComponent],
      providers: [provideRouter([]), { provide: ActivatedRoute, useValue: { queryParamMap: of(convertToParamMap(query)) } }],
    });
    TestBed.overrideComponent(MitschreibenFundComponent, { remove: { imports: [MeineEinwuerfeComponent] }, add: { imports: [MeineEinwuerfeStub] } });
    const navigieren = spyOn(TestBed.inject(Router), 'navigate').and.resolveTo(true);
    const f = TestBed.createComponent(MitschreibenFundComponent);
    f.detectChanges();
    return { el: f.nativeElement as HTMLElement, navigieren };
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
});
