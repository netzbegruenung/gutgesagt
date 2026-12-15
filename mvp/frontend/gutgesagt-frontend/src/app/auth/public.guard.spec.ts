import { TestBed } from '@angular/core/testing';
import { HttpClientTestingModule, HttpTestingController } from '@angular/common/http/testing';
import { ActivatedRouteSnapshot, RouterStateSnapshot } from '@angular/router';
import { PublicGuard, sitzungNebenher } from './public.guard';
import { AuthService } from './auth.service';
import { environment } from '../../environments/environment';
import { of, throwError } from 'rxjs';

describe('PublicGuard', () => {
  let guard: PublicGuard;
  let httpMock: HttpTestingController;
  let authService: jasmine.SpyObj<AuthService>;

  beforeEach(() => {
    const authServiceSpy = jasmine.createSpyObj('AuthService', ['fetchUserInfo', 'setUserInfo', 'getUserInfo']);

    TestBed.configureTestingModule({
      imports: [HttpClientTestingModule],
      providers: [
        PublicGuard,
        { provide: AuthService, useValue: authServiceSpy }
      ]
    });

    guard = TestBed.inject(PublicGuard);
    httpMock = TestBed.inject(HttpTestingController);
    authService = TestBed.inject(AuthService) as jasmine.SpyObj<AuthService>;
  });

  afterEach(() => {
    httpMock.verify();
  });

  it('should allow access for authenticated users', (done) => {
    authService.fetchUserInfo.and.returnValue(of({
      isAuthenticated: true,
      userId: 'user123',
      userName: 'Test User',
      claims: {}
    }));

    guard.canActivate().subscribe(result => {
      expect(result).toBe(true);
      expect(authService.fetchUserInfo).toHaveBeenCalled();
      done();
    });

    const req = httpMock.expectOne(`${environment.baseUrl}/api/check-session`);
    req.flush({ isAuthenticated: true });
  });

  it('lässt Besucher durch: 200 mit isAuthenticated = false, ohne Nutzerinfo zu fragen', (done) => {
    guard.canActivate().subscribe(result => {
      expect(result).toBe(true);
      expect(authService.fetchUserInfo).not.toHaveBeenCalled();
      expect(authService.setUserInfo).toHaveBeenCalledWith({
        isAuthenticated: false,
        userId: null,
        userName: null,
        claims: null
      });
      done();
    });

    const req = httpMock.expectOne(`${environment.baseUrl}/api/check-session`);
    req.flush({ isAuthenticated: false });
  });

  it('wertet eine 401 (älteres BFF) weiter als Besucher', (done) => {
    guard.canActivate().subscribe(result => {
      expect(result).toBe(true);
      expect(authService.setUserInfo).toHaveBeenCalledWith({
        isAuthenticated: false,
        userId: null,
        userName: null,
        claims: null
      });
      done();
    });

    const req = httpMock.expectOne(`${environment.baseUrl}/api/check-session`);
    req.flush(null, { status: 401, statusText: 'Unauthorized' });
  });

  it('should handle network errors gracefully', (done) => {
    guard.canActivate().subscribe(result => {
      expect(result).toBe(true);
      expect(authService.setUserInfo).toHaveBeenCalledWith({
        isAuthenticated: false,
        userId: null,
        userName: null,
        claims: null
      });
      done();
    });

    const req = httpMock.expectOne(`${environment.baseUrl}/api/check-session`);
    req.error(new ErrorEvent('Network error'));
  });

  describe('sitzungNebenher (/result)', () => {
    const betreten = () =>
      TestBed.runInInjectionContext(() => sitzungNebenher({} as ActivatedRouteSnapshot, {} as RouterStateSnapshot));

    it('lässt sofort durch und holt den Anmeldestand nach', () => {
      authService.fetchUserInfo.and.returnValue(of({ isAuthenticated: true, userId: 'u', userName: 'n', claims: {} }));

      expect(betreten()).toBeTrue();
      expect(authService.fetchUserInfo).not.toHaveBeenCalled();

      httpMock.expectOne(`${environment.baseUrl}/api/check-session`).flush({ isAuthenticated: true });
      expect(authService.fetchUserInfo).toHaveBeenCalledTimes(1);
      expect(authService.setUserInfo).not.toHaveBeenCalled();
    });

    it('setzt nach beendeter Sitzung den Besucher', () => {
      expect(betreten()).toBeTrue();

      httpMock.expectOne(`${environment.baseUrl}/api/check-session`).flush({ isAuthenticated: false });
      expect(authService.setUserInfo).toHaveBeenCalledWith({
        isAuthenticated: false,
        userId: null,
        userName: null,
        claims: null,
      });
    });

    for (const [wer, stand, gesetzt] of [
      ['lässt eine angemeldete Person angemeldet', { isAuthenticated: true, userId: 'u', userName: 'n', claims: {} }, 0],
      ['setzt ohne bekannten Stand den Besucher', null, 1],
    ] as const) {
      it(`${wer}, wenn die Prüfung ausfällt`, () => {
        authService.getUserInfo.and.returnValue(stand);
        betreten();

        httpMock
          .expectOne(`${environment.baseUrl}/api/check-session`)
          .flush(null, { status: 502, statusText: 'Bad Gateway' });
        expect(authService.setUserInfo).toHaveBeenCalledTimes(gesetzt);
        expect(authService.fetchUserInfo).not.toHaveBeenCalled();
      });
    }
  });
});
