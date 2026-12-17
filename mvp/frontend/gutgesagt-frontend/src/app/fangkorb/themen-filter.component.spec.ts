import { ComponentFixture, TestBed } from '@angular/core/testing';

import { ThemenFilterComponent, themenDerFunde } from './themen-filter.component';
import { Einwurf } from '../services/einwurf.service';

function fund(id: string, ...themen: string[]): Einwurf {
  return {
    id,
    content: id,
    url: null,
    image_url: null,
    submitted_by: null,
    source_channel: 'web',
    status: 'open',
    created_at: '2026-12-17T10:00:00Z',
    themen: themen.map((t) => ({ schluessel: t, name: t[0].toUpperCase() + t.slice(1) })),
  };
}

describe('ThemenFilterComponent', () => {
  it('häufigste Themen zuerst, gewählte bleiben dabei', () => {
    const funde = [fund('a', 'klima'), fund('b', 'klima', 'verkehr'), fund('c', 'bildung')];
    expect(themenDerFunde(funde).map((t) => t.schluessel)).toEqual(['klima', 'bildung', 'verkehr']);
    expect(themenDerFunde([], ['wohnen']).map((t) => t.schluessel)).toEqual(['wohnen']);
  });

  let fixture: ComponentFixture<ThemenFilterComponent>;

  function erstellen(funde: Einwurf[], gewaehlt: string[] = []): void {
    fixture = TestBed.createComponent(ThemenFilterComponent);
    fixture.componentRef.setInput('einwuerfe', funde);
    fixture.componentRef.setInput('gewaehlt', gewaehlt);
    fixture.detectChanges();
  }

  it('fünf Chips und „Mehr …“, ein Tipp meldet die neue Wahl', () => {
    erstellen(['a', 'b', 'c', 'd', 'e', 'f'].map((t) => fund(t, `thema${t}`)), ['themaa']);
    const chips = Array.from<HTMLButtonElement>(fixture.nativeElement.querySelectorAll('button'));
    expect(chips.length).toBe(6);
    expect(chips[5].textContent).toContain('Mehr');
    expect(chips[0].getAttribute('aria-pressed')).toBe('true');
    const gemeldet = jasmine.createSpy('gemeldet');
    fixture.componentInstance.gewaehltChange.subscribe(gemeldet);
    chips[1].click();
    expect(gemeldet).toHaveBeenCalledWith(['themaa', 'themab']);
    chips[5].click();
    fixture.detectChanges();
    expect(fixture.nativeElement.querySelectorAll('button').length).toBe(6);
  });

  it('ohne Themen in den Funden steht nichts da', () => {
    erstellen([fund('a')]);
    expect(fixture.nativeElement.querySelector('.themen-filter')).toBeNull();
  });
});
