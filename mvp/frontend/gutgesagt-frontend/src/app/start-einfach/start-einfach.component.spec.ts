import { RING_DAUER_MS, RingMerker } from './ring-merker';
import { ComponentFixture, TestBed, discardPeriodicTasks, fakeAsync, flush, tick } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { ActivatedRoute, provideRouter } from '@angular/router';
import { provideNoopAnimations } from '@angular/platform-browser/animations';
import { signal } from '@angular/core';
import { By } from '@angular/platform-browser';
import { BehaviorSubject, NEVER, Observable, Subject, defer, of, switchMap, throwError, timer } from 'rxjs';

import { AKTION_WARTEZEIT_MS, StartEinfachComponent } from './start-einfach.component';
import { SearchComponent } from '../search/search.component';
import { AuthService, UserInfo } from '../auth/auth.service';
import { MeineBeitraegeService } from '../services/meine-beitraege.service';
import { EinwurfService } from '../services/einwurf.service';
import { BesuchResponse, UsageTrackingService } from '../services/usage-tracking.service';
import { HaeppchenService } from '../services/haeppchen.service';
import { SaalSpruchService } from '../services/saal-spruch.service';
import { ContentService } from '../services/content.service';
import { FunktionenService } from '../services/funktionen.service';
import { ZuletztGenutztService } from '../shared/zuletzt-genutzt.service';
import { HAEPPCHEN_GERAET, NAV_HINWEISE_MERKER } from '../shared/geraetespeicher-schalter';
import { HAEPPCHEN_SCHLUESSEL, HaeppchenGeraet } from '../haeppchen/haeppchen-geraet';
import { HOT_TAKES } from '../shared/startbeispiel';
import { WOCHE, woche } from '../haeppchen/haeppchen-test-daten';
import { WEG_AUSGEBLENDET_SCHLUESSEL } from './weg-merker';
import { StartBlaseStand } from './start-blase.component';
import { START_WARTEZEIT_MS } from '../seit-letztem-besuch/seit-letztem-besuch.service';
import { BuehneService } from '../shared/buehne/buehne.service';
import { TeamsService } from '../services/teams.service';
import { WIEDERHOLUNG_MS } from '../shared/lade-wiederholung';
import { AnregungenService } from '../services/anregungen.service';
import { ErsteBegruessung } from '../shared/nach-und-nach';
import { ERSTE_BEGRUESSUNG } from './start-einfach-texte';
import { RundgangService } from '../rundgang/rundgang.service';

function text(el: ParentNode, selektor: string): string {
  return (el.querySelector(selektor)?.textContent ?? '').replace(/\s+/g, ' ').trim();
}

interface Lage {
  angemeldet?: boolean;
  beitraege?: object[];
  einwuerfe?: object[];
  besuch?: Partial<BesuchResponse> | null;
  geuebt?: boolean;
  /** Mit Konto: „Zuletzt genutzt“ hat Einträge. */
  zuletzt?: boolean;
  /** Diese Woche gibt es kein Häppchen. */
  ohneHaeppchen?: boolean;
  /** Eigene Teams (GET /teams/meine). */
  teams?: object[];
  /** Antwort von /content/recent. */
  frisch?: object[];
  /** Ersetzt die ganze Antwort von /content/recent (lädt noch, Fehler). */
  frisch$?: Observable<object>;
  /** Ersetzt die Antwort auf die eigenen Beiträge (lädt noch). */
  eigene$?: Observable<object>;
  /** Ersetzt das Häppchen der Woche (lädt noch). */
  woche$?: Observable<object>;
  /** „Heute im Netz“. */
  spruch$?: Observable<object | null>;
  /** Ob jemand angemeldet ist, steht noch nicht fest. */
  kontoOffen?: boolean;
  name?: string;
  /** Das Fragment der Adresse, etwa `suchen`. */
  fragment$?: Observable<string | null>;
  /** Die Sprechblase lief in diesem App-Start noch nicht. */
  blaseNeu?: boolean;
  /** Gleich nach der ersten Einwilligung (Schalter nach_und_nach). */
  begruessung?: boolean;
}

