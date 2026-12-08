/**
 * Teilen als Bild (#756, Glossar „Teilen als Bild“): Die Beitragskarte als Bild im Stil der App,
 * gemalt im Browser auf ein Canvas. Kein Server, keine fremden Bilder: Schrift, Logo und
 * Motiv kommen von der eigenen Adresse. Das Bild folgt nie dem Dunkelmodus der App (es landet
 * in fremden Apps): Gelb mit weißer Karte oder Tanne.
 *
 * Zwei Stile (SharepicStil): „karte“ (Aussehen „Gelb“, Standard) und „tanne“
 * (Aussehen „Tanne“, Sebastian 28.11.).
 *
 * Karte, von oben: Thema mit Motiv (falls bekannt), „Antwort auf“ mit der Aussage (falls
 * bekannt), die weiße Karte mit Titel und dem Text der gewählten Fassung, unten die Marke
 * „Gut gesagt“ und die Adresse des Beitrags ohne https://.
 *
 * Tanne, von oben, auf Tannengrün wie das Werbematerial: Logo und „Gut gesagt!“, Thema mit
 * Motiv, das gelbe Band „Antwort auf:“ mit der Aussage darunter, Titel in Gelb und der Text
 * groß in GrueneType ohne Karte, unten ein gelber Strich, die Adresse und „von Menschen
 * geschrieben“.
 */

/** Quadrat für den Feed, Story im Hochformat 9:16. */
export type SharepicFormat = 'quadrat' | 'story';

export const SHAREPIC_MASSE: Record<SharepicFormat, { breite: number; hoehe: number }> = {
  quadrat: { breite: 1080, hoehe: 1080 },
  story: { breite: 1080, hoehe: 1920 },
};

export const SHAREPIC_FORMAT_LABEL: Record<SharepicFormat, string> = {
  quadrat: 'Quadrat',
  story: 'Story',
};

/**
 * Das Aussehen des Bildes (in der Oberfläche „Aussehen“, Glossar „Teilen als Bild“): Gelb mit weißer
 * Karte (Standard) oder Tannengrün wie das Werbematerial. Im Code „Stil“, nicht der Stil eines Kommentars.
 */
export type SharepicStil = 'karte' | 'tanne';

export const SHAREPIC_STIL_LABEL: Record<SharepicStil, string> = {
  karte: 'Gelb',
  tanne: 'Tanne',
};

/** Was ins Bild kommt. */
export interface SharepicDaten {
  titel: string | null;
  text: string;
  /** Die Aussage, auf die der Beitrag antwortet; null ohne. */
  aussage: string | null;
  /** Das erste Thema der Aussage; null ohne. */
  thema: { name: string; motiv?: string } | null;
  /** Volle Adresse des Beitrags; im Bild ohne Schema. */
  link: string;
}

/**
 * Farben des Bildes, fest und hell. Die Paare stehen mit ihrem Kontrast im Spec
 * (sharepic.spec.ts, mindestens 4,5:1).
 */
export const SHAREPIC_FARBEN = {
  grund: '#f6ff7c', // App-Gelb des Such-Bandes (Token kopf)
  tanne: '#005437', // Tannengrün: Marke, Aussage, Adresse auf Gelb
  karte: '#ffffff',
  text: '#1f1f1f',
} as const;

/**
 * Farben des Stils „tanne“. Die Paare stehen mit ihrem Kontrast im Spec (mindestens 4,5:1),
 * auch Weiß mit 85 % Deckkraft (die kleinste durchscheinende Schrift) auf Tanne.
 */
export const SHAREPIC_TANNE_FARBEN = {
  grund: '#005437', // Tannengrün
  band: '#f6ff7c', // App-Gelb: Band, Titel, Strich im Fuß
  text: '#ffffff',
} as const;

const RAND = 72;
const KARTE_INNEN = 56;
const KARTE_RADIUS = 36;
const SCHRIFT = 'PTSans, Roboto, sans-serif';
const SCHRIFT_FETT = 'PTSans-bold, Roboto, sans-serif';
const SCHRIFT_MARKE = 'GrueneType, Roboto, sans-serif';
/**
 * Die leise Zeile im Fuß des Stils „tanne“. Früher „von Menschen geschrieben“; das stimmt für
 * den Startbestand nicht (Jura 08.12.2026), deshalb derselbe Satz wie im KI-Kernsatz.
 */
