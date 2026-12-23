import { NUTZUNG_AB } from '../shared/nutzung';
import { KartenDaten } from '../beitragskarte/karten-daten';
import { typEmoji, typFarbe, typLabel } from '../shared/content-type-registry';
import { STIL_ERKLAERUNG, STIL_LABEL } from '../shared/zweck-stil';
import type { NetzThema } from './netz';

/**
 * Woher ein Merkmal kommt (GLOSSARY.md "Merkmal"): von Menschen zugeordnet, aus einer
 * festen Regel ohne KI oder gezaehlt. Automatisch erkannte Merkmale gibt es noch nicht.
 */
export type MerkmalHerkunft = 'hand' | 'regel' | 'zahl';

export const HERKUNFT: Record<MerkmalHerkunft, { zeichen: string; satz: string; kurz: string }> = {
  hand: { zeichen: '✋', satz: 'Von Menschen zugeordnet.', kurz: 'von Menschen' },
  regel: { zeichen: '📐', satz: 'Aus einer festen Regel, ohne KI. Kann danebenliegen.', kurz: 'feste Regel' },
  zahl: { zeichen: '📈', satz: 'Gezählt, ohne Bezug zu Personen.', kurz: 'gezählt' },
};

export interface Merkmal {
  /** Eindeutig je Liste, fuer trackBy und die offene Erklaerung. */
  schluessel: string;
  /** Die Art des Merkmals, klein ueber dem Wert ("Thema", "Stil"). */
  art: string;
  wert: string;
  /** Ein Zeichen vor dem Wert; dekorativ, der Wert steht immer daneben. */
  zeichen?: string;
  /** Statt des Zeichens ein Motiv (Thema) unter public/. */
  motiv?: string;
  /** Statt des Zeichens das Siegel mit dieser Guete (1-10, null = neu). */
  siegel?: number | null;
  herkunft: MerkmalHerkunft;
  erklaerung: string;
  /**
   * Abzeichen (Art: Thema, Typ, Stil, Form) stehen oben als farbige Pille, Werte (Zahlen:
   * Guete, Nutzung, Herkuenfte, Laenge, Antworten) darunter in der Werteleiste.
   */
  stufe: 'abzeichen' | 'wert';
  /** Kurzer Wert fuer die Werteleiste ("2" ueber "Herkünfte"); sonst steht `wert`. */
  kurz?: string;
  /** Grundfarbe des Abzeichens als CSS-Wert (Token aus dem Theme). */
  ton?: string;
}

/**
 * Woerter, die eine Aussage verallgemeinern ("alle", "nie"). Bewusst kurz: lieber ein
 * pauschales Merkmal zu wenig als eins zu viel. Nur der Text der Aussage, der ohnehin
 * oeffentlich steht, keine Suchtexte.
 */
const PAUSCHAL = /(^|[^\p{L}])(alle|immer|nie|niemals|niemand|jeder|jede|jedes|ausnahmslos|sämtliche)(?=$|[^\p{L}])/iu;

export function istPauschal(text: string): boolean {
  return PAUSCHAL.test(text ?? '');
}

