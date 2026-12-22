import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';

import type { AussageNetz, NetzNachbar } from '../netz/netz';
import { NetzStandService } from '../netz/netz-stand';
import { UebergangService } from '../netz/uebergang';
import { KARTEN_HOECHSTENS, WeitereKarte, weitereKarten } from './weitere-karten';
import { AEHNLICHE_FRAGEN, WEITERE_ANTWORTEN, WEITERE_UND_AEHNLICHE, WeitereKartenComponent } from './weitere-karten.component';

const AUSSAGE = { id: 'a-1', text: 'Tempo 30 ist Schikane' };
const antwort = (id: string) => ({ id, content_type: 'commentary', titel: `Titel ${id}` });

function nachbar(id: string, kante: 'aehnlich' | 'thema' | 'antwort', antworten: string[] = [], art = 'aussage'): NetzNachbar {
  return { id, art, text: `Aussage ${id}`, kante, weiter: antworten.map((a) => ({ id: a, art: 'commentary', text: `Titel ${a}`, kante: 'antwort' as const })) };
}

function stern(...nachbarn: NetzNachbar[]): AussageNetz {
  return { aussage: { ...AUSSAGE, themen: [] }, antworten: [], nachbarn, paare: [], gesucht: null, mehr_antworten: false };
}

describe('weitereKarten', () => {
  const ids = (k: WeitereKarte[]) => k.map((x) => x.id);

  it('mischt nach zwei weiteren Antworten eine zu einer ähnlichen Aussage, „ähnlich“ vor „gleiches Thema“', () => {
    const karten = weitereKarten('b-0', AUSSAGE, ['w1', 'w2', 'w3'].map(antwort), stern(nachbar('a-3', 'thema', ['t1']), nachbar('a-2', 'aehnlich', ['s1', 's2'])));
    expect(ids(karten)).toEqual(['w1', 'w2', 's1', 'w3', 't1']);
    expect(karten[0]).toEqual({ id: 'w1', aussage: AUSSAGE.text, text: 'Titel w1', art: 'weitere' });
    expect(karten[2]).toEqual({ id: 's1', aussage: 'Aussage a-2', text: 'Titel s1', art: 'aehnlich' });
  });

  it('zeigt keine Antwort doppelt, nie die eigene und keine Aussage ohne Antwort', () => {
    const karten = weitereKarten('b-0', AUSSAGE, [antwort('w1')], stern(nachbar('a-2', 'aehnlich', ['b-0', 'w1', 's1']), nachbar('a-3', 'aehnlich', ['s1']), nachbar('a-4', 'thema'), nachbar('w9', 'antwort', [], 'commentary')));
    expect(ids(karten)).toEqual(['w1', 's1']);
  });

  it('bleibt bei höchstens zehn und kommt ohne Sternbild aus', () => {
    expect(weitereKarten('b-0', AUSSAGE, Array.from({ length: 14 }, (_, i) => antwort(`w${i}`)), null).length).toBe(KARTEN_HOECHSTENS);
    expect(weitereKarten('b-0', null, [], null)).toEqual([]);
  });
});

describe('WeitereKartenComponent', () => {
  let fixture: ComponentFixture<WeitereKartenComponent>;
  const w: WeitereKarte = { id: 'b-2', aussage: 'Frage', text: 'Antworttext', art: 'weitere' };
  const s: WeitereKarte = { id: 'b-3', aussage: 'Andere Frage', text: 'Text', art: 'aehnlich' };

  function zeigen(karten: WeitereKarte[]): HTMLElement {
    TestBed.configureTestingModule({ imports: [WeitereKartenComponent], providers: [provideRouter([])] });
    fixture = TestBed.createComponent(WeitereKartenComponent);
    fixture.componentRef.setInput('karten', karten);
    fixture.detectChanges();
    return fixture.nativeElement;
  }

  it('zeigt je Karte die Antwort als Link zum Beitrag, die Frage nur bei ähnlichen; ohne Karten nichts', () => {
    const el = zeigen([w, s]);
    const links = Array.from(el.querySelectorAll('a.weitere-link'));
    expect(links.map((a) => a.getAttribute('href'))).toEqual(['/beitrag/b-2', '/beitrag/b-3']);
    expect(links.map((a) => a.textContent)).toEqual(['Antworttext', '„Andere Frage“']);
    const [weitere, aehnlich] = Array.from(el.querySelectorAll('li'));
    expect(weitere.querySelector('.frage')).toBeNull();
    expect(aehnlich.querySelector('.blase')?.textContent).toBe('Antwort: Text');
    // Die Klickfläche füllt auch ohne Frage die ganze Karte
    expect(getComputedStyle(weitere.querySelector('.nachricht.antwort')!).position).toBe('static');
    fixture.componentRef.setInput('karten', []);
    fixture.detectChanges();
    expect(el.querySelector('section')).toBeNull();
  });

  it('nennt in der Überschrift, was darunter steht', () => {
    const el = zeigen([w, s]);
    const titel = () => el.querySelector('h2')?.textContent;
    expect(titel()).toBe(WEITERE_UND_AEHNLICHE);
    fixture.componentRef.setInput('karten', [w]);
    fixture.detectChanges();
    expect(titel()).toBe(WEITERE_ANTWORTEN);
    fixture.componentRef.setInput('karten', [s]);
    fixture.detectChanges();
    expect(titel()).toBe(AEHNLICHE_FRAGEN);
  });

  it('hebt bei Zeiger oder Fokus den Punkt im Netz hervor', () => {
    const link = zeigen([w]).querySelector('a')!;
    const stand = TestBed.inject(NetzStandService);
    for (const [an, aus] of [['mouseenter', 'mouseleave'], ['focus', 'blur']]) {
      link.dispatchEvent(new Event(an));
      expect(stand.markiert()).toBe('b-2');
      link.dispatchEvent(new Event(aus));
      expect(stand.markiert()).toBeNull();
    }
  });

  it('meldet einen Tipp zum Umdrehen, nicht mit Zusatztaste', () => {
    const el = zeigen([w]);
    const starten = spyOn(TestBed.inject(UebergangService), 'wechselStarten');
    const link = el.querySelector('a')!;
    link.addEventListener('click', (e) => e.preventDefault());
    link.dispatchEvent(new MouseEvent('click', { ctrlKey: true, cancelable: true }));
    expect(starten).not.toHaveBeenCalled();
    link.dispatchEvent(new MouseEvent('click', { cancelable: true }));
    expect(starten).toHaveBeenCalledOnceWith('b-2', el.querySelector('li')!);
  });
});
