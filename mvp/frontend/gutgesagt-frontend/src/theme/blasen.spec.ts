/**
 * Sprechblasen auf Karten (custom-theme.scss; Startseite ruhiger, 01.01.2027): Fläche
 * gegen Karte mindestens 1,15:1, Schrift darin mindestens 4,5:1 (WCAG 1.4.3), hell wie dunkel.
 */
type BlasenRgb = [number, number, number];

describe('Sprechblasen', () => {
  const html = document.documentElement;
  let vorher: string | null;

  beforeEach(() => (vorher = html.getAttribute('data-theme')));
  afterEach(() => (vorher === null ? html.removeAttribute('data-theme') : html.setAttribute('data-theme', vorher)));

  function farbe(name: string): BlasenRgb {
    const probe = document.body.appendChild(document.createElement('i'));
    probe.style.color = `var(${name})`;
    const berechnet = getComputedStyle(probe).color;
    probe.remove();
    // color-mix() kommt als color(srgb 0…1) zurück, alles andere als rgb(0…255)
    const faktor = berechnet.startsWith('color(') ? 255 : 1;
    const [r, g, b] = berechnet.match(/[\d.]+/g)!.map((v) => Number(v) * faktor);
    return [r, g, b];
  }

  function luminanz(rgb: BlasenRgb): number {
    const [r, g, b] = rgb.map((v) => (v / 255 <= 0.04045 ? v / 255 / 12.92 : Math.pow((v / 255 + 0.055) / 1.055, 2.4)));
    return 0.2126 * r + 0.7152 * g + 0.0722 * b;
  }

  function kontrast(a: string, b: string): number {
    const [dunkler, heller] = [luminanz(farbe(a)), luminanz(farbe(b))].sort((x, y) => x - y);
    return (heller + 0.05) / (dunkler + 0.05);
  }

  for (const schema of ['light', 'dark']) {
    it(`setzt die Blasen sichtbar von der Karte ab, Schrift bleibt lesbar (${schema})`, () => {
      html.setAttribute('data-theme', schema);
      for (const blase of ['--blase-aussage', '--blase-antwort']) {
        // 1,15 ist kein WCAG-Wert: Die Blase trennt sich von der Karte auch durch Form und Versatz, im
        // Kontrastmodus durch den Rand. Bis „Startseite ruhiger, 01.01.2027“ galt 1,3 fuer die dunklere
        // Aussage-Farbe
        expect(kontrast(blase, '--ebene-1-grund')).withContext(`${blase} gegen Karte`).toBeGreaterThanOrEqual(1.15);
        expect(kontrast('--text', blase)).withContext(`--text auf ${blase}`).toBeGreaterThanOrEqual(4.5);
        // Sand-Gruende nur zur Kenntnis, ohne Schwelle; --sand-* gibt es nur im Hellen
        for (const grund of schema === 'light' ? ['--sand-blass', '--sand-warm', '--mulde'] : ['--mulde']) {
          console.log(`Blasen ${schema}: ${blase} auf ${grund} ${kontrast(blase, grund).toFixed(2)}:1`);
        }
      }
    });
  }

  // Startseite ruhiger, 01.01.2027: Aussagen hellbraun. Leise Schrift und Links darin brauchen dunklere Töne
  for (const schema of ['light', 'dark']) {
    it(`hält leise Schrift und Links in der Aussage-Blase lesbar (${schema})`, () => {
      html.setAttribute('data-theme', schema);
      for (const schrift of ['--blase-aussage-leise', '--akzent-schrift']) {
        expect(kontrast(schrift, '--blase-aussage')).withContext(`${schrift} auf --blase-aussage`).toBeGreaterThanOrEqual(4.5);
      }
    });
  }
});
