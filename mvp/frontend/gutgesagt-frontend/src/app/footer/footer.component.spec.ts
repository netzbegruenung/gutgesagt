import { ComponentFixture, TestBed } from '@angular/core/testing';
import { FooterComponent, buildKennung, buildWerteAusSeite } from './footer.component';
import { MatDialog, MatDialogModule } from '@angular/material/dialog';
import { ActivatedRoute, provideRouter } from '@angular/router';
import { signal } from '@angular/core';
import { FunktionenService } from '../services/funktionen.service';
import { AuthService, UserInfo } from '../auth/auth.service';
import { LEGAL_ENTITY } from '../shared/legal-entity';
import { ORGANISATION, beitrittLink } from '../shared/organisation';
import { BehaviorSubject, of } from 'rxjs';

const BESUCHER: UserInfo = { isAuthenticated: false, userId: null, userName: null, claims: null };
const ANGEMELDET: UserInfo = { isAuthenticated: true, userId: 'u1', userName: 'Kim', claims: null };

function authMit(info: UserInfo) {
  return { provide: AuthService, useValue: { userInfo$: new BehaviorSubject<UserInfo | null>(info) } };
}

/** Sichtbarer Text mit einfachen Leerzeichen, ohne die Zusätze nur für Screenreader. */
function sichtbar(element: Element): string {
  const kopie = element.cloneNode(true) as Element;
  kopie.querySelectorAll('.visually-hidden, .traeger-vorsatz').forEach((teil) => teil.remove());
  return kopie.textContent!.replace(/\s+/g, ' ').trim();
}

/** Zweizeilig auf jeder Breite (v1.9.0, 20.12.2026); die Version steht im Profilmenü. */
describe('FooterComponent', () => {
  let component: FooterComponent;
  let fixture: ComponentFixture<FooterComponent>;

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [FooterComponent, MatDialogModule],
      providers: [
        provideRouter([]),
        authMit(ANGEMELDET),
        {
          provide: ActivatedRoute,
          useValue: { params: of({}), queryParams: of({}), snapshot: { params: {}, queryParams: {} } },
        },
      ],
    }).compileComponents();

    fixture = TestBed.createComponent(FooterComponent);
    component = fixture.componentInstance;
    fixture.detectChanges();
  });

  it('should create', () => {
    expect(component).toBeTruthy();
  });

  it('hat genau zwei Zeilen: erst der Träger, dann Impressum · Datenschutz · Nutzungsbedingungen · Kontakt', () => {
    const zeilen = Array.from(fixture.nativeElement.querySelectorAll('.footer > *')) as HTMLElement[];

    expect(zeilen.length).toBe(2);
    expect(zeilen[0].classList).toContain('traeger');
    expect(sichtbar(zeilen[0])).toMatch(/^Netzbegrünung e\.V\.( · 💚 Mitglied werden)?$/);
    const links = Array.from(zeilen[1].querySelectorAll('a')).map((l) => l.textContent!.trim());
    expect(links).toEqual(['Impressum', 'Datenschutz', 'Nutzungsbedingungen', 'Kontakt']);
  });

  it('trägt keine Version mehr und keinen Entwickler; sie stehen im Profilmenü bzw. auf der Über-Seite', () => {
    expect(fixture.nativeElement.querySelector('.build-kennung, .kennung-schmal')).toBeNull();
    expect(fixture.nativeElement.textContent).not.toMatch(/v\d+\.\d+|main · /);
    expect(fixture.nativeElement.textContent).not.toContain('Sebastian Banach');
  });

  it('nennt dem Screenreader „Ein Projekt von“, zeigt es nicht', () => {
    expect(fixture.nativeElement.querySelector('.traeger .traeger-vorsatz').textContent).toBe('Ein Projekt von ');
  });

  it('zeigt Angemeldeten keine Hilfe: Sie steht im Profilmenü', () => {
    expect(fixture.nativeElement.querySelector('.help-button')).toBeNull();
  });
});

describe('FooterComponent - Besucher', () => {
  let fixture: ComponentFixture<FooterComponent>;
  const dialog = jasmine.createSpyObj('MatDialog', ['open']);

  beforeEach(async () => {
    dialog.open.calls.reset();
    await TestBed.configureTestingModule({
      imports: [FooterComponent],
      providers: [provideRouter([]), authMit(BESUCHER), { provide: MatDialog, useValue: dialog }],
    }).compileComponents();
    fixture = TestBed.createComponent(FooterComponent);
    fixture.detectChanges();
  });

  // Ohne Konto gibt es kein Profilmenü; die Hilfe steht deshalb hier, als echter Knopf
  it('zeigt die Hilfe als Knopf in der zweiten Zeile und öffnet sie', () => {
    const hilfe = fixture.nativeElement.querySelector('.footer-links > .help-button') as HTMLElement;

    expect(hilfe.tagName).toBe('BUTTON');
    hilfe.click();
    expect(dialog.open).toHaveBeenCalledTimes(1);
  });
});