/** Endet mit einer Frage (wie die Regel "Fragen statt Argument" beim Gegenlesen). */
export function istFragend(text: string): boolean {
  return /\?\s*["“”»«']?\s*$/.test((text ?? '').trim());
}

function anzahl(n: number, eins: string, viele: string): string {
  return n === 1 ? `1 ${eins}` : `${n} ${viele}`;
}

/** Die Merkmale einer Aussage auf ihrer Seite. */
export function aussageMerkmale(
  text: string,
  themen: NetzThema[],
  antworten: number,
  gesucht: number | null,
  mehrAntworten = false,
): Merkmal[] {
  const liste: Merkmal[] = themen.map((thema) => ({
    schluessel: `thema-${thema.schluessel}`,
    art: 'Thema',
    wert: thema.name,
    motiv: thema.motiv,
    herkunft: 'hand' as const,
    stufe: 'abzeichen' as const,
    ton: 'var(--hinweis-tint)',
    erklaerung: `Die Aussage gehört zum Thema „${thema.name}“.`,
  }));
  if (istPauschal(text)) {
    liste.push({
      schluessel: 'pauschal',
      art: 'Form',
      wert: 'pauschal',
      zeichen: '🧱',
      herkunft: 'regel',
      stufe: 'abzeichen',
      erklaerung:
        'Die Aussage verallgemeinert („alle“, „immer“, „nie“). Oft hilft eine Ausnahme aus dem Alltag mehr als eine Gegenbehauptung.',
    });
  }
  if (istFragend(text)) {
    liste.push({
      schluessel: 'fragend',
      art: 'Form',
      wert: 'als Frage',
      zeichen: '❓',
      herkunft: 'regel',
      stufe: 'abzeichen',
      erklaerung: 'Die Aussage ist als Frage gestellt. Eine ruhige Antwort auf die Frage nimmt sie ernst.',
    });
  }
  liste.push({
    schluessel: 'antworten',
    art: 'Antworten',
    wert: mehrAntworten
      ? `mehr als ${antworten} Antworten`
      : antworten
        ? anzahl(antworten, 'Antwort', 'Antworten')
        : 'noch keine',
    zeichen: 'antwort',
    herkunft: 'zahl',
    stufe: 'wert',
    kurz: mehrAntworten ? `${antworten}+` : String(antworten),
    erklaerung: antworten
      ? 'So viele Antworten gibt es auf diese Aussage. Die beste steht oben.'
      : 'Auf diese Aussage gibt es noch keine Antwort.',
  });
  if (gesucht !== null && gesucht > 0) {
    liste.push({
      schluessel: 'gesucht',
      art: 'Nachfrage',
      // Jura 08.12.2026: wahr beschriften, gezaehlt werden nur Suchen ohne Treffer
      wert: gesucht >= 10 ? `rund ${gesucht}-mal ohne Antwort gesucht` : `${gesucht}-mal ohne Antwort gesucht`,
      zeichen: 'finden',
      herkunft: 'zahl',
      stufe: 'wert',
      erklaerung:
        'So oft wurde in den letzten vier Wochen danach gesucht, ohne dass die Suche eine Antwort fand; ab zehn gerundet. Wer gesucht hat, steht nirgends.',
    });
  }
  return liste;
}

/** Die Fassungen eines Kommentars, die es gibt: kurz, mittel (Text), lang. */
export function laengen(karte: KartenDaten): string[] {
  return [
    karte.extra?.kurz?.trim() ? 'Kurz' : null,
    karte.text?.trim() ? 'Mittel' : null,
    karte.extra?.lang?.trim() ? 'Lang' : null,
  ].filter((l): l is string => l !== null);
}

/**
 * Die Merkmale eines Beitrags: aus den Daten der Karte, ohne neue Abfrage. `ausFangkorb`
 * nur, wenn die Kette des Fangkorbs bekannt ist (angemeldet); Namen stehen hier nie.
 */
export function beitragMerkmale(karte: KartenDaten, ausFangkorb = false): Merkmal[] {
  // Abzeichen: was fuer eine Antwort es ist
  const abzeichen: Merkmal[] = [];
  if (karte.typ) {
    abzeichen.push({
      schluessel: 'typ',
      art: 'Typ',
      wert: typLabel(karte.typ),
      zeichen: typEmoji(karte.typ),
      herkunft: 'hand',
      stufe: 'abzeichen',
      ton: typFarbe(karte.typ) || 'var(--karte-kommentar)',
      erklaerung: karte.typ === 'generictext'
        ? 'Fakten und Zahlen, die eine Antwort stützen.'
        : 'Gewählt beim Schreiben.',
    });
  }
  const stil = karte.extra?.stil;
  if (stil) {
    abzeichen.push({
      schluessel: 'stil',
      art: 'Stil',
      wert: STIL_LABEL[stil],
      zeichen: '🎙️',
      herkunft: 'hand',
      stufe: 'abzeichen',
      ton: 'var(--karte-bild)',
      erklaerung: `Gewählt beim Schreiben: ${STIL_ERKLAERUNG[stil]}.`,
    });
  }
  const satz = karte.extra?.kurz?.trim() || karte.text?.trim() || '';
  if (karte.typ === 'commentary' && istFragend(satz)) {
    abzeichen.push({
      schluessel: 'frage',
      art: 'Art zu kontern',
      wert: 'mit einer Frage',
      zeichen: '🙋',
      herkunft: 'regel',
      stufe: 'abzeichen',
      ton: 'var(--info-tint)',
      erklaerung: 'Die Antwort endet mit einer Frage. So muss die andere Seite ihre Aussage selbst begründen.',
    });
  }
  // Jura 08.12.2026: freigegeben nur als Ja/Nein. Mehr aus dem Fangkorb (Text des
  // Einwurfs, Zeitpunkt, Kette) muss vor dem Zeigen zu Jura.
  if (ausFangkorb) {
    abzeichen.push({
      schluessel: 'fangkorb',
      art: 'Entstanden',
      wert: 'aus einem Fundstück',
      zeichen: 'ablegen',
      herkunft: 'hand',
      stufe: 'abzeichen',
      ton: 'var(--einwurf-grund)',
      erklaerung: 'Aus einem Fundstück, das jemand abgelegt und andere beantwortet haben.',
    });
  }

  // Werte, das Wichtigste zuerst: Guete, Nutzung, Herkuenfte, Laenge
  const werte: Merkmal[] = [];
  if (karte.guete) {
    const wert = karte.guete.wert;
    werte.push({
      schluessel: 'guete',
      art: 'Güte',
      wert: wert === null ? 'neu' : `${wert} von 10`,
      kurz: wert === null ? 'neu' : `${wert}/10`,
      siegel: wert,
      herkunft: 'regel',
      stufe: 'wert',
      erklaerung: 'Startet mit dem Gegenlesen nach festen Regeln und wird mit jeder Stimme genauer.',
    });
  }
  if ((karte.nutzung ?? 0) >= NUTZUNG_AB) {
    werte.push({
      schluessel: 'nutzung',
      art: 'Nutzung',
      wert: `${karte.nutzung}× genutzt`,
      kurz: `${karte.nutzung}×`,
      zeichen: '📋',
      herkunft: 'zahl',
      stufe: 'wert',
      erklaerung: 'So oft wurde die Antwort kopiert oder geteilt.',
    });
  }
  const herkuenfte = karte.quellen.filter((q) => q.url).length;
  werte.push({
    schluessel: 'herkunft',
    art: 'Herkünfte',
    wert: herkuenfte ? anzahl(herkuenfte, 'Herkunft', 'Herkünfte') : 'ohne Herkunft',
    kurz: String(herkuenfte),
    zeichen: 'typ:source',
    herkunft: 'zahl',
    stufe: 'wert',
    erklaerung: herkuenfte
      ? 'Worauf sich die Antwort stützt; die Links stehen auf der Karte.'
      : 'Die Antwort nennt keine Herkunft. Für Zahlen wäre eine gut.',
  });
  if (karte.typ === 'commentary') {
    const da = laengen(karte);
    if (da.length) {
      werte.push({
        schluessel: 'laenge',
        art: 'Länge',
        wert: da.join(' · '),
        kurz: String(da.length),
        zeichen: '📏',
        herkunft: 'zahl',
        stufe: 'wert',
        erklaerung: 'In diesen Längen gibt es die Antwort. Auf der Karte wählst du, welche du kopierst.',
      });
    }
  }
  return [...abzeichen, ...werte];
}
