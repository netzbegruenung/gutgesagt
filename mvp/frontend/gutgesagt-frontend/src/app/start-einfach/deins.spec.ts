import { Einwurf } from '../services/einwurf.service';
import { ContentResult } from '../services/dtos/contributionDtos';
import { aeltesterOffener, deinsBauen, meistGenutzt, neuesZeile } from './deins';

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

  it('zeigt Lohn und den wartenden Einwurf mit Alter', () => {
    const d = deinsBauen([beitrag('a', 3, 'Tempolimit hilft')], [einwurf('e', 'open', 2, 'Lastenräder sind nur was für Reiche.')], 1, JETZT);
    expect(d?.lohn).toEqual(['Deine Antwort „Tempolimit hilft“ wurde diese Woche 3-mal genutzt.', 'Jemand hat sich bei dir bedankt.']);
    expect(d?.einwurf).toEqual({ id: 'e', satz: 'Dein Fundstück „Lastenräder sind nur was für Reiche.“ wartet seit 2 Tagen.' });
  });

  it('ohne Wirkung und ohne offenen Einwurf gibt es die Karte nicht', () => {
    expect(deinsBauen([beitrag('a', 0)], [einwurf('x', 'processed', 2)], 0, JETZT)).toBeNull();
    expect(deinsBauen([], [], null, JETZT)).toBeNull();
  });
});

describe('„Seit deinem letzten Besuch“ als eine Zeile (start-einfach/deins.ts)', () => {
  it('höchstens zwei Zahlen, ohne die wartenden Aussagen, und nicht beim ersten Besuch', () => {
    const stand = { nutzung_seit_letztem_besuch: 2, neue_einwuerfe: 6, unbeantwortete_aussagen: 12, neue_beitraege: 9 };
    const z = neuesZeile(stand, new Set());
    expect(z?.text).toBe('2 Nutzungen · 6 Fundstücke');
    expect(z?.arten).toEqual(['nutzung', 'einwuerfe']);
    expect(neuesZeile({ ...stand, erster_besuch: true }, new Set())).toBeNull();
    expect(neuesZeile({ unbeantwortete_aussagen: 12 }, new Set())).toBeNull();
  });

  it('lässt aus, was angetippt ist oder die Karte „Deins“ schon zeigt', () => {
    const stand = { nutzung_seit_letztem_besuch: 2, neu_danke: 1, neue_einwuerfe: 6 };
    expect(neuesZeile(stand, new Set(['einwuerfe']), new Set(['nutzung', 'danke']))).toBeNull();
    expect(neuesZeile(stand, new Set(), new Set(['nutzung', 'danke']))?.text).toBe('6 Fundstücke');
  });
});