export const SHAREPIC_TANNE_FUSSZEILE = 'Hinter jedem Beitrag steht ein Mensch';

/** Deckkraft der Aussage und der Fußzeile im Stil „tanne“. */
export const SHAREPIC_TANNE_DECKKRAFT = { aussage: 0.9, leise: 0.85 } as const;
// Das App-Symbol als PNG: Es traegt das Logo auf demselben Gelb wie der Grund. Ein SVG
// ohne eigene Breite und Hoehe (logo-v2.svg) malt Firefox nicht auf ein Canvas.
const LOGO = '/marke/icon-192-v3.png';

/** Die Adresse, wie sie im Bild steht: ohne Schema und ohne www. */
export function kurzeAdresse(link: string): string {
  return link.replace(/^https?:\/\//, '').replace(/^www\./, '');
}

/** Breite eines Textes in der aktuellen Schrift; in Tests ersetzbar. */
export type Messen = (text: string) => number;

/**
 * Bricht Text in Zeilen von höchstens `breite`, an Leerzeichen; Absätze bleiben.
 * Ein Wort, das allein zu breit ist, wird hart geteilt.
 */
export function umbrechen(text: string, breite: number, messen: Messen): string[] {
  const zeilen: string[] = [];
  for (const absatz of text.replace(/\r/g, '').split('\n')) {
    const woerter = absatz.split(/\s+/).filter(Boolean);
    if (!woerter.length) {
      if (zeilen.length) zeilen.push('');
      continue;
    }
    let zeile = '';
    for (const wort of woerter) {
      const versuch = zeile ? `${zeile} ${wort}` : wort;
      if (messen(versuch) <= breite) {
        zeile = versuch;
        continue;
      }
      if (zeile) zeilen.push(zeile);
      zeile = wort;
      // Nach Zeichen, nicht nach UTF-16-Einheiten: Emoji bleiben ganz
      let zeichen = Array.from(zeile);
      while (messen(zeile) > breite && zeichen.length > 1) {
        let n = zeichen.length - 1;
        while (n > 1 && messen(zeichen.slice(0, n).join('')) > breite) n--;
        zeilen.push(zeichen.slice(0, n).join(''));
        zeichen = zeichen.slice(n);
        zeile = zeichen.join('');
      }
    }
    if (zeile) zeilen.push(zeile);
  }
  while (zeilen.length && zeilen[zeilen.length - 1] === '') zeilen.pop();
  return zeilen;
}

/** Kürzt Zeilen auf `max`; die letzte endet dann mit „…“, solange sie passt. */
export function kuerzen(zeilen: string[], max: number, breite: number, messen: Messen): string[] {
  if (zeilen.length <= max) {
    return zeilen;
  }
  const rest = zeilen.slice(0, Math.max(1, max));
  const zeichen = Array.from(rest[rest.length - 1]);
  while (zeichen.length && messen(`${zeichen.join('')}…`) > breite) {
    zeichen.pop();
  }
  rest[rest.length - 1] = `${zeichen.join('').trimEnd()}…`;
  return rest;
}

/** Ein Textblock im Bild: Zeilen in einer Größe. */
export interface Block {
  zeilen: string[];
  groesse: number;
  zeilenhoehe: number;
}

/**
 * Wählt die größte Schrift zwischen `max` und `min`, bei der Titel und Text in die
 * Höhe passen; passt es auch klein nicht, wird der Text gekürzt.
 */
export function kartenText(
  titel: string | null,
  text: string,
  breite: number,
  hoehe: number,
  messenIn: (groesse: number, fett: boolean) => Messen,
  max = 60,
  min = 30,
  zeilenfaktor = 1.3,
  /** Abstand zwischen Titel und Text in Textgrößen. */
  abstand = 1,
): { titel: Block | null; text: Block } {
  for (let groesse = max; groesse >= min; groesse -= 2) {
    const titelBlock = titel ? block(titel, breite, groesse * 1.15, true, messenIn, zeilenfaktor) : null;
    const textBlock = block(text, breite, groesse, false, messenIn, zeilenfaktor);
    if (hoeheVon(titelBlock, textBlock, abstand) <= hoehe) {
      return { titel: titelBlock, text: textBlock };
    }
  }
  const titelBlock = titel ? block(titel, breite, min * 1.15, true, messenIn, zeilenfaktor) : null;
  if (titelBlock) {
    titelBlock.zeilen = kuerzen(titelBlock.zeilen, 3, breite, messenIn(titelBlock.groesse, true));
  }
  const textBlock = block(text, breite, min, false, messenIn, zeilenfaktor);
  const frei = hoehe - (titelBlock ? titelBlock.zeilen.length * titelBlock.zeilenhoehe + Math.round(min * abstand) : 0);
  const passen = Math.max(1, Math.floor(frei / textBlock.zeilenhoehe));
  textBlock.zeilen = kuerzen(textBlock.zeilen, passen, breite, messenIn(min, false));
  return { titel: titelBlock, text: textBlock };
}

function block(
  text: string,
  breite: number,
  groesse: number,
  fett: boolean,
  messenIn: (groesse: number, fett: boolean) => Messen,
  zeilenfaktor: number,
): Block {
  const g = Math.round(groesse);
  return { zeilen: umbrechen(text, breite, messenIn(g, fett)), groesse: g, zeilenhoehe: Math.round(g * zeilenfaktor) };
}

function hoeheVon(titel: Block | null, text: Block, abstand: number): number {
  const titelHoehe = titel ? titel.zeilen.length * titel.zeilenhoehe + Math.round(text.groesse * abstand) : 0;
  return titelHoehe + text.zeilen.length * text.zeilenhoehe;
}

function schrift(groesse: number, fett = false): string {
  return `${groesse}px ${fett ? SCHRIFT_FETT : SCHRIFT}`;
}

function messerFuer(ctx: CanvasRenderingContext2D, font: (groesse: number, fett: boolean) => string = schrift) {
  return (groesse: number, fett: boolean): Messen =>
    (text: string) => {
      ctx.font = font(groesse, fett);
      return ctx.measureText(text).width;
    };
}

/** GrueneType kennt nur einen Schnitt: Titel und Text im Stil „tanne“ messen beide damit. */
function schriftMarke(groesse: number): string {
  return `${groesse}px ${SCHRIFT_MARKE}`;
}

/** Malt ein quadratisches Bild; wirft der Browser (etwa bei einem SVG ohne Groesse), ohne es. */
function sicherMalen(ctx: CanvasRenderingContext2D, bild: CanvasImageSource, x: number, y: number, groesse: number): boolean {
  try {
    ctx.drawImage(bild, x, y, groesse, groesse);
    return true;
  } catch {
    return false;
  }
}

/**
 * So lange darf jeder Schritt (Logo, Motiv, Schriften, PNG erzeugen) höchstens dauern (#819).
 * Normal braucht das ganze Bild unter einer Sekunde; hängt ein Schritt, meldet der Dialog
 * das, statt endlos zu warten.
 */
export const SHAREPIC_ZEITGRENZE_MS = 8000;

/** Ein Schritt brauchte länger als SHAREPIC_ZEITGRENZE_MS. */
export class SharepicZeitueberschreitung extends Error {
  constructor(
    readonly schritt: string,
    ms = SHAREPIC_ZEITGRENZE_MS,
  ) {
    super(`Sharepic: ${schritt} dauerte länger als ${ms} ms`);
    this.name = 'SharepicZeitueberschreitung';
  }
}

/** Wartet auf `versprechen`, höchstens `ms`; danach wirft es SharepicZeitueberschreitung. */
export function mitZeitgrenze<T>(versprechen: Promise<T>, schritt: string, ms = SHAREPIC_ZEITGRENZE_MS): Promise<T> {
  let uhr: ReturnType<typeof setTimeout> | undefined;
  const grenze = new Promise<never>((_, reject) => {
    uhr = setTimeout(() => reject(new SharepicZeitueberschreitung(schritt, ms)), ms);
  });
  return Promise.race([versprechen, grenze]).finally(() => clearTimeout(uhr));
}

/**
 * Lädt, was das Bild von außen braucht. Im Browser `BROWSER_LADER`; Tests setzen einen
 * eigenen ein, damit sie nicht von Netz und Schriftladen abhängen.
 */
export interface SharepicLader {
  /** Ein Bild von der eigenen Adresse; null, wenn es sich nicht laden lässt. */
  bild(src: string): Promise<CanvasImageSource | null>;
  /** Die Schriften des Bildes; ein Fehler ist kein Abbruch. */
  schriften(): Promise<void>;
}

function bildLaden(src: string): Promise<HTMLImageElement | null> {
  return new Promise((resolve) => {
    // Mit Groesse: Firefox malt SVGs ohne eigene Breite und Hoehe sonst nicht
    const bild = new Image(192, 192);
    bild.onload = () => resolve(bild);
    bild.onerror = () => resolve(null);
    bild.src = src;
  });
}

async function schriftenLaden(): Promise<void> {
  const fonts = typeof document !== 'undefined' ? document.fonts : undefined;
  if (!fonts?.load) {
    return;
  }
  // Ohne geladene Schrift malte das Canvas in der Ersatzschrift; ein Fehler ist kein Abbruch.
  await Promise.all(
    [schrift(40), schrift(40, true), `56px ${SCHRIFT_MARKE}`].map((f) => fonts.load(f).catch(() => undefined)),
  );
}

export const BROWSER_LADER: SharepicLader = { bild: bildLaden, schriften: schriftenLaden };

function rundesRechteck(ctx: CanvasRenderingContext2D, x: number, y: number, b: number, h: number, r: number): void {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + b, y, x + b, y + h, r);
  ctx.arcTo(x + b, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + b, y, r);
  ctx.closePath();
}

