import { TestBed } from '@angular/core/testing';
import { NoopAnimationsModule } from '@angular/platform-browser/animations';
import { of } from 'rxjs';
import { ErsteWegeComponent, ErsteWegeService, ErsteWegeStand, zelle } from './erste-wege.component';

describe('ErsteWegeComponent', () => {
  function zeigen(stand: ErsteWegeStand): HTMLElement {
    TestBed.configureTestingModule({
      imports: [ErsteWegeComponent, NoopAnimationsModule],
      providers: [{ provide: ErsteWegeService, useValue: { stand: () => of(stand) } }],
    });
    const fixture = TestBed.createComponent(ErsteWegeComponent);
    fixture.detectChanges();
    return fixture.nativeElement as HTMLElement;
  }

  it('zeigt mit Schalter aus nichts, auch keine leere Karte', () => {
    const el = zeigen({ aktiv: false, zeilen: [] });

    expect(el.querySelector('[data-testid="erste-wege"]')).toBeNull();
  });

  it('je Wort eine Zeile, je Schritt eine Spalte; unter 5 als „unter 5“, fehlend als „–“', () => {
    const el = zeigen({
      aktiv: true,
      tage: 30,
      mindestzahl: 5,
      zeilen: [
        { k: 'g1', schritt: 'perle_ueben', anzahl: 7 },
        { k: 'g1', schritt: 'gesucht', anzahl: null },
        { k: 'sticker', schritt: 'kopiert', anzahl: 12 },
      ],
    });

    const kopf = Array.from(el.querySelectorAll('thead th')).map((z) => z.textContent!.trim());
    expect(kopf).toEqual(['Wort', 'Finden', 'Üben', 'Mitschreiben', 'Gesucht', 'Kopiert/geteilt', 'Gepostet']);
    const zeilen = Array.from(el.querySelectorAll('[data-testid="erster-weg-zeile"]'));
    expect(zeilen.length).toBe(2);
    const g1 = Array.from(zeilen[0].querySelectorAll('th, td')).map((z) => z.textContent!.trim());
    expect(g1).toEqual(['g1', '–', '7', '–', 'unter 5', '–', '–']);
    // WCAG 1.3.1: die Tabelle ist über den Kartentitel benannt
    const titel = el.querySelector('mat-card-title')!;
    expect(el.querySelector('table')!.getAttribute('aria-labelledby')).toBe(titel.id);
  });

  it('erklärt Fenster und Mindestzahl, ohne „Personenbezug“ zuzusagen', () => {
    const text = zeigen({ aktiv: true, tage: 30, mindestzahl: 5, zeilen: [] }).querySelector('mat-card-subtitle')!
      .textContent!;

    expect(text).toContain('letzte 30 Tage');
    expect(text).toContain('nur der erste Schritt');
    expect(text).toContain('„unter 5“');
    expect(text).not.toContain('Personenbezug');
  });

  it('sagt ohne Zahlen, dass noch keine da sind', () => {
    const el = zeigen({ aktiv: true, zeilen: [] });

    expect(el.querySelector('[data-testid="erste-wege-leer"]')!.textContent).toContain('Noch keine ersten Schritte');
    expect(el.querySelector('table')).toBeNull();
  });

  it('zelle: Zahl, unter der Mindestzahl, fehlend', () => {
    const zeilen = [{ k: 'bdk', schritt: 'gesucht' as const, anzahl: 5 }];
    expect(zelle(zeilen, 'bdk', 'gesucht')).toBe('5');
    expect(zelle([{ ...zeilen[0], anzahl: null }], 'bdk', 'gesucht')).toBe('unter 5');
    expect(zelle(zeilen, 'bdk', 'kopiert')).toBe('–');
  });
});
