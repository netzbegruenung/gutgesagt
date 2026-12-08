import { reihenfolge } from './haeppchen-reihe';
import { WritableSignal, signal } from '@angular/core';
import { HaeppchenBelohnung } from './haeppchen-belohnung';
import { HaeppchenStand } from '../services/haeppchen.service';
import { MeinTeam } from '../services/teams.service';
import { RanglistenPlatz } from '../services/rangliste.service';
import { ComponentFixture, TestBed, fakeAsync, tick } from '@angular/core/testing';
import { ActivatedRoute, Router, convertToParamMap, provideRouter } from '@angular/router';
import { MatSnackBar } from '@angular/material/snack-bar';
import { Observable, of, throwError } from 'rxjs';

import { HaeppchenComponent } from './haeppchen.component';
import { HaeppchenEinstiegComponent } from './haeppchen-einstieg.component';
import { HAEPPCHEN_SCHLUESSEL, HaeppchenGeraet } from './haeppchen-geraet';
import { WOCHE, woche } from './haeppchen-test-daten';
import { HAEPPCHEN_ARTEN, HaeppchenArt, HaeppchenService, HaeppchenWoche } from '../services/haeppchen.service';
import { HAEPPCHEN_GERAET } from '../shared/geraetespeicher-schalter';

function text(el: HTMLElement, selektor: string): string {
  return (el.querySelector(selektor)?.textContent ?? '').replace(/\s+/g, ' ').trim();
}

