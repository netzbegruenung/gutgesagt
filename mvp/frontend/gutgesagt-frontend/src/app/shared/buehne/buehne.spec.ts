import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';

import { Router, provideRouter } from '@angular/router';

import { Wunsch, aufKernweg, freieLage, hatDasWort, sprechende } from './buehne-regel';
import { BuehneService } from './buehne.service';

const w = (id: string, rang: Wunsch['rang'], folge: number, art: Partial<Wunsch> = {}): Wunsch => ({
  id,
  rang,
  folge,
  ...art,
});

describe('Bühnenregel', () => {
  it('gibt in der festen Vorrangfolge genau einer Stimme das Wort', () => {
    const alle = [
      w('einladung', 'einladung', 1),
      w('band', 'station', 2),
      w('neues', 'eigenes', 3),
      w('dank', 'rueckmeldung', 4),
      w('rundgang', 'tun', 5),
    ];
    // Je eine weggenommen: Es spricht immer die nächste in der Folge
    const folge = ['rundgang', 'dank', 'neues', 'band', 'einladung'];
    let rest = alle;
    for (const id of folge) {
      expect([...sprechende(rest)]).toEqual([id]);
      rest = rest.filter((x) => x.id !== id);
    }
  });

  it('lässt bei gleichem Rang sprechen, wer zuerst kam', () => {
    expect([...sprechende([w('b', 'station', 2), w('a', 'station', 1)])]).toEqual(['a']);
  });

  it('zeigt Feste immer, und sie belegen ihren Rang', () => {
    const probe = w('probe-band', 'tun', 9, { fest: true });
    const band = w('band', 'station', 1);
    expect([...sprechende([band, probe])]).toEqual(['probe-band']);
    // Der Kopiert-Kasten steht, eine spätere Rückmeldung derselben Stufe nicht
    const kasten = w('kopiert', 'rueckmeldung', 5, { fest: true });
    const dank = w('dank', 'rueckmeldung', 2);
    expect(hatDasWort(dank, [kasten, dank])).toBeFalse();
    expect(hatDasWort(kasten, [kasten, dank])).toBeTrue();
  });

  it('lässt eine Stimme im Seitenfluss für eine Rückmeldung stehen, nicht für einen Rundgang', () => {
    const karte = w('karte', 'station', 1, { imInhalt: true });
    const setzling = w('setzling', 'rueckmeldung', 2);
    expect(sprechende([karte, setzling])).toEqual(new Set(['karte', 'setzling']));
    expect([...sprechende([karte, w('rundgang', 'tun', 3)])]).toEqual(['rundgang']);
    // Eine Ebene schweigt dagegen auch für eine Rückmeldung
    const einladung = w('einladung', 'einladung', 1);
    expect([...sprechende([einladung, setzling])]).toEqual(['setzling']);
  });

  it('kennt den Kernweg: Treffer, Beitrag und Varianten, mit Query und Fragment', () => {
    expect(aufKernweg('/result?searchQuery=x')).toBeTrue();
    expect(aufKernweg('/beitrag/h1')).toBeTrue();
    expect(aufKernweg('/varianten/h1#kurz')).toBeTrue();
    expect(aufKernweg('/search')).toBeFalse();
    expect(aufKernweg('/fangkorb')).toBeFalse();
    expect(aufKernweg('/resultate')).toBeFalse();
  });

  describe('Kopieren bleibt frei (freieLage)', () => {
    // 360 × 740: Kopieren der besten Antwort bei y 600 bis 640, die Meldung unten 88 hoch über der Leiste
    const kopieren = { top: 600, bottom: 640, left: 120, right: 240 };
    const unten = { top: 580, bottom: 668, left: 0, right: 360 };
    const oben = { top: 64, bottom: 152, left: 0, right: 360 };

    it('bleibt unten, wenn dort kein Kopieren-Knopf liegt', () => {
      expect(freieLage([{ ...kopieren, top: 300, bottom: 340 }], unten, oben)).toBe('unten');
      expect(freieLage([], unten, oben)).toBe('unten');
    });

    it('geht nach oben, wenn sie unten Kopieren verdecken würde (Ist c2-bewertet-360)', () => {
      expect(freieLage([kopieren], unten, oben)).toBe('oben');
    });

    it('bleibt unten, wenn oben genauso viel verdeckt wäre', () => {
      expect(freieLage([kopieren, { ...kopieren, top: 80, bottom: 120 }], unten, oben)).toBe('unten');
    });

    it('rechts neben dem Knopf (Pille des Setzlings) ist unten frei', () => {
      const pille = { top: 600, bottom: 656, left: 180, right: 352 };
      expect(freieLage([{ ...kopieren, right: 170 }], pille, oben)).toBe('unten');
    });
  });
});

