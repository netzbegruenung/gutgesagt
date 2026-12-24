import { signal } from '@angular/core';
import { ComponentFixture, TestBed, fakeAsync, flushMicrotasks, tick } from '@angular/core/testing';
import { HttpErrorResponse, provideHttpClient } from '@angular/common/http';
import { provideHttpClientTesting } from '@angular/common/http/testing';
import { ActivatedRoute, convertToParamMap, provideRouter } from '@angular/router';
import { BehaviorSubject, NEVER, Observable, Subject, of, throwError } from 'rxjs';

import { BlockierenService, BlockiertAusblenden } from '../services/blockieren.service';
import { BeitragAnsichtComponent } from './beitrag-ansicht.component';
import { beitragsLink } from '../shared/beitrags-link';
import { BeitragAnsicht, ContentService } from '../services/content.service';
import { LoggingService } from '../services/logging.service';
import { BeitragskarteComponent } from '../beitragskarte/beitragskarte.component';
import { BeitragskarteStubComponent } from '../beitragskarte/beitragskarte.stub';
import { AussageNetz, BeitragNetz, NachbarnService, NetzNachbar } from '../netz/netz';
import { NetzStandService } from '../netz/netz-stand';
import { UebergangService } from '../netz/uebergang';
import { FunktionenService } from '../services/funktionen.service';
import { KartenDaten, ausEinzelansicht } from '../beitragskarte/karten-daten';
import { LADE_TIMEOUT_MS, WIEDERHOLUNG_MS } from '../shared/lade-wiederholung';

