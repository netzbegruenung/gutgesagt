import { DOCUMENT } from '@angular/common';
import { TestBed } from '@angular/core/testing';
import { BehaviorSubject } from 'rxjs';
import { AuthService, UserInfo } from '../auth/auth.service';
import { ANMELDEDIENST_META } from '../auth/konto-angaben';
import { KontoAnzeigeComponent } from './konto-anzeige.component';

/** „Angemeldet als …“ und „Konto verwalten“ auf den Datenschutz-Einstellungen (13.12.2026). */
describe('KontoAnzeigeComponent', () => {
  let userInfo$: BehaviorSubject<UserInfo | null>;
  let meta: HTMLMetaElement;

  const anna: UserInfo = {
    isAuthenticated: true,
    userId: '0f8e3c52-5a7b-4d1e-9c2a-123456789abc',
    userName: 'Anna Beispiel',
    claims: { 'http://schemas.xmlsoap.org/ws/2005/05/identity/claims/emailaddress': 'anna@example.org' },
  };

  beforeEach(() => {
    userInfo$ = new BehaviorSubject<UserInfo | null>(anna);
    TestBed.configureTestingModule({
      imports: [KontoAnzeigeComponent],
      providers: [{ provide: AuthService, useValue: { userInfo$ } }],
    });
    meta = TestBed.inject(DOCUMENT).createElement('meta');
    meta.name = ANMELDEDIENST_META;
    meta.content = 'https://anmeldung.example.org/realms/gutgesagt';
    TestBed.inject(DOCUMENT).head.appendChild(meta);
  });

  afterEach(() => meta.remove());

  function erzeugen(): HTMLElement {
    const f = TestBed.createComponent(KontoAnzeigeComponent);
    f.detectChanges();
    return f.nativeElement;
  }

  it('zeigt Name, Mail mit vollem Wert im Tooltip und die Kennung', () => {
    const el = erzeugen();
    expect(el.querySelector('[data-testid="konto-zeile"]')?.textContent).toContain('Angemeldet als');
    expect(el.textContent).toContain('Anna Beispiel');
    const mail = el.querySelector<HTMLElement>('[data-testid="konto-zeile-mail"]')!;
    expect(mail.textContent).toBe('anna@example.org');
    expect(mail.title).toBe('anna@example.org');
    const kennung = el.querySelector<HTMLElement>('[data-testid="konto-zeile-kennung"]')!;
    expect(kennung.textContent).toMatch(/Kennung [0-9a-f]{8}/);
    expect(kennung.title).toContain(anna.userId!);
  });

  it('ohne Claim des Identity Providers kein Anmeldeweg', () => {
    expect(erzeugen().querySelector('[data-testid="konto-zeile-anmeldeweg"]')).toBeNull();
  });

  it('mit Claim identity_provider: „über die Netzbegrünung“ vor der Kennung', () => {
    userInfo$.next({ ...anna, claims: { ...anna.claims, identity_provider: 'netzbegruenung' } });
    const weg = erzeugen().querySelector('[data-testid="konto-zeile-anmeldeweg"]');
    expect(weg?.textContent).toBe('über die Netzbegrünung');
    // Für Screenreader steht zwischen Anmeldeweg und Kennung ein Komma statt des Punkts
    expect(weg?.parentElement?.textContent).toContain('Netzbegrünung · , Kennung');
  });

  it('trennt Name und Mail auch für Screenreader', () => {
    const zeile = erzeugen().querySelector<HTMLElement>('[data-testid="konto-zeile"]')!;
    const versteckt = zeile.querySelector('.cdk-visually-hidden');
    expect(versteckt?.textContent).toBe(', ');
  });

  it('verlinkt die Kontoverwaltung in neuem Fenster', () => {
    const link = erzeugen().querySelector<HTMLAnchorElement>('[data-testid="konto-verwalten"]')!;
    expect(link.href).toBe('https://anmeldung.example.org/realms/gutgesagt/account');
    expect(link.target).toBe('_blank');
    expect(link.rel).toContain('noopener');
  });

  it('ohne Adresse des Anmeldedienstes kein Link, die Zeile bleibt', () => {
    meta.content = '';
    const el = erzeugen();
    expect(el.querySelector('[data-testid="konto-verwalten"]')).toBeNull();
    expect(el.querySelector('[data-testid="konto-zeile"]')).not.toBeNull();
  });

  it('nicht angemeldet: nichts', () => {
    userInfo$.next({ isAuthenticated: false, userId: null, userName: null, claims: null });
    expect(erzeugen().querySelector('[data-testid="konto-anzeige"]')).toBeNull();
  });
});