/** Das Thema als weiße Pille mit Motiv (beide Stile); gibt die Höhe der Pille zurück. */
function themaMalen(
  ctx: CanvasRenderingContext2D,
  name: string,
  motiv: CanvasImageSource | null,
  y: number,
  innen: number,
): number {
  const g = 34;
  const motivGroesse = 48;
  ctx.font = schrift(g, true);
  const textBreite = Math.min(ctx.measureText(name).width, innen - 120);
  const markeBreite = textBreite + 48 + (motiv ? motivGroesse + 14 : 0);
  const markeHoehe = 72;
  ctx.fillStyle = SHAREPIC_FARBEN.karte;
  rundesRechteck(ctx, RAND, y, markeBreite, markeHoehe, markeHoehe / 2);
  ctx.fill();
  let x = RAND + 24;
  if (motiv) {
    if (sicherMalen(ctx, motiv, x, y + (markeHoehe - motivGroesse) / 2, motivGroesse)) {
      x += motivGroesse + 14;
    }
  }
  ctx.fillStyle = SHAREPIC_FARBEN.tanne;
  ctx.textBaseline = 'top';
  ctx.fillText(name, x, y + (markeHoehe - g) / 2 + 2, textBreite);
  return markeHoehe;
}

/**
 * Das Logo (Sprechblase mit Daumen) aus den Pfaden von public/marke/logo-v2.svg, als Path2D
 * statt als Bild: kein Laden, und Firefox malt ein SVG ohne eigene Größe nicht aufs Canvas.
 * Die weiße Kontur hält die tannengrüne Blase auf dem tannengrünen Grund sichtbar.
 */
