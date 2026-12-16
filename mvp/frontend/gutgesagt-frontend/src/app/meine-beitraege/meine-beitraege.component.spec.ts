import { ComponentFixture, TestBed, fakeAsync, flush, tick } from '@angular/core/testing';
import { signal } from '@angular/core';
import { MerklisteService } from '../services/merkliste.service';
import { ContentService } from '../services/content.service';
import { provideNoopAnimations } from '@angular/platform-browser/animations';
import { ActivatedRoute, provideRouter, Router } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import { BreakpointObserver } from '@angular/cdk/layout';
import { BehaviorSubject, NEVER, Observable, of, throwError } from 'rxjs';
import { filter, take } from 'rxjs/operators';

import { MeineBeitraegeComponent } from './meine-beitraege.component';
import { AlbumComponent } from './album/album.component';
import { MeineBeitraegeService } from '../services/meine-beitraege.service';
import { MeineAussagenService } from './meine-aussagen.service';
import { UsageTrackingService } from '../services/usage-tracking.service';
import { AuthService } from '../auth/auth.service';
import { BeitragVerwaltenService } from '../beitragskarte/beitrag-verwalten.service';
import { EinwurfService } from '../services/einwurf.service';
import { SperrnachrichtService } from '../services/sperrnachricht.service';
import { NavigationService } from '../services/navigation.service';
import { StatementService } from '../services/statement.service';
import { TeamsService } from '../services/teams.service';
import { RanglisteService } from '../services/rangliste.service';
import { SpielgefuehlService } from '../services/spielgefuehl.service';
import { Clipboard } from '@angular/cdk/clipboard';
import { MatSnackBar } from '@angular/material/snack-bar';
import { VotingService } from '../services/voting.service';
import { LoggingService } from '../services/logging.service';
import { WIEDERHOLUNG_MS } from '../shared/lade-wiederholung';
import { PUNKTE_EINWILLIGUNG_AUS } from '../shared/punkte-einwilligung/punkte-einwilligung.testing';
import { FortschrittStandService } from '../fortschritt/fortschritt-navigation';
import { FunktionenService } from '../services/funktionen.service';
import { HaeppchenService } from '../services/haeppchen.service';

