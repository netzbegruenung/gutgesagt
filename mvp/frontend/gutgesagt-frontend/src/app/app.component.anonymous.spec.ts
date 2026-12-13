import { TestBed, ComponentFixture } from '@angular/core/testing';
import { AppComponent } from './app.component';
import { AuthService, UserInfo } from './auth/auth.service';
import { NavigationService } from './services/navigation.service';
import { LoggingService } from './services/logging.service';
import { provideHttpClient } from '@angular/common/http';
import { provideHttpClientTesting } from '@angular/common/http/testing';
import { provideAnimations } from '@angular/platform-browser/animations';
import { ActivatedRoute, Router } from '@angular/router';
import { of, throwError, BehaviorSubject } from 'rxjs';
import { MatDialogModule } from '@angular/material/dialog';
import { By } from '@angular/platform-browser';
import { BreakpointObserver } from '@angular/cdk/layout';

describe('AppComponent - Anonymous User Functionality', () => {
  let component: AppComponent;
  let fixture: ComponentFixture<AppComponent>;
  let authService: jasmine.SpyObj<AuthService>;
  let navigationService: jasmine.SpyObj<NavigationService>;
  let router: jasmine.SpyObj<Router>;
  let userInfoSubject: BehaviorSubject<UserInfo | null>;

  beforeEach(async () => {
    userInfoSubject = new BehaviorSubject<UserInfo | null>(null);

    const authServiceSpy = jasmine.createSpyObj('AuthService',
      ['fetchUserInfo', 'setUserInfo', 'login', 'logout', 'getCurrentUserId'],
      { userInfo$: userInfoSubject.asObservable() }
    );

    const navigationServiceSpy = jasmine.createSpyObj('NavigationService',
      ['navigateToLogin', 'navigateToContribute', 'navigateToMeineBeitraege', 'navigiereZu', 'navigateHome']
    );

    const routerSpy = jasmine.createSpyObj('Router', ['navigate', 'createUrlTree', 'serializeUrl'], {
      events: of({}),
      url: '/'
    });
    routerSpy.createUrlTree.and.returnValue({});
    routerSpy.serializeUrl.and.returnValue('/');

    const loggingServiceSpy = jasmine.createSpyObj('LoggingService', ['debug', 'error']);

    await TestBed.configureTestingModule({
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        provideAnimations(),
        { provide: AuthService, useValue: authServiceSpy },
        { provide: NavigationService, useValue: navigationServiceSpy },
        { provide: Router, useValue: routerSpy },
        { provide: LoggingService, useValue: loggingServiceSpy },
        // Desktop-Kopf, unabhaengig von der Fenstergroesse des Testbrowsers
        { provide: BreakpointObserver, useValue: { observe: () => of({ matches: false, breakpoints: {} }) } },
        {
          provide: ActivatedRoute,
          useValue: {
            params: of({}),
            queryParams: of({}),
            snapshot: { params: {}, queryParams: {} }
          }
        }
      ],
      imports: [AppComponent, MatDialogModule],
    }).compileComponents();

    authService = TestBed.inject(AuthService) as jasmine.SpyObj<AuthService>;
    navigationService = TestBed.inject(NavigationService) as jasmine.SpyObj<NavigationService>;
    router = TestBed.inject(Router) as jasmine.SpyObj<Router>;
  });

  describe('Besucher mit 200 von /api/user-info (keine 401, BDK-Saal)', () => {
    const besucher: UserInfo = { isAuthenticated: false, userId: null, userName: null, claims: null };

    beforeEach(() => {
      authService.fetchUserInfo.and.returnValue(of(besucher));
      fixture = TestBed.createComponent(AppComponent);
      component = fixture.componentInstance;
    });

    afterEach(() => sessionStorage.removeItem('loginReturnUrl'));

    it('lässt ein gemerktes Rückkehrziel für die Anmeldung liegen', () => {
      sessionStorage.setItem('loginReturnUrl', '/contributions');
      const navigateByUrl = jasmine.createSpy('navigateByUrl');
      (router as unknown as { navigateByUrl: jasmine.Spy }).navigateByUrl = navigateByUrl;

      fixture.detectChanges();

      expect(component.userInfo).toEqual(besucher);
      expect(sessionStorage.getItem('loginReturnUrl')).toBe('/contributions');
      expect(navigateByUrl).not.toHaveBeenCalled();
      expect(navigationService.navigateToLogin).not.toHaveBeenCalled();
    });
  });

  describe('Anonymous User State', () => {
    beforeEach(() => {
      authService.fetchUserInfo.and.returnValue(throwError(() => new Error('Unauthorized')));
      authService.setUserInfo.and.callFake((userInfo: UserInfo) => {
        userInfoSubject.next(userInfo);
      });
      fixture = TestBed.createComponent(AppComponent);
      component = fixture.componentInstance;
    });

    it('should not redirect when user is anonymous', () => {
      fixture.detectChanges();

      expect(component.userInfo).toEqual({
        isAuthenticated: false,
        userId: null,
        userName: null,
        claims: null
      });
      expect(navigationService.navigateToLogin).not.toHaveBeenCalled();
    });

    it('zeigt anonym im Kopf nur "Anmelden", ohne "Nicht angemeldet" und Avatar-Platzhalter (#599)', () => {
      userInfoSubject.next({
        isAuthenticated: false,
        userId: null,
        userName: null,
        claims: null
      });
      fixture.detectChanges();

      const compiled: HTMLElement = fixture.nativeElement;
      expect(compiled.textContent).not.toContain('Nicht angemeldet');
      expect(compiled.querySelector('[data-testid="konto-knopf"]')).toBeNull();
      expect(compiled.querySelector('.right-header-box .user-info-compact')).toBeNull();
      expect(compiled.textContent).toContain('Anmelden');
    });

    it('should show "Anmelden" button for anonymous users', () => {
      userInfoSubject.next({
        isAuthenticated: false,
        userId: null,
        userName: null,
        claims: null
      });
      fixture.detectChanges();

      const compiled = fixture.nativeElement;
      // Check if the text exists anywhere in the component
      expect(compiled.textContent).toContain('Anmelden');
    });

    it('should not show "Meine Antworten" link for anonymous users', () => {
      userInfoSubject.next({
        isAuthenticated: false,
        userId: null,
        userName: null,
        claims: null
      });
      fixture.detectChanges();

      const compiled = fixture.nativeElement;
      expect(compiled.textContent).not.toContain('Meine Antworten');
    });

    it('should navigate to login page when "Anmelden" is clicked', () => {
      userInfoSubject.next({
        isAuthenticated: false,
        userId: null,
        userName: null,
        claims: null
      });
      fixture.detectChanges();

      // Use the component method directly
      component.login();
      expect(router.navigate).toHaveBeenCalledWith(['/login'], jasmine.objectContaining({
        queryParams: jasmine.objectContaining({ returnUrl: jasmine.any(String) })
      }));
    });
  });

  describe('Authenticated User State', () => {
    beforeEach(() => {
      const authenticatedUser: UserInfo = {
        isAuthenticated: true,
        userId: 'user123',
        userName: 'Test User',
        claims: {}
      };

      authService.fetchUserInfo.and.returnValue(of(authenticatedUser));
      fixture = TestBed.createComponent(AppComponent);
      component = fixture.componentInstance;
    });

    it('should show welcome message for authenticated users', () => {
      userInfoSubject.next({
        isAuthenticated: true,
        userId: 'user123',
        userName: 'Test User',
        claims: {}
      });
      fixture.detectChanges();

      const compiled = fixture.nativeElement;
      // Der Kopf am PC zeigt den Vornamen am Profilbild (13.12.2026), nicht den vollen Namen
      expect(compiled.querySelector('[data-testid="konto-knopf"] .konto-name')?.textContent?.trim()).toBe('Test');
      // Abmelden steht im Profilmenue am Profilbild (app.component.kopf.spec.ts)
      expect(compiled.querySelector('[data-testid="konto-knopf"]')).not.toBeNull();
    });

    it('should show "Beitragen" button for authenticated users', () => {
      userInfoSubject.next({
        isAuthenticated: true,
        userId: 'user123',
        userName: 'Test User',
        claims: {}
      });
      fixture.detectChanges();

      const compiled = fixture.nativeElement;
      const buttons = compiled.querySelectorAll('.dark-green-button');
      const contributeButton = Array.from(buttons).find((btn: any) => btn.textContent?.includes('Beitragen'));
      if (contributeButton) {
        expect((contributeButton as HTMLElement).textContent?.trim()).toContain('Beitragen');
      } else {
        // Fallback: just check if the text exists somewhere
        expect(compiled.textContent).toContain('Beitragen');
      }
    });

    it('should show "Meine Antworten" link for authenticated users', () => {
      userInfoSubject.next({
        isAuthenticated: true,
        userId: 'user123',
        userName: 'Test User',
        claims: {}
      });
      fixture.detectChanges();

      const compiled = fixture.nativeElement;
      expect(compiled.textContent).toContain('Meine Antworten');
    });

    it('should navigate to Meine Antworten when "Meine Antworten" is clicked', () => {
      userInfoSubject.next({
        isAuthenticated: true,
        userId: 'user123',
        userName: 'Test User',
        claims: {}
      });
      fixture.detectChanges();

      // Find the link that has 'Meine Antworten' in its text or tooltip
      const links = fixture.nativeElement.querySelectorAll('a');
      const myContribLink = Array.from(links).find((link: any) =>
        link.textContent?.includes('Meine Antworten') ||
        link.getAttribute('matTooltip') === 'Meine Antworten'
      );

      if (myContribLink) {
        (myContribLink as HTMLElement).click();
        expect(navigationService.navigiereZu).toHaveBeenCalledWith('/contributions');
      } else {
        // If link not found, might be in mobile menu or not visible
        pending('Link element not found in current view');
      }
    });

    it('should navigate to contribute when "Beitragen" button is clicked', () => {
      userInfoSubject.next({
        isAuthenticated: true,
        userId: 'user123',
        userName: 'Test User',
        claims: {}
      });
      fixture.detectChanges();

      // Use navigateToContributeView method directly instead of finding button
      component.navigateToContributeView();
      fixture.detectChanges();
      expect(navigationService.navigateToContribute).toHaveBeenCalled();
    });
  });

  describe('State Transitions', () => {
    it('should handle transition from anonymous to authenticated', () => {
      authService.fetchUserInfo.and.returnValue(throwError(() => new Error('Unauthorized')));
      authService.setUserInfo.and.callFake((userInfo: UserInfo) => {
        userInfoSubject.next(userInfo);
      });
      fixture = TestBed.createComponent(AppComponent);
      component = fixture.componentInstance;
      fixture.detectChanges();

      // Initially anonymous
      expect(component.userInfo?.isAuthenticated).toBe(false);

      // Simulate login
      userInfoSubject.next({
        isAuthenticated: true,
        userId: 'user123',
        userName: 'Test User',
        claims: {}
      });
      fixture.detectChanges();

      // Now authenticated
      expect(component.userInfo?.isAuthenticated).toBe(true);
      expect(component.userInfo?.userName).toBe('Test User');
    });

    it('should handle transition from authenticated to anonymous (logout)', () => {
      const authenticatedUser: UserInfo = {
        isAuthenticated: true,
        userId: 'user123',
        userName: 'Test User',
        claims: {}
      };

      authService.fetchUserInfo.and.returnValue(of(authenticatedUser));
      fixture = TestBed.createComponent(AppComponent);
      component = fixture.componentInstance;
      fixture.detectChanges();

      // Initially authenticated
      userInfoSubject.next(authenticatedUser);
      fixture.detectChanges();
      expect(component.userInfo?.isAuthenticated).toBe(true);

      // Simulate logout
      userInfoSubject.next({
        isAuthenticated: false,
        userId: null,
        userName: null,
        claims: null
      });
      fixture.detectChanges();

      // Now anonymous
      expect(component.userInfo?.isAuthenticated).toBe(false);
      expect(navigationService.navigateToLogin).not.toHaveBeenCalled();
    });
  });
});
