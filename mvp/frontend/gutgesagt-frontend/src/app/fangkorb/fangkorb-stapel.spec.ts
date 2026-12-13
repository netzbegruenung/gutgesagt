import { Einwurf } from '../services/einwurf.service';
import { standardFilter } from './fangkorb-filter';
import { arbeitDerKarte, grundZeile, satzDerKarte, stapelReihe, wannKurz } from './fangkorb-stapel';

const JETZT = Date.UTC(2026, 11, 13, 12);

function einwurf(overrides: Partial<Einwurf> = {}): Einwurf {
  return {
    id: 'e',
    content: 'Das Tempolimit bringt doch gar nichts.',
    url: null,
    image_url: null,
    submitted_by: null,
    ist_eigener_einwurf: false,
    source_channel: 'web',
    status: 'open',
    created_at: new Date(JETZT - 3_600_000).toISOString(),
    drafts: [],
    links: [],
    ...overrides,
  };
}

const satz = (sentence: string) => ({ id: 's', user_id: null, sentence, updated_at: '2026-12-12T10:00:00Z' });

describe('Stapel (fangkorb-stapel.ts)', () => {
  it('legt eigene vor fremde: eigene offene zuerst, fremde mit Satz vor fremden offenen, je Gruppe neueste zuerst', () => {
    const alt = new Date(JETZT - 5 * 3_600_000).toISOString();
    const reihe = stapelReihe(
      [
        einwurf({ id: 'fremd-offen-alt', created_at: alt }),
        einwurf({ id: 'fremd-satz', status: 'in_progress', drafts: [satz('Ein Satz')] }),
        einwurf({ id: 'fremd-offen-neu' }),
        einwurf({ id: 'eigen-satz', ist_eigener_einwurf: true, status: 'in_progress', drafts: [satz('Mein Satz')] }),
        einwurf({ id: 'eigen-offen', ist_eigener_einwurf: true, created_at: alt }),
      ],
      standardFilter(),
    );
    expect(reihe.map((e) => e.id)).toEqual(['eigen-offen', 'eigen-satz', 'fremd-satz', 'fremd-offen-neu', 'fremd-offen-alt']);
  });

  it('legt mehrere fremde mit Satz vor den neuesten offenen, darin neueste zuerst', () => {
    const alt = new Date(JETZT - 5 * 3_600_000).toISOString();
    const reihe = stapelReihe(
      [
        einwurf({ id: 'fremd-offen-neu' }),
        einwurf({ id: 'fremd-satz-alt', status: 'in_progress', drafts: [satz('Alt')], created_at: alt }),
        einwurf({ id: 'fremd-satz-neu', status: 'in_progress', drafts: [satz('Neu')] }),
      ],
      standardFilter(),
    );
    expect(reihe.map((e) => e.id)).toEqual(['fremd-satz-neu', 'fremd-satz-alt', 'fremd-offen-neu']);
  });

  it('richtet sich nach dem Satz, nicht nach dem Status; eigene mit Satz bleiben vor fremden mit Satz', () => {
    const reihe = stapelReihe(
      [
        einwurf({ id: 'fremd-offen' }),
        einwurf({ id: 'fremd-satz-status-offen', status: 'open', drafts: [satz('Satz ohne Statuswechsel')] }),
        einwurf({ id: 'eigen-satz', ist_eigener_einwurf: true, status: 'in_progress', drafts: [satz('Mein Satz')] }),
      ],
      standardFilter(),
    );
    expect(reihe.map((e) => e.id)).toEqual(['eigen-satz', 'fremd-satz-status-offen', 'fremd-offen']);
  });

  it('lässt Verworfenes, Ausformuliertes und Erledigtes weg', () => {
    const reihe = stapelReihe(
      [
        einwurf({ id: 'weg', status: 'discarded' }),
        einwurf({
          id: 'fertig',
          status: 'processed',
          drafts: [satz('Genommen')],
          links: [{ content_id: 'c', content_type: 'commentary', draft_id: 's', processed_by: null, processed_at: '2026-12-12T10:00:00Z' }],
        }),
        einwurf({ id: 'erledigt' }),
        einwurf({ id: 'bleibt' }),
      ],
      standardFilter(),
      new Set(['erledigt']),
    );
    expect(reihe.map((e) => e.id)).toEqual(['bleibt']);
  });

  it('beachtet die Plattform-Filter der Liste, nicht „nur meine“', () => {
    const filter = { ...standardFilter(), plattformen: standardFilter().plattformen.filter((p) => p !== 'instagram'), nurMeine: true };
    const reihe = stapelReihe(
      [einwurf({ id: 'insta', url: 'https://www.instagram.com/p/x' }), einwurf({ id: 'fremd' })],
      filter,
    );
    expect(reihe.map((e) => e.id)).toEqual(['fremd']);
  });

  it('sagt je Karte, was dran ist', () => {
    expect(arbeitDerKarte(einwurf())).toBe('destillieren');
    expect(arbeitDerKarte(einwurf({ status: 'in_progress', drafts: [satz('Ein Satz')] }))).toBe('ausformulieren');
  });

  it('nennt über der Karte, wessen Einwurf, woher und wie alt', () => {
    expect(grundZeile(einwurf({ ist_eigener_einwurf: true, url: 'https://www.instagram.com/p/x' }), JETZT)).toBe(
      'Dein Einwurf · Instagram · vor 1 Stunde',
    );
    expect(grundZeile(einwurf(), JETZT)).toBe('Einwurf · vor 1 Stunde');
  });

  it('rundet das Alter grob', () => {
    expect(wannKurz(new Date(JETZT - 60_000).toISOString(), JETZT)).toBe('gerade eben');
    expect(wannKurz(new Date(JETZT - 5 * 3_600_000).toISOString(), JETZT)).toBe('vor 5 Stunden');
    expect(wannKurz(new Date(JETZT - 50 * 3_600_000).toISOString(), JETZT)).toBe('vor 2 Tagen');
    expect(wannKurz('kaputt', JETZT)).toBe('');
  });

  it('nimmt zum Ausformulieren den eigenen Satz, sonst den ersten fremden', () => {
    expect(satzDerKarte(einwurf({ own_draft: 'Meiner', drafts: [satz('Fremd')] }))).toBe('Meiner');
    expect(satzDerKarte(einwurf({ drafts: [satz('  '), satz('Fremd')] }))).toBe('Fremd');
    expect(satzDerKarte(einwurf())).toBeNull();
  });
});
