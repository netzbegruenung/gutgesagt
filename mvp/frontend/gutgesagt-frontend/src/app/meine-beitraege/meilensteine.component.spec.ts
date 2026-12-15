import { ComponentFixture, TestBed, fakeAsync, tick } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { Observable, of } from 'rxjs';

import { MeilensteineComponent } from './meilensteine.component';
import { MEILENSTEINE_GESEHEN_SCHLUESSEL } from './meilenstein-merker';
import { AuthService } from '../auth/auth.service';
import { MEILENSTEIN_MERKER } from '../shared/geraetespeicher-schalter';
import { BehaviorSubject } from 'rxjs';
import {
  PunkteEinwilligungService,
  PunkteEinwilligungStand,
} from '../shared/punkte-einwilligung/punkte-einwilligung.service';

import { AbzeichenSichtbarkeit, Meilenstein, UsageTrackingService } from '../services/usage-tracking.service';
import { EinwilligungsBudgetService } from '../shared/einwilligungs-budget/einwilligungs-budget.service';
import { ABSTAND_NACH_LOB_MS, EinwilligungsMoment } from '../shared/einwilligungs-budget/einwilligungs-budget';
import { SpielgefuehlService, SpielgefuehlStand, SpielgefuehlStufe } from '../services/spielgefuehl.service';
import { WEGMARKEN_GERAET_SCHLUESSEL, wegmarkeGeraetVermerken } from '../shared/wegmarken-geraet/wegmarken-geraet';

