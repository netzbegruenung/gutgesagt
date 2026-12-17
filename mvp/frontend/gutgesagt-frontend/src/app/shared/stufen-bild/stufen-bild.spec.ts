import { formZustand, naechsteStufe, stufenAnsage, stufenNummer, stufenZeile } from './stufen-bild';

describe('Stufen-Bild (shared/stufen-bild)', () => {
  it('sagt die Stufe einer Karte für Screenreader mit dem nächsten Schritt', () => {
    expect(stufenAnsage('fund')).toBe('Stufe 1 von 3: Fund. Als Nächstes: der Punkt in einem Satz.');
    expect(stufenAnsage('satz')).toBe('Stufe 2 von 3: Satz. Als Nächstes: die Antwort.');
    expect(stufenAnsage('antwort')).toBe('Stufe 3 von 3: Antwort.');
  });

  it('nennt in der Liste, was noch fehlt', () => {
    expect(stufenZeile('fund')).toBe('Fund, Satz fehlt noch');
    expect(stufenZeile('satz')).toBe('Satz, Antwort fehlt noch');
    expect(stufenZeile('antwort')).toBe('Antwort fertig');
  });

  it('Reihenfolge, Nummer und Zustand in der Bildzeile', () => {
    expect(stufenNummer('fund')).toBe(1);
    expect(naechsteStufe('satz')).toBe('antwort');
    expect(naechsteStufe('antwort')).toBeNull();
    expect([0, 1, 2].map((i) => formZustand(i, 1))).toEqual(['fertig', 'jetzt', 'offen']);
  });
});
