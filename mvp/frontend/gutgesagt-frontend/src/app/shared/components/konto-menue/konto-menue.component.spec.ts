import { Component, ViewChild } from '@angular/core';
import { DOCUMENT } from '@angular/common';
import { TestBed } from '@angular/core/testing';
import { MatMenuModule, MatMenuTrigger } from '@angular/material/menu';
import { NoopAnimationsModule } from '@angular/platform-browser/animations';
import { provideRouter } from '@angular/router';
import { BehaviorSubject } from 'rxjs';
import { AuthService, UserInfo } from '../../../auth/auth.service';
import { ANMELDEDIENST_META } from '../../../auth/konto-angaben';
import { KontoMenueComponent } from './konto-menue.component';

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
  let meta: HTMLMetaElement;

  beforeEach(() => {
    userInfo$ = new BehaviorSubject<UserInfo | null>({
      isAuthenticated: true,
      userId: '0f8e3c52-5a7b-4d1e-9c2a-123456789abc',
      userName: 'Anna Beispiel',
      claims: { email: 'anna@example.org' },
    });
    TestBed.configureTestingModule({
      imports: [HostComponent, NoopAnimationsModule],
      providers: [provideRouter([]), { provide: AuthService, useValue: { userInfo$, logout: () => undefined } }],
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

  it('zeigt oben Name und Mail, darunter „Konto verwalten“ vor den übrigen Einträgen', () => {
    const menue = oeffnen();
    expect(menue.querySelector('[data-testid="konto-kopf"]')?.textContent).toContain('anna@example.org');
    const eintraege = Array.from(menue.querySelectorAll('.profilmenue-eintrag')).map((e) => e.textContent?.trim());
    expect(eintraege[0]).toContain('Konto verwalten');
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
});