describe('StartEinfachComponent: einfache Startseite (Schalter start_einfach)', () => {
  let fixture: ComponentFixture<StartEinfachComponent>;
  let el: HTMLElement;
  let beitraegeAbruf: jasmine.Spy;
  let rundgangStarten: jasmine.Spy;

  function starten(lage: Lage = {}): void {
    if (lage.geuebt) {
      localStorage.setItem(HAEPPCHEN_SCHLUESSEL, JSON.stringify({ regeln: ['r'], erledigt: { [WOCHE]: ['antworten', 'nachfragen'] }, spaeter: null }));
    }
    rundgangStarten = jasmine.createSpy('rundgang.starten').and.resolveTo();
    const info: UserInfo = { isAuthenticated: !!lage.angemeldet, userId: lage.angemeldet ? 'kim' : null, userName: lage.name ?? null, claims: null };
    beitraegeAbruf = jasmine.createSpy('meineBeitraege').and.returnValue(lage.eigene$ ?? of({ results: lage.beitraege ?? [], results_count: 0, total_records_count: 0 }));
    TestBed.configureTestingModule({
      imports: [StartEinfachComponent],
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        provideRouter([]),
        { provide: ActivatedRoute, useValue: { fragment: lage.fragment$ ?? of(null) } },
        provideNoopAnimations(),
        { provide: AuthService, useValue: { userInfo$: new BehaviorSubject(lage.kontoOffen ? null : info), getUserInfo: () => info, getCurrentUserId: () => info.userId } },
        { provide: MeineBeitraegeService, useValue: { meineBeitraege: beitraegeAbruf } },
        { provide: EinwurfService, useValue: {
          eigeneLaden: () => of({ results: lage.einwuerfe ?? [], results_count: 0, total_records_count: 0 }),
        } },
        { provide: RundgangService, useValue: { starten: rundgangStarten } },
        { provide: UsageTrackingService, useValue: { besuchStand$: new BehaviorSubject(lage.besuch ?? null) } },
        { provide: HaeppchenService, useValue: { woche: () => lage.woche$ ?? of(lage.ohneHaeppchen ? { ...woche(), haeppchen: [] } : woche()) } },
        { provide: SaalSpruchService, useValue: { heute: () => lage.spruch$ ?? of(null) } },
        { provide: ContentService, useValue: { getRecentContent: (anzahl: number, gemischt: boolean) => {
          expect([anzahl, gemischt]).withContext('20 Beiträge, nach Themen gemischt').toEqual([20, true]);
          return lage.frisch$ ?? of({ results_count: 0, results: lage.frisch ?? [] });
        } } },
        { provide: FunktionenService, useValue: { an: () => signal(true), liste: () => signal([]), stand$: () => of(true) } },
        { provide: ZuletztGenutztService, useValue: { eintraege: signal(lage.zuletzt ? [{ id: 'z1', tag: '2026-12-12' }] : []) } },
        { provide: AnregungenService, useValue: { liste: () => of([]) } },
        { provide: TeamsService, useValue: { meine: () => of({ teams: lage.teams ?? [], teams_aktiv: true }) } },
        { provide: HAEPPCHEN_GERAET, useValue: true },
        // Den Besuch zählt die Navigation auf jeder Seite (nav-hinweise.service.spec.ts), nicht die Startseite
        { provide: NAV_HINWEISE_MERKER, useValue: false },
      ],
    });
    // Die Ankunft der Sprechblase prüft start-blase.component.spec.ts
    TestBed.inject(StartBlaseStand).gelaufen = !lage.blaseNeu;
    TestBed.inject(ErsteBegruessung).anstehend.set(!!lage.begruessung);
    fixture = TestBed.createComponent(StartEinfachComponent);
    fixture.detectChanges();
    fixture.detectChanges();
    el = fixture.nativeElement;
  }

  /** Gefüllte Knöpfe: die Knöpfe der Karten und der Suchknopf, wenn die Suche das Ziel ist. */
  function gefuellt(): number {
    return el.querySelectorAll('.knopf.voll').length + el.querySelectorAll('.suche.ziel .search-button').length;
  }

  beforeEach(() => {
    localStorage.removeItem(WEG_AUSGEBLENDET_SCHLUESSEL);
    localStorage.removeItem(HAEPPCHEN_SCHLUESSEL);
  });

  afterEach(() => {
    fixture?.destroy();
    TestBed.resetTestingModule();
    localStorage.removeItem(WEG_AUSGEBLENDET_SCHLUESSEL);
    localStorage.removeItem(HAEPPCHEN_SCHLUESSEL);
  });

  it('erster Besuch ohne Konto: Ziel ist die Suche, genau ein gefüllter Knopf', () => {
    starten();
    expect(el.querySelector('[data-testid="suche-karte"]')?.classList).toContain('ziel');
    expect(el.querySelector('[data-testid="suche-karte"]')?.classList).toContain('such-band');
    expect(el.querySelector('#suche')).not.toBeNull();
    expect(gefuellt()).toBe(1);
    expect(el.querySelector('[data-testid="deins"]')).toBeNull();
    expect(text(el, '.slogan')).toBe('Nie wieder sprachlos');
  });

  describe('gleich nach der ersten Einwilligung (Schalter nach_und_nach)', () => {
    const lage: Lage = {
      angemeldet: true,
      name: 'Kim',
      besuch: { erster_besuch: true },
      frisch: [{ id: 'b1', title: 'Titel', type: 'commentary', created: '2026-12-30', aussage: { text: 'Eine Aussage.' }, text: 'Eine Antwort.' }],
    };
    const unten = ['app-team-zeile', 'app-start-gemerkt', 'app-start-raster', 'app-start-netz', '[data-testid="community"]', '[data-testid="beispiele"]'];

    it('ohne Merker kein Satz, und unter den Themen steht alles', () => {
      starten(lage);
      expect(el.querySelector('[data-testid="erste-begruessung"]')).toBeNull();
      expect(el.querySelector('app-start-gemerkt')).not.toBeNull();
      expect(el.querySelector('app-start-raster')).not.toBeNull();
      expect(el.querySelector('[data-testid="community"]')).not.toBeNull();
    });

    it('der Satz steht zwischen Titel und Suchfeld, unter den Themen steht nichts', () => {
      starten({ ...lage, begruessung: true });
      const satz = el.querySelector('[data-testid="suche-karte"] [data-testid="erste-begruessung"]')!;
      expect(satz.textContent!.trim()).toBe(ERSTE_BEGRUESSUNG);
      expect(satz.previousElementSibling!.id).toBe('suche-titel');
      expect(satz.nextElementSibling!.tagName).toBe('APP-SEARCH');
      expect(el.querySelector('[data-testid="themen-reihe"]')).not.toBeNull();
      for (const selektor of unten) {
        expect(el.querySelector(selektor)).withContext(selektor).toBeNull();
      }
    });

    for (const [tag, spruch] of [
      ['mit „Aussage der Woche“', { spruch: 'Neu im Netz.', antworten: true }],
      ['am Aktionstag', { spruch: 'Neu im Netz.', antworten: true, anlass_titel: 'Eis am Windrad' }],
    ] as const) {
      it(`${tag}: keine Aussage-Karte, die Suche ist das Ziel, Üben bleibt in der Blase`, () => {
        starten({ ...lage, begruessung: true, spruch$: of(spruch) });
        const suche = el.querySelector('[data-testid="suche-karte"]')!;
        expect(el.querySelector('[data-testid="aktion-karte"]')).toBeNull();
        expect(suche.classList).toContain('ziel');
        expect(suche.classList).toContain('such-band');
        expect(gefuellt()).toBe(1);
        expect(el.querySelector('app-start-blase')!.classList).not.toContain('knapp');
        expect(el.querySelector('[data-testid="ueben-knopf"]')).not.toBeNull();
      });

      it(`${tag}, ohne Begrüßung: die Aussage-Karte ist das Ziel wie bisher`, () => {
        starten({ ...lage, spruch$: of(spruch) });
        expect(el.querySelector('[data-testid="aktion-karte"]')!.classList).toContain('ziel');
        expect(el.querySelector('[data-testid="suche-karte"]')!.classList).not.toContain('such-band');
      });
    }

    it('die Blase begrüßt mit Namen, aber ohne Satz; ohne Merker mit Satz', () => {
      starten({ ...lage, begruessung: true });
      expect(text(el, 'app-start-blase')).toContain('Hallo Kim!');
      expect(el.querySelectorAll('app-start-blase .satz').length).toBe(0);
      fixture.destroy();
      TestBed.resetTestingModule();
      starten(lage);
      expect(text(el, 'app-start-blase .satz')).toBe('Schön, dass du da bist.');
    });

    const AM_TAG = { spruch: 'Neu im Netz.', antworten: true, anlass_titel: 'Eis am Windrad' };
    const sucheIstZiel = () => {
      const suche = el.querySelector('[data-testid="suche-karte"]')!;
      expect(suche.classList).toContain('ziel');
      expect(suche.classList).toContain('such-band');
      expect(suche.classList).not.toContain('wartet-noch');
    };

    it('am Aktionstag ohne Antwort zum Häppchen steht die Suche nach der Wartezeit als Ziel', fakeAsync(() => {
      starten({ ...lage, begruessung: true, spruch$: of(AM_TAG), woche$: NEVER });
      expect(el.querySelector('[data-testid="suche-karte"]')!.classList).toContain('wartet-noch');
      tick(START_WARTEZEIT_MS);
      fixture.detectChanges();
      sucheIstZiel();
      expect(el.querySelector('[data-testid="ueben-knopf"]')).toBeNull();
      fixture.destroy();
      discardPeriodicTasks();
    }));

    it('am Aktionstag mit gescheiterter Häppchen-Abfrage steht die Suche als Ziel', fakeAsync(() => {
      starten({ ...lage, begruessung: true, spruch$: of(AM_TAG), woche$: throwError(() => ({ status: 503 })) });
      tick(START_WARTEZEIT_MS);
      fixture.detectChanges();
      sucheIstZiel();
      expect(el.querySelector('[data-testid="aktion-karte"]')).toBeNull();
      fixture.destroy();
      discardPeriodicTasks();
    }));

    const eigene: Lage = {
      ...lage,
      besuch: { erster_besuch: false, neu_oeffentlich_gepostet: 1, antworten_auf_eigene_aussagen: 1 },
      teams: [{ id: 't1', team_name: 'Lindenblatt', motiv: null, motiv_name: null, saison: '2026', nummer: 13, eingetreten_am: '2026-12-01', aktuelle_saison: true }],
    };

    it('Konto mit eigenen Beiträgen (Ziel „Deins“): Suchband ist das Ziel, Satz da, kein „Deins“', () => {
      starten({ ...eigene, begruessung: true });
      sucheIstZiel();
      expect(el.querySelector('[data-testid="erste-begruessung"]')).not.toBeNull();
      for (const testid of ['deins', 'deins-blase', 'neues-zeile', 'deins-blase-neues', 'team-zeile']) {
        expect(el.querySelector(`[data-testid="${testid}"]`)).withContext(testid).toBeNull();
      }
      expect(gefuellt()).toBe(1);
    });

    it('dasselbe Konto ohne Begrüßung zeigt „Deins“ wie bisher', () => {
      starten(eigene);
      expect(el.querySelector('[data-testid="deins-blase"]')).not.toBeNull();
    });

    for (const [was, info] of [
      ['ein anderes Konto', { isAuthenticated: true, userId: 'alex', userName: 'Alex', claims: null }],
      ['abgemeldet', { isAuthenticated: false, userId: null, userName: null, claims: null }],
    ] as const) {
      it(`${was} bei offener Seite: Satz weg, Seite voll`, () => {
        starten({ ...lage, begruessung: true });
        (TestBed.inject(AuthService).userInfo$ as BehaviorSubject<UserInfo | null>).next(info);
        fixture.detectChanges();
        fixture.detectChanges();
        expect(el.querySelector('[data-testid="erste-begruessung"]')).toBeNull();
        expect(el.querySelector('app-start-raster')).not.toBeNull();
        expect(el.querySelector('#suche')!.getAttribute('aria-describedby')).not.toContain('erste-begruessung');
      });
    }

    it('der Satz beschreibt das Suchfeld, zusätzlich zu den Hinweisen', () => {
      starten({ ...lage, begruessung: true });
      const ids = el.querySelector('#suche')!.getAttribute('aria-describedby')!.split(' ');
      expect(ids[0]).toBe('erste-begruessung');
      expect(ids.length).toBe(3);
      expect(el.querySelector('#erste-begruessung')!.textContent!.trim()).toBe(ERSTE_BEGRUESSUNG);
    });

    it('speichert dabei nichts im Browser', () => {
      sessionStorage.removeItem('gutgesagt-besuch-gezaehlt-gesehen');
      const geraet = () => JSON.stringify([{ ...localStorage }, { ...sessionStorage }]);
      const vorher = geraet();
      starten({ ...lage, begruessung: true });
      fixture.destroy();
      expect(geraet()).toBe(vorher);
    });

    it('beim Verlassen setzt sie den Merker zurück: Der nächste Besuch ist wieder voll', () => {
      starten({ ...lage, begruessung: true });
      const merker = TestBed.inject(ErsteBegruessung);
      expect(merker.anstehend()).withContext('während des Besuchs').toBeTrue();
      fixture.destroy();
      expect(merker.anstehend()).toBeFalse();
      fixture = TestBed.createComponent(StartEinfachComponent);
      fixture.detectChanges();
      fixture.detectChanges();
      expect(fixture.nativeElement.querySelector('[data-testid="erste-begruessung"]')).toBeNull();
      expect(fixture.nativeElement.querySelector('app-start-raster')).not.toBeNull();
    });
  });

  // 16.12.2026: Die lange Beschriftung lief hier bei 360 px aus dem Feld; nur dieser Start nimmt am Handy die kurze
  it('das Suchfeld nimmt am Handy die kurze Beschriftung', () => {
    starten();
    expect(fixture.debugElement.query(By.directive(SearchComponent)).componentInstance.kurzAmHandy).toBeTrue();
  });

  it('speichert beim Öffnen nichts im Browser', () => {
    sessionStorage.removeItem('gutgesagt-besuch-gezaehlt-gesehen'); // sonst hinge es an der Reihenfolge der Tests
    localStorage.removeItem('gutgesagt-besuchszahl-letzter-besuch');
    const vorher = Object.keys(localStorage).filter((k) => k.startsWith('gutgesagt-'));
    starten();
    expect(Object.keys(localStorage).filter((k) => k.startsWith('gutgesagt-'))).toEqual(vorher);
  });

  // Finden 2 des Wegweisers (17.12.2026): Die Aussage des Tages ist das Ziel, die Suche verliert die gelbe Fläche
  it('mit Konto, Finden: Die Aussage des Tages ist das Ziel, die Suche steht leise darunter', () => {
    starten({ angemeldet: true, name: 'Kim', besuch: { erster_besuch: false }, spruch$: of({ spruch: 'Ohne Atomkraft gehen die Lichter aus.', antworten: true }) });
    const karte = el.querySelector('[data-testid="aktion-karte"]')!;
    expect(karte.classList).toContain('ziel');
    expect(text(karte, '.knopf')).toContain('Antwort holen');
    expect(el.querySelector('[data-testid="suche-karte"]')?.classList).not.toContain('such-band');
    expect(el.querySelector('[data-testid="heute-im-netz"]')).withContext('nicht noch einmal als Gespräch').toBeNull();
    expect(gefuellt()).toBe(1);
  });

  it('mit Konto, Finden, aber ohne Antworten zur Aussage des Tages: die Suche bleibt das Ziel', () => {
    starten({ angemeldet: true, besuch: { erster_besuch: false }, spruch$: of({ spruch: 'Neu im Netz.', antworten: false }) });
    expect(el.querySelector('[data-testid="aktion-karte"]')).toBeNull();
    expect(el.querySelector('[data-testid="suche-karte"]')?.classList).toContain('ziel');
  });

  // Navigation v1.9.0: Üben ist kein Ziel-Karte mehr, sondern der Primärknopf der Gruß-Blase
  it('mit Konto und offenem Häppchen: Üben ist der Primärknopf der Gruß-Blase, hell und nicht gelb', () => {
    starten({ angemeldet: true, name: 'Kim', besuch: { erster_besuch: false }, spruch$: of({ spruch: 'Neu im Netz.', antworten: false }) });
    const knopf = el.querySelector('[data-testid="ueben-blase"] [data-testid="ueben-knopf"]')!;
    expect(knopf.getAttribute('href')).toContain('/ueben');
    expect(knopf.getAttribute('href')).toContain('art=antworten');
    expect(knopf.classList).toContain('ueben');
    expect(knopf.textContent).toContain('1 Minute');
    expect(el.querySelector('[data-testid="ueben-karte"]')).withContext('keine Ziel-Karte mehr').toBeNull();
    expect(el.querySelector('[data-testid="ueben-zeile"]')).withContext('keine Üben-Zeile mehr').toBeNull();
    // Am Handy steht dann die Blase statt der Gruß-Zeile
    expect(el.querySelector('app-start-blase')?.classList).not.toContain('nur-breit');
    expect(el.querySelector('.gruss-schmal')).toBeNull();
  });

  it('Üben ist geschafft oder gibt es nicht: kein Knopf in der Blase', () => {
    starten({ angemeldet: true, geuebt: true, besuch: { erster_besuch: false } });
    expect(el.querySelector('[data-testid="ueben-blase"]')).toBeNull();
    fixture.destroy();
    TestBed.resetTestingModule();
    starten({ angemeldet: true, ohneHaeppchen: true, besuch: { erster_besuch: false } });
    expect(el.querySelector('[data-testid="ueben-blase"]')).toBeNull();
  });

  it('ohne Konto steht kein Üben-Knopf in der Blase, die Suche bleibt das Ziel', () => {
    starten();
    expect(el.querySelector('[data-testid="ueben-blase"]')).toBeNull();
    expect(el.querySelector('[data-testid="suche-karte"]')?.classList).toContain('ziel');
  });

  it('am Aktionstag und mit „Deins“ trägt die Blase nicht Üben', () => {
    starten({ angemeldet: true, besuch: { erster_besuch: false }, spruch$: of(AKTION) });
    expect(el.querySelector('[data-testid="ueben-blase"]')).toBeNull();
    fixture.destroy();
    TestBed.resetTestingModule();
    starten({ angemeldet: true, name: 'Kim Beispiel', besuch: { erster_besuch: false, neu_oeffentlich_gepostet: 1 } });
    expect(el.querySelector('[data-testid="ueben-blase"]')).toBeNull();
    expect(el.querySelector('[data-testid="deins-blase"]')).not.toBeNull();
  });

  it('keine Perlen mehr auf dem Start: kein Wegweiser, keine Mitschreiben-Karte', () => {
    starten({ angemeldet: true, besuch: { erster_besuch: false } });
    expect(el.querySelector('[data-testid="weg-zeile"]')).toBeNull();
    expect(el.querySelector('app-wegweiser')).toBeNull();
    expect(el.querySelector('[data-testid="fund-karte"]')).toBeNull();
  });

  it('am Handy trägt die Sprechblase Gruß und „Deins“', () => {
    starten({ angemeldet: true, name: 'Kim Beispiel', besuch: { erster_besuch: false, neu_oeffentlich_gepostet: 1 } });
    expect(el.querySelector('[data-testid="deins"]')?.classList).toContain('ziel');
    // Entscheidung Maintainer 16.12.2026: keine Gruß-Zeile, die Karte nur ab 900 px, die Blase auch am Handy
    const blase = el.querySelector('app-start-blase')!;
    expect(blase.classList).not.toContain('nur-breit');
    expect(blase.classList).toContain('mit-deins');
    expect(text(blase, '.slogan')).toBe('Hallo Kim!');
    expect(el.querySelector('.gruss-schmal')).toBeNull();
    expect(el.querySelector('[data-testid="deins"]')?.classList).toContain('nur-breit');
    const inBlase = blase.querySelector('[data-testid="deins-blase"]')!;
    expect(inBlase.classList).toContain('nur-schmal');
    expect(text(inBlase, 'h2')).toBe('Deins');
    expect(inBlase.querySelector('ul')?.getAttribute('role')).toBe('list');
    expect(inBlase.querySelectorAll('[data-testid="deins-chip"]').length).toBe(1);
    const chip = inBlase.querySelector('[data-testid="deins-chip"]')!;
    expect(text(chip, '[aria-hidden="true"]')).toBe('📣 1× gepostet');
    expect(text(chip, '.visually-hidden')).toBe('Deine Antwort wurde einmal öffentlich gepostet.');
    const knopf = inBlase.querySelector<HTMLAnchorElement>('[data-testid="deins-blase-knopf"]')!;
    expect(knopf.textContent).toContain('Deins ansehen');
    expect(knopf.getAttribute('href')).toBe('/contributions');
  });

  // Anlass Startseite am Handy (16.12.2026): keine eigene Karte unter der Blase, keine allein umbrechende Zahl
  it('am Handy steht „Seit deinem letzten Besuch“ als Zeile in der Blase, die Karte nur ab 900 px', () => {
    starten({
      angemeldet: true,
      name: 'Kim Beispiel',
      besuch: { erster_besuch: false, neu_oeffentlich_gepostet: 1, antworten_auf_eigene_aussagen: 1 },
    });
    const zeile = el.querySelector<HTMLAnchorElement>('app-start-blase [data-testid="deins-blase-neues"]')!;
    expect(zeile.textContent).toContain('Seit deinem letzten Besuch:');
    expect(zeile.textContent).toContain('1 neue Antwort');
    const karten = Array.from(el.querySelectorAll('[data-testid="neues-zeile"]'));
    expect(karten.length).toBe(1);
    expect(karten[0].classList).toContain('nur-breit');
  });

  it('nur ein wartendes Fundstück: die Blase nennt es und führt zum Ausformulieren, ohne Zahlen', () => {
    starten({
      angemeldet: true,
      name: 'Kim Beispiel',
      beitraege: [],
      einwuerfe: [{ id: 'alt', content: 'Lastenräder sind nur was für Reiche.', status: 'open', created_at: '2026-12-01T00:00:00Z' }],
      besuch: { erster_besuch: false },
    });
    const inBlase = el.querySelector('app-start-blase [data-testid="deins-blase"]')!;
    expect(inBlase.querySelector('[data-testid="deins-chip"]')).toBeNull();
    expect(text(inBlase, '[data-testid="deins-blase-einwurf"]')).toBe('Dein Fundstück „Lastenräder sind nur was für Reiche.“ wartet.');
    const knopf = inBlase.querySelector('[data-testid="deins-blase-knopf"]')!;
    expect(knopf.getAttribute('href')).toBe('/destillieren/alt');
    expect(knopf.textContent?.replace(/\s+/g, ' ').trim()).toBe('Antwort schreiben');
  });

  it('ohne Konto trägt die Blase kein „Deins“', () => {
    starten();
    expect(el.querySelector('app-start-blase')?.classList).not.toContain('mit-deins');
    expect(el.querySelector('[data-testid="deins-blase"]')).toBeNull();
  });

  it('mit Konto dreht der Daumen erst, wenn die Seite die Sprechblase zeigt; der Gruß steht dann ohne Einblenden da', fakeAsync(() => {
    const eigene = new Subject<object>();
    starten({ angemeldet: true, name: 'Kim Beispiel', besuch: { erster_besuch: false }, eigene$: eigene, blaseNeu: true });
    const stand = TestBed.inject(StartBlaseStand);
    const blase = el.querySelector<HTMLElement>('app-start-blase')!;
    const hand = () => blase.querySelector<SVGGElement>('.siegel-hand')!.style.transform;
    tick(1000);
    fixture.detectChanges();
    expect([blase.classList.contains('wartet'), hand(), stand.gelaufen]).toEqual([true, 'rotate(90deg)', false]);
    eigene.next({ results: [], results_count: 0, total_records_count: 0 });
    fixture.detectChanges();
    fixture.detectChanges();
    expect([blase.classList.contains('wartet'), hand(), stand.gelaufen]).toEqual([false, 'rotate(90deg)', true]);
    expect(getComputedStyle(blase.querySelector('.text')!).transitionDuration).toBe('0s');
    tick(0);
    fixture.detectChanges();
    expect(hand()).toBe('rotate(0deg)');
    fixture.destroy();
    discardPeriodicTasks();
    flush();
  }));

  // Navigation v1.9.0: die Perlen wohnen in der unteren Leiste und im Kopf, nicht mehr auf dem Start
  it('mit Konto steht kein Wegweiser mehr auf dem Start, auch nicht mit einem Vermerk des früheren „×“', () => {
    localStorage.setItem(WEG_AUSGEBLENDET_SCHLUESSEL, '1');
    starten({ angemeldet: true, name: 'Kim', besuch: { erster_besuch: false } });
    expect(el.querySelector('[data-testid="weg-zeile"]')).toBeNull();
    expect(gefuellt()).toBe(1);
  });

  describe('Worum geht’s? (Themen-Reihe, Entwurf start-karten V1, 17.12.2026)', () => {
    const beet = (schluessel: string, name: string, antworten: number) => ({ schluessel, name, motiv: `themen/${schluessel}.svg`, antworten, ohne_antwort: 0 });
    const garten = () => TestBed.inject(HttpTestingController).expectOne((r) => r.url.endsWith('/api/v1/search/garten'));

    it('fünf Themen mit den meisten Antworten unter der Suche, je Motiv (dekorativ) und Name, dazu „Alle Themen“', () => {
      starten();
      const reihe = el.querySelector('[data-testid="themen-reihe"]')!;
      expect(reihe.classList).toContain('laedt');
      garten().flush({ beete: [beet('wohnen', 'Wohnen', 3), beet('klima', 'Klima', 40), beet('europa', 'Europa', 0), beet('verkehr', 'Verkehr', 12), beet('bildung', 'Bildung', 5), beet('soziales', 'Soziales', 7), beet('digitales', 'Digitales', 2)] });
      fixture.detectChanges();
      expect(reihe.classList).not.toContain('laedt');
      expect(text(reihe, 'h2')).toBe('Worum geht’s?');
      expect(reihe.querySelector('ul')?.getAttribute('role')).toBe('list');
      const themen = Array.from(reihe.querySelectorAll<HTMLAnchorElement>('[data-testid="thema"]'));
      expect(themen.map((a) => a.textContent?.trim())).toEqual(['Klima', 'Verkehr', 'Soziales', 'Bildung', 'Wohnen']);
      expect(themen.every((a) => a.querySelector('img')?.getAttribute('alt') === '')).toBeTrue();
      expect(new URL(themen[0].href).pathname).toBe('/thema/klima');
      const alle = reihe.querySelector<HTMLAnchorElement>('[data-testid="alle-themen"]')!;
      expect(alle.textContent?.trim()).toBe('Alle Themen');
      expect(alle.getAttribute('href')).toBe('/garten');
      // Die Reihe nimmt dem einen Ziel nichts: kein gefüllter Knopf darin
      expect(reihe.querySelector('.knopf, button')).toBeNull();
      expect(gefuellt()).toBe(1);
    });

    it('ohne Antwort der Gartenansicht die feste Liste', () => {
      starten();
      garten().flush('x', { status: 500, statusText: 'Fehler' });
      fixture.detectChanges();
      expect(Array.from(el.querySelectorAll('[data-testid="thema"]')).map((a) => a.textContent?.trim())).toEqual([
        'Klima', 'Energie und Heizen', 'Migration', 'Soziales', 'Verkehr',
      ]);
    });

    it('steht direkt unter der Suche, vor „Frisch aus der Community“', () => {
      starten({ frisch: [antwort('a'), antwort('b')] });
      const folge = Array.from(el.querySelectorAll('[data-testid="suche-karte"], [data-testid="themen-reihe"], [data-testid="community"]')).map((e) => e.getAttribute('data-testid'));
      expect(folge).toEqual(['suche-karte', 'themen-reihe', 'community']);
    });
  });

  it('keine Spiel-Zähler auf dem Start: keine Serie, kein Spickzettel, kein Saisonziel', () => {
    starten({ geuebt: true });
    expect(el.textContent).not.toMatch(/in Folge|Spickzettel|Saisonziel|Level|Punkte/);
  });

  it('mit Konto: Karte „Deins“ mit Lohn und ältestem offenen Einwurf ist das Ziel', () => {
    starten({
      angemeldet: true,
      zuletzt: true,
      beitraege: [{ id: 'b1', title: 'Tempolimit hilft', nutzung_letzte_7_tage: 3, usage_count: 5 }],
      einwuerfe: [
        { id: 'neu', content: 'Neuer Satz', status: 'open', created_at: new Date().toISOString() },
        { id: 'alt', content: 'Lastenräder sind nur was für Reiche.', status: 'open', created_at: '2026-12-01T00:00:00Z' },
      ],
      besuch: { nutzung_seit_letztem_besuch: 2, neu_oeffentlich_gepostet: 2, antworten_auf_eigene_aussagen: 1, neue_einwuerfe: 6, neue_beitraege: 9, erster_besuch: false },
    });
    expect(el.querySelector('[data-testid="deins"]')?.classList).toContain('ziel');
    // Wirkung nach außen zuerst (Wirkungs-Echo), dann die Nutzung
    const lohn = Array.from(el.querySelectorAll('[data-testid="deins-lohn"]')).map((p) => p.textContent?.trim());
    expect(lohn[0]).toBe('Deine Antwort wurde 2-mal öffentlich gepostet.');
    expect(lohn[1]).toContain('„Tempolimit hilft“ wurde diese Woche 3-mal genutzt');
    expect(text(el, '[data-testid="deins-einwurf"]')).toContain('Lastenräder');
    expect(el.querySelector('[data-testid="deins-knopf"]')?.getAttribute('href')).toBe('/destillieren/alt');
    // Mit Neuem spricht „Deins“ als Eigenes: Einladungen warten
    expect(TestBed.inject(BuehneService).frei('app-installieren', 'einladung')).toBeFalse();
    // Echo und Nutzung stehen schon in „Deins“; Fundstücke und Beiträge anderer sind kein Lohn
    expect(text(el, '[data-testid="neues-zeile"]')).toContain('Seit deinem letzten Besuch: 1 neue Antwort');
    expect(text(el, '[data-testid="neues-zeile"]')).not.toMatch(/Fundstück|Beitr|Nutzung|gepostet/);
    expect(gefuellt()).toBe(1);
  });

  it('mit Konto nur ein wartender Einwurf: „Deins“ ist das Ziel mit Ring, ohne Ruf auf der Bühne', () => {
    starten({
      angemeldet: true,
      zuletzt: true,
      beitraege: [],
      einwuerfe: [{ id: 'alt', content: 'Lastenräder sind nur was für Reiche.', status: 'open', created_at: '2026-12-01T00:00:00Z' }],
      besuch: { erster_besuch: false, nutzung_seit_letztem_besuch: 2 },
    });
    expect(el.querySelector('[data-testid="deins"]')?.classList).toContain('ziel');
    expect(el.querySelector('[data-testid="deins-lohn"]')).toBeNull();
    expect(el.querySelector('.einfach')?.classList).toContain('mit-ring');
    expect(TestBed.inject(BuehneService).frei('app-installieren', 'einladung')).toBeTrue();
    // Ohne Lohn zeigt „Deins“ keine Nutzung: die Zeile nennt sie
    expect(text(el, '[data-testid="neues-zeile"]')).toContain('2 Nutzungen');
  });

  it('mit Konto ohne Eigenes schweigt „Seit deinem letzten Besuch“ ganz, auch bei neuen Fundstücken', () => {
    starten({ angemeldet: true, zuletzt: true, beitraege: [], einwuerfe: [], besuch: { erster_besuch: false, neue_einwuerfe: 6, neue_beitraege: 9 } });
    expect(el.querySelector('[data-testid="neues-zeile"]')).toBeNull();
    expect(el.querySelector('[data-testid="deins"]')).toBeNull();
  });

  it('mit Team der laufenden Saison steht die stille Team-Zeile unter der Suche', () => {
    starten({
      angemeldet: true,
      teams: [{ id: 't1', team_name: 'Lindenblatt', motiv: null, motiv_name: null, saison: '2026', nummer: 13, eingetreten_am: '2026-12-01', aktuelle_saison: true }],
    });
    const zeile = el.querySelector('[data-testid="team-zeile"]');
    expect(zeile?.textContent).toContain('Lindenblatt');
    expect(zeile?.textContent).not.toContain('13');
    // Nach der Suche im Seitenfluss
    const suche = el.querySelector('[data-testid="suche-karte"]')!;
    expect(suche.compareDocumentPosition(zeile!) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  it('ohne Team keine Team-Zeile', () => {
    starten({ angemeldet: true, teams: [] });
    expect(el.querySelector('[data-testid="team-zeile"]')).toBeNull();
  });

  it('mit Konto ohne eigene Einwürfe und ohne Wirkung keine Karte „Deins“', () => {
    starten({ angemeldet: true, beitraege: [{ id: 'b1', title: 'x', nutzung_letzte_7_tage: 0 }], einwuerfe: [] });
    expect(el.querySelector('[data-testid="deins"]')).toBeNull();
  });

  const antwort = (id: string) => ({ id, result_type: 'commentary', title: `Titel ${id}`, text: `Antwort ${id}`, aussage: { text: `Aussage ${id}` } });

  it('Community: Aussage und Antwort als Gespräch, am Handy nur das erste; der Link nennt den Titel', () => {
    starten({ frisch: [antwort('a'), antwort('b'), antwort('c')] });
    const g = el.querySelectorAll('[data-testid="gespraech"]');
    expect(g.length).toBe(2);
    expect(g[0].classList).not.toContain('nur-breit');
    expect(g[1].classList).toContain('nur-breit');
    expect(g[0].textContent).toContain('Aussage a');
    expect(g[0].textContent).toContain('Antwort a');
    // Zuletzt ergänzt als Sprechblasen (wie v1.8.0): Aussage links, Antwort rechts, darunter der Link
    expect(text(g[0], 'a')).toBe('Antwort ansehen: Titel a');
    expect(g[0].querySelector('a')?.getAttribute('href')).toBe('/beitrag/a');
    // Jedes Gespräch liegt auf einer weißen Karte (Radius und Fläche wie die Themen-Kacheln), der Link mit darin
    const stil = getComputedStyle(g[0]);
    expect(stil.borderRadius).toBe('18px');
    expect(stil.backgroundColor).not.toBe('rgba(0, 0, 0, 0)');
    expect(stil.paddingLeft).toBe('12px');
    expect(g[0].contains(g[0].querySelector('a'))).toBeTrue();
    // Ist die Suche das Ziel, stehen die Beispiele ganz unten, solange das Raster dünn ist
    expect(el.querySelector('.inhalt > :last-child [data-testid="beispiele"]')).not.toBeNull();
    // Nackte Reihe, keine Karte: Karte heißt „hier tust du etwas“
    expect(el.querySelector('[data-testid="beispiele"]')!.classList).not.toContain('karte');
    // Die Kacheln tragen Grund und Schatten wie die Themen, sonst verschwinden sie auf dem Seitengrund
    const kachel = getComputedStyle(el.querySelector('.beispiel')!);
    const thema = getComputedStyle(el.querySelector('a.thema')!);
    expect(kachel.backgroundColor).toBe(thema.backgroundColor);
    expect(thema.boxShadow).toBe(kachel.boxShadow);
    expect(kachel.boxShadow).not.toBe('none');
    expect(gefuellt()).toBe(1);
  });

  it('dünne Datenlage: Beispielaussagen stehen auch mit anderem Ziel da und suchen ihren Satz', () => {
    starten({ angemeldet: true, besuch: { erster_besuch: false }, einwuerfe: [{ id: 'f', content: null, url: 'https://www.instagram.com/p/1/', status: 'open', created_at: new Date().toISOString() }] });
    expect(el.querySelector('[data-testid="community"]')).toBeNull();
    const links = el.querySelectorAll<HTMLAnchorElement>('[data-testid="beispiele"] a');
    expect(links.length).toBe(3);
    expect(new URL(links[0].href).searchParams.get('searchQuery')).toContain('Heizung');
    expect(text(el, '[data-testid="deins-einwurf"]')).toContain('Dein Fundstück von Instagram wartet.');
  });

  it('keine Beispiele, wenn ein anderes Ziel dran ist und zwei ganze Gespräche da sind', () => {
    starten({ angemeldet: true, besuch: { erster_besuch: false }, spruch$: of({ spruch: 'Ohne Atomkraft gehen die Lichter aus.', antworten: true }), frisch: [antwort('a'), antwort('b')] });
    expect(el.querySelector('[data-testid="beispiele"]')).toBeNull();
  });

  it('genug Antworten: Das Raster ersetzt „Zum Ausprobieren“ und wiederholt nichts von oben', () => {
    starten({ frisch: Array.from('abcdefghijklmn', (id) => antwort(id)) });
    expect(el.querySelectorAll('.kachel').length).toBe(3);
    expect(el.querySelector('[data-testid="beispiele"]')).toBeNull();
    const oben = Array.from(el.querySelectorAll('[data-testid="gespraech"] a')).map((a) => a.getAttribute('href'));
    const raster = Array.from(el.querySelectorAll('.kachel a')).map((a) => a.getAttribute('href'));
    expect(oben).toEqual(['/beitrag/a', '/beitrag/b']);
    expect(raster.filter((h) => oben.includes(h))).toEqual([]);
    expect(gefuellt()).toBe(1);
  });

  it('auch eine lange, oben gekürzte Aussage steht nicht noch einmal im Raster', () => {
    const lang = { text: 'Sehr lange Aussage '.repeat(12) };
    starten({ frisch: [{ ...antwort('a'), aussage: lang }, antwort('b'), { ...antwort('c'), aussage: lang }, ...Array.from('defgh', (id) => antwort(id))] });
    const raster = Array.from(el.querySelectorAll('.kachel a')).map((a) => a.getAttribute('href'));
    expect(raster).toContain('/beitrag/d');
    expect(raster).not.toContain('/beitrag/c');
  });

  it('sind alle Beispiele schon beantwortet, bleibt keine leere Karte „Zum Ausprobieren“', () => {
    starten({ frisch: HOT_TAKES.map((h, i) => ({ ...antwort(`h${i}`), aussage: { text: h.aussage } })) });
    expect(el.querySelector('.raster')).not.toBeNull();
    expect(el.querySelector('[data-testid="beispiele"]')).toBeNull();
  });

  it('zu späte Beiträge neben der Aussage der Woche: kein Gespräch mehr, aber das Raster', fakeAsync(() => {
    const spaet = new Subject<object>();
    starten({ frisch$: spaet, spruch$: of({ spruch: 'Da', antworten: true, anlass_titel: null }) });
    tick(START_WARTEZEIT_MS);
    fixture.detectChanges();
    spaet.next({ results_count: 5, results: Array.from('abcde', (id) => antwort(id)) });
    fixture.detectChanges();
    fixture.detectChanges();
    expect(el.querySelector('[data-testid="gespraech"]')).toBeNull();
    expect(el.querySelectorAll('.kachel').length).toBe(3);
    fixture.destroy();
  }));

  it('Die Gespräche wählen nur aus den zehn neuesten, auch wenn die Seite mehr lädt', () => {
    starten({ frisch: [...Array.from({ length: 10 }, (_, i) => ({ ...antwort(`p${i}`), result_type: 'post' })), antwort('a'), antwort('b')] });
    expect(el.querySelector('[data-testid="community"]')?.textContent ?? '').not.toContain('Aussage a');
  });

  // Themen-Reihe (Entwurf start-karten V1, 17.12.2026): drei Kacheln, Üben steht nur noch im Wegweiser
  it('Üben steht nicht mehr im Raster', () => {
    starten({ frisch: Array.from('abcdefghijk', (id) => antwort(id)) });
    expect(el.querySelectorAll('.kachel').length).toBe(3);
    expect(el.querySelector('[data-testid="kachel-ueben"]')).toBeNull();
  });

  it('das Raster steht auch mit Konto da', () => {
    starten({ angemeldet: true, besuch: { erster_besuch: false }, frisch: Array.from('abcdefghijk', (id) => antwort(id)) });
    expect(el.querySelectorAll('.kachel').length).toBe(3);
  });

  it('„Frisch“ heißt es nur mit einem Beitrag der letzten 7 Tage, sonst „Zuletzt ergänzt“', () => {
    starten({ frisch: [{ ...antwort('a'), created: new Date().toISOString() }] });
    expect(text(el, '#community-titel')).toBe('Frisch aus der Community');
    fixture.destroy();
    TestBed.resetTestingModule();
    starten({ frisch: [{ ...antwort('a'), created: '2026-01-01T00:00:00Z' }] });
    expect(text(el, '#community-titel')).toBe('Zuletzt ergänzt');
  });

  it('lädt die Community noch, stehen keine Beispiele da; schlägt der Abruf fehl, stehen sie da', () => {
    starten({ frisch$: NEVER });
    expect(el.querySelector('[data-testid="beispiele"]')).toBeNull();
    fixture.destroy();
    TestBed.resetTestingModule();
    starten({ frisch$: throwError(() => new Error('500')) });
    expect(el.querySelector('[data-testid="beispiele"]')).not.toBeNull();
  });

  describe('nach einem Ausfall lädt die Seite von selbst nach', () => {
    const AUSFALL = throwError(() => ({ status: 503 }));

    it('Community: Gespräche und Raster erscheinen, danach fragt sie nicht weiter', fakeAsync(() => {
      const antworten: Observable<object>[] = [AUSFALL, AUSFALL, of({ results: ['a', 'b', 'c', 'd', 'e'].map(antwort) })];
      let abrufe = 0;
      // Wie übers Netz: Die Antwort kommt erst nach dem Aufbau der Seite
      starten({ frisch$: defer(() => { const antwort$ = antworten[abrufe++]; return timer(1).pipe(switchMap(() => antwort$)); }) });
      tick(1);
      fixture.detectChanges();
      expect(abrufe).toBe(1);
      expect(el.querySelector('[data-testid="community"]')).toBeNull();

      tick(WIEDERHOLUNG_MS[0] * 1.3);
      expect(abrufe).toBe(2);
      tick(WIEDERHOLUNG_MS[1] * 1.3);
      fixture.detectChanges();
      tick();
      fixture.detectChanges();
      expect(el.querySelectorAll('[data-testid="gespraech"]').length).toBe(2);
      // Das Raster darunter füllt sich mit, ohne die zwei Gespräche
      expect(el.querySelectorAll('app-start-raster .kachel').length).toBeGreaterThanOrEqual(3);

      tick(WIEDERHOLUNG_MS[4] * 1.3);
      expect(abrufe).toBe(3);
      fixture.destroy();
      discardPeriodicTasks();
    }));

    it('„Deins“ erscheint unter der Suche, nicht über dem Feld, in das schon jemand tippt', fakeAsync(() => {
      const eigene = [{ id: 'b1', title: 'Wärmepumpe', nutzung_letzte_7_tage: 3 }];
      const antworten: Observable<object>[] = [AUSFALL, of({ results: eigene })];
      let abrufe = 0;
      starten({ angemeldet: true, besuch: { erster_besuch: false }, eigene$: defer(() => antworten[abrufe++]) });
      expect(el.querySelector('[data-testid="suche-karte"]')?.classList).toContain('ziel');
      expect(el.querySelector('[data-testid="deins"]')).toBeNull();

      tick(WIEDERHOLUNG_MS[0] * 1.3);
      fixture.detectChanges();

      const deins = el.querySelector('[data-testid="deins"]')!;
      const suche = el.querySelector('[data-testid="suche-karte"]')!;
      expect(text(deins, '[data-testid="deins-lohn"]')).toContain('Wärmepumpe');
      expect(suche.classList).toContain('ziel');
      expect(suche.compareDocumentPosition(deins) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
      fixture.destroy();
      discardPeriodicTasks();
    }));

    it('Häppchen der Woche: kommt es nach, schiebt sich kein Üben-Knopf in die Blase, die Suche bleibt, wo sie ist', fakeAsync(() => {
      const antworten: Observable<object>[] = [AUSFALL, of(woche())];
      let abrufe = 0;
      starten({ angemeldet: true, besuch: { erster_besuch: false }, frisch: [antwort('a')], woche$: defer(() => antworten[abrufe++]) });
      expect(el.querySelector('[data-testid="ueben-knopf"]')).toBeNull();
      const vorher = Array.from(el.querySelectorAll('.inhalt > .karte')).map((k) => k.getAttribute('data-testid'));
      const oben = vorher.slice(0, vorher.indexOf('suche-karte') + 1);

      tick(WIEDERHOLUNG_MS[0] * 1.3);
      fixture.detectChanges();

      // Einmal fragt auch der Punkt an „Üben“ in der Navigation
      expect(abrufe).toBe(3);
      expect(el.querySelector('[data-testid="ueben-knopf"]')).toBeNull();
      const nachher = Array.from(el.querySelectorAll('.inhalt > .karte')).map((k) => k.getAttribute('data-testid'));
      expect(nachher.slice(0, oben.length)).toEqual(oben);
      fixture.destroy();
      discardPeriodicTasks();
    }));

    it('Aussage des Tages: sie kommt nach, als Gespräch unter der Suche, nie als Ziel darüber', fakeAsync(() => {
      const antworten: Observable<object | null>[] = [AUSFALL, of(AKTION)];
      let abrufe = 0;
      starten({ frisch: [antwort('a')], spruch$: defer(() => antworten[abrufe++]) });
      expect(el.querySelector('[data-testid="heute-im-netz"]')).toBeNull();

      tick(WIEDERHOLUNG_MS[0] * 1.3);
      fixture.detectChanges();

      expect(abrufe).toBe(2);
      expect(el.querySelector('[data-testid="aktion-karte"]')).toBeNull();
      expect(el.querySelector('[data-testid="suche-karte"]')?.classList).toContain('ziel');
      expect(el.querySelector('[data-testid="heute-im-netz"]')).not.toBeNull();
      fixture.destroy();
      discardPeriodicTasks();
    }));

    it('Besuch: kommt die Antwort erst nach der Wartezeit, steht „Deins“ mit ihr unter der Suche', fakeAsync(() => {
      starten({ angemeldet: true, beitraege: [{ id: 'b1', title: 'Wärmepumpe', nutzung_letzte_7_tage: 3 }] });
      tick(START_WARTEZEIT_MS);
      fixture.detectChanges();
      expect(el.querySelector('[data-testid="suche-karte"]')?.classList).toContain('ziel');

      TestBed.inject(UsageTrackingService).besuchStand$.next({ nutzung_seit_letztem_besuch: 0, erster_besuch: false, neu_oeffentlich_gepostet: 2 } as BesuchResponse);
      fixture.detectChanges();

      const deins = el.querySelector('[data-testid="deins"]')!;
      const suche = el.querySelector('[data-testid="suche-karte"]')!;
      expect(text(deins, '[data-testid="deins-lohn"]')).toContain('2-mal öffentlich gepostet');
      expect(suche.classList).toContain('ziel');
      expect(suche.compareDocumentPosition(deins) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
      fixture.destroy();
      discardPeriodicTasks();
    }));
  });

  it('die Gespräche warten kurz auf die Aussage des Tages; kommt sie zu spät, springt nichts mehr um', fakeAsync(() => {
    const spaet = new Subject<object | null>();
    starten({ frisch: [antwort('a')], spruch$: spaet });
    expect(el.querySelector('[data-testid="community"]')).toBeNull();
    tick(START_WARTEZEIT_MS);
    fixture.detectChanges();
    expect(el.querySelectorAll('[data-testid="gespraech"]').length).toBe(1);
    spaet.next({ spruch: 'Zu spät', antworten: true });
    fixture.detectChanges();
    expect(el.querySelector('[data-testid="heute-im-netz"]')).toBeNull();
    fixture.destroy();
  }));

  it('Ring am Ziel: endet nach 8 s, kommt in diesem App-Start nicht wieder', fakeAsync(() => {
    starten({ frisch: [antwort('a'), antwort('b'), antwort('c')], spruch$: of({ spruch: 'Aussage a!', antworten: true, anlass_titel: 'x' }) });
    expect(el.querySelector('.einfach')?.classList).toContain('mit-ring');
    tick(RING_DAUER_MS - 100);
    fixture.detectChanges();
    expect(el.querySelector('.einfach')?.classList).toContain('mit-ring');
    tick(200);
    fixture.detectChanges();
    expect(el.querySelector('.einfach')?.classList).not.toContain('mit-ring');
    expect(TestBed.inject(RingMerker).vorbei()).toBeTrue();
    fixture.destroy();
    discardPeriodicTasks();
    flush();
  }));

  it('Ring am Ziel: endet beim ersten Scrollen', fakeAsync(() => {
    starten({ frisch: [antwort('a'), antwort('b'), antwort('c')], spruch$: of({ spruch: 'Aussage a!', antworten: true, anlass_titel: 'x' }) });
    expect(el.querySelector('.einfach')?.classList).toContain('mit-ring');
    window.dispatchEvent(new Event('scroll'));
    fixture.detectChanges();
    expect(el.querySelector('.einfach')?.classList).not.toContain('mit-ring');
    fixture.destroy();
    discardPeriodicTasks();
    flush();
  }));

  const AKTION = { spruch: 'Aussage a!', antworten: true, anlass_titel: '❄️ Eis am Windrad' };

  it('Aktionstag: Die Aussage des Tages ist das Ziel und steht nicht noch einmal als Gespräch darunter', () => {
    starten({ frisch: [antwort('a'), antwort('b'), antwort('c')], spruch$: of(AKTION) });
    const karte = el.querySelector<HTMLElement>('[data-testid="aktion-karte"]')!;
    expect(karte.classList).toContain('ziel');
    expect(text(karte, '.titel')).toBe('Heute im Netz: ❄️ Eis am Windrad');
    expect(text(karte, '.aussage-text')).toBe('„Aussage a!“');
    const knopf = karte.querySelector('a')!;
    expect(knopf.textContent?.trim()).toBe('Antwort ansehen: Aussage a!');
    expect(new URL(knopf.href).searchParams.get('searchQuery')).toBe('Aussage a!');
    expect(gefuellt()).toBe(1);
    expect(el.querySelector('.einfach')?.classList).toContain('mit-ring');
    expect(karte.nextElementSibling?.getAttribute('data-testid')).toBe('suche-karte');
    expect(el.querySelector('[data-testid="heute-im-netz"]')).toBeNull();
    const g = Array.from(el.querySelectorAll('[data-testid="gespraech"]'));
    expect(g.map((x) => text(x, '.aussage-text'))).toEqual(['„Aussage b“', '„Aussage c“']);
    expect(g[0].classList).not.toContain('nur-breit');
  });

  it('Aktionstag mit Konto: „Deins“ und „Seit deinem letzten Besuch“ stehen leise unter der Suche', () => {
    starten({
      angemeldet: true,
      zuletzt: true,
      einwuerfe: [{ id: 'alt', content: 'Lastenräder', status: 'open', created_at: '2026-12-01T00:00:00Z' }],
      besuch: { erster_besuch: false, nutzung_seit_letztem_besuch: 2 },
      spruch$: of(AKTION),
    });
    const reihe = Array.from(el.querySelectorAll('.inhalt > .karte')).map((k) => k.getAttribute('data-testid'));
    expect(reihe.slice(0, 4)).toEqual(['aktion-karte', 'suche-karte', 'deins', 'neues-zeile']);
    expect(el.querySelectorAll('[data-testid="neues-zeile"]').length).toBe(1);
    expect(el.querySelector('[data-testid="deins"]')?.classList).not.toContain('ziel');
    // Nicht das Ziel: „Deins“ bleibt Karte, die Blase am Handy aus
    expect(el.querySelector('app-start-blase')?.classList).toContain('nur-breit');
    expect(el.querySelector('[data-testid="deins-blase"]')).toBeNull();
    expect(el.querySelector('[data-testid="deins"]')?.classList).not.toContain('nur-breit');
    expect(gefuellt()).toBe(1);
  });

  it('Aktionstag ohne sichere Antwort: die normale Zielregel, die Aussage bleibt das erste Gespräch', () => {
    for (const antworten of [false, null]) {
      starten({ spruch$: of({ ...AKTION, antworten }) });
      expect(el.querySelector('[data-testid="aktion-karte"]')).toBeNull();
      expect(el.querySelector('[data-testid="suche-karte"]')?.classList).toContain('ziel');
      expect(el.querySelector('[data-testid="heute-im-netz"]')).not.toBeNull();
      fixture.destroy();
      TestBed.resetTestingModule();
    }
  });

  it('solange die Aussage des Tages lädt, ist die Suche schon das Ziel, ein anderes wartet kurz; danach springt nichts mehr', fakeAsync(() => {
    const spaet = new Subject<object | null>();
    starten({ angemeldet: true, besuch: { erster_besuch: false }, spruch$: spaet });
    // Mit Konto ist die Suche schon das Ziel, solange die Aussage des Tages lädt
    expect(el.querySelector('[data-testid="suche-karte"]')?.classList).toContain('ziel');
    tick(START_WARTEZEIT_MS);
    fixture.detectChanges();
    expect(el.querySelector('[data-testid="suche-karte"]')?.classList).toContain('ziel');
    fixture.destroy();
    TestBed.resetTestingModule();
    starten({ spruch$: spaet });
    expect(el.querySelector('[data-testid="suche-karte"]')?.classList).toContain('ziel');
    tick(START_WARTEZEIT_MS);
    fixture.detectChanges();
    expect(el.querySelector('[data-testid="suche-karte"]')?.classList).toContain('ziel');
    spaet.next(AKTION);
    fixture.detectChanges();
    expect(el.querySelector('[data-testid="aktion-karte"]')).toBeNull();
    fixture.destroy();
  }));

  it('wer schon tippt, bevor die Aussage des Tages da ist, behält das Feld, wo es ist', () => {
    const spaet = new Subject<object | null>();
    starten({ spruch$: spaet });
    el.querySelector('#suche')!.dispatchEvent(new Event('input', { bubbles: true }));
    spaet.next(AKTION);
    fixture.detectChanges();
    expect(el.querySelector('[data-testid="aktion-karte"]')).toBeNull();
    expect(el.querySelector('[data-testid="suche-karte"]')?.classList).toContain('ziel');
    expect(el.querySelector('[data-testid="heute-im-netz"]')).not.toBeNull();
  });

  it('wer vor den eigenen Daten schon tippt, bekommt keine Karte mehr darüber; „Deins“ steht dann unter der Suche', () => {
    const eigene = new Subject<object>();
    starten({ angemeldet: true, zuletzt: true, eigene$: eigene, einwuerfe: [{ id: 'alt', content: 'Lastenräder', status: 'open', created_at: '2026-12-01T00:00:00Z' }], besuch: { erster_besuch: false, nutzung_seit_letztem_besuch: 2 }, spruch$: of(AKTION) });
    expect(el.querySelector('[data-testid="suche-karte"]')?.classList).not.toContain('knapp');
    el.querySelector('#suche')!.dispatchEvent(new Event('input', { bubbles: true }));
    eigene.next({ results: [], results_count: 0, total_records_count: 0 });
    fixture.detectChanges();
    const reihe = Array.from(el.querySelectorAll('.inhalt > .karte')).map((k) => k.getAttribute('data-testid'));
    expect(reihe.slice(0, 3)).toEqual(['suche-karte', 'deins', 'neues-zeile']);
    expect(gefuellt()).toBe(1);
  });

  it('mit Konto wartet die Blase auf das Häppchen, der Üben-Knopf springt nicht dazu', fakeAsync(() => {
    const laedt = new Subject<object>();
    const lage: Lage = { angemeldet: true, besuch: { erster_besuch: false }, spruch$: of({ spruch: 'Neu im Netz.', antworten: false }) };
    starten({ ...lage, woche$: laedt });
    expect(el.querySelector('.inhalt .ziel')).toBeNull();
    laedt.next(woche());
    fixture.detectChanges();
    expect(el.querySelector('[data-testid="ueben-knopf"]')).not.toBeNull();
    fixture.destroy();
    TestBed.resetTestingModule();
    starten({ ...lage, woche$: NEVER });
    tick(START_WARTEZEIT_MS);
    fixture.detectChanges();
    expect(el.querySelector('[data-testid="suche-karte"]')?.classList).toContain('ziel');
    expect(el.querySelector('[data-testid="ueben-knopf"]')).toBeNull();
    fixture.destroy();
    TestBed.resetTestingModule();
    const spaet = new Subject<object>();
    starten({ ...lage, woche$: spaet });
    tick(START_WARTEZEIT_MS);
    spaet.next(woche());
    fixture.detectChanges();
    expect(el.querySelector('[data-testid="ueben-knopf"]')).withContext('spätes Häppchen').toBeNull();
    expect(el.querySelector('[data-testid="suche-karte"]')?.classList).toContain('ziel');
    fixture.destroy();
  }));

  it('wer das feststehende Ziel Suche anfasst, behält es, auch wenn „Üben“ später dran wäre', () => {
    starten({});
    expect(el.querySelector('.inhalt .ziel')?.getAttribute('data-testid')).toBe('suche-karte');
    el.querySelector('#suche')!.dispatchEvent(new Event('input', { bubbles: true }));
    fixture.detectChanges();
    expect(el.querySelector('.inhalt .ziel')?.getAttribute('data-testid')).toBe('suche-karte');
  });

  it('die Aktion wartet nicht auf das Häppchen', () => {
    starten({ angemeldet: true, besuch: { erster_besuch: false }, woche$: NEVER, spruch$: of(AKTION) });
    expect(el.querySelector('[data-testid="aktion-karte"]')).not.toBeNull();
  });

  it('zurück auf der Seite steht die Aussage des Tages sofort da, ohne neu zu warten', () => {
    const antworten = [of(AKTION), NEVER];
    starten({ spruch$: defer(() => antworten.shift()!) });
    fixture.destroy();
    fixture = TestBed.createComponent(StartEinfachComponent);
    fixture.detectChanges();
    el = fixture.nativeElement;
    expect(antworten.length).toBe(0);
    expect(el.querySelector('[data-testid="aktion-karte"]')).not.toBeNull();
  });

  it('Aktionstag: Späte Gespräche kommen noch, denn darunter steht sonst nichts', fakeAsync(() => {
    const spaet = new Subject<object>();
    starten({ frisch$: spaet, spruch$: of(AKTION) });
    tick(START_WARTEZEIT_MS * 2);
    fixture.detectChanges();
    expect(el.querySelector('[data-testid="community"]')).toBeNull();
    spaet.next({ results_count: 1, results: [antwort('b')] });
    fixture.detectChanges();
    expect(el.querySelectorAll('[data-testid="gespraech"]').length).toBe(1);
    fixture.destroy();
  }));

  describe('nichts springt, und der Link ins Suchfeld macht die Suche zum Ziel', () => {
    const DEINS: Lage = {
      angemeldet: true,
      beitraege: [{ id: 'b1', title: 'Tempolimit hilft', nutzung_letzte_7_tage: 3 }],
      besuch: { erster_besuch: false, nutzung_seit_letztem_besuch: 2 },
    };
    const suche = () => el.querySelector<HTMLElement>('[data-testid="suche-karte"]')!;
    const wartet = () => getComputedStyle(suche()).opacity === '0';
    const reihe = () => Array.from(el.querySelectorAll('.inhalt > .karte')).map((k) => k.getAttribute('data-testid'));
    const zurueck = () => {
      fixture.destroy();
      fixture = TestBed.createComponent(StartEinfachComponent);
      fixture.detectChanges();
      fixture.detectChanges();
      el = fixture.nativeElement;
    };
    const eigeneDa = { results: DEINS.beitraege!, results_count: 1, total_records_count: 1 };

    it('mit Konto hält die Suchkarte nur ihren Platz, bis das Ziel feststeht', () => {
      const eigene = new Subject<object>();
      starten({ ...DEINS, eigene$: eigene });
      expect(wartet()).toBeTrue();
      eigene.next(eigeneDa);
      fixture.detectChanges();
      expect(wartet()).toBeFalse();
      expect(reihe()[0]).toBe('deins');
    });

    it('oben erscheint alles zusammen: Die Sprechblase wartet mit der Suche, und nichts steht vorher darunter', () => {
      const spruch = new Subject<object | null>();
      starten({ ...DEINS, spruch$: spruch, frisch: [antwort('a')] });
      const blase = () => el.querySelector('app-start-blase')!.classList.contains('wartet');
      expect([blase(), wartet(), !!el.querySelector('[data-testid="deins"], [data-testid="community"]')]).toEqual([true, true, false]);
      spruch.next(null);
      fixture.detectChanges();
      expect([blase(), wartet()]).toEqual([false, false]);
      expect(reihe()[0]).toBe('deins');
      expect(el.querySelector('[data-testid="community"]')).not.toBeNull();
    });

    it('was dazukommt, blendet kurz ein; bei der Rückkehr steht der letzte Stand sofort und ohne Einblenden da', () => {
      const antworten: Observable<object>[] = [new Subject<object>(), NEVER];
      const erste = antworten[0] as Subject<object>;
      starten({ ...DEINS, eigene$: defer(() => antworten.shift()!) });
      const blende = () => getComputedStyle(el.querySelector('[data-testid="deins"]')!).animationDuration;
      erste.next(eigeneDa);
      fixture.detectChanges();
      const ruhig = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
      expect(blende()).toBe(ruhig ? '0s' : '0.18s');
      zurueck();
      expect(antworten.length).toBe(0);
      expect(wartet()).toBeFalse();
      expect(reihe()[0]).toBe('deins');
      expect(blende()).toBe('0s');
    });

    it('steht das Ziel nach START_WARTEZEIT_MS noch nicht fest, ist es die Suche und bleibt oben', fakeAsync(() => {
      const eigene = new Subject<object>();
      starten({ ...DEINS, eigene$: eigene });
      tick(START_WARTEZEIT_MS);
      fixture.detectChanges();
      expect(wartet()).toBeFalse();
      expect(suche().classList).toContain('ziel');
      eigene.next(eigeneDa);
      fixture.detectChanges();
      expect(reihe().slice(0, 2)).toEqual(['suche-karte', 'deins']);
      expect(gefuellt()).toBe(1);
      fixture.destroy();
    }));

    it('kommt nur der Besuch zu spät, schiebt sich auch dann nichts mehr über die Suche', fakeAsync(() => {
      starten({ ...DEINS, besuch: null });
      expect(wartet()).toBeTrue();
      tick(START_WARTEZEIT_MS);
      fixture.detectChanges();
      expect(reihe().slice(0, 2)).toEqual(['suche-karte', 'deins']);
      fixture.destroy();
    }));

    it('zu spät da: die Begrüßung steht trotzdem', fakeAsync(() => {
      const eigene = new Subject<object>();
      starten({ angemeldet: true, zuletzt: true, name: 'Kim Beispiel', besuch: { erster_besuch: false }, eigene$: eigene });
      tick(START_WARTEZEIT_MS);
      eigene.next({ results: [], results_count: 0, total_records_count: 0 });
      fixture.detectChanges();
      expect(el.querySelector('.gruss-schmal')).not.toBeNull();
      fixture.destroy();
    }));

    it('ohne Konto wartet die Suche nur kurz auf die Aussage des Tages; am Aktionstag steht sie gleich darunter', fakeAsync(() => {
      const spruch = new Subject<object | null>();
      starten({ spruch$: spruch });
      expect(wartet()).toBeTrue();
      spruch.next(AKTION);
      fixture.detectChanges();
      expect(wartet()).toBeFalse();
      expect(reihe().slice(0, 2)).toEqual(['aktion-karte', 'suche-karte']);
      fixture.destroy();
      TestBed.resetTestingModule();

      const keine = new Subject<object | null>();
      starten({ spruch$: keine });
      keine.next(null);
      fixture.detectChanges();
      expect(wartet()).toBeFalse();
      expect(reihe()[0]).toBe('suche-karte');
      fixture.destroy();
    }));

    it('ohne Konto: Kommt die Aktion zu spät, bleibt die Suche, wo sie ist, und die Aktion steht darunter', fakeAsync(() => {
      const spaet = new Subject<object | null>();
      starten({ spruch$: spaet });
      tick(AKTION_WARTEZEIT_MS);
      fixture.detectChanges();
      expect(wartet()).toBeFalse();
      spaet.next(AKTION);
      fixture.detectChanges();
      expect(reihe()[0]).toBe('suche-karte');
      expect(suche().classList).toContain('ziel');
      expect(el.querySelector('[data-testid="aktion-karte"]')).toBeNull();
      expect(el.querySelector('[data-testid="heute-im-netz"]')).not.toBeNull();
      fixture.destroy();
    }));

    it('mit Konto warten die Gespräche auf das Häppchen der Woche, damit der Üben-Knopf nichts verschiebt', () => {
      const laedt = new Subject<object>();
      starten({ angemeldet: true, besuch: { erster_besuch: false }, woche$: laedt, frisch: [antwort('a')] });
      expect(el.querySelector('[data-testid="community"]')).toBeNull();
      laedt.next(woche());
      fixture.detectChanges();
      expect(el.querySelector('[data-testid="ueben-knopf"]')).not.toBeNull();
      expect(el.querySelector('[data-testid="community"]')).not.toBeNull();
      fixture.destroy();
      TestBed.resetTestingModule();
      // Ohne Konto gibt es den Knopf nicht: nichts wartet
      starten({ woche$: NEVER, frisch: [antwort('a')] });
      expect(el.querySelector('[data-testid="community"]')).not.toBeNull();
    });

    it('ohne Konto steht die Suche gleich da, egal ob das Häppchen oder die Aussage des Tages zuletzt lädt', () => {
      for (const zuletzt of ['woche', 'spruch']) {
        const laedt = new Subject<object | null>();
        starten(zuletzt === 'woche' ? { woche$: laedt as Subject<object> } : { spruch$: laedt });
        laedt.next(zuletzt === 'woche' ? woche() : null);
        fixture.detectChanges();
        expect(wartet()).withContext(zuletzt).toBeFalse();
        expect(reihe()[0]).withContext(zuletzt).toBe('suche-karte');
        fixture.destroy();
        TestBed.resetTestingModule();
      }
    });

    it('ohne Konto nach dem Kopieren: Nach START_WARTEZEIT_MS steht die Suche und rutscht nicht mehr', fakeAsync(() => {
      const spaet = new Subject<object>();
      starten({ woche$: spaet });
      tick(START_WARTEZEIT_MS);
      fixture.detectChanges();
      expect(wartet()).toBeFalse();
      const steht = reihe();
      expect(steht).toContain('suche-karte');
      spaet.next(woche());
      fixture.detectChanges();
      expect(reihe().slice(0, steht.indexOf('suche-karte') + 1)).toEqual(steht.slice(0, steht.indexOf('suche-karte') + 1));
      fixture.destroy();
    }));

    it('solange das Konto offen ist, wartet sie auch; wer schon tippt, sieht sie sofort', () => {
      starten({ kontoOffen: true });
      expect(wartet()).toBeTrue();
      el.querySelector('#suche')!.dispatchEvent(new Event('input', { bubbles: true }));
      fixture.detectChanges();
      expect(wartet()).toBeFalse();
    });

    it('über `#suchen` ist die Suche das Ziel, auch nach dem Kopieren und am Aktionstag', () => {
      starten({ angemeldet: true, besuch: { erster_besuch: false }, fragment$: of('suchen') });
      expect(suche().classList).toContain('ziel');
      expect(el.querySelector('[data-testid="ueben-knopf"]')).toBeNull();
      expect(gefuellt()).toBe(1);
      fixture.destroy();
      TestBed.resetTestingModule();
      starten({ spruch$: of(AKTION), fragment$: of('suchen') });
      expect(suche().classList).toContain('ziel');
      expect(el.querySelector('[data-testid="aktion-karte"]')).toBeNull();
      expect(el.querySelector('[data-testid="heute-im-netz"]')).not.toBeNull();
    });

    it('nach „Ansehen“ steht „Deins“ in diesem App-Start unter der Suche, sie ist das Ziel', () => {
      const speicher = JSON.stringify(localStorage);
      starten(DEINS);
      expect(reihe()[0]).toBe('deins');
      el.querySelector<HTMLElement>('[data-testid="deins-knopf"]')!.click();
      fixture.detectChanges();
      expect(reihe()[0]).withContext('bis zum Verlassen der Seite').toBe('deins');
      zurueck();
      expect(reihe().slice(0, 2)).toEqual(['suche-karte', 'deins']);
      expect(suche().classList).toContain('ziel');
      expect(gefuellt()).toBe(1);
      expect(JSON.stringify(localStorage)).toBe(speicher);
      // Unter der Suche ist „Deins“ wieder Karte; oben trägt die Blase am Handy Üben, die nächste Aktion
      expect(el.querySelector('[data-testid="deins-blase"]')).toBeNull();
      expect(el.querySelector('[data-testid="ueben-blase"]')).not.toBeNull();
      expect(el.querySelector('.gruss-schmal')).toBeNull();
    });

    it('mit einem anderen Konto steht „Deins“ wieder oben, auch ohne Neuladen', () => {
      starten(DEINS);
      el.querySelector<HTMLElement>('[data-testid="deins-knopf"]')!.click();
      const konto = TestBed.inject(AuthService).userInfo$ as BehaviorSubject<UserInfo | null>;
      fixture.destroy();
      konto.next({ isAuthenticated: true, userId: 'robin', userName: null, claims: null });
      zurueck();
      expect(reihe()[0]).toBe('deins');
    });

    it('blieb der Besuch ohne Antwort, wartet die Rückkehr nicht noch einmal darauf', fakeAsync(() => {
      starten({ ...DEINS, besuch: null });
      tick(START_WARTEZEIT_MS);
      zurueck();
      tick(0);
      fixture.detectChanges();
      expect(wartet()).toBeFalse();
      expect(reihe()[0]).toBe('deins');
      fixture.destroy();
      flush();
    }));

    it('zu spät da: „Deins“ steht unter der Suche', fakeAsync(() => {
      const eigene = new Subject<object>();
      starten({ ...DEINS, eigene$: eigene, beitraege: [] });
      tick(START_WARTEZEIT_MS);
      eigene.next(eigeneDa);
      fixture.detectChanges();
      expect(el.querySelector('[data-testid="deins"]')).not.toBeNull();
      fixture.destroy();
    }));

    it('am Aktionstag bleibt die Aussage des Tages das Ziel, auch nach „Ansehen“', () => {
      starten({ ...DEINS, spruch$: of(AKTION) });
      el.querySelector<HTMLElement>('[data-testid="deins-knopf"]')!.click();
      zurueck();
      expect(reihe().slice(0, 3)).toEqual(['aktion-karte', 'suche-karte', 'deins']);
    });
  });

  it('unter dem Slogan steht nur, was es ist; unter der Begrüßung mit Namen nicht', () => {
    starten();
    expect(text(el, 'app-start-blase .saetze')).toBe('Gute Antworten, frei für deine Diskussionen.');
    fixture.destroy();
    TestBed.resetTestingModule();
    starten({ angemeldet: true, name: 'Kim Beispiel' });
    expect(text(el, 'app-start-blase .saetze')).toBe('Schön, dass du da bist.');
    expect(el.querySelector('.gruss-schmal .klein')).toBeNull();
  });

  it('der Datenschutz-Link unter dem Suchfeld ist mindestens 44 px hoch antippbar', () => {
    starten();
    expect(el.querySelector('.suche a[href^="/datenschutz"]')!.getBoundingClientRect().height).toBeGreaterThanOrEqual(44);
  });

  it('Aussage der Woche: das erste Gespräch, daneben eins aus der Community mit anderer Aussage', () => {
    starten({
      frisch: [antwort('a'), antwort('b'), antwort('c')],
      spruch$: of({ spruch: 'Aussage a!', antworten: true, anlass_titel: null }),
    });
    expect(el.querySelector('[data-testid="aktion-karte"]')).toBeNull();
    const alle = el.querySelectorAll('.gespraeche > .gespraech');
    expect(alle.length).toBe(2);
    expect(alle[0].getAttribute('data-testid')).toBe('heute-im-netz');
    expect(text(alle[0], '.anlass')).toBe('Aussage der Woche');
    expect(alle[0].querySelector('.antwort-text')).toBeNull();
    expect(alle[0].querySelectorAll('a').length).toBe(1);
    expect(alle[0].querySelector('.antwort a.blase')!.getBoundingClientRect().height).toBeGreaterThanOrEqual(44);
    expect(new URL(alle[0].querySelector('a')!.href).searchParams.get('searchQuery')).toBe('Aussage a!');
    // Am Handy ersetzt sie das eine Gespräch
    expect(alle[1].classList).toContain('nur-breit');
    expect(alle[1].textContent).toContain('Aussage b');
  });

  it('die Aussage des Tages wartet nur kurz auf die Community; kommt die zu spät, springt nichts mehr um', fakeAsync(() => {
    const spaet = new Subject<object>();
    starten({ frisch$: spaet, spruch$: of({ spruch: 'Da', antworten: true, anlass_titel: null }) });
    expect(el.querySelector('[data-testid="heute-im-netz"]')).toBeNull();
    tick(START_WARTEZEIT_MS);
    fixture.detectChanges();
    expect(el.querySelector('[data-testid="heute-im-netz"]')).not.toBeNull();
    spaet.next({ results_count: 1, results: [antwort('a')] });
    fixture.detectChanges();
    expect(el.querySelector('[data-testid="gespraech"]')).toBeNull();
    fixture.destroy();
  }));

  it('ohne Aussage des Tages kommen auch späte Gespräche noch', fakeAsync(() => {
    const spaet = new Subject<object>();
    starten({ frisch$: spaet });
    tick(START_WARTEZEIT_MS * 3);
    spaet.next({ results_count: 1, results: [antwort('a')] });
    fixture.detectChanges();
    expect(el.querySelector('[data-testid="gespraech"]')).not.toBeNull();
    fixture.destroy();
  }));

  it('Aktionstag ohne Antwort und ohne Community: führt zum Beitragen, der Bereich heißt wie die Aktion', () => {
    starten({ spruch$: of({ spruch: 'Neu', antworten: false, anlass_titel: 'Anlass' }) });
    expect(text(el, '#community-titel')).toBe('Heute im Netz: Anlass');
    expect(el.querySelector('.anlass')).toBeNull();
    expect(text(el, '[data-testid="heute-im-netz"] a')).toBe('Antwort beitragen: Neu›');
  });

  it('die Ziel-Karte ist ab 900 px die erste, „Seit deinem letzten Besuch“ steht dort unter der Suche', () => {
    starten({ angemeldet: true, besuch: { erster_besuch: false, nutzung_seit_letztem_besuch: 2 } });
    const breit = Array.from(el.querySelectorAll('.inhalt > .karte:not(.nur-schmal)'));
    expect(breit[0].classList).toContain('ziel');
    expect(breit.map((k) => k.getAttribute('data-testid')).slice(0, 2)).toEqual(['neues-zeile', 'suche-karte']);
  });

  it('solange das Konto offen ist, hält die Begrüßung nur ihren Platz', () => {
    starten({ kontoOffen: true });
    expect(getComputedStyle(el.querySelector('.slogan')!).visibility).toBe('hidden');
    fixture.destroy();
    TestBed.resetTestingModule();
    starten();
    expect(getComputedStyle(el.querySelector('.slogan')!).visibility).toBe('visible');
  });

  it('am Handy steht ohne Konto immer die Sprechblase mit dem Slogan', () => {
    starten({ geuebt: true });
    expect(el.querySelector('.gruss-schmal')).toBeNull();
    expect(el.querySelector('app-start-blase')?.classList).not.toContain('nur-breit');
  });

  it('mit Konto ist die Sprechblase flach und steht neben der Weg-Zeile; lange Namen werden kleiner', () => {
    const klassen = () => ['flach', 'lang', 'knapp'].filter((k) => el.querySelector('app-start-blase')!.classList.contains(k));
    const neben = () => el.querySelector('.oeffnung')!.classList.contains('neben');
    starten();
    expect([klassen(), neben()]).toEqual([[], false]);
    for (const [name, erwartet] of [['Kim Beispiel', ['flach']], ['Maximiliane-Charlotte Beispiel', ['flach', 'lang']]] as const) {
      fixture.destroy();
      TestBed.resetTestingModule();
      starten({ angemeldet: true, name });
      expect([klassen(), neben()]).withContext(name).toEqual([[...erwartet], true]);
    }
  });

  it('am Aktionstag ist die Sprechblase flacher, auch wenn die Aussage des Tages spät kommt', () => {
    const knapp = () => el.querySelector('app-start-blase')!.classList.contains('knapp');
    starten({ spruch$: of(AKTION) });
    expect(knapp()).toBeTrue();
    fixture.destroy();
    TestBed.resetTestingModule();
    const spaet = new Subject<object>();
    starten({ spruch$: spaet });
    expect(knapp()).toBeFalse();
    spaet.next(AKTION);
    fixture.detectChanges();
    expect(el.querySelector('[data-testid="aktion-karte"]')).not.toBeNull();
    expect(knapp()).toBeTrue();
  });

  it('am Handy steht die Sprechblase nur ohne Konto, der Slogan nie doppelt', () => {
    starten();
    expect(el.querySelector('app-start-blase')?.classList).not.toContain('nur-breit');
    expect(el.querySelectorAll('.slogan').length).toBe(1);
    fixture.destroy();
    TestBed.resetTestingModule();
    starten({ angemeldet: true, name: 'Kim Beispiel' });
    expect(el.querySelector('app-start-blase')?.classList).toContain('nur-breit');
    expect(text(el, '.gruss-schmal .slogan')).toBe('Hallo Kim!');
  });

  it('begrüßt mit Vornamen, ohne Konto mit dem Slogan', () => {
    starten({ angemeldet: true, name: 'Kim Beispiel' });
    expect(text(el, '.slogan')).toBe('Hallo Kim!');
  });

  it('ohne brauchbaren Vornamen bleibt der Slogan', () => {
    starten({ angemeldet: true, name: 'OV Musterstadt' });
    expect(text(el, '.slogan')).toBe('Nie wieder sprachlos');
  });

  it('ohne Konto fragt die Seite keine eigenen Beiträge ab (kein 401)', () => {
    starten();
    expect(beitraegeAbruf).not.toHaveBeenCalled();
  });
});