const LOGO_SICHT = { x: -4.7, y: -0.85, groesse: 66.6 };
const LOGO_BLASE = 'M15 16H37A11 11 0 0 1 48 27V43A11 11 0 0 1 37 54H15A11 11 0 0 1 4 43V27A11 11 0 0 1 15 16Z';
const LOGO_SPITZE = 'M11 51 L8 63 L24 53 Z';
const LOGO_HAND =
  'M12.3125 5.53122C12.3125 2.63122 14.4375 1.94789 15.625 1.96872C18.0375 1.96872 18.7073 3.97771 18.9062 5.04681C19.1536 6.37617 18.9115 9.55588 18.8004 11.0156L18.7973 11.0573C18.956 11.0201 19.1274 10.9999 19.3125 10.9999H23.17C24.73 10.9999 26 12.2699 26 13.8299C26 14.636 25.7414 15.3646 25.2346 15.8807C26.2789 16.3414 27 17.3084 27 18.4237C27 19.4466 26.5373 20.3448 25.6357 20.8421C26.4591 21.353 27 22.2078 27 23.1737C27 24.2814 26.4574 25.2429 25.4024 25.7073C25.7767 26.0933 26 26.6677 26 27.5015C26 28.8805 25.0312 30.0031 23.17 30.0031H19.3125C19.2671 30.0031 19.2224 30.0021 19.1783 29.9999H16.0469C5.60938 30.1718 5 23.4062 5 20.6562C5 15.5001 7.29793 13.9674 9.34062 12.605C10.3064 11.9608 11.215 11.3547 11.7969 10.4218C12.285 9.63906 12.3125 8.92181 12.3125 5.53122Z';
