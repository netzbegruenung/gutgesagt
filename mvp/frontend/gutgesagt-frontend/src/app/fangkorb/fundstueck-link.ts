import { domainAus } from '../beitragskarte/karten-daten';
import { Einwurf } from '../services/einwurf.service';
import { plattformAusUrl, plattformName } from '../shared/plattform';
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
  /** `bild`: kein Link zum Original, nur das abgelegte Bild. */
  ziel: 'original' | 'bild';
  /** Ausgeschrieben: „Beitrag auf Instagram“, „Seite im Web“, „Bild“. */
  titel: string;
  /** Für schmale Karten in zwei Zeilen: „Instagram“ und „Beitrag“, „Web“ und „Seite“. Ein Bild hat keinen Namen. */
  name: string | null;
  art: string;
  /** Ohne „www.“; null bei einer unlesbaren Adresse. */
  host: string | null;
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
  const teile = textteile(einwurf.content ?? '');
  // Das Bild geht vor einer Adresse im Text: Die bleibt dort anklickbar, das Bild waere sonst weg
  const link = original(einwurf.url) ?? bild(einwurf.image_url) ?? original(teile.find((teil) => teil.href)?.href);
  return { text: link ? ohneLinkAmRand(teile, link.href) : teile, link };
}

/** Was Screenreader nach „Ansehen“ hören: wohin der Link führt und dass ein neuer Tab aufgeht. */
export function linkZusatz(link: FundstueckLink): string {
  const ziel = [link.ziel === 'bild' ? null : link.titel, link.host].filter((teil) => !!teil).join(', ');
  return `${ziel ? `: ${ziel}` : ''} (öffnet einen neuen Tab)`;
}

function original(adresse: string | null | undefined): FundstueckLink | null {
  const href = adresse?.trim();
  const plattform = plattformAusUrl(href);
  if (!href || !plattform) {
    return null;
  }
  const name = plattformName(plattform);
  const web = plattform === 'web';
  return {
    href,
    ziel: 'original',
    titel: web ? 'Seite im Web' : `Beitrag auf ${name}`,
    name,
    art: web ? 'Seite' : 'Beitrag',
    host: domainAus(href),
  };
}

function bild(adresse: string | null | undefined): FundstueckLink | null {
  const href = adresse?.trim();
  return href ? { href, ziel: 'bild', titel: 'Bild', name: null, art: 'Bild', host: domainAus(href) } : null;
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
    if (rest.length) rest[0] = { ...rest[0], text: rest[0].href ? rest[0].text : rest[0].text.replace(/^[\s:;,.)\]]+/, '') };
  }
  while ((weg = amRand([...rest].reverse())) >= 0) {
    rest.splice(rest.length - 1 - weg);
    const letzter = rest.length - 1;
    if (letzter >= 0 && !rest[letzter].href) rest[letzter] = { text: rest[letzter].text.replace(/[\s([„"]+$/, '') };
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