describe('HaeppchenComponent: wählen, verstehen, merken', () => {
  let fixture: ComponentFixture<HaeppchenComponent>;
  let el: HTMLElement;
  let antwort: Observable<HaeppchenWoche | null>;
  let snack: jasmine.SpyObj<MatSnackBar>;
  let art: string | null;
  let gezaehlt: jasmine.Spy;
  let belohnung: {
    laedt: WritableSignal<boolean>;
    stand: WritableSignal<HaeppchenStand | null>;
    team: WritableSignal<MeinTeam | null>;
    rang: WritableSignal<{ oben: RanglistenPlatz[]; eigener: RanglistenPlatz | null } | null>;
    sammelt: () => boolean;
    melden: jasmine.Spy;
  };

  function starten(): void {
    TestBed.overrideComponent(HaeppchenComponent, { set: { providers: [{ provide: HaeppchenBelohnung, useValue: belohnung }] } });
    TestBed.configureTestingModule({
      imports: [HaeppchenComponent],
      providers: [
        provideRouter([]),
        { provide: HaeppchenService, useValue: { woche: () => antwort, gezaehlt } },
        { provide: MatSnackBar, useValue: snack },
        { provide: HAEPPCHEN_GERAET, useValue: true },
        { provide: ActivatedRoute, useValue: { snapshot: { queryParamMap: convertToParamMap(art ? { art } : {}) } } },
      ],
    });
    fixture = TestBed.createComponent(HaeppchenComponent);
    el = fixture.nativeElement;
    fixture.detectChanges();
  }

  function klick(selektor: string, nr = 0): void {
    (el.querySelectorAll(selektor)[nr] as HTMLElement).click();
    fixture.detectChanges();
  }

  beforeEach(() => {
    localStorage.removeItem(HAEPPCHEN_SCHLUESSEL);
    antwort = of(woche());
    snack = jasmine.createSpyObj<MatSnackBar>('MatSnackBar', ['open']);
    art = null;
    gezaehlt = jasmine.createSpy('gezaehlt').and.returnValue(of(undefined));
    const stand = signal<HaeppchenStand | null>(null);
    belohnung = {
      laedt: signal(false),
      stand,
      team: signal<MeinTeam | null>(null),
      rang: signal(null),
      sammelt: () => !!stand()?.sammelt,
      melden: jasmine.createSpy('melden'),
    };
  });

  it('Punkte: meldet Woche, Art und ob der erste Tipp der beste war, zeigt +15 und Bild 2 mit Team und Meilenstein', () => {
    starten();
    klick('[data-testid="kandidat"]', nr('b'));
    belohnung.stand.set({
      sammelt: true, punkte_dazu: 15, punkte_woche: 55, punkte_beste: 15, punkte_dranbleiben: 5, haeppchen_gesamt: 3,
      meilenstein_name: 'Drei Häppchen', meilenstein_schwelle: 3, meilenstein_neu: true, erledigt_diese_woche: ['antworten'],
    });
    belohnung.team.set({
      id: 't1', team_name: 'Bayreuth', motiv: 'sonnenblume', motiv_name: null, saison: '2026', nummer: 3, eingetreten_am: '2026-11-01',
      aktuelle_saison: true, wirkung: { woche: '2026-11-30', waechst_noch: false, beitraege: 'rund 20', bewertungen: null, gepostet: null, haeppchen: 'rund 10' },
      haeppchen_ziel: { ziel: 6, vorige_geschafft: true },
    });
    belohnung.rang.set({ oben: [{ platz: 1, name: 'Flinke Amsel 42', punkte: 410, ich: false }], eigener: { platz: 18, name: 'Dachs 5', punkte: 125, ich: true } });
    klick('[data-testid="weiter"]');
    expect(belohnung.melden).toHaveBeenCalledWith(WOCHE, 'antworten', true);
    expect(text(el, '[data-testid="punkte-chip"]')).toBe('⭐+15 Punkte');
    expect(text(el, '[data-testid="punkte-laut"]')).toBe('15 Punkte dazu, diese Woche 55. Neuer Meilenstein: Drei Häppchen.');
    klick('[data-testid="weiter"]');
    expect(text(el, '[data-testid="team-ziel"]')).toContain('🎯 Ziel diese Woche: 6 Häppchen');
    expect(text(el, '[data-testid="team-vorige"]')).toContain('Letzte Woche Häppchen-Ziel geschafft: rund 10 Häppchen.');
    expect(el.textContent).toContain('nie gegen andere Teams');
    expect(el.querySelectorAll('[data-testid="rang-mini"] li').length).toBe(3);
    expect(text(el, '[data-testid="meilenstein"]')).toContain('Meilenstein geschafft: Drei Häppchen');
    expect(text(el, 'h1')).toContain('Dein Häppchen zählt fürs Team.');
    expect(text(el, '[data-testid="rang-mini"] h2')).toContain('Saison-Rangliste');
    expect(el.querySelector('[data-testid="team-karte"] [data-testid="rang-mini"]')).toBeNull();
    expect(el.querySelector('[data-testid="geuebt"]')).toBeNull();
    expect(el.querySelector('[data-testid="noch-eins"]')).not.toBeNull();
  });

  it('Team-Ziel der Vorwoche nicht für Neue, die erst diese Woche beigetreten sind', () => {
    starten();
    klick('[data-testid="kandidat"]', nr('b'));
    belohnung.stand.set({
      sammelt: false, punkte_dazu: 0, punkte_woche: null, punkte_beste: 0, punkte_dranbleiben: 0, haeppchen_gesamt: 0,
      meilenstein_name: 'Drei Häppchen', meilenstein_schwelle: 3, meilenstein_neu: false, erledigt_diese_woche: [],
    });
    belohnung.team.set({
      id: 't1', team_name: 'Bayreuth', motiv: null, motiv_name: null, saison: '2026', nummer: 3, eingetreten_am: '2026-12-08',
      aktuelle_saison: true, wirkung: { woche: '2026-11-30', waechst_noch: false, beitraege: null, bewertungen: null, gepostet: null, haeppchen: 'rund 10' },
      haeppchen_ziel: { ziel: 3, vorige_geschafft: true },
    });
    klick('[data-testid="weiter"]');
    klick('[data-testid="weiter"]');
    expect(el.querySelector('[data-testid="team-vorige"]')).toBeNull();
    expect(el.querySelector('[data-testid="team-ziel"]')).not.toBeNull();
  });

  it('Spielgefühl Aus, aber im Team: keine Punkte, Bild 2 mit Team', () => {
    starten();
    klick('[data-testid="kandidat"]', nr('c'));
    belohnung.stand.set({
      sammelt: false, punkte_dazu: 0, punkte_woche: null, punkte_beste: 0, punkte_dranbleiben: 0, haeppchen_gesamt: 0,
      meilenstein_name: 'Drei Häppchen', meilenstein_schwelle: 3, meilenstein_neu: false, erledigt_diese_woche: [],
    });
    belohnung.team.set({
      id: 't1', team_name: 'Bayreuth', motiv: null, motiv_name: null, saison: '2026', nummer: 3, eingetreten_am: '2026-11-01',
      aktuelle_saison: true, wirkung: { woche: '2026-11-30', waechst_noch: true, beitraege: null, bewertungen: null, gepostet: null },
    });
    klick('[data-testid="weiter"]');
    expect(belohnung.melden).toHaveBeenCalledWith(WOCHE, 'antworten', false);
    expect(el.querySelector('[data-testid="punkte-chip"]')).toBeNull();
    klick('[data-testid="weiter"]');
    expect(text(el, '[data-testid="team-waechst"]')).toContain('Euer Team wächst noch');
    expect(el.querySelector('[data-testid="meilenstein"]')).toBeNull();
    expect(el.querySelector('[data-testid="rang-mini"]')).toBeNull();
  });
  afterEach(() => localStorage.removeItem(HAEPPCHEN_SCHLUESSEL));

  /** Stelle und angezeigter Buchstabe eines Inhaltsschlüssels in der gemischten Reihe */
  const nr = (b: 'a' | 'b' | 'c', a: HaeppchenArt = 'antworten') => reihenfolge(WOCHE, a).indexOf(b);
  const zeichen = (b: 'a' | 'b' | 'c', a: HaeppchenArt = 'antworten') => 'ABC'[nr(b, a)];

  it('mischt die Reihe fest je Woche und Art, je Art an anderer Stelle', () => {
    const stellen = HAEPPCHEN_ARTEN.map((a) => reihenfolge(WOCHE, a).indexOf('b'));
    expect(new Set(stellen).size).toBe(3);
    expect(reihenfolge(WOCHE, 'antworten')).toEqual(reihenfolge(WOCHE, 'antworten'));
  });

  it('zeigt beim Wählen Aussage, Frage und drei Antworten, Schritt 1 von 3', () => {
    starten();
    expect(text(el, '[data-testid="aussage"]')).toBe('„Die Wärmepumpe ist ein teurer Zwang.“');
    expect(text(el, 'h1')).toBe('Was wirkt?');
    expect(el.querySelectorAll('[data-testid="kandidat"]').length).toBe(3);
    expect(el.querySelector('.pfad')?.getAttribute('aria-label')).toBe('Schritt 1 von 3');
    // Kein 🔗: es verriet die beste Antwort
    expect(el.querySelector('.quelle-marke')).toBeNull();
  });

  it('richtig getippt: „Genau“, beste grün, Knopf „Weiter“', () => {
    starten();
    klick('[data-testid="kandidat"]', nr('b'));
    expect(text(el, '[data-testid="ergebnis-kopf"]')).toBe(`✅Genau: ${zeichen('b')} wirkt`);
    const zeilen = el.querySelectorAll('[data-testid="ergebnis"]');
    expect(zeilen[nr('b')].classList).toContain('beste');
    expect(zeilen[nr('b')].textContent).toContain('dein Tipp');
    expect(el.querySelector('.daneben')).toBeNull();
    expect(text(el, '[data-testid="weiter"]')).toBe('Weiter');
    expect(el.querySelector('.pfad')?.getAttribute('aria-label')).toBe('Schritt 2 von 3');
  });

  it('daneben getippt: ehrlich, eigene Karte gestrichelt, „Verstanden, weiter“, kein Jubel', () => {
    starten();
    klick('[data-testid="kandidat"]', nr('c'));
    expect(text(el, '[data-testid="ergebnis-kopf"]')).toBe(`🤔Knapp daneben: ${zeichen('b')} wirkt besser`);
    const zeilen = el.querySelectorAll('[data-testid="ergebnis"]');
    expect(zeilen[nr('c')].classList).toContain('daneben');
    expect(zeilen[nr('c')].textContent).toContain('dein Tipp');
    expect(zeilen[nr('b')].classList).toContain('beste');
    expect(text(el, '[data-testid="weiter"]')).toBe('Verstanden, weiter');
    expect(el.textContent).not.toContain('falsch');
  });

  it('überspringen: neutral, ohne Tipp', () => {
    starten();
    klick('[data-testid="ueberspringen"]');
    expect(text(el, '[data-testid="ergebnis-kopf"]')).toBe(`💡${zeichen('b')} wirkt am besten`);
    expect(el.textContent).not.toContain('dein Tipp');
  });

  it('„Warum wirkt das?“ klappt Erklärung mit Begriff und Quelle auf', () => {
    starten();
    klick('[data-testid="kandidat"]', nr('b'));
    const warum = el.querySelector('[data-testid="warum"]') as HTMLDetailsElement;
    expect(warum.open).toBeFalse();
    expect(text(el, '.warum-knopf')).toBe('💡 Warum wirkt das?');
    (warum.querySelector('summary') as HTMLElement).click();
    expect(warum.open).toBeTrue();
    const absaetze = warum.querySelectorAll('.innen p');
    expect(absaetze[0].textContent).toContain('Hoffnung statt Kritik.');
    expect(absaetze.length).toBe(3);
    expect(text(warum, '.quelle')).toBe('Quelle: Cheatsheet Kommunikationspsychologie Grundlagen');
  });

  it('merken: Regel in den Spickzettel, N von M, „So klingt das“ mit der besten Antwort', () => {
    starten();
    klick('[data-testid="kandidat"]', nr('a'));
    klick('[data-testid="weiter"]');
    expect(text(el, 'h1')).toBe('🥨 Geschafft');
    expect(text(el, '[data-testid="spickzettel"]')).toContain('📌 Neu im Spickzettel · 1 von 6');
    // Antippbar: öffnet die geübten Regeln aus dem Browser
    klick('[data-testid="spickzettel"]');
    expect(text(el, '[data-testid="spickzettel-liste"]')).toBe('🌱 Sag, wofür du bist.');
    expect(el.querySelector('[data-testid="zur-suche"]')?.getAttribute('href')).toBe('/#suchen');
    expect(el.textContent).toContain('So klingt das: „Hält warm. Mit Förderung oft billiger als Gas.“');
    expect(TestBed.inject(HaeppchenGeraet).erledigt(WOCHE)).toEqual(['antworten']);
    // Messung (#935): genau einmal je Woche und Art, nur Woche und Art
    expect(gezaehlt).toHaveBeenCalledOnceWith(WOCHE, 'antworten');
    // Kein Kopieren und kein Posten im Häppchen
    expect(el.textContent).not.toContain('Kopieren');
    expect(el.querySelector('.spaeter')).toBeNull();
  });

  it('Messung: ein zweites Mal dieselbe Art zählt nicht noch einmal', () => {
    localStorage.setItem(HAEPPCHEN_SCHLUESSEL, JSON.stringify({ regeln: [], erledigt: { [WOCHE]: ['antworten'] }, spaeter: null }));
    art = 'antworten';
    starten();
    klick('[data-testid="kandidat"]', nr('a'));
    klick('[data-testid="weiter"]');
    expect(gezaehlt).not.toHaveBeenCalled();
  });

  it('ohne Bild 2: „Noch eins?“ unter der Merke-Karte und „Neues Häppchen ab Montag“', () => {
    starten();
    const router = TestBed.inject(Router);
    spyOn(router, 'navigate').and.resolveTo(true);
    klick('[data-testid="kandidat"]', nr('b'));
    klick('[data-testid="weiter"]');
    expect(text(el, 'h1')).toBe('🥨 Geschafft');
    expect(el.querySelector('[data-testid="weiter"]')).toBeNull();
    expect(text(el, '[data-testid="noch-eins"]')).toBe('Noch eins? ❓ Nachfragen üben');
    expect(el.textContent).toContain('Neues Häppchen ab Montag');
    klick('[data-testid="noch-eins"]');
    expect(text(el, 'h1')).toBe('Was öffnet?');
    expect(router.navigate).toHaveBeenCalledWith([], jasmine.objectContaining({ queryParams: { art: 'nachfragen' } }));
  });

  it('ohne weitere Art: zur Startseite', () => {
    antwort = of(woche('antworten'));
    starten();
    klick('[data-testid="kandidat"]', nr('b'));
    klick('[data-testid="weiter"]');
    expect(el.querySelector('[data-testid="noch-eins"]')).toBeNull();
    expect(el.querySelector('[data-testid="zur-startseite"]')).not.toBeNull();
  });

  it('Einladen: die Aussage ist der eigene Entwurf', () => {
    antwort = of(woche('einladen'));
    starten();
    expect(el.querySelector('.blase-zeile.du')).not.toBeNull();
    expect(text(el, 'h1')).toBe('Was lädt ein?');
  });

  it('„Später“ merkt Schritt und Tipp und führt zur Startseite; zurück an derselben Stelle', () => {
    starten();
    const router = TestBed.inject(Router);
    spyOn(router, 'navigateByUrl').and.resolveTo(true);
    klick('[data-testid="kandidat"]', nr('c'));
    klick('[data-testid="spaeter"]');
    expect(router.navigateByUrl).toHaveBeenCalled();
    expect(snack.open).toHaveBeenCalledWith('Gemerkt. Du machst genau da weiter, wo du warst.', 'OK', jasmine.any(Object));
    expect(TestBed.inject(HaeppchenGeraet).spaeter(WOCHE)).toEqual({ woche: WOCHE, art: 'antworten', schritt: 'verstehen', tipp: 'c' });

    fixture.destroy();
    fixture = TestBed.createComponent(HaeppchenComponent);
    el = fixture.nativeElement;
    fixture.detectChanges();
    expect(text(el, '[data-testid="ergebnis-kopf"]')).toBe(`🤔Knapp daneben: ${zeichen('b')} wirkt besser`);
  });

  it('Art aus der Adresse', () => {
    art = 'nachfragen';
    starten();
    expect(text(el, 'h1')).toBe('Was öffnet?');
  });

  it('ohne Häppchen: ein ruhiger Hinweis', () => {
    antwort = of(null);
    starten();
    expect(el.querySelector('[data-testid="leer"]')).not.toBeNull();
  });

  it('Ladefehler: Hinweis ohne „neu laden“', fakeAsync(() => {
    antwort = throwError(() => ({ status: 500 }));
    starten();
    expect(el.textContent).toContain('versucht es weiter');
    expect(el.textContent).not.toContain('neu laden');
    fixture.destroy();
    tick(120_000);
  }));
});