describe('BeitragAnsichtComponent', () => {
  let fixture: ComponentFixture<BeitragAnsichtComponent>;
  let contentService: jasmine.SpyObj<ContentService>;
  let params: BehaviorSubject<ReturnType<typeof convertToParamMap>>;

  function beitrag(felder: Partial<BeitragAnsicht> = {}): BeitragAnsicht {
    return {
      id: 'b-1',
      content_type: 'commentary',
      title: 'Wärmepumpe lohnt sich auch im Altbau',
      text: 'Text',
      created: '2026-11-01T12:00:00Z',
      references: [],
      ...felder,
    } as BeitragAnsicht;
  }

  async function oeffnen(
    antwort: Observable<BeitragAnsicht>,
    id = 'b-1',
    nachbarn: NetzNachbar[] | null = null,
    uebergang: Partial<UebergangService> | null = null,
    /** Schalter detail_netz an, die Nachbarn kommen erst mit `netzKommt.next()`. */
    netzKommt: Subject<BeitragNetz | null> | null = null,
  ): Promise<void> {
    const nachbarnService = jasmine.createSpyObj('NachbarnService', ['beitrag', 'vorladen', 'leeren']);
    nachbarnService.beitrag.and.returnValue(netzKommt ?? of(nachbarn ? { nachbarn, paare: [] } : null));
    contentService = jasmine.createSpyObj('ContentService', ['beitragLaden']);
    contentService.beitragLaden.and.returnValue(antwort);
    params = new BehaviorSubject(convertToParamMap({ id }));

    await TestBed.configureTestingModule({
      imports: [BeitragAnsichtComponent],
      providers: [
        provideRouter([]),
        // Die Themen der Aussage (app-aussage-themen) laden die Themenliste
        provideHttpClient(),
        provideHttpClientTesting(),
        { provide: ActivatedRoute, useValue: { paramMap: params.asObservable() } },
        { provide: ContentService, useValue: contentService },
        { provide: NachbarnService, useValue: nachbarnService },
        { provide: LoggingService, useValue: jasmine.createSpyObj('LoggingService', ['warn', 'error']) },
        ...(uebergang ? [{ provide: UebergangService, useValue: uebergang }] : []),
        ...(netzKommt ? [{ provide: FunktionenService, useValue: { an: () => signal(true).asReadonly() } }] : []),
      ],
    })
      .overrideComponent(BeitragAnsichtComponent, {
        remove: { imports: [BeitragskarteComponent] },
        add: { imports: [BeitragskarteStubComponent] },
      })
      .compileComponents();

    fixture = TestBed.createComponent(BeitragAnsichtComponent);
    fixture.detectChanges();
  }

  function karte(): BeitragskarteStubComponent | null {
    const element = fixture.debugElement.query((d) => d.componentInstance instanceof BeitragskarteStubComponent);
    return element?.componentInstance ?? null;
  }

  function text(): string {
    return (fixture.nativeElement as HTMLElement).textContent ?? '';
  }

  function fehler(status: number): Observable<never> {
    return throwError(() => new HttpErrorResponse({ status }));
  }

  describe('Laden', () => {
    it('laedt den Beitrag zur ID aus der Adresse', async () => {
      await oeffnen(of(beitrag()), 'b-7');

      expect(contentService.beitragLaden).toHaveBeenCalledWith('b-7');
    });

    it('zeigt ihn als volle Karte mit Abstimmen, ohne Link auf sich selbst', async () => {
      await oeffnen(of(beitrag()));

      expect(karte()?.daten?.titel).toBe('Wärmepumpe lohnt sich auch im Altbau');
      expect(karte()?.variante).toBe('voll');
      expect(karte()?.abstimmenSichtbar).toBeTrue();
      expect(karte()?.ansichtVerlinkt).toBeFalse();
    });

    it('zeigt die eigene Stimme an der Karte', async () => {
      await oeffnen(of(beitrag({ user_vote: 'like' })));

      expect(karte()?.daten?.stimme).toBe('like');
    });

    it('zeigt jeden Beitragstyp, auch ein Bild', async () => {
      await oeffnen(of(beitrag({ content_type: 'image', image_url: 'https://example.org/b.jpg' })));

      expect(karte()?.daten?.typ).toBe('image');
      expect(karte()?.daten?.bildUrl).toBe('https://example.org/b.jpg');
    });

    it('laedt neu, wenn sich die ID in der Adresse aendert', async () => {
      await oeffnen(of(beitrag()));

      params.next(convertToParamMap({ id: 'b-2' }));

      expect(contentService.beitragLaden).toHaveBeenCalledWith('b-2');
    });

    it('behaelt beim Wechsel Karte und Netz, bis der neue Beitrag da ist (kein Neuladen)', async () => {
      await oeffnen(of(beitrag()), 'b-1', [{ id: 'a-1', art: 'aussage', text: 'Die Aussage', kante: 'antwort' }]);
      fixture.detectChanges();
      const neu = new Subject<BeitragAnsicht>();
      contentService.beitragLaden.and.returnValue(neu);
      const stand = TestBed.inject(NetzStandService);

      params.next(convertToParamMap({ id: 'b-2' }));
      fixture.detectChanges();
      expect(karte()?.daten?.id).toBe('b-1');
      expect(stand.inhalt()?.zentrum.id).toBe('b-1');
      expect(fixture.nativeElement.querySelector('mat-spinner')).toBeNull();
      expect(fixture.nativeElement.querySelector('.beitrag-ansicht')?.getAttribute('aria-busy')).toBe('true');

      neu.next(beitrag({ id: 'b-2', title: 'Neu' }));
      fixture.detectChanges();
      expect(karte()?.daten?.id).toBe('b-2');
      expect(stand.inhalt()?.zentrum.id).toBe('b-2');
      expect(fixture.nativeElement.querySelector('.beitrag-ansicht')?.hasAttribute('aria-busy')).toBeFalse();
    });

    it('fragt beim Wechsel Beitrag und Nachbarn gleichzeitig an, nicht nacheinander', async () => {
      await oeffnen(of(beitrag()), 'b-1', [{ id: 'a-1', art: 'aussage', text: 'Die Aussage', kante: 'antwort' }]);
      fixture.detectChanges();
      contentService.beitragLaden.and.returnValue(new Subject<BeitragAnsicht>());
      const nachbarn = TestBed.inject(NachbarnService) as jasmine.SpyObj<NachbarnService>;

      params.next(convertToParamMap({ id: 'b-2' }));

      // Der Beitrag ist noch nicht da, die Nachbarn sind schon angefragt
      expect(nachbarn.beitrag).toHaveBeenCalledWith('b-2');
    });

    it('fragt beim Einstieg ueber einen Link die Nachbarn erst nach dem Beitrag an (eine 404 je toter Adresse)', async () => {
      await oeffnen(fehler(404), 'b-1', [{ id: 'a-1', art: 'aussage', text: 'Die Aussage', kante: 'antwort' }]);
      fixture.detectChanges();
      const nachbarn = TestBed.inject(NachbarnService) as jasmine.SpyObj<NachbarnService>;

      expect(nachbarn.beitrag).not.toHaveBeenCalled();
      expect(TestBed.inject(NetzStandService).inhalt()).toBeNull();
    });
  });

  describe('Netz (Schalter detail_netz)', () => {
    it('zeigt ohne Nachbarn (Schalter aus) weder Netz noch Merkmale', async () => {
      await oeffnen(of(beitrag()), 'b-1', null);
      fixture.detectChanges();

      expect(TestBed.inject(NetzStandService).inhalt()).toBeNull();
      expect(fixture.nativeElement.querySelector('app-beitrag-auswertung')).toBeNull();
      expect(karte()!.angabenRechts).toBeFalse();
      // Auch die alte Beitragsseite ist die Seite: der Name voll („Karte leise, Seite voll“, 17.12.2026)
      expect(karte()!.namenStil).toBe('voll');
      expect(fixture.nativeElement.querySelector('.zweispaltig')).toBeNull();
    });

    it('zeigt mit Nachbarn das Netz (im Rahmen) und die Merkmale des Beitrags', async () => {
      await oeffnen(of(beitrag()), 'b-1', [{ id: 'a-1', art: 'aussage', text: 'Die Aussage', kante: 'antwort' }]);
      fixture.detectChanges();

      const inhalt = TestBed.inject(NetzStandService).inhalt();
      expect(inhalt?.zentrum).toEqual(jasmine.objectContaining({ id: 'b-1', art: 'commentary' }));
      expect(inhalt?.nachbarn.map((n) => n.id)).toEqual(['a-1']);
      // Am Desktop zweispaltig; die Merkmale stehen im DOM nach der Karte (Lesereihenfolge)
      const seite = fixture.nativeElement.querySelector('.beitrag-ansicht.zweispaltig') as HTMLElement;
      expect(seite).not.toBeNull();
      const reihe = Array.from(seite.querySelectorAll('app-beitragskarte, app-beitrag-auswertung')).map((e) => e.tagName.toLowerCase());
      expect(reihe).toEqual(['app-beitragskarte', 'app-beitrag-auswertung']);
      expect(seite.querySelector('.links app-beitragskarte')).not.toBeNull();
      expect(seite.querySelector('.links app-beitrag-auswertung')).not.toBeNull();
      expect(seite.querySelector('app-beitrag-auswertung h2')?.textContent).toContain('Auswertung dieser Antwort');
      // Herkunftszeile und Stil stehen rechts, die Karte nennt sie nicht noch einmal (17.12.2026)
      expect(karte()!.angabenRechts).toBeTrue();
      expect(karte()!.namenStil).toBe('voll');
      // Den Typ nennt der Kartenkopf; unter den Merkmalen steht er nicht noch einmal (16.12.2026)
      expect(seite.querySelector('[data-merkmal="typ"]')).toBeNull();
      expect(seite.querySelector('app-beitrag-auswertung .z-inhalt')!.textContent!).not.toContain('Antwort');
    });

    // Gefüllt = tun (Sebastian 16.12.2026): jede Angabe einmal
    it('nennt Typ, Länge und „genutzt“ nicht doppelt: keine Pille „Antwort“, keine Kachel „Länge“, Nutzung nur als Merkmal', async () => {
      await oeffnen(of(beitrag({ usage_count: 5 } as Partial<BeitragAnsicht>)), 'b-1', [{ id: 'a-1', art: 'aussage', text: 'Die Aussage', kante: 'antwort' }]);
      fixture.detectChanges();

      const ansicht = fixture.componentInstance;
      expect(ansicht.merkmale.map((m) => m.schluessel)).not.toContain('typ');
      expect(ansicht.merkmale.map((m) => m.schluessel)).not.toContain('laenge');
      // Die Herkünfte stehen als Liste, nicht als Zahl
      expect(ansicht.merkmale.map((m) => m.schluessel)).not.toContain('herkunft');
      expect(ansicht.merkmale.map((m) => m.schluessel)).toContain('nutzung');
      expect(karte()!.nutzungZeigen).toBeFalse();

      // Kopiert jemand, zieht die Kachel nach
      ansicht.kennzahlenNeu({ id: 'b-1', guete: undefined, nutzung: 6 });
      expect(ansicht.merkmale.find((m) => m.schluessel === 'nutzung')?.kurz).toBe('6×');
    });

    it('zeigt ohne Merkmale „genutzt“ weiter in der Karte', async () => {
      await oeffnen(of(beitrag({ usage_count: 3 } as Partial<BeitragAnsicht>)), 'b-1', null);
      fixture.detectChanges();

      expect(karte()!.nutzungZeigen).toBeTrue();
    });

    it('steht gleich fertig da: Spalten und Merkmale warten nicht auf die Nachbarn, die Karte springt nicht', async () => {
      const netz = new Subject<BeitragNetz | null>();
      await oeffnen(of(beitrag()), 'b-1', null, null, netz);
      fixture.detectChanges();
      const seite: HTMLElement = fixture.nativeElement;
      expect(seite.querySelector('.beitrag-ansicht.zweispaltig app-beitrag-auswertung')).not.toBeNull();
      // Bildschirmhoch, bis das Netz da ist: die Fusszeile blitzt nicht auf
      expect(seite.classList).toContain('netz-offen');

      // Auch wenn gar keine kommen, bleibt die Karte, wo sie ist
      netz.next(null);
      fixture.detectChanges();
      expect(seite.querySelector('.beitrag-ansicht.zweispaltig app-beitrag-auswertung')).not.toBeNull();
      expect(seite.classList).not.toContain('netz-offen');
    });

    it('stellt bei mehreren Aussagen den Beitrag in die Mitte, die Aussagen um ihn', async () => {
      const netz = new Subject<BeitragNetz | null>();
      await oeffnen(of(beitrag()), 'b-1', null, null, netz);
      const bild = (id: string): AussageNetz => ({
        aussage: { id, text: id, themen: [] },
        antworten: [{ id: `k-${id}`, content_type: 'commentary', titel: 'K', nutzung: 1 }],
        nachbarn: [],
        paare: [],
        gesucht: null,
        mehr_antworten: false,
      });
      const aussagen: NetzNachbar[] = [
        { id: 'a-1', art: 'aussage', text: 'Eins', kante: 'antwort' },
        { id: 'a-2', art: 'aussage', text: 'Zwei', kante: 'antwort' },
      ];
      netz.next({
        nachbarn: aussagen,
        paare: [],
        sternbild: bild('a-1'),
      });
      fixture.detectChanges();

      const inhalt = TestBed.inject(NetzStandService).inhalt();
      expect(inhalt?.zentrum).toEqual(jasmine.objectContaining({ id: 'b-1', art: 'commentary' }));
      expect(inhalt?.nachbarn.map((n) => n.id)).toEqual(['a-1', 'a-2']);
      expect(inhalt?.hier ?? null).toBeNull();
    });

    it('stellt den Beitrag ins Sternbild seiner Aussage, auch wenn er nicht unter den gelieferten Antworten ist', async () => {
      const netz = new Subject<BeitragNetz | null>();
      await oeffnen(of(beitrag()), 'b-1', null, null, netz);
      const antworten = Array.from({ length: 14 }, (_, i) => ({ id: `k-${i}`, content_type: 'commentary', titel: `K${i}`, nutzung: 50 - i }));
      netz.next({
        nachbarn: [{ id: 'a-1', art: 'aussage', text: 'Eins', kante: 'antwort' }],
        paare: [],
        sternbild: {
          aussage: { id: 'a-1', text: 'Eins', themen: [] },
          antworten,
          nachbarn: antworten.map((a) => ({ id: a.id, art: 'commentary', text: a.titel, kante: 'antwort' as const })),
          paare: [],
          gesucht: null,
          mehr_antworten: true,
        },
      });
      fixture.detectChanges();

      const inhalt = TestBed.inject(NetzStandService).inhalt()!;
      expect(inhalt.zentrum.id).toBe('a-1');
      expect(inhalt.hier).toBe('b-1');
      expect(inhalt.nachbarn[0]).toEqual(jasmine.objectContaining({ id: 'b-1', kante: 'antwort' }));
    });

    it('wechselt die Darstellung nicht, wenn das Netz ankommt: Firefox malte die drehende Karte sonst doppelt', async () => {
      // Ein Wechsel von display mitten im View Transition baut in Firefox die benannte Karte neu,
      // die dann fest unter der drehenden liegt (zweites Umdrehen, 17.12.2026)
      const netz = new Subject<BeitragNetz | null>();
      await oeffnen(of(beitrag()), 'b-1', null, null, netz);
      fixture.detectChanges();
      const seite: HTMLElement = fixture.nativeElement;
      // Der Test-Host ist ein div; im Browser ist <app-beitrag-ansicht> ohne eigene Regel inline
      const inline = document.createElement('style');
      inline.textContent = `:where(#${seite.id}) { display: inline; }`;
      document.head.append(inline);
      try {
        expect(seite.classList).toContain('netz-offen');
        const vorher = getComputedStyle(seite).display;

        netz.next(null);
        fixture.detectChanges();
        expect(seite.classList).not.toContain('netz-offen');
        expect(getComputedStyle(seite).display).toBe(vorher);
        expect(vorher).toBe('block');
      } finally {
        inline.remove();
      }
    });

    it('zeigt "aus dem Fangkorb", sobald die Kette es meldet, ohne Namen', async () => {
      await oeffnen(of(beitrag()), 'b-1', [{ id: 'a-1', art: 'aussage', text: 'Die Aussage', kante: 'antwort' }]);
      fixture.componentInstance.fangkorbGemeldet(true);
      fixture.detectChanges();

      expect(text()).toContain('aus einem Fundstück');
    });
  });

  describe('Nicht da', () => {
    it('sagt bei 404, dass es den Beitrag nicht gibt, und zeigt keine Karte', async () => {
      await oeffnen(fehler(404));
      fixture.detectChanges();

      expect(karte()).toBeNull();
      expect(text()).toContain('Dieser Beitrag ist nicht verfügbar.');
    });

    it('unterscheidet eine Stoerung von einem fehlenden Beitrag', async () => {
      await oeffnen(fehler(500));
      fixture.detectChanges();

      expect(karte()).toBeNull();
      expect(text()).toContain('Der Beitrag lässt sich gerade nicht anzeigen.');
    });

    it('laedt nach einer Stoerung von selbst nach, mit wachsenden Abstaenden', fakeAsync(() => {
      void oeffnen(fehler(503));
      flushMicrotasks();
      fixture.detectChanges();
      expect(text()).toContain('Die Seite versucht es weiter.');

      tick(60_000);
      // 2 + 5 + 15 + 30 s, gestreut
      const versuche = contentService.beitragLaden.calls.count();
      expect(versuche).toBeGreaterThanOrEqual(4);
      expect(versuche).toBeLessThanOrEqual(6);

      contentService.beitragLaden.and.returnValue(of(beitrag()));
      tick(WIEDERHOLUNG_MS[4] * 1.3);
      fixture.detectChanges();
      expect(karte()?.daten?.id).toBe('b-1');
      expect(text()).not.toContain('gerade nicht anzeigen');

      tick(WIEDERHOLUNG_MS[4] * 1.3);
      expect(contentService.beitragLaden).toHaveBeenCalledTimes(versuche + 1);
    }));

    it('meldet eine haengende Anfrage nach dem Zeitlimit als Stoerung und versucht es weiter', fakeAsync(() => {
      void oeffnen(NEVER);
      flushMicrotasks();
      fixture.detectChanges();
      expect(text()).not.toContain('gerade nicht anzeigen');

      tick(LADE_TIMEOUT_MS);
      fixture.detectChanges();

      expect(text()).toContain('Der Beitrag lässt sich gerade nicht anzeigen.');
      expect(text()).toContain('Die Seite versucht es weiter.');
      fixture.destroy();
    }));

    it('fragt nach einem Einstieg waehrend der Stoerung auch die Nachbarn noch einmal', fakeAsync(() => {
      const vorab = ausEinzelansicht(beitrag());
      void oeffnen(fehler(503), 'b-1', null, {
        vorlaeufig: () => vorab, kamUeberEinstieg: () => false, drehungZu: () => null,
      } as unknown as Partial<UebergangService>);
      flushMicrotasks();
      const nachbarnService = TestBed.inject(NachbarnService) as jasmine.SpyObj<NachbarnService>;
      expect(nachbarnService.beitrag).toHaveBeenCalledTimes(1);

      contentService.beitragLaden.and.returnValue(of(beitrag()));
      tick(WIEDERHOLUNG_MS[0] * 1.3);

      expect(nachbarnService.beitrag).toHaveBeenCalledTimes(2);
      fixture.destroy();
    }));

    it('fragt bei einem fehlenden Beitrag nicht weiter', fakeAsync(() => {
      void oeffnen(fehler(404));
      flushMicrotasks();

      tick(WIEDERHOLUNG_MS[4] * 1.3);
      fixture.detectChanges();

      expect(contentService.beitragLaden).toHaveBeenCalledTimes(1);
      expect(text()).not.toContain('versucht es weiter');
    }));

    it('fuehrt ohne Beitrag zur Suche', async () => {
      await oeffnen(fehler(404));
      fixture.detectChanges();

      const link: HTMLAnchorElement = fixture.nativeElement.querySelector('a.zur-suche');
      expect(link.getAttribute('href')).toBe('/search');
    });
  });

  describe('Teilen (B7, vorher Link kopieren #603)', () => {
    it('baut die Adresse aus Origin und ID', () => {
      expect(beitragsLink('b-1', 'https://gutgesagt.example')).toBe('https://gutgesagt.example/beitrag/b-1');
    });

    it('teilt ueber die Karte selbst (angezeigte Fassung, Nutzung samt Zaehler), kein Knopf darunter', async () => {
      await oeffnen(of(beitrag()), 'b-7');
      expect(karte()!.teilbar).toBeTrue();
      // Eigener Hauptweg am Desktop: dort bleibt der Knopf, am Handy wandert er ins ⋮-Menue
      expect(karte()!.teilenAlsKnopf).toBeTrue();
      expect(karte()!.ansichtVerlinkt).toBeFalse();
      expect(fixture.nativeElement.querySelector('button.teilen, button.link-kopieren')).toBeNull();
    });
  });

  describe('Aussage und weitere Antworten (#603)', () => {
    function kontext(): HTMLElement | null {
      return fixture.nativeElement.querySelector('app-beitrag-kontext');
    }

    it('gibt Aussage und weitere Antworten aus der Antwort weiter', async () => {
      const aussage = { id: 'a-1', text: 'Wärmepumpen funktionieren nur im Neubau!' };
      const weitere = [{ id: 'b-2', content_type: 'commentary', titel: 'Altbau geht' }];
      await oeffnen(of(beitrag({ aussage, weitere_antworten: weitere })));
      expect(fixture.componentInstance.kontext).toEqual({ aussage, weitere });
      fixture.detectChanges();
      const [oben, unten] = Array.from(fixture.nativeElement.querySelectorAll('app-beitrag-kontext, app-weitere-karten')) as HTMLElement[];
      expect(oben.textContent).toContain('Wärmepumpen funktionieren nur im Neubau!');
      expect(oben.textContent).not.toContain('Altbau geht');
      expect(unten.textContent).toContain('Altbau geht');
    });

    it('stellt die Aussage ueber die Karte, die weiteren Antworten darunter (BDK-Rueckmeldungen)', async () => {
      const aussage = { id: 'a-1', text: 'Wärmepumpen funktionieren nur im Neubau!' };
      await oeffnen(of(beitrag({ aussage, weitere_antworten: [{ id: 'b-2', content_type: 'commentary', titel: 'Altbau geht' }] })));
      // In Dokumentreihenfolge: die Huellen .links/.rechts (Desktop-Spalten) aendern sie nicht
      const reihenfolge = Array.from(
        (fixture.nativeElement as HTMLElement).querySelectorAll('app-beitrag-kontext, app-beitragskarte, app-beitrag-kette, app-weitere-karten'),
      ).map((e) => e.tagName.toLowerCase());
      expect(reihenfolge).toEqual(['app-beitrag-kontext', 'app-beitragskarte', 'app-beitrag-kette', 'app-weitere-karten']);
      expect(karte()?.antwortAufZeigen).toBeFalse();
    });

    it('wartet mit den weiteren Karten auf die Nachbarn und mischt ähnliche Fragen dazu', async () => {
      const netz = new Subject<BeitragNetz | null>();
      const aussage = { id: 'a-1', text: 'Eins' };
      await oeffnen(of(beitrag({ aussage, weitere_antworten: [{ id: 'b-2', content_type: 'commentary', titel: 'Zwei' }] })), 'b-1', null, null, netz);
      fixture.detectChanges();
      expect(fixture.nativeElement.querySelector('[data-testid="weitere-karte"]')).toBeNull();

      netz.next({
        nachbarn: [{ id: 'a-1', art: 'aussage', text: 'Eins', kante: 'antwort' }],
        paare: [],
        sternbild: {
          aussage: { id: 'a-1', text: 'Eins', themen: [] },
          antworten: [],
          nachbarn: [
            { id: 'a-9', art: 'aussage', text: 'Ähnlich', kante: 'aehnlich', weiter: [{ id: 'b-9', art: 'commentary', text: 'Neun', kante: 'antwort' }] },
          ],
          paare: [],
          gesucht: null,
          mehr_antworten: false,
        },
      });
      fixture.detectChanges();
      expect(fixture.componentInstance.weitere.map((k) => k.id)).toEqual(['b-2', 'b-9']);
    });

    it('holt nach dem Blockieren das Netz neu, ohne Vorgeladenes', async () => {
      await oeffnen(of(beitrag()), 'b-1', [{ id: 'a-1', art: 'aussage', text: 'Eins', kante: 'antwort' }]);
      fixture.detectChanges();
      const nachbarn = TestBed.inject(NachbarnService) as jasmine.SpyObj<NachbarnService>;
      nachbarn.beitrag.and.returnValue(of({ nachbarn: [{ id: 'a-2', art: 'aussage', text: 'Zwei', kante: 'antwort' }], paare: [], sternbild: null }));

      TestBed.inject(BlockierenService).geaendert.update((n) => n + 1);
      fixture.detectChanges();

      expect(nachbarn.leeren).toHaveBeenCalled();
      expect(TestBed.inject(NetzStandService).inhalt()?.nachbarn.map((n) => n.id)).toEqual(['a-2']);
    });

    it('behaelt nach dem Blockieren den alten Stand ohne die blockierten Karten, wenn das Neuholen scheitert', async () => {
      const antwort = (id: string): NetzNachbar => ({ id, art: 'commentary', text: id, kante: 'antwort' });
      const frage = (id: string, weiter: NetzNachbar[]): NetzNachbar => ({ id, art: 'aussage', text: id, kante: 'aehnlich', weiter });
      const netz = new Subject<BeitragNetz | null>();
      await oeffnen(of(beitrag({ aussage: { id: 'a-1', text: 'Eins' } })), 'b-1', null, null, netz);
      netz.next({
        nachbarn: [],
        paare: [],
        sternbild: {
          aussage: { id: 'a-1', text: 'Eins', themen: [] },
          antworten: [],
          nachbarn: [antwort('b-1'), antwort('weg-1'), antwort('b-2'), frage('a-2', [antwort('weg-2')]), frage('a-3', [antwort('b-3')])],
          paare: [{ a: 'weg-1', b: 'b-2', naehe: 0.9 }],
          gesucht: null,
          mehr_antworten: false,
        },
      });
      const nachbarn = TestBed.inject(NachbarnService) as jasmine.SpyObj<NachbarnService>;
      const neu = new Subject<BeitragNetz | null>();
      nachbarn.beitrag.and.returnValue(neu);
      // Auch Knoten ohne Karte sind angemeldet, der offene Beitrag nicht
      expect([...TestBed.inject(BlockiertAusblenden).gezeigte()].sort()).toEqual(['b-2', 'b-3', 'weg-1', 'weg-2']);

      TestBed.inject(BlockiertAusblenden).ausblenden('x', ['weg-1', 'weg-2', 'b-1']);
      TestBed.inject(BlockierenService).geaendert.update((n) => n + 1);
      fixture.detectChanges();

      const pruefen = () => {
        const inhalt = TestBed.inject(NetzStandService).inhalt();
        expect(inhalt?.nachbarn.map((n) => n.id)).toEqual(['b-1', 'b-2', 'a-2', 'a-3']);
        expect(inhalt?.paare).toEqual([]);
        expect(fixture.componentInstance.weitere.map((k) => k.id)).toEqual(['b-3']);
      };
      // Schon bevor die Antwort da ist, und auch, wenn keine kommt
      pruefen();
      neu.next(null);
      pruefen();
      fixture.destroy();
      expect(TestBed.inject(BlockiertAusblenden).gezeigte()).toEqual([]);
    });

    it('verwirft einen noch laufenden aelteren Abruf der Nachbarn', async () => {
      const alt = new Subject<BeitragNetz | null>();
      await oeffnen(of(beitrag()), 'b-1', null, null, alt);
      const nachbarn = TestBed.inject(NachbarnService) as jasmine.SpyObj<NachbarnService>;
      const netz = (id: string): BeitragNetz => ({ nachbarn: [{ id, art: 'aussage', text: id, kante: 'antwort' }], paare: [], sternbild: null });
      nachbarn.beitrag.and.returnValue(of(netz('neu')));

      TestBed.inject(BlockierenService).geaendert.update((n) => n + 1);
      fixture.detectChanges();
      alt.next(netz('alt'));

      expect(TestBed.inject(NetzStandService).inhalt()?.nachbarn.map((n) => n.id)).toEqual(['neu']);
    });

    it('zeigt die weiteren Antworten auch, wenn keine Nachbarn kommen', async () => {
      const netz = new Subject<BeitragNetz | null>();
      const aussage = { id: 'a-1', text: 'Eins' };
      await oeffnen(of(beitrag({ aussage, weitere_antworten: [{ id: 'b-2', content_type: 'commentary', titel: 'Zwei' }] })), 'b-1', null, null, netz);
      netz.next(null);
      fixture.detectChanges();
      expect(fixture.componentInstance.weitere.map((k) => k.id)).toEqual(['b-2']);
    });

    it('kommt ohne die Felder aus (aelteres Backend)', async () => {
      await oeffnen(of(beitrag()));
      expect(fixture.componentInstance.kontext).toEqual({ aussage: null, weitere: [] });
    });

    it('fehlt ohne Beitrag', async () => {
      await oeffnen(fehler(404));
      fixture.detectChanges();
      expect(kontext()).toBeNull();
    });
  });

  describe('Einstieg von einer Karte (detail_netz, Variante A)', () => {
    const VORAB: KartenDaten = {
      id: 'b-1',
      typ: 'commentary',
      titel: 'Aus der Trefferliste',
      text: 'Satz',
      erstellt: '2026-11-01T12:00:00Z',
      autor: null,
      autorName: null,
      nutzung: 2,
      quellen: [],
    };
    const NETZ: NetzNachbar[] = [{ id: 'a-1', art: 'aussage', text: 'Die Aussage', kante: 'antwort' }];

    function einstieg(felder: Partial<UebergangService> = {}): Partial<UebergangService> {
      return {
        vorlaeufig: (id: string) => (id === 'b-1' ? VORAB : null),
        kamUeberEinstieg: (id: string) => id === 'b-1',
        drehungZu: () => null,
        weniger: false,
        mitViewTransitions: true,
        ...felder,
      } as Partial<UebergangService>;
    }

    /** Ob das Netz im Rahmen hereinrankt (der Rahmen reicht das an app-netz weiter). */
    function rankt(): boolean | undefined {
      return TestBed.inject(NetzStandService).inhalt()?.ranken;
    }

    it('die Karte steht schon beim ersten Bild da, bevor der Beitrag geladen ist', async () => {
      await oeffnen(NEVER, 'b-1', NETZ, einstieg());
      expect(karte()?.daten?.titel).toBe('Aus der Trefferliste');
      expect(fixture.nativeElement.querySelector('mat-spinner')).toBeNull();
    });

    it('aus der Suche steht auch die Aussage gleich da; ohne ihre ID erst mit dem Beitrag', async () => {
      const aus = (id?: string) => ({ ...VORAB, statement: { id, text: 'Aus der Suche', aehnlichkeit: 90, antwortqualitaet: 80 } });
      const aussage = () => (fixture.nativeElement as HTMLElement).querySelector('.aussage-link')?.textContent?.trim();
      await oeffnen(NEVER, 'b-1', NETZ, einstieg({ vorlaeufig: () => aus('a-1') }));
      expect(aussage()).toBe('„Aus der Suche“');
      TestBed.resetTestingModule();
      await oeffnen(NEVER, 'b-1', NETZ, einstieg({ vorlaeufig: () => aus() }));
      expect(aussage()).toBeUndefined();
    });

    it('nach dem Umdrehen einer Kachel steht die Aussage gleich da, und nichts gleitet herein', async () => {
      const aussage = { id: 'a-1', text: 'Aussage der Kachel' };
      await oeffnen(NEVER, 'b-1', NETZ, einstieg({ drehungZu: () => ({ aussage }), mitViewTransitions: false }));
      const seite: HTMLElement = fixture.nativeElement;
      expect(seite.querySelector('.aussage-link')?.textContent).toContain('Aussage der Kachel');
      expect(seite.querySelector('.beitrag-ansicht')?.classList).toContain('gedreht');
      expect(seite.querySelector('.beitrag-ansicht')?.classList).not.toContain('eintritt');
    });

    it('der Fokus geht auf die Überschrift der Seite', async () => {
      await oeffnen(of(beitrag()), 'b-1', NETZ, einstieg());
      fixture.detectChanges();
      await fixture.whenStable();
      expect(document.activeElement).toBe(fixture.nativeElement.querySelector('.karte-titel'));
      expect(karte()?.titelFokussierbar).toBeTrue();
    });

    it('das Netz rankt herein; die Nachbarn fragt die Seite nur einmal an', async () => {
      await oeffnen(of(beitrag()), 'b-1', NETZ, einstieg());
      fixture.detectChanges();
      expect(rankt()).toBeTrue();
      const nachbarn = TestBed.inject(NachbarnService) as jasmine.SpyObj<NachbarnService>;
      expect(nachbarn.beitrag).toHaveBeenCalledTimes(1);
    });

    it('bei weniger Bewegung rankt nichts, ohne View Transitions gleitet die Seite selbst', async () => {
      await oeffnen(of(beitrag()), 'b-1', NETZ, einstieg({ weniger: true, mitViewTransitions: false }));
      fixture.detectChanges();
      expect(rankt()).toBeFalse();
      expect(fixture.nativeElement.querySelector('.beitrag-ansicht.eintritt')).not.toBeNull();
    });

    it('ohne Einstieg (Link, Netz): kein Fokuswechsel, kein Ranken', async () => {
      const vorher = document.activeElement;
      await oeffnen(of(beitrag()), 'b-1', NETZ);
      fixture.detectChanges();
      expect(document.activeElement).toBe(vorher);
      expect(rankt()).toBeFalse();
      expect(fixture.nativeElement.querySelector('.eintritt')).toBeNull();
    });
  });
});
