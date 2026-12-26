import { TestBed, fakeAsync, tick } from '@angular/core/testing';
import { HttpClientTestingModule, HttpTestingController } from '@angular/common/http/testing';
import { Router } from '@angular/router';
import { MatSnackBar } from '@angular/material/snack-bar';
import { Subject } from 'rxjs';
import { ABMELDEN_GESCHEITERT, AuthService } from './auth.service';
import { FunktionenService } from '../services/funktionen.service';
import { environment } from '../../environments/environment';
import { MEILENSTEINE_GESEHEN_SCHLUESSEL } from '../meine-beitraege/meilenstein-merker';
import { ZULETZT_GENUTZT_SCHLUESSEL } from '../shared/zuletzt-genutzt-merker';
import { KOMMENTAR_ENTWURF_SCHLUESSEL } from '../beitragsformular/kommentar-entwurf';
import { WEGMARKEN_GERAET_SCHLUESSEL } from '../shared/wegmarken-geraet/wegmarken-geraet';
import { HAEPPCHEN_SCHLUESSEL } from '../haeppchen/haeppchen-geraet';
import { WEGGEKLICKT_SCHLUESSEL } from '../naechster-schritt/naechster-schritt';
import { TEAM_MERKER_SCHLUESSEL } from '../einladung/team-merker';
import { HttpResponse } from '@angular/common/http';
import { cacheService } from './cache.interceptor';