describe('MeilensteineComponent (#351)', () => {
  let fixture: ComponentFixture<MeilensteineComponent>;
  let speichern: jasmine.Spy<(zeigen: boolean, wortlaut: string) => Observable<boolean>>;

  function meilenstein(felder: Partial<Meilenstein>): Meilenstein {
    return {
      kennung: 'nutzung-1',
      name: 'Erstmals genutzt',
      untertitel: 'Ausgeflogen',
      beschreibung: 'Jemand hat deinen Beitrag mitgenommen.',
      bild: 'meilensteine/vogel.svg',
      bildnachweis: 'Motiv: Fluent Emoji, © Microsoft Corporation, MIT-Lizenz',
      art: 'wirkung',
      schwelle: 1,
      stand: 0,
      erreicht: false,
      ...felder,
    };
  }

  beforeEach(() => localStorage.removeItem(MEILENSTEINE_GESEHEN_SCHLUESSEL));
  afterEach(() => localStorage.removeItem(MEILENSTEINE_GESEHEN_SCHLUESSEL));

  let merkerAktiv = true;
  afterEach(() => (merkerAktiv = true));
  const WORTLAUT = { kennung: '2026-11-13', text: 'Freiwillig: …' };
  let einwilligung: BehaviorSubject<PunkteEinwilligungStand | null | undefined>;
  let ladenAnzahl = 0;
  // Einwilligungs-Budget (#788): ohne Moment (null) ist der Schalter aus.
  let moment: EinwilligungsMoment | null = null;
  let budget: EinwilligungsBudgetService;
  let vorBudget: ((b: EinwilligungsBudgetService) => void) | null = null;
  let punkteGesetzt: boolean[] = [];
  let punkteSetzenOk = true;
  afterEach(() => {
    moment = null;
    vorBudget = null;
    punkteGesetzt = [];
    punkteSetzenOk = true;
  });
  beforeEach(() => {
    einwilligung = new BehaviorSubject<PunkteEinwilligungStand | null | undefined>({
      eingewilligt: true,
      wortlaut: '2026-11-13',
      aktueller_wortlaut: WORTLAUT,
    });
    ladenAnzahl = 0;
  });

  function erstellen(meilensteine: Meilenstein[], sichtbarkeit: AbzeichenSichtbarkeit | null = null): HTMLElement {
    speichern = jasmine.createSpy('speichern').and.returnValue(of(true));
    TestBed.configureTestingModule({
      imports: [MeilensteineComponent],
      providers: [
        provideRouter([]),
        { provide: AuthService, useValue: { getCurrentUserId: () => 'kim-1' } },
        { provide: MEILENSTEIN_MERKER, useValue: merkerAktiv },
        {
          provide: PunkteEinwilligungService,
          useValue: {
            stand$: einwilligung.asObservable(),
            laden: () => new BehaviorSubject(einwilligung.value ?? null),
            setzen: (ja: boolean) => {
              punkteGesetzt.push(ja);
              if (punkteSetzenOk) {
                const stand = einwilligung.value!;
                einwilligung.next({ ...stand, eingewilligt: ja, wortlaut: stand.aktueller_wortlaut.kennung });
              }
              return of(punkteSetzenOk);
            },
          },
        },
        {
          provide: UsageTrackingService,
          useValue: {
            getEigeneMeilensteine: () => {
              ladenAnzahl += 1;
              return of(meilensteine);
            },
            getAbzeichenSichtbarkeit: () => of(sichtbarkeit),
            setAbzeichenSichtbarkeit: speichern,
          },
        },
      ],
    });
    budget = TestBed.inject(EinwilligungsBudgetService);
    spyOn(budget, 'moment').and.returnValue(of(moment));
    vorBudget?.(budget);
    fixture = TestBed.createComponent(MeilensteineComponent);
    fixture.detectChanges();
    return fixture.nativeElement as HTMLElement;
  }

  it('zeigt nichts ohne Meilensteine (Punkte aus, Startkonto, keine Einwilligung)', () => {
    const element = erstellen([]);

    expect(element.querySelector('.meilensteine')).toBeNull();
  });

  it('zeigt erreichte zuerst, offene grau mit Weg, ohne „n von m“ und ohne Balken (13./14.12.2026)', () => {
    const element = erstellen([
      meilenstein({ stand: 3, erreicht: true }),
      meilenstein({ kennung: 'nutzung-10', name: '10-mal genutzt', schwelle: 10, stand: 3 }),
    ]);

    const eintraege = Array.from(element.querySelectorAll('.meilenstein'));
    expect(eintraege.length).toBe(2);
    expect(eintraege[0].classList).toContain('erreicht');
    expect(eintraege[0].textContent).toContain('Erstmals genutzt');
    expect(eintraege[1].classList).toContain('offen');
    expect(eintraege[1].textContent).toContain('10-mal genutzt');
    expect(eintraege[1].querySelector('[data-testid="meilenstein-weg"]')?.textContent?.trim()).toBe('Deine Antworten werden 10-mal genutzt.');
    // Zustand als Text im Gruppenkopf, nicht nur als Farbe (WCAG 1.4.1)
    expect(element.querySelector('[data-testid="meilensteine-offen"]')?.textContent?.trim()).toBe('Was es noch gibt (1)');
    // Offen mit Schloss, ohne Untertitel, Beschreibung und Stand
    expect(eintraege[1].querySelector('.medaillon-marke svg')).not.toBeNull();
    expect(eintraege[1].querySelector('.meilenstein-beschreibung')).toBeNull();
    expect(eintraege[1].querySelector('.meilenstein-untertitel')).toBeNull();
    expect(element.textContent).not.toMatch(/\d+\s*(von|\/)\s*\d+/);
    expect(element.textContent).not.toMatch(/\bnoch \d/);
    expect(element.querySelector('[role="progressbar"]')).toBeNull();
    expect(element.querySelector('h2')?.textContent?.trim()).toBe('Meilensteine');
    expect(element.querySelector('[data-testid="meilensteine-leer"]')).toBeNull();
  });

  it('klappt die offenen in einer Zeile mit ihrer Anzahl zu, die erreichten stehen offen davor (15.12.2026)', () => {
    const element = erstellen([
      meilenstein({ stand: 3, erreicht: true }),
      meilenstein({ kennung: 'nutzung-10', schwelle: 10, stand: 3 }),
      meilenstein({ kennung: 'nutzung-50', schwelle: 50, stand: 3 }),
    ]);
    const offene = element.querySelector<HTMLDetailsElement>('details.meilensteine-offen')!;
    const zeile = offene.querySelector('summary')!;

    expect(offene.open).toBeFalse();
    expect(zeile.querySelector('h3')?.textContent?.trim()).toBe('Was es noch gibt (2)');
    expect(zeile.getBoundingClientRect().height).toBeGreaterThanOrEqual(44);
    expect(offene.querySelectorAll('.meilenstein.offen').length).toBe(2);
    expect(element.querySelector('.meilenstein.erreicht')!.closest('details')).toBeNull();
    zeile.click();
    expect(offene.open).toBeTrue();
  });

  it('ohne erreichte steht ein Satz, darunter zugeklappt die offenen Plätze', () => {
    const element = erstellen([meilenstein({}), meilenstein({ kennung: 'nutzung-10', schwelle: 10, stand: 3 })]);

    expect(element.querySelectorAll('.meilenstein.erreicht').length).toBe(0);
    expect(element.querySelectorAll('.meilenstein.offen').length).toBe(2);
    expect(element.querySelector<HTMLDetailsElement>('details.meilensteine-offen')!.open).toBeFalse();
    expect(element.querySelector('[data-testid="meilensteine-leer"]')?.textContent?.trim()).toBe('Erreichte Meilensteine erscheinen hier.');
    // Die offenen zeigen ihr Motiv, also steht der Bildnachweis da
    expect(element.querySelector('details.meilensteine-bildnachweis')?.textContent).toContain('MIT-Lizenz');
  });

  it('ein offener ohne bekannten Weg zeigt nur den Namen', () => {
    const element = erstellen([meilenstein({ kennung: 'unbekannt', name: 'Neu am Server' })]);

    const offen = element.querySelector('.meilenstein.offen')!;
    expect(offen.textContent).toContain('Neu am Server');
    expect(offen.querySelector('[data-testid="meilenstein-weg"]')).toBeNull();
  });

  describe('Wegmarken auf dem Gerät (Jura 28.11.2026)', () => {
    afterEach(() => localStorage.removeItem(WEGMARKEN_GERAET_SCHLUESSEL));

    function mitGeraet(stufe: SpielgefuehlStufe | null): HTMLElement {
      wegmarkeGeraetVermerken('neugier-1');
      const element = erstellen([
        meilenstein({ kennung: 'einwurf-1', name: 'Erster Einwurf', art: 'weg', stand: 1, erreicht: true }),
        meilenstein({ stand: 1, erreicht: true }),
      ]);
      TestBed.inject(SpielgefuehlService).melden({ stufe } as SpielgefuehlStand);
      fixture.detectChanges();
      return element;
    }

    it('zeigt sie mit Spielgefühl hinter den Wegmarken vom Server, als „Auf diesem Gerät“', () => {
      const element = mitGeraet('fuer_mich');

      const namen = Array.from(element.querySelectorAll('.meilenstein-name')).map((n) => n.textContent?.trim());
      expect(namen).toEqual(['Erster Einwurf', 'Neugier befriedigt', 'Erstmals genutzt']);
      const geraet = element.querySelectorAll('.meilenstein')[1];
      expect(geraet.classList).toContain('erreicht');
      expect(geraet.querySelector('.meilenstein-geraet')?.textContent?.trim()).toBe('Auf diesem Gerät');
      expect(element.querySelectorAll('.meilenstein-geraet').length).toBe(1);
      expect(element.querySelector('h2')?.textContent?.trim()).toBe('Meilensteine');
      // Nicht im Merker der gesehenen Meilensteine
      expect(localStorage.getItem(MEILENSTEINE_GESEHEN_SCHLUESSEL)).not.toContain('neugier-1');
    });

    it('Rangliste: Hinweis im Wortlaut von Jura, ohne „Wegmarke“', () => {
      const element = mitGeraet('rangliste');

      expect(element.querySelector('.meilensteine-hinweis')?.textContent?.trim()).toBe(
        'In der Rangliste sehen die anderen Mitspielenden, wie viele Meilensteine du erreicht hast, auch die für dein eigenes Tun, ohne die auf diesem Gerät.',
      );
      expect(element.textContent).not.toContain('Wegmarke');
    });

    it('zeigt sie ohne Spielgefühl nicht (und Stufe „Aus“ löscht den Vermerk)', () => {
      const element = mitGeraet('aus');

      expect(element.querySelector('.meilenstein-geraet')).toBeNull();
      expect(element.textContent).not.toContain('Neugier befriedigt');
      expect(localStorage.getItem(WEGMARKEN_GERAET_SCHLUESSEL)).toBeNull();
    });
  });

  it('zeigt Namen, Untertitel, Beschreibung und das Motiv im Medaillon', () => {
    const element = erstellen([meilenstein({ stand: 1, erreicht: true })]);

    const eintrag = element.querySelector('.meilenstein')!;
    expect(eintrag.querySelector('.meilenstein-name')?.textContent).toContain('Erstmals genutzt');
    expect(eintrag.querySelector('.meilenstein-untertitel')?.textContent).toContain('Ausgeflogen');
    expect(eintrag.querySelector('.meilenstein-beschreibung')?.textContent).toContain('mitgenommen');
    const bild = eintrag.querySelector<HTMLImageElement>('.meilenstein-medaillon img')!;
    expect(bild.getAttribute('src')).toBe('/meilensteine/vogel.svg');
    // Schmuck: Name und Zustand stehen als Text daneben.
    expect(bild.getAttribute('alt')).toBe('');
    expect(eintrag.querySelector('.meilenstein-medaillon')?.getAttribute('aria-hidden')).toBe('true');
    // Bildnachweis sichtbar und klein, aufklappbar unter der Liste (nicht nur als title).
    expect(element.querySelector('details.meilensteine-bildnachweis')?.textContent).toContain('MIT-Lizenz');
  });

  it('merkt sich die erreichten als gesehen, damit nach dem Einwerfen kein alter Hinweis kommt', () => {
    erstellen([meilenstein({ stand: 1, erreicht: true }), meilenstein({ kennung: 'nutzung-10', schwelle: 10, stand: 1 })]);

    expect(JSON.parse(localStorage.getItem(MEILENSTEINE_GESEHEN_SCHLUESSEL)!)).toEqual(['nutzung-1']);
  });

  it('zeigt die erreichten in der Reihenfolge der Liste, die offenen danach', () => {
    const element = erstellen([
      meilenstein({ kennung: 'a', name: 'A', stand: 1, erreicht: true }),
      meilenstein({ kennung: 'b', name: 'Nächster' }),
      meilenstein({ kennung: 'c', name: 'Später', schwelle: 10 }),
      meilenstein({ kennung: 'd', name: 'D', stand: 1, erreicht: true }),
    ]);

    const namen = Array.from(element.querySelectorAll('.meilenstein-name')).map((n) => n.textContent?.trim());
    expect(element.querySelector('[data-testid="meilensteine-erreicht"]')?.textContent).toContain('Erreicht (2)');
    expect(namen).toEqual(['A', 'D', 'Nächster', 'Später']);
    // Nichts zum Aufklappen: jede Beschreibung steht da
    expect(element.querySelector('.meilensteine-liste details')).toBeNull();
    expect(element.querySelectorAll('.meilenstein-beschreibung').length).toBe(2);
  });

  it('stellt neu erreichte (noch nicht gesehen) nach oben und kennzeichnet sie mit „Neu“', () => {
    localStorage.setItem(MEILENSTEINE_GESEHEN_SCHLUESSEL, JSON.stringify(['a']));
    const element = erstellen([
      meilenstein({ kennung: 'a', name: 'Alt', stand: 1, erreicht: true }),
      meilenstein({ kennung: 'b', name: 'Frisch', stand: 1, erreicht: true }),
    ]);

    const eintraege = Array.from(element.querySelectorAll('.meilenstein'));
    expect(eintraege.map((e) => e.querySelector('.meilenstein-name')?.textContent?.trim())).toEqual(['Frisch', 'Alt']);
    expect(eintraege[0].classList).toContain('neu');
    expect(eintraege[0].querySelector('.meilenstein-neu')?.textContent?.trim()).toBe('Neu');
    expect(eintraege[1].querySelector('.meilenstein-neu')).toBeNull();
  });

  it('nennt ohne Merker-Eintrag nichts als neu (wie der Hinweis)', () => {
    const element = erstellen([meilenstein({ stand: 1, erreicht: true })]);

    expect(element.querySelector('.meilenstein-neu')).toBeNull();
  });

  it('schreibt bei ausgeschaltetem Merker nichts in den Browser (§ 25 TDDDG in Prüfung)', () => {
    merkerAktiv = false;
    const element = erstellen([meilenstein({ stand: 1, erreicht: true })]);

    expect(localStorage.getItem(MEILENSTEINE_GESEHEN_SCHLUESSEL)).toBeNull();
    expect(element.querySelectorAll('.meilenstein').length).toBe(1);
  });

  it('schreibt ohne Meilensteine (Punkte aus, keine Einwilligung, Widerruf) keinen Merker', () => {
    erstellen([]);

    expect(localStorage.getItem(MEILENSTEINE_GESEHEN_SCHLUESSEL)).toBeNull();
  });

  describe('Einwilligung „Punkte und Meilensteine“ (#351)', () => {
    it('lädt ohne Einwilligung keine Liste, sondern eine Einladung mit Häkchen', () => {
      einwilligung.next({ eingewilligt: false, wortlaut: null, aktueller_wortlaut: WORTLAUT });
      const element = erstellen([]);

      expect(element.querySelector('.meilensteine-einladung')?.textContent).toContain('nur, wenn du sie willst');
      expect(element.querySelector('app-punkte-einwilligung')).not.toBeNull();
      expect(element.querySelector('.meilensteine-liste')).toBeNull();
    });

    it('zeigt ohne eingeschaltete Punkte weder Liste noch Einladung', () => {
      einwilligung.next(null);
      const element = erstellen([]);

      expect(element.querySelector('section')).toBeNull();
    });

    it('lädt nach dem Einwilligen die Meilensteine selbst nach', () => {
      einwilligung.next({ eingewilligt: false, wortlaut: null, aktueller_wortlaut: WORTLAUT });
      const element = erstellen([meilenstein({ stand: 1, erreicht: true })]);
      const vorher = ladenAnzahl;

      einwilligung.next({ eingewilligt: true, wortlaut: '2026-11-13', aktueller_wortlaut: WORTLAUT });
      fixture.detectChanges();

      expect(ladenAnzahl).toBe(vorher + 1);
      expect(element.querySelector('.meilensteine-einladung')).toBeNull();
      expect(element.querySelectorAll('.meilenstein').length).toBe(1);
    });
  });

  it('sagt, dass nur die Person selbst sie sieht', () => {
    const element = erstellen([meilenstein({})]);

    expect(element.textContent).toContain('Nur du siehst deine Meilensteine.');
  });

  // Der Zustand steht als Text im Gruppenkopf (WCAG 1.4.1), nicht noch einmal unter jeder Karte (Geschwaetzigkeit 09.12.)
  it('nennt den Zustand als Text im Gruppenkopf, nicht unter jeder Karte', () => {
    const element = erstellen([meilenstein({ erreicht: true, stand: 1 }), meilenstein({ kennung: 'x', schwelle: 10, stand: 2 })]);

    expect(element.querySelectorAll('.meilenstein-status').length).toBe(0);
    const eintraege = Array.from(element.querySelectorAll<HTMLElement>('.meilenstein'));
    expect(eintraege.length).toBe(2);
    expect(eintraege[0].textContent).not.toContain('Erreicht');
    expect(eintraege[1].textContent).not.toContain('Was es noch gibt');
    expect(element.querySelector('[data-testid="meilensteine-erreicht"]')?.textContent).toContain('Erreicht (1)');
    expect(element.querySelector('[data-testid="meilensteine-offen"]')?.textContent).toContain('Was es noch gibt (1)');
  });

  describe('Zustimmung zur Sichtbarkeit', () => {
    const WORTLAUT = {
      kennung: '2026-11-09-b',
      text: 'Sollen andere Angemeldete an deinem Namen sehen …?',
      mehr_dazu: 'Angemeldet sind nicht nur Mitglieder, und ein Screenshot kann es weitertragen.',
    };
    const NIE_GEFRAGT: AbzeichenSichtbarkeit = { gefragt: false, zeigen: null, aktueller_wortlaut: WORTLAUT };

    function knopf(element: HTMLElement, text: string): HTMLButtonElement {
      const treffer = Array.from(element.querySelectorAll('button')).find((b) => b.textContent?.includes(text));
      expect(treffer).withContext(text).toBeDefined();
      return treffer as HTMLButtonElement;
    }

    it('fragt ab dem ersten erreichten Meilenstein mit zwei gleichwertigen Knöpfen', () => {
      const element = erstellen([meilenstein({ erreicht: true, stand: 1 })], NIE_GEFRAGT);

      const frage = element.querySelector('.sichtbarkeit-frage');
      expect(frage?.textContent).toContain(WORTLAUT.text);
      const knoepfe = Array.from(frage!.querySelectorAll('button'));
      expect(knoepfe.map((b) => b.textContent?.trim())).toEqual(['Ja, zeigen', 'Nein, nur für mich']);
      expect(knoepfe[0].className).toEqual(knoepfe[1].className);
    });

    it('zeigt die Hinweise aufklappbar unter "Mehr dazu", mit Link zur Datenschutzerklärung', () => {
      const element = erstellen([meilenstein({ erreicht: true, stand: 1 })], NIE_GEFRAGT);

      const mehr = element.querySelector<HTMLDetailsElement>('.sichtbarkeit-frage details');
      expect(mehr).not.toBeNull();
      expect(mehr!.open).toBeFalse();
      expect(mehr!.querySelector('summary')?.textContent).toContain('Mehr dazu');
      expect(mehr!.textContent).toContain('Screenshot');
      expect(mehr!.querySelector('a')?.getAttribute('href')).toBe('/datenschutz');
    });

    it('Altmodell: fragt nicht, solange nur Meilensteine für das eigene Tun erreicht sind', () => {
      const element = erstellen(
        [meilenstein({ kennung: 'einwurf-1', art: 'weg', erreicht: true, stand: 1 }), meilenstein({})],
        NIE_GEFRAGT,
      );

      expect(element.querySelector('.sichtbarkeit-frage')).toBeNull();
    });

    it('kennzeichnet keine Meilensteine mehr als „Wegmarke“ (zusammengelegt 28.11.2026)', () => {
      const element = erstellen(
        [meilenstein({ kennung: 'einwurf-1', art: 'weg', erreicht: true, stand: 1 }), meilenstein({ erreicht: true, stand: 1 })],
        { ...NIE_GEFRAGT, gefragt: true, zeigen: true },
      );

      expect(element.querySelector('.meilenstein-wegmarke')).toBeNull();
      expect(element.textContent).not.toContain('Wegmarke');
      expect(element.textContent).not.toContain('zählt nicht fürs Abzeichen');
    });

    it('nennt bei sichtbarem Abzeichen die Zahl, die andere sehen', () => {
      const element = erstellen(
        [meilenstein({ kennung: 'einwurf-1', art: 'weg', erreicht: true, stand: 1 }), meilenstein({ erreicht: true, stand: 1 })],
        { ...NIE_GEFRAGT, gefragt: true, zeigen: true },
      );

      expect(element.querySelector('h2')?.textContent?.replace(/\s+/g, ' ').trim()).toBe('Meilensteine · Am Namen: 1');
      expect(element.querySelector('h2')?.textContent).not.toContain(' von ');
      expect(element.querySelector('.meilensteine-hinweis')?.textContent?.trim()).toBe(
        'Andere Angemeldete sehen an deinem Namen, wie viele Meilensteine du erreicht hast, ohne die für dein eigenes Tun.',
      );
    });

    it('nennt die Zahl am Namen nicht, solange nur du sie siehst', () => {
      const element = erstellen([meilenstein({ erreicht: true, stand: 1 })], { ...NIE_GEFRAGT, gefragt: true, zeigen: false });

      expect(element.querySelector('h2')?.textContent).not.toContain('Am Namen');
    });

    it('fragt nicht, solange kein Meilenstein erreicht ist', () => {
      const element = erstellen([meilenstein({})], NIE_GEFRAGT);

      expect(element.querySelector('.sichtbarkeit-frage')).toBeNull();
    });

    it('fragt nicht ohne Schalter (Server ohne Sichtbarkeit)', () => {
      const element = erstellen([meilenstein({ erreicht: true, stand: 1 })], null);

      expect(element.querySelector('.sichtbarkeit-frage')).toBeNull();
      expect(element.textContent).toContain('Nur du siehst deine Meilensteine.');
    });

    it('speichert ein Ja mit dem Wortlaut und sagt danach, wer es sieht', () => {
      const element = erstellen([meilenstein({ erreicht: true, stand: 1 })], NIE_GEFRAGT);

      knopf(element, 'Ja, zeigen').click();
      fixture.detectChanges();

      expect(speichern).toHaveBeenCalledWith(true, '2026-11-09-b');
      expect(element.querySelector('.sichtbarkeit-frage')).toBeNull();
      expect(element.textContent).toContain('Andere Angemeldete sehen an deinem Namen');
      expect(element.querySelector('.sichtbarkeit-stand')?.textContent).toContain('für Angemeldete sichtbar');
    });

    it('nimmt mit einem Klick zurück', () => {
      const element = erstellen([meilenstein({ erreicht: true, stand: 1 })], { ...NIE_GEFRAGT, gefragt: true, zeigen: true });

      knopf(element, 'Nicht mehr zeigen').click();
      fixture.detectChanges();

      expect(speichern).toHaveBeenCalledWith(false, '2026-11-09-b');
      expect(element.textContent).toContain('Nur du siehst deine Meilensteine.');
    });

    it('zeigt vor einer späteren Zustimmung den Wortlaut noch einmal', () => {
      const element = erstellen([meilenstein({ erreicht: true, stand: 1 })], { ...NIE_GEFRAGT, gefragt: true, zeigen: false });

      knopf(element, 'Anderen zeigen').click();
      fixture.detectChanges();

      expect(speichern).not.toHaveBeenCalled();
      expect(element.querySelector('.sichtbarkeit-frage')?.textContent).toContain(WORTLAUT.text);
    });

    it('setzt nach der Antwort den Fokus auf "Nicht mehr zeigen" und sagt den Stand an', () => {
      const element = erstellen([meilenstein({ erreicht: true, stand: 1 })], NIE_GEFRAGT);
      document.body.appendChild(element);

      knopf(element, 'Ja, zeigen').click();
      fixture.detectChanges();

      expect(document.activeElement?.textContent).toContain('Nicht mehr zeigen');
      expect(element.querySelector('[role="status"]')?.textContent).toContain('für Angemeldete sichtbar');
      element.remove();
    });

    it('meldet einen Fehler und bleibt bei der alten Antwort', () => {
      const element = erstellen([meilenstein({ erreicht: true, stand: 1 })], NIE_GEFRAGT);
      speichern.and.returnValue(of(false));

      knopf(element, 'Ja, zeigen').click();
      fixture.detectChanges();

      expect(element.querySelector('.sichtbarkeit-fehler')).not.toBeNull();
      expect(element.querySelector('.sichtbarkeit-frage')).not.toBeNull();
    });
  });

  describe('Einwilligung im Moment des Gewinns (#788, Schalter einwilligung_im_gewinn)', () => {
    const NIE_GEANTWORTET: PunkteEinwilligungStand = { eingewilligt: false, wortlaut: null, aktueller_wortlaut: WORTLAUT };
    const SICHT_NIE_GEFRAGT: AbzeichenSichtbarkeit = {
      gefragt: false,
      zeigen: null,
      aktueller_wortlaut: { kennung: '2026-11-09-b', text: 'Sollen andere es sehen?', mehr_dazu: 'Mehr.' },
    };
    const MOMENT: EinwilligungsMoment = { abgestimmt: true, beantwortet: 1, konto_seit: '2026-11-20T12:00:00Z' };

    function knopfMit(element: HTMLElement, text: string): HTMLButtonElement {
      return Array.from(element.querySelectorAll('button')).find((b) => b.textContent?.trim() === text)!;
    }

    it('ohne Schalter bleibt das Häkchen wie bisher', () => {
      einwilligung.next(NIE_GEANTWORTET);
      const element = erstellen([]);

      expect(element.querySelector('app-punkte-einwilligung')).not.toBeNull();
      expect(knopfMit(element, 'Ja, einwilligen')).toBeUndefined();
    });

    it('fragt nach der ersten Stimme mit zwei gleichwertigen Knöpfen und unverändertem Wortlaut', () => {
      einwilligung.next(NIE_GEANTWORTET);
      moment = MOMENT;
      const element = erstellen([]);

      expect(element.querySelector('app-punkte-einwilligung')).toBeNull();
      const ja = knopfMit(element, 'Ja, einwilligen');
      const nein = knopfMit(element, 'Nein, ohne Punkte');
      expect(ja.className).toBe(nein.className);
      expect(element.querySelector('#punkte-frage-text')?.textContent?.trim()).toBe(WORTLAUT.text);
    });

    it('fragt vor dem ersten Gewinn nicht', () => {
      einwilligung.next(NIE_GEANTWORTET);
      moment = { ...MOMENT, abgestimmt: false };
      const element = erstellen([]);

      expect(knopfMit(element, 'Ja, einwilligen')).toBeUndefined();
      expect(element.querySelector('app-punkte-einwilligung')).toBeNull();
    });

    it('fragt nicht direkt nach dem Lob für „Ja, gepostet“, sondern erst, wenn es vorbei ist', fakeAsync(() => {
      einwilligung.next(NIE_GEANTWORTET);
      moment = { ...MOMENT, abgestimmt: false };
      let jetzt = 1_000_000;
      vorBudget = (b) => {
        b.jetzt = () => jetzt;
        b.gewinn();
      };
      const element = erstellen([]);
      expect(knopfMit(element, 'Ja, einwilligen')).toBeUndefined();

      jetzt += ABSTAND_NACH_LOB_MS;
      tick(ABSTAND_NACH_LOB_MS + 100);
      fixture.detectChanges();
      expect(knopfMit(element, 'Ja, einwilligen')).toBeDefined();
      fixture.destroy();
    }));

    it('eine offene Frage tritt bei einem neuen Lob auf der Seite zurück', fakeAsync(() => {
      einwilligung.next(NIE_GEANTWORTET);
      moment = MOMENT;
      let jetzt = 1_000_000;
      vorBudget = (b) => (b.jetzt = () => jetzt);
      const element = erstellen([]);
      expect(knopfMit(element, 'Ja, einwilligen')).toBeDefined();

      budget.gewinn();
      fixture.detectChanges();
      expect(knopfMit(element, 'Ja, einwilligen')).toBeUndefined();

      jetzt += ABSTAND_NACH_LOB_MS;
      tick(ABSTAND_NACH_LOB_MS + 100);
      fixture.detectChanges();
      expect(knopfMit(element, 'Ja, einwilligen')).toBeDefined();
      fixture.destroy();
    }));

    it('fragt nicht, wenn im Besuch schon eine andere Frage kam', () => {
      einwilligung.next(NIE_GEANTWORTET);
      moment = MOMENT;
      vorBudget = (b) => b.gezeigt('art9');
      const element = erstellen([]);

      expect(knopfMit(element, 'Ja, einwilligen')).toBeUndefined();
    });

    it('fragt nicht noch einmal, wenn die Person schon geantwortet hat', () => {
      einwilligung.next({ ...NIE_GEANTWORTET, wortlaut: '2026-11-13' });
      moment = MOMENT;
      const element = erstellen([]);

      expect(knopfMit(element, 'Ja, einwilligen')).toBeUndefined();
      expect(element.querySelector('app-punkte-einwilligung')).toBeNull();
    });

    it('ein Nein speichert die Antwort, die Frage verschwindet und der Stand wird angesagt', () => {
      einwilligung.next(NIE_GEANTWORTET);
      moment = MOMENT;
      const element = erstellen([]);
      document.body.appendChild(element);

      knopfMit(element, 'Nein, ohne Punkte').click();
      fixture.detectChanges();

      expect(punkteGesetzt).toEqual([false]);
      expect(knopfMit(element, 'Nein, ohne Punkte')).toBeUndefined();
      const status = element.querySelector('.punkte-frage-status')!;
      expect(status.getAttribute('role')).toBe('status');
      expect(status.textContent).toContain('bleiben aus');
      expect(document.activeElement).toBe(status.querySelector('p'));
      element.remove();
    });

    it('nach einem Nein fragt die Seite nie wieder, auch nicht nach einem neuen Gewinn im selben Besuch', fakeAsync(() => {
      einwilligung.next(NIE_GEANTWORTET);
      moment = MOMENT;
      let jetzt = 1_000_000;
      vorBudget = (b) => (b.jetzt = () => jetzt);
      const element = erstellen([]);

      knopfMit(element, 'Nein, ohne Punkte').click();
      fixture.detectChanges();
      budget.gewinn();
      jetzt += ABSTAND_NACH_LOB_MS;
      tick(ABSTAND_NACH_LOB_MS + 100);
      fixture.detectChanges();

      expect(knopfMit(element, 'Ja, einwilligen')).toBeUndefined();
      expect(element.querySelector('app-punkte-einwilligung')).toBeNull();
      expect(punkteGesetzt).toEqual([false]);
      fixture.destroy();
    }));

    it('ein gespeichertes Nein gilt in jedem späteren Besuch: keine Frage, kein Häkchen auf der Seite', fakeAsync(() => {
      // Neuer Besuch: frisches Budget ohne Gezeigtes, ein Gewinn liegt vor, das Nein kommt vom Server.
      einwilligung.next({ eingewilligt: false, wortlaut: '2026-11-13', aktueller_wortlaut: WORTLAUT });
      moment = { ...MOMENT, beantwortet: 1 };
      let jetzt = 1_000_000;
      vorBudget = (b) => {
        b.jetzt = () => jetzt;
        b.gewinn();
      };
      const element = erstellen([]);
      jetzt += ABSTAND_NACH_LOB_MS;
      tick(ABSTAND_NACH_LOB_MS + 100);
      fixture.detectChanges();

      expect(knopfMit(element, 'Ja, einwilligen')).toBeUndefined();
      expect(element.querySelector('app-punkte-einwilligung')).toBeNull();
      fixture.destroy();
    }));

    it('ist der Schalter nicht sicher aus (Fehler, keine Antwort), lädt die Seite nach einem Nein nicht wieder ein', () => {
      einwilligung.next({ eingewilligt: false, wortlaut: '2026-11-13', aktueller_wortlaut: WORTLAUT });
      moment = null;
      const element = erstellen([]);

      expect(element.querySelector('.meilensteine-einladung')).toBeNull();
      expect(element.querySelector('app-punkte-einwilligung')).toBeNull();
      expect(knopfMit(element, 'Ja, einwilligen')).toBeUndefined();
    });

    it('ist der Schalter sicher aus (404), bleibt die Einladung mit Häkchen wie bisher', () => {
      einwilligung.next({ eingewilligt: false, wortlaut: '2026-11-13', aktueller_wortlaut: WORTLAUT });
      moment = null;
      vorBudget = (b) => (b.schalterAus = true);
      const element = erstellen([]);

      expect(element.querySelector('app-punkte-einwilligung')).not.toBeNull();
    });

    it('die Frage steht ohne Lob daneben und wirbt nicht („Hol dir …“)', () => {
      einwilligung.next(NIE_GEANTWORTET);
      moment = MOMENT;
      const element = erstellen([]);

      const frage = element.querySelector('[aria-labelledby="punkte-frage-titel"]')!;
      const text = frage.textContent ?? '';
      expect(text).not.toMatch(/hol dir|glückwunsch|super|toll|danke/i);
      expect(text).toContain('beitragen und bewerten kannst du genauso ohne');
    });

    it('ein Ja willigt ein; die Frage nach der Sichtbarkeit wartet auf den nächsten Besuch', () => {
      einwilligung.next(NIE_GEANTWORTET);
      moment = MOMENT;
      const element = erstellen([meilenstein({ erreicht: true, stand: 1 })], SICHT_NIE_GEFRAGT);

      knopfMit(element, 'Ja, einwilligen').click();
      fixture.detectChanges();

      expect(punkteGesetzt).toEqual([true]);
      expect(element.querySelector('.punkte-frage-status')?.textContent).toContain('sind an');
      expect(element.querySelector('.meilenstein')).not.toBeNull();
      expect(element.querySelector('.sichtbarkeit-frage')).toBeNull();
    });

    it('fragt die Sichtbarkeit, wenn sie die einzige Frage im Besuch ist', () => {
      moment = MOMENT;
      const element = erstellen([meilenstein({ erreicht: true, stand: 1 })], SICHT_NIE_GEFRAGT);

      expect(element.querySelector('.sichtbarkeit-frage')).not.toBeNull();
    });

    it('meldet einen Fehler beim Speichern und lässt die Frage stehen', () => {
      einwilligung.next(NIE_GEANTWORTET);
      moment = MOMENT;
      punkteSetzenOk = false;
      const element = erstellen([]);

      knopfMit(element, 'Ja, einwilligen').click();
      fixture.detectChanges();

      expect(element.querySelector('.punkte-frage-fehler')).not.toBeNull();
      expect(knopfMit(element, 'Ja, einwilligen')).toBeDefined();
    });
  });
});
