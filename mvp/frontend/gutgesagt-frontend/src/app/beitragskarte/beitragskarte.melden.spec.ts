import { ComponentFixture, TestBed } from '@angular/core/testing';
import { signal } from '@angular/core';
import { NoopAnimationsModule } from '@angular/platform-browser/animations';
import { Clipboard } from '@angular/cdk/clipboard';
import { MatDialog } from '@angular/material/dialog';
import { MatSnackBar } from '@angular/material/snack-bar';
import { provideRouter } from '@angular/router';
import { BehaviorSubject, of } from 'rxjs';

import { BeitragskarteComponent } from './beitragskarte.component';
import { HinweisDialogComponent } from '../shared/hinweis/hinweis-dialog.component';
import { ausSuchergebnis } from './karten-daten';
import { AuthService, UserInfo } from '../auth/auth.service';
import { ContentService } from '../services/content.service';
import { FunktionenService } from '../services/funktionen.service';
import { LoggingService } from '../services/logging.service';
import { UsageTrackingService } from '../services/usage-tracking.service';
import { VotingService } from '../services/voting.service';
import { MeilensteinHinweisService } from '../meine-beitraege/meilenstein-hinweis.service';

/**
 * „Hinweis geben“ klein am Ende der Meta-Zeile der Karte (seit 16.12.2026 statt „Melden“; darin der
 * Meldeweg, Basisfunktion seit dem Schalter-Umbau 27.11.): in der Zeile, die es schon gibt, statt in
 * einer eigenen (Entscheidung 26.11.).
 */
