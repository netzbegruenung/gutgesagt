import { signal } from '@angular/core';
import { provideRouter } from '@angular/router';
import { FunktionenService } from '../services/funktionen.service';
import { ComponentFixture, TestBed, fakeAsync, tick } from '@angular/core/testing';
import { HttpClientTestingModule } from '@angular/common/http/testing';
import { BreakpointObserver } from '@angular/cdk/layout';
import { CommonModule } from '@angular/common';
import { MatIconModule } from '@angular/material/icon';
import { MatTooltipModule } from '@angular/material/tooltip';
import { Subject, of, throwError } from 'rxjs';
import { WIEDERHOLUNG_MS } from '../shared/lade-wiederholung';
import {
  FEED_NACHLADEN_MS,
  FRISCH_TAGE,
  MOBIL_ANZAHL,
  RecentContentComponent,
  TEASER_ANZAHL,
  TEASER_TYPEN,
  ZULETZT_ANZAHL,
  istFrisch,
  mobilAuswahl,
} from './recent-content.component';
import { ContentRefreshService } from '../services/content-refresh.service';
import { ContentService } from '../services/content.service';
import { LoggingService } from '../services/logging.service';
import { KartenlisteComponent } from '../beitragskarte/kartenliste.component';
import { ResultCarouselComponent } from '../result-carousel/result-carousel.component';
import { BeitragskarteStubComponent } from '../beitragskarte/beitragskarte.stub';
import { By } from '@angular/platform-browser';

