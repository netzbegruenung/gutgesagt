import { ApplicationRef, Component, ViewChild } from '@angular/core';
import { DOCUMENT } from '@angular/common';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { MatMenuModule, MatMenuTrigger } from '@angular/material/menu';
import { NoopAnimationsModule } from '@angular/platform-browser/animations';
import { provideRouter } from '@angular/router';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { BehaviorSubject } from 'rxjs';
import { UmfrageService } from '../../umfrage/umfrage.service';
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
  @ViewChild(KontoMenueComponent) konto!: KontoMenueComponent;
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

  it('ohne Link zur Umfrage kein Eintrag „Deine Meinung“', () => {
    const menue = oeffnen();
    expect(menue.querySelector('[data-testid="umfrage-eintrag"]')).toBeNull();
    expect(menue.textContent).not.toContain('Deine Meinung');
  });

  it('mit Link: „Deine Meinung“ direkt nach „Feedback“, unverändert, ohne Referrer', () => {
    const link = 'https://umfrage.example.org/r?tool=gutgesagt';
    const weggeklickt = spyOn(TestBed.inject(UmfrageService), 'weggeklickt');
    const schreiben = spyOn(localStorage, 'setItem');
    TestBed.inject(HttpTestingController)
      .match((anfrage) => anfrage.url.endsWith('/api/v1/funktionen'))
      .forEach((anfrage) => anfrage.flush({ funktionen: {}, umfrage: { link, zeile: false, runde: null } }));
    const menue = oeffnen();
    const eintraege = Array.from(menue.querySelectorAll('.profilmenue-eintrag')).map((e) => e.textContent?.trim());
    const nachFeedback = eintraege[eintraege.findIndex((e) => e === 'Feedback') + 1];
    expect(nachFeedback).toContain('Deine Meinung');
    expect(nachFeedback).toContain('2 Min.');
    const eintrag = menue.querySelector<HTMLAnchorElement>('[data-testid="umfrage-eintrag"]')!;
    expect(eintrag.getAttribute('href')).toBe(link);
    expect(eintrag.rel).toBe('noopener noreferrer');
    expect(eintrag.target).toBe('_blank');
    // Der Aufbau schreibt nichts zur Umfrage
    expect(schreiben.calls.allArgs().map(([name]) => name)).not.toContain('gutgesagt-umfrage-weggeklickt');
    eintrag.addEventListener('click', (e) => e.preventDefault());
    eintrag.click();
    expect(weggeklickt).toHaveBeenCalledTimes(1);
  });

  it('zeigt oben Name und Mail, im Abschnitt „Dein Konto“ „Konto verwalten“ vor den übrigen Einträgen', () => {
    const menue = oeffnen();
    expect(menue.querySelector('[data-testid="konto-kopf"]')?.textContent).toContain('anna@example.org');
    const eintraege = Array.from(menue.querySelectorAll('.profilmenue-eintrag')).map((e) => e.textContent?.trim());
    expect(eintraege.findIndex((e) => e?.includes('Konto verwalten'))).toBe(eintraege.findIndex((e) => e?.includes('Hilfe')) + 7);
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

  it('ordnet das Menü: Level-Zeile, Abschnitte „Gut gesagt“, „Erscheinungsbild“, „Dein Konto“, Version grau unten', () => {
    const menue = oeffnen();
    const kinder = Array.from(menue.querySelectorAll('.konto-kopf, .level-zeile, .abschnitt, .profilmenue-eintrag, .version'));
    const marken = kinder.map((e) =>
      e.classList.contains('abschnitt') ? e.textContent!.trim() : e.classList.contains('level-zeile') ? 'level' : e.classList.contains('version') ? 'version' : '',
    );

    expect(marken.filter((m) => m)).toEqual(['level', 'Gut gesagt', 'Erscheinungsbild', 'Dein Konto', 'version']);
    expect(menue.querySelector('.version')!.textContent).toMatch(/^\s*Version \S+/);
    expect(kinder[kinder.length - 1].classList).toContain('version');
    // Im Abschnitt Gut gesagt: Hilfe, Rundgänge, Feedback, Hell/Dunkel (kein Admin)
    const gutGesagt = Array.from(menue.querySelectorAll('.profilmenue-eintrag')).slice(1, 6).map((e) => e.textContent!.trim());
    expect(gutGesagt).toEqual(['Hilfe', 'Rundgänge', 'Feedback', 'Über Gut gesagt', jasmine.stringMatching(/Automatisch/)]);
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

  describe('Blatt am Handy (Maintainer 22.12.2026)', () => {
    const blatt = () => TestBed.inject(DOCUMENT).querySelector<HTMLElement>('app-konto-blatt');
    const zeilen = () => Array.from(blatt()!.querySelectorAll('.zeile')).map((z) => z.querySelector('.wort')!.textContent!.trim());
    const tippen = (f: ComponentFixture<HostComponent>, wort: string) => {
      const zeile = Array.from(blatt()!.querySelectorAll<HTMLElement>('.zeile')).find((z) => z.textContent!.includes(wort))!;
      zeile.click();
      f.detectChanges();
      TestBed.inject(ApplicationRef).tick();
    };
    function auf(): ComponentFixture<HostComponent> {
      const f = TestBed.createComponent(HostComponent);
      f.detectChanges();
      f.componentInstance.konto.blattUmschalten();
      f.detectChanges();
      TestBed.inject(ApplicationRef).tick();
      return f;
    }

    it('zeigt nur Level, „Hilfe und Feedback“ und „Einstellungen“; „Admin“ nur Admins', () => {
      auf();
      expect(zeilen().map((z) => z.replace(' ›', ''))).toEqual(['Fortschritt', 'Hilfe und Feedback', 'Einstellungen']);
      userInfo$.next({ ...userInfo$.value!, isAdmin: true });
      TestBed.inject(ApplicationRef).tick();
      expect(zeilen()[3]).toContain('Admin');
    });

    it('klappt „Einstellungen“ im selben Blatt auf, Fokus auf der ersten Zeile, und führt zurück', () => {
      const f = auf();
      tippen(f, 'Einstellungen');
      expect(zeilen()).toContain('Abmelden');
      expect(blatt()!.querySelector('[data-testid="menue-version"]')).not.toBeNull();
      expect(document.activeElement).toBe(blatt()!.querySelector('.zeile--zurueck'));
      tippen(f, 'zurück');
      expect(zeilen()).toContain('Hilfe und Feedback');
    });

    it('jeder Eintrag des Desktop-Menüs ist auch am Handy erreichbar', () => {
      userInfo$.next({ ...userInfo$.value!, isAdmin: true });
      const eintraege = Array.from(oeffnen().querySelectorAll('.profilmenue-eintrag:not(.level-zeile) > span, .profilmenue-eintrag:not(.level-zeile) .mat-mdc-menu-item-text > span'))
        .map((e) => e.textContent!.trim());
      const f = auf();
      const alle = zeilen();
      tippen(f, 'Hilfe und');
      alle.push(...zeilen());
      tippen(f, 'zurück');
      tippen(f, 'Einstellungen');
      alle.push(...zeilen(), ...Array.from(blatt()!.querySelectorAll('.farbe')).map((e) => e.textContent!.trim()));
      expect(eintraege.length).toBeGreaterThan(8);
      for (const eintrag of eintraege) {
        expect(alle.some((z) => z.startsWith(eintrag.split('open_in_new')[0]))).withContext(eintrag).toBeTrue();
      }
    });

    it('Erscheinungsbild: Automatisch, Tag oder Nacht; der Stand steht darunter', () => {
      const f = auf();
      tippen(f, 'Einstellungen');
      const farbschema = f.componentInstance.konto.farbschema;
      const wahl = Array.from(blatt()!.querySelectorAll<HTMLInputElement>('.farbe input'));
      expect(wahl.map((w) => w.value)).toEqual(['auto', 'light', 'dark']);
      wahl[2].click();
      f.detectChanges();
      expect(farbschema.dunkel()).toBeTrue();
      expect(blatt()!.querySelector('[data-testid="farbschema-wahl"] .stand')!.textContent).toBe('Immer Nacht');
      wahl[0].click();
      f.detectChanges();
      expect(farbschema.wahl()).toBe('auto');
      expect(blatt()!.querySelector('[data-testid="farbschema-wahl"] .stand')!.textContent).toContain('Wie dein Gerät');
    });

    it('zeigt die Kennung nur unten bei der Version', () => {
      const f = auf();
      tippen(f, 'Einstellungen');
      expect(blatt()!.querySelector('[data-testid="konto-zeile-kennung"]')).toBeNull();
      expect(blatt()!.querySelector('[data-testid="menue-version"]')!.textContent).toContain('Kennung');
    });

    it('ein zweiter Tipp aufs Profilbild schließt es', async () => {
      const f = auf();
      expect(f.componentInstance.konto.blattOffen()).toBeTrue();
      f.componentInstance.konto.blattUmschalten();
      await f.whenStable();
      expect(f.componentInstance.konto.blattOffen()).toBeFalse();
    });
  });
});
