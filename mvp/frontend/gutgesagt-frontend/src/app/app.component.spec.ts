import { SeitenTitelService } from './shared/services/seiten-titel.service';
import { TestBed } from '@angular/core/testing';
import { AppComponent } from './app.component';
import { provideHttpClient } from '@angular/common/http';
import { provideHttpClientTesting } from '@angular/common/http/testing';
import { provideAnimations } from '@angular/platform-browser/animations';
import { ActivatedRoute, Router } from '@angular/router';
import { Title } from '@angular/platform-browser';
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

  it('bindet die Zeile zur Nutzerumfrage ein, mit leerem Status-Behälter, ohne etwas zu speichern', () => {
    const schreiben = spyOn(localStorage, 'setItem');
    const fixture = TestBed.createComponent(AppComponent);
    fixture.detectChanges();
    const status = fixture.nativeElement.querySelector('app-umfrage-zeile [role="status"]');
    expect(status).not.toBeNull();
    expect(status.textContent.trim()).toBe('');
    expect(schreiben.calls.allArgs().map(([name]) => name)).not.toContain('gutgesagt-umfrage-weggeklickt');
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

  // WCAG 2.4.2: Tabs, Verlauf und Screenreader unterscheiden die Seiten
  it('nennt im Tab die Seite, auf dem Start den Namen mit Claim, nie den Suchtext', () => {
    const titel = TestBed.inject(Title);
    const vorher = titel.getTitle();
    const app = TestBed.createComponent(AppComponent).componentInstance;
    const tab = (url: string) => {
      (app as any).updatePageTitle(url);
      return titel.getTitle();
    };

    expect(tab('/search')).toBe('Gut gesagt – Nie wieder sprachlos');
    expect(tab('/result?searchQuery=Tempolimit')).toBe('Suchergebnisse – Gut gesagt');
    expect(tab('/beitrag/123')).toBe('Antwort – Gut gesagt');
    // Hintergrundinfos und Bilder sind keine Antworten: Der Titel kommt mit dem Inhalt nach
    TestBed.inject(SeitenTitelService).titel.set('Beitrag');
    TestBed.tick();
    expect(titel.getTitle()).toBe('Beitrag – Gut gesagt');
    TestBed.inject(SeitenTitelService).titel.set(null);
    expect(tab('/anregungen')).toBe('Anregungen – Gut gesagt');
    titel.setTitle(vorher);
  });
});
