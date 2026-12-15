import {
  SHAREPIC_FARBEN,
  SHAREPIC_MASSE,
  SHAREPIC_TANNE_DECKKRAFT,
  SHAREPIC_TANNE_FARBEN,
  SHAREPIC_ZEITGRENZE_MS,
  SharepicDaten,
  SharepicLader,
  SharepicZeitueberschreitung,
  kartenText,
  kuerzen,
  kurzeAdresse,
  mitZeitgrenze,
  motivAdresse,
  sharepicDatei,
  sharepicDateiname,
  sharepicMalen,
  umbrechen,
} from './sharepic';

const DATEN: SharepicDaten = {
  titel: 'Windkraft schafft Arbeitsplätze',
  text: 'In der Windbranche arbeiten heute mehr Menschen als in der Kohle. '.repeat(3),
  aussage: 'Windräder kosten nur Jobs.',
  thema: { name: 'Klima', motiv: 'themen/klima.svg' },
  link: 'https://gut-gesagt.example/beitrag/11111111-1111-4111-8111-111111111111',
};

/**
 * Lader ohne Netz und ohne Schriftladen (#819): Logo und Motiv sind ein im Test gemaltes
 * Canvas, die Schriften gelten sofort als geladen. So hängt das Malen nur am Canvas selbst.
 */
function testLader(): SharepicLader & { bild: jasmine.Spy } {
  const bild = document.createElement('canvas');
  bild.width = bild.height = 192;
  const ctx = bild.getContext('2d')!;
  ctx.fillStyle = SHAREPIC_FARBEN.tanne;
  ctx.fillRect(0, 0, 192, 192);
  return { bild: jasmine.createSpy('bild').and.resolveTo(bild), schriften: () => Promise.resolve() };
}

/**
 * toBlob ohne echtes PNG-Kodieren: Das Kodieren von 1080×1920 Pixeln dauerte auf einem
 * ausgelasteten CI-Runner länger als die Zeitgrenze des Tests (rot im Lauf zu PR #1003). Der Spion merkt sich
 * das gemalte Canvas und den Typ und antwortet sofort; Maße und Pixel prüfen die Tests am Canvas.
 */
function toBlobOhneKodieren(): { canvas: () => HTMLCanvasElement; spion: jasmine.Spy } {
  let gemalt: HTMLCanvasElement | undefined;
  const spion = spyOn(HTMLCanvasElement.prototype, 'toBlob').and.callFake(function (
    this: HTMLCanvasElement,
    fertig: BlobCallback,
    typ?: string,
  ) {
    gemalt = this;
    fertig(new Blob([new Uint8Array([0x89, 0x50, 0x4e, 0x47])], { type: typ }));
  });
  return {
    canvas: () => {
      if (!gemalt) throw new Error('toBlob wurde nicht aufgerufen');
      return gemalt;
    },
    spion,
  };
}

/** Jedes Zeichen ist 10 breit: Umbruch ohne Canvas nachrechenbar. */
const messen = (text: string) => text.length * 10;

/** Kontrast nach WCAG 2.x aus zwei Hex-Farben. */
function kontrast(a: string, b: string): number {
  const hell = (hex: string) => {
    const [r, g, bl] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255);
    const lin = (c: number) => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);
    return 0.2126 * lin(r) + 0.7152 * lin(g) + 0.0722 * lin(bl);
  };
  const [x, y] = [hell(a), hell(b)].sort((m, n) => n - m);
  return (x + 0.05) / (y + 0.05);
}

/** Vordergrund mit Deckkraft `a` über dem Grund gemischt, wie das Canvas es malt (sRGB). */
function gemischt(vorne: string, grund: string, a: number): string {
  const kanal = (hex: string, i: number) => parseInt(hex.slice(i, i + 2), 16);
  return (
    '#' +
    [1, 3, 5]
      .map((i) => Math.round(kanal(vorne, i) * a + kanal(grund, i) * (1 - a)).toString(16).padStart(2, '0'))
      .join('')
  );
}

/** Farbe eines Pixels als Hex. */
function pixel(canvas: HTMLCanvasElement, x: number, y: number): string {
  const [r, g, b] = canvas.getContext('2d')!.getImageData(x, y, 1, 1).data;
  return '#' + [r, g, b].map((c) => c.toString(16).padStart(2, '0')).join('');
}

