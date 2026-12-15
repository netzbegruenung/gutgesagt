import { TestBed } from '@angular/core/testing';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { provideHttpClient } from '@angular/common/http';
import { MatSnackBar } from '@angular/material/snack-bar';
import { BehaviorSubject, of } from 'rxjs';

import { environment } from '../../environments/environment';
import { AuthService, UserInfo } from '../auth/auth.service';
import { LoggingService } from './logging.service';
import { RueckmeldungService } from './rueckmeldung.service';
import { UsageTrackingService } from './usage-tracking.service';
import { MeilensteinHinweisService } from '../meine-beitraege/meilenstein-hinweis.service';

/** Der Besuch beim Anmelden (#349): einmal je Anmeldung; die Zahlen zeigt die Startseite. */
describe('RueckmeldungService', () => {
  const ADRESSE = `${environment.baseUrl}/api/v1/usage/users/me/besuch`;
  let anmeldung: BehaviorSubject<UserInfo | null>;
  let snackBar: jasmine.SpyObj<MatSnackBar>;
  let http: HttpTestingController;
  let service: RueckmeldungService;
  let hinweis: { anmeldung: jasmine.Spy };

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
    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        { provide: AuthService, useValue: { userInfo$: anmeldung.asObservable() } },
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

  it('meldet beim Anmelden den Besuch und zeigt selbst nichts (Review 15.12.2026)', () => {
    service.starten();
    anmeldung.next(angemeldet('kim-1'));

    const anfrage = http.expectOne(ADRESSE);
    expect(anfrage.request.method).toBe('POST');
    anfrage.flush({ nutzung_seit_letztem_besuch: 12 });

    expect(snackBar.open).not.toHaveBeenCalled();
  });

  it('gibt der Startseite die Zahl weiter', () => {
    let zahl: number | null | undefined;
    TestBed.inject(UsageTrackingService).besuchStand$.subscribe((b) => (zahl = b?.nutzung_seit_letztem_besuch));
    service.starten();
    anmeldung.next(angemeldet('kim-1'));
    http.expectOne(ADRESSE).flush({ nutzung_seit_letztem_besuch: 12 });

    expect(zahl).toBe(12);
  });

  it('fragt ohne Anmeldung nicht', () => {
    service.starten();
    anmeldung.next({ isAuthenticated: false, userId: null, userName: null, claims: null });

    http.expectNone(ADRESSE);
    expect(snackBar.open).not.toHaveBeenCalled();
  });

  it('fragt je Anmeldung einmal, auch wenn die Anmeldedaten zweimal kommen', () => {
    service.starten();
    anmeldung.next(angemeldet('kim-1'));
    anmeldung.next({ ...angemeldet('kim-1'), claims: { name: 'Kim' } });

    const anfragen = http.match(ADRESSE);
    anfragen.forEach((a) => a.flush({ nutzung_seit_letztem_besuch: 0 }));
    expect(anfragen.length).toBe(1);
  });

  it('fragt nach einem Wechsel der Person erneut', () => {
    service.starten();
    anmeldung.next(angemeldet('kim-1'));
    http.expectOne(ADRESSE).flush({ nutzung_seit_letztem_besuch: 0 });

    anmeldung.next({ isAuthenticated: false, userId: null, userName: null, claims: null });
    anmeldung.next(angemeldet('bo-2'));

    const anfragen = http.match(ADRESSE);
    anfragen.forEach((a) => a.flush({ nutzung_seit_letztem_besuch: 0 }));
    expect(anfragen.length).toBe(1);
  });

  it('übersteht einen Fehler und fragt bei der nächsten Anmeldung wieder', () => {
    service.starten();
    anmeldung.next(angemeldet('kim-1'));
    http.expectOne(ADRESSE).flush('kaputt', { status: 500, statusText: 'Server Error' });

    anmeldung.next(angemeldet('bo-2'));
    http.expectOne(ADRESSE).flush({ nutzung_seit_letztem_besuch: 0 });
    expect(hinweis.anmeldung).toHaveBeenCalledTimes(2);
  });

  it('beginnt bei jeder Anmeldung den Merker der Meilensteine neu (#351)', () => {
    service.starten();
    anmeldung.next(angemeldet('kim-1'));
    http.expectOne(ADRESSE).flush({ nutzung_seit_letztem_besuch: 0 });
    anmeldung.next({ isAuthenticated: false, userId: null, userName: null, claims: null });
    anmeldung.next(angemeldet('bo-2'));
    http.expectOne(ADRESSE).flush({ nutzung_seit_letztem_besuch: 0 });

    expect(hinweis.anmeldung).toHaveBeenCalledTimes(2);
    expect(snackBar.open).not.toHaveBeenCalled();
  });
});
