import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, TestRequest, provideHttpClientTesting } from '@angular/common/http/testing';
import { provideNoopAnimations } from '@angular/platform-browser/animations';
import { BilanzDashboardComponent } from './bilanz-dashboard.component';
import {
  BilanzResponse,
  BilanzTag,
  BilanzTageResponse,
  GepostetResponse,
  HaeppchenWiederkehrResponse,
  SuchenOhneTrefferResponse,
  TeamlinksResponse,
} from '../../services/dtos/metricsDtos';

const BASIS = '/api/v1/metrics/';

function tage(anzahl: number, personen: (i: number) => number): BilanzTageResponse {
  const heute = Date.UTC(2026, 11, 12);
  const taeglich: BilanzTag[] = Array.from({ length: anzahl }, (_, i) => ({
    tag: new Date(heute - i * 86_400_000).toISOString().slice(0, 10),
    unvollstaendig: i === 0,
    suchen: 0,
    personen: personen(i),
    nutzungen: 0,
    anteil_ohne_treffer: null,
    nutzungen_je_suche: null,
  }));
  return { tage: anzahl, taeglich };
}

const WOCHEN: BilanzResponse = {
  wochen: 8,
  woechentlich: [
    { woche_ab: '2026-12-07', tage: 6, suchen: 400, personen_pro_tag: 30, nutzungen: 20, anteil_ohne_treffer: 10, nutzungen_je_suche: 0.05 },
    { woche_ab: '2026-11-30', tage: 7, suchen: 300, personen_pro_tag: 20, nutzungen: 30, anteil_ohne_treffer: 12, nutzungen_je_suche: 0.1 },
  ],
};

const GEPOSTET: GepostetResponse = {
  aktiv: true,
  ohne_konto_aktiv: true,
  woechentlich: [
    { woche: '2026-11-30', personen: 1, meldungen_ohne_konto: 0, haeppchen_geuebt: 5 },
    { woche: '2026-12-07', personen: 2, meldungen_ohne_konto: 1, haeppchen_geuebt: 40 },
  ],
};

const LINKS: TeamlinksResponse = {
  tage: 15,
  links: [
    { name: 'Erste Entdecker', ist_team: true, einloesungen: 24, plaetze: 100, aktiv: true, eintritte: [0, 2, 3] },
    { name: 'Presse', ist_team: false, einloesungen: 2, plaetze: 5, aktiv: false, eintritte: null },
  ],
};

const HAEPPCHEN: HaeppchenWiederkehrResponse = {
  wochen: 6,
  woechentlich: [
    { woche: '2026-11-30', personen: 10 },
    { woche: '2026-12-07', personen: 15 },
  ],
  mehrfach: 4,
};

const FEHLT: SuchenOhneTrefferResponse = {
  wochen: 1,
  mindestanzahl: 2,
  suchanfragen: [1, 2, 3, 4, 5, 6].map((i) => ({ text: `Beispiel-Aussage ${i}`, anzahl: 10 - i })),
};

