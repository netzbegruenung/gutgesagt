/**
 * Rechnung des Admin-Dashboards der Bilanz: aus den Antworten der Endpunkte die Kopfzahl,
 * den Vergleich mit dem Zeitraum davor und je Bereich einen nüchternen Satz. Ohne Angular,
 * damit die Specs die Regeln direkt prüfen. Feste Ziele gibt es bewusst nicht (#417).
 */
import { BilanzTag, BilanzWoche, GepostetWoche, HaeppchenWiederkehrResponse, Teamlink } from '../../services/dtos/metricsDtos';

export function median(werte: number[]): number | null {
  if (!werte.length) return null;
  const s = [...werte].sort((a, b) => a - b);
  const mitte = Math.floor(s.length / 2);
  return s.length % 2 ? s[mitte] : (s[mitte - 1] + s[mitte]) / 2;
}

export function mittel(werte: number[]): number | null {
  return werte.length ? werte.reduce((a, b) => a + b, 0) / werte.length : null;
}

export function zahl(wert: number | null | undefined, stellen = 1): string {
  return wert === null || wert === undefined ? '–' : wert.toLocaleString('de-DE', { maximumFractionDigits: stellen });
}

/** „05.12.“ aus JJJJ-MM-TT, als UTC gelesen. */
export function tagKurz(iso: string): string {
  return new Date(`${iso}T00:00:00Z`).toLocaleDateString('de-DE', { day: '2-digit', month: '2-digit', timeZone: 'UTC' });
}

export type Richtung = 'steigt' | 'faellt' | 'gleich' | 'neu';

export interface Vergleich {
  richtung: Richtung;
  /** Pfeil als Zeichen: Bedeutung nie nur über Farbe. */
  zeichen: '▲' | '▼' | '=';
  text: string;
}

/**
 * Jetzt gegen davor: ab dem Doppelten als Faktor („2,4×“), sonst in Prozent. Ohne Wert
 * davor heißt es „neu“. ``einheit`` „pp“ vergleicht Anteile in Prozentpunkten.
 */
export function vergleich(jetzt: number | null, davor: number | null, einheit: '%' | 'pp' = '%'): Vergleich | null {
  if (jetzt === null || davor === null) return null;
  if (einheit === 'pp') {
    const d = Math.round((jetzt - davor) * 10) / 10;
    if (d === 0) return { richtung: 'gleich', zeichen: '=', text: 'gleich' };
    return d > 0
      ? { richtung: 'steigt', zeichen: '▲', text: `+${zahl(d)} Punkte` }
      : { richtung: 'faellt', zeichen: '▼', text: `${zahl(d)} Punkte`.replace('-', '−') };
  }
  if (davor === 0) {
    return jetzt === 0 ? { richtung: 'gleich', zeichen: '=', text: 'gleich' } : { richtung: 'neu', zeichen: '▲', text: 'neu' };
  }
  const faktor = jetzt / davor;
  if (faktor >= 2) return { richtung: 'steigt', zeichen: '▲', text: `${zahl(faktor)}×` };
  const prozent = Math.round((faktor - 1) * 100);
  if (prozent === 0) return { richtung: 'gleich', zeichen: '=', text: 'gleich' };
  return prozent > 0
    ? { richtung: 'steigt', zeichen: '▲', text: `+${prozent} %` }
    : { richtung: 'faellt', zeichen: '▼', text: `−${-prozent} %` };
}

// ---------------------------------------------------------------- 1 Wer kommt noch?

export interface TagesBalken {
  tag: string;
  personen: number;
  laeuft: boolean;
}

export interface PersonenBlick {
  balken: TagesBalken[];
  median: number | null;
  mittel: number | null;
  medianDavor: number | null;
  vergleich: Vergleich | null;
  hoechster: TagesBalken | null;
  heute: TagesBalken | null;
  satz: string;
}

/**
 * ``taeglich`` kommt heute zuerst und umfasst zwei gleich lange Zeiträume (2 × ``tage``).
 * Kopfzahl ist der Median der abgeschlossenen Tage, damit ein Anlass-Tag sie nicht verzerrt;
 * verglichen wird mit dem Median der ``tage`` Tage davor. Heute läuft noch und zählt nicht mit.
 */
export function personenBlick(taeglich: BilanzTag[], tage: number): PersonenBlick {
  const zeitraum = taeglich.slice(0, tage);
  const davor = taeglich.slice(tage, 2 * tage);
  const balken = [...zeitraum].reverse().map((t) => ({ tag: t.tag, personen: t.personen, laeuft: t.unvollstaendig }));
  const fertig = balken.filter((b) => !b.laeuft);
  const m = median(fertig.map((b) => b.personen));
  // Ein Zeitraum davor, der nicht ganz geliefert wurde, verfälscht den Vergleich: dann keiner.
  const mDavor = davor.length === tage ? median(davor.filter((t) => !t.unvollstaendig).map((t) => t.personen)) : null;
  const hoechster = fertig.reduce<TagesBalken | null>((h, b) => (!h || b.personen > h.personen ? b : h), null);
  const v = vergleich(m, mDavor);
  const teile: string[] = [];
  if (m !== null) {
    teile.push(`An einem typischen Tag suchen ${zahl(m)} Personen`);
    if (v && mDavor !== null) teile[0] += ` (${tage} Tage davor: ${zahl(mDavor)})`;
    teile[0] += '.';
  }
  if (hoechster && m !== null && hoechster.personen >= 2 * Math.max(m, 1)) {
    teile.push(`Ausreißer am ${tagKurz(hoechster.tag)} mit ${hoechster.personen}.`);
  }
  return {
    balken,
    median: m,
    mittel: mittel(fertig.map((b) => b.personen)),
    medianDavor: mDavor,
    vergleich: v,
    hoechster,
    heute: balken.find((b) => b.laeuft) ?? null,
    satz: teile.join(' ') || 'Noch keine abgeschlossenen Tage im Zeitraum.',
  };
}

