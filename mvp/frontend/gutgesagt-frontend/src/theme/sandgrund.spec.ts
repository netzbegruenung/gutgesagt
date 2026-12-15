/**
 * Weisse Karten auf Sand (custom-theme.scss, Maintainer 15.12.2026): nur im Hellen, und so zart,
 * dass jede Schrift, die direkt darauf steht, mindestens 4,5:1 behaelt (WCAG 1.4.3).
 */
type Rgb = [number, number, number];

const NUR_HELL = [
  '--sand-blass', '--sand-warm', '--sand-verlauf', '--karten-kante', '--kopfzeile', '--kachel-schatten', '--ziel-schatten', '--blasen-schatten', '--blasen-grund',
  '--buehne-schatten', '--buehne-schatten-form',
];

describe('Sandgrund', () => {
  const html = document.documentElement;
  let vorher: string | null;

  beforeEach(() => (vorher = html.getAttribute('data-theme')));
  afterEach(() => (vorher === null ? html.removeAttribute('data-theme') : html.setAttribute('data-theme', vorher)));

  function wert(name: string): string {
    return getComputedStyle(html).getPropertyValue(name).trim();
  }

  function farbe(name: string): Rgb {
    const probe = document.body.appendChild(document.createElement('i'));
    probe.style.color = `var(${name})`;
    const [r, g, b] = getComputedStyle(probe).color.match(/[\d.]+/g)!.map(Number);
    probe.remove();
    return [r, g, b];
  }

  function luminanz(rgb: Rgb): number {
    const [r, g, b] = rgb.map((v) => (v / 255 <= 0.04045 ? v / 255 / 12.92 : Math.pow((v / 255 + 0.055) / 1.055, 2.4)));
    return 0.2126 * r + 0.7152 * g + 0.0722 * b;
  }

  it('laesst Schrift auf jedem Sandton lesbar', () => {
    html.setAttribute('data-theme', 'light');
    for (const grund of ['--sand-blass', '--sand-warm', '--mulde']) {
      for (const schrift of ['--text', '--text-leise', '--primaer-text', '--akzent-schrift']) {
        const kontrast = (luminanz(farbe(grund)) + 0.05) / (luminanz(farbe(schrift)) + 0.05);
        expect(kontrast).withContext(`${schrift} auf ${grund}`).toBeGreaterThanOrEqual(4.5);
      }
    }
  });

  it('laesst Karten weiss auf blassem Sand', () => {
    html.setAttribute('data-theme', 'light');
    expect(farbe('--flaeche')).toEqual([255, 255, 255]);
    expect(farbe('--seite-grund')).toEqual(farbe('--sand-blass'));
  });

  it('gibt es nur im Hellen', () => {
    html.setAttribute('data-theme', 'light');
    expect(NUR_HELL.filter((name) => !wert(name))).toEqual([]);
    html.setAttribute('data-theme', 'dark');
    expect(NUR_HELL.filter((name) => wert(name))).toEqual([]);
  });

  it('malt im Dunkeln keinen Verlauf', () => {
    const flaeche = document.body.appendChild(document.createElement('div'));
    flaeche.className = 'sandgrund';
    html.setAttribute('data-theme', 'light');
    expect(getComputedStyle(flaeche).borderImageSource).toContain('linear-gradient');
    html.setAttribute('data-theme', 'dark');
    expect(getComputedStyle(flaeche).borderImageSource).toBe('none');
    flaeche.remove();
  });
});
