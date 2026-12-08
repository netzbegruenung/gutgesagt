import {
  KEINE_GENERATIVE_KI,
  KERNSATZ_MIT_STARTBESTAND,
  STARTBESTAND_KI_SCHREIBHILFE,
  SUCHE_MIT_SPRACHMODELLEN,
} from './ki-saetze';

// Persona-Test 2, P63/P64: Der Kernsatz sagt, was Gut gesagt selbst tut, und verspricht
// nichts über die Beiträge, was die Nutzungsbedingungen nicht regeln.
describe('ki-saetze', () => {
  it('sagt „keine generative KI“ über die Plattform selbst', () => {
    expect(KEINE_GENERATIVE_KI).toContain('keine generative KI');
    expect(KEINE_GENERATIVE_KI).toContain('Gut gesagt');
  });

  it('verspricht nicht, dass alle Beiträge von Menschen geschrieben sind', () => {
    expect(KEINE_GENERATIVE_KI).not.toContain('Alle Beiträge schreiben Menschen');
    expect(KEINE_GENERATIVE_KI).toContain('Hinter jedem Beitrag steht ein Mensch');
  });

  // Jura 08.12.: der dritte Satz zum Startbestand kommt nur nach Entscheidung des Maintainers
  it('nimmt den Satz zum Startbestand genau dann auf, wenn KERNSATZ_MIT_STARTBESTAND gilt', () => {
    expect(KEINE_GENERATIVE_KI.includes(STARTBESTAND_KI_SCHREIBHILFE)).toBe(KERNSATZ_MIT_STARTBESTAND);
    if (KERNSATZ_MIT_STARTBESTAND) {
      expect(KEINE_GENERATIVE_KI.endsWith(` ${STARTBESTAND_KI_SCHREIBHILFE}`)).toBeTrue();
    } else {
      expect(KEINE_GENERATIVE_KI).toBe(
        'Gut gesagt nutzt keine generative KI und schreibt keine Texte. Hinter jedem Beitrag steht ein Mensch, der ihn veröffentlicht.',
      );
    }
  });

  it('sagt beim Startbestand nicht „wir“ und nennt, wer verantwortlich ist (Jura 08.12., Wortlaut c)', () => {
    expect(STARTBESTAND_KI_SCHREIBHILFE).toBe(
      'Die ersten Beiträge wurden mit KI-Schreibhilfe entworfen und vor dem Einstellen von Hand freigegeben; verantwortlich ist die Netzbegrünung.',
    );
  });

  it('nennt die Sprachmodelle der Suche', () => {
    expect(SUCHE_MIT_SPRACHMODELLEN).toContain('Sprachmodellen');
  });
});
