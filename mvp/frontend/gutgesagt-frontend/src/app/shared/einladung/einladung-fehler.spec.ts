import { einladungFehlerGrund } from './einladung-fehler';

describe('einladungFehlerGrund', () => {
  it('gibt den Satz des Servers bei 422 unverändert weiter', () => {
    expect(einladungFehlerGrund({ status: 422, error: { detail: 'Diese Saison gibt es nicht.' } })).toBe(
      'Diese Saison gibt es nicht.',
    );
  });

  it('macht aus einer 422-Liste je Feld einen Satz, jeden nur einmal, ohne Eingabewert', () => {
    const grund = einladungFehlerGrund({
      status: 422,
      error: {
        detail: [
          { loc: ['body', 'gueltig_bis'], msg: 'Value error, x', input: '2199-01-01', type: 'value_error' },
          { loc: ['body', 'gueltig_bis'], msg: 'y', input: '2199-01-01', type: 'date_parsing' },
          { loc: ['body', 'erlaubte_einloesungen'], msg: 'z', input: 5000, type: 'less_than_equal' },
          { loc: ['body', 'team_art'], msg: 'w', input: 'x', type: 'literal_error' },
          { loc: ['body'], msg: 'v', type: 'value_error' },
        ],
      },
    });

    expect(grund).toBe(
      'Gültig bis: ein Tag von heute bis höchstens 366 Tage voraus (nach UTC). ' +
        'Erlaubte Einlösungen: eine ganze Zahl von 1 bis 1000. ' +
        'Feld „team_art“ ist ungültig. Die Eingabe ist ungültig.',
    );
    expect(grund).not.toContain('2199');
  });

  it('unterscheidet 403, nicht erreichbar und andere Status', () => {
    expect(einladungFehlerGrund({ status: 403 })).toContain('keine Adminrechte (403)');
    expect(einladungFehlerGrund({ status: 0 })).toContain('nicht erreichbar (keine Antwort)');
    expect(einladungFehlerGrund({ status: 504 })).toContain('nicht erreichbar (504)');
    expect(einladungFehlerGrund({ status: 500 })).toBe('(Status 500)');
  });

  it('gibt ohne Grund null zurück', () => {
    expect(einladungFehlerGrund({ status: 422, error: { detail: [] } })).toBeNull();
    expect(einladungFehlerGrund(null)).toBeNull();
  });
});