const LOGO_SCHATTEN =
  'M19 11C17.9792 11.0312 15 11.5937 15 13.9687C15 15.2188 15.4688 15.9219 16.0313 16.3125C15.4688 16.5625 14.9688 17.4906 14.9688 18.6406C14.9688 19.9219 16.0313 20.8594 16.0313 20.8594C16.0313 20.8594 14.9688 21.8906 14.9688 23.125C14.9688 24.057 15.3774 24.7446 16.0313 25.2133C15.6771 25.413 14.9688 26.1062 14.9688 27.2812C14.9688 28.6824 16.277 29.856 18.8392 29.9611C17.5908 29.73 16.9844 28.5862 16.9844 27.5016C16.9844 27.1431 17.1185 26.5675 17.4514 26.0588H23C23.2761 26.0588 23.5 25.8349 23.5 25.5588C23.5 25.2826 23.2761 25.0588 23 25.0588H17.5889C17.1838 24.5287 16.9844 23.8413 16.9844 23.1738C16.9844 22.7584 17.1407 22.0855 17.5304 21.5H23C23.2761 21.5 23.5 21.2761 23.5 21C23.5 20.7239 23.2761 20.5 23 20.5H17.7507C17.2368 19.9509 16.9844 19.1748 16.9844 18.4238C16.9844 18.0665 17.1 17.5188 17.3803 17H23C23.2761 17 23.5 16.7761 23.5 16.5C23.5 16.2239 23.2761 16 23 16H17.8268C17.2634 15.4035 16.9844 14.5164 16.9844 13.83C16.9844 13.02 17.4266 11.2303 19.0002 11.0202L19 11Z';

function logoMalen(ctx: CanvasRenderingContext2D, x: number, y: number, groesse: number): void {
  const blase = new Path2D(LOGO_BLASE);
  const spitze = new Path2D(LOGO_SPITZE);
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(groesse / LOGO_SICHT.groesse, groesse / LOGO_SICHT.groesse);
  ctx.translate(-LOGO_SICHT.x, -LOGO_SICHT.y);
  ctx.lineJoin = 'round';
  // Kontur: weiß gefüllt und weiß umrandet
  ctx.fillStyle = '#ffffff';
  ctx.strokeStyle = '#ffffff';
  ctx.lineWidth = 5;
  for (const form of [blase, spitze]) {
    ctx.fill(form);
    ctx.stroke(form);
  }
  ctx.fillStyle = SHAREPIC_TANNE_FARBEN.grund;
  ctx.fill(blase);
  ctx.fill(spitze);
  // Hand: translate(36 24) scale(1.6) translate(-16 -16)
  ctx.translate(36, 24);
  ctx.scale(1.6, 1.6);
  ctx.translate(-16, -16);
  const hand = new Path2D(LOGO_HAND);
  ctx.strokeStyle = SHAREPIC_TANNE_FARBEN.grund;
  ctx.lineWidth = 2.6;
  ctx.stroke(hand);
  ctx.fillStyle = '#ffffff';
  ctx.fill(hand);
  ctx.fillStyle = 'rgba(0, 0, 0, 0.22)';
  ctx.fill(new Path2D(LOGO_SCHATTEN));
  ctx.restore();
}

/**
 * Malt das Bild auf ein neues Canvas; Logo (nur Stil „karte“), Motiv und Schriften werden
 * vorher geladen, jedes höchstens SHAREPIC_ZEITGRENZE_MS lang.
 */
export async function sharepicMalen(
  daten: SharepicDaten,
  format: SharepicFormat,
  lader: SharepicLader = BROWSER_LADER,
  zeitgrenzeMs = SHAREPIC_ZEITGRENZE_MS,
  stil: SharepicStil = 'karte',
): Promise<HTMLCanvasElement> {
  const { breite, hoehe } = SHAREPIC_MASSE[format];
  const canvas = document.createElement('canvas');
  canvas.width = breite;
  canvas.height = hoehe;
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new Error('Canvas nicht verfügbar');
  }
  const motivSrc = motivAdresse(daten.thema?.motiv);
  const [logo, motiv] = await Promise.all([
    // Tanne malt das Logo aus Pfaden, ohne Laden
    stil === 'karte' ? mitZeitgrenze(lader.bild(LOGO), 'Logo laden', zeitgrenzeMs) : Promise.resolve(null),
    motivSrc ? mitZeitgrenze(lader.bild(motivSrc), 'Motiv laden', zeitgrenzeMs) : Promise.resolve(null),
    mitZeitgrenze(lader.schriften(), 'Schriften laden', zeitgrenzeMs),
  ]);
  if (stil === 'tanne') {
    tanneMalen(ctx, daten, format, motiv);
  } else {
    karteMalen(ctx, daten, format, logo, motiv);
  }
  return canvas;
}

