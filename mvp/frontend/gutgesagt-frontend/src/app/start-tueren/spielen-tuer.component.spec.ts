import { ComponentFixture, TestBed, fakeAsync, tick } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { BehaviorSubject, Observable, of, throwError } from 'rxjs';

import { SpielenTuerComponent, TUER_NACHLADEN_MS } from './spielen-tuer.component';
import { AuthService, UserInfo } from '../auth/auth.service';
import { HaeppchenService, HaeppchenWoche, WochenSerie } from '../services/haeppchen.service';
import { KonterProbe, KonterProbeService } from '../konter-probe/konter-probe';
import { HAEPPCHEN_SCHLUESSEL } from '../haeppchen/haeppchen-geraet';
import { HAEPPCHEN_GERAET } from '../shared/geraetespeicher-schalter';
import { WOCHE, woche } from '../haeppchen/haeppchen-test-daten';
import { AUS_NACHLADEN_MS } from '../shared/selbst-nachladen';

function text(el: ParentNode, selektor: string): string {
  return (el.querySelector(selektor)?.textContent ?? '').replace(/\s+/g, ' ').trim();
}

function mitMasche(w: HaeppchenWoche): HaeppchenWoche {
  w.haeppchen[0].inhalt = { ...w.haeppchen[0].inhalt, masche: 'Angst vor Kosten', masche_motiv: '💸' };
  return w;
}