/** Wie viele Pixel einer Zeile (bei y) genau diese Farbe haben. */
function pixelInZeile(canvas: HTMLCanvasElement, y: number, farbe: string): number {
  const daten = canvas.getContext('2d')!.getImageData(0, y, canvas.width, 1).data;
  let n = 0;
  for (let i = 0; i < daten.length; i += 4) {
    const hex = '#' + [daten[i], daten[i + 1], daten[i + 2]].map((c) => c.toString(16).padStart(2, '0')).join('');
    if (hex === farbe) n++;
  }
  return n;
}

describe('Sharepic (#756)', () => {
  describe('umbrechen', () => {
    it('bricht an Leerzeichen und haelt Absaetze', () => {
      expect(umbrechen('eins zwei drei\nvier', 90, messen)).toEqual(['eins zwei', 'drei', 'vier']);
    });

    it('teilt ein Wort, das allein zu breit ist', () => {
      expect(umbrechen('Klimaschutzgesetz', 60, messen)).toEqual(['Klimas', 'chutzg', 'esetz']);
    });

    it('teilt nicht mitten im Emoji', () => {
      expect(umbrechen('😀😀😀', 20, messen).every((z) => !/[\uD800-\uDBFF]$/.test(z))).toBeTrue();
    });

    it('laesst keine Leerzeile am Ende', () => {
      expect(umbrechen('eins\n\n', 100, messen)).toEqual(['eins']);
    });
  });

  it('kuerzt mit Auslassungszeichen', () => {
    expect(kuerzen(['aaaa', 'bbbb', 'cccc'], 2, 50, messen)).toEqual(['aaaa', 'bbbb…']);
    expect(kuerzen(['aaaa'], 2, 50, messen)).toEqual(['aaaa']);
  });

  it('waehlt fuer kurzen Text die groesste Schrift und kuerzt zu langen', () => {
    const messenIn = () => messen;
    const kurz = kartenText('Titel', 'kurz', 500, 800, messenIn, 60, 30);
    expect(kurz.text.groesse).toBe(60);

    const lang = kartenText(null, 'wort '.repeat(500), 500, 300, messenIn, 60, 30);
    expect(lang.text.groesse).toBe(30);
    expect(lang.text.zeilen.length * lang.text.zeilenhoehe).toBeLessThanOrEqual(300);
    expect(lang.text.zeilen[lang.text.zeilen.length - 1].endsWith('…')).toBeTrue();
  });

  it('zeigt die Adresse ohne Schema', () => {
    expect(kurzeAdresse('https://www.gut-gesagt.de/beitrag/abc')).toBe('gut-gesagt.de/beitrag/abc');
  });

  it('malt nur eigene Motive', () => {
    expect(motivAdresse('themen/klima.svg')).toBe('/themen/klima.svg');
    expect(motivAdresse('/themen/klima.svg')).toBe('/themen/klima.svg');
    expect(motivAdresse('https://example.org/x.svg')).toBeNull();
    expect(motivAdresse('//example.org/x.svg')).toBeNull();
    expect(motivAdresse('data:image/svg+xml,<svg/>')).toBeNull();
    expect(motivAdresse('/\\evil.example/x.svg')).toBeNull();
    expect(motivAdresse('\\\\evil.example\\x.svg')).toBeNull();
    expect(motivAdresse('themen/../x.svg')).toBeNull();
    expect(motivAdresse(undefined)).toBeNull();
  });

  it('haelt die Farbpaare bei mindestens 4,5:1 (WCAG AA)', () => {
    expect(kontrast(SHAREPIC_FARBEN.tanne, SHAREPIC_FARBEN.grund)).toBeGreaterThanOrEqual(4.5);
    expect(kontrast(SHAREPIC_FARBEN.tanne, SHAREPIC_FARBEN.karte)).toBeGreaterThanOrEqual(4.5);
    expect(kontrast(SHAREPIC_FARBEN.text, SHAREPIC_FARBEN.karte)).toBeGreaterThanOrEqual(4.5);
  });

  it('haelt die Farbpaare des Stils Tanne bei mindestens 4,5:1 (WCAG AA)', () => {
    const f = SHAREPIC_TANNE_FARBEN;
    expect(kontrast(f.text, f.grund)).toBeGreaterThanOrEqual(4.5); // Text, Adresse
    expect(kontrast(f.band, f.grund)).toBeGreaterThanOrEqual(4.5); // Titel
    expect(kontrast(f.grund, f.band)).toBeGreaterThanOrEqual(4.5); // „Antwort auf:“ im Band
    // Durchscheinendes Weiß: Aussage (90 %) und „von Menschen geschrieben“ (85 %)
    const aussage = gemischt(f.text, f.grund, SHAREPIC_TANNE_DECKKRAFT.aussage);
    const leise = gemischt(f.text, f.grund, SHAREPIC_TANNE_DECKKRAFT.leise);
    expect(kontrast(aussage, f.grund)).toBeGreaterThanOrEqual(4.5);
    expect(kontrast(leise, f.grund)).toBeGreaterThanOrEqual(4.5);
  });

  it('nennt die Datei nach Stil und Format; Gelb behaelt den bisherigen Namen', () => {
    expect(sharepicDateiname('quadrat')).toBe('gut-gesagt-quadrat.png');
    expect(sharepicDateiname('story', 'karte')).toBe('gut-gesagt-story.png');
    expect(sharepicDateiname('quadrat', 'tanne')).toBe('gut-gesagt-tanne-quadrat.png');
    expect(sharepicDateiname('story', 'tanne')).toBe('gut-gesagt-tanne-story.png');
  });

  describe('Stil Tanne', () => {
    for (const format of ['quadrat', 'story'] as const) {
      it(`malt ein PNG im Format ${format}, das Logo aus Pfaden statt als Bild`, async () => {
        const lader = testLader();
        const blob = toBlobOhneKodieren();
        const datei = await sharepicDatei(DATEN, format, lader, 3000, 'tanne');
        // Nur das Motiv wird geladen; das Logo-PNG mit gelbem Grund nicht
        expect(lader.bild.calls.allArgs()).toEqual([['/themen/klima.svg']]);
        expect(datei.name).toBe(`gut-gesagt-tanne-${format}.png`);
        expect(datei.type).toBe('image/png');
        expect(blob.spion.calls.mostRecent().args[1]).toBe('image/png');
        const bild = blob.canvas();
        expect([bild.width, bild.height]).toEqual([SHAREPIC_MASSE[format].breite, SHAREPIC_MASSE[format].hoehe]);
        expect(pixel(bild, 4, 4)).toBe(SHAREPIC_TANNE_FARBEN.grund);
      });
    }

    it('malt Tanne als Grund, ein weisses Logo oben und das gelbe Band', async () => {
      const canvas = await sharepicMalen(DATEN, 'quadrat', testLader(), 3000, 'tanne');
      const f = SHAREPIC_TANNE_FARBEN;
      expect(pixel(canvas, 4, 4)).toBe(f.grund);
      expect(pixel(canvas, 1075, 1075)).toBe(f.grund);
      // Logo-Kontur: weiße Pixel im Kopf links
      const kopf = canvas.getContext('2d')!.getImageData(72, 56, 110, 110).data;
      let weiss = 0;
      for (let i = 0; i < kopf.length; i += 4) if (kopf[i] === 255 && kopf[i + 1] === 255 && kopf[i + 2] === 255) weiss++;
      expect(weiss).toBeGreaterThan(500);
      // Irgendwo unter dem Kopf eine Zeile mit viel Gelb (das Band)
      let band = 0;
      for (let y = 180; y < 500; y += 4) band = Math.max(band, pixelInZeile(canvas, y, f.band));
      expect(band).toBeGreaterThan(150);
    });

    it('laesst das Band ohne Aussage weg und haelt auch 1000 Zeichen ueber dem Fuss', async () => {
      // Ohne Titel: der stuende in Gelb
      const lang: SharepicDaten = { ...DATEN, titel: null, aussage: null, thema: null, text: 'Wort '.repeat(200) };
      const canvas = await sharepicMalen(lang, 'quadrat', testLader(), 3000, 'tanne');
      const f = SHAREPIC_TANNE_FARBEN;
      for (let y = 160; y < 860; y += 4) {
        expect(pixelInZeile(canvas, y, f.band)).withContext(`Zeile ${y}`).toBeLessThan(60);
      }
      // Zwischen Text und gelbem Strich im Fuß bleibt ein leerer Streifen
      const fussY = 1080 - 72 - 104;
      for (let y = fussY - 30; y < fussY - 4; y += 2) {
        expect(pixelInZeile(canvas, y, f.grund)).withContext(`Zeile ${y}`).toBe(1080);
      }
    });

    it('haelt bei langem Titel, langer Aussage und Thema den Text ueber dem Fuss', async () => {
      const voll: SharepicDaten = {
        ...DATEN,
        titel: 'Ein sehr langer Titel '.repeat(6),
        aussage: 'Eine lange Aussage, die mehr als zwei Zeilen braucht. '.repeat(4),
        text: 'Wort '.repeat(200),
      };
      const canvas = await sharepicMalen(voll, 'quadrat', testLader(), 3000, 'tanne');
      const fussY = 1080 - 72 - 104;
      for (let y = fussY - 30; y < fussY - 4; y += 2) {
        expect(pixelInZeile(canvas, y, SHAREPIC_TANNE_FARBEN.grund)).withContext(`Zeile ${y}`).toBe(1080);
      }
    });

    it('laesst in der Story oben und unten breitere leere Raender', async () => {
      const canvas = await sharepicMalen(DATEN, 'story', testLader(), 3000, 'tanne');
      for (const y of [4, 60, 120, 1920 - 120, 1920 - 60, 1915]) {
        expect(pixelInZeile(canvas, y, SHAREPIC_TANNE_FARBEN.grund)).withContext(`Zeile ${y}`).toBe(1080);
      }
    });

    it('bricht auch ohne Titel, Thema und Aussage nicht', async () => {
      const kurz: SharepicDaten = { titel: null, text: 'Kurz.', aussage: null, thema: null, link: DATEN.link };
      const canvas = await sharepicMalen(kurz, 'story', testLader(), 3000, 'tanne');
      expect(pixel(canvas, 4, 4)).toBe(SHAREPIC_TANNE_FARBEN.grund);
    });
  });

  for (const format of ['quadrat', 'story'] as const) {
    it(`malt ein PNG im Format ${format}`, async () => {
      const lader = testLader();
      const blob = toBlobOhneKodieren();
      const datei = await sharepicDatei(DATEN, format, lader, 3000);
      expect(lader.bild.calls.allArgs()).toEqual([['/marke/icon-192-v3.png'], ['/themen/klima.svg']]);
      expect(datei.name).toBe(`gut-gesagt-${format}.png`);
      expect(datei.type).toBe('image/png');
      expect(blob.spion.calls.mostRecent().args[1]).toBe('image/png');
      const bild = blob.canvas();
      expect([bild.width, bild.height]).toEqual([SHAREPIC_MASSE[format].breite, SHAREPIC_MASSE[format].hoehe]);
      expect(pixel(bild, 4, 4)).toBe(SHAREPIC_FARBEN.grund);
    });
  }

  it('meldet, wenn der Browser kein PNG erzeugt', async () => {
    toBlobOhneKodieren().spion.and.callFake((fertig: BlobCallback) => fertig(null));
    await expectAsync(sharepicDatei(DATEN, 'quadrat', testLader(), 3000)).toBeRejectedWithError('Bild nicht erzeugt');
  });

  it('laesst einen rechtzeitigen Schritt der Zeitgrenze unveraendert durch und raeumt die Uhr ab (#819)', async () => {
    // Ohne jasmine.clock: die Spione umhuellen die echten Timer, nicht die der Test-Uhr
    const setzen = spyOn(window, 'setTimeout').and.callThrough();
    const abraeumen = spyOn(window, 'clearTimeout').and.callThrough();
    await expectAsync(mitZeitgrenze(Promise.resolve('fertig'), 'Test')).toBeResolvedTo('fertig');
    expect(abraeumen).toHaveBeenCalledWith(setzen.calls.mostRecent().returnValue);
  });

  describe('Zeitgrenze (#819)', () => {
    beforeEach(() => jasmine.clock().install());
    afterEach(() => jasmine.clock().uninstall());

    it('bricht ab, wenn ein Bild nie fertig laedt', async () => {
      const lader: SharepicLader = { bild: () => new Promise(() => undefined), schriften: () => Promise.resolve() };
      const datei = sharepicDatei(DATEN, 'story', lader);
      let fertig = false;
      datei.catch(() => undefined).finally(() => (fertig = true));

      jasmine.clock().tick(SHAREPIC_ZEITGRENZE_MS - 1);
      await Promise.resolve();
      expect(fertig).toBeFalse();

      jasmine.clock().tick(1);
      await expectAsync(datei).toBeRejectedWithError(SharepicZeitueberschreitung, /Logo laden/);
    });

    it('bricht ab, wenn die Schriften nie fertig laden', async () => {
      const lader: SharepicLader = { bild: () => Promise.resolve(null), schriften: () => new Promise(() => undefined) };
      const datei = sharepicDatei(DATEN, 'quadrat', lader);

      jasmine.clock().tick(SHAREPIC_ZEITGRENZE_MS);
      await expectAsync(datei).toBeRejectedWithError(SharepicZeitueberschreitung, /Schriften laden/);
    });

  });
});
