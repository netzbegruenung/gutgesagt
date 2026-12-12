import { ComponentFixture, TestBed } from '@angular/core/testing';
import { FooterComponent, buildKennung, buildWerteAusSeite } from './footer.component';
import { MatDialogModule } from '@angular/material/dialog';
import { ActivatedRoute, provideRouter } from '@angular/router';
import { signal } from '@angular/core';
import { FunktionenService } from '../services/funktionen.service';
import { LEGAL_ENTITY } from '../shared/legal-entity';
import { ORGANISATION, beitrittLink } from '../shared/organisation';
import { of } from 'rxjs';
import paket from '../../../package.json';

describe('FooterComponent', () => {
  let component: FooterComponent;
  let fixture: ComponentFixture<FooterComponent>;

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [
        FooterComponent,
        MatDialogModule
      ],
      providers: [
        {
          provide: ActivatedRoute,
          useValue: {
            params: of({}),
            queryParams: of({}),
            snapshot: { params: {}, queryParams: {} }
          }
        }
      ]
    })
    .compileComponents();

    fixture = TestBed.createComponent(FooterComponent);
    component = fixture.componentInstance;
    fixture.detectChanges();
  });

  it('should create', () => {
    expect(component).toBeTruthy();
  });

  it('nennt Anbieter vor Entwickler, wie das Menue', () => {
    // Ohne Beitrittsadresse, damit der Satz nicht davon abhaengt, ob sie gesetzt ist
    component.mitgliedWerdenLink = null;
    fixture.detectChanges();
    const satz = Array.from(fixture.nativeElement.querySelectorAll('.footer .traeger') as NodeListOf<HTMLElement>)
      .map((span) => span.textContent!.replace(/\s+/g, ' ').trim())
      .find((text) => text.startsWith('Ein Projekt'));

    expect(satz).toBe('Ein Projekt von Netzbegrünung e.V., entwickelt von Sebastian Banach');
  });

  // Design-Audit C2 (#512): Ein "|" hing am Zeilenende, "Nutzungsbedingungen" stand
  // allein in der zweiten Zeile. Jetzt Links oben, Traegerzeile darunter, ohne Striche.
  it('ordnet die Links vor der Traegerzeile, ohne Trennstriche', () => {
    const footer: HTMLElement = fixture.nativeElement.querySelector('.footer');
    const links = Array.from(footer.querySelectorAll('.footer-links > a, .footer-links > button')) as HTMLElement[];

    expect(footer.textContent).not.toContain('|');
    expect(links.map((l) => l.textContent!.trim())).toEqual([
      'Hilfe',
      'Über Gut gesagt',
      'Impressum',
      'Datenschutz',
      'Nutzungsbedingungen',
      'Kontakt',
    ]);
    expect(footer.lastElementChild!.classList).toContain('traeger');
  });

  // Sebastian 10.12. („Fußzeile ist viel zu hoch“): am Handy zwei feste Zeilen zu je drei
  // Links, getrennt mit „·“ nur aus dem CSS. Der Umbruch steht nach „Impressum“, damit kein
  // Punkt am Zeilenende haengt (#512); er wird nicht vorgelesen.
  it('bricht am Handy fest nach drei Links um, Trennpunkte nur aus dem CSS', () => {
    const nav: HTMLElement = fixture.nativeElement.querySelector('.footer-links');
    const kinder = Array.from(nav.children) as HTMLElement[];
    const umbruch = nav.querySelector('.umbruch') as HTMLElement;

    expect(kinder.indexOf(umbruch)).toBe(3);
    expect(umbruch.getAttribute('aria-hidden')).toBe('true');
    expect(umbruch.textContent).toBe('');
    expect(nav.textContent).not.toContain('·');
  });

  it('oeffnet die Hilfe ueber einen echten Knopf', () => {
    const hilfe = fixture.nativeElement.querySelector('.help-button') as HTMLElement;
    const oeffnen = spyOn(component, 'openHelpDialog');

    expect(hilfe.tagName).toBe('BUTTON');
    hilfe.click();
    expect(oeffnen).toHaveBeenCalled();
  });

  it('zeigt Version aus package.json und Commit', () => {
    const kennung: HTMLElement = fixture.nativeElement.querySelector('.build-kennung');

    expect(kennung.textContent!.trim()).toMatch(new RegExp(`^v${paket.version.replace(/\./g, '\\.')} · \\S+$`));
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

  it('ohne Schalter: „Kontakt“ als letzter Link in der Linkzeile, führt zum Meldeabschnitt im Impressum', () => {
    expect(linkTexte().at(-1)).toBe('Kontakt');
    const link = fixture.nativeElement.querySelector('.footer-links > .melden-link') as HTMLAnchorElement;
    expect(link.getAttribute('href')).toBe('/impressum#melden');
  });

  it('ohne den Absatz zum Melden (Rundgang 28.11.): nur Links und Trägerzeile, keine Mailadresse', () => {
    expect(fixture.nativeElement.querySelector('.meldeweg')).toBeNull();
    expect(fixture.nativeElement.querySelector('a[href^="mailto:"]')).toBeNull();
    expect(fixture.nativeElement.textContent).not.toContain('Fällt dir ein Beitrag auf');
    expect(fixture.nativeElement.textContent).not.toContain(LEGAL_ENTITY.KONTAKT_MAIL);
    // Die Trägerzeile bleibt die letzte Zeile des Fußes
    expect(fixture.nativeElement.querySelector('.footer').lastElementChild!.classList).toContain('traeger');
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

/** „Mitglied werden“ hinter der Trägerzeile (Sebastian 12.12.), nur mit Beitrittsadresse. */
describe('FooterComponent - Mitglied werden', () => {
  let fixture: ComponentFixture<FooterComponent>;

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [FooterComponent, MatDialogModule],
      providers: [provideRouter([])],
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
    expect(traeger.textContent!.replace(/\s+/g, ' ').trim()).toBe(
      'Ein Projekt von Netzbegrünung e.V., entwickelt von Sebastian Banach · 💚 Mitglied werden (öffnet in neuem Tab)'
    );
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
      providers: [provideRouter([])],
    }).compileComponents();
    const fixture = TestBed.createComponent(FooterComponent);
    fixture.detectChanges();

    const link = fixture.nativeElement.querySelector('.traeger .mitglied-link') as HTMLAnchorElement;
    expect(link.getAttribute('href')).toBe(`${ORGANISATION.mitgliedsantragUrl}?quelle=gutgesagt`);
  });
});
