import { KEINE_GENERATIVE_KI, SUCHE_MIT_SPRACHMODELLEN } from './ki-saetze';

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

  it('nennt die Sprachmodelle der Suche', () => {
    expect(SUCHE_MIT_SPRACHMODELLEN).toContain('Sprachmodellen');
  });
});
