import { TestBed } from '@angular/core/testing';
import { of } from 'rxjs';
import { MetricsService } from '../../services/metrics.service';
import { VorgangTag } from '../../services/dtos/metricsDtos';
import { jeZeitraum, tageSeitMontag, vorgaengeSatz } from './angefangen-fertig';
import { AngefangenFertigComponent } from './angefangen-fertig.component';

const tag = (t: string, angefangen: number, fertig: number): VorgangTag => ({
  tag: t,
  vorgang: 'anmeldung',
  angefangen,
  fertig,
});

// 21.12. ist ein Montag.
const TAGE = [tag('2026-12-22', 5, 2), tag('2026-12-21', 3, 1), tag('2026-12-20', 1, 1)];

describe('Angefangen und fertig', () => {
  it('der Satz nennt beide Zahlen und keine Lücke', () => {
    expect(vorgaengeSatz(TAGE)).toBe(
      'Anmeldung mit Einladung, letzte 30 Tage: 9-mal ohne Anmeldung geöffnet, 4-mal abgeschickt.',
    );
    expect(vorgaengeSatz([])).toBe('Anmeldung mit Einladung: in den letzten 30 Tagen noch nichts gezählt.');
  });

  it('fasst Tage je Woche ab Montag zusammen', () => {
    expect(jeZeitraum(TAGE, true).map((z) => [z.ab, z.angefangen, z.fertig])).toEqual([
      ['2026-12-21', 8, 3],
      ['2026-12-14', 1, 1],
    ]);
    expect(jeZeitraum(TAGE, false).length).toBe(3);
    // Mittwoch: die laufende Woche hat drei Tage, davor eine volle.
    expect(tageSeitMontag(2, new Date('2026-12-23T12:00:00Z'))).toBe(10);
  });

  it('kennzeichnet den laufenden Tag und die laufende Woche', () => {
    const mittwoch = new Date('2026-12-23T12:00:00Z');
    const heute = [tag('2026-12-23', 1, 0), ...TAGE];
    expect(jeZeitraum(heute, false, mittwoch).map((z) => z.laeuft)).toEqual([true, false, false, false]);
    expect(jeZeitraum(heute, true, mittwoch).map((z) => z.laeuft)).toEqual([true, false]);
  });

  function baue(aktiv: boolean, eingaben: Record<string, unknown> = {}) {
    const metrics = jasmine.createSpyObj('MetricsService', ['getVorgaenge']);
    metrics.getVorgaenge.and.returnValue(of({ aktiv, zeilen: aktiv ? TAGE : [] }));
    TestBed.configureTestingModule({
      imports: [AngefangenFertigComponent],
      providers: [{ provide: MetricsService, useValue: metrics }],
    });
    const fixture = TestBed.createComponent(AngefangenFertigComponent);
    for (const [name, wert] of Object.entries(eingaben)) fixture.componentRef.setInput(name, wert);
    fixture.detectChanges();
    return { fixture, metrics, el: fixture.nativeElement as HTMLElement };
  }

  it('auf der Kennzahlen-Seite: Satz und zugeklappte Tabelle über 30 Tage', () => {
    const { fixture, metrics, el } = baue(true);

    expect(metrics.getVorgaenge).toHaveBeenCalledOnceWith(30, true);
    expect(el.querySelector('[data-testid="vorgaenge-satz"]')?.textContent).toContain('9-mal ohne Anmeldung geöffnet');
    expect(el.querySelector('.unter')?.textContent?.replace(/\s+/g, ' ')).toContain(
      'Neuladen zählt erneut, die Differenz ist keine Zahl von Abbrüchen.',
    );
    expect(el.querySelector('details')?.open).toBeFalse();
    fixture.destroy();
  });

  it('in der Bilanz: nur die Tabelle zum gewählten Zeitraum', () => {
    const { fixture, metrics, el } = baue(true, { ansicht: 'tage', zeitraum: 14 });

    expect(metrics.getVorgaenge).toHaveBeenCalledOnceWith(14, true);
    expect(el.querySelector('[data-testid="vorgaenge-satz"]')).toBeNull();
    expect(el.querySelectorAll('[data-testid="vorgaenge-zeile"]').length).toBe(3);
    fixture.destroy();
  });

  it('Schalter aus: kein Abschnitt', () => {
    const { fixture, el } = baue(false);

    expect(el.querySelector('[data-testid="bereich-vorgaenge"]')).toBeNull();
    fixture.destroy();
  });
});