/** „Kontakt“ im Fuß (Meldeweg, Basisfunktion seit dem Schalter-Umbau 27.11., Name seit dem Rundgang 28.11.). */
describe('FooterComponent - Meldeweg', () => {
  let fixture: ComponentFixture<FooterComponent>;

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [FooterComponent, MatDialogModule],
      providers: [
        provideRouter([]),
        authMit(ANGEMELDET),
        // Alle Schalter aus: der Meldeweg steht trotzdem
        { provide: FunktionenService, useValue: { an: () => signal(false) } },
      ],
    }).compileComponents();
    fixture = TestBed.createComponent(FooterComponent);
    fixture.detectChanges();
  });

  function linkTexte(): string[] {
    return Array.from(fixture.nativeElement.querySelectorAll('.footer-links > a, .footer-links > button') as NodeListOf<HTMLElement>)
      .map((l) => l.textContent!.trim());
  }

  it('ohne Schalter: „Kontakt“ in der Linkzeile, führt zum Meldeabschnitt im Impressum', () => {
    expect(linkTexte()).toContain('Kontakt');
    const link = fixture.nativeElement.querySelector('.footer-links > .melden-link') as HTMLAnchorElement;
    expect(link.getAttribute('href')).toBe('/impressum#melden');
  });

  it('ohne den Absatz zum Melden (Rundgang 28.11.): nur Links und Trägerzeile, keine Mailadresse', () => {
    expect(fixture.nativeElement.querySelector('.meldeweg')).toBeNull();
    expect(fixture.nativeElement.querySelector('a[href^="mailto:"]')).toBeNull();
    expect(fixture.nativeElement.textContent).not.toContain('Fällt dir ein Beitrag auf');
    expect(fixture.nativeElement.textContent).not.toContain(LEGAL_ENTITY.KONTAKT_MAIL);
  });
});

describe('buildKennung', () => {
  it('kuerzt den Commit auf sieben Zeichen', () => {
    expect(buildKennung('1.1.0', '3523b55f0e1d2c3b4a5968778695a4b3c2d1e0f9')).toBe('v1.1.0 · 3523b55');
  });

  it('sagt dev ohne Commit oder mit unersetztem Platzhalter', () => {
    expect(buildKennung('1.1.0', undefined)).toBe('v1.1.0 · dev');
    expect(buildKennung('1.1.0', '')).toBe('v1.1.0 · dev');
    expect(buildKennung('1.1.0', '${GIT_SHA}')).toBe('v1.1.0 · dev');
  });

  // #327: Beim Release-Build kommt die Version aus dem Git-Tag, package.json muss nicht mit.
  it('nimmt die Version aus dem Git-Tag, wenn der Build sie mitgibt', () => {
    expect(buildKennung('0.8.0', '3523b55f0e1d', 'v0.9.0')).toBe('v0.9.0 · 3523b55');
    expect(buildKennung('0.8.0', '3523b55f0e1d', '0.9.0')).toBe('v0.9.0 · 3523b55');
  });

  // Entscheidung @BanSe 03.11. (#542): Builds auf main zeigen "main" statt einer Version.
  it('zeigt main ohne v fuer Builds auf main', () => {
    expect(buildKennung('0.8.0', '3523b55f0e1d', 'main')).toBe('main · 3523b55');
  });

  it('nimmt package.json ohne Tag-Version oder mit unersetztem Platzhalter', () => {
    expect(buildKennung('0.8.0', '3523b55', undefined)).toBe('v0.8.0 · 3523b55');
    expect(buildKennung('0.8.0', '3523b55', '')).toBe('v0.8.0 · 3523b55');
    expect(buildKennung('0.8.0', '3523b55', '${APP_VERSION}')).toBe('v0.8.0 · 3523b55');
  });
});