function karteMalen(
  ctx: CanvasRenderingContext2D,
  daten: SharepicDaten,
  format: SharepicFormat,
  logo: CanvasImageSource | null,
  motiv: CanvasImageSource | null,
): void {
  const { breite, hoehe } = SHAREPIC_MASSE[format];
  const messenIn = messerFuer(ctx);
  const innen = breite - 2 * RAND;
  const story = format === 'story';

  ctx.fillStyle = SHAREPIC_FARBEN.grund;
  ctx.fillRect(0, 0, breite, hoehe);
  ctx.textBaseline = 'top';

  let y = story ? RAND * 2 : RAND;

  // Thema als Marke mit Motiv
  if (daten.thema) {
    y += themaMalen(ctx, daten.thema.name, motiv, y, innen) + 32;
  }

  // „Antwort auf“ mit der Aussage
  if (daten.aussage) {
    const g = story ? 40 : 34;
    ctx.font = schrift(g, true);
    ctx.fillStyle = SHAREPIC_FARBEN.tanne;
    ctx.fillText('Antwort auf:', RAND, y);
    y += Math.round(g * 1.35);
    const zeilen = kuerzen(umbrechen(`„${daten.aussage}“`, innen, messenIn(g, false)), story ? 4 : 2, innen, messenIn(g, false));
    ctx.font = schrift(g);
    for (const zeile of zeilen) {
      ctx.fillText(zeile, RAND, y);
      y += Math.round(g * 1.3);
    }
    y += 28;
  }

  // Fuss: Logo, Marke, Adresse
  const fussHoehe = 120;
  const fussY = hoehe - (story ? RAND * 2 : RAND) - fussHoehe;
  const logoGroesse = 104;
  const mitLogo = !!logo && sicherMalen(ctx, logo, RAND, fussY + (fussHoehe - logoGroesse) / 2, logoGroesse);
  const markeX = RAND + (mitLogo ? logoGroesse + 20 : 0);
  ctx.fillStyle = SHAREPIC_FARBEN.tanne;
  ctx.font = `56px ${SCHRIFT_MARKE}`;
  ctx.fillText('Gut gesagt', markeX, fussY + 8);
  let adresseGroesse = 30;
  const adresse = kurzeAdresse(daten.link);
  const adresseBreite = breite - RAND - markeX;
  while (adresseGroesse > 18 && messenIn(adresseGroesse, false)(adresse) > adresseBreite) {
    adresseGroesse -= 2;
  }
  ctx.font = schrift(adresseGroesse);
  ctx.fillText(adresse, markeX, fussY + 76, adresseBreite);

  // Die Karte mit Titel und Text dazwischen
  const karteY = y;
  const karteHoehe = fussY - 40 - karteY;
  const textBreite = innen - 2 * KARTE_INNEN;
  const inhalt = kartenText(
    daten.titel?.trim() || null,
    daten.text.trim(),
    textBreite,
    karteHoehe - 2 * KARTE_INNEN,
    messenIn,
    story ? 80 : 56,
    story ? 36 : 28,
  );
  const inhaltHoehe =
    (inhalt.titel ? inhalt.titel.zeilen.length * inhalt.titel.zeilenhoehe + inhalt.text.groesse : 0) +
    inhalt.text.zeilen.length * inhalt.text.zeilenhoehe;
  // Kurze Texte: die Karte so hoch wie ihr Inhalt, mittig im freien Raum
  const hoeheKarte = Math.min(karteHoehe, inhaltHoehe + 2 * KARTE_INNEN);
  const yKarte = karteY + Math.max(0, (karteHoehe - hoeheKarte) / 2);
  ctx.fillStyle = SHAREPIC_FARBEN.karte;
  rundesRechteck(ctx, RAND, yKarte, innen, hoeheKarte, KARTE_RADIUS);
  ctx.fill();

  let ty = yKarte + KARTE_INNEN;
  ctx.fillStyle = SHAREPIC_FARBEN.text;
  if (inhalt.titel) {
    ctx.font = schrift(inhalt.titel.groesse, true);
    for (const zeile of inhalt.titel.zeilen) {
      ctx.fillText(zeile, RAND + KARTE_INNEN, ty);
      ty += inhalt.titel.zeilenhoehe;
    }
    ty += inhalt.text.groesse;
  }
  ctx.font = schrift(inhalt.text.groesse);
  for (const zeile of inhalt.text.zeilen) {
    ctx.fillText(zeile, RAND + KARTE_INNEN, ty);
    ty += inhalt.text.zeilenhoehe;
  }
}

