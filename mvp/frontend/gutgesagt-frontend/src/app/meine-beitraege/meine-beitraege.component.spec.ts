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
import { HaeppchenGeraet } from '../haeppchen/haeppchen-geraet';
import { HaeppchenService } from '../services/haeppchen.service';

describe('MeineBeitraegeComponent', () => {
  let fixture: ComponentFixture<MeineBeitraegeComponent>;
  let router: Router;
  let eigeneLaden: jasmine.Spy;
  let alleLaden: jasmine.Spy;
  let verwalten: jasmine.SpyObj<BeitragVerwaltenService>;
  /** Was "Antwort fehlt" liefert; Standard: keine. */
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

  describe('Schritt „Antwort“ ohne Reiter (v1.9.0)', () => {
    it('zeigt die eigenen Antworten, keine Reiter und keinen Hinweis auf den früheren Namen', async () => {
      await erstellen([beitrag()]);

      expect(fixture.nativeElement.querySelector('[role="tablist"]')).toBeNull();
      expect(fixture.nativeElement.querySelector('[data-testid="frueher-name"]')).toBeNull();
      expect(fixture.nativeElement.querySelector('app-album')).not.toBeNull();
      expect(fixture.nativeElement.querySelector('app-meine-einwuerfe')).toBeNull();
      expect(fixture.nativeElement.querySelector('app-gemerkt')).toBeNull();
      expect(fixture.nativeElement.querySelector('app-spickzettel-reiter')).toBeNull();
      expect(eigeneLaden).not.toHaveBeenCalled();
    });

    it('nennt oben, wie oft die eigenen Antworten genutzt wurden', async () => {
      await erstellen([beitrag({ id: 'b1', usage_count: 12 }), beitrag({ id: 'b2', usage_count: 3 })]);

      expect(text('[data-testid="nutzung-gesamt"]')).toBe('15-mal genutzt');
    });

    it('lässt die Zeile ohne Nutzung weg', async () => {
      await erstellen([beitrag({ usage_count: 0 })]);

      expect(fixture.nativeElement.querySelector('[data-testid="nutzung-gesamt"]')).toBeNull();
    });

    it('leitet die alte Adresse ?tab=einwuerfe zum Schritt „Fund“ weiter', async () => {
      konfigurieren(() => of({ beitraege: [], gesamt: 0 }));
      spyOn(TestBed.inject(ActivatedRoute).snapshot.queryParamMap, 'get').and.returnValue('einwuerfe');
      const zu = spyOn(router, 'navigateByUrl').and.resolveTo(true);
      await TestBed.compileComponents();
      fixture = TestBed.createComponent(MeineBeitraegeComponent);
      fixture.detectChanges();

      expect(zu).toHaveBeenCalledWith('/mitschreiben/fund', { replaceUrl: true });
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

    describe('mit Schalter nach_und_nach', () => {
      let geuebt: number;
      const mitSchalter = () => [
        { provide: FunktionenService, useValue: { an: (name: string) => signal(name === 'nach_und_nach'), stand$: () => of(null), laeuft: () => signal(false) } },
        { provide: HaeppchenGeraet, useValue: { geuebt: () => geuebt } },
      ];

      async function erstellenMit(results: any[]): Promise<void> {
        spielStand = new BehaviorSubject<any>(stand(null));
        konfigurieren(() => of({ beitraege: results, gesamt: results.length }), mitSchalter());
        await TestBed.compileComponents();
        fixture = TestBed.createComponent(MeineBeitraegeComponent);
        fixture.detectChanges();
      }

      it('ohne eigene Antwort und ohne Übung noch keine Einladung', async () => {
        geuebt = 0;
        await erstellenMit([]);
        expect(einladung()).toBeNull();
      });

      it('nach der ersten Übung steht sie da', async () => {
        geuebt = 1;
        await erstellenMit([]);
        expect(einladung()).not.toBeNull();
      });

      it('wer schon Antworten hat, verliert nichts', async () => {
        geuebt = 0;
        await erstellenMit([beitrag()]);
        expect(einladung()).not.toBeNull();
      });
    });

    // Gefüllt = tun (Sebastian 16.12.2026): Punkte und Platz stehen nur noch auf „Fortschritt“
    it('fragt die Rangliste nicht nach dem eigenen Platz und zeigt im Deckel keine Punkte', async () => {
      spielStand = new BehaviorSubject<any>(stand('rangliste'));
      punkte = new BehaviorSubject<number | null>(40);
      await erstellen([beitrag()]);

      expect(ranglisteLaden).not.toHaveBeenCalled();
      expect(fixture.nativeElement.querySelector('[data-testid="zahl-punkte"]')).toBeNull();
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
    expect(snackBar.open).toHaveBeenCalledWith('Deine Beiträge ließen sich gerade nicht aktualisieren.', 'OK', jasmine.objectContaining({ duration: 5000 }));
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

  describe('Deine Aussagen (#760)', () => {
    it('zeigt den Abschnitt nicht, solange der Schalter aus ist', async () => {
      besuchStand = new BehaviorSubject<any>({ nutzung_seit_letztem_besuch: 0, antworten_auf_eigene_aussagen: null });
      await erstellen([]);

      expect(fixture.nativeElement.querySelector('app-meine-aussagen')).toBeNull();
    });

    it('zeigt den Abschnitt mit Schalter unter den Antworten, ohne Reiter', async () => {
      besuchStand = new BehaviorSubject<any>({ nutzung_seit_letztem_besuch: 0, antworten_auf_eigene_aussagen: 2 });
      await erstellen([]);

      expect(fixture.nativeElement.querySelector('app-meine-aussagen')).not.toBeNull();
      expect(text('#meine-aussagen-titel')).toBe('Deine Aussagen');
      expect(fixture.nativeElement.querySelector('[role="tab"]')).toBeNull();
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

    it('zeigt die ersten drei unbeantworteten Aussagen mit "Antwort schreiben" ins Kommentarformular', async () => {
      unbeantworteteLaden.and.returnValue(of(unbeantwortete(5)));
      await erstellen([]);

      expect(text('.erster-schritt h2')).toBe('Fang mit einer unbeantworteten Aussage an');
      expect(eintraege().map((e) => e.querySelector('.aussagekarte-titel')!.textContent!.trim())).toEqual([
        'Unbeantwortete Aussage 1',
        'Unbeantwortete Aussage 2',
        'Unbeantwortete Aussage 3',
      ]);
      const antworten = eintraege()[0].querySelector('a.antworten') as HTMLAnchorElement;
      expect(antworten.querySelector('span')!.textContent!.trim()).toBe('Antwort schreiben');
      // Gefüllt seit 22.12.2026, mit eigener Form statt der Knopf-Klasse
      expect(antworten.classList).not.toContain('dark-green-button');
      expect(antworten.getAttribute('href')).toBe('/workflow/add-commentary?aussage=a-1&von=hier-fehlt-eine-antwort');
      // Das Menü mit „Melden“ in der Blase jeder Karte (DSA Art. 16, 09.12.): die Karte kennt ihre Aussage
      expect(eintraege().map((e) => !!e.querySelector('.aussagekarte-ecke button.menue-knopf'))).toEqual([true, true, true]);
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