describe('buildWerteAusSeite', () => {
  function seite(kopf: string): Document {
    return new DOMParser().parseFromString(`<html><head>${kopf}</head><body></body></html>`, 'text/html');
  }

  it('liest Commit und Version aus den meta-Tags, die replace-env.sh fuellt', () => {
    const werte = buildWerteAusSeite(seite(
      '<meta name="gutgesagt-commit" content="b511305abc"><meta name="gutgesagt-version" content="main">'));

    expect(werte).toEqual({ gitSha: 'b511305abc', appVersion: 'main' });
    expect(buildKennung('0.8.5', werte.gitSha, werte.appVersion)).toBe('main · b511305');
  });

  it('faellt ohne meta-Tags auf dev und package.json zurueck', () => {
    const werte = buildWerteAusSeite(seite(''));

    expect(werte).toEqual({ gitSha: undefined, appVersion: undefined });
    expect(buildKennung('0.8.5', werte.gitSha, werte.appVersion)).toBe('v0.8.5 · dev');
  });

  it('faellt mit unersetzten Platzhaltern (ng serve) auf dev und package.json zurueck', () => {
    const werte = buildWerteAusSeite(seite(
      '<meta name="gutgesagt-commit" content="${GIT_SHA}"><meta name="gutgesagt-version" content="${APP_VERSION}">'));

    expect(buildKennung('0.8.5', werte.gitSha, werte.appVersion)).toBe('v0.8.5 · dev');
  });

  it('nimmt package.json bei leerer Version aus replace-env.sh', () => {
    const werte = buildWerteAusSeite(seite(
      '<meta name="gutgesagt-commit" content="b511305"><meta name="gutgesagt-version" content="">'));

    expect(buildKennung('0.8.5', werte.gitSha, werte.appVersion)).toBe('v0.8.5 · b511305');
  });
});

/** „Mitglied werden“ in der Trägerzeile (Sebastian 12.12.), nur mit Beitrittsadresse. */
describe('FooterComponent - Mitglied werden', () => {
  let fixture: ComponentFixture<FooterComponent>;

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [FooterComponent, MatDialogModule],
      providers: [provideRouter([]), authMit(ANGEMELDET)],
    }).compileComponents();
    fixture = TestBed.createComponent(FooterComponent);
  });

  it('zeigt ohne Beitrittsadresse keinen Link', () => {
    fixture.componentInstance.mitgliedWerdenLink = beitrittLink('');
    fixture.detectChanges();

    expect(fixture.nativeElement.querySelector('.mitglied-link')).toBeNull();
    expect(fixture.nativeElement.querySelector('.traeger').textContent).not.toContain('Mitglied');
  });

  it('zeigt mit Beitrittsadresse den Link mit Quelle in neuem Tab hinter dem Träger', () => {
    fixture.componentInstance.mitgliedWerdenLink = beitrittLink('https://example.org/beitritt');
    fixture.detectChanges();

    const traeger: HTMLElement = fixture.nativeElement.querySelector('.footer .traeger');
    const link = traeger.querySelector('.mitglied-link') as HTMLAnchorElement;

    expect(link.getAttribute('href')).toBe('https://example.org/beitritt?quelle=gutgesagt');
    expect(link.getAttribute('target')).toBe('_blank');
    expect(link.getAttribute('rel')).toBe('noopener');
    expect(link.textContent!.trim()).toBe('💚 Mitglied werden (öffnet in neuem Tab)');
    expect(link.querySelector('.visually-hidden')!.textContent).toBe(' (öffnet in neuem Tab)');
    expect(sichtbar(traeger)).toBe('Netzbegrünung e.V. · 💚 Mitglied werden');
    // Herz und Punkt sind Schmuck: vorgelesen wird nur „Mitglied werden“
    for (const schmuck of Array.from(traeger.querySelectorAll('.mitglied-werden [aria-hidden="true"]'))) {
      expect(['·', '💚']).toContain(schmuck.textContent!.trim());
    }
  });
});

/** Mit der echten Konfiguration (Sebastian 12.12.): der Link führt zum Mitgliedsantrag. */
describe('FooterComponent - Mitglied werden mit Konfiguration', () => {
  it('zeigt den Mitgliedsantrag mit Quelle', async () => {
    await TestBed.configureTestingModule({
      imports: [FooterComponent, MatDialogModule],
      providers: [provideRouter([]), authMit(ANGEMELDET)],
    }).compileComponents();
    const fixture = TestBed.createComponent(FooterComponent);
    fixture.detectChanges();

    const link = fixture.nativeElement.querySelector('.traeger .mitglied-link') as HTMLAnchorElement;
    expect(link.getAttribute('href')).toBe(`${ORGANISATION.mitgliedsantragUrl}?quelle=gutgesagt`);
  });
});
