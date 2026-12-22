import { Einwurf } from '../services/einwurf.service';
import { standardFilter } from './fangkorb-filter';
import { SATZ_IN_FOLGE_HOECHSTENS, arbeitDerKarte, satzDerKarte, stapelBlaetter, stapelReihe } from './fangkorb-stapel';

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
  it('bis fünf Funde je ein Blatt, darüber je zwei eins, höchstens zehn, bei jedem Laden gleich, leicht verschieden', () => {
    const viele = (n: number) => Array.from({ length: n }, (_, i) => einwurf({ id: `f-${i}`, content: 'x'.repeat(i * 20) }));
    expect([0, 1, 5, 6, 7, 8, 13, 14, 88].map((n) => stapelBlaetter(viele(n)).length)).toEqual([0, 1, 5, 6, 6, 7, 9, 10, 10]);
    const blaetter = stapelBlaetter(viele(14));
    expect(stapelBlaetter(viele(14))).toEqual(blaetter);
    expect(new Set(blaetter.map((b) => b.drehung)).size).toBeGreaterThan(3);
    for (const b of blaetter) {
      expect(Math.abs(b.drehung)).toBeLessThanOrEqual(1);
      expect(Math.max(Math.abs(b.links), Math.abs(b.rechts))).toBeLessThanOrEqual(3);
    }
    expect(blaetter[9].mehr).toBeGreaterThan(blaetter[0].mehr);
  });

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

  describe('nach höchstens zwei fremden mit Satz eine offene (Maintainer 13.12.2026)', () => {
    const vor = (stunden: number) => new Date(JETZT - stunden * 3_600_000).toISOString();
    const mitSatz = (id: string, stunden: number) =>
      einwurf({ id, status: 'in_progress', drafts: [satz(id)], created_at: vor(stunden) });
    const offen = (id: string, stunden: number) => einwurf({ id, created_at: vor(stunden) });
    const ids = (reihe: Einwurf[]) => reihe.map((e) => e.id);

    it('mischt S S O S S O, Rest hinten', () => {
      expect(SATZ_IN_FOLGE_HOECHSTENS).toBe(2);
      const reihe = stapelReihe(
        [mitSatz('s1', 1), mitSatz('s2', 2), mitSatz('s3', 3), mitSatz('s4', 4), mitSatz('s5', 5), offen('o1', 1), offen('o2', 2), offen('o3', 3)],
        standardFilter(),
      );
      expect(ids(reihe)).toEqual(['s1', 's2', 'o1', 's3', 's4', 'o2', 's5', 'o3']);
    });

    it('ohne offene bleiben die mit Satz in Folge, ohne mit Satz bleiben die offenen', () => {
      expect(ids(stapelReihe([mitSatz('s1', 1), mitSatz('s2', 2), mitSatz('s3', 3)], standardFilter()))).toEqual(['s1', 's2', 's3']);
      expect(ids(stapelReihe([offen('o1', 1), offen('o2', 2)], standardFilter()))).toEqual(['o1', 'o2']);
    });

    it('eigene zählen nicht mit und bleiben vorn', () => {
      const reihe = stapelReihe(
        [
          einwurf({ id: 'eigen-satz', ist_eigener_einwurf: true, status: 'in_progress', drafts: [satz('x')], created_at: vor(1) }),
          mitSatz('s1', 1),
          mitSatz('s2', 2),
          mitSatz('s3', 3),
          offen('o1', 1),
        ],
        standardFilter(),
      );
      expect(ids(reihe)).toEqual(['eigen-satz', 's1', 's2', 'o1', 's3']);
    });

    it('setzt die Folge mit satzInFolge fort, wenn der Stapel die Reihe neu baut', () => {
      const alle = [mitSatz('s1', 1), mitSatz('s2', 2), mitSatz('s3', 3), offen('o1', 1)];
      expect(ids(stapelReihe(alle, standardFilter(), new Set(['s1']), 1))).toEqual(['s2', 'o1', 's3']);
      expect(ids(stapelReihe(alle, standardFilter(), new Set(['s1', 's2']), 2))).toEqual(['o1', 's3']);
      expect(ids(stapelReihe(alle, standardFilter(), new Set(['s1', 's2']), 0))).toEqual(['s3', 'o1']);
    });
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

  it('nimmt zum Ausformulieren den eigenen Satz, sonst den ersten fremden', () => {
    expect(satzDerKarte(einwurf({ own_draft: 'Meiner', drafts: [satz('Fremd')] }))).toBe('Meiner');
    expect(satzDerKarte(einwurf({ drafts: [satz('  '), satz('Fremd')] }))).toBe('Fremd');
    expect(satzDerKarte(einwurf())).toBeNull();
  });
});
