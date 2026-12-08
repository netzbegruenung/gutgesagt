import { ComponentFixture, TestBed } from '@angular/core/testing';
import { HttpErrorResponse, provideHttpClient } from '@angular/common/http';
import { provideHttpClientTesting } from '@angular/common/http/testing';
import { ActivatedRoute, convertToParamMap, provideRouter } from '@angular/router';
import { BehaviorSubject, Observable, of, throwError } from 'rxjs';

import { BeitragAnsichtComponent } from './beitrag-ansicht.component';
import { beitragsLink } from '../shared/beitrags-link';
import { BeitragAnsicht, ContentService } from '../services/content.service';
import { LoggingService } from '../services/logging.service';
import { BeitragskarteComponent } from '../beitragskarte/beitragskarte.component';
import { BeitragskarteStubComponent } from '../beitragskarte/beitragskarte.stub';
import { NachbarnService, NetzNachbar } from '../netz/netz';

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
  ): Promise<void> {
    const nachbarnService = jasmine.createSpyObj('NachbarnService', ['beitrag']);
    nachbarnService.beitrag.and.returnValue(of(nachbarn));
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
  });

  describe('Netz (Schalter detail_netz)', () => {
    it('zeigt ohne Nachbarn (Schalter aus) weder Netz noch Merkmale', async () => {
      await oeffnen(of(beitrag()), 'b-1', null);
      fixture.detectChanges();

      expect(fixture.nativeElement.querySelector('app-netz')).toBeNull();
      expect(fixture.nativeElement.querySelector('app-merkmale')).toBeNull();
      expect(fixture.nativeElement.querySelector('.zweispaltig')).toBeNull();
    });

    it('zeigt mit Nachbarn das Netz und die Merkmale des Beitrags', async () => {
      await oeffnen(of(beitrag()), 'b-1', [{ id: 'a-1', art: 'aussage', text: 'Die Aussage', kante: 'antwort' }]);
      fixture.detectChanges();

      expect(fixture.nativeElement.querySelector('app-netz')).not.toBeNull();
      // Am Desktop zweispaltig; die Merkmale stehen im DOM nach der Karte (Lesereihenfolge)
      const seite = fixture.nativeElement.querySelector('.beitrag-ansicht.zweispaltig') as HTMLElement;
      expect(seite).not.toBeNull();
      const reihe = Array.from(seite.querySelectorAll('app-beitragskarte, app-merkmale, app-netz')).map((e) =>
        e.tagName.toLowerCase(),
      );
      expect(reihe).toEqual(['app-beitragskarte', 'app-merkmale', 'app-netz']);
      expect(seite.querySelector('.links app-beitragskarte')).not.toBeNull();
      expect(seite.querySelector('.rechts app-merkmale')).not.toBeNull();
      expect(seite.querySelector(':scope > app-netz')).not.toBeNull();
      expect(text()).toContain('Kommentar');
      expect(text()).toContain('Die Aussage');
    });

    it('zeigt "aus dem Fangkorb", sobald die Kette es meldet, ohne Namen', async () => {
      await oeffnen(of(beitrag()), 'b-1', [{ id: 'a-1', art: 'aussage', text: 'Die Aussage', kante: 'antwort' }]);
      fixture.componentInstance.fangkorbGemeldet(true);
      fixture.detectChanges();

      expect(text()).toContain('aus dem Fangkorb');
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
      const [oben, unten] = Array.from(fixture.nativeElement.querySelectorAll('app-beitrag-kontext')) as HTMLElement[];
      expect(oben.textContent).toContain('Wärmepumpen funktionieren nur im Neubau!');
      expect(oben.textContent).not.toContain('Altbau geht');
      expect(unten.textContent).toContain('Altbau geht');
    });

    it('stellt die Aussage ueber die Karte, die weiteren Antworten darunter (BDK-Rueckmeldungen)', async () => {
      const aussage = { id: 'a-1', text: 'Wärmepumpen funktionieren nur im Neubau!' };
      await oeffnen(of(beitrag({ aussage, weitere_antworten: [{ id: 'b-2', content_type: 'commentary', titel: 'Altbau geht' }] })));
      // In Dokumentreihenfolge: die Huellen .links/.rechts (Desktop-Spalten) aendern sie nicht
      const reihenfolge = Array.from(
        (fixture.nativeElement as HTMLElement).querySelectorAll('app-beitrag-kontext, app-beitragskarte, app-beitrag-kette'),
      ).map((e) => e.tagName.toLowerCase());
      expect(reihenfolge).toEqual(['app-beitrag-kontext', 'app-beitragskarte', 'app-beitrag-kette', 'app-beitrag-kontext']);
      expect(karte()?.antwortAufZeigen).toBeFalse();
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
});
