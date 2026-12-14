import { KartenDaten } from './karten-daten';

/** Nur Kommentar und Hintergrundinfo tragen Herkunftsangaben; Karte und Kopieren fragen beide hier. */
export function tragtHerkunftsangaben(typ: string | null): boolean {
  return typ === 'commentary' || typ === 'generictext';
}

/**
 * Die Zeile unter dem kopierten Antworttext (Maintainer 14.12.2026: „Quelle als Link drunter“):
 * „Quelle: <Link>“ mit dem ersten Link der Herkunft, beim Post sein Link. Ohne Link leer, dann
 * kopiert „Kopieren“ nur den Text. Gemeint ist die eigentliche Herkunft, nie ein Link auf Gut
 * gesagt. Im kopierten Text steht „Quelle“, weil er draußen gelesen wird; in der Oberfläche
 * bleibt es „Herkunft“ (GLOSSARY.md). Weitere Herkünfte stehen auf der Karte.
 */
export function quelleZeile(daten: KartenDaten): string {
  const link = ersterLink(daten);
  return link ? `Quelle: ${link}` : '';
}

/** Der Antworttext mit der Quelle darunter; ohne Link nur der Text. */
export function mitQuelle(text: string, daten: KartenDaten): string {
  const zeile = quelleZeile(daten);
  return zeile && text ? `${text}\n\n${zeile}` : text;
}

function ersterLink(daten: KartenDaten): string {
  if (daten.typ === 'post') {
    return nichtLeer([daten.extra?.postUrl])[0] ?? '';
  }
  if (!tragtHerkunftsangaben(daten.typ)) {
    return '';
  }
  return nichtLeer(daten.quellen.map((angabe) => angabe.url))[0] ?? '';
}

function nichtLeer(werte: (string | undefined)[]): string[] {
  return werte.map((wert) => wert?.trim() ?? '').filter(Boolean);
}

/**
 * Die Domain einer Herkunftsadresse fuer die Karte ("lfu.bayern.de" statt der ganzen
 * Adresse, #640, R47), ohne "www.". Laesst sich die Adresse nicht lesen, bleibt sie, wie sie ist.
 */
export function herkunftDomain(url: string): string {
  try {
    const host = new URL(url).hostname;
    return host ? host.replace(/^www\./i, '') : url;
  } catch {
    return url;
  }
}
