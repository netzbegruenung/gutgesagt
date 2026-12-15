import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { provideHttpClientTesting } from '@angular/common/http/testing';
import { provideRouter } from '@angular/router';
import { provideNoopAnimations } from '@angular/platform-browser/animations';
import { signal } from '@angular/core';
import { BehaviorSubject, NEVER, Observable, of, throwError } from 'rxjs';

import { StartEinfachComponent } from './start-einfach.component';
import { AuthService, UserInfo } from '../auth/auth.service';
import { MeineBeitraegeService } from '../services/meine-beitraege.service';
import { EinwurfService } from '../services/einwurf.service';
import { BesuchResponse, UsageTrackingService } from '../services/usage-tracking.service';
import { HaeppchenService } from '../services/haeppchen.service';
import { SaalSpruchService } from '../services/saal-spruch.service';
import { ContentService } from '../services/content.service';
import { FunktionenService } from '../services/funktionen.service';
import { ZuletztGenutztService } from '../shared/zuletzt-genutzt.service';
import { HAEPPCHEN_GERAET, WEG_AUSBLENDEN_MERKER } from '../shared/geraetespeicher-schalter';
import { HAEPPCHEN_SCHLUESSEL } from '../haeppchen/haeppchen-geraet';
import { WOCHE, woche } from '../haeppchen/haeppchen-test-daten';
import { WEG_AUSGEBLENDET_SCHLUESSEL } from './weg-merker';
import { WEG_SYMBOL } from './start-einfach-texte';
import { WegService } from './weg.service';
import { BuehneService } from '../shared/buehne/buehne.service';
import { TeamsService } from '../services/teams.service';

function text(el: ParentNode, selektor: string): string {
  return (el.querySelector(selektor)?.textContent ?? '').replace(/\s+/g, ' ').trim();
}

interface Lage {
  angemeldet?: boolean;
  beitraege?: object[];
  einwuerfe?: object[];
  besuch?: Partial<BesuchResponse> | null;
  geuebt?: boolean;
  /** In diesem App-Start kopiert (nur Arbeitsspeicher). */
  kopiert?: boolean;
  /** Mit Konto: „Zuletzt genutzt“ hat Einträge. */
  zuletzt?: boolean;
  /** Diese Woche gibt es kein Häppchen. */
  ohneHaeppchen?: boolean;
  /** Eigene Teams (GET /teams/meine). */
  teams?: object[];
  /** Antwort von /content/recent. */
  frisch?: object[];
  /** Ersetzt die ganze Antwort von /content/recent (lädt noch, Fehler). */
  frisch$?: Observable<never>;
  /** „Heute im Netz“. */
  spruch$?: Observable<object | null>;
  /** Ob jemand angemeldet ist, steht noch nicht fest. */
  kontoOffen?: boolean;
  name?: string;
}

