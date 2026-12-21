/**
 * Weisse Karten auf Sand (custom-theme.scss, Maintainer 15.12.2026): nur im Hellen, und so zart,
 * dass jede Schrift, die direkt darauf steht, mindestens 4,5:1 behaelt (WCAG 1.4.3).
 */
type Rgb = [number, number, number];

const NUR_HELL = [
  '--sand-blass', '--sand-warm', '--sand-verlauf', '--karten-kante', '--kopfzeile', '--blasen-grund',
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
    // Den Dank in Sonnengelb und --kopf-leise gibt es seit 16.12.2026 nicht mehr (Gefüllt = tun)
    it(`laesst Schrift auf Sonnengelb lesbar (${schema})`, () => {
      html.setAttribute('data-theme', schema);
      for (const schrift of ['--text', '--primaer-text', '--akzent-schrift']) {
        expect(kontrast(schrift, '--kopf')).withContext(`${schrift} auf --kopf`).toBeGreaterThanOrEqual(4.5);
      }
    });
  }

  // Satz-Ansicht im Stapel (v1.9.1): Feld, Hinweise und Knoepfe liegen ohne Huellkarte direkt auf dem Seitengrund
  for (const schema of ['light', 'dark']) {
    it(`haelt die Satz-Bedienung auf dem Seitengrund lesbar (${schema})`, () => {
      html.setAttribute('data-theme', schema);
      const ist: string[] = [];
      for (const schrift of ['--text', '--primaer-text', '--akzent-schrift']) {
        ist.push(`${schrift} auf --seite-grund ${kontrast(schrift, '--seite-grund').toFixed(2)}`);
        expect(kontrast(schrift, '--seite-grund')).withContext(`${schrift} auf --seite-grund`).toBeGreaterThanOrEqual(4.5);
      }
      // Platzhalter und Feldtext stehen im Feld (--flaeche)
      expect(kontrast('--text-leise', '--flaeche')).withContext('Platzhalter im Feld').toBeGreaterThanOrEqual(4.5);
      // Ränder und Fokusring gegen den Grund: 3:1 (WCAG 1.4.11)
      for (const rand of ['--feldrand', '--akzent-tanne']) {
        ist.push(`${rand} auf --seite-grund ${kontrast(rand, '--seite-grund').toFixed(2)}`);
        expect(kontrast(rand, '--seite-grund')).withContext(`${rand} auf --seite-grund`).toBeGreaterThanOrEqual(3);
      }
      expect(kontrast('--feldrand', '--flaeche')).withContext('Feldrand am Feld').toBeGreaterThanOrEqual(3);
      expect(kontrast('--text', '--blase-aussage')).withContext('Satz-Blase').toBeGreaterThanOrEqual(4.5);
      ist.push(`blase auf grund ${kontrast('--blase-aussage', '--seite-grund').toFixed(2)}`);
      console.log(`KONTRAST ${schema}: ${ist.join('; ')}`);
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
