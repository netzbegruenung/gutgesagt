import { ComponentFixture, TestBed, fakeAsync, tick } from '@angular/core/testing';
import { ActivatedRoute, Router, convertToParamMap, provideRouter } from '@angular/router';
import { MatSnackBar } from '@angular/material/snack-bar';
import { Observable, of, throwError } from 'rxjs';

import { HaeppchenComponent } from './haeppchen.component';
import { HaeppchenEinstiegComponent } from './haeppchen-einstieg.component';
import { HAEPPCHEN_SCHLUESSEL, HaeppchenGeraet } from './haeppchen-geraet';
import { WOCHE, woche } from './haeppchen-test-daten';
import { HaeppchenService, HaeppchenWoche } from '../services/haeppchen.service';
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

  function starten(): void {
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
  });
  afterEach(() => localStorage.removeItem(HAEPPCHEN_SCHLUESSEL));

  it('zeigt beim Wählen Aussage, Frage und drei Antworten, Schritt 1 von 3', () => {
    starten();
    expect(text(el, '[data-testid="aussage"]')).toBe('„Die Wärmepumpe ist ein teurer Zwang.“');
    expect(text(el, 'h1')).toBe('Was wirkt?');
    expect(el.querySelectorAll('[data-testid="kandidat"]').length).toBe(3);
    expect(el.querySelector('.pfad')?.getAttribute('aria-label')).toBe('Schritt 1 von 3');
    expect(el.querySelector('.quelle-marke')?.getAttribute('aria-label')).toBe('mit Quelle');
  });

  it('richtig getippt: „Genau“, beste grün, Knopf „Weiter“', () => {
    starten();
    klick('[data-testid="kandidat"]', 1);
    expect(text(el, '[data-testid="ergebnis-kopf"]')).toBe('✅Genau: B wirkt');
    const zeilen = el.querySelectorAll('[data-testid="ergebnis"]');
    expect(zeilen[1].classList).toContain('beste');
    expect(zeilen[1].textContent).toContain('dein Tipp');
    expect(el.querySelector('.daneben')).toBeNull();
    expect(text(el, '[data-testid="weiter"]')).toBe('Weiter');
    expect(el.querySelector('.pfad')?.getAttribute('aria-label')).toBe('Schritt 2 von 3');
  });

  it('daneben getippt: ehrlich, eigene Karte gestrichelt, „Verstanden, weiter“, kein Jubel', () => {
    starten();
    klick('[data-testid="kandidat"]', 2);
    expect(text(el, '[data-testid="ergebnis-kopf"]')).toBe('🤔Knapp daneben: B wirkt besser');
    const zeilen = el.querySelectorAll('[data-testid="ergebnis"]');
    expect(zeilen[2].classList).toContain('daneben');
    expect(zeilen[2].textContent).toContain('dein Tipp');
    expect(zeilen[1].classList).toContain('beste');
    expect(text(el, '[data-testid="weiter"]')).toBe('Verstanden, weiter');
    expect(el.textContent).not.toContain('falsch');
  });

  it('überspringen: neutral, ohne Tipp', () => {
    starten();
    klick('[data-testid="ueberspringen"]');
    expect(text(el, '[data-testid="ergebnis-kopf"]')).toBe('💡B wirkt am besten');
    expect(el.textContent).not.toContain('dein Tipp');
  });

  it('„Warum wirkt das?“ klappt Erklärung mit Begriff und Quelle auf', () => {
    starten();
    klick('[data-testid="kandidat"]', 1);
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
    klick('[data-testid="kandidat"]', 0);
    klick('[data-testid="weiter"]');
    expect(text(el, 'h1')).toBe('🥨 Geschafft');
    expect(text(el, '[data-testid="spickzettel"]')).toBe('📌 Neu im Spickzettel · 1 von 6');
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
    klick('[data-testid="kandidat"]', 0);
    klick('[data-testid="weiter"]');
    expect(gezaehlt).not.toHaveBeenCalled();
  });

  it('ohne Bild 2: „Noch eins?“ unter der Merke-Karte und „Neues Häppchen ab Montag“', () => {
    starten();
    const router = TestBed.inject(Router);
    spyOn(router, 'navigate').and.resolveTo(true);
    klick('[data-testid="kandidat"]', 1);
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
    klick('[data-testid="kandidat"]', 1);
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
    klick('[data-testid="kandidat"]', 2);
    klick('[data-testid="spaeter"]');
    expect(router.navigateByUrl).toHaveBeenCalled();
    expect(snack.open).toHaveBeenCalledWith('Gemerkt. Du machst genau da weiter, wo du warst.', 'OK', jasmine.any(Object));
    expect(TestBed.inject(HaeppchenGeraet).spaeter(WOCHE)).toEqual({ woche: WOCHE, art: 'antworten', schritt: 'verstehen', tipp: 'c' });

    fixture.destroy();
    fixture = TestBed.createComponent(HaeppchenComponent);
    el = fixture.nativeElement;
    fixture.detectChanges();
    expect(text(el, '[data-testid="ergebnis-kopf"]')).toBe('🤔Knapp daneben: B wirkt besser');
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
