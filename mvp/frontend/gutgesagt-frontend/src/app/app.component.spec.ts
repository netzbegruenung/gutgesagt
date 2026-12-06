import { TestBed } from '@angular/core/testing';
import { AppComponent } from './app.component';
import { provideHttpClient } from '@angular/common/http';
import { provideHttpClientTesting } from '@angular/common/http/testing';
import { provideAnimations } from '@angular/platform-browser/animations';
import { ActivatedRoute, Router } from '@angular/router';
import { of } from 'rxjs';
import { MatDialogModule } from '@angular/material/dialog';

describe('AppComponent', () => {
  beforeEach(async () => {
    const routerSpy = jasmine.createSpyObj('Router', ['navigate', 'createUrlTree', 'serializeUrl'], {
      events: of({}),
      url: '/'
    });
    routerSpy.createUrlTree.and.returnValue({});
    routerSpy.serializeUrl.and.returnValue('/');

    await TestBed.configureTestingModule({
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        provideAnimations(),
        { provide: Router, useValue: routerSpy },
        {
          provide: ActivatedRoute,
          useValue: {
            params: of({}),
            queryParams: of({}),
            snapshot: {
              params: {},
              queryParams: {}
            }
          }
        }
      ],
      imports: [AppComponent, MatDialogModule],
    }).compileComponents();
  });

  it('should create the app', () => {
    const fixture = TestBed.createComponent(AppComponent);
    const app = fixture.componentInstance;
    expect(app).toBeTruthy();
  });

  it(`should have the 'Gut gesagt' title`, () => {
    const fixture = TestBed.createComponent(AppComponent);
    const app = fixture.componentInstance;
    expect(app.title).toEqual('Gut gesagt');
  });

  // Kopfknopf "Anmelden" fuer Anonyme: nicht auf /login* (#645) und /einladung* (BDK 05.12.)
  it('zeigt anonym auf den Einladungsseiten keinen Anmelden-Knopf im Kopf, abseits davon schon', () => {
    const fixture = TestBed.createComponent(AppComponent);
    const app = fixture.componentInstance;
    fixture.detectChanges();
    const seite = (url: string) => {
      // Desktop-Kopf unabhaengig von der Fensterbreite des Testbrowsers
      app.isMobile = false;
      app.isTablet = false;
      (app as any).updatePageTitle(url);
      fixture.detectChanges();
      // Nur der Desktop-Kopf; den mobilen Kopf prueft mobile-header.component.spec.ts
      return fixture.nativeElement.querySelector('.right-header-box .anmelden-knopf');
    };

    expect(seite('/einladung#code')).toBeNull();
    expect(seite('/einladung/anmelden')).toBeNull();
    expect(seite('/login?returnUrl=%2Fsearch')).toBeNull();
    expect(seite('/search')).not.toBeNull();
    // Nur die Einladung selbst, nicht etwa die Verwaltung der Einladungen
    expect(seite('/einladungen')).not.toBeNull();
  });
});