describe('RecentContentComponent', () => {
  let component: RecentContentComponent;
  let fixture: ComponentFixture<RecentContentComponent>;
  let contentService: jasmine.SpyObj<ContentService>;
  let mobil: boolean;

  const TAG = 24 * 60 * 60 * 1000;
  /** Vor so vielen Tagen ergaenzt, als Zeitstempel wie von /recent. */
  const vorTagen = (tage: number) => new Date(Date.now() - tage * TAG).toISOString();

  function eintraege(anzahl: number, created: string = vorTagen(1)): any[] {
    return Array.from({ length: anzahl }, (_, i) => ({
      id: `c-${i}`,
      result_type: i % 2 ? 'generictext' : 'commentary',
      content_type: i % 2 ? 'generic_text' : 'commentary',
      title: `Titel ${i}`,
      text: 'Text',
      created,
      references: [],
      usage_count: 0,
    }));
  }

  function erstellen(results: any[] = []): void {
    contentService.getRecentContent.and.returnValue(of({ results, results_count: results.length }));
    fixture = TestBed.createComponent(RecentContentComponent);
    component = fixture.componentInstance;
    fixture.detectChanges();
  }

  function titel(): string {
    return fixture.nativeElement.querySelector('h2').textContent.trim();
  }

  function text(): string {
    return fixture.nativeElement.textContent;
  }

  function alle(selektor: string): Element[] {
    return Array.from(fixture.nativeElement.querySelectorAll(selektor));
  }

  let anregungenAn = false;

  beforeEach(async () => {
    mobil = false;
    anregungenAn = false;
    contentService = jasmine.createSpyObj('ContentService', ['getRecentContent']);
    const loggingServiceSpy = jasmine.createSpyObj('LoggingService', ['info', 'error', 'debug', 'warn']);

    await TestBed.configureTestingModule({
      imports: [RecentContentComponent, HttpClientTestingModule],
      providers: [
        { provide: ContentService, useValue: contentService },
        { provide: LoggingService, useValue: loggingServiceSpy },
        { provide: BreakpointObserver, useValue: { observe: () => of({ matches: mobil, breakpoints: {} }) } },
        { provide: FunktionenService, useValue: { an: (name: string) => signal(name === 'anregungen' && anregungenAn) } },
        provideRouter([]),
      ]
    })
      .overrideComponent(KartenlisteComponent, { set: { imports: [CommonModule, BeitragskarteStubComponent] } })
      .overrideComponent(ResultCarouselComponent, {
        set: { imports: [CommonModule, MatIconModule, MatTooltipModule, BeitragskarteStubComponent] },
      })
      .compileComponents();
  });

  it('should create', () => {
    erstellen();
    expect(component).toBeTruthy();
  });

  it('zeigt den Einstieg „Anregungen“ nur mit dem Schalter (#804)', () => {
    erstellen();
    expect(fixture.nativeElement.querySelector('[data-testid="anregungen-einstieg"]')).toBeNull();

    anregungenAn = true;
    erstellen();
    const link = fixture.nativeElement.querySelector('[data-testid="anregungen-einstieg"] a') as HTMLAnchorElement;
    expect(link.getAttribute('href')).toBe('/anregungen');
  });

  it('laedt fuer den Teaser fuenf Beitraege', () => {
    erstellen();

    expect(TEASER_ANZAHL).toBe(5);
    expect(contentService.getRecentContent).toHaveBeenCalledWith(TEASER_ANZAHL);
  });

  it('baut aus Kommentar und Hintergrundinfo je eine Karte', () => {
    erstellen(eintraege(2));

    expect(component.karten.map((karte) => [karte.id, karte.typ])).toEqual([
      ['c-0', 'commentary'],
      ['c-1', 'generictext'],
    ]);
  });

  it('nimmt die Aussage jedes Beitrags fuer "Antwort auf" mit', () => {
    const [mit, ohne] = eintraege(2);
    erstellen([{ ...mit, aussage: { id: 'a-1', text: 'Wärmepumpen gehen nur im Neubau' } }, { ...ohne, aussage: null }]);

    expect(component.karten.map((karte) => karte.statement?.text)).toEqual(['Wärmepumpen gehen nur im Neubau', undefined]);
  });

  it('zeigt mobil eine Liste statt des Karussells', () => {
    mobil = true;
    erstellen(eintraege(3));

    expect(alle('app-kartenliste').length).toBe(1);
    expect(alle('app-result-carousel').length).toBe(0);
    expect(alle('app-beitragskarte').length).toBe(3);
  });

  it('zeigt mobil hoechstens die neuesten drei Karten (#599)', () => {
    mobil = true;
    erstellen(eintraege(5));

    expect(MOBIL_ANZAHL).toBe(3);
    expect(alle('app-beitragskarte').length).toBe(3);
  });

  it('zeigt ab 600 px alle fuenf im Karussell', () => {
    erstellen(eintraege(5));

    expect(alle('app-beitragskarte').length).toBe(5);
  });

  // Startseite 16.11.: ohne "passt auf Mastodon/Bluesky/X" und Alter, nur in diesem Streifen
  it('zeigt die Karten schlank, in der Liste wie im Karussell', () => {
    const schlank = () =>
      fixture.debugElement
        .queryAll(By.directive(BeitragskarteStubComponent))
        .map((karte) => (karte.componentInstance as BeitragskarteStubComponent).schlank);

    erstellen(eintraege(3));
    expect(schlank()).toEqual([true, true, true]);

    mobil = true;
    erstellen(eintraege(3));
    expect(schlank()).toEqual([true, true, true]);
  });

  it('zeigt ab 600 px das Karussell', () => {
    erstellen(eintraege(3));

    expect(alle('app-result-carousel').length).toBe(1);
    expect(alle('app-kartenliste').length).toBe(0);
    expect(alle('app-beitragskarte').length).toBe(3);
  });

  // Startseite lebendig (07.12.2026): Posts und Bilder im selben Feed, gemischt nach Zeit
  describe('alle vier Typen', () => {
    const post = {
      id: 'p-1',
      result_type: 'post',
      content_type: 'post',
      title: 'Unser Solarpark ist am Netz',
      text: 'Posttext',
      platform: 'mastodon',
      created: vorTagen(1),
      usage_count: 0,
    };
    const bild = {
      id: 'b-1',
      result_type: 'image',
      content_type: 'image',
      title: 'Solardach auf der Schule',
      text: 'Ein Solardach auf einer Grundschule',
      image_url: 'https://example.org/solar.jpg',
      created: vorTagen(2),
      usage_count: 0,
    };

    it('nimmt Kommentar, Hintergrundinfo, Post und Bild', () => {
      expect(TEASER_TYPEN).toEqual(['commentary', 'generictext', 'post', 'image']);
    });

    it('baut aus Post und Bild Karten ihres Typs, in der Reihenfolge des Dienstes', () => {
      erstellen([post, ...eintraege(1), bild]);

      expect(component.karten.map((karte) => [karte.id, karte.typ])).toEqual([
        ['p-1', 'post'],
        ['c-0', 'commentary'],
        ['b-1', 'image'],
      ]);
    });

    // UX-Rundgang 08.12.: nach vier Posts zeigte das Handy keine Antwort mehr
    it('zeigt mobil unter den drei Karten mindestens eine Antwort, wenn eine geladen ist', () => {
      mobil = true;
      const posts = [1, 2, 3, 4].map((n) => ({ ...post, id: `p-${n}` }));
      erstellen([...posts, ...eintraege(1)]);

      expect(component.angezeigteKarten.map((karte) => karte.id)).toEqual(['p-1', 'p-2', 'c-0']);
    });

    it('zeigt am Bild das Vorschaubild wie in der Suche, am Post keins', () => {
      erstellen([post, bild]);

      const [postKarte, bildKarte] = component.karten;
      expect(bildKarte.bildUrl).toBe('https://example.org/solar.jpg');
      expect(postKarte.bildUrl).toBeUndefined();
    });

    it('laesst unbekannte Typen weg', () => {
      erstellen([{ ...post, id: 'x', result_type: 'statement' }, bild]);

      expect(component.karten.map((karte) => karte.id)).toEqual(['b-1']);
    });
  });

  describe('laedt selbst nach', () => {
    beforeEach(() => {
      spyOnProperty(document, 'visibilityState', 'get').and.returnValue('visible');
    });

    it('zeigt neue Beitraege ohne Neuladen und ohne Spinner', fakeAsync(() => {
      erstellen(eintraege(2));
      expect(component.karten.length).toBe(2);

      contentService.getRecentContent.and.returnValue(of({ results: eintraege(4), results_count: 4 }));
      tick(FEED_NACHLADEN_MS);

      expect(component.loading).toBeFalse();
      expect(component.karten.length).toBe(4);
      expect(alle('app-beitragskarte').length).toBe(4);
      fixture.destroy();
    }));

    it('fragt selten: erst nach FEED_NACHLADEN_MS, nicht schon nach 30 s', fakeAsync(() => {
      erstellen(eintraege(2));
      contentService.getRecentContent.calls.reset();

      tick(30_000);
      expect(contentService.getRecentContent).not.toHaveBeenCalled();
      tick(FEED_NACHLADEN_MS - 30_000);
      expect(contentService.getRecentContent).toHaveBeenCalledTimes(1);
      fixture.destroy();
    }));

    it('laesst die Karten bei gleicher Antwort unangetastet', fakeAsync(() => {
      const gleich = eintraege(2);
      erstellen(gleich);
      const vorher = component.karten;

      contentService.getRecentContent.and.returnValue(of({ results: gleich.map((e) => ({ ...e })), results_count: 2 }));
      tick(FEED_NACHLADEN_MS);

      expect(component.karten).toBe(vorher);
      fixture.destroy();
    }));

    it('uebernimmt einen geaenderten Inhalt auch bei gleichen IDs', fakeAsync(() => {
      const alt = eintraege(2);
      erstellen(alt);
      const vorher = component.karten;

      const neu = alt.map((e, i) => (i === 0 ? { ...e, title: 'Neuer Titel' } : e));
      contentService.getRecentContent.and.returnValue(of({ results: neu, results_count: 2 }));
      tick(FEED_NACHLADEN_MS);

      expect(component.karten).not.toBe(vorher);
      expect(component.karten.map((karte) => karte.id)).toEqual(vorher.map((karte) => karte.id));
      fixture.destroy();
    }));

    it('laesst die Karten bei einem Fehler stehen', fakeAsync(() => {
      erstellen(eintraege(2));

      contentService.getRecentContent.and.returnValue(throwError(() => new Error('weg')));
      tick(FEED_NACHLADEN_MS);

      expect(component.karten.length).toBe(2);
      expect(component.error).toBe('');
      fixture.destroy();
    }));
  });

  describe('nach einem Ausfall', () => {
    const AUSFALL = throwError(() => ({ status: 503 }));
    /** Der naechste Versuch, mit Streuung hoechstens 30 % spaeter. */
    const abstand = (n: number) => WIEDERHOLUNG_MS[n] * 1.3;

    beforeEach(() => {
      spyOnProperty(document, 'visibilityState', 'get').and.returnValue('visible');
    });

    it('laedt von selbst nach, sobald der Dienst wieder da ist', fakeAsync(() => {
      erstellen();
      contentService.getRecentContent.and.returnValue(AUSFALL);
      component.retryLoad();
      fixture.detectChanges();
      expect(text()).toContain('Die Seite versucht es weiter.');

      contentService.getRecentContent.and.returnValue(of({ results: eintraege(2), results_count: 2 }));
      tick(abstand(0));
      fixture.detectChanges();

      expect(component.error).toBe('');
      expect(alle('app-beitragskarte').length).toBe(2);
      fixture.destroy();
    }));

    it('fragt mit wachsenden Abstaenden und laesst die Meldung dabei stehen', fakeAsync(() => {
      erstellen();
      contentService.getRecentContent.and.returnValue(AUSFALL);
      contentService.getRecentContent.calls.reset();
      component.retryLoad();
      const laeuft = new Subject<never>();

      tick(60_000);
      // 2 + 5 + 15 + 30 s, gestreut: nach einer Minute der erste und drei bis fuenf weitere Versuche
      expect(contentService.getRecentContent.calls.count()).toBeGreaterThanOrEqual(4);
      expect(contentService.getRecentContent.calls.count()).toBeLessThanOrEqual(6);

      contentService.getRecentContent.and.returnValue(laeuft);
      tick(abstand(4));
      expect(component.loading).toBeFalse();
      expect(component.error).toBeTruthy();
      fixture.destroy();
    }));

    it('fragt nach dem Verlassen der Seite nicht weiter', fakeAsync(() => {
      const antwort = new Subject<never>();
      erstellen();
      contentService.getRecentContent.and.returnValue(antwort);
      component.retryLoad();
      contentService.getRecentContent.calls.reset();

      fixture.destroy();
      antwort.error({ status: 503 });
      tick(abstand(4));

      expect(contentService.getRecentContent).not.toHaveBeenCalled();
    }));
  });

  // Entscheidung 26.11.: der Bereich zeigt nie „Noch keine neuen Beiträge.“
  describe('nie leer', () => {
    it('bleibt mit frischen Beitraegen wie bisher: alter Titel, alle fuenf', () => {
      erstellen(eintraege(5));

      expect(component.stand).toBe('frisch');
      expect(titel()).toBe('Frisch aus der Community');
      expect(alle('app-beitragskarte').length).toBe(5);
    });

    it('zaehlt als frisch, sobald einer der Beitraege frisch ist', () => {
      erstellen([...eintraege(1), ...eintraege(4, vorTagen(30)).map((e, i) => ({ ...e, id: `alt-${i}` }))]);

      expect(titel()).toBe('Frisch aus der Community');
      expect(alle('app-beitragskarte').length).toBe(5);
    });

    it('zeigt ohne Frisches die letzten drei als „Zuletzt ergänzt“', () => {
      erstellen(eintraege(5, vorTagen(FRISCH_TAGE + 1)));

      expect(component.stand).toBe('zuletzt');
      expect(titel()).toBe('Zuletzt ergänzt');
      expect(ZULETZT_ANZAHL).toBe(3);
      expect(component.karten.map((karte) => karte.id)).toEqual(['c-0', 'c-1', 'c-2']);
      expect(alle('app-beitragskarte').length).toBe(3);
      expect(text()).not.toContain('Noch keine');
      expect(alle('.empty-state').length).toBe(0);
    });

    it('zeigt auch mobil hoechstens drei zuletzt ergaenzte', () => {
      mobil = true;
      erstellen(eintraege(5, vorTagen(60)));

      expect(titel()).toBe('Zuletzt ergänzt');
      expect(alle('app-beitragskarte').length).toBe(3);
    });

    it('zeigt ganz ohne Beitraege einen Anfang statt eines Misserfolgs', () => {
      erstellen([]);

      expect(component.stand).toBe('anfang');
      expect(titel()).toBe('Frisch aus der Community');
      expect(text()).toContain('Hier wächst bald was');
      expect(text()).not.toContain('Noch keine');
      expect(text()).toContain('Fang an');
      expect(alle('app-beitragskarte').length).toBe(0);
    });

    it('zeigt den Anfang nicht waehrend des Ladens oder bei einem Fehler', () => {
      erstellen([]);
      component.loading = true;
      fixture.detectChanges();
      expect(alle('.empty-state').length).toBe(0);

      component.loading = false;
      component.error = 'kaputt';
      fixture.detectChanges();
      expect(alle('.empty-state').length).toBe(0);
    });

    it('zeigt bei einem Fehler nach dem Nachladen wieder den alten Titel', () => {
      erstellen(eintraege(3, vorTagen(30)));
      expect(titel()).toBe('Zuletzt ergänzt');

      contentService.getRecentContent.and.returnValue(throwError(() => new Error('weg')));
      TestBed.inject(ContentRefreshService).triggerRefresh();
      fixture.detectChanges();

      expect(component.error).toBeTruthy();
      expect(titel()).toBe('Frisch aus der Community');
      expect(alle('.empty-state').length).toBe(0);
    });

    it('wechselt nach dem Nachladen ohne Neuladen der Seite', () => {
      erstellen([]);
      expect(component.stand).toBe('anfang');

      contentService.getRecentContent.and.returnValue(of({ results: eintraege(2), results_count: 2 }));
      TestBed.inject(ContentRefreshService).triggerRefresh();
      fixture.detectChanges();

      expect(titel()).toBe('Frisch aus der Community');
      expect(alle('.empty-state').length).toBe(0);
      expect(alle('app-beitragskarte').length).toBe(2);

      contentService.getRecentContent.and.returnValue(
        of({ results: eintraege(4, vorTagen(20)), results_count: 4 }),
      );
      TestBed.inject(ContentRefreshService).triggerRefresh();
      fixture.detectChanges();

      expect(titel()).toBe('Zuletzt ergänzt');
      expect(alle('app-beitragskarte').length).toBe(3);
    });
  });
});

