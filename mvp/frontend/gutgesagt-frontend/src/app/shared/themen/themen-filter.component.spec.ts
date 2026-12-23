import { ComponentFixture, TestBed } from '@angular/core/testing';
import { ThemenFilterComponent } from './themen-filter.component';

describe('ThemenFilterComponent', () => {
  let fixture: ComponentFixture<ThemenFilterComponent>;
  let gemeldet: string[][];

  const element = () => fixture.nativeElement as HTMLElement;
  const knopf = () => element().querySelector<HTMLButtonElement>('.themen-knopf')!;
  const raster = () => element().querySelector<HTMLElement>('.themen-raster');
  const chips = () => Array.from(element().querySelectorAll<HTMLButtonElement>('.themen-chip'));
  const alle = () => element().querySelector<HTMLButtonElement>('.themen-aus');

  function erstellen(gewaehlt: string[] = [], einzeln = false): void {
    fixture = TestBed.createComponent(ThemenFilterComponent);
    fixture.componentRef.setInput('themen', [
      { schluessel: 'klima', name: 'Klima', motiv: 'themen/klima.svg' },
      { schluessel: 'verkehr', name: 'Verkehr' },
    ]);
    fixture.componentRef.setInput('gewaehlt', gewaehlt);
    fixture.componentRef.setInput('einzeln', einzeln);
    gemeldet = [];
    fixture.componentInstance.gewaehltChange.subscribe((g) => gemeldet.push(g));
    document.body.appendChild(element());
    fixture.detectChanges();
  }

  function aufklappen(): void {
    knopf().click();
    fixture.detectChanges();
  }

  afterEach(() => element().remove());

  it('zu steht nur der Knopf da, er nennt die Wahl', () => {
    erstellen();
    expect(knopf().textContent).toContain('Thema: alle');
    expect(knopf().getAttribute('aria-expanded')).toBe('false');
    expect(knopf().hasAttribute('aria-controls')).withContext('kein Verweis ins Leere').toBeFalse();
    expect(raster()).toBeNull();
    expect(alle()).toBeNull();
  });

  it('klappt ein benanntes Raster auf, auf das der Knopf verweist, Motive dekorativ', () => {
    erstellen(['klima']);
    expect(knopf().textContent).toContain('Thema: Klima');
    aufklappen();
    expect(knopf().getAttribute('aria-expanded')).toBe('true');
    expect(knopf().getAttribute('aria-controls')).toBe(raster()!.id);
    expect(raster()!.getAttribute('role')).toBe('group');
    expect(raster()!.getAttribute('aria-label')).toBe('Nach Thema filtern');
    expect(chips().map((c) => c.getAttribute('aria-pressed'))).toEqual(['true', 'false']);
    expect(chips()[0].querySelector('img')!.getAttribute('alt')).toBe('');
  });

  it('zwei Filter auf einer Seite haben verschiedene Raster-Kennungen', () => {
    erstellen();
    aufklappen();
    const erste = raster()!.id;
    element().remove();
    erstellen();
    aufklappen();
    expect(raster()!.id).not.toBe(erste);
  });

  it('mehrere Themen: ein Tipp schaltet um, das Raster bleibt offen', () => {
    erstellen(['klima']);
    aufklappen();
    chips()[1].click();
    chips()[0].click();
    expect(gemeldet).toEqual([['klima', 'verkehr'], []]);
    fixture.detectChanges();
    expect(raster()).not.toBeNull();
  });

  it('ein Thema: ein Tipp wählt es, schließt das Raster und gibt dem Knopf den Fokus', () => {
    erstellen(['klima'], true);
    aufklappen();
    chips()[1].focus();
    chips()[1].click();
    fixture.detectChanges();
    expect(gemeldet).toEqual([['verkehr']]);
    expect(raster()).toBeNull();
    expect(document.activeElement).toBe(knopf());
  });

  it('ein Thema: das aktive noch einmal schließt nur', () => {
    erstellen(['klima'], true);
    aufklappen();
    chips()[0].click();
    fixture.detectChanges();
    expect(gemeldet).toEqual([]);
    expect(raster()).toBeNull();
  });

  it('„Alle“ meldet die leere Wahl und gibt dem Knopf den Fokus, weil es selbst verschwindet', () => {
    erstellen(['klima']);
    alle()!.focus();
    alle()!.click();
    expect(gemeldet).toEqual([[]]);
    expect(document.activeElement).toBe(knopf());
  });

  it('Escape schließt das Raster und gibt dem Knopf den Fokus', () => {
    erstellen();
    aufklappen();
    chips()[0].focus();
    chips()[0].dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    fixture.detectChanges();
    expect(raster()).toBeNull();
    expect(document.activeElement).toBe(knopf());
  });

  it('mehr als ein gewähltes Thema steht kurz auf dem Knopf', () => {
    erstellen(['klima', 'verkehr']);
    expect(knopf().textContent).toContain('Thema: Klima +1');
  });

  it('ohne Themen steht nichts da', () => {
    erstellen();
    fixture.componentRef.setInput('themen', []);
    fixture.detectChanges();
    expect(element().querySelector('.themen-filter')).toBeNull();
  });
});