// ---------------------------------------------------------------- 2 Wo bricht der Weg ab?

export interface Stufe {
  name: string;
  wert: number | null;
  /** Anteil an der Stufe davor in Prozent; bei der ersten Stufe null. */
  anteil: number | null;
  groessterAbbruch: boolean;
}

export interface Trichter {
  stufen: Stufe[];
  satz: string;
}

/**
 * Suchen → mit Treffer → kopiert/geteilt (Nutzungen) → „Ja, gepostet“ (Personen mit Konto
 * plus Meldungen ohne Konto). Ein eigenes „öffentlich gekontert“ gibt es nicht: Das ist die
 * Meldung „Ja, gepostet“ (Nordstern), und die Summen je Beitrag tragen keine Woche.
 */
export function trichter(woche: BilanzWoche, gepostet: GepostetWoche | undefined): Trichter {
  const mitTreffer =
    woche.anteil_ohne_treffer === null ? null : Math.round(woche.suchen * (1 - woche.anteil_ohne_treffer / 100));
  const gepostetSumme = gepostet ? gepostet.personen + (gepostet.meldungen_ohne_konto ?? 0) : null;
  const werte: [string, number | null][] = [
    ['Suchen', woche.suchen],
    ['mit Treffer', mitTreffer],
    ['kopiert/geteilt', woche.nutzungen],
    ['„Ja, gepostet“', gepostetSumme],
  ];
  const stufen: Stufe[] = werte.map(([name, wert], i) => {
    const vorher = i > 0 ? werte[i - 1][1] : null;
    const anteil = i > 0 && wert !== null && vorher ? Math.round((wert / vorher) * 1000) / 10 : null;
    return { name, wert, anteil, groessterAbbruch: false };
  });
  const kandidaten = stufen.filter((s) => s.anteil !== null);
  const tiefste = kandidaten.reduce<Stufe | null>((t, s) => (!t || (s.anteil as number) < (t.anteil as number) ? s : t), null);
  if (tiefste && (tiefste.anteil as number) < 100) tiefste.groessterAbbruch = true;
  let satz = 'Zu wenig Daten für einen Vergleich der Stufen.';
  if (tiefste?.groessterAbbruch) {
    const i = stufen.indexOf(tiefste);
    satz = `Größter Abbruch: von „${stufen[i - 1].name}“ zu „${tiefste.name}“, nur ${zahl(tiefste.anteil)} % gehen weiter.`;
  }
  return { stufen, satz };
}

// ---------------------------------------------------------------- 3 Was bringt welcher Link?

export function linkSatz(links: Teamlink[]): string {
  const teams = links.filter((l) => l.aktiv && l.eintritte);
  if (!links.length) return 'Noch keine Einladung angelegt.';
  if (!teams.length) return 'Kein aktiver Teamlink im Zeitraum.';
  const summe = (l: Teamlink) => (l.eintritte ?? []).reduce((a, b) => a + b, 0);
  const sortiert = [...teams].sort((a, b) => summe(b) - summe(a));
  const ohne = sortiert.filter((l) => summe(l) === 0).map((l) => l.name);
  const teile: string[] = [];
  if (summe(sortiert[0]) > 0) teile.push(`Die meisten Eintritte im Zeitraum: ${sortiert[0].name} (${summe(sortiert[0])}).`);
  if (ohne.length) teile.push(`Ohne Eintritt im Zeitraum: ${ohne.slice(0, 3).join(', ')}${ohne.length > 3 ? ` und ${ohne.length - 3} weitere` : ''}.`);
  return teile.join(' ') || 'Keine Eintritte im Zeitraum.';
}

// ---------------------------------------------------------------- 4 Kommen Leute wieder?

export function wiederkehrSatz(daten: HaeppchenWiederkehrResponse): string {
  const unmessbar = 'Ob Suchende wiederkommen, ist nicht messbar: Ihr Pseudonym gilt nur einen Tag.';
  return `${daten.mehrfach} ${daten.mehrfach === 1 ? 'Person hat' : 'Personen haben'} in mindestens zwei der letzten ${daten.wochen} Wochen geübt. ${unmessbar}`;
}

// ---------------------------------------------------------------- 5 Was fehlt?

export function fehltSatz(anteil: number | null, v: Vergleich | null, anzahlListe: number): string {
  const teile: string[] = [];
  if (anteil !== null) teile.push(`${zahl(anteil)} % der Suchen dieser Woche finden nichts${v ? ` (${v.text} zur Vorwoche)` : ''}.`);
  if (!anzahlListe) teile.push('Keine freigegebene Aussage über der Schwelle; ungeprüfte stehen in der Moderation.');
  return teile.join(' ') || 'Diese Woche noch keine Suche.';
}
