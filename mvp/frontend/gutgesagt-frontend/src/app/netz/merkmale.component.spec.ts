import { ComponentFixture, TestBed } from '@angular/core/testing';

import { Merkmal } from './merkmale';
import { ABZEICHEN_SICHTBAR, MerkmaleComponent, WERTE_SICHTBAR } from './merkmale.component';

function abzeichen(n: number): Merkmal[] {
  return Array.from({ length: n }, (_, i) => ({
    schluessel: `a${i}`,
    art: 'Thema',
    wert: `Abzeichen ${i}`,
    zeichen: '⚡',
    herkunft: 'hand' as const,
    stufe: 'abzeichen' as const,
    ton: 'var(--hinweis-tint)',
    erklaerung: 'Erklärung',
  }));
}

function werte(n: number): Merkmal[] {
  return Array.from({ length: n }, (_, i) => ({
    schluessel: `w${i}`,
    art: 'Nutzung',
    wert: `${i}× genutzt`,
    zeichen: '📋',
    herkunft: 'zahl' as const,
    stufe: 'wert' as const,
    erklaerung: 'So oft kopiert.',
  }));
}

describe('MerkmaleComponent (Sammelkarte, Sebastian 08.12.)', () => {
  let fixture: ComponentFixture<MerkmaleComponent>;
  const el = (): HTMLElement => fixture.nativeElement as HTMLElement;

  function zeigen(liste: Merkmal[], legende = false): void {
    fixture.componentRef.setInput('merkmale', liste);
    fixture.componentRef.setInput('legende', legende);
    fixture.detectChanges();
  }

  beforeEach(async () => {
    await TestBed.configureTestingModule({ imports: [MerkmaleComponent] }).compileComponents();
    fixture = TestBed.createComponent(MerkmaleComponent);
  });

  it('trennt Abzeichen oben und Werte in der Leiste darunter', () => {
    zeigen([...abzeichen(2), ...werte(2)]);
    expect(el().querySelectorAll('.m-abzeichen .abzeichen').length).toBe(2);
    expect(el().querySelectorAll('.m-werte .wert').length).toBe(2);
    expect(el().querySelector('.m-abzeichen')!.compareDocumentPosition(el().querySelector('.m-werte')!)).toBe(
      Node.DOCUMENT_POSITION_FOLLOWING,
    );
  });

  it('zeigt je Merkmal genau ein Symbol, die Herkunft nicht in der Kachel', () => {
    zeigen([...abzeichen(1), ...werte(1)]);
    const abz = el().querySelector('.abzeichen')!;
    expect(abz.querySelectorAll('[aria-hidden="true"]').length).toBe(1);
    expect(abz.textContent).not.toContain('✋');
    expect(el().querySelector('.wert')!.textContent).not.toContain('📈');
    expect(el().querySelector('[data-testid="merkmal-herkunft"]')).toBeNull();
  });

  it('nennt die Herkunft in der Erklaerung beim Antippen (Transparenz)', () => {
    zeigen([...abzeichen(1), ...werte(1)]);
    (el().querySelector('[data-merkmal="w0"]') as HTMLButtonElement).click();
    fixture.detectChanges();
    const herkunft = el().querySelector('[data-testid="merkmal-herkunft"]')!;
    expect(herkunft.textContent).toContain('📈');
    expect(herkunft.textContent).toContain('Gezählt');
    expect(el().querySelector('[data-merkmal="w0"]')!.getAttribute('aria-expanded')).toBe('true');
  });

  it('gibt Abzeichen der Art einen Namen fuer Screenreader und die Farbe als Ton', () => {
    zeigen(abzeichen(1));
    const abz = el().querySelector('.abzeichen') as HTMLElement;
    expect(abz.textContent!.replace(/\s+/g, ' ').trim()).toContain('Thema: Abzeichen 0');
    expect(abz.style.getPropertyValue('--ton')).toBe('var(--hinweis-tint)');
  });

  it(`zeigt hoechstens ${ABZEICHEN_SICHTBAR} Abzeichen und ${WERTE_SICHTBAR} Werte, den Rest hinter "Mehr"`, () => {
    zeigen([...abzeichen(ABZEICHEN_SICHTBAR + 1), ...werte(WERTE_SICHTBAR + 2)]);
    expect(el().querySelectorAll('.abzeichen').length).toBe(ABZEICHEN_SICHTBAR);
    expect(el().querySelectorAll('.wert').length).toBe(WERTE_SICHTBAR);
    const mehr = el().querySelector('.m-mehr') as HTMLButtonElement;
    expect(mehr.textContent).toContain('Mehr (3)');
    expect(mehr.getAttribute('aria-expanded')).toBe('false');

    mehr.click();
    fixture.detectChanges();
    expect(el().querySelectorAll('.abzeichen').length).toBe(ABZEICHEN_SICHTBAR + 1);
    expect(el().querySelectorAll('.wert').length).toBe(WERTE_SICHTBAR + 2);
    expect(mehr.getAttribute('aria-expanded')).toBe('true');
  });

  it('zeigt in der Leiste den kurzen Wert, fuer Screenreader den ganzen', () => {
    zeigen([{ ...werte(1)[0], wert: '2 Herkünfte', kurz: '2', art: 'Herkünfte' }]);
    const wert = el().querySelector('.wert')!;
    expect(wert.querySelector('.w-wert')!.textContent!.trim()).toBe('2');
    expect(wert.querySelector('.cdk-visually-hidden')!.textContent).toContain('2 Herkünfte');
  });

  it('braucht keinen "Mehr"-Knopf, wenn alles passt', () => {
    zeigen([...abzeichen(ABZEICHEN_SICHTBAR), ...werte(WERTE_SICHTBAR)]);
    expect(el().querySelector('.m-mehr')).toBeNull();
  });

  // 17.12.2026: Die Zeile „Antippen erklärt ein Merkmal …“ entfällt, die Kacheln zeigen es selbst
  it('zeigt keinen Hinweistext; die Werte tragen einen Pfeil, der Hinweis bleibt für Screenreader', () => {
    zeigen(werte(2), true);
    expect(el().querySelector('.m-hinweis')).toBeNull();
    const sichtbar = el().cloneNode(true) as HTMLElement;
    sichtbar.querySelectorAll('.cdk-visually-hidden').forEach((v) => v.remove());
    expect(sichtbar.textContent).not.toContain('Antippen');
    expect(sichtbar.textContent).not.toContain('✋');
    const knoepfe = Array.from(el().querySelectorAll<HTMLButtonElement>('.wert'));
    for (const k of knoepfe) {
      expect(k.querySelector('.w-pfeil')?.getAttribute('aria-hidden')).toBe('true');
      const satz = el().querySelector('#' + k.getAttribute('aria-describedby'))!;
      expect(satz.classList).toContain('cdk-visually-hidden');
      expect(satz.textContent).toContain('woher es kommt');
    }
  });

  it('ohne legende kein Screenreader-Hinweis doppelt, der Pfeil bleibt', () => {
    zeigen(werte(1));
    const k = el().querySelector<HTMLButtonElement>('.wert')!;
    expect(k.getAttribute('aria-describedby')).toBeNull();
    expect(k.querySelector('.w-pfeil')).not.toBeNull();
  });

  it('schliesst die Erklaerung mit Escape und gibt den Fokus zurueck', () => {
    zeigen(abzeichen(1));
    const knopf = el().querySelector('[data-merkmal="a0"]') as HTMLButtonElement;
    knopf.click();
    fixture.detectChanges();
    el().querySelector('.merkmale')!.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    fixture.detectChanges();
    expect(el().querySelector('.m-erklaerung')).toBeNull();
    expect(document.activeElement).toBe(knopf);
  });
});
