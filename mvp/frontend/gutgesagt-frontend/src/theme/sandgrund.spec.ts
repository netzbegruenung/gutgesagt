/**
 * Weisse Karten auf Sand (custom-theme.scss, Maintainer 15.12.2026): nur im Hellen, und so zart,
 * dass jede Schrift, die direkt darauf steht, mindestens 4,5:1 behaelt (WCAG 1.4.3).
 */
type Rgb = [number, number, number];

const NUR_HELL = [
  '--sand-blass', '--sand-warm', '--sand-verlauf', '--karten-kante', '--kopfzeile', '--kachel-schatten', '--kachel-schatten-gehoben', '--ziel-schatten', '--blasen-schatten', '--blasen-grund',
  '--start-blase-schatten',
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
    const berechnet = getComputedStyle(probe).color;
    probe.remove();
    // color-mix() kommt als color(srgb 0…1) zurück, alles andere als rgb(0…255)
    const faktor = berechnet.startsWith('color(') ? 255 : 1;
    const [r, g, b] = berechnet.match(/[\d.]+/g)!.map((v) => Number(v) * faktor);
    return [r, g, b];
  }

  function luminanz(rgb: Rgb): number {
    const [r, g, b] = rgb.map((v) => (v / 255 <= 0.04045 ? v / 255 / 12.92 : Math.pow((v / 255 + 0.055) / 1.055, 2.4)));
    return 0.2126 * r + 0.7152 * g + 0.0722 * b;
  }

  function kontrast(a: string, b: string): number {
    const [dunkler, heller] = [luminanz(farbe(a)), luminanz(farbe(b))].sort((x, y) => x - y);
    return (heller + 0.05) / (dunkler + 0.05);
  }

  it('laesst Schrift auf jedem Sandton lesbar', () => {
    html.setAttribute('data-theme', 'light');
    for (const grund of ['--sand-blass', '--sand-warm', '--mulde']) {
      for (const schrift of ['--text', '--text-leise', '--primaer-text', '--akzent-schrift']) {
        expect(kontrast(schrift, grund)).withContext(`${schrift} auf ${grund}`).toBeGreaterThanOrEqual(4.5);
      }
      expect(kontrast('--feldrand', grund)).withContext(`--feldrand auf ${grund}`).toBeGreaterThanOrEqual(3);
    }
  });

  for (const schema of ['light', 'dark']) {
    it(`laesst Schrift auf Sonnengelb und im Dank lesbar (${schema})`, () => {
      html.setAttribute('data-theme', schema);
      for (const grund of ['--kopf', '--dank-grund']) {
        for (const schrift of ['--text', '--kopf-leise', '--primaer-text', '--akzent-schrift']) {
          expect(kontrast(schrift, grund)).withContext(`${schrift} auf ${grund}`).toBeGreaterThanOrEqual(4.5);
        }
      }
    });
  }

  it('laesst Karten weiss auf blassem Sand', () => {
    html.setAttribute('data-theme', 'light');
    expect(farbe('--flaeche')).toEqual([255, 255, 255]);
    expect(farbe('--seite-grund')).toEqual(farbe('--sand-blass'));
  });

  it('laesst die Verwaltung weiss', () => {
    html.setAttribute('data-theme', 'light');
    const main = document.body.appendChild(document.createElement('main'));
    main.appendChild(document.createElement('app-admin-layout'));
    expect(getComputedStyle(main).getPropertyValue('--seite-grund').trim()).toBe(wert('--flaeche'));
    main.remove();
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
