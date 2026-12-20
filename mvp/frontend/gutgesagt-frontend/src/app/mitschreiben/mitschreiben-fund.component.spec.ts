import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { Component } from '@angular/core';

import { MitschreibenFundComponent } from './mitschreiben-fund.component';
import { MeineEinwuerfeComponent } from '../meine-beitraege/meine-einwuerfe.component';

@Component({ selector: 'app-meine-einwuerfe', standalone: true, template: '' })
class MeineEinwuerfeStub {}

describe('MitschreibenFundComponent: Schritt „Fund“', () => {
  it('bietet Einwerfen und Antwort schreiben als Links und zeigt darunter die eigenen Funde', () => {
    TestBed.configureTestingModule({ imports: [MitschreibenFundComponent], providers: [provideRouter([])] });
    TestBed.overrideComponent(MitschreibenFundComponent, { remove: { imports: [MeineEinwuerfeComponent] }, add: { imports: [MeineEinwuerfeStub] } });
    const f = TestBed.createComponent(MitschreibenFundComponent);
    f.detectChanges();
    const el = f.nativeElement as HTMLElement;

    expect(el.querySelector('[data-testid="fund-einwerfen"]')!.getAttribute('href')).toBe('/einwerfen');
    expect(el.querySelector('[data-testid="fund-antwort-schreiben"]')!.getAttribute('href')).toContain('/');
    expect(el.querySelector('app-meine-einwuerfe')).not.toBeNull();
    expect(el.textContent).not.toMatch(/Spruch|Sprüche/);
  });
});
