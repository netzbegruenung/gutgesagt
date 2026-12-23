import { themenDerFunde } from './themen-der-funde';
import { Einwurf } from '../services/einwurf.service';

function fund(id: string, ...themen: string[]): Einwurf {
  return {
    id,
    content: id,
    url: null,
    image_url: null,
    submitted_by: null,
    source_channel: 'web',
    status: 'open',
    created_at: '2026-12-17T10:00:00Z',
    themen: themen.map((t) => ({ schluessel: t, name: t[0].toUpperCase() + t.slice(1) })),
  };
}

describe('themenDerFunde', () => {
  it('häufigste Themen zuerst, gewählte bleiben dabei', () => {
    const funde = [fund('a', 'klima'), fund('b', 'klima', 'verkehr'), fund('c', 'bildung')];
    expect(themenDerFunde(funde).map((t) => t.schluessel)).toEqual(['klima', 'bildung', 'verkehr']);
    expect(themenDerFunde([], ['wohnen']).map((t) => t.schluessel)).toEqual(['wohnen']);
  });
});
