import { KartenDaten } from '../beitragskarte/karten-daten';
import { aussageMerkmale, beitragMerkmale, istFragend, istPauschal, laengen } from './merkmale';

function karte(felder: Partial<KartenDaten> = {}): KartenDaten {
  return {
    id: 'b-1',
    typ: 'commentary',
    titel: 'Titel',
    text: 'Mittlere Fassung.',
    erstellt: '2026-12-01T00:00:00Z',
    autor: null,
    autorName: null,
    nutzung: 12,
    quellen: [],
    ...felder,
  };
}

describe('Merkmale', () => {
  describe('Regeln', () => {
    it('erkennt pauschale Woerter als ganze Woerter, ohne Gross und Klein', () => {
      expect(istPauschal('Alle Politiker lügen')).toBeTrue();
      expect(istPauschal('Das klappt nie.')).toBeTrue();
      expect(istPauschal('Jeder weiß das')).toBeTrue();
      expect(istPauschal('Die Allee ist schön')).toBeFalse();
      expect(istPauschal('Nieder mit dem Wind')).toBeFalse();
      expect(istPauschal('Windräder sind teuer')).toBeFalse();
    });

    it('erkennt eine Frage am Ende, auch mit Anfuehrung', () => {
      expect(istFragend('Wer soll das bezahlen?')).toBeTrue();
      expect(istFragend('„Wer soll das bezahlen?“ ')).toBeTrue();
      expect(istFragend('Das ist teuer. Oder?!')).toBeFalse();
      expect(istFragend('Das ist teuer.')).toBeFalse();
    });

    it('zaehlt die Fassungen, die es gibt', () => {
      expect(laengen(karte({ extra: { kurz: 'k', lang: 'l' } }))).toEqual(['Kurz', 'Mittel', 'Lang']);
      expect(laengen(karte({ extra: { kurz: '  ' } }))).toEqual(['Mittel']);
    });
  });

  describe('an der Aussage', () => {
    const thema = { schluessel: 'energie', name: 'Energie', motiv: 'themen/energie.svg' };

    it('zeigt Themen von Hand, Form nach Regel und Antworten gezaehlt', () => {
      const liste = aussageMerkmale('Windräder bringen nie etwas?', [thema], 3, null);

      expect(liste.map((m) => [m.schluessel, m.herkunft])).toEqual([
        ['thema-energie', 'hand'],
        ['pauschal', 'regel'],
        ['fragend', 'regel'],
        ['antworten', 'zahl'],
      ]);
      expect(liste[0].motiv).toBe('themen/energie.svg');
      expect(liste[3].wert).toBe('3 Antworten');
      expect(liste.map((m) => m.stufe)).toEqual(['abzeichen', 'abzeichen', 'abzeichen', 'wert']);
    });

    it('nennt "gesucht" nur mit Zahl, ab zehn als "rund"', () => {
      expect(aussageMerkmale('Text', [], 1, null).some((m) => m.schluessel === 'gesucht')).toBeFalse();
      expect(aussageMerkmale('Text', [], 1, 4).find((m) => m.schluessel === 'gesucht')?.wert).toBe('4-mal ohne Antwort gesucht');
      expect(aussageMerkmale('Text', [], 1, 30).find((m) => m.schluessel === 'gesucht')?.wert).toBe('rund 30-mal ohne Antwort gesucht');
    });

    it('sagt "mehr als", wenn die Seite nicht alle Antworten nachschlaegt', () => {
      expect(aussageMerkmale('Text', [], 50, null, true).find((m) => m.schluessel === 'antworten')?.wert).toBe(
        'mehr als 50 Antworten',
      );
    });

    it('sagt ohne Antwort "noch keine"', () => {
      expect(aussageMerkmale('Text', [], 0, null).find((m) => m.schluessel === 'antworten')?.wert).toBe('noch keine');
    });
  });

  describe('am Beitrag', () => {
    it('zeigt Typ, Stil, Laenge, Herkuenfte, Guete und Nutzung', () => {
      const liste = beitragMerkmale(
        karte({
          extra: { kurz: 'Kurz.', stil: 'brueckenbauend' },
          quellen: [{ id: 'q', url: 'https://example.org' }, { id: 'n' }],
          guete: { wert: 8, erfuellt: [], stimmenZaehlen: false, hilfreich: null, nichtHilfreich: null },
        }),
      );

      // Erst die Abzeichen (Art), dann die Werte, das Wichtigste zuerst
      expect(liste.map((m) => [m.schluessel, m.stufe])).toEqual([
        ['typ', 'abzeichen'],
        ['stil', 'abzeichen'],
        ['guete', 'wert'],
        ['nutzung', 'wert'],
        ['herkunft', 'wert'],
        ['laenge', 'wert'],
      ]);
      expect(liste.find((m) => m.schluessel === 'stil')?.wert).toBe('freundlich');
      expect(liste.find((m) => m.schluessel === 'laenge')?.wert).toBe('Kurz · Mittel');
      expect(liste.find((m) => m.schluessel === 'herkunft')?.wert).toBe('1 Herkunft');
      expect(liste.find((m) => m.schluessel === 'guete')?.siegel).toBe(8);
      expect(liste.find((m) => m.schluessel === 'guete')?.kurz).toBe('8/10');
      expect(liste.find((m) => m.schluessel === 'herkunft')?.kurz).toBe('1');
    });

    it('erkennt eine Antwort mit einer Frage an der kurzen Fassung', () => {
      const liste = beitragMerkmale(karte({ extra: { kurz: 'Woher hast du die Zahl?' } }));
      expect(liste.find((m) => m.schluessel === 'frage')?.herkunft).toBe('regel');
    });

    it('nennt den Fangkorb nur, wenn die Kette bekannt ist, und nie einen Namen', () => {
      expect(beitragMerkmale(karte()).some((m) => m.schluessel === 'fangkorb')).toBeFalse();
      const fangkorb = beitragMerkmale(karte({ autorName: 'Anna B.' }), true).find((m) => m.schluessel === 'fangkorb');
      expect(fangkorb?.wert).toBe('aus einem Fundstück');
      expect(JSON.stringify(fangkorb)).not.toContain('Anna');
    });

    it('laesst Laenge bei anderen Typen und Nutzung ohne Zahl weg', () => {
      const liste = beitragMerkmale(karte({ typ: 'generictext', nutzung: null }));
      expect(liste.map((m) => m.schluessel)).toEqual(['typ', 'herkunft']);
      expect(liste[0].ton).toBeTruthy();
    });
  });
});
