import { Einwurf } from '../services/einwurf.service';
import { ContentResult } from '../services/dtos/contributionDtos';
import { aeltesterOffener, eigeneZeile, einwurfSatz, neuesZeile } from './deins';

const JETZT = new Date('2026-12-13T12:00:00Z');

function einwurf(id: string, status: Einwurf['status'], tageAlt: number, content: string | null = `Satz ${id}`): Einwurf {
  return {
    id,
    content,
    url: null,
    image_url: null,
    submitted_by: null,
    source_channel: 'instagram',
    status,
    created_at: new Date(JETZT.getTime() - tageAlt * 86_400_000).toISOString(),
  };
}

function beitrag(id: string, nutzung: number, title: string | null = `Titel ${id}`): ContentResult {
  return { id, created: '2026-12-01T00:00:00Z', text: 't', content_type: 'commentary', score: 0, title, usage_count: nutzung, nutzung_letzte_7_tage: nutzung };
}

describe('Fundstücke in „Deins“ (start-einfach/deins.ts)', () => {
  it('der älteste offene oder destillierte eigene Einwurf, nicht ausformulierte oder verworfene', () => {
    const liste = [einwurf('neu', 'open', 1), einwurf('fertig', 'processed', 9), einwurf('alt', 'in_progress', 5), einwurf('weg', 'discarded', 8)];
    expect(aeltesterOffener(liste)?.id).toBe('alt');
    expect(aeltesterOffener([einwurf('x', 'processed', 2)])).toBeNull();
  });

  it('sagt auch ohne Text, welches Fundstück wartet: Satz, Plattform, Domain, Bild', () => {
    const e = einwurf('e', 'open', 2, null);
    const satz = (id: string, sentence: string) => ({ id, sentence }) as NonNullable<Einwurf['drafts']>[number];
    expect(einwurfSatz({ ...e, drafts: [satz('d', 'Satz von anderen.')], own_draft: 'Mein Satz.' })).toBe('Dein Fundstück „Mein Satz.“ wartet.');
    expect(einwurfSatz({ ...e, drafts: [satz('d', 'Satz von anderen.')] })).toBe('Dein Fundstück „Satz von anderen.“ wartet.');
    expect(einwurfSatz({ ...e, url: 'https://www.instagram.com/p/abc/' })).toBe('Dein Fundstück von Instagram wartet.');
    expect(einwurfSatz({ ...e, url: 'https://www.beispiel.invalid/artikel?x=1' })).toBe('Dein Fundstück von beispiel.invalid wartet.');
    expect(einwurfSatz({ ...e, image_url: 'https://beispiel.invalid/b.png' })).toBe('Dein Fundstück mit Bild wartet.');
    expect(einwurfSatz(e)).toBe('Dein Fundstück wartet.');
  });

});

describe('Die eine eigene Zeile (start-einfach/deins.ts)', () => {
  const wartend = [einwurf('e', 'open', 2, 'Lastenräder sind nur was für Reiche.')];

  it('Neues geht vor: eine Zeile mit den Zahlen, Ziel und Arten wie das Neue', () => {
    const z = eigeneZeile({ neu_oeffentlich_gepostet: 3, antworten_auf_eigene_aussagen: 1 }, new Set(), [beitrag('a', 3)], wartend);
    expect(z?.art).toBe('neues');
    expect(z?.text).toBe('Neu: 1 neue Antwort · 3× gepostet');
    expect(z?.ziel).toBe('/contributions');
    expect(z?.arten).toEqual(['antworten', 'echo']);
  });

  it('ohne Neues nennt sie das wartende Fundstück und führt zum Schreiben', () => {
    const z = eigeneZeile({}, new Set(), [beitrag('a', 3)], wartend);
    expect(z).toEqual({ art: 'fund', text: 'Dein Fundstück „Lastenräder sind nur was für Reiche.“ wartet.', ziel: ['/destillieren', 'e'], arten: [] });
  });

  it('nur Nutzung der Woche: der Weg zu den eigenen Antworten', () => {
    expect(eigeneZeile({}, new Set(), [beitrag('a', 3)], [])).toEqual({ art: 'deins', text: 'Deins ansehen', ziel: '/contributions', arten: [] });
  });

  it('ohne Neues, Fundstück und Nutzung gibt es keine Zeile', () => {
    expect(eigeneZeile({ neu_danke: 0 }, new Set(), [beitrag('a', 0)], [einwurf('x', 'processed', 2)])).toBeNull();
    expect(eigeneZeile(null, new Set(), [], [])).toBeNull();
  });
});

describe('Das Neue seit dem letzten Besuch als eine Zeile (start-einfach/deins.ts)', () => {
  it('höchstens zwei Zahlen, nur Eigenes, und nicht beim ersten Besuch', () => {
    const stand = { antworten_auf_eigene_aussagen: 1, nutzung_seit_letztem_besuch: 2, neu_oeffentlich_gepostet: 1 };
    const z = neuesZeile(stand, new Set());
    expect(z?.text).toBe('1 neue Antwort · 2 Nutzungen');
    expect(z?.arten).toEqual(['antworten', 'nutzung']);
    expect(neuesZeile({ ...stand, erster_besuch: true }, new Set())).toBeNull();
  });

  it('zeigt keine Arbeit und keinen Bestand anderer: ohne Eigenes schweigt die Zeile ganz', () => {
    const fremd = { neue_einwuerfe: 6, unbeantwortete_aussagen: 12, neue_beitraege: 9 };
    expect(neuesZeile(fremd, new Set())).toBeNull();
    expect(neuesZeile({ ...fremd, nutzung_seit_letztem_besuch: 2 }, new Set())?.text).toBe('2 Nutzungen');
  });

  it('lässt aus, was angetippt ist', () => {
    const stand = { nutzung_seit_letztem_besuch: 2, antworten_auf_eigene_aussagen: 2 };
    expect(neuesZeile(stand, new Set(['antworten']))?.text).toBe('2 Nutzungen');
    expect(neuesZeile(stand, new Set(['antworten', 'nutzung']))).toBeNull();
  });
});