describe('StartEinfachComponent: einfache Startseite (Schalter start_einfach)', () => {
  let fixture: ComponentFixture<StartEinfachComponent>;
  let el: HTMLElement;
  let beitraegeAbruf: jasmine.Spy;

  function starten(lage: Lage = {}): void {
    if (lage.geuebt) {
      localStorage.setItem(HAEPPCHEN_SCHLUESSEL, JSON.stringify({ regeln: ['r'], erledigt: { [WOCHE]: ['antworten'] }, spaeter: null }));
    }
    const info: UserInfo = { isAuthenticated: !!lage.angemeldet, userId: lage.angemeldet ? 'kim' : null, userName: lage.name ?? null, claims: null };
    beitraegeAbruf = jasmine.createSpy('meineBeitraege').and.returnValue(of({ results: lage.beitraege ?? [], results_count: 0, total_records_count: 0 }));
    TestBed.configureTestingModule({
      imports: [StartEinfachComponent],
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        provideRouter([]),
        provideNoopAnimations(),
        { provide: AuthService, useValue: { userInfo$: new BehaviorSubject(lage.kontoOffen ? null : info), getUserInfo: () => info, getCurrentUserId: () => info.userId } },
        { provide: MeineBeitraegeService, useValue: { meineBeitraege: beitraegeAbruf } },
        { provide: EinwurfService, useValue: { eigeneLaden: () => of({ results: lage.einwuerfe ?? [], results_count: 0, total_records_count: 0 }) } },
        { provide: UsageTrackingService, useValue: { besuchStand$: new BehaviorSubject(lage.besuch ?? null) } },
        { provide: HaeppchenService, useValue: { woche: () => of(lage.ohneHaeppchen ? { ...woche(), haeppchen: [] } : woche()) } },
        { provide: SaalSpruchService, useValue: { heute: () => lage.spruch$ ?? of(null) } },
        { provide: ContentService, useValue: { getRecentContent: () => lage.frisch$ ?? of({ results_count: 0, results: lage.frisch ?? [] }) } },
        { provide: FunktionenService, useValue: { an: () => signal(true), liste: () => signal([]), stand$: () => of(true) } },
        { provide: ZuletztGenutztService, useValue: { eintraege: signal(lage.zuletzt ? [{ id: 'z1', tag: '2026-12-12' }] : []) } },
        { provide: TeamsService, useValue: { meine: () => of({ teams: lage.teams ?? [], teams_aktiv: true }) } },
        { provide: HAEPPCHEN_GERAET, useValue: true },
        { provide: WEG_AUSBLENDEN_MERKER, useValue: true },
      ],
    });
    if (lage.kopiert) {
      TestBed.inject(WegService).kopiert();
    }
    fixture = TestBed.createComponent(StartEinfachComponent);
    fixture.detectChanges();
    fixture.detectChanges();
    el = fixture.nativeElement;
  }

  /** Gefüllte Knöpfe: die Knöpfe der Karten und der Suchknopf, wenn die Suche das Ziel ist. */
  function gefuellt(): number {
    return el.querySelectorAll('.knopf.voll').length + el.querySelectorAll('.suche.ziel .search-button').length;
  }

  beforeEach(() => {
    localStorage.removeItem(WEG_AUSGEBLENDET_SCHLUESSEL);
    localStorage.removeItem(HAEPPCHEN_SCHLUESSEL);
  });

  afterEach(() => {
    fixture?.destroy();
    TestBed.resetTestingModule();
    localStorage.removeItem(WEG_AUSGEBLENDET_SCHLUESSEL);
    localStorage.removeItem(HAEPPCHEN_SCHLUESSEL);
  });

  // 14.12.2026: der ganze Weg, Offenes sanft und grau; keine Zahl, keine hervorgehobene nächste Station
  it('erster Besuch ohne Konto: Weg-Zeile ohne Zahl und ohne nächste Station, Ziel ist die Suche, genau ein gefüllter Knopf', () => {
    starten();
    expect(el.querySelector('[data-testid="weg-zeile"] .zahl')).toBeNull();
    expect(el.querySelector('[data-testid="weg-zeile"]')!.textContent).not.toMatch(/\d+ von \d+/);
    expect(el.querySelector('.perle.jetzt, [aria-current]')).toBeNull();
    expect(el.querySelector('[data-testid="suche-karte"]')?.classList).toContain('ziel');
    expect(el.querySelector('#suche')).not.toBeNull();
    expect(gefuellt()).toBe(1);
    expect(el.querySelector('[data-testid="deins"]')).toBeNull();
    expect(text(el, '.slogan')).toBe('Nie wieder sprachlos');
  });

  it('zeigt den ganzen Weg, Geschafftes mit Haken, Offenes leise mit Symbol, und speichert beim Öffnen nichts im Browser', () => {
    const vorher = Object.keys(localStorage).filter((k) => k.startsWith('gutgesagt-'));
    starten();
    expect(Array.from(el.querySelectorAll('.station .name')).map((n) => n.textContent?.trim())).toEqual([
      'Finden, geschafft',
      'Kopieren',
      'Üben',
      'Beitragen',
    ]);
    expect(Array.from(el.querySelectorAll('.station .perle')).map((n) => n.textContent?.trim())).toEqual(['✓', ...WEG_SYMBOL.slice(1)]);
    expect(Array.from(el.querySelectorAll('.station.offen .name')).map((n) => n.textContent?.trim())).toEqual(['Kopieren', 'Üben', 'Beitragen']);
    expect(el.querySelectorAll('.strich.offen').length).toBe(3);
    expect(el.querySelector('[data-testid="weg-zeile"] ol')?.getAttribute('aria-label')).toBe('Dein Weg: Finden geschafft');
    expect(Object.keys(localStorage).filter((k) => k.startsWith('gutgesagt-'))).toEqual(vorher);
  });

  it('„×“ schließt die Zeile und merkt sich das erst jetzt', () => {
    starten();
    const zu = el.querySelector<HTMLButtonElement>('[data-testid="weg-zu"]')!;
    expect(zu.getAttribute('aria-label')).toBe('Weg-Zeile ausblenden');
    expect(localStorage.getItem(WEG_AUSGEBLENDET_SCHLUESSEL)).toBeNull();
    zu.click();
    fixture.detectChanges();
    expect(el.querySelector('[data-testid="weg-zeile"]')).toBeNull();
    expect(localStorage.getItem(WEG_AUSGEBLENDET_SCHLUESSEL)).toBe('1');
    TestBed.tick();
    expect(document.activeElement?.classList).toContain('slogan');
    expect(gefuellt()).toBe(1);
  });

  it('nach dem Kopieren ist Üben das Ziel, Weg-Zeile mit Finden und Kopieren', () => {
    starten({ kopiert: true });
    expect(Array.from(el.querySelectorAll('.station:not(.offen) .perle')).map((n) => n.textContent?.trim())).toEqual(['✓', '✓']);
    expect(Array.from(el.querySelectorAll('.station.offen .name')).map((n) => n.textContent?.trim())).toEqual(['Üben', 'Beitragen']);
    expect(el.querySelector('[data-testid="ueben-karte"]')).not.toBeNull();
    expect(el.querySelector('[data-testid="suche-karte"]')?.classList).not.toContain('ziel');
    expect(gefuellt()).toBe(1);
  });

  it('ohne Häppchen dieser Woche: nach dem Kopieren ist Beitragen das Ziel, die Weg-Zeile nennt keine nächste Station', () => {
    starten({ kopiert: true, ohneHaeppchen: true });
    expect(el.querySelectorAll('.station').length).toBe(4);
    expect(el.querySelectorAll('.station.offen').length).toBe(2);
    expect(el.querySelector('.perle.jetzt, [aria-current]')).toBeNull();
    expect(el.querySelector('[data-testid="weg-zeile"] ol')?.getAttribute('aria-label')).toBe(
      'Dein Weg: Finden und Kopieren geschafft',
    );
    expect(el.querySelector('[data-testid="beitragen-karte"]')).not.toBeNull();
    expect(el.querySelector('[data-testid="ueben-karte"]')).toBeNull();
    expect(gefuellt()).toBe(1);
  });

  it('mit Lücke (geübt, in diesem App-Start nicht kopiert): Kopieren bleibt sanft und grau dazwischen', () => {
    starten({ geuebt: true });
    expect(Array.from(el.querySelectorAll('.station.offen .name')).map((n) => n.textContent?.trim())).toEqual(['Kopieren', 'Beitragen']);
    // Strich zu Kopieren gestrichelt, zu Üben wieder durchgezogen
    expect(Array.from(el.querySelectorAll('.strich')).map((n) => n.classList.contains('offen'))).toEqual([true, false, true]);
    expect(el.querySelector('[data-testid="weg-zeile"] ol')?.getAttribute('aria-label')).toBe('Dein Weg: Finden und Üben geschafft');
  });

  it('nach Kopieren und Üben ist Beitragen das Ziel', () => {
    starten({ geuebt: true, kopiert: true });
    expect(Array.from(el.querySelectorAll('.station.offen .name')).map((n) => n.textContent?.trim())).toEqual(['Beitragen']);
    expect(el.querySelector('[data-testid="weg-zeile"] ol')?.getAttribute('aria-label')).toBe('Dein Weg: Finden, Kopieren und Üben geschafft');
    expect(el.querySelector('[data-testid="beitragen-knopf"]')?.getAttribute('href')).toBe('/contribute');
    expect(gefuellt()).toBe(1);
  });

  it('keine Spiel-Zähler auf dem Start: keine Serie, kein Spickzettel, kein Saisonziel', () => {
    starten({ geuebt: true });
    expect(el.textContent).not.toMatch(/in Folge|Spickzettel|Saisonziel|Level|Punkte/);
  });

  it('mit Konto: Karte „Deins“ mit Lohn und ältestem offenen Einwurf ist das Ziel', () => {
    starten({
      angemeldet: true,
      zuletzt: true,
      beitraege: [{ id: 'b1', title: 'Tempolimit hilft', nutzung_letzte_7_tage: 3, usage_count: 5 }],
      einwuerfe: [
        { id: 'neu', content: 'Neuer Satz', status: 'open', created_at: new Date().toISOString() },
        { id: 'alt', content: 'Lastenräder sind nur was für Reiche.', status: 'open', created_at: '2026-12-01T00:00:00Z' },
      ],
      besuch: { nutzung_seit_letztem_besuch: 2, neu_oeffentlich_gepostet: 2, antworten_auf_eigene_aussagen: 1, neue_einwuerfe: 6, neue_beitraege: 9, erster_besuch: false },
    });
    expect(el.querySelector('[data-testid="deins"]')?.classList).toContain('ziel');
    // Wirkung nach außen zuerst (Wirkungs-Echo), dann die Nutzung
    const lohn = Array.from(el.querySelectorAll('[data-testid="deins-lohn"]')).map((p) => p.textContent?.trim());
    expect(lohn[0]).toBe('Deine Antwort wurde 2-mal öffentlich gepostet.');
    expect(lohn[1]).toContain('„Tempolimit hilft“ wurde diese Woche 3-mal genutzt');
    expect(text(el, '[data-testid="deins-einwurf"]')).toContain('Lastenräder');
    expect(el.querySelector('[data-testid="deins-knopf"]')?.getAttribute('href')).toBe('/destillieren/alt');
    // Mit Neuem spricht „Deins“ als Eigenes: Einladungen warten
    expect(TestBed.inject(BuehneService).frei('app-installieren', 'einladung')).toBeFalse();
    // Echo und Nutzung stehen schon in „Deins“; Fundstücke und Beiträge anderer sind kein Lohn
    expect(text(el, '[data-testid="neues-zeile"]')).toContain('Seit deinem letzten Besuch: 1 neue Antwort');
    expect(text(el, '[data-testid="neues-zeile"]')).not.toMatch(/Fundstück|Beitr|Nutzung|gepostet/);
    expect(gefuellt()).toBe(1);
  });

  it('mit Konto nur ein wartender Einwurf: „Deins“ ist das Ziel mit Ring, ohne Ruf auf der Bühne', () => {
    starten({
      angemeldet: true,
      zuletzt: true,
      beitraege: [],
      einwuerfe: [{ id: 'alt', content: 'Lastenräder sind nur was für Reiche.', status: 'open', created_at: '2026-12-01T00:00:00Z' }],
      besuch: { erster_besuch: false, nutzung_seit_letztem_besuch: 2 },
    });
    expect(el.querySelector('[data-testid="deins"]')?.classList).toContain('ziel');
    expect(el.querySelector('[data-testid="deins-lohn"]')).toBeNull();
    expect(el.querySelector('.einfach')?.classList).toContain('mit-ring');
    expect(TestBed.inject(BuehneService).frei('app-installieren', 'einladung')).toBeTrue();
    // Ohne Lohn zeigt „Deins“ keine Nutzung: die Zeile nennt sie
    expect(text(el, '[data-testid="neues-zeile"]')).toContain('2 Nutzungen');
  });

  it('mit Konto ohne Eigenes schweigt „Seit deinem letzten Besuch“ ganz, auch bei neuen Fundstücken', () => {
    starten({ angemeldet: true, zuletzt: true, beitraege: [], einwuerfe: [], besuch: { erster_besuch: false, neue_einwuerfe: 6, neue_beitraege: 9 } });
    expect(el.querySelector('[data-testid="neues-zeile"]')).toBeNull();
    expect(el.querySelector('[data-testid="deins"]')).toBeNull();
  });

  it('mit Team der laufenden Saison steht die stille Team-Zeile unter der Suche', () => {
    starten({
      angemeldet: true,
      teams: [{ id: 't1', team_name: 'Lindenblatt', motiv: null, motiv_name: null, saison: '2026', nummer: 13, eingetreten_am: '2026-12-01', aktuelle_saison: true }],
    });
    const zeile = el.querySelector('[data-testid="team-zeile"]');
    expect(zeile?.textContent).toContain('Lindenblatt');
    expect(zeile?.textContent).not.toContain('13');
    // Nach der Suche im Seitenfluss
    const suche = el.querySelector('[data-testid="suche-karte"]')!;
    expect(suche.compareDocumentPosition(zeile!) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  it('ohne Team keine Team-Zeile', () => {
    starten({ angemeldet: true, teams: [] });
    expect(el.querySelector('[data-testid="team-zeile"]')).toBeNull();
  });

  it('mit Konto ohne eigene Einwürfe und ohne Wirkung keine Karte „Deins“', () => {
    starten({ angemeldet: true, beitraege: [{ id: 'b1', title: 'x', nutzung_letzte_7_tage: 0 }], einwuerfe: [] });
    expect(el.querySelector('[data-testid="deins"]')).toBeNull();
  });

  const antwort = (id: string) => ({ id, result_type: 'commentary', title: `Titel ${id}`, text: `Antwort ${id}`, aussage: { text: `Aussage ${id}` } });

  it('Community: Aussage und Antwort als Gespräch, am Handy nur das erste; der Link nennt den Titel', () => {
    starten({ frisch: [antwort('a'), antwort('b'), antwort('c')] });
    const g = el.querySelectorAll('[data-testid="gespraech"]');
    expect(g.length).toBe(2);
    expect(g[0].classList).not.toContain('nur-breit');
    expect(g[1].classList).toContain('nur-breit');
    expect(g[0].textContent).toContain('Aussage a');
    expect(g[0].textContent).toContain('Antwort a');
    expect(text(g[0], 'a')).toBe('Antwort ansehen: Titel a');
    expect(g[0].querySelector('a')?.getAttribute('href')).toBe('/beitrag/a');
    // Füllt die Community ihre Spalte, stehen die Beispiele unter der Suche (Ziel)
    expect(el.querySelector('.spalte:first-child [data-testid="beispiele"]')).not.toBeNull();
    expect(gefuellt()).toBe(1);
  });

  it('dünne Datenlage: Beispielaussagen füllen die rechte Spalte und suchen ihren Satz', () => {
    starten({ angemeldet: true, besuch: { erster_besuch: false }, einwuerfe: [{ id: 'f', content: null, url: 'https://www.instagram.com/p/1/', status: 'open', created_at: new Date().toISOString() }] });
    expect(el.querySelector('[data-testid="community"]')).toBeNull();
    const links = el.querySelectorAll<HTMLAnchorElement>('.spalte:last-child [data-testid="beispiele"] a');
    expect(links.length).toBe(3);
    expect(new URL(links[0].href).searchParams.get('searchQuery')).toContain('Heizung');
    expect(text(el, '[data-testid="deins-einwurf"]')).toContain('Dein Fundstück von Instagram wartet.');
  });

  it('keine Beispiele, wenn ein anderes Ziel dran ist und die Community die Spalte füllt', () => {
    starten({ kopiert: true, frisch: [antwort('a'), antwort('b')] });
    expect(el.querySelector('[data-testid="beispiele"]')).toBeNull();
  });

  it('„Frisch“ heißt es nur mit einem Beitrag der letzten 7 Tage, sonst „Zuletzt ergänzt“', () => {
    starten({ frisch: [{ ...antwort('a'), created: new Date().toISOString() }] });
    expect(text(el, '#community-titel')).toBe('Frisch aus der Community');
    fixture.destroy();
    TestBed.resetTestingModule();
    starten({ frisch: [{ ...antwort('a'), created: '2026-01-01T00:00:00Z' }] });
    expect(text(el, '#community-titel')).toBe('Zuletzt ergänzt');
  });

  it('lädt die Community noch, stehen keine Beispiele da; schlägt der Abruf fehl, füllen sie die Spalte', () => {
    starten({ frisch$: NEVER });
    expect(el.querySelector('[data-testid="beispiele"]')).toBeNull();
    fixture.destroy();
    TestBed.resetTestingModule();
    starten({ frisch$: throwError(() => new Error('500')) });
    expect(el.querySelector('.spalte:last-child [data-testid="beispiele"]')).not.toBeNull();
  });

  it('die Community wartet auf „Heute im Netz“ darüber, damit nichts nachrutscht', () => {
    starten({ frisch: [antwort('a')], spruch$: NEVER });
    expect(el.querySelector('[data-testid="community"]')).toBeNull();
  });

  it('solange das Konto offen ist, hält die Begrüßung nur ihren Platz', () => {
    starten({ kontoOffen: true });
    expect(getComputedStyle(el.querySelector('.gruss')!).visibility).toBe('hidden');
    fixture.destroy();
    TestBed.resetTestingModule();
    starten();
    expect(getComputedStyle(el.querySelector('.gruss')!).visibility).toBe('visible');
  });

  it('am Handy fehlt die Begrüßung, sobald der Weg weiter ist, wie bisher der Slogan', () => {
    starten({ kopiert: true, geuebt: true });
    expect(el.querySelector('.gruss')?.classList).toContain('nur-breit');
  });

  it('begrüßt mit Vornamen, ohne Konto mit dem Slogan; Gesichter sind nur Zierde', () => {
    starten({ angemeldet: true, name: 'Kim Beispiel' });
    expect(text(el, '.slogan')).toBe('Hallo Kim!');
    expect(el.querySelector('.gesichter')?.getAttribute('aria-hidden')).toBe('true');
  });

  it('ohne brauchbaren Vornamen bleibt der Slogan', () => {
    starten({ angemeldet: true, name: 'OV Musterstadt' });
    expect(text(el, '.slogan')).toBe('Nie wieder sprachlos');
  });

  it('ohne Konto fragt die Seite keine eigenen Beiträge ab (kein 401)', () => {
    starten();
    expect(beitraegeAbruf).not.toHaveBeenCalled();
  });
});