describe('mobilAuswahl', () => {
  const karte = (id: string, typ: string) => ({ id, typ }) as any;

  it('nimmt die neuesten drei, wenn eine Antwort dabei ist', () => {
    const karten = [karte('p', 'post'), karte('k', 'commentary'), karte('b', 'image'), karte('g', 'generictext')];
    expect(mobilAuswahl(karten).map((k) => k.id)).toEqual(['p', 'k', 'b']);
  });

  it('tauscht die dritte gegen die neueste Antwort, wenn unter den dreien keine ist', () => {
    const karten = [karte('p1', 'post'), karte('b1', 'image'), karte('p2', 'post'), karte('b2', 'image'), karte('g', 'generictext')];
    expect(mobilAuswahl(karten).map((k) => k.id)).toEqual(['p1', 'b1', 'g']);
  });

  it('laesst es bei den neuesten drei, wenn gar keine Antwort geladen ist', () => {
    const karten = [karte('p1', 'post'), karte('b1', 'image'), karte('p2', 'post'), karte('p3', 'post')];
    expect(mobilAuswahl(karten).map((k) => k.id)).toEqual(['p1', 'b1', 'p2']);
  });
});

describe('istFrisch', () => {
  const jetzt = Date.parse('2026-11-26T12:00:00Z');

  it('gilt bis einschliesslich sieben Tage', () => {
    expect(istFrisch('2026-11-19T12:00:00Z', jetzt)).toBeTrue();
    expect(istFrisch('2026-11-19T11:59:59Z', jetzt)).toBeFalse();
  });

  it('liest auch Zeitstempel ohne Zeitzone, wie sie /recent fuer aeltere Beitraege liefert', () => {
    // Ohne Offset liest der Browser Ortszeit; an der Grenze macht das hoechstens die Zeitverschiebung aus.
    expect(istFrisch('2026-11-25T08:00:00', jetzt)).toBeTrue();
    expect(istFrisch('2026-11-01T08:00:00', jetzt)).toBeFalse();
  });

  it('gilt ohne oder mit unlesbarem Datum nicht', () => {
    expect(istFrisch(undefined, jetzt)).toBeFalse();
    expect(istFrisch('', jetzt)).toBeFalse();
    expect(istFrisch('kein Datum', jetzt)).toBeFalse();
  });
});
