import { Component, ViewChild } from '@angular/core';
import { DOCUMENT } from '@angular/common';
import { TestBed } from '@angular/core/testing';
import { MatMenuModule, MatMenuTrigger } from '@angular/material/menu';
import { NoopAnimationsModule } from '@angular/platform-browser/animations';
import { provideRouter } from '@angular/router';
import { provideHttpClient } from '@angular/common/http';
import { provideHttpClientTesting } from '@angular/common/http/testing';
import { BehaviorSubject } from 'rxjs';
import { AuthService, UserInfo } from '../../../auth/auth.service';
import { ANMELDEDIENST_META } from '../../../auth/konto-angaben';
import { KontoMenueComponent, gesehenMerkerLoeschen } from './konto-menue.component';
import { Subject } from 'rxjs';
import { UsageTrackingService } from '../../../services/usage-tracking.service';
import { FortschrittStandService } from '../../../fortschritt/fortschritt-navigation';

@Component({
  standalone: true,
  imports: [KontoMenueComponent, MatMenuModule],
  template: `<app-konto-menue #konto></app-konto-menue><button [matMenuTriggerFor]="konto.menue">Konto</button>`,
})
class HostComponent {
  @ViewChild(MatMenuTrigger) trigger!: MatMenuTrigger;
}

/** Oben im Profilmenü: mit welchem Konto man angemeldet ist, dazu „Konto verwalten“ (13.12.2026). */
describe('KontoMenueComponent', () => {
  let userInfo$: BehaviorSubject<UserInfo | null>;
  let level$: BehaviorSubject<{ level: number; punkte: number; spanne: number } | null>;
  let punkte$: BehaviorSubject<number | null>;
  let neu$: BehaviorSubject<boolean>;
  let meta: HTMLMetaElement;

  beforeEach(() => {
    level$ = new BehaviorSubject<{ level: number; punkte: number; spanne: number } | null>(null);
    punkte$ = new BehaviorSubject<number | null>(null);
    neu$ = new BehaviorSubject<boolean>(false);
    userInfo$ = new BehaviorSubject<UserInfo | null>({
      isAuthenticated: true,
      userId: '0f8e3c52-5a7b-4d1e-9c2a-123456789abc',
      userName: 'Anna Beispiel',
      claims: { email: 'anna@example.org' },
    });
    TestBed.configureTestingModule({
      imports: [HostComponent, NoopAnimationsModule],
      providers: [
        provideRouter([]),
        provideHttpClient(),
        provideHttpClientTesting(),
        { provide: AuthService, useValue: { userInfo$, logout: () => undefined } },
        { provide: FortschrittStandService, useValue: { level$: level$, punkte$: punkte$, neuerMeilenstein$: neu$ } },
      ],
    });
    meta = TestBed.inject(DOCUMENT).createElement('meta');
    meta.name = ANMELDEDIENST_META;
    meta.content = 'https://anmeldung.example.org/realms/gutgesagt';
    TestBed.inject(DOCUMENT).head.appendChild(meta);
  });

  afterEach(() => meta.remove());

  function oeffnen(): HTMLElement {
    const f = TestBed.createComponent(HostComponent);
    f.detectChanges();
    f.componentInstance.trigger.openMenu();
    f.detectChanges();
    return TestBed.inject(DOCUMENT).querySelector('.konto-menue') as HTMLElement;
  }

  it('zeigt oben Name und Mail, im Abschnitt „Dein Konto“ „Konto verwalten“ vor den übrigen Einträgen', () => {
    const menue = oeffnen();
    expect(menue.querySelector('[data-testid="konto-kopf"]')?.textContent).toContain('anna@example.org');
    const eintraege = Array.from(menue.querySelectorAll('.profilmenue-eintrag')).map((e) => e.textContent?.trim());
    expect(eintraege.findIndex((e) => e?.includes('Konto verwalten'))).toBe(eintraege.findIndex((e) => e?.includes('Hilfe')) + 5);
    expect(eintraege[eintraege.length - 1]).toContain('Abmelden');
    const link = menue.querySelector<HTMLAnchorElement>('[data-testid="konto-verwalten-eintrag"]')!;
    expect(link.href).toBe('https://anmeldung.example.org/realms/gutgesagt/account');
  });

  it('beschreibt das Menü mit dem Kopf, weil Pfeiltasten ihn überspringen', () => {
    const menue = oeffnen();
    const kopf = menue.querySelector<HTMLElement>('[data-testid="konto-kopf"]')!;
    expect(menue.getAttribute('aria-describedby')).toBe(kopf.id);
  });

  it('ohne Adresse des Anmeldedienstes: Kopf ja, „Konto verwalten“ nein', () => {
    meta.content = '';
    const menue = oeffnen();
    expect(menue.querySelector('[data-testid="konto-kopf"]')).not.toBeNull();
    expect(menue.querySelector('[data-testid="konto-verwalten-eintrag"]')).toBeNull();
  });

  it('Direktanmeldung: Zeile ja, „Konto verwalten“ nein', () => {
    userInfo$.next({ ...userInfo$.value!, claims: { auth_method: 'managed', email: 'anna@example.org' } });
    const menue = oeffnen();
    expect(menue.querySelector('[data-testid="konto-kopf"]')).not.toBeNull();
    expect(menue.querySelector('[data-testid="konto-verwalten-eintrag"]')).toBeNull();
  });

  it('ordnet das Menü: Level-Zeile, Abschnitt „Gut gesagt“, Abschnitt „Dein Konto“, Version grau unten', () => {
    const menue = oeffnen();
    const kinder = Array.from(menue.querySelectorAll('.konto-kopf, .level-zeile, .abschnitt, .profilmenue-eintrag, .version'));
    const marken = kinder.map((e) =>
      e.classList.contains('abschnitt') ? e.textContent!.trim() : e.classList.contains('level-zeile') ? 'level' : e.classList.contains('version') ? 'version' : '',
    );

    expect(marken.filter((m) => m)).toEqual(['level', 'Gut gesagt', 'Dein Konto', 'version']);
    expect(menue.querySelector('.version')!.textContent).toMatch(/^\s*Version \S+/);
    expect(kinder[kinder.length - 1].classList).toContain('version');
    // Im Abschnitt Gut gesagt: Hier fehlt eine Antwort, Hilfe, Rundgänge, Feedback, Hell/Dunkel (kein Admin)
    const gutGesagt = Array.from(menue.querySelectorAll('.profilmenue-eintrag')).slice(1, 7).map((e) => e.textContent!.trim());
    expect(gutGesagt).toEqual(['Hier fehlt eine Antwort', 'Hilfe', 'Rundgänge', 'Feedback', 'Über Gut gesagt', jasmine.stringMatching(/anzeigen/)]);
    expect(menue.querySelector('[data-testid="admin-eintrag"]')).toBeNull();
  });

  it('nennt oben Level und Punkte und führt zu Fortschritt; ohne Level schlicht „Fortschritt“', () => {
    level$.next({ level: 4, punkte: 13, spanne: 40 });
    punkte$.next(163);
    const menue = oeffnen();
    const zeile = menue.querySelector<HTMLAnchorElement>('[data-testid="level-zeile"]')!;

    expect(zeile.textContent).toContain('Level 4 · 163 Punkte');
    expect(zeile.getAttribute('href')).toBe('/fortschritt');
  });

  it('zeigt ohne Level „Fortschritt“', () => {
    const menue = oeffnen();

    expect(menue.querySelector('[data-testid="level-zeile"]')!.textContent).toContain('Fortschritt');
  });

  it('zeigt den Admin-Eintrag nur Admins', () => {
    userInfo$.next({ ...userInfo$.value!, isAdmin: true });
    const menue = oeffnen();

    expect(menue.querySelector('[data-testid="admin-eintrag"]')).not.toBeNull();
  });

  it('„Mein Konto wie neu ansehen“: Server zuerst, dann nur die Gesehen-Merker im Browser löschen', () => {
    userInfo$.next({ ...userInfo$.value!, isAdmin: true });
    localStorage.setItem('gutgesagt-willkommen-gesehen', '1');
    localStorage.setItem('gutgesagt-rundgang-fangkorb-gesehen', '1');
    localStorage.setItem('gutgesagt-letzter-besuch-1a2b', '5');
    localStorage.setItem('gutgesagt-farbschema', 'dunkel');
    localStorage.setItem('gutgesagt-profilbild', 'x');
    const usage = TestBed.inject(UsageTrackingService);
    const antwort = new Subject<void>();
    spyOn(usage, 'gesehenZuruecksetzen').and.returnValue(antwort);
    const menue = oeffnen();

    menue.querySelector<HTMLButtonElement>('[data-testid="wie-neu-eintrag"]')!.click();
    expect(localStorage.getItem('gutgesagt-willkommen-gesehen')).toBe('1'); // Server hat noch nicht geantwortet

    gesehenMerkerLoeschen(localStorage);
    expect(localStorage.getItem('gutgesagt-willkommen-gesehen')).toBeNull();
    expect(localStorage.getItem('gutgesagt-rundgang-fangkorb-gesehen')).toBeNull();
    expect(localStorage.getItem('gutgesagt-letzter-besuch-1a2b')).toBeNull();
    expect(localStorage.getItem('gutgesagt-farbschema')).toBe('dunkel');
    expect(localStorage.getItem('gutgesagt-profilbild')).toBe('x');
    localStorage.removeItem('gutgesagt-farbschema');
    localStorage.removeItem('gutgesagt-profilbild');
  });

  it('zeigt „Mein Konto wie neu ansehen“ nur Admins', () => {
    expect(oeffnen().querySelector('[data-testid="wie-neu-eintrag"]')).toBeNull();
  });

  it('hebt die Level-Zeile hervor, wenn ein neuer Meilenstein wartet', () => {
    neu$.next(true);
    const menue = oeffnen();

    expect(menue.querySelector('[data-testid="level-zeile"]')!.classList).toContain('level-neu');
  });

  it('führt „Über Gut gesagt“ im Abschnitt Gut gesagt', () => {
    const menue = oeffnen();

    expect(menue.querySelector('[data-testid="ueber-eintrag"]')!.textContent).toContain('Über Gut gesagt');
  });
});