describe('SpielenTuerComponent: Tür „Üben“ der Startseite', () => {
  let fixture: ComponentFixture<SpielenTuerComponent>;
  let el: HTMLElement;
  let wocheAntwort: () => Observable<HaeppchenWoche | null>;
  let proben: () => Observable<KonterProbe[]>;
  let serie: jasmine.Spy;
  let nutzer: BehaviorSubject<UserInfo | null>;

  function angemeldet(ja: boolean): UserInfo {
    return { isAuthenticated: ja, userId: ja ? 'kim' : null, userName: null, claims: null };
  }

  function starten(opt: { angemeldet?: boolean; stand?: object } = {}): void {
    if (opt.stand) {
      localStorage.setItem(HAEPPCHEN_SCHLUESSEL, JSON.stringify({ regeln: [], erledigt: {}, spaeter: null, ...opt.stand }));
    }
    nutzer = new BehaviorSubject<UserInfo | null>(angemeldet(!!opt.angemeldet));
    TestBed.configureTestingModule({
      imports: [SpielenTuerComponent],
      providers: [
        provideRouter([]),
        { provide: HaeppchenService, useValue: { woche: () => wocheAntwort(), serie } },
        { provide: KonterProbeService, useValue: { proben: () => proben() } },
        { provide: AuthService, useValue: { userInfo$: nutzer } },
        { provide: HAEPPCHEN_GERAET, useValue: true },
      ],
    });
    fixture = TestBed.createComponent(SpielenTuerComponent);
    fixture.detectChanges();
    el = fixture.nativeElement;
  }

  function ende(): void {
    fixture.destroy();
    TestBed.resetTestingModule();
  }

  beforeEach(() => {
    localStorage.removeItem(HAEPPCHEN_SCHLUESSEL);
    wocheAntwort = () => of(mitMasche(woche('antworten', 'nachfragen', 'einladen')));
    proben = () => of([]);
    serie = jasmine.createSpy('serie').and.returnValue(of(null));
  });
  afterEach(() => localStorage.removeItem(HAEPPCHEN_SCHLUESSEL));

  it('ohne Häppchen und ohne Konter-Probe: keine Tür, auch kein Platzhalter', fakeAsync(() => {
    wocheAntwort = () => of(null);
    starten();
    expect(el.querySelector('section')).toBeNull();
    ende();
  }));

  it('anonym: Masche der Woche, kein Gegner-Spruch, ein Knopf „🎯 Los geht’s“, keine Häkchen', fakeAsync(() => {
    starten();
    expect(text(el, 'h2')).toBe('Üben');
    expect(text(el, '.tuer-unter')).toBe('1 Minute am Tag, ohne Konto');
    expect(text(el, '[data-testid="masche"]')).toBe('💸 Masche der Woche Angst vor Kosten');
    expect(el.textContent).not.toContain('Die Wärmepumpe ist ein teurer Zwang.');
    const knoepfe = el.querySelectorAll('a');
    expect(knoepfe.length).toBe(1);
    expect(text(el, '[data-testid="spielen-knopf"]')).toBe('🎯 Los geht’s');
    expect(knoepfe[0].getAttribute('href')).toBe('/haeppchen?art=antworten');
    expect(el.querySelector('[data-testid="woche-haken"]')).toBeNull();
    expect(serie).not.toHaveBeenCalled();
    expect(el.textContent).not.toContain('🥨');
    ende();
  }));

  it('ohne gepflegte Masche: das Symbol und der Name der Art', fakeAsync(() => {
    wocheAntwort = () => of(woche('nachfragen'));
    starten();
    expect(text(el, '[data-testid="masche"]')).toBe('❓ Diese Woche Nachfragen');
    ende();
  }));

  it('angemeldet, Antworten geschafft: Häkchen der Woche und „Weiter“ zur nächsten Art', fakeAsync(() => {
    starten({ angemeldet: true, stand: { erledigt: { [WOCHE]: ['antworten'] }, regeln: ['🌱 a', '🔧 b'] } });
    expect(text(el, '.tuer-unter')).toBe('1 Minute am Tag');
    const haken = el.querySelector('[data-testid="woche-haken"]')!;
    expect(haken.getAttribute('aria-label')).toBe('Diese Woche 1 von 3 geschafft');
    expect(haken.querySelectorAll('.pip.voll').length).toBe(1);
    expect(haken.querySelectorAll('.pip.offen').length).toBe(2);
    expect(text(el, '[data-testid="spielen-knopf"]')).toBe('🎯 Weiter: ❓ Nachfragen');
    expect(el.querySelector('[data-testid="spielen-knopf"]')!.getAttribute('href')).toBe('/haeppchen?art=nachfragen');
    expect(text(el, '[data-testid="spickzettel"]')).toContain('2 im Spickzettel');
    ende();
  }));

  it('anonym mit Stand auf diesem Gerät: die Häkchen auch ohne Konto', fakeAsync(() => {
    starten({ stand: { erledigt: { [WOCHE]: ['antworten'] } } });
    expect(el.querySelector('[data-testid="woche-haken"]')).not.toBeNull();
    ende();
  }));

  it('nach „Später“: „Weiter: noch N Schritte“ zur gemerkten Art', fakeAsync(() => {
    starten({ stand: { spaeter: { woche: WOCHE, art: 'einladen', schritt: 'verstehen', tipp: 'a' } } });
    expect(text(el, '[data-testid="spielen-knopf"]')).toBe('🎯 Weiter: noch 2 Schritte');
    expect(el.querySelector('[data-testid="spielen-knopf"]')!.getAttribute('href')).toBe('/haeppchen?art=einladen');
    ende();
  }));

  it('alles geschafft, mit Konter-Probe: „Diese Woche geschafft“ und der Knopf zur Konter-Probe', fakeAsync(() => {
    proben = () => of([{} as KonterProbe]);
    starten({ angemeldet: true, stand: { erledigt: { [WOCHE]: ['antworten', 'nachfragen', 'einladen'] } } });
    expect(text(el, '[data-testid="geschafft"]')).toBe('✅ Diese Woche geschafft');
    expect(text(el, '[data-testid="spielen-knopf"]')).toBe('🎯 Mitspielen');
    expect(el.querySelector('[data-testid="spielen-knopf"]')!.getAttribute('href')).toBe('/konter-probe');
    ende();
  }));

  it('alles geschafft, ohne Konter-Probe: „Neues Häppchen ab Montag“, kein Knopf', fakeAsync(() => {
    starten({ stand: { erledigt: { [WOCHE]: ['antworten', 'nachfragen', 'einladen'] } } });
    expect(el.querySelector('[data-testid="spielen-knopf"]')).toBeNull();
    expect(el.textContent).toContain('Neues Häppchen ab Montag');
    ende();
  }));

  it('ohne Häppchen, mit Konter-Probe: die Konter-Probe als Runde', fakeAsync(() => {
    wocheAntwort = () => of(null);
    proben = () => of([{} as KonterProbe]);
    starten();
    expect(text(el, 'h2')).toBe('Üben');
    expect(text(el, '[data-testid="konter-probe"]')).toBe('🗳️ Konter-Probe Welche nehmen die meisten?');
    expect(text(el, '[data-testid="spielen-knopf"]')).toBe('🎯 Mitspielen');
    ende();
  }));

  describe('Wochen-Serie (Schalter wochen_serie): nur „geschafft“, keine Aufgabe (13.12.2026)', () => {
    function mitSerie(s: Partial<WochenSerie>): void {
      serie.and.returnValue(
        of({ zahl: 4, rekord: 6, pause_genutzt: true, wochen: ['ja', 'ja', 'nein', 'nein', 'ja', 'ja', 'ja', 'ja'], ...s } as WochenSerie),
      );
    }

    it('diese Woche geübt: „✓ Diese Woche dabei“ (14.12.2026), ohne Zahl, Rekord, Pause und Wochen', fakeAsync(() => {
      mitSerie({});
      starten({ angemeldet: true, stand: { erledigt: { [WOCHE]: ['antworten'] } } });
      expect(text(el, '[data-testid="serie"]')).toBe('✓ Diese Woche dabei');
      expect(el.textContent).not.toMatch(/in Folge|Rekord|Pause|Neue Serie/);
      ende();
    }));

    it('diese Woche noch nicht geübt: keine Zeile, auch keine Aufforderung', fakeAsync(() => {
      mitSerie({ wochen: ['ja', 'ja', 'ja', 'offen'] });
      starten({ angemeldet: true });
      expect(el.querySelector('[data-testid="serie"]')).toBeNull();
      expect(el.textContent).not.toMatch(/Serie|halten|in Folge/);
      ende();
    }));

    it('alle Arten geschafft: „geschafft“ steht nur einmal', fakeAsync(() => {
      mitSerie({});
      starten({ angemeldet: true, stand: { erledigt: { [WOCHE]: ['antworten', 'nachfragen', 'einladen'] } } });
      expect(el.querySelector('[data-testid="geschafft"]')).not.toBeNull();
      expect(el.querySelector('[data-testid="serie"]')).toBeNull();
      ende();
    }));

    it('erscheint nach dem Nachladen, sobald die laufende Woche gespielt ist', fakeAsync(() => {
      let aufrufe = 0;
      serie.and.callFake(() => of({ zahl: 0, rekord: 2, pause_genutzt: false, wochen: ++aufrufe === 1 ? ['ja', 'offen'] : ['ja', 'ja'] } as WochenSerie));
      starten({ angemeldet: true });
      expect(el.querySelector('[data-testid="serie"]')).toBeNull();
      tick(TUER_NACHLADEN_MS);
      fixture.detectChanges();
      expect(text(el, '[data-testid="serie"]')).toBe('✓ Diese Woche dabei');
      ende();
    }));

    // Festgelegt (offene Frage an den Maintainer im PR): Die Serie kommt vom Server, die Häkchen
    // aus dem Browser. Auf einem zweiten Gerät steht „geschafft“ neben „Los geht’s“.
    it('Server sagt gespielt, dieses Gerät kennt nichts: Zeile steht trotzdem', fakeAsync(() => {
      mitSerie({});
      starten({ angemeldet: true });
      expect(text(el, '[data-testid="serie"]')).toBe('✓ Diese Woche dabei');
      expect(el.querySelector('[data-testid="spielen-knopf"]')).not.toBeNull();
      ende();
    }));

    it('ohne Serie (null, Schalter aus) keine Zeile', fakeAsync(() => {
      starten({ angemeldet: true });
      expect(serie).toHaveBeenCalled();
      expect(el.querySelector('[data-testid="serie"]')).toBeNull();
      ende();
    }));
  });

  it('lädt selbst nach: ein Häppchen ab Montag kommt ohne Neuladen an', fakeAsync(() => {
    let aufrufe = 0;
    wocheAntwort = () => (++aufrufe === 1 ? of(null) : of(woche()));
    starten();
    expect(el.querySelector('section')).toBeNull();
    tick(AUS_NACHLADEN_MS);
    fixture.detectChanges();
    expect(aufrufe).toBeGreaterThan(1);
    expect(el.querySelector('section')).not.toBeNull();
    ende();
  }));

  it('nach einem Ladefehler keine Tür, kein Fehlertext', fakeAsync(() => {
    wocheAntwort = () => throwError(() => ({ status: 500 }));
    starten();
    expect(el.querySelector('section')).toBeNull();
    ende();
  }));

  // Der Knopf ist im Dunkeln Klee (--primaer); Weiss darauf muss auch bei Hover 4,5:1 halten
  describe('Hover am Knopf (tueren.css)', () => {
    afterEach(() => document.documentElement.removeAttribute('data-theme'));

    /** Filter aller Hover-Regeln, die auf den Knopf passen, je mit der Angabe, ob sie nur im Dunkeln greift. */
    function hoverFilter(knopf: Element): { filter: string; nurDunkel: boolean }[] {
      const passt = (selektor: string): boolean => {
        try {
          return knopf.matches(selektor);
        } catch {
          return false;
        }
      };
      const regeln: { filter: string; nurDunkel: boolean }[] = [];
      for (const blatt of Array.from(document.styleSheets)) {
        let liste: CSSRuleList;
        try {
          liste = blatt.cssRules;
        } catch {
          continue;
        }
        for (const regel of Array.from(liste)) {
          if (!(regel instanceof CSSStyleRule) || !regel.style.filter) continue;
          for (const teil of regel.selectorText.split(',')) {
            if (!teil.includes(':hover')) continue;
            const ohneHover = teil.replace(/:hover/g, '');
            if (passt(ohneHover)) regeln.push({ filter: regel.style.filter, nurDunkel: teil.includes('data-theme') });
          }
        }
      }
      return regeln;
    }

    const faktor = (filter: string): number => parseFloat(/brightness\(([\d.]+)\)/.exec(filter)?.[1] ?? '1');

    function kontrastWeiss([r, g, b]: number[]): number {
      const kanal = (v: number) => {
        const s = Math.min(255, v) / 255;
        return s <= 0.03928 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
      };
      return 1.05 / (0.2126 * kanal(r) + 0.7152 * kanal(g) + 0.0722 * kanal(b) + 0.05);
    }

    it('hellt im Dunkeln nicht auf: Hover dunkelt ab, Weiss bleibt über 4,5:1', fakeAsync(() => {
      document.documentElement.setAttribute('data-theme', 'dark');
      starten();
      const knopf = el.querySelector('[data-testid="spielen-knopf"]')!;
      const dunkel = hoverFilter(knopf).filter((r) => r.nurDunkel);
      expect(dunkel.length).toBe(1);
      const f = faktor(dunkel[0].filter);
      expect(f).toBeLessThan(1);
      const grund = getComputedStyle(knopf).backgroundColor.match(/[\d.]+/g)!.map(Number);
      expect(getComputedStyle(knopf).color).toBe('rgb(255, 255, 255)');
      expect(kontrastWeiss(grund.slice(0, 3).map((v) => v * f))).toBeGreaterThanOrEqual(4.5);
      ende();
    }));

    it('im Hellen greift die Dunkel-Regel nicht', fakeAsync(() => {
      starten();
      const knopf = el.querySelector('[data-testid="spielen-knopf"]')!;
      // Im Hellen hebt die Hover-Regel den Knopf (Klasse hover-knopf, custom-theme.scss), ohne Filter
      expect(knopf.classList).toContain('hover-knopf');
      expect(hoverFilter(knopf).some((r) => r.nurDunkel)).toBeFalse();
      ende();
    }));
  });
});
