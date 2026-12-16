import { TestBed, fakeAsync, tick } from '@angular/core/testing';
import { HttpClientTestingModule, HttpTestingController } from '@angular/common/http/testing';
import { Router } from '@angular/router';
import { MatSnackBar } from '@angular/material/snack-bar';
import { Subject } from 'rxjs';
import { ABMELDEN_GESCHEITERT, AuthService } from './auth.service';
import { environment } from '../../environments/environment';
import { MEILENSTEINE_GESEHEN_SCHLUESSEL } from '../meine-beitraege/meilenstein-merker';
import { ZULETZT_GENUTZT_SCHLUESSEL } from '../shared/zuletzt-genutzt-merker';
import { KOMMENTAR_ENTWURF_SCHLUESSEL } from '../beitragsformular/kommentar-entwurf';
import { WEGMARKEN_GERAET_SCHLUESSEL } from '../shared/wegmarken-geraet/wegmarken-geraet';
import { HAEPPCHEN_SCHLUESSEL } from '../haeppchen/haeppchen-geraet';

describe('AuthService', () => {
  let service: AuthService;
  let httpMock: HttpTestingController;
  let router: jasmine.SpyObj<Router>;
  let snackBar: jasmine.SpyObj<MatSnackBar>;
  let nochEinmal$: Subject<void>;

  const logoutUrl = `${environment.baseUrl}/api/auth/logout`;

  beforeEach(() => {
    const routerSpy = jasmine.createSpyObj('Router', ['navigate']);
    nochEinmal$ = new Subject<void>();
    snackBar = jasmine.createSpyObj('MatSnackBar', ['open']);
    snackBar.open.and.returnValue({ onAction: () => nochEinmal$ } as unknown as ReturnType<MatSnackBar['open']>);

    TestBed.configureTestingModule({
      imports: [HttpClientTestingModule],
      providers: [
        AuthService,
        { provide: Router, useValue: routerSpy },
        { provide: MatSnackBar, useValue: snackBar }
      ]
    });

    service = TestBed.inject(AuthService);
    httpMock = TestBed.inject(HttpTestingController);
    router = TestBed.inject(Router) as jasmine.SpyObj<Router>;
  });

  afterEach(() => {
    httpMock.verify();
  });

  it('entfernt beim Anmelden mit E-Mail und Passwort die Wegmarken auf dem Gerät (Jura 28.11.)', () => {
    localStorage.setItem(WEGMARKEN_GERAET_SCHLUESSEL, '["neugier-1"]');

    service.loginWithManagedAuth('kim@example.com', 'geheim').subscribe({ error: () => undefined });
    expect(localStorage.getItem(WEGMARKEN_GERAET_SCHLUESSEL)).toBeNull();
    httpMock.expectOne(`${environment.baseUrl}/api/auth/login/managed`).flush(null, { status: 401, statusText: 'Unauthorized' });
  });

  describe('logout', () => {
    it('entfernt den Kommentar-Entwurf des Tabs (E1)', () => {
      spyOn(console, 'error');
      sessionStorage.setItem(KOMMENTAR_ENTWURF_SCHLUESSEL, '{}');

      service.logout();
      httpMock.expectOne(logoutUrl).flush(null, { status: 500, statusText: 'Server Error' });

      expect(sessionStorage.getItem(KOMMENTAR_ENTWURF_SCHLUESSEL)).toBeNull();
    });

    it('entfernt die Proben aus dem Probiermodus (Jura 09.12.)', () => {
      spyOn(console, 'error');
      sessionStorage.setItem('gutgesagt-probe', '{"proben":[],"hinweis":false}');

      service.logout();
      httpMock.expectOne(logoutUrl).flush(null, { status: 500, statusText: 'Server Error' });

      expect(sessionStorage.getItem('gutgesagt-probe')).toBeNull();
    });

    it('entfernt den Merker der angezeigten Meilensteine des Kontos (#351)', () => {
      spyOn(console, 'error');
      service.setUserInfo({ isAuthenticated: true, userId: 'kim-1', userName: 'Kim', claims: null });
      localStorage.setItem(MEILENSTEINE_GESEHEN_SCHLUESSEL, '["einwurf-1"]');
      localStorage.setItem(WEGMARKEN_GERAET_SCHLUESSEL, '["neugier-1"]');

      service.logout();
      httpMock.expectOne(logoutUrl).flush(null, { status: 500, statusText: 'Server Error' });

      expect(localStorage.getItem(MEILENSTEINE_GESEHEN_SCHLUESSEL)).toBeNull();
      // Auch die Wegmarken auf dem Gerät (Jura 28.11.)
      expect(localStorage.getItem(WEGMARKEN_GERAET_SCHLUESSEL)).toBeNull();
    });

    it('entfernt den Häppchen-Stand im Browser (Jura 08.12.)', () => {
      spyOn(console, 'error');
      localStorage.setItem(HAEPPCHEN_SCHLUESSEL, '{"regeln":[],"erledigt":{},"spaeter":null}');

      service.logout();
      httpMock.expectOne(logoutUrl).flush(null, { status: 500, statusText: 'Server Error' });

      expect(localStorage.getItem(HAEPPCHEN_SCHLUESSEL)).toBeNull();
    });

    it('entfernt „Zuletzt von dir genutzt“ (Jura 28.11.)', () => {
      spyOn(console, 'error');
      localStorage.setItem(ZULETZT_GENUTZT_SCHLUESSEL, '[{"id":"b-1","tag":"2026-11-28"}]');

      service.logout();
      httpMock.expectOne(logoutUrl).flush(null, { status: 500, statusText: 'Server Error' });

      expect(localStorage.getItem(ZULETZT_GENUTZT_SCHLUESSEL)).toBeNull();
    });

    it('loescht „Zuletzt von dir genutzt“ auch bei einer neuen Direktanmeldung (Jura 28.11.)', fakeAsync(() => {
      localStorage.setItem(ZULETZT_GENUTZT_SCHLUESSEL, '[{"id":"b-1","tag":"2026-11-28"}]');

      service.loginWithManagedAuth('kim@example.com', 'x').subscribe();
      httpMock.expectOne((r) => r.url.endsWith('/api/auth/login/managed')).flush({});

      expect(localStorage.getItem(ZULETZT_GENUTZT_SCHLUESSEL)).toBeNull();
      // Der Dienst holt danach verzoegert die Angaben zur Person: hier abschliessen, sonst
      // liefe die Anfrage nach dem Ende dieses Tests in einen zerstoerten Injector.
      tick(100);
      httpMock.expectOne((r) => r.url.endsWith('/api/user-info')).flush({ isAuthenticated: false });
    }));

    /** Ohne Netz: Status 0, das Anmelde-Cookie gilt weiter. */
    const ohneNetz = () => httpMock.expectOne(logoutUrl).error(new ProgressEvent('error'));
    const person = { isAuthenticated: true, userId: 'kim-1', userName: 'Kim', claims: null };

    it('bleibt ohne Netz sichtbar angemeldet, denn die Sitzung gilt weiter', () => {
      spyOn(console, 'error');
      service.setUserInfo(person);

      service.logout();
      ohneNetz();

      expect(service.getUserInfo()).toEqual(person);
      expect(router.navigate).not.toHaveBeenCalled();
    });

    it('sagt ohne Netz, dass man noch angemeldet ist, bis die Person reagiert', () => {
      spyOn(console, 'error');
      service.setUserInfo(person);

      service.logout();
      ohneNetz();

      expect(snackBar.open).toHaveBeenCalledOnceWith(ABMELDEN_GESCHEITERT, 'Noch einmal');
    });

    it('meldet mit „Noch einmal“ erneut ab; auch ein Serverfehler gilt nicht als abgemeldet', () => {
      spyOn(console, 'error');
      service.setUserInfo(person);
      service.logout();
      ohneNetz();

      nochEinmal$.next();
      httpMock.expectOne(logoutUrl).flush(null, { status: 500, statusText: 'Server Error' });

      expect(service.getUserInfo()).toEqual(person);
      expect(snackBar.open).toHaveBeenCalledTimes(2);
    });

    it('fordert den Logout am BFF mit Cookies an', () => {
      service.logout();

      const req = httpMock.expectOne(logoutUrl);
      expect(req.request.method).toBe('POST');
      expect(req.request.withCredentials).toBeTrue();

      // Erfolgsfall nicht durchlaufen lassen: er setzt window.location.href und
      // wuerde den Karma-Runner navigieren.
      req.flush(null, { status: 500, statusText: 'Server Error' });
    });
  });

  describe('fetchUserInfo', () => {
    const userInfoUrl = `${environment.baseUrl}/api/user-info`;

    it('setzt Besucher aus 200 mit isAuthenticated = false, ohne Fehler', () => {
      let geliefert: unknown;
      let fehler = false;
      service.fetchUserInfo().subscribe({ next: (u) => (geliefert = u), error: () => (fehler = true) });

      httpMock.expectOne(userInfoUrl).flush({
        isAuthenticated: false, userId: null, userName: null, isAdmin: false, claims: null,
      });

      expect(fehler).toBeFalse();
      const besucher = { isAuthenticated: false, userId: null, userName: null, claims: null };
      expect(geliefert).toEqual(besucher);
      expect(service.getUserInfo()).toEqual(besucher);
    });

    it('nimmt bei isAuthenticated = true die Person wie geliefert', () => {
      const person = { isAuthenticated: true, userId: 'u1', userName: 'Jo', isAdmin: true, claims: { sub: 'u1' } };
      service.fetchUserInfo().subscribe();

      httpMock.expectOne(userInfoUrl).flush(person);

      expect(service.getUserInfo()).toEqual(person);
    });

    it('gibt einer Antwort ohne isAuthenticated keine Rechte, auch wenn Felder darin stehen', () => {
      service.fetchUserInfo().subscribe();

      httpMock.expectOne(userInfoUrl).flush({ userId: 'u1', isAdmin: true });

      expect(service.getUserInfo()?.isAuthenticated).toBeFalse();
      expect(service.getUserInfo()?.isAdmin).toBeUndefined();
      expect(service.getUserInfo()?.userId).toBeNull();
    });
  });
});