/** Abstand zwischen Titel und Text im Stil „tanne“, in Textgrößen (der Titel ist dort farbig abgesetzt). */
const TANNE_ABSTAND = 0.5;

/** Stil „tanne“: Tannengrün wie das Werbematerial (Stand-Sharepic), ohne weiße Karte. */
function tanneMalen(
  ctx: CanvasRenderingContext2D,
  daten: SharepicDaten,
  format: SharepicFormat,
  motiv: CanvasImageSource | null,
): void {
  const { breite, hoehe } = SHAREPIC_MASSE[format];
  const farben = SHAREPIC_TANNE_FARBEN;
  const messenIn = messerFuer(ctx);
  const messenMarke = messerFuer(ctx, schriftMarke);
  const innen = breite - 2 * RAND;
  const story = format === 'story';
  const rand = story ? RAND * 2 : RAND;

  ctx.fillStyle = farben.grund;
  ctx.fillRect(0, 0, breite, hoehe);

  // Kopf: Logo und „Gut gesagt!“
  let y = rand - 8;
  const logoGroesse = story ? 128 : 110;
  logoMalen(ctx, RAND, y, logoGroesse);
  ctx.fillStyle = farben.text;
  ctx.font = schriftMarke(story ? 76 : 64);
  ctx.textBaseline = 'middle';
  ctx.fillText('Gut gesagt!', RAND + logoGroesse + 22, y + logoGroesse / 2 + 4);
  ctx.textBaseline = 'top';
  y += logoGroesse + (story ? 56 : 40);

  // Thema als Marke mit Motiv
  if (daten.thema) {
    y += themaMalen(ctx, daten.thema.name, motiv, y, innen) + 28;
  }

  // Gelbes Band „Antwort auf:“ mit der Aussage darunter
  if (daten.aussage) {
    const bandG = story ? 50 : 44;
    const bandHoehe = Math.round(bandG * 1.7);
    const schraege = Math.round(bandHoehe / 3);
    ctx.font = schriftMarke(bandG);
    const bandBreite = ctx.measureText('Antwort auf:').width + 48 + schraege;
    ctx.fillStyle = farben.band;
    ctx.beginPath();
    ctx.moveTo(RAND, y);
    ctx.lineTo(RAND + bandBreite, y);
    ctx.lineTo(RAND + bandBreite - schraege, y + bandHoehe);
    ctx.lineTo(RAND, y + bandHoehe);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = farben.grund;
    ctx.textBaseline = 'middle';
    ctx.fillText('Antwort auf:', RAND + 24, y + bandHoehe / 2 + 2);
    ctx.textBaseline = 'top';
    y += bandHoehe + 24;

    const g = story ? 40 : 36;
    const zeilen = kuerzen(umbrechen(`„${daten.aussage}“`, innen, messenIn(g, false)), story ? 4 : 2, innen, messenIn(g, false));
    ctx.font = schrift(g);
    ctx.fillStyle = farben.text;
    ctx.globalAlpha = SHAREPIC_TANNE_DECKKRAFT.aussage;
    for (const zeile of zeilen) {
      ctx.fillText(zeile, RAND, y);
      y += Math.round(g * 1.3);
    }
    ctx.globalAlpha = 1;
    y += 16;
  }

  // Fuß: gelber Strich, Adresse, SHAREPIC_TANNE_FUSSZEILE
  const fussHoehe = 104;
  const fussY = hoehe - rand - fussHoehe;
  ctx.fillStyle = farben.band;
  ctx.fillRect(RAND, fussY, 90, 6);
  ctx.fillStyle = farben.text;
  let adresseGroesse = 34;
  const adresse = kurzeAdresse(daten.link);
  while (adresseGroesse > 18 && messenIn(adresseGroesse, true)(adresse) > innen) {
    adresseGroesse -= 2;
  }
  ctx.font = schrift(adresseGroesse, true);
  ctx.fillText(adresse, RAND, fussY + 26, innen);
  ctx.font = schrift(26);
  ctx.globalAlpha = SHAREPIC_TANNE_DECKKRAFT.leise;
  ctx.fillText(SHAREPIC_TANNE_FUSSZEILE, RAND, fussY + 72, innen);
  ctx.globalAlpha = 1;

  // Titel und Text dazwischen, größte passende Schrift
  const oben = y + 24;
  const frei = fussY - 48 - oben;
  const inhalt = kartenText(
    daten.titel?.trim() || null,
    daten.text.trim(),
    innen,
    frei,
    (groesse) => messenMarke(groesse, false),
    story ? 120 : 96,
    story ? 40 : 32,
    1.18,
    TANNE_ABSTAND,
  );
  const inhaltHoehe =
    (inhalt.titel ? inhalt.titel.zeilen.length * inhalt.titel.zeilenhoehe + Math.round(inhalt.text.groesse * TANNE_ABSTAND) : 0) +
    inhalt.text.zeilen.length * inhalt.text.zeilenhoehe;
  // Kurze Texte stehen im oberen Drittel des freien Raums, nicht unten am Fuß
  let ty = oben + Math.max(0, (frei - inhaltHoehe) / 3);
  if (inhalt.titel) {
    ctx.fillStyle = farben.band;
    ctx.font = schriftMarke(inhalt.titel.groesse);
    for (const zeile of inhalt.titel.zeilen) {
      ctx.fillText(zeile, RAND, ty);
      ty += inhalt.titel.zeilenhoehe;
    }
    ty += Math.round(inhalt.text.groesse * TANNE_ABSTAND);
  }
  ctx.fillStyle = farben.text;
  ctx.font = schriftMarke(inhalt.text.groesse);
  for (const zeile of inhalt.text.zeilen) {
    ctx.fillText(zeile, RAND, ty);
    ty += inhalt.text.zeilenhoehe;
  }
}