describe('BuehneService', () => {
  let buehne: BuehneService;

  beforeEach(() => {
    TestBed.configureTestingModule({ providers: [provideRouter([{ path: '**', children: [] }])] });
    buehne = TestBed.inject(BuehneService);
  });

  it('eine leise Stimme schweigt auf dem Kernweg: dort hat die Antwort zum Kopieren das Wort', async () => {
    const router = TestBed.inject(Router);
    const punkt = buehne.leise(() => true);
    await router.navigateByUrl('/result?searchQuery=x');
    expect(punkt()).toBeFalse();
    await router.navigateByUrl('/beitrag/h1');
    expect(punkt()).toBeFalse();
    await router.navigateByUrl('/search');
    expect(punkt()).toBeTrue();
  });

  it('meldet an und ab; das Wort folgt', () => {
    const band = buehne.hatDasWort('band');
    buehne.melden('band', 'station', { imInhalt: true });
    expect(band()).toBeTrue();
    buehne.melden('rundgang', 'tun');
    expect(band()).toBeFalse();
    buehne.abmelden('rundgang');
    expect(band()).toBeTrue();
  });

  it('eine leise Stimme (Neu-Punkt) zeigt sich nur auf leerer Bühne und hält niemanden auf', () => {
    const punkt = buehne.leise(() => true);
    expect(punkt()).toBeTrue();
    buehne.melden('naechster-schritt', 'station', { imInhalt: true });
    expect(punkt()).toBeFalse();
    expect(buehne.hatDasWort('naechster-schritt')()).toBeTrue();
    buehne.melden('app-installieren', 'einladung');
    buehne.abmelden('naechster-schritt');
    expect(buehne.hatDasWort('app-installieren')()).toBeTrue();
    buehne.abmelden('app-installieren');
    expect(punkt()).toBeTrue();
  });

  it('leise Zeichen: höchstens eines zugleich, das mit dem kleinsten Rang; schweigen bei Sprechern', () => {
    const [a, b] = TestBed.runInInjectionContext(() => {
      const wollen = signal(true);
      return [buehne.leisesZeichen('a', 2, () => wollen()), buehne.leisesZeichen('b', 1, () => true), wollen] as const;
    });
    TestBed.tick();
    expect(b()).toBeTrue();
    expect(a()).toBeFalse(); // b hat den kleineren Rang
    buehne.melden('naechster-schritt', 'station', { imInhalt: true });
    expect(b()).toBeFalse();
    buehne.abmelden('naechster-schritt');
    expect(b()).toBeTrue();
  });

  it('leise Zeichen: das nächste rückt nach, wenn das erste nichts mehr will', () => {
    const [a, b, erstes] = TestBed.runInInjectionContext(() => {
      const will = signal(true);
      return [buehne.leisesZeichen('a', 1, () => will()), buehne.leisesZeichen('b', 2, () => true), will] as const;
    });
    TestBed.tick();
    expect([a(), b()]).toEqual([true, false]);
    erstes.set(false);
    TestBed.tick();
    expect([a(), b()]).toEqual([false, true]);
  });

  it('frei ohne die Stimmen, die eine neue Meldung ablöst', () => {
    buehne.melden('meldung-1', 'rueckmeldung');
    expect(buehne.frei('meldung-2', 'rueckmeldung')).toBeFalse();
    expect(buehne.frei('meldung-2', 'rueckmeldung', {}, ['meldung-1'])).toBeTrue();
  });

  it('lässt eine einmalige Rückmeldung entfallen, wenn schon eine spricht (Setzling plus Dank)', () => {
    expect(buehne.einmalig('punkteflug', 'rueckmeldung')).toBeTrue();
    expect(buehne.einmalig('meldung', 'rueckmeldung')).toBeFalse();
    expect(buehne.hatDasWort('meldung')()).toBeFalse();
    buehne.abmelden('punkteflug');
    expect(buehne.einmalig('meldung', 'rueckmeldung')).toBeTrue();
  });

  it('gibt einer Rückmeldung das Wort vor wartenden Ebenen, die danach wiederkommen', () => {
    buehne.melden('app-installieren', 'einladung');
    expect(buehne.einmalig('meldung', 'rueckmeldung')).toBeTrue();
    expect(buehne.hatDasWort('app-installieren')()).toBeFalse();
    buehne.abmelden('meldung');
    expect(buehne.hatDasWort('app-installieren')()).toBeTrue();
  });

  it('behält beim erneuten Melden den Platz in der Folge', () => {
    buehne.melden('a', 'station');
    buehne.melden('b', 'station');
    buehne.melden('a', 'station', { imInhalt: true });
    expect(buehne.hatDasWort('a')()).toBeTrue();
    expect(buehne.hatDasWort('b')()).toBeFalse();
  });
});