describe('AuthService', () => {
  let service: AuthService;
  let httpMock: HttpTestingController;
  let router: jasmine.SpyObj<Router>;
  let snackBar: jasmine.SpyObj<MatSnackBar>;
  let nochEinmal$: Subject<void>;
  let hinweisWeg: jasmine.Spy;
  let wechseln: jasmine.Spy;
  let abschicken: jasmine.Spy;

  const logoutUrl = `${environment.baseUrl}/api/auth/logout`;

  beforeEach(() => {
    const routerSpy = jasmine.createSpyObj('Router', ['navigate']);
    nochEinmal$ = new Subject<void>();
    snackBar = jasmine.createSpyObj('MatSnackBar', ['open']);
    hinweisWeg = jasmine.createSpy('dismiss');
    snackBar.open.and.returnValue({ onAction: () => nochEinmal$, dismiss: hinweisWeg } as unknown as ReturnType<MatSnackBar['open']>);

    TestBed.configureTestingModule({
      imports: [HttpClientTestingModule],
      providers: [
        AuthService,
        { provide: Router, useValue: routerSpy },
        { provide: MatSnackBar, useValue: snackBar }
      ]
    });

    service = TestBed.inject(AuthService);
    // Der echte Wechsel nähme den Karma-Runner mit
    wechseln = spyOn(service as unknown as { wechseln(ziel: string): void }, 'wechseln');
    abschicken = spyOn(service as unknown as { formularAbschicken(f: unknown): void }, 'formularAbschicken');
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
      sessionStorage.setItem(KOMMENTAR_ENTWURF_SCHLUESSEL, '{}');

      service.logout();
      httpMock.expectOne(logoutUrl).flush({ redirectUrl: '/' });

      expect(sessionStorage.getItem(KOMMENTAR_ENTWURF_SCHLUESSEL)).toBeNull();
    });

    it('entfernt die Proben aus dem Probiermodus (Jura 09.12.)', () => {
      sessionStorage.setItem('gutgesagt-probe', '{"proben":[],"hinweis":false}');

      service.logout();
      httpMock.expectOne(logoutUrl).flush({ redirectUrl: '/' });

      expect(sessionStorage.getItem('gutgesagt-probe')).toBeNull();
    });

    it('entfernt den Merker der angezeigten Meilensteine des Kontos (#351)', () => {
      service.setUserInfo({ isAuthenticated: true, userId: 'kim-1', userName: 'Kim', claims: null });
      localStorage.setItem(MEILENSTEINE_GESEHEN_SCHLUESSEL, '["einwurf-1"]');
      localStorage.setItem(WEGMARKEN_GERAET_SCHLUESSEL, '["neugier-1"]');

      service.logout();
      httpMock.expectOne(logoutUrl).flush({ redirectUrl: '/' });

      expect(localStorage.getItem(MEILENSTEINE_GESEHEN_SCHLUESSEL)).toBeNull();
      // Auch die Wegmarken auf dem Gerät (Jura 28.11.)
      expect(localStorage.getItem(WEGMARKEN_GERAET_SCHLUESSEL)).toBeNull();
    });

    it('entfernt den Häppchen-Stand im Browser (Jura 08.12.)', () => {
      localStorage.setItem(HAEPPCHEN_SCHLUESSEL, '{"regeln":[],"erledigt":{},"spaeter":null}');

      service.logout();
      httpMock.expectOne(logoutUrl).flush({ redirectUrl: '/' });

      expect(localStorage.getItem(HAEPPCHEN_SCHLUESSEL)).toBeNull();
    });

    it('entfernt „Zuletzt von dir genutzt“ (Jura 28.11.)', () => {
      localStorage.setItem(ZULETZT_GENUTZT_SCHLUESSEL, '[{"id":"b-1","tag":"2026-11-28"}]');

      service.logout();
      httpMock.expectOne(logoutUrl).flush({ redirectUrl: '/' });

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

    const SCHLUESSEL_TAB = [KOMMENTAR_ENTWURF_SCHLUESSEL, 'gutgesagt-probe'];
    const SCHLUESSEL_GERAET = [
      MEILENSTEINE_GESEHEN_SCHLUESSEL, WEGMARKEN_GERAET_SCHLUESSEL, HAEPPCHEN_SCHLUESSEL, ZULETZT_GENUTZT_SCHLUESSEL, WEGGEKLICKT_SCHLUESSEL,
      TEAM_MERKER_SCHLUESSEL,
    ];
    const lokalesAnlegen = () => {
      SCHLUESSEL_TAB.forEach((k) => sessionStorage.setItem(k, 'x'));
      SCHLUESSEL_GERAET.forEach((k) => localStorage.setItem(k, 'x'));
    };
    const lokales = () => [
      ...SCHLUESSEL_TAB.filter((k) => sessionStorage.getItem(k) !== null),
      ...SCHLUESSEL_GERAET.filter((k) => localStorage.getItem(k) !== null),
    ];
    const ALLES = [...SCHLUESSEL_TAB, ...SCHLUESSEL_GERAET];
    const besucher = { isAuthenticated: false, userId: null, userName: null, claims: null };

    describe('Lokales erst nach der Bestätigung', () => {
      beforeEach(() => {
        spyOn(console, 'error');
        service.setUserInfo(person);
        lokalesAnlegen();
      });
      afterEach(() => {
        SCHLUESSEL_TAB.forEach((k) => sessionStorage.removeItem(k));
        SCHLUESSEL_GERAET.forEach((k) => localStorage.removeItem(k));
      });

      it('behält alles, bis der Server antwortet und wenn das Abmelden scheitert', () => {
        service.logout();
        expect(lokales()).toEqual(ALLES);

        ohneNetz();
        expect(lokales()).toEqual(ALLES);
      });

      it('löscht alles vor dem Wechsel der Seite', () => {
        let beimWechsel: string[] | null = null;
        wechseln.and.callFake(() => (beimWechsel = lokales()));

        service.logout();
        httpMock.expectOne(logoutUrl).flush({ redirectUrl: '/' });

        expect(wechseln).toHaveBeenCalledOnceWith('/');
        expect(beimWechsel as string[] | null).toEqual([]);
        expect(service.getUserInfo()).toEqual(besucher);
      });

      it('schickt nach einer Keycloak-Anmeldung erst nach dem Löschen das Abmelde-Formular ab', () => {
        // AuthController.Logout: Formular für den Realm, das ID-Token nur als Feld, nie in der Adresse
        const formular = {
          action: 'https://keycloak.example/realms/gutgesagt/protocol/openid-connect/logout',
          felder: { id_token_hint: 'a.b.c', post_logout_redirect_uri: 'https://gutgesagt.example/' }
        };
        let beimAbschicken: string[] | null = null;
        abschicken.and.callFake(() => (beimAbschicken = lokales()));

        service.logout();
        httpMock.expectOne(logoutUrl).flush({ redirectUrl: 'https://gutgesagt.example', abmeldeFormular: formular });

        expect(abschicken).toHaveBeenCalledOnceWith(formular);
        expect(wechseln).not.toHaveBeenCalled();
        expect(beimAbschicken as string[] | null).toEqual([]);
        expect(service.getUserInfo()).toEqual(besucher);
      });

      it('das Abmelde-Formular geht als POST mit versteckten Feldern hinaus', () => {
        abschicken.and.callThrough();
        let gesendet: HTMLFormElement | null = null;
        spyOn(HTMLFormElement.prototype, 'submit').and.callFake(function (this: HTMLFormElement) {
          gesendet = this;
        });

        service.logout();
        httpMock.expectOne(logoutUrl).flush({
          redirectUrl: '/',
          abmeldeFormular: { action: 'https://keycloak.example/logout', felder: { id_token_hint: 'a.b.c', post_logout_redirect_uri: 'https://app.example/' } }
        });

        const form = gesendet as unknown as HTMLFormElement;
        expect(form.method).toBe('post');
        expect(form.action).toBe('https://keycloak.example/logout');
        const felder = Array.from(form.querySelectorAll('input')).map((i) => [i.type, i.name, i.value]);
        expect(felder).toEqual([
          ['hidden', 'id_token_hint', 'a.b.c'],
          ['hidden', 'post_logout_redirect_uri', 'https://app.example/']
        ]);
        form.remove();
      });

      it('ohne Abmelde-Formular geht es zur App, wie beim Beta-Zugang', () => {
        service.logout();
        httpMock.expectOne(logoutUrl).flush({ redirectUrl: 'https://gutgesagt.example', abmeldeFormular: null });

        expect(abschicken).not.toHaveBeenCalled();
        expect(wechseln).toHaveBeenCalledOnceWith('https://gutgesagt.example');
      });

      it('Antwort verloren, am Server aber abgemeldet: „Noch einmal“ endet abgemeldet und löscht', () => {
        service.logout();
        ohneNetz();

        nochEinmal$.next();
        // Das BFF antwortet auch ohne Sitzung mit 200 (AuthController.Logout)
        httpMock.expectOne(logoutUrl).flush({ redirectUrl: '/' });

        expect(lokales()).toEqual([]);
        expect(service.getUserInfo()).toEqual(besucher);
        expect(wechseln).toHaveBeenCalledTimes(1);
      });

      it('ein 401 heißt: Die Sitzung ist schon zu Ende, also abgemeldet', () => {
        service.logout();
        httpMock.expectOne(logoutUrl).flush(null, { status: 401, statusText: 'Unauthorized' });

        expect(lokales()).toEqual([]);
        expect(wechseln).toHaveBeenCalledOnceWith('/');
        expect(snackBar.open).not.toHaveBeenCalled();
      });

      it('endet die Sitzung nach dem gescheiterten Abmelden, gehen Lokales und Hinweis', () => {
        service.logout();
        ohneNetz();

        service.setUserInfo(besucher); // auth.interceptor.ts bei 401

        expect(lokales()).toEqual([]);
        expect(hinweisWeg).toHaveBeenCalled();
      });

      it('endet die Sitzung, bevor die Antwort verloren geht, sagt die App nicht „noch angemeldet“', () => {
        service.logout();
        service.setUserInfo(besucher);
        ohneNetz();

        expect(snackBar.open).not.toHaveBeenCalled();
        expect(lokales()).toEqual([]);
        expect(wechseln).toHaveBeenCalledOnceWith('/');
      });

      it('meldet sich danach ein anderes Konto an, ist alles weg, bevor die App es kennt', () => {
        service.logout();
        ohneNetz();
        let beimWechselDesKontos: string[] | null = null;
        service.userInfo$.subscribe((info) => {
          if (info?.userId === 'bo-2') beimWechselDesKontos = lokales();
        });

        service.fetchUserInfo().subscribe();
        httpMock.expectOne((a) => a.url.endsWith('/api/user-info')).flush({ ...person, userId: 'bo-2' });

        expect(beimWechselDesKontos as string[] | null).toEqual([]);
      });

      it('dieselbe Person bleibt angemeldet und behält alles', () => {
        service.logout();
        ohneNetz();

        service.setUserInfo({ ...person });

        expect(lokales()).toEqual(ALLES);
      });

      it('ein anderer Reiter meldet ein anderes Konto an: das Lokale des alten geht', () => {
        service.setUserInfo({ ...person });
        service.setUserInfo({ ...person, userId: 'bo-2' });

        expect(lokales()).toEqual([]);
      });

      it('ohne Wunsch abzumelden löscht eine abgelaufene Sitzung hier nichts', () => {
        service.setUserInfo(besucher);

        expect(lokales()).toEqual(ALLES);
      });

      describe('Zwischenspeicher der Abfragen', () => {
        const SCHLUESSEL = 'GET-/api/v1/teams/meine';
        beforeEach(() => cacheService.set(SCHLUESSEL, new HttpResponse({ body: { team: 'von bo-1' } })));
        afterEach(() => cacheService.clear());

        it('ein anderer Reiter meldet ein anderes Konto an: die Antworten des alten sind weg', () => {
          service.setUserInfo({ ...person });
          expect(cacheService.get(SCHLUESSEL)).not.toBeNull();

          service.setUserInfo({ ...person, userId: 'bo-2' });

          expect(cacheService.get(SCHLUESSEL)).toBeNull();
        });

        it('dieselbe Person behält ihn', () => {
          service.setUserInfo({ ...person });

          expect(cacheService.get(SCHLUESSEL)).not.toBeNull();
        });
      });
    });

    it('fordert den Logout am BFF mit Cookies an', () => {
      service.logout();

      const req = httpMock.expectOne(logoutUrl);
      expect(req.request.method).toBe('POST');
      expect(req.request.withCredentials).toBeTrue();
      req.flush({ redirectUrl: '/' });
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

  describe('Schalter je Person', () => {
    const person = (userId: string | null) => ({ isAuthenticated: !!userId, userId, userName: null, claims: null }) as never;

    it('meldet FunktionenService einen Wechsel der Anmeldung, nicht den ersten bekannten Stand', () => {
      const funktionen = spyOn(TestBed.inject(FunktionenService), 'anmeldungGewechselt');

      service.setUserInfo(person(null));
      expect(funktionen).not.toHaveBeenCalled();
      service.setUserInfo(person('konto-1'));
      expect(funktionen).toHaveBeenCalledTimes(1);
      service.setUserInfo(person('konto-1'));
      expect(funktionen).toHaveBeenCalledTimes(1);
    });
  });
});
