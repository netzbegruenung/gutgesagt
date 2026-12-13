import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { provideHttpClientTesting } from '@angular/common/http/testing';
import { provideRouter } from '@angular/router';
import { provideNoopAnimations } from '@angular/platform-browser/animations';
import { signal } from '@angular/core';
import { BehaviorSubject, of } from 'rxjs';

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
import { HAEPPCHEN_GERAET, WEG_MERKER } from '../shared/geraetespeicher-schalter';
import { HAEPPCHEN_SCHLUESSEL } from '../haeppchen/haeppchen-geraet';
import { WOCHE, woche } from '../haeppchen/haeppchen-test-daten';
import { WEG_SCHLUESSEL } from './weg-merker';
import { BuehneService } from '../shared/buehne/buehne.service';

function text(el: ParentNode, selektor: string): string {
  return (el.querySelector(selektor)?.textContent ?? '').replace(/\s+/g, ' ').trim();
}

interface Lage {
  angemeldet?: boolean;
  beitraege?: object[];
  einwuerfe?: object[];
  besuch?: Partial<BesuchResponse> | null;
  geuebt?: boolean;
}

describe('StartEinfachComponent: einfache Startseite (Schalter start_einfach)', () => {
  let fixture: ComponentFixture<StartEinfachComponent>;
  let el: HTMLElement;
  let beitraegeAbruf: jasmine.Spy;

  function starten(lage: Lage = {}): void {
    if (lage.geuebt) {
      localStorage.setItem(HAEPPCHEN_SCHLUESSEL, JSON.stringify({ regeln: ['r'], erledigt: { [WOCHE]: ['antworten'] }, spaeter: null }));
    }
    const info: UserInfo = { isAuthenticated: !!lage.angemeldet, userId: lage.angemeldet ? 'kim' : null, userName: null, claims: null };
    beitraegeAbruf = jasmine.createSpy('meineBeitraege').and.returnValue(of({ results: lage.beitraege ?? [], results_count: 0, total_records_count: 0 }));
    TestBed.configureTestingModule({
      imports: [StartEinfachComponent],
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        provideRouter([]),
        provideNoopAnimations(),
        { provide: AuthService, useValue: { userInfo$: new BehaviorSubject(info), getUserInfo: () => info, getCurrentUserId: () => info.userId } },
        { provide: MeineBeitraegeService, useValue: { meineBeitraege: beitraegeAbruf } },
        { provide: EinwurfService, useValue: { eigeneLaden: () => of({ results: lage.einwuerfe ?? [], results_count: 0, total_records_count: 0 }) } },
        { provide: UsageTrackingService, useValue: { besuchStand$: new BehaviorSubject(lage.besuch ?? null) } },
        { provide: HaeppchenService, useValue: { woche: () => of(woche()) } },
        { provide: SaalSpruchService, useValue: { heute: () => of(null) } },
        { provide: ContentService, useValue: { getRecentContent: () => of({ results_count: 0, results: [] }) } },
        { provide: FunktionenService, useValue: { an: () => signal(true), liste: () => signal([]), stand$: () => of(true) } },
        { provide: ZuletztGenutztService, useValue: { eintraege: signal([]) } },
        { provide: HAEPPCHEN_GERAET, useValue: true },
        { provide: WEG_MERKER, useValue: true },
      ],
    });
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
    localStorage.removeItem(WEG_SCHLUESSEL);
    localStorage.removeItem(HAEPPCHEN_SCHLUESSEL);
  });

  afterEach(() => {
    fixture?.destroy();
    TestBed.resetTestingModule();
    localStorage.removeItem(WEG_SCHLUESSEL);
    localStorage.removeItem(HAEPPCHEN_SCHLUESSEL);
  });

  it('erster Besuch ohne Konto: Weg-Zeile 1 von 4, Ziel ist die Suche, genau ein gefüllter Knopf', () => {
    starten();
    expect(text(el, '[data-testid="weg-zeile"] .klein')).toBe('1 von 4');
    expect(el.querySelector('.perle.jetzt')?.getAttribute('aria-current')).toBe('step');
    expect(el.querySelector('[data-testid="suche-karte"]')?.classList).toContain('ziel');
    expect(el.querySelector('#suche')).not.toBeNull();
    expect(gefuellt()).toBe(1);
    expect(el.querySelector('[data-testid="deins"]')).toBeNull();
    expect(text(el, '.slogan')).toBe('Nie wieder sprachlos');
  });

  it('zählt den Besuch einmal im Vermerk, ohne Kennung', () => {
    starten();
    expect(JSON.parse(localStorage.getItem(WEG_SCHLUESSEL)!)).toEqual({ kopiert: false, besuche: 1 });
  });

  it('nach dem Kopieren ist Üben das Ziel, mit Ring an der Perle Üben', () => {
    localStorage.setItem(WEG_SCHLUESSEL, JSON.stringify({ kopiert: true, besuche: 1 }));
    starten();
    expect(text(el, '[data-testid="weg-zeile"] .klein')).toBe('2 von 4');
    expect(el.querySelector('[data-testid="ueben-karte"]')).not.toBeNull();
    expect(el.querySelector('[data-testid="suche-karte"]')?.classList).not.toContain('ziel');
    expect(gefuellt()).toBe(1);
  });

  it('nach Kopieren und Üben ist Beitragen das Ziel', () => {
    localStorage.setItem(WEG_SCHLUESSEL, JSON.stringify({ kopiert: true, besuche: 2 }));
    starten({ geuebt: true });
    expect(text(el, '[data-testid="weg-zeile"] .klein')).toBe('3 von 4');
    expect(el.querySelector('[data-testid="beitragen-knopf"]')?.getAttribute('href')).toBe('/contribute');
    expect(gefuellt()).toBe(1);
  });

  it('keine Spiel-Zähler auf dem Start: keine Serie, kein Spickzettel, kein Saisonziel', () => {
    starten({ geuebt: true });
    expect(el.textContent).not.toMatch(/in Folge|Spickzettel|Saisonziel|Level|Punkte/);
  });

  it('mit Konto: Karte „Deins“ mit Lohn und ältestem offenen Einwurf ist das Ziel', () => {
    localStorage.setItem(WEG_SCHLUESSEL, JSON.stringify({ kopiert: true, besuche: 9 }));
    starten({
      angemeldet: true,
      beitraege: [{ id: 'b1', title: 'Tempolimit hilft', nutzung_letzte_7_tage: 3, usage_count: 5 }],
      einwuerfe: [
        { id: 'neu', content: 'Neuer Satz', status: 'open', created_at: new Date().toISOString() },
        { id: 'alt', content: 'Lastenräder sind nur was für Reiche.', status: 'open', created_at: '2026-12-01T00:00:00Z' },
      ],
      besuch: { nutzung_seit_letztem_besuch: 2, neue_einwuerfe: 6, erster_besuch: false },
    });
    expect(el.querySelector('[data-testid="deins"]')?.classList).toContain('ziel');
    expect(text(el, '[data-testid="deins-lohn"]')).toContain('„Tempolimit hilft“ wurde diese Woche 3-mal genutzt');
    expect(text(el, '[data-testid="deins-einwurf"]')).toContain('Lastenräder');
    expect(el.querySelector('[data-testid="deins-knopf"]')?.getAttribute('href')).toBe('/destillieren/alt');
    // Mit Neuem spricht „Deins“ als Eigenes: Einladungen warten
    expect(TestBed.inject(BuehneService).frei('rangliste-einladung', 'einladung')).toBeFalse();
    // Die Nutzung steht schon in „Deins“: die Zeile nennt nur die Einwürfe
    expect(text(el, '[data-testid="neues-zeile"]')).toContain('Seit deinem letzten Besuch: 6 Einwürfe');
    expect(text(el, '[data-testid="neues-zeile"]')).not.toContain('Nutzung');
    expect(gefuellt()).toBe(1);
  });

  it('mit Konto nur ein wartender Einwurf: „Deins“ ist das Ziel mit Ring, ohne Ruf auf der Bühne', () => {
    localStorage.setItem(WEG_SCHLUESSEL, JSON.stringify({ kopiert: true, besuche: 9 }));
    starten({
      angemeldet: true,
      beitraege: [],
      einwuerfe: [{ id: 'alt', content: 'Lastenräder sind nur was für Reiche.', status: 'open', created_at: '2026-12-01T00:00:00Z' }],
      besuch: { erster_besuch: false, nutzung_seit_letztem_besuch: 2 },
    });
    expect(el.querySelector('[data-testid="deins"]')?.classList).toContain('ziel');
    expect(el.querySelector('[data-testid="deins-lohn"]')).toBeNull();
    expect(el.querySelector('.einfach')?.classList).toContain('mit-ring');
    expect(TestBed.inject(BuehneService).frei('rangliste-einladung', 'einladung')).toBeTrue();
    // Ohne Lohn zeigt „Deins“ keine Nutzung: die Zeile nennt sie
    expect(text(el, '[data-testid="neues-zeile"]')).toContain('2 Nutzungen');
  });

  it('mit Konto ohne eigene Einwürfe und ohne Wirkung keine Karte „Deins“', () => {
    starten({ angemeldet: true, beitraege: [{ id: 'b1', title: 'x', nutzung_letzte_7_tage: 0 }], einwuerfe: [] });
    expect(el.querySelector('[data-testid="deins"]')).toBeNull();
  });

  it('ohne Konto fragt die Seite keine eigenen Beiträge ab (kein 401)', () => {
    starten();
    expect(beitraegeAbruf).not.toHaveBeenCalled();
  });
});