describe('Beitragskarte: Hinweis geben in der Meta-Zeile', () => {
  const ID = '123e4567-e89b-12d3-a456-426614174843';
  let fixture: ComponentFixture<BeitragskarteComponent>;
  let dialog: jasmine.SpyObj<MatDialog>;
  let auth: jasmine.SpyObj<AuthService>;

  function daten(felder: Record<string, unknown> = {}) {
    return ausSuchergebnis({
      score: 0.9,
      statement_text: null,
      statement_similarity_score: null,
      reply_relevance: null,
      user_vote: null,
      commentary_result: {
        id: ID,
        text: 'Wärmepumpen laufen mit Strom.',
        content_type: 'commentary',
        created: new Date(Date.now() - 5 * 24 * 3600 * 1000).toISOString(),
        title: 'Wärmepumpen sparen Geld',
        references: [],
        usage_count: 12,
        ...felder,
      },
    } as any);
  }

  function zeigen(inputs: Record<string, unknown> = {}, felder: Record<string, unknown> = {}): void {
    fixture = TestBed.createComponent(BeitragskarteComponent);
    fixture.componentRef.setInput('daten', daten(felder));
    for (const [name, wert] of Object.entries(inputs)) {
      fixture.componentRef.setInput(name, wert);
    }
    fixture.detectChanges();
  }

  function meta(): HTMLElement | null {
    return fixture.nativeElement.querySelector('.karte-meta');
  }

  function knopf(): HTMLButtonElement | null {
    return fixture.nativeElement.querySelector('.karte-meta .melden-knopf');
  }

  /** Die Einträge des ⋮-Menüs, die etwas mit Melden zu tun haben (nach Text, nicht nach Klasse). */
  async function menueMelden(): Promise<string[]> {
    (fixture.nativeElement.querySelector('.menue-knopf') as HTMLButtonElement).click();
    fixture.detectChanges();
    await fixture.whenStable();
    const eintraege = Array.from(document.querySelectorAll('.mat-mdc-menu-panel [mat-menu-item]')).map((e) =>
      e.textContent!.replace(/\s+/g, ' ').trim(),
    );
    // Das Menü ist wirklich offen: sonst wäre eine leere Liste immer richtig
    expect(eintraege.length).toBeGreaterThan(0);
    return eintraege.filter((e) => /meld|hinweis|passt nicht/i.test(e));
  }

  beforeEach(async () => {
    dialog = jasmine.createSpyObj('MatDialog', ['open']);
    dialog.open.and.returnValue({ afterClosed: () => of(undefined) } as any);
    auth = jasmine.createSpyObj('AuthService', ['getUserInfo', 'login']);
    auth.getUserInfo.and.returnValue({ isAuthenticated: false } as UserInfo);
    (auth as any).userInfo$ = new BehaviorSubject<UserInfo | null>({ isAuthenticated: false } as UserInfo);

    await TestBed.configureTestingModule({
      imports: [BeitragskarteComponent, NoopAnimationsModule],
      providers: [
        { provide: MeilensteinHinweisService, useValue: jasmine.createSpyObj('MeilensteinHinweisService', ['bestaetigen']) },
        { provide: VotingService, useValue: jasmine.createSpyObj('VotingService', ['setLike']) },
        { provide: ContentService, useValue: jasmine.createSpyObj('ContentService', ['beitragLaden']) },
        { provide: MatSnackBar, useValue: jasmine.createSpyObj('MatSnackBar', ['open']) },
        { provide: AuthService, useValue: auth },
        { provide: Clipboard, useValue: jasmine.createSpyObj('Clipboard', { copy: true }) },
        {
          provide: UsageTrackingService,
          useValue: jasmine.createSpyObj('UsageTrackingService', { trackContentUsage: undefined, gepostetBekannt: false }),
        },
        {
          provide: LoggingService,
          useValue: jasmine.createSpyObj('LoggingService', ['error', 'debug', 'info', 'warn', 'logInteraction', 'logError']),
        },
        { provide: MatDialog, useValue: dialog },
        {
          provide: FunktionenService,
          // Alle Schalter aus: der Meldeweg braucht keinen
          useValue: { an: () => signal(false) },
        },
        provideRouter([]),
      ],
    }).compileComponents();
  });

  afterEach(() => document.querySelectorAll('.cdk-overlay-container').forEach((c) => (c.innerHTML = '')));

  it('ohne Schalter: „Hinweis geben“ mit Fahne am Ende der Meta-Zeile, nichts davon im ⋮-Menü', async () => {
    zeigen();

    const k = knopf()!;
    expect(k).not.toBeNull();
    expect(meta()!.lastElementChild).toBe(k);
    // Das sichtbare Wort steht vorn im Namen (WCAG 2.5.3)
    expect(k.getAttribute('aria-label')).toBe('Hinweis geben zu diesem Beitrag');
    expect(k.querySelector('mat-icon')!.getAttribute('aria-hidden')).toBe('true');
    expect(k.querySelector('mat-icon')!.textContent!.trim()).toBe('flag');
    expect(k.querySelector('.melden-wort')!.textContent!.trim()).toBe('Hinweis geben');
    expect(fixture.nativeElement.querySelector('.melden-zeile')).toBeNull();
    // Nur im Fuß (Entscheidung 09.12.), auch „Passt nicht zu meiner Suche“ nicht mehr im Menü (16.12.)
    expect(await menueMelden()).toEqual([]);
  });

  // DSA Art. 16: Der Meldeweg ist an jeder vollen Karte im Fuß sichtbar, ohne Anmeldung und
  // angemeldet, auf jeder Seite mit Karten (Feed, Trefferseite, Beitragsseite, Startseite schlank)
  for (const [ort, inputs] of [
    ['Feed', {}],
    ['schlichte Trefferkarte', { schlicht: true }],
    ['Beitragsseite', { ansichtVerlinkt: false, teilbar: true }],
    ['schlanke Startseiten-Karte', { schlank: true }],
    ['Beitrag-Sheet', { abstimmenSichtbar: false, ansichtVerlinkt: false }],
  ] as const) {
    for (const angemeldet of [false, true]) {
      it(`ist im Fuß sichtbar: ${ort}, ${angemeldet ? 'angemeldet' : 'Besucher'} (DSA)`, () => {
        const info = { isAuthenticated: angemeldet, userId: angemeldet ? 'kim' : null } as UserInfo;
        auth.getUserInfo.and.returnValue(info);
        (auth as any).userInfo$.next(info);
        zeigen(inputs, { autor_name: 'Kim G.' });

        const k = knopf()!;
        expect(k).withContext(ort).not.toBeNull();
        expect(fixture.nativeElement.querySelector('.karte-fuss')!.contains(k)).toBeTrue();
        expect(getComputedStyle(k).display).not.toBe('none');
        expect(getComputedStyle(k).visibility).toBe('visible');
        expect(k.getBoundingClientRect().width).toBeGreaterThan(0);
      });
    }
  }

  it('kostet nicht mehr Höhe als die Tippfläche: die Meta-Zeile ist so hoch wie „Melden“', () => {
    zeigen();

    expect(knopf()).not.toBeNull();
    const stil = getComputedStyle(meta()!);
    expect(meta()!.getBoundingClientRect().height).toBeLessThanOrEqual(
      44 + parseFloat(stil.paddingTop) + parseFloat(stil.paddingBottom) + 1,
    );
  });

  it('angemeldet mit Autorzeile und Teams, schmal: „Melden“ bleibt in der ersten Zeile', () => {
    auth.getUserInfo.and.returnValue({ isAuthenticated: true, userId: 'test-user' } as UserInfo);
    const teams = ['Nordwind', 'Sonnenblume', 'Lastenrad'].map((name) => ({ name, motiv: null, motiv_name: null }));
    fixture = TestBed.createComponent(BeitragskarteComponent);
    fixture.nativeElement.style.display = 'block';
    fixture.nativeElement.style.width = '256px';
    fixture.componentRef.setInput('daten', daten({ autor_name: 'Kim Beispiel', autor_teams: teams }));
    // Teams am Namen nur auf der Beitragsseite (namenStil 'voll'): dort ist die Autorzeile am breitesten
    fixture.componentRef.setInput('namenStil', 'voll');
    fixture.detectChanges();
    expect(meta()!.textContent).toContain('Kim Beispiel');
    expect(meta()!.textContent).toContain(' aus der Community');

    const text = meta()!.querySelector('.karte-meta-text')!.getBoundingClientRect();
    const k = knopf()!.getBoundingClientRect();
    // Rechts neben dem Text, nicht darunter: oben auf Höhe der ersten Textzeile
    expect(k.left).toBeGreaterThanOrEqual(text.right);
    expect(k.top).toBeLessThan(text.top + 4);
    // Keine eigene Zeile nur für „Melden“: unter dem Text folgt nur der Innenabstand der Zeile.
    // (Wird der Text schmaler, kann er selbst eine Zeile mehr brauchen; das misst dieser Test nicht.)
    expect(meta()!.getBoundingClientRect().bottom - text.bottom).toBeLessThanOrEqual(
      parseFloat(getComputedStyle(meta()!).paddingBottom) + 1,
    );
    expect(k.bottom).toBeLessThanOrEqual(text.bottom + 7);
  });

  it('Tippflächen mindestens 44 × 44 px, ohne Überlappung: Melden, Quellenlinks, Daumen (Sebastian 15.12.2026)', () => {
    zeigen(
      { teilbar: true },
      {
        references: [
          { reference_id: 'r-1', created: '', reference_text: 'https://example.org/eins' },
          { reference_id: 'r-2', created: '', reference_text: 'https://example.net/zwei' },
        ],
      },
    );

    const karte = fixture.nativeElement as HTMLElement;
    expect(karte.querySelectorAll('a.quelle-link').length).toBe(2);
    expect(karte.querySelectorAll('.stimme-knopf').length).toBe(2);
    const flaechen = Array.from(
      karte.querySelectorAll<HTMLElement>('a.quelle-link, .stimme-knopf, .kopieren-knopf, .melden-knopf'),
    ).map((e) => ({ name: e.className, r: e.getBoundingClientRect() }));
    for (const { name, r } of flaechen) {
      expect(r.width).withContext(name).toBeGreaterThanOrEqual(44);
      expect(r.height).withContext(name).toBeGreaterThanOrEqual(44);
    }
    flaechen.forEach((a, i) =>
      flaechen.slice(i + 1).forEach((b) => {
        const breit = Math.min(a.r.right, b.r.right) - Math.max(a.r.left, b.r.left);
        const hoch = Math.min(a.r.bottom, b.r.bottom) - Math.max(a.r.top, b.r.top);
        expect(breit > 0.5 && hoch > 0.5).withContext(`${a.name} / ${b.name}`).toBeFalse();
      }),
    );
  });

  it('öffnet „Hinweis geben“ mit Beitrag und Typ, ohne „Passt nicht“ außerhalb der Trefferseite', () => {
    zeigen();

    knopf()!.click();

    expect(dialog.open).toHaveBeenCalledTimes(1);
    expect(dialog.open.calls.mostRecent().args[0]).toBe(HinweisDialogComponent);
    expect(dialog.open.calls.mostRecent().args[1]!.data).toEqual(
      jasmine.objectContaining({ inhaltId: ID, inhaltTyp: 'commentary', unpassendAngeboten: false }),
    );
  });

  it('auf der Trefferseite: „Passt nicht“ wird angeboten und gibt die Karte an die Seite', () => {
    dialog.open.and.returnValue({ afterClosed: () => of('unpassend') } as any);
    zeigen({ unpassendMelden: true });
    const gemeldet: unknown[] = [];
    fixture.componentInstance.unpassend.subscribe((karte) => gemeldet.push(karte));

    knopf()!.click();

    expect(dialog.open.calls.mostRecent().args[1]!.data).toEqual(jasmine.objectContaining({ unpassendAngeboten: true }));
    expect(gemeldet.length).toBe(1);
  });

  it('auch an der schlanken Karte ohne Alter und Nutzung', () => {
    zeigen({ schlank: true }, { usage_count: 0 });

    expect(meta()!.querySelector('.karte-meta-text')).toBeNull();
    expect(knopf()).not.toBeNull();
  });

  it('nicht in der Formular-Vorschau', () => {
    zeigen({ vorschau: true });

    expect(knopf()).toBeNull();
  });

  it('nicht im eigenen Album', () => {
    zeigen({ eigenesAlbum: true });

    expect(knopf()).toBeNull();
  });
});
