/**
 * Tiefe: vier Stufen fuer die ganze App (custom-theme.scss, Entscheidung 16.12.2026).
 * Je Stufe ein Grund und ein Schatten, hell und dunkel, dazu der Schleier hinter Dialogen.
 * Gemessen nach WCAG: Die Kante einer Ueberlagerung grenzt ab, wo man klicken kann, und braucht
 * deshalb 3:1 (1.4.11). Karten- und Zielkanten sind Zierde, Text und Knoepfe tragen die Karte;
 * sie muessen nur sichtbar sein.
 */
type Rgba = [number, number, number, number];

const STUFEN = ['0', '1', '2', '3'];
const TOKENS = [...STUFEN.flatMap((s) => [`--ebene-${s}-grund`, `--ebene-${s}-schatten`]), '--ebene-schleier'];

describe('Tiefe in vier Stufen', () => {
  const html = document.documentElement;
  let vorher: string | null;

  beforeEach(() => (vorher = html.getAttribute('data-theme')));
  afterEach(() => (vorher === null ? html.removeAttribute('data-theme') : html.setAttribute('data-theme', vorher)));

  function wert(name: string): string {
    return getComputedStyle(html).getPropertyValue(name).trim();
  }

  function rgba(farbe: string): Rgba {
    const probe = document.body.appendChild(document.createElement('i'));
    probe.style.color = farbe;
    const berechnet = getComputedStyle(probe).color;
    probe.remove();
    // color-mix() kommt als color(srgb 0…1) zurück, alles andere als rgb(0…255)
    const faktor = berechnet.startsWith('color(') ? 255 : 1;
    const [r, g, b, a] = berechnet.match(/[\d.]+/g)!.map(Number);
    return [r * faktor, g * faktor, b * faktor, a ?? 1];
  }

  /** Die Kante einer Stufe: der Ring 0 0 0 1px vorn im Schatten-Token */
  function kante(stufe: string): Rgba {
    const ring = wert(`--ebene-${stufe}-schatten`).match(/^0(?:px)? 0(?:px)? 0(?:px)? 1px (rgba?\([^)]*\))/);
    expect(ring).withContext(`--ebene-${stufe}-schatten beginnt mit einer Kante`).not.toBeNull();
    return rgba(ring![1]);
  }

  /** Farbe (mit Deckkraft) auf einem deckenden Grund */
  function auf(oben: Rgba, unten: Rgba): Rgba {
    const a = oben[3];
    return [0, 1, 2].map((i) => oben[i] * a + unten[i] * (1 - a)).concat(1) as Rgba;
  }

  function luminanz(farbe: Rgba): number {
    const [r, g, b] = farbe.slice(0, 3).map((v) => (v / 255 <= 0.04045 ? v / 255 / 12.92 : Math.pow((v / 255 + 0.055) / 1.055, 2.4)));
    return 0.2126 * r + 0.7152 * g + 0.0722 * b;
  }

  function kontrast(a: Rgba, b: Rgba): number {
    const [dunkler, heller] = [luminanz(a), luminanz(b)].sort((x, y) => x - y);
    return (heller + 0.05) / (dunkler + 0.05);
  }

  for (const schema of ['light', 'dark']) {
    it(`setzt jede Stufe (${schema})`, () => {
      html.setAttribute('data-theme', schema);
      expect(TOKENS.filter((name) => !wert(name))).toEqual([]);
      expect(wert('--ebene-0-schatten')).toBe('none');
    });

    it(`hebt Dialoge mit 3:1 vom Schleier ab (${schema})`, () => {
      html.setAttribute('data-theme', schema);
      const grund = rgba('var(--seite-grund)');
      const geschleiert = auf(rgba('var(--ebene-schleier)'), grund);
      const dialog = rgba('var(--ebene-3-grund)');
      const rand = auf(kante('3'), geschleiert);
      const besser = Math.max(kontrast(dialog, geschleiert), kontrast(rand, geschleiert));
      expect(besser).withContext('Fläche oder Kante des Dialogs zum Schleier').toBeGreaterThanOrEqual(3);
    });
  }

  it('wird im Dunkeln mit jeder Stufe heller', () => {
    html.setAttribute('data-theme', 'dark');
    const folge = ['var(--seite-grund)', 'var(--ebene-1-grund)', 'var(--ebene-2-grund)', 'var(--ebene-3-grund)'].map((f) => luminanz(rgba(f)));
    for (let i = 1; i < folge.length; i++) {
      expect(folge[i]).withContext(`Stufe ${i} heller als die darunter`).toBeGreaterThan(folge[i - 1]);
    }
  });

  it('zeigt im Dunkeln die Kante von Menues ohne Schleier mit 3:1', () => {
    html.setAttribute('data-theme', 'dark');
    const grund = rgba('var(--seite-grund)');
    expect(kontrast(auf(kante('3'), grund), grund)).toBeGreaterThanOrEqual(3);
  });

  it('laesst Karten- und Zielkanten im Dunkeln sichtbar (Zierde)', () => {
    html.setAttribute('data-theme', 'dark');
    const grund = rgba('var(--seite-grund)');
    const k1 = kontrast(auf(kante('1'), grund), grund);
    const k2 = kontrast(auf(kante('2'), grund), grund);
    expect(k1).toBeGreaterThanOrEqual(1.5);
    expect(k2).toBeGreaterThanOrEqual(k1);
  });

  it('macht runde Symbolknoepfe flach', () => {
    const knopf = document.body.appendChild(document.createElement('button'));
    knopf.className = 'mat-mdc-icon-button';
    expect(getComputedStyle(knopf).boxShadow).toBe('none');
    knopf.remove();
  });

  for (const schema of ['light', 'dark']) {
    it(`legt Material-Karten auf Stufe 1 (${schema})`, () => {
      html.setAttribute('data-theme', schema);
      expect(wert('--mat-card-elevated-container-elevation')).toBe(wert('--ebene-1-schatten'));
    });
  }

  it('ordnet Materials Erhebungsklassen den Stufen zu', () => {
    html.setAttribute('data-theme', 'light');
    const probe = document.body.appendChild(document.createElement('div'));
    const schatten = (klasse: string) => {
      probe.className = klasse;
      return getComputedStyle(probe).boxShadow;
    };
    const stufe = (s: string) => {
      probe.className = '';
      probe.style.boxShadow = `var(--ebene-${s}-schatten)`;
      const w = getComputedStyle(probe).boxShadow;
      probe.style.boxShadow = '';
      return w;
    };
    expect(schatten('mat-elevation-z1')).toBe(stufe('1'));
    expect(schatten('mat-elevation-z2')).toBe(stufe('1'));
    expect(schatten('mat-elevation-z6')).toBe(stufe('2'));
    expect(schatten('mat-elevation-z8')).toBe(stufe('3'));
    probe.remove();
  });
});
