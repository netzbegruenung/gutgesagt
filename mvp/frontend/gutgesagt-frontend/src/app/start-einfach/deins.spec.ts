import { Einwurf } from '../services/einwurf.service';
import { ContentResult } from '../services/dtos/contributionDtos';
import { aeltesterOffener, deinsBauen, einwurfSatz, meistGenutzt, neuesZeile } from './deins';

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

describe('Karte „Deins“ (start-einfach/deins.ts)', () => {
  it('der älteste offene oder destillierte eigene Einwurf, nicht ausformulierte oder verworfene', () => {
    const liste = [einwurf('neu', 'open', 1), einwurf('fertig', 'processed', 9), einwurf('alt', 'in_progress', 5), einwurf('weg', 'discarded', 8)];
    expect(aeltesterOffener(liste)?.id).toBe('alt');
    expect(aeltesterOffener([einwurf('x', 'processed', 2)])).toBeNull();
  });

  it('Lohn nur aus echter Nutzung der letzten 7 Tage, der meistgenutzte Beitrag mit Titel', () => {
    expect(meistGenutzt([beitrag('a', 0), beitrag('b', 2), beitrag('c', 5, null), beitrag('d', 3)])?.id).toBe('d');
    expect(meistGenutzt([beitrag('a', 0)])).toBeNull();
  });

  it('zeigt Lohn und den wartenden Einwurf, auch einen alten ohne Dauer', () => {
    const d = deinsBauen([beitrag('a', 3, 'Tempolimit hilft')], [einwurf('e', 'open', 2, 'Lastenräder sind nur was für Reiche.')], { danke: 1 });
    expect(d?.lohn).toEqual(['Deine Antwort „Tempolimit hilft“ wurde diese Woche 3-mal genutzt.', 'Jemand hat sich bei dir bedankt.']);
    expect(d?.einwurf).toEqual({ id: 'e', satz: 'Dein Fundstück „Lastenräder sind nur was für Reiche.“ wartet.' });
    expect(d?.zahlen.map((z) => z.art)).toEqual(['nutzung', 'danke']);
  });

  it('nur ein wartender Einwurf: keine Zahlen', () => {
    expect(deinsBauen([], [einwurf('e', 'open', 2, 'Satz.')], {})?.zahlen).toEqual([]);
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

  it('ohne Wirkung und ohne offenen Einwurf gibt es die Karte nicht', () => {
    expect(deinsBauen([beitrag('a', 0)], [einwurf('x', 'processed', 2)], { gepostet: 0, danke: 0 })).toBeNull();
    expect(deinsBauen([], [], { gepostet: null, danke: null })).toBeNull();
  });

  it('Wirkungs-Echo als erste Lohnzeile, nie als Zahl von Menschen; ohne Zuwachs keine Zeile', () => {
    const d = deinsBauen([beitrag('a', 3, 'Tempolimit hilft')], [], { gepostet: 2, danke: 1 });
    expect(d?.lohn).toEqual([
      'Deine Antwort wurde 2-mal öffentlich gepostet.',
      'Deine Antwort „Tempolimit hilft“ wurde diese Woche 3-mal genutzt.',
      'Jemand hat sich bei dir bedankt.',
    ]);
    expect(d?.zeigt).toEqual(['echo', 'nutzung', 'danke']);
    // Für die Chips in der Sprechblase: je Art die Zahl und der ganze Satz, in derselben Reihenfolge
    expect(d?.zahlen).toEqual([
      { art: 'echo', zahl: 2, satz: 'Deine Antwort wurde 2-mal öffentlich gepostet.' },
      { art: 'nutzung', zahl: 3, satz: 'Deine Antwort „Tempolimit hilft“ wurde diese Woche 3-mal genutzt.' },
      { art: 'danke', zahl: 1, satz: 'Jemand hat sich bei dir bedankt.' },
    ]);
    expect(deinsBauen([beitrag('a', 0)], [], { gepostet: 1 })?.lohn).toEqual(['Deine Antwort wurde einmal öffentlich gepostet.']);
    expect(deinsBauen([beitrag('a', 0), beitrag('b', 0)], [], { gepostet: 3 })?.lohn).toEqual([
      'Deine Antworten wurden 3-mal öffentlich gepostet.',
    ]);
    expect(deinsBauen([beitrag('a', 0)], [], { gepostet: 0 })).toBeNull();
  });
});

describe('„Seit deinem letzten Besuch“ als eine Zeile (start-einfach/deins.ts)', () => {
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

  it('lässt aus, was angetippt ist oder die Karte „Deins“ schon zeigt', () => {
    const stand = { nutzung_seit_letztem_besuch: 2, neu_danke: 1, neu_oeffentlich_gepostet: 3, antworten_auf_eigene_aussagen: 2 };
    expect(neuesZeile(stand, new Set(['antworten']), new Set(['echo', 'nutzung', 'danke']))).toBeNull();
    expect(neuesZeile(stand, new Set(), new Set(['echo', 'nutzung', 'danke']))?.text).toBe('2 neue Antworten');
  });
});