describe('MeineBeitraegeComponent', () => {
  let fixture: ComponentFixture<MeineBeitraegeComponent>;
  let router: Router;
  let eigeneLaden: jasmine.Spy;
  let alleLaden: jasmine.Spy;
  let verwalten: jasmine.SpyObj<BeitragVerwaltenService>;
  /** Was "Hier fehlt eine Antwort" liefert; Standard: keine. */
  let unbeantworteteLaden: jasmine.Spy;
  /** Antwort des Besuchs beim App-Start; sagt, ob es „Meine Aussagen“ gibt (#760). */
  let besuchStand: BehaviorSubject<any>;
  /** Der gemeinsame Spielgefühl-Stand; undefined: noch unbekannt. */
  let spielStand: BehaviorSubject<any>;
  /** Punkte für die Kachel im Deckel; null: zählen nicht. */
  let punkte: BehaviorSubject<number | null>;
  /** Antwort der Rangliste für den eigenen Platz. */
  let ranglisteLaden: jasmine.Spy;

  afterEach(() => {
    // Je Test frisch; ein Test setzt ihn vor erstellen()
    besuchStand = undefined as any;
    spielStand = undefined as any;
    punkte = undefined as any;
  });

  beforeEach(() => {
    unbeantworteteLaden = jasmine.createSpy('unbeantworteteAussagen').and.returnValue(of([]));
    verwalten = jasmine.createSpyObj('BeitragVerwaltenService', ['aendern', 'loeschen']);
    ranglisteLaden = undefined as any;
  });

  function beitrag(felder: Record<string, unknown> = {}): any {
    return {
      id: 'b1',
      created: '2026-09-13T21:05:00',
      // Wie der Server ihn liefert: ohne Kennung, mit Kennzeichen (#385).
      original_author: null,
      ist_eigener_beitrag: true,
      text: 'Text der Hintergrundinfo',
      content_type: 'generic_text',
      title: 'Wärmepumpe lohnt sich auch im Altbau',
      usage_count: 12,
      score: 0,
      ...felder,
    };
  }

  function konfigurieren(laden: () => Observable<any>, weitere: any[] = []): void {
    eigeneLaden = jasmine
      .createSpy('eigeneLaden')
      .and.returnValue(of({ results_count: 0, results: [], total_records_count: 0 }));
    alleLaden = jasmine.createSpy('alleMeineBeitraege').and.callFake(laden);
    besuchStand ??= new BehaviorSubject<any>(null);
    spielStand ??= new BehaviorSubject<any>(undefined);
    punkte ??= new BehaviorSubject<number | null>(null);
    ranglisteLaden ??= jasmine.createSpy('ranglisteLaden').and.returnValue(NEVER);
    TestBed.configureTestingModule({
      imports: [MeineBeitraegeComponent],
      providers: [
        provideRouter([]),
        provideNoopAnimations(),
        PUNKTE_EINWILLIGUNG_AUS,
        { provide: BreakpointObserver, useValue: { observe: () => of({ matches: false, breakpoints: {} }) } },
        { provide: MeineBeitraegeService, useValue: { alleMeineBeitraege: alleLaden } },
        { provide: MeineAussagenService, useValue: { laden: () => of({ zeitraum_tage: 7, aussagen: [] }) } },
        {
          provide: UsageTrackingService,
          useValue: {
            getEigenePunkte: () => of(null),
            getAbzeichenSichtbarkeit: () => of(null),
            trackContentUsage: () => undefined,
            gepostetBekannt: () => false,
            besuchStand$: besuchStand,
          },
        },
        { provide: BeitragVerwaltenService, useValue: verwalten },
        // Die vollen Karten im Album bringen ihre Aktionsleiste mit.
        { provide: VotingService, useValue: jasmine.createSpyObj('VotingService', ['setLike']) },
        { provide: Clipboard, useValue: jasmine.createSpyObj('Clipboard', ['copy']) },
        { provide: MatSnackBar, useValue: jasmine.createSpyObj('MatSnackBar', ['open']) },
        { provide: LoggingService, useValue: jasmine.createSpyObj('LoggingService', ['error', 'debug', 'info', 'warn']) },
        { provide: EinwurfService, useValue: { eigeneLaden } },
        { provide: SperrnachrichtService, useValue: { meine: () => of([]) } },
        // Meine Teams laedt nie fertig: keine Karte, kein Nachlade-Takt im Test
        { provide: TeamsService, useValue: { meine: () => NEVER } },
        // Die Rangliste nur für den eigenen Platz in der Kachel (#793)
        { provide: RanglisteService, useValue: { laden: ranglisteLaden } },
        {
          provide: FortschrittStandService,
          useValue: { punkte$: punkte, neuerMeilenstein$: of(false), aktualisieren: () => undefined },
        },
        // Das Spielgefuehl ebenso
        // Ohne gesetzten Stand lädt es nie fertig; mit Stand liefert es ihn einmal
        {
          provide: SpielgefuehlService,
          useValue: {
            laden: () => spielStand.pipe(filter((s) => s !== undefined), take(1)),
            stufe$: NEVER,
            stand$: spielStand,
          },
        },
        { provide: StatementService, useValue: { unbeantworteteAussagen: unbeantworteteLaden } },
        {
          provide: AuthService,
          useValue: { getCurrentUserId: () => null, getUserInfo: () => null, userInfo$: of(null) },
        },
        ...weitere,
      ],
    });
    router = TestBed.inject(Router);
    spyOn(router, 'navigate').and.resolveTo(true);
  }

  async function erstellen(results: any[]): Promise<void> {
    konfigurieren(() => of({ beitraege: results, gesamt: results.length }));
    await TestBed.compileComponents();
    fixture = TestBed.createComponent(MeineBeitraegeComponent);
    fixture.detectChanges();
  }

  function text(selektor: string): string {
    return (fixture.nativeElement.querySelector(selektor) as HTMLElement).textContent!
      .replace(/\s+/g, ' ')
      .trim();
  }

  function karten(): HTMLElement[] {
    return Array.from(fixture.nativeElement.querySelectorAll('app-beitragskarte article'));
  }

  function album(): AlbumComponent {
    return fixture.debugElement.query((el) => el.componentInstance instanceof AlbumComponent).componentInstance;
  }

  describe('Tabs', () => {
    function tabs(): HTMLButtonElement[] {
      return Array.from(fixture.nativeElement.querySelectorAll('[role="tab"]'));
    }

    /** Der volle Name eines Reiters (aria-label); sichtbar steht er kurz. */
    function namen(): string[] {
      return tabs().map((tab) => tab.getAttribute('aria-label')!);
    }

    function tabWaehlen(name: string): void {
      tabs().find((tab) => tab.getAttribute('aria-label') === name)!.click();
      fixture.detectChanges();
    }

    function sichtbar(selektor: string): boolean {
      const element = fixture.nativeElement.querySelector(selektor) as HTMLElement | null;
      return !!element && !element.closest('[hidden]');
    }

    it('zeigt zuerst die eigenen Beitraege und laedt Einwuerfe noch nicht', async () => {
      await erstellen([beitrag()]);

      expect(namen()).toEqual(['Meine Antworten', 'Meine Fundstücke']);
      // Sichtbar kurz, damit alle Reiter auch bei 360 px passen (Sebastian 01.12.)
      expect(tabs().map((tab) => tab.textContent!.trim())).toEqual(['Antworten', 'Fund\u00ADstücke']);
      expect(tabs()[0].getAttribute('aria-selected')).toBe('true');
      expect(sichtbar('app-album')).toBeTrue();
      expect(fixture.nativeElement.querySelector('app-meine-einwuerfe')).toBeNull();
      expect(eigeneLaden).not.toHaveBeenCalled();
    });

    it('nennt oben den frueheren Namen, den die Einwilligungswortlaute noch tragen (Woerterbuch 14.12.2026)', async () => {
      await erstellen([beitrag()]);

      const hinweis: HTMLElement = fixture.nativeElement.querySelector('[data-testid="frueher-name"]');
      expect(hinweis.textContent!.trim()).toBe('Früher hieß diese Seite „Meine Beiträge“.');
      expect(hinweis.compareDocumentPosition(tabs()[0]) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    });

    it('zeigt den Reiter „Gemerkt“ nur mit eingeschaltetem Schalter (#758)', async () => {
      const an = signal(false);
      konfigurieren(() => of({ beitraege: [beitrag()], gesamt: 1 }), [
        {
          provide: MerklisteService,
          useValue: {
            an: an.asReadonly(),
            eingewilligt: () => true,
            einwilligungOffen: () => false,
            bereit: () => an(),
            eintraege: signal([]).asReadonly(),
            laden: () => of([]),
            istGemerkt: () => false,
            sicherstellen: () => undefined,
          },
        },
        { provide: ContentService, useValue: { beitragLaden: () => of() } },
      ]);
      await TestBed.compileComponents();
      fixture = TestBed.createComponent(MeineBeitraegeComponent);
      fixture.detectChanges();

      expect(namen()).toEqual(['Meine Antworten', 'Meine Fundstücke']);
      expect(fixture.nativeElement.querySelector('#meine-bereich-gemerkt')).toBeNull();

      an.set(true);
      fixture.detectChanges();
      expect(namen()).toEqual(['Meine Antworten', 'Meine Fundstücke', 'Gemerkt']);

      tabWaehlen('Gemerkt');
      expect(sichtbar('app-gemerkt')).toBeTrue();
      expect(sichtbar('app-album')).toBeFalse();

      // Schaltet ein Admin ab, faellt der offene Reiter auf Meine Beitraege zurueck
      an.set(false);
      fixture.detectChanges();
      expect(sichtbar('app-album')).toBeTrue();
      expect(tabs()[0].getAttribute('aria-selected')).toBe('true');
    });

    it('stellt alle Reiter ganz in eine Zeile, auch schmal, ohne waagerechtes Scrollen (Sebastian 01.12.)', async () => {
      besuchStand = new BehaviorSubject<any>({ nutzung_seit_letztem_besuch: 0, antworten_auf_eigene_aussagen: 2 });
      konfigurieren(() => of({ beitraege: [beitrag()], gesamt: 1 }), [
        {
          provide: MerklisteService,
          useValue: {
            an: signal(true).asReadonly(),
            eingewilligt: () => true,
            einwilligungOffen: () => false,
            bereit: () => true,
            eintraege: signal([]).asReadonly(),
            laden: () => of([]),
            istGemerkt: () => false,
            sicherstellen: () => undefined,
          },
        },
        { provide: ContentService, useValue: { beitragLaden: () => of() } },
      ]);
      await TestBed.compileComponents();
      fixture = TestBed.createComponent(MeineBeitraegeComponent);
      fixture.detectChanges();
      const leiste = fixture.nativeElement.querySelector('[role="tablist"]') as HTMLElement;
      // 360 px Handy abzüglich Rand der Seite: vier Reiter, keiner abgeschnitten
      leiste.style.width = '328px';

      expect(tabs().length).toBe(4);
      expect(new Set(tabs().map((tab) => tab.offsetTop)).size).toBe(1);
      expect(leiste.scrollWidth).toBeLessThanOrEqual(leiste.clientWidth);
      for (const tab of tabs()) {
        expect(tab.scrollWidth).withContext(tab.textContent!).toBeLessThanOrEqual(tab.clientWidth);
      }
    });

    it('zeigt den Reiter „Spickzettel“ nur mit Schalter haeppchen, alle fünf in einer Zeile (ADR 0007)', async () => {
      besuchStand = new BehaviorSubject<any>({ nutzung_seit_letztem_besuch: 0, antworten_auf_eigene_aussagen: 2 });
      konfigurieren(() => of({ beitraege: [beitrag()], gesamt: 1 }), [
        {
          provide: MerklisteService,
          useValue: {
            an: signal(true).asReadonly(),
            eingewilligt: () => true,
            einwilligungOffen: () => false,
            bereit: () => true,
            eintraege: signal([]).asReadonly(),
            laden: () => of([]),
            istGemerkt: () => false,
            sicherstellen: () => undefined,
          },
        },
        { provide: ContentService, useValue: { beitragLaden: () => of() } },
        { provide: HaeppchenService, useValue: { regeln: () => of([]) } },
      ]);
      await TestBed.compileComponents();
      const haeppchenAn = signal(false);
      const funktionen = TestBed.inject(FunktionenService);
      const echt = funktionen.an.bind(funktionen);
      spyOn(funktionen, 'an').and.callFake((name: string) => (name === 'haeppchen' ? haeppchenAn.asReadonly() : echt(name)));
      fixture = TestBed.createComponent(MeineBeitraegeComponent);
      fixture.detectChanges();
      expect(namen()).not.toContain('Spickzettel');

      haeppchenAn.set(true);
      fixture.detectChanges();
      expect(namen()).toEqual(['Meine Antworten', 'Meine Fundstücke', 'Meine Aussagen', 'Gemerkt', 'Spickzettel']);
      const leiste = fixture.nativeElement.querySelector('[role="tablist"]') as HTMLElement;
      leiste.style.width = '328px';
      expect(new Set(tabs().map((tab) => tab.offsetTop)).size).toBe(1);
      expect(leiste.scrollWidth).toBeLessThanOrEqual(leiste.clientWidth);

      tabWaehlen('Spickzettel');
      expect(sichtbar('app-spickzettel-reiter')).toBeTrue();
      expect(sichtbar('app-album')).toBeFalse();

      haeppchenAn.set(false);
      fixture.detectChanges();
      expect(sichtbar('app-album')).toBeTrue();
    });

    it('zeigt unter "Meine Fundstücke" die eigenen Einwuerfe statt der Beitraege', async () => {
      await erstellen([beitrag()]);

      tabWaehlen('Meine Fundstücke');

      expect(tabs()[1].getAttribute('aria-selected')).toBe('true');
      expect(sichtbar('app-meine-einwuerfe')).toBeTrue();
      expect(sichtbar('app-album')).toBeFalse();
      expect(eigeneLaden).toHaveBeenCalledTimes(1);
    });

    // #508: Nach dem Ausformulieren geht es hierher, wo der Einwurf als ausformuliert steht.
    it('oeffnet "Meine Fundstücke" auf dem Ruecksprung nach dem Ausformulieren', async () => {
      konfigurieren(() => of({ beitraege: [], gesamt: 0 }));
      TestBed.inject(Router).resetConfig([{ path: 'contributions', component: MeineBeitraegeComponent }]);
      (router.navigate as jasmine.Spy).and.callThrough();
      const harness = await RouterTestingHarness.create();

      TestBed.inject(NavigationService).navigateToMeineEinwuerfe();
      await harness.fixture.whenStable();
      harness.detectChanges();
      await harness.fixture.whenStable();
      fixture = harness.fixture as unknown as typeof fixture;

      // Der Reiter bleibt in der Adresse: Der Kopf nennt ihn, ein Neuladen zeigt ihn wieder.
      expect(router.url).toBe('/contributions?tab=einwuerfe');
      expect(tabs()[1].getAttribute('aria-selected')).toBe('true');
      expect(sichtbar('app-meine-einwuerfe')).toBeTrue();
      expect(eigeneLaden).toHaveBeenCalledTimes(1);
    });

    it('schreibt den gewählten Reiter in die Adresse, ohne neuen Verlaufseintrag (Seitentitel)', async () => {
      await erstellen([beitrag()]);
      const navigieren = router.navigate as jasmine.Spy;
      navigieren.calls.reset();

      tabWaehlen('Meine Fundstücke');

      expect(navigieren).toHaveBeenCalledOnceWith(
        [],
        jasmine.objectContaining({ queryParams: { tab: 'einwuerfe' }, queryParamsHandling: 'merge', replaceUrl: true }),
      );
    });

    it('laedt beim Hin- und Herwechseln nichts neu', async () => {
      await erstellen([beitrag()]);

      tabWaehlen('Meine Fundstücke');
      tabWaehlen('Meine Antworten');
      tabWaehlen('Meine Fundstücke');

      expect(eigeneLaden).toHaveBeenCalledTimes(1);
    });

    it('verbindet jeden Tab mit seinem Bereich und hat nur einen Tab-Stopp', async () => {
      await erstellen([beitrag()]);

      for (const tab of tabs()) {
        const bereich = fixture.nativeElement.querySelector(`#${tab.getAttribute('aria-controls')}`);
        expect(bereich.getAttribute('role')).toBe('tabpanel');
        expect(bereich.getAttribute('aria-labelledby')).toBe(tab.id);
      }
      expect(tabs().map((tab) => tab.getAttribute('tabindex'))).toEqual(['0', '-1']);
    });

    it('wechselt mit den Pfeiltasten und nimmt den Fokus mit', async () => {
      await erstellen([beitrag()]);
      const taste = (key: string) => {
        tabs()[0].parentElement!.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true }));
        fixture.detectChanges();
      };

      taste('ArrowRight');
      expect(tabs()[1].getAttribute('aria-selected')).toBe('true');
      expect(document.activeElement).toBe(tabs()[1]);
      expect(sichtbar('app-meine-einwuerfe')).toBeTrue();

      taste('ArrowRight');
      expect(tabs()[0].getAttribute('aria-selected')).toBe('true');

      taste('End');
      expect(tabs()[1].getAttribute('tabindex')).toBe('0');
      taste('Home');
      expect(tabs()[0].getAttribute('tabindex')).toBe('0');
    });
  });

  it('laedt alle eigenen Beitraege und zeigt sie im Album als volle Karten', async () => {
    await erstellen([beitrag({ id: 'b1' }), beitrag({ id: 'b2', title: 'Tempo 30 rettet Leben' })]);

    expect(alleLaden).toHaveBeenCalledTimes(1);
    expect(fixture.nativeElement.querySelector('app-album')).not.toBeNull();
    expect(karten().length).toBe(2);
    expect(fixture.nativeElement.querySelector('mat-paginator')).toBeNull();
  });

  it('bindet den Hinweis „Gut gesagt als App“ im Reiter „Beiträge“ ein (App-Stores 09.12.2026)', async () => {
    await erstellen([beitrag()]);

    expect(fixture.nativeElement.querySelector('#meine-bereich-beitraege app-als-app-hinweis')).not.toBeNull();
  });

  // Jura 27.11.: Der Fußsatz der Spielgefühl-Frage verweist auf „Meine Antworten“; der Weg zum
  // Widerruf muss dort stehen. Seit 01.12. steht die Karte auf „Fortschritt“ bzw. in den
  // Datenschutz-Einstellungen: hier deshalb die Widerrufszeilen samt Spielgefühl-Zeile.
  it('zeigt weder Widerrufszeilen noch „Meine Teams“ (Sebastian 01.12.: Datenschutz-Einstellungen bzw. „Fortschritt“)', async () => {
    spielStand = new BehaviorSubject<any>(null);
    await erstellen([beitrag()]);

    expect(fixture.nativeElement.querySelector('app-spielgefuehl')).toBeNull();
    expect(fixture.nativeElement.querySelector('app-widerrufbar')).toBeNull();
    expect(fixture.nativeElement.querySelector('app-meine-teams')).toBeNull();
  });

  // Jura 01.12.2026: Die Einwilligungstexte nennen „Meine Beiträge“ als Ort; beide Wege stehen
  // deshalb immer da, auch ohne Spielgefühl, ohne Team und ohne Beiträge.
  for (const [fall, spiel, beitraege] of [
    ['ohne Spielgefühl-Schalter, ohne Beiträge', null, []],
    ['mit Spielgefühl „Aus“', 'aus', [true]],
    ['mit Spielgefühl „Nur für mich“', 'fuer_mich', [true]],
  ] as const) {
    it(`zeigt immer „Spielgefühl und Einwilligungen ändern oder ausschalten“ und „Meine Teams“ (${fall})`, async () => {
      spielStand = new BehaviorSubject<any>(spiel === null ? null : { stufe: spiel, mit_anzeigename: null, aktueller_wortlaut: { stufen: [], namenswahl: {} } });
      await erstellen(beitraege.map(() => beitrag()));

      const spielgefuehl = fixture.nativeElement.querySelector('[data-testid="spielgefuehl-aendern"]') as HTMLAnchorElement;
      expect(spielgefuehl.textContent!.trim()).toBe('Spielgefühl und Einwilligungen ändern oder ausschalten');
      expect(spielgefuehl.getAttribute('href')).toBe('/einwilligung#spielgefuehl');
      const teams = fixture.nativeElement.querySelector('[data-testid="zu-meinen-teams"]') as HTMLAnchorElement;
      expect(teams.textContent!.trim()).toBe('Meine Teams');
      expect(teams.getAttribute('href')).toBe('/fortschritt?tab=teams');
    });
  }

  it('zeigt Spielgefühl, Punkte, Meilensteine und Rangliste nicht mehr (Seite „Fortschritt“)', async () => {
    spielStand = new BehaviorSubject<any>({ stufe: 'rangliste', aktueller_wortlaut: { stufen: [], namenswahl: {} } });
    await erstellen([beitrag()]);

    for (const tag of ['app-spielgefuehl', 'app-punkte', 'app-meilensteine', 'app-rangliste']) {
      expect(fixture.nativeElement.querySelector(tag)).withContext(tag).toBeNull();
    }
  });

  describe('Weg zu „Fortschritt“ (Sebastian 01.12.)', () => {
    function stand(stufe: string | null): any {
      return { stufe, mit_anzeigename: null, aktueller_wortlaut: { stufen: [], namenswahl: {} } };
    }
    function einladung(): HTMLElement | null {
      return fixture.nativeElement.querySelector('[data-testid="spielgefuehl-einladung"]');
    }

    for (const stufe of [null, 'aus']) {
      it(`lädt bei Spielgefühl ${stufe ?? 'offen'} mit einer kleinen Zeile zur Wahl ein, unter dem Deckel`, async () => {
        spielStand = new BehaviorSubject<any>(stand(stufe));
        await erstellen([beitrag()]);

        expect(einladung()!.querySelector('span')!.textContent!.replace(/\s+/g, ' ').trim()).toBe(
          'Punkte, Meilensteine und Rangliste? Spielgefühl einschalten',
        );
        expect(einladung()!.querySelector('mat-icon')!.getAttribute('aria-hidden')).toBe('true');
        expect(einladung()!.querySelector('a')!.getAttribute('href')).toBe('/fortschritt');
        expect((fixture.nativeElement.querySelector('app-album') as HTMLElement).contains(einladung())).toBeTrue();
        expect(album().punkte).toBeNull();
      });
    }

    it('lädt auch ohne eigene Beiträge ein', async () => {
      spielStand = new BehaviorSubject<any>(stand(null));
      await erstellen([]);

      expect(einladung()).not.toBeNull();
    });

    it('ohne Schalter (bisheriges Modell) und mit Spielgefühl an keine Einladung', async () => {
      spielStand = new BehaviorSubject<any>(null);
      await erstellen([beitrag()]);
      expect(einladung()).toBeNull();

      spielStand.next(stand('fuer_mich'));
      fixture.detectChanges();
      expect(einladung()).toBeNull();
      // Bis zu einem neuen Wortlaut: der Weg zur Wahl auch hier
      expect(
        fixture.nativeElement.querySelector('[data-testid="spielgefuehl-aendern"]').getAttribute('href'),
      ).toBe('/einwilligung#spielgefuehl');
    });

    it('gibt dem Deckel die Punkte, bei „Nur für mich“ ohne Platz', async () => {
      spielStand = new BehaviorSubject<any>(stand('fuer_mich'));
      punkte = new BehaviorSubject<number | null>(17);
      await erstellen([beitrag()]);

      expect(album().punkte).toBe(17);
      expect(album().ranglistenPlatz).toBeNull();
      expect(album().fortschrittPfad).toBe('/fortschritt');
      expect(ranglisteLaden).not.toHaveBeenCalled();
    });

    it('gibt bei Stufe „Rangliste“ den eigenen Platz mit, sobald die Liste sichtbar ist', async () => {
      spielStand = new BehaviorSubject<any>(stand('rangliste'));
      punkte = new BehaviorSubject<number | null>(40);
      ranglisteLaden = jasmine.createSpy('ranglisteLaden').and.returnValue(
        of({
          teilnehmen: true,
          rangliste: { oben: [{ platz: 3, name: 'x', punkte: 40, ich: true }], eigener: null, teilnehmende: 12 },
        }),
      );
      await erstellen([beitrag()]);

      expect(album().ranglistenPlatz).toBe(3);
      expect(ranglisteLaden).toHaveBeenCalledOnceWith(true);
    });

    it('ohne sichtbare Rangliste (unter zehn) kein Platz', async () => {
      spielStand = new BehaviorSubject<any>(stand('rangliste'));
      punkte = new BehaviorSubject<number | null>(40);
      ranglisteLaden = jasmine.createSpy('ranglisteLaden').and.returnValue(of({ teilnehmen: true, rangliste: null }));
      await erstellen([beitrag()]);

      expect(album().ranglistenPlatz).toBeNull();
    });
  });

  it('laedt nach dem Ändern still nach und laesst das Album stehen', async () => {
    verwalten.aendern.and.returnValue(of(true));
    await erstellen([beitrag()]);
    const vorher = album();

    album().aendern.emit(album().eintraege[0].karte);
    fixture.detectChanges();

    expect(verwalten.aendern).toHaveBeenCalledWith(jasmine.objectContaining({ id: 'b1' }));
    expect(alleLaden).toHaveBeenCalledTimes(2);
    expect(album()).toBe(vorher);
  });

  it('laedt nach abgebrochenem Ändern nicht nach', async () => {
    verwalten.aendern.and.returnValue(of(false));
    await erstellen([beitrag()]);

    album().aendern.emit(album().eintraege[0].karte);

    expect(alleLaden).toHaveBeenCalledTimes(1);
  });

  it('laedt nach dem Löschen nach, ohne den gelöschten Beitrag', async () => {
    let antwort = [beitrag({ id: 'b1' }), beitrag({ id: 'b2' })];
    verwalten.loeschen.and.returnValue(of(true));
    konfigurieren(() => of({ beitraege: antwort, gesamt: antwort.length }));
    await TestBed.compileComponents();
    fixture = TestBed.createComponent(MeineBeitraegeComponent);
    fixture.detectChanges();

    antwort = [beitrag({ id: 'b2' })];
    album().loeschen.emit(album().eintraege[0].karte);
    fixture.detectChanges();

    expect(verwalten.loeschen).toHaveBeenCalledWith('b1');
    expect(karten().length).toBe(1);
  });

  it('nimmt den gelöschten Beitrag sofort heraus und meldet, wenn das Nachladen scheitert', async () => {
    let scheitern = false;
    const antwort = [beitrag({ id: 'b1' }), beitrag({ id: 'b2' })];
    verwalten.loeschen.and.returnValue(of(true));
    konfigurieren(() => (scheitern ? throwError(() => new Error('weg')) : of({ beitraege: antwort, gesamt: 2 })));
    await TestBed.compileComponents();
    fixture = TestBed.createComponent(MeineBeitraegeComponent);
    fixture.detectChanges();
    const snackBar = TestBed.inject(MatSnackBar) as jasmine.SpyObj<MatSnackBar>;

    scheitern = true;
    album().loeschen.emit(album().eintraege[0].karte);
    fixture.detectChanges();

    expect(karten().length).toBe(1);
    expect(snackBar.open).toHaveBeenCalledWith('Deine Beiträge ließen sich gerade nicht aktualisieren.', 'OK', { duration: 5000 });
    expect(fixture.nativeElement.querySelector('[role="alert"]')).toBeNull();
  });

  it('laedt nach einem Ausfall von selbst nach, ohne dass jemand tippt', fakeAsync(() => {
    let da = false;
    konfigurieren(() => (da ? of({ beitraege: [beitrag()], gesamt: 1 }) : throwError(() => ({ status: 503 }))));
    fixture = TestBed.createComponent(MeineBeitraegeComponent);
    fixture.detectChanges();
    expect(text('.hinweis-box')).toContain('Die Seite versucht es weiter.');

    tick(WIEDERHOLUNG_MS[0]);
    expect(alleLaden).toHaveBeenCalledTimes(2);
    // Der zweite Versuch wartet laenger
    tick(WIEDERHOLUNG_MS[0]);
    expect(alleLaden).toHaveBeenCalledTimes(2);

    da = true;
    tick(WIEDERHOLUNG_MS[1] - WIEDERHOLUNG_MS[0]);
    fixture.detectChanges();
    expect(fixture.nativeElement.querySelector('.hinweis-box')).toBeNull();
    expect(fixture.nativeElement.querySelector('app-album')).not.toBeNull();

    tick(WIEDERHOLUNG_MS[4]);
    expect(alleLaden).toHaveBeenCalledTimes(3);
    fixture.destroy();
    flush();
  }));

  it('bietet bei einem Ladefehler einen neuen Versuch an, ohne „neu laden“', async () => {
    konfigurieren(() => throwError(() => new Error('weg')));
    await TestBed.compileComponents();
    fixture = TestBed.createComponent(MeineBeitraegeComponent);
    fixture.detectChanges();

    const meldung = text('[role="alert"]');
    expect(meldung).toContain('ließen sich gerade nicht laden');
    expect(meldung).not.toMatch(/neu laden/i);
    expect(fixture.nativeElement.querySelector('.beitraege-leer')).toBeNull();
  });

  describe('Meine Aussagen (#760)', () => {
    function reiter(): string[] {
      return Array.from(fixture.nativeElement.querySelectorAll('[role="tab"]')).map(
        (el) => (el as HTMLElement).getAttribute('aria-label')!,
      );
    }

    it('zeigt den Reiter nicht, solange der Schalter aus ist', async () => {
      besuchStand = new BehaviorSubject<any>({ nutzung_seit_letztem_besuch: 0, antworten_auf_eigene_aussagen: null });
      await erstellen([]);

      expect(reiter()).toEqual(['Meine Antworten', 'Meine Fundstücke']);
      expect(fixture.nativeElement.querySelector('app-meine-aussagen')).toBeNull();
    });

    it('zeigt den Reiter mit Schalter und lädt die Aussagen erst beim Öffnen', async () => {
      besuchStand = new BehaviorSubject<any>({ nutzung_seit_letztem_besuch: 0, antworten_auf_eigene_aussagen: 2 });
      await erstellen([]);

      expect(reiter()).toEqual(['Meine Antworten', 'Meine Fundstücke', 'Meine Aussagen']);
      expect(fixture.nativeElement.querySelector('app-meine-aussagen')).toBeNull();
      (fixture.nativeElement.querySelector('#meine-tab-aussagen') as HTMLButtonElement).click();
      fixture.detectChanges();
      expect(fixture.nativeElement.querySelector('app-meine-aussagen')).not.toBeNull();
    });

    it('öffnet ?tab=aussagen nur mit Schalter, sonst bleibt „Meine Antworten“ und die Adresse auch', async () => {
      besuchStand = new BehaviorSubject<any>(null);
      konfigurieren(() => of({ beitraege: [], gesamt: 0 }));
      const route = TestBed.inject(ActivatedRoute);
      spyOn(route.snapshot.queryParamMap, 'get').and.returnValue('aussagen');
      await TestBed.compileComponents();
      fixture = TestBed.createComponent(MeineBeitraegeComponent);
      fixture.detectChanges();
      const navigieren = router.navigate as jasmine.Spy;
      navigieren.calls.reset();

      // Besuch noch unbekannt: abwarten
      expect(fixture.componentInstance.tab).toBe('beitraege');
      expect(navigieren).not.toHaveBeenCalled();

      // Besuch ohne Schalter: der Wunsch verfällt, Kopf und Adresse sagen nicht „Meine Aussagen“
      besuchStand.next({ nutzung_seit_letztem_besuch: 0, antworten_auf_eigene_aussagen: null });
      fixture.detectChanges();
      expect(fixture.componentInstance.tab).toBe('beitraege');
      expect(reiter()).toEqual(['Meine Antworten', 'Meine Fundstücke']);
      expect(navigieren).toHaveBeenCalledWith([], jasmine.objectContaining({ queryParams: { tab: null } }));
    });

    it('öffnet ?tab=aussagen, sobald der Besuch den Schalter bestätigt', async () => {
      besuchStand = new BehaviorSubject<any>(null);
      konfigurieren(() => of({ beitraege: [], gesamt: 0 }));
      const route = TestBed.inject(ActivatedRoute);
      spyOn(route.snapshot.queryParamMap, 'get').and.returnValue('aussagen');
      await TestBed.compileComponents();
      fixture = TestBed.createComponent(MeineBeitraegeComponent);
      fixture.detectChanges();

      besuchStand.next({ nutzung_seit_letztem_besuch: 0, antworten_auf_eigene_aussagen: 1 });
      fixture.detectChanges();
      expect(fixture.componentInstance.tab).toBe('aussagen');
      expect(fixture.nativeElement.querySelector('app-meine-aussagen')).not.toBeNull();
    });
  });

  it('sagt, wenn es noch keine Beitraege gibt', async () => {
    await erstellen([]);

    expect(text('.beitraege-leer')).toBe('Du hast noch keine Beiträge.');
    expect(karten().length).toBe(0);
  });

  describe('erster Schritt im leeren Zustand (#645)', () => {
    function unbeantwortete(n: number) {
      return Array.from({ length: n }, (_, i) => ({
        statement_id: `a-${i + 1}`,
        statement_text: `Unbeantwortete Aussage ${i + 1}`,
        personen_ohne_treffer: 0,
        themen: [],
      }));
    }

    function eintraege(): HTMLElement[] {
      return Array.from(fixture.nativeElement.querySelectorAll('[data-testid="unbeantwortete-aussage"]'));
    }

    it('zeigt die ersten drei unbeantworteten Aussagen mit "Antworten" ins Kommentarformular', async () => {
      unbeantworteteLaden.and.returnValue(of(unbeantwortete(5)));
      await erstellen([]);

      expect(text('.erster-schritt h2')).toBe('Fang mit einer unbeantworteten Aussage an');
      expect(eintraege().map((e) => e.querySelector('.aussagekarte-titel')!.textContent!.trim())).toEqual([
        'Unbeantwortete Aussage 1',
        'Unbeantwortete Aussage 2',
        'Unbeantwortete Aussage 3',
      ]);
      const antworten = eintraege()[0].querySelector('a.antworten') as HTMLAnchorElement;
      expect(antworten.textContent!.trim()).toBe('Antworten');
      // Nebenknopf: "Beitragen" bleibt der einzige Hauptknopf der Seite
      expect(antworten.classList).not.toContain('dark-green-button');
      expect(antworten.getAttribute('href')).toBe('/workflow/add-commentary?aussage=a-1&von=hier-fehlt-eine-antwort');
      // „Melden“ im Fuß jeder Karte (DSA Art. 16, 09.12.): die Karte kennt ihre Aussage
      expect(eintraege().map((e) => !!e.querySelector('.aussagekarte-fuss button.melden-knopf'))).toEqual([true, true, true]);
      expect(
        (fixture.nativeElement.querySelector('.alle-unbeantworteten') as HTMLAnchorElement).getAttribute('href'),
      ).toBe('/hier-fehlt-eine-antwort');
      // "Beitragen" bleibt als zweiter Weg.
      expect(fixture.nativeElement.querySelector('.beitraege-leer-knopf')).not.toBeNull();
    });

    it('zeigt ohne unbeantwortete Aussagen oder bei einem Ladefehler nur "Beitragen"', async () => {
      unbeantworteteLaden.and.returnValue(throwError(() => new Error('weg')));
      await erstellen([]);

      expect(fixture.nativeElement.querySelector('.erster-schritt')).toBeNull();
      expect(fixture.nativeElement.querySelector('.beitraege-leer-knopf')).not.toBeNull();
    });

    it('fragt mit eigenen Beiträgen nicht nach unbeantworteten Aussagen', async () => {
      await erstellen([beitrag()]);

      expect(unbeantworteteLaden).not.toHaveBeenCalled();
    });
  });

  // Design-Audit C8 (#512): Der leere Zustand war nur ein Satz, ohne Weg weiter.
  it('fuehrt aus dem leeren Zustand zum Beitragen', async () => {
    await erstellen([]);
    const navigieren = TestBed.inject(Router).navigate as jasmine.Spy;
    navigieren.calls.reset();

    const knopf = fixture.nativeElement.querySelector('.beitraege-leer-knopf') as HTMLButtonElement;
    expect(knopf.textContent!.trim()).toBe('Beitragen');
    knopf.click();

    expect(navigieren).toHaveBeenCalledWith(['/contribute']);
  });
});