describe('BilanzDashboardComponent', () => {
  let fixture: ComponentFixture<BilanzDashboardComponent>;
  let http: HttpTestingController;

  const anfrage = (pfad: string): TestRequest => http.expectOne((r) => r.url.endsWith(BASIS + pfad));
  const text = (sel: string): string => (fixture.nativeElement.querySelector(sel)?.textContent ?? '').replace(/\s+/g, ' ').trim();

  function allesBeantworten(tagesAntwort = tage(42, (i) => (i < 21 ? 30 : 10))) {
    anfrage('bilanz/tage').flush(tagesAntwort);
    anfrage('bilanz').flush(WOCHEN);
    anfrage('gepostet').flush(GEPOSTET);
    anfrage('teamlinks').flush(LINKS);
    anfrage('haeppchen-wiederkehr').flush(HAEPPCHEN);
    anfrage('suchen-ohne-treffer').flush(FEHLT);
    fixture.detectChanges();
  }

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [BilanzDashboardComponent],
      providers: [provideHttpClient(), provideHttpClientTesting(), provideNoopAnimations()],
    }).compileComponents();
    fixture = TestBed.createComponent(BilanzDashboardComponent);
    http = TestBed.inject(HttpTestingController);
    fixture.detectChanges();
  });

  afterEach(() => {
    fixture.destroy();
    http.verify();
  });

  it('fragt zwei gleich lange Zeiträume, die Wochen und nur freigegebene Suchen ohne Treffer', () => {
    expect(anfrage('bilanz/tage').request.params.get('tage')).toBe('42');
    expect(anfrage('bilanz').request.params.get('wochen')).toBe('8');
    expect(anfrage('teamlinks').request.params.get('tage')).toBe('15');
    expect(anfrage('haeppchen-wiederkehr').request.params.get('wochen')).toBe('6');
    const fehlt = anfrage('suchen-ohne-treffer').request.params;
    expect(fehlt.get('wochen')).toBe('1');
    expect(fehlt.get('nur_oeffentliche')).toBe('true');
    http.match(() => true).forEach((r) => r.flush({}));
  });

  it('zeigt fünf Bereiche mit Kopfzahl, Vergleich und Satz', () => {
    allesBeantworten();

    expect(fixture.nativeElement.querySelectorAll('section.bereich').length).toBe(5);
    expect(text('[data-testid="personen-median"]')).toBe('30');
    expect(text('[data-testid="personen-vergleich"]')).toContain('3×');
    // Bedeutung nie nur über Farbe: Pfeil als Zeichen
    expect(text('[data-testid="personen-vergleich"]')).toContain('▲');
    expect(text('[data-testid="personen-satz"]')).toContain('nicht addierbar');
    expect(fixture.nativeElement.querySelectorAll('[data-testid="personen-balken"]').length).toBe(21);
    expect(fixture.nativeElement.querySelectorAll('[data-testid="personen-balken"].laeuft').length).toBe(1);
  });

  it('Trichter mit gepostet aus /gepostet und dem größten Abbruch in Wort und Zeichen', () => {
    allesBeantworten();

    const stufen = Array.from(fixture.nativeElement.querySelectorAll('[data-testid="trichter-stufe"]')) as HTMLElement[];
    expect(stufen.length).toBe(4);
    expect(stufen[3].textContent).toContain('3');
    const abbruch = stufen.filter((s) => s.classList.contains('abbruch'));
    expect(abbruch.length).toBe(1);
    expect(abbruch[0].textContent).toContain('größter Abbruch');
  });

  it('Trichter der letzten Woche auf Wunsch', () => {
    allesBeantworten();
    fixture.componentInstance.trichterWoche = 1;
    fixture.detectChanges();

    expect(fixture.componentInstance.trichterDaten?.stufen[0].wert).toBe(300);
    expect(fixture.componentInstance.trichterDaten?.stufen[3].wert).toBe(1);
  });

  it('Links: Verlauf nur bei Teamlinks, inaktive leise', () => {
    allesBeantworten();

    const zeilen = Array.from(fixture.nativeElement.querySelectorAll('[data-testid="link-zeile"]')) as HTMLElement[];
    expect(zeilen.length).toBe(2);
    expect(zeilen[0].querySelectorAll('.mini .balken').length).toBe(3);
    expect(zeilen[1].classList).toContain('leise');
    expect(zeilen[1].textContent).toContain('Kontolink');
    expect(text('[data-testid="link-satz"]')).toContain('Erste Entdecker (5)');
  });

  it('Häppchen: Konten dieser Woche, Vergleich und Satz zur Wiederkehr', () => {
    allesBeantworten();

    expect(text('[data-testid="haeppchen-jetzt"]')).toBe('15');
    expect(text('[data-testid="wiederkehr-satz"]')).toContain('4 Personen haben');
    expect(text('[data-testid="bereich-wiederkehr"]')).toContain('auch ohne Konto: 40');
  });

  it('Was fehlt: höchstens fünf, Anteil und Satz', () => {
    allesBeantworten();

    expect(fixture.nativeElement.querySelectorAll('[data-testid="fehlt-eintrag"]').length).toBe(5);
    expect(text('[data-testid="ohne-treffer-jetzt"]')).toBe('10 %');
    expect(text('[data-testid="fehlt-satz"]')).toContain('−2 Punkte zur Vorwoche');
  });

  it('Zeitraumwechsel fragt sofort neu; eine späte Antwort zum alten Zeitraum zählt nicht', () => {
    allesBeantworten();
    fixture.componentInstance.tageWaehlen(14);
    fixture.detectChanges();

    const neu = anfrage('bilanz/tage');
    expect(neu.request.params.get('tage')).toBe('28');
    neu.flush(tage(42, () => 99));
    fixture.detectChanges();
    expect(fixture.componentInstance.personen).toBeNull();
  });

  it('ein Fehler lässt nur seinen Bereich warten, die anderen bleiben', () => {
    anfrage('bilanz/tage').flush('kaputt', { status: 500, statusText: 'Fehler' });
    anfrage('bilanz').flush(WOCHEN);
    anfrage('gepostet').flush(GEPOSTET);
    anfrage('teamlinks').flush(LINKS);
    anfrage('haeppchen-wiederkehr').flush(HAEPPCHEN);
    anfrage('suchen-ohne-treffer').flush(FEHLT);
    fixture.detectChanges();

    expect(text('[data-testid="bereich-personen"]')).toContain('gerade nicht erreichbar');
    expect(text('[data-testid="bereich-personen"]')).not.toContain('neu laden');
    expect(fixture.nativeElement.querySelectorAll('[data-testid="trichter-stufe"]').length).toBe(4);
  });
});
