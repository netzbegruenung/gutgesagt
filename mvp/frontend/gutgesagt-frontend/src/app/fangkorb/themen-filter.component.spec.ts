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

  it('ein Knopf nennt die Wahl, aufgeklappt meldet ein Tipp auf ein Thema die neue Wahl', () => {
    erstellen(['a', 'b', 'c', 'd', 'e', 'f'].map((t) => fund(t, `thema${t}`)), ['themaa']);
    const knopf = fixture.nativeElement.querySelector('.themen-knopf') as HTMLButtonElement;
    expect(knopf.textContent).toContain('Thema: Themaa');
    expect(fixture.nativeElement.querySelector('.themen-raster')).toBeNull();
    knopf.click();
    fixture.detectChanges();
    const chips = Array.from<HTMLButtonElement>(fixture.nativeElement.querySelectorAll('.themen-chip'));
    expect(chips.length).toBe(6);
    expect(chips[0].getAttribute('aria-pressed')).toBe('true');
    const gemeldet = jasmine.createSpy('gemeldet');
    fixture.componentInstance.gewaehltChange.subscribe(gemeldet);
    chips[1].click();
    expect(gemeldet).toHaveBeenCalledWith(['themaa', 'themab']);
    (fixture.nativeElement.querySelector('.themen-aus') as HTMLButtonElement).click();
    expect(gemeldet).toHaveBeenCalledWith([]);
  });

  it('ohne Wahl steht „alle“ auf dem Knopf', () => {
    erstellen([fund('a', 'klima')]);
    expect(fixture.nativeElement.querySelector('.themen-knopf').textContent).toContain('Thema: alle');
    expect(fixture.nativeElement.querySelector('.themen-aus')).toBeNull();
  });

  it('ohne Themen in den Funden steht nichts da', () => {
    erstellen([fund('a')]);
    expect(fixture.nativeElement.querySelector('.themen-filter')).toBeNull();
  });
});