describe('HaeppchenEinstiegComponent: Aussage der Woche auf der Startseite', () => {
  let zuletzt: ComponentFixture<HaeppchenEinstiegComponent>;
  let antwort: Observable<HaeppchenWoche | null>;

  function starten(): HTMLElement {
    TestBed.configureTestingModule({
      imports: [HaeppchenEinstiegComponent],
      providers: [
        provideRouter([]),
        { provide: HaeppchenService, useValue: { woche: () => antwort } },
        { provide: HAEPPCHEN_GERAET, useValue: true },
      ],
    });
    const fixture = TestBed.createComponent(HaeppchenEinstiegComponent);
    fixture.detectChanges();
    zuletzt = fixture;
    return fixture.nativeElement;
  }

  beforeEach(() => localStorage.removeItem(HAEPPCHEN_SCHLUESSEL));
  afterEach(() => localStorage.removeItem(HAEPPCHEN_SCHLUESSEL));

  it('ohne Häppchen keine Karte', fakeAsync(() => {
    antwort = of(null);
    const el = starten();
    expect(el.querySelector('[data-testid="haeppchen-einstieg"]')).toBeNull();
    TestBed.resetTestingModule();
    tick(10 * 60_000);
  }));

  it('mit Häppchen: Aussage groß und genau ein Knopf', fakeAsync(() => {
    antwort = of(woche());
    const el = starten();
    expect(text(el, '.etikett')).toBe('Diese Woche liest du oft');
    expect(text(el, 'h2')).toBe('„Die Wärmepumpe ist ein teurer Zwang.“');
    const knoepfe = el.querySelectorAll('a, button');
    expect(knoepfe.length).toBe(1);
    expect(text(el, '[data-testid="haeppchen-knopf"]')).toBe('🥨 In 1 Minute kontern üben');
    expect(knoepfe[0].getAttribute('href')).toBe('/haeppchen?art=antworten');
    TestBed.resetTestingModule();
    tick(10 * 60_000);
  }));

  it('alles geübt: „Diese Woche geschafft“ mit Spickzettel, kein Neustart', fakeAsync(() => {
    antwort = of(woche());
    localStorage.setItem(
      HAEPPCHEN_SCHLUESSEL,
      JSON.stringify({ regeln: ['🌱 Sag, wofür du bist.'], erledigt: { [WOCHE]: ['antworten', 'nachfragen'] }, spaeter: null }),
    );
    const el = starten();
    expect(el.querySelector('[data-testid="haeppchen-knopf"]')).toBeNull();
    expect(text(el, 'h2')).toBe('✅ Diese Woche geschafft');
    expect(el.textContent).toContain('Neues Häppchen ab Montag');
    (el.querySelector('[data-testid="spickzettel"]') as HTMLButtonElement).click();
    zuletzt.detectChanges();
    expect(text(el, '[data-testid="spickzettel-liste"]')).toBe('🌱 Sag, wofür du bist.');
    TestBed.resetTestingModule();
    tick(10 * 60_000);
  }));

  it('nach „Später“: „Weiterüben: noch N Schritte“ zur gemerkten Art', fakeAsync(() => {
    antwort = of(woche());
    localStorage.setItem(
      HAEPPCHEN_SCHLUESSEL,
      JSON.stringify({ regeln: [], erledigt: {}, spaeter: { woche: WOCHE, art: 'nachfragen', schritt: 'verstehen', tipp: 'a' } }),
    );
    const el = starten();
    expect(text(el, '[data-testid="haeppchen-knopf"]')).toBe('🥨 Weiterüben: noch 2 Schritte');
    expect(el.querySelector('a')?.getAttribute('href')).toBe('/haeppchen?art=nachfragen');
    expect(text(el, 'h2')).toBe('„Aussage nachfragen“');
    TestBed.resetTestingModule();
    tick(10 * 60_000);
  }));

  it('Antworten geübt: Karte zeigt die Aussage der nächsten Art, Knopf führt dorthin', fakeAsync(() => {
    antwort = of(woche());
    localStorage.setItem(
      HAEPPCHEN_SCHLUESSEL,
      JSON.stringify({ regeln: [], erledigt: { [WOCHE]: ['antworten'] }, spaeter: null }),
    );
    const el = starten();
    expect(text(el, 'h2')).toBe('„Aussage nachfragen“');
    expect(el.querySelector('a')?.getAttribute('href')).toBe('/haeppchen?art=nachfragen');
    TestBed.resetTestingModule();
    tick(10 * 60_000);
  }));
});