/**
 * Motive liegen relativ unter public/ („themen/klima.svg“); im Bild von der Wurzel.
 * Fremde Adressen malt das Bild nicht (keine fremden Bilder, und sie sperrten das Canvas).
 */
export function motivAdresse(motiv: string | undefined): string | null {
  // Nur einfache Pfade unter public/: kein Schema, kein // oder \, keine Punkte-Ordner
  if (!motiv || !/^\/?(?:[a-z0-9_-]+\/)*[a-z0-9_-]+\.(?:svg|png)$/i.test(motiv)) {
    return null;
  }
  return motiv.startsWith('/') ? motiv : `/${motiv}`;
}

/**
 * Das Bild als PNG-Datei zum Teilen oder Herunterladen. `zeitgrenzeMs` gilt je Schritt; Tests
 * setzen sie unter ihr eigenes Timeout, damit ein Hänger den Schritt nennt.
 */
export async function sharepicDatei(
  daten: SharepicDaten,
  format: SharepicFormat,
  lader: SharepicLader = BROWSER_LADER,
  zeitgrenzeMs = SHAREPIC_ZEITGRENZE_MS,
  stil: SharepicStil = 'karte',
): Promise<File> {
  const canvas = await sharepicMalen(daten, format, lader, zeitgrenzeMs, stil);
  const blob = await mitZeitgrenze(
    new Promise<Blob>((resolve, reject) =>
      canvas.toBlob((b) => (b ? resolve(b) : reject(new Error('Bild nicht erzeugt'))), 'image/png'),
    ),
    'PNG erzeugen',
    zeitgrenzeMs,
  );
  return new File([blob], sharepicDateiname(format, stil), { type: 'image/png' });
}

/** Dateiname des Bildes: gut-gesagt-quadrat.png, im Stil „tanne“ gut-gesagt-tanne-quadrat.png. */
export function sharepicDateiname(format: SharepicFormat, stil: SharepicStil = 'karte'): string {
  return stil === 'karte' ? `gut-gesagt-${format}.png` : `gut-gesagt-${stil}-${format}.png`;
}
