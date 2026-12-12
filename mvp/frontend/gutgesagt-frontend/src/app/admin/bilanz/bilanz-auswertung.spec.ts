import { BilanzTag, BilanzWoche } from '../../services/dtos/metricsDtos';
import { fehltSatz, linkSatz, median, personenBlick, trichter, vergleich, wiederkehrSatz } from './bilanz-auswertung';

function tag(iso: string, personen: number, laeuft = false): BilanzTag {
  return { tag: iso, unvollstaendig: laeuft, suchen: personen, personen, nutzungen: 0, anteil_ohne_treffer: 0, nutzungen_je_suche: 0 };
}

/** ``werte`` älteste zuerst; die Antwort kommt heute zuerst. */
function tage(werte: number[], heute = true): BilanzTag[] {
  const start = Date.UTC(2026, 10, 1);
  return werte
    .map((p, i) => tag(new Date(start + i * 86_400_000).toISOString().slice(0, 10), p, heute && i === werte.length - 1))
    .reverse();
}

const WOCHE: BilanzWoche = {
  woche_ab: '2026-12-07',
  tage: 6,
  suchen: 400,
  personen_pro_tag: 30,
  nutzungen: 20,
  anteil_ohne_treffer: 10,
  nutzungen_je_suche: 0.05,
};

describe('Bilanz-Auswertung', () => {
  it('Median statt Mittel: ein Anlass-Tag verzerrt die Kopfzahl nicht', () => {
    expect(median([5, 7, 113])).toBe(7);
    expect(median([5, 7, 9, 113])).toBe(8);
    expect(median([])).toBeNull();
  });

  describe('vergleich', () => {
    it('ab dem Doppelten als Faktor, sonst in Prozent, mit Zeichen', () => {
      expect(vergleich(30, 8)?.text).toBe('3,8×');
      expect(vergleich(10, 8)).toEqual({ richtung: 'steigt', zeichen: '▲', text: '+25 %' });
      expect(vergleich(6, 8)).toEqual({ richtung: 'faellt', zeichen: '▼', text: '−25 %' });
      expect(vergleich(8, 8)?.richtung).toBe('gleich');
    });

    it('ohne Wert davor heißt es neu, ohne Wert gar kein Vergleich', () => {
      expect(vergleich(3, 0)?.text).toBe('neu');
      expect(vergleich(null, 3)).toBeNull();
    });

    it('Anteile in Prozentpunkten', () => {
      expect(vergleich(12.5, 10, 'pp')?.text).toBe('+2,5 Punkte');
      expect(vergleich(8, 10, 'pp')?.text).toBe('−2 Punkte');
    });
  });

  describe('personenBlick', () => {
    // 3 Tage davor, 3 Tage im Zeitraum, der letzte läuft
    const blick = personenBlick(tage([4, 6, 8, 20, 30, 2]), 3);

    it('Balken älteste zuerst, heute als laufend markiert', () => {
      expect(blick.balken.map((b) => b.personen)).toEqual([20, 30, 2]);
      expect(blick.balken[2].laeuft).toBeTrue();
      expect(blick.heute?.personen).toBe(2);
    });

    it('Kopfzahl ist der Median der abgeschlossenen Tage, verglichen mit dem Zeitraum davor', () => {
      expect(blick.median).toBe(25);
      expect(blick.mittel).toBe(25);
      expect(blick.medianDavor).toBe(6);
      expect(blick.vergleich?.text).toBe('4,2×');
    });

    it('Satz nennt typischen Tag und Ausreißer, ohne Wertung', () => {
      const mitAusreisser = personenBlick(tage([5, 5, 5, 5, 89, 6, 1]), 6);
      expect(mitAusreisser.median).toBe(5);
      expect(mitAusreisser.satz).toContain('An einem typischen Tag suchen 5 Personen');
      expect(mitAusreisser.satz).toContain('Ausreißer am 05.11. mit 89');
    });

    it('ohne vollständigen Zeitraum davor kein Vergleich', () => {
      expect(personenBlick(tage([3, 4, 5, 1]), 3).vergleich).toBeNull();
    });
  });

  describe('trichter', () => {
    it('Anteil je Stufe und der größte Abbruch markiert', () => {
      const t = trichter(WOCHE, { woche: '2026-12-07', personen: 2, meldungen_ohne_konto: 1 });
      expect(t.stufen.map((s) => [s.wert, s.anteil])).toEqual([
        [400, null],
        [360, 90],
        [20, 5.6],
        [3, 15],
      ]);
      expect(t.stufen.filter((s) => s.groessterAbbruch).map((s) => s.name)).toEqual(['kopiert/geteilt']);
      expect(t.satz).toContain('von „mit Treffer“ zu „kopiert/geteilt“');
    });

    it('Unbekanntes bleibt leer und zählt nicht als Abbruch', () => {
      const t = trichter({ ...WOCHE, nutzungen: null }, undefined);
      expect(t.stufen[2].wert).toBeNull();
      expect(t.stufen[3].anteil).toBeNull();
      expect(t.stufen[1].groessterAbbruch).toBeTrue();
    });
  });

  it('linkSatz nennt den Link mit den meisten Eintritten und die ohne', () => {
    const satz = linkSatz([
      { name: 'BDK', ist_team: true, einloesungen: 29, plaetze: 600, aktiv: true, eintritte: [3, 5] },
      { name: 'Lovefarm', ist_team: true, einloesungen: 0, plaetze: 100, aktiv: true, eintritte: [0, 0] },
      { name: 'Alt', ist_team: true, einloesungen: 9, plaetze: 9, aktiv: false, eintritte: [9, 0] },
    ]);
    expect(satz).toBe('Die meisten Eintritte im Zeitraum: BDK (8). Ohne Eintritt im Zeitraum: Lovefarm.');
    expect(linkSatz([])).toBe('Noch keine Einladung angelegt.');
  });

  it('wiederkehrSatz sagt, dass die Wiederkehr der Suchenden nicht messbar ist', () => {
    const satz = wiederkehrSatz({ wochen: 6, woechentlich: [], mehrfach: 1 });
    expect(satz).toContain('1 Person hat in mindestens zwei der letzten 6 Wochen geübt.');
    expect(satz).toContain('nicht messbar');
  });

  it('fehltSatz mit Anteil und ohne freigegebene Liste', () => {
    expect(fehltSatz(10.4, vergleich(10.4, 12, 'pp'), 0)).toBe(
      '10,4 % der Suchen dieser Woche finden nichts (−1,6 Punkte zur Vorwoche). Keine freigegebene Aussage über der Schwelle; ungeprüfte stehen in der Moderation.'
    );
  });
});
