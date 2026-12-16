import { TestBed, fakeAsync, tick } from '@angular/core/testing';
import { NavigationEnd, Router } from '@angular/router';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { provideHttpClient } from '@angular/common/http';
import { MatSnackBar } from '@angular/material/snack-bar';
import { BehaviorSubject, Subject, of } from 'rxjs';

import { environment } from '../../environments/environment';
import { AuthService, UserInfo } from '../auth/auth.service';
import { LoggingService } from './logging.service';
import { RueckmeldungService } from './rueckmeldung.service';
import { UsageTrackingService } from './usage-tracking.service';
import { MeilensteinHinweisService } from '../meine-beitraege/meilenstein-hinweis.service';
import { LADE_TIMEOUT_MS, WIEDERHOLUNG_MS } from '../shared/lade-wiederholung';

/** Der Besuch (#349): einmal je Anmeldung, sobald eine Seite offen ist, die ihn braucht; die Zahlen zeigt die Startseite. */
describe('RueckmeldungService', () => {
  const ADRESSE = `${environment.baseUrl}/api/v1/usage/users/me/besuch`;
  let anmeldung: BehaviorSubject<UserInfo | null>;
  let snackBar: jasmine.SpyObj<MatSnackBar>;
  let http: HttpTestingController;
  let service: RueckmeldungService;
  let hinweis: { anmeldung: jasmine.Spy };
  let router: { url: string; navigated: boolean; unterwegs: boolean; events: Subject<unknown>; getCurrentNavigation: () => object | null };

  /** Die Person kommt auf einer Seite an. */
  const gehe = (url: string) => {
    router.url = url;
    router.navigated = true;
    router.unterwegs = false;
    router.events.next(new NavigationEnd(1, url, url));
  };
  /** Anmeldedaten kommen, der laufende Durchlauf geht zu Ende. */
  const melde = (info: UserInfo) => {
    anmeldung.next(info);
    tick();
  };
  const BESUCHER: UserInfo = { isAuthenticated: false, userId: null, userName: null, claims: null };

  const angemeldet = (userId: string): UserInfo => ({
    isAuthenticated: true,
    userId,
    userName: 'Kim',
    claims: null,
  });

  beforeEach(() => {
    anmeldung = new BehaviorSubject<UserInfo | null>(null);
    snackBar = jasmine.createSpyObj('MatSnackBar', ['open']);
    hinweis = { anmeldung: jasmine.createSpy('anmeldung').and.returnValue(of(undefined)) };
    router = {
      url: '/search', navigated: true, unterwegs: false, events: new Subject(),
      getCurrentNavigation: () => (router.unterwegs ? {} : null),
    };
    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        { provide: AuthService, useValue: { userInfo$: anmeldung.asObservable() } },
        { provide: Router, useValue: router },
        { provide: MatSnackBar, useValue: snackBar },
        { provide: MeilensteinHinweisService, useValue: hinweis },
        { provide: LoggingService, useValue: jasmine.createSpyObj('LoggingService', ['debug', 'info', 'error']) },
      ],
    });
    service = TestBed.inject(RueckmeldungService);
    http = TestBed.inject(HttpTestingController);
  });

  afterEach(() => {
    service.ngOnDestroy();
    http.verify();
  });

  it('meldet beim Anmelden den Besuch und zeigt selbst nichts (Review 15.12.2026)', fakeAsync(() => {
    service.starten();
    melde(angemeldet('kim-1'));

    const anfrage = http.expectOne(ADRESSE);
    expect(anfrage.request.method).toBe('POST');
    anfrage.flush({ nutzung_seit_letztem_besuch: 12 });

    expect(snackBar.open).not.toHaveBeenCalled();
  }));

  it('gibt der Startseite die Zahl weiter', fakeAsync(() => {
    let zahl: number | null | undefined;
    TestBed.inject(UsageTrackingService).besuchStand$.subscribe((b) => (zahl = b?.nutzung_seit_letztem_besuch));
    service.starten();
    melde(angemeldet('kim-1'));
    http.expectOne(ADRESSE).flush({ nutzung_seit_letztem_besuch: 12 });

    expect(zahl).toBe(12);
  }));

  it('fragt ohne Anmeldung nicht', fakeAsync(() => {
    service.starten();
    melde(BESUCHER);

    http.expectNone(ADRESSE);
    expect(snackBar.open).not.toHaveBeenCalled();
  }));

  it('fragt je Anmeldung einmal, auch wenn die Anmeldedaten zweimal kommen', fakeAsync(() => {
    service.starten();
    melde(angemeldet('kim-1'));
    melde({ ...angemeldet('kim-1'), claims: { name: 'Kim' } });

    const anfragen = http.match(ADRESSE);
    anfragen.forEach((a) => a.flush({ nutzung_seit_letztem_besuch: 0 }));
    expect(anfragen.length).toBe(1);
  }));

  it('fragt nach einem Wechsel der Person erneut', fakeAsync(() => {
    service.starten();
    melde(angemeldet('kim-1'));
    http.expectOne(ADRESSE).flush({ nutzung_seit_letztem_besuch: 0 });

    melde(BESUCHER);
    melde(angemeldet('bo-2'));

    const anfragen = http.match(ADRESSE);
    anfragen.forEach((a) => a.flush({ nutzung_seit_letztem_besuch: 0 }));
    expect(anfragen.length).toBe(1);
  }));

  it('übersteht einen Fehler und fragt bei der nächsten Anmeldung wieder', fakeAsync(() => {
    service.starten();
    melde(angemeldet('kim-1'));
    http.expectOne(ADRESSE).flush('kaputt', { status: 500, statusText: 'Server Error' });

    melde(angemeldet('bo-2'));
    http.expectOne(ADRESSE).flush({ nutzung_seit_letztem_besuch: 0 });
    expect(hinweis.anmeldung).toHaveBeenCalledTimes(2);
  }));

  it('fragt nach einem Ausfall von selbst nach; die Startseite bekommt die Antwort dann noch', fakeAsync(() => {
    const stand = TestBed.inject(UsageTrackingService).besuchStand$;
    service.starten();
    melde(angemeldet('kim-1'));
    http.expectOne(ADRESSE).flush(null, { status: 0, statusText: 'Unknown Error' });
    expect(stand.value).toBeNull();

    tick(WIEDERHOLUNG_MS[0] * 1.3);
    http.expectOne(ADRESSE).flush({ nutzung_seit_letztem_besuch: 4 });
    expect(stand.value?.nutzung_seit_letztem_besuch).toBe(4);
    tick(WIEDERHOLUNG_MS[4] * 1.3);
    http.expectNone(ADRESSE);
  }));

  // Review #1077 G1: Der Besuch ist ein POST. Nach 5xx kann er verarbeitet sein; ein zweiter setzte
  // „seit dem letzten Besuch“ neu. Wiederholt wird nur ohne Antwort (0) und nach 429.
  for (const status of [500, 502, 503]) {
    it(`fragt nach ${status} nicht nach, auch nicht beim Sichtbarwerden`, fakeAsync(() => {
      service.starten();
      melde(angemeldet('kim-1'));
      http.expectOne(ADRESSE).flush('weg', { status, statusText: 'Fehler' });
      document.dispatchEvent(new Event('visibilitychange'));
      window.dispatchEvent(new Event('online'));
      tick(WIEDERHOLUNG_MS[4] * 1.3);
      http.expectNone(ADRESSE);
    }));
  }

  it('fragt nach einer hängenden Anfrage nicht nach', fakeAsync(() => {
    service.starten();
    melde(angemeldet('kim-1'));
    const haengt = http.expectOne(ADRESSE);
    tick(LADE_TIMEOUT_MS);
    expect(haengt.cancelled).toBeTrue();
    tick(WIEDERHOLUNG_MS[4] * 1.3);
    http.expectNone(ADRESSE);
  }));

  for (const status of [0, 429]) {
    it(`fragt nach Status ${status} von selbst nach`, fakeAsync(() => {
      service.starten();
      melde(angemeldet('kim-1'));
      http.expectOne(ADRESSE).flush(null, { status, statusText: 'weg' });
      tick(WIEDERHOLUNG_MS[0] * 1.3);
      http.expectOne(ADRESSE).flush({ nutzung_seit_letztem_besuch: 1 });
    }));
  }

  it('fragt nach einem Fehler, der durch Warten nicht vergeht, nicht nach', fakeAsync(() => {
    service.starten();
    melde(angemeldet('kim-1'));
    http.expectOne(ADRESSE).flush('nein', { status: 403, statusText: 'Forbidden' });
    tick(WIEDERHOLUNG_MS[4] * 1.3);
    http.expectNone(ADRESSE);
  }));

  it('beginnt bei jeder Anmeldung den Merker der Meilensteine neu (#351)', fakeAsync(() => {
    service.starten();
    melde(angemeldet('kim-1'));
    http.expectOne(ADRESSE).flush({ nutzung_seit_letztem_besuch: 0 });
    melde(BESUCHER);
    melde(angemeldet('bo-2'));
    http.expectOne(ADRESSE).flush({ nutzung_seit_letztem_besuch: 0 });

    expect(hinweis.anmeldung).toHaveBeenCalledTimes(2);
    expect(snackBar.open).not.toHaveBeenCalled();
  }));

  describe('wann er gemeldet wird (16.12.2026)', () => {
    it('nicht, solange nur ein Link offen ist, sondern erst mit der Startseite', fakeAsync(() => {
      router.url = '/result?searchQuery=Heizung';
      service.starten();
      melde(angemeldet('kim-1'));
      gehe('/beitrag/b1');
      http.expectNone(ADRESSE);
      // Den Merker der Meilensteine braucht jede Seite
      expect(hinweis.anmeldung).toHaveBeenCalledTimes(1);

      gehe('/search?refresh=true');
      http.expectOne(ADRESSE).flush({ nutzung_seit_letztem_besuch: 3 });
      gehe('/result?searchQuery=Auto');
      gehe('/search');
      http.expectNone(ADRESSE);
    }));

    for (const seite of ['/contribute', '/contributions?tab=aussagen']) {
      it(`auch auf ${seite}: Dort hängt „Meine Aussagen“ an der Antwort`, fakeAsync(() => {
        router.url = seite;
        service.starten();
        melde(angemeldet('kim-1'));
        http.expectOne(ADRESSE).flush({ nutzung_seit_letztem_besuch: 0 });
      }));
    }

    it('wartet auf die erste Seite: Vorher steht die Adresse auch bei einem Direktlink auf „/“', fakeAsync(() => {
      router.url = '/';
      router.navigated = false;
      service.starten();
      melde(angemeldet('kim-1'));
      http.expectNone(ADRESSE);
      gehe('/search');
      http.expectOne(ADRESSE).flush({ nutzung_seit_letztem_besuch: 0 });
    }));

    it('zählt die Startseite nicht, wenn es nach der Anmeldung gleich zum gemerkten Ziel weitergeht', fakeAsync(() => {
      service.starten();
      anmeldung.next(angemeldet('kim-1'));
      router.unterwegs = true; // AppComponent: navigateByUrl(returnUrl) im selben Durchlauf
      tick();
      gehe('/result?searchQuery=Heizung');
      http.expectNone(ADRESSE);
    }));

    it('ist schon unterwegs, bevor die Startseite die Antwort braucht: `erster_besuch` kommt an', fakeAsync(() => {
      let erster: boolean | undefined;
      TestBed.inject(UsageTrackingService).besuchStand$.subscribe((b) => (erster = b?.erster_besuch));
      router.url = '/einwilligung';
      service.starten();
      melde(angemeldet('kim-1'));
      gehe('/search');
      http.expectOne(ADRESSE).flush({ nutzung_seit_letztem_besuch: 0, erster_besuch: true });
      expect(erster).toBeTrue();
    }));

    it('entfällt nach dem Abmelden, auch wenn danach die Startseite aufgeht', fakeAsync(() => {
      router.url = '/result';
      service.starten();
      melde(angemeldet('kim-1'));
      melde(BESUCHER);
      gehe('/search');
      http.expectNone(ADRESSE);
    }));

    it('zeigt der nächsten Person nie den Stand der vorigen, auch bevor ihr Besuch gemeldet ist', fakeAsync(() => {
      const stand = TestBed.inject(UsageTrackingService).besuchStand$;
      service.starten();
      melde(angemeldet('kim-1'));
      http.expectOne(ADRESSE).flush({ nutzung_seit_letztem_besuch: 12 });
      gehe('/result');
      melde(angemeldet('bo-2'));
      expect(stand.value).toBeNull();
      http.expectNone(ADRESSE);
    }));
  });
});
