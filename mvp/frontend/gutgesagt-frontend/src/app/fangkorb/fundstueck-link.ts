import { domainAus, hinweisTitel } from '../beitragskarte/karten-daten';
import { Einwurf } from '../services/einwurf.service';
import { trackingParameterEntfernen } from '../shared/url-bereinigen';

/**
 * Was die Karte im Stapel von einem Fundstück zeigt: den eigenen Text und den Link getrennt,
 * damit nie eine nackte Adresse als Zitat dasteht (Maintainer 16.12.2026). Nur die Logik; es
 * wird nichts bei der verlinkten Seite abgerufen, alles steht schon in der Adresse.
 */

/** Ein Stück des Textes; mit `href` eine Adresse, von der nur der Hostname dasteht. */
export interface Textteil {
  text: string;
  href?: string;
}

export interface FundstueckLink {
  href: string;
  /** Kein Link zum Original, nur das abgelegte Bild. */
  bild: boolean;
}

export interface FundstueckAnzeige {
  /** Der eigene Text in Stücken; leer, wenn nur ein Link (oder Bild) abgelegt wurde. */
  text: Textteil[];
  link: FundstueckLink | null;
}

/** Auch `www.…` ohne Protokoll: So tippen Menschen Adressen ab. */
const ADRESSE = /(?:https?:\/\/|\bwww\.)[^\s<>"„“”«»]+/gi;
const NUR_SATZZEICHEN = /^[\s\p{P}]*$/u;

export function fundstueckAnzeige(einwurf: Pick<Einwurf, 'content' | 'url' | 'image_url'>): FundstueckAnzeige {
  const teile = textteile(hinweisTitel(einwurf.content) ?? '');
  // Das Bild geht vor einer Adresse im Text: Die bleibt dort anklickbar, das Bild waere sonst weg
  const ziel = link(einwurf.url) ?? link(einwurf.image_url, true) ?? link(teile.find((teil) => teil.href)?.href);
  return { text: ziel ? ohneLinkAmRand(teile, ziel.href) : teile, link: ziel };
}

function link(adresse: string | null | undefined, bild = false): FundstueckLink | null {
  const href = adresse?.trim();
  // Nur Webadressen: alles andere (javascript:, data:, mailto:) ergäbe ein totes oder unsicheres Ziel
  return href && /^https?:\/\//i.test(href) ? { href, bild } : null;
}

/** Zerlegt den Text an seinen Adressen; unlesbare bleiben Text. */
function textteile(text: string): Textteil[] {
  const teile: Textteil[] = [];
  let bis = 0;
  for (const treffer of text.matchAll(ADRESSE)) {
    const adresse = ohneSatzende(treffer[0]);
    const href = /^https?:/i.test(adresse) ? adresse : `https://${adresse}`;
    const host = domainAus(href);
    if (!host) {
      continue;
    }
    teile.push({ text: text.slice(bis, treffer.index) }, { text: host, href });
    bis = treffer.index + adresse.length;
  }
  teile.push({ text: text.slice(bis) });
  return raenderGlatt(teile);
}

/** Satzzeichen am Ende gehören zum Satz; eine Klammer nur, wenn sie in der Adresse nicht aufgeht. */
function ohneSatzende(adresse: string): string {
  let kurz = adresse;
  while (/[.,;:!?'’…*\])]$/.test(kurz) && !(kurz.endsWith(')') && kurz.includes('('))) {
    kurz = kurz.slice(0, -1);
  }
  return kurz;
}

/**
 * Die Adresse der Link-Zeile fällt am Anfang und Ende des Textes weg, sie steht ja schon darunter.
 * Mitten im Satz bleibt ihr Hostname, sonst fehlte ein Wort; andere Adressen bleiben überall.
 */
function ohneLinkAmRand(teile: Textteil[], href: string): Textteil[] {
  const rest = [...teile];
  const ziel = vergleichbar(href);
  const amRand = (reihe: Textteil[]): number => {
    const stelle = reihe.findIndex((teil) => teil.href || !NUR_SATZZEICHEN.test(teil.text));
    const teil = reihe[stelle];
    return teil?.href && vergleichbar(teil.href) === ziel ? stelle : -1;
  };
  let weg: number;
  while ((weg = amRand(rest)) >= 0) {
    rest.splice(0, weg + 1);
    if (rest.length) rest[0] = { ...rest[0], text: rest[0].href ? rest[0].text : rest[0].text.replace(/^[\s:;,.)\]–-]+/, '') };
  }
  while ((weg = amRand([...rest].reverse())) >= 0) {
    rest.splice(rest.length - 1 - weg);
    const letzter = rest.length - 1;
    if (letzter >= 0 && !rest[letzter].href) rest[letzter] = { text: rest[letzter].text.replace(/[\s:([„"–-]+$/, '') };
  }
  const glatt = raenderGlatt(rest);
  return glatt.every((teil) => !teil.href && NUR_SATZZEICHEN.test(teil.text)) && teile.some((teil) => teil.href) ? [] : glatt;
}

function raenderGlatt(teile: Textteil[]): Textteil[] {
  const letzter = teile.length - 1;
  return teile
    .map((teil, i) => {
      let text = teil.text;
      if (i === 0) text = text.trimStart();
      if (i === letzter) text = text.trimEnd();
      return { ...teil, text };
    })
    .filter((teil) => teil.text !== '');
}

/** Dieselbe Seite trotz Tracking-Anhang, `www.`, http/https oder Schrägstrich am Ende. */
function vergleichbar(adresse: string): string {
  return trackingParameterEntfernen(adresse)
    .replace(/^https?:\/\/(www\.)?/i, '')
    .replace(/\/$/, '');
}
