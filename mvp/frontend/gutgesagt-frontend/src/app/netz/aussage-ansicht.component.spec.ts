import { ComponentFixture, TestBed } from '@angular/core/testing';
import { HttpErrorResponse, provideHttpClient } from '@angular/common/http';
import { provideHttpClientTesting } from '@angular/common/http/testing';
import { ActivatedRoute, convertToParamMap, provideRouter } from '@angular/router';
import { BehaviorSubject, Observable, Subject, of, throwError } from 'rxjs';

import { BeitragskarteComponent } from '../beitragskarte/beitragskarte.component';
import { BeitragskarteStubComponent } from '../beitragskarte/beitragskarte.stub';
import { BlockierenService, BlockiertAusblenden } from '../services/blockieren.service';
import { BeitragAnsicht, ContentService } from '../services/content.service';
import { LoggingService } from '../services/logging.service';
import { AussageAnsichtComponent } from './aussage-ansicht.component';
import { AussageNetz, NachbarnService } from './netz';
import { NetzStandService } from './netz-stand';

describe('AussageAnsichtComponent', () => {
  let fixture: ComponentFixture<AussageAnsichtComponent>;
  let contentService: jasmine.SpyObj<ContentService>;
  let nachbarn: jasmine.SpyObj<NachbarnService>;
  let params: BehaviorSubject<ReturnType<typeof convertToParamMap>>;

  function netz(felder: Partial<AussageNetz> = {}): AussageNetz {
    return {
      aussage: {
        id: 'a-1',
        text: 'Alle Windräder sind laut',
        themen: [{ schluessel: 'energie', name: 'Energie', motiv: 'themen/energie.svg' }],
      },
      antworten: [
        { id: 'k-1', content_type: 'commentary', titel: 'Moderne Anlagen sind leise', nutzung: 9 },
        { id: 'k-2', content_type: 'generic_text', titel: 'Messwerte im Vergleich', nutzung: 2 },
      ],
      nachbarn: [{ id: 'k-1', art: 'commentary', text: 'Moderne Anlagen sind leise', kante: 'antwort' }],
      paare: [],
      gesucht: null,
      mehr_antworten: false,
      ...felder,
    };
  }

  async function oeffnen(antwort: Observable<AussageNetz | null>): Promise<void> {
    nachbarn = jasmine.createSpyObj('NachbarnService', ['aussage', 'vorladen', 'leeren']);
    nachbarn.aussage.and.returnValue(antwort);
    contentService = jasmine.createSpyObj('ContentService', ['beitragLaden']);
    contentService.beitragLaden.and.returnValue(
      of({
        id: 'k-1',
        content_type: 'commentary',
        title: 'Moderne Anlagen sind leise',
        text: 'Text',
        created: '2026-11-01T12:00:00Z',
        references: [],
      } as unknown as BeitragAnsicht),
    );
    params = new BehaviorSubject(convertToParamMap({ id: 'a-1' }));

    await TestBed.configureTestingModule({
      imports: [AussageAnsichtComponent],
      providers: [
        provideRouter([]),
        provideHttpClient(),
        provideHttpClientTesting(),
        { provide: ActivatedRoute, useValue: { paramMap: params.asObservable() } },
        { provide: NachbarnService, useValue: nachbarn },
        { provide: ContentService, useValue: contentService },
        { provide: LoggingService, useValue: jasmine.createSpyObj('LoggingService', ['warn', 'error']) },
      ],
    })
      .overrideComponent(AussageAnsichtComponent, {
        remove: { imports: [BeitragskarteComponent] },
        add: { imports: [BeitragskarteStubComponent] },
      })
      .compileComponents();

    fixture = TestBed.createComponent(AussageAnsichtComponent);
    fixture.detectChanges();
  }

  function text(): string {
    return (fixture.nativeElement as HTMLElement).textContent ?? '';
  }

  function karte(): BeitragskarteStubComponent | null {
    return fixture.debugElement.query((d) => d.componentInstance instanceof BeitragskarteStubComponent)?.componentInstance ?? null;
  }

  it('zeigt die Aussage als Ueberschrift mit Merkmalen', async () => {
    await oeffnen(of(netz()));

    const h1 = (fixture.nativeElement as HTMLElement).querySelector('h1');
    expect(h1?.textContent).toContain('Alle Windräder sind laut');
    expect(text()).toContain('Energie');
    expect(text()).toContain('pauschal');
    expect(text()).toContain('2 Antworten');
  });

  it('holt nach dem Blockieren still neu, ohne Vorgeladenes; ein Fehler laesst die Seite stehen', async () => {
    await oeffnen(of(netz()));
    nachbarn.aussage.and.returnValue(of(netz({ antworten: netz().antworten.slice(0, 1) })));

    TestBed.inject(BlockierenService).geaendert.update((n) => n + 1);
    fixture.detectChanges();

    expect(nachbarn.leeren).toHaveBeenCalled();
    expect(text()).not.toContain('Messwerte im Vergleich');

    nachbarn.aussage.and.returnValue(throwError(() => new HttpErrorResponse({ status: 500 })));
    TestBed.inject(BlockierenService).geaendert.update((n) => n + 1);
    fixture.detectChanges();

    expect(text()).toContain('Moderne Anlagen sind leise');
  });

  it('nimmt Blockiertes sofort aus Liste, Netz und Karte, auch wenn das Neuholen scheitert', async () => {
    const knoten = (id: string) => ({ id, art: 'commentary', text: id, kante: 'antwort' as const });
    await oeffnen(of(netz({
      antworten: [...netz().antworten, { id: 'k-3', content_type: 'commentary', titel: 'Abstand hilft', nutzung: 1 }],
      nachbarn: [knoten('k-1'), knoten('k-2'), knoten('k-3')],
      paare: [{ a: 'k-1', b: 'k-3', naehe: 0.9 }],
    })));
    const neu = new Subject<AussageNetz | null>();
    nachbarn.aussage.and.returnValue(neu);
    contentService.beitragLaden.and.callFake((id: string) => of({ id, content_type: 'commentary', title: id, text: 'Text', created: '2026-11-01T12:00:00Z', references: [] } as unknown as BeitragAnsicht));

    TestBed.inject(BlockiertAusblenden).ausblenden('x', ['k-1']);
    TestBed.inject(BlockierenService).geaendert.update((n) => n + 1);
    fixture.detectChanges();
    const inhalt = () => TestBed.inject(NetzStandService).inhalt();
    expect(inhalt()?.nachbarn.map((n) => n.id)).toEqual(['k-2', 'k-3']);
    expect(inhalt()?.antworten?.map((a) => a.id)).toEqual(['k-2', 'k-3']);
    expect(inhalt()?.paare).toEqual([]);
    expect(karte()).toBeNull();

    neu.error(new HttpErrorResponse({ status: 500 }));
    fixture.detectChanges();
    expect(inhalt()?.nachbarn.map((n) => n.id)).toEqual(['k-2', 'k-3']);
    expect(karte()?.daten?.id).withContext('die naechste Antwort ist jetzt die beste').toBe('k-2');
    expect(text()).toContain('Abstand hilft');
  });

  it('meldet Zeilen und Knoten ohne Karte fuers Blockieren an, ohne Aussagen, und beim Verlassen ab', async () => {
    await oeffnen(of(netz({
      nachbarn: [
        { id: 'k-1', art: 'commentary', text: 'k-1', kante: 'antwort' },
        { id: 'a-2', art: 'aussage', text: 'a-2', kante: 'aehnlich', weiter: [{ id: 'k-9', art: 'commentary', text: 'k-9', kante: 'antwort' }] },
      ],
    })));
    const blockiert = TestBed.inject(BlockiertAusblenden);
    expect(blockiert.gezeigte()).toEqual(['k-1', 'k-2', 'k-9']);
    fixture.destroy();
    expect(blockiert.gezeigte()).toEqual([]);
  });

  it('behaelt beim stillen Neuholen die Karte derselben besten Antwort, wenn nur ihr Abruf scheitert', async () => {
    await oeffnen(of(netz()));
    contentService.beitragLaden.and.returnValue(throwError(() => new HttpErrorResponse({ status: 500 })));

    TestBed.inject(BlockierenService).geaendert.update((n) => n + 1);
    fixture.detectChanges();
    expect(karte()?.daten?.id).toBe('k-1');

    // Ist eine andere Antwort die beste, gilt die alte Karte nicht mehr
    nachbarn.aussage.and.returnValue(of(netz({ antworten: netz().antworten.slice(1) })));
    TestBed.inject(BlockierenService).geaendert.update((n) => n + 1);
    fixture.detectChanges();
    expect(karte()).toBeNull();
  });

  it('holt beim Blockieren waehrend des ersten Ladens neu; der aeltere Abruf zaehlt nicht mehr', async () => {
    const alt = new Subject<AussageNetz | null>();
    await oeffnen(alt);
    const neu = new Subject<AussageNetz | null>();
    nachbarn.aussage.and.returnValue(neu);

    TestBed.inject(BlockierenService).geaendert.update((n) => n + 1);
    fixture.detectChanges();
    alt.next(netz());
    fixture.detectChanges();
    expect(fixture.componentInstance.zustand).toBe('laedt');

    // Nicht still: Ein Fehler beendet das Laden
    neu.error(new HttpErrorResponse({ status: 500 }));
    expect(fixture.componentInstance.zustand).toBe('stoerung');
  });

  it('holt waehrend eines Wechsels nicht still neu: auch ein Fehler beendet den Wechsel', async () => {
    await oeffnen(of(netz()));
    nachbarn.aussage.and.returnValue(new Subject<AussageNetz | null>());
    params.next(convertToParamMap({ id: 'a-2' }));
    expect(fixture.componentInstance.wechselt).toBeTrue();

    nachbarn.aussage.and.returnValue(throwError(() => new HttpErrorResponse({ status: 500 })));
    TestBed.inject(BlockierenService).geaendert.update((n) => n + 1);
    fixture.detectChanges();

    expect(nachbarn.aussage.calls.mostRecent().args[0]).toBe('a-2');
    expect(fixture.componentInstance.wechselt).toBeFalse();
    expect(fixture.componentInstance.zustand).toBe('stoerung');
  });

  it('laedt die beste Antwort als Karte', async () => {
    await oeffnen(of(netz()));

    expect(contentService.beitragLaden).toHaveBeenCalledWith('k-1');
    expect(karte()?.daten?.id).toBe('k-1');
    expect(text()).toContain('Die beste Antwort');
  });

  it('haelt oben die Lesereihenfolge: Aussage, beste Antwort, Merkmale der Aussage und der Antwort, weitere', async () => {
    await oeffnen(of(netz()));

    const oben = (fixture.nativeElement as HTMLElement).querySelector('.oben')!;
    const reihe = Array.from(oben.children).map((e) => e.classList[0] ?? e.tagName.toLowerCase());
    expect(reihe).toEqual(['kopf', 'beste', 'merkmale-aussage', 'merkmale-beste', 'weitere']);
    expect(text()).not.toContain('Antippen erklärt ein Merkmal');
    // Das Netz steht danach ueber die volle Breite, nicht in den Spalten
    expect(oben.querySelector('app-netz')).toBeNull();
  });

  it('listet die weiteren Antworten als Links, auch mit Netz (keine zweite Liste darunter)', async () => {
    await oeffnen(of(netz()));

    const links = Array.from((fixture.nativeElement as HTMLElement).querySelectorAll<HTMLAnchorElement>('.weitere a'));
    expect(links.map((a) => a.getAttribute('href'))).toEqual(['/beitrag/k-2']);
  });

  it('hebt bei Zeiger oder Fokus auf einer Zeile den Punkt im Netz hervor', async () => {
    await oeffnen(of(netz()));
    const stand = TestBed.inject(NetzStandService);
    const zeile = (fixture.nativeElement as HTMLElement).querySelector<HTMLAnchorElement>('.weitere a')!;

    zeile.dispatchEvent(new MouseEvent('mouseenter'));
    expect(stand.markiert()).toBe('k-2');
    zeile.dispatchEvent(new MouseEvent('mouseleave'));
    expect(stand.markiert()).toBeNull();
    zeile.dispatchEvent(new FocusEvent('focus'));
    expect(stand.markiert()).toBe('k-2');
    zeile.dispatchEvent(new FocusEvent('blur'));
    expect(stand.markiert()).toBeNull();
  });

  it('zeigt ohne Antwort keinen Kartenabruf und fuehrt zur Suche', async () => {
    await oeffnen(of(netz({ antworten: [] })));

    expect(contentService.beitragLaden).not.toHaveBeenCalled();
    expect(text()).toContain('Noch keine Antwort');
  });

  it('sagt bei Schalter aus, dass es die Aussage nicht gibt', async () => {
    await oeffnen(of(null));

    expect(text()).toContain('Diese Aussage ist nicht verfügbar.');
  });

  it('unterscheidet 404 von einer Stoerung', async () => {
    await oeffnen(throwError(() => new HttpErrorResponse({ status: 404 })));
    expect(text()).toContain('Diese Aussage ist nicht verfügbar.');

    TestBed.resetTestingModule();
    await oeffnen(throwError(() => new HttpErrorResponse({ status: 500 })));
    expect(text()).toContain('Die Aussage lässt sich gerade nicht anzeigen.');
  });

  it('gibt dem Rahmen das Netz und Enter auf der Mitte fuehrt zum Kopf', async () => {
    await oeffnen(of(netz()));
    const inhalt = TestBed.inject(NetzStandService).inhalt();

    expect(inhalt?.zentrum.id).toBe('a-1');
    expect(inhalt?.nachbarn.map((n) => n.id)).toEqual(['k-1']);
    expect(inhalt?.ranken).toBeFalse();
    // Das Netz zeichnet der Rahmen, nicht die Seite
    expect((fixture.nativeElement as HTMLElement).querySelector('app-netz')).toBeNull();
  });

  it('behaelt beim Wechsel Kopf und Netz, bis die neue Aussage da ist (kein Neuladen)', async () => {
    await oeffnen(of(netz()));
    const neu = new Subject<AussageNetz | null>();
    nachbarn.aussage.and.returnValue(neu);
    const el = fixture.nativeElement as HTMLElement;
    const stand = TestBed.inject(NetzStandService);

    params.next(convertToParamMap({ id: 'a-2' }));
    fixture.detectChanges();
    expect(el.querySelector('h1')?.textContent).toContain('Alle Windräder sind laut');
    expect(stand.inhalt()?.zentrum.id).toBe('a-1');
    expect(el.querySelector('mat-spinner')).toBeNull();
    expect(el.querySelector('.aussage-ansicht')?.getAttribute('aria-busy')).toBe('true');

    neu.next(netz({ aussage: { id: 'a-2', text: 'Strom ist zu teuer', themen: [] } }));
    fixture.detectChanges();
    expect(el.querySelector('h1')?.textContent).toContain('Strom ist zu teuer');
    expect(stand.inhalt()?.zentrum.id).toBe('a-2');
  });

  it('setzt den Fokus ohne Rollen auf den Kopf und nimmt das Netz weg, wenn die neue Aussage keins hat', async () => {
    await oeffnen(of(netz()));
    document.body.appendChild(fixture.nativeElement);
    const el = fixture.nativeElement as HTMLElement;
    nachbarn.aussage.and.returnValue(of(netz({ aussage: { id: 'a-2', text: 'Strom ist zu teuer', themen: [] }, nachbarn: [] })));
    const fokus = spyOn(HTMLElement.prototype, 'focus').and.callThrough();

    params.next(convertToParamMap({ id: 'a-2' }));
    fixture.detectChanges();
    await new Promise((fertig) => setTimeout(fertig));

    expect(TestBed.inject(NetzStandService).inhalt()).toBeNull();
    expect(document.activeElement).toBe(el.querySelector('h1'));
    expect(fokus).toHaveBeenCalledWith({ preventScroll: true });
    el.remove();
  });
});
