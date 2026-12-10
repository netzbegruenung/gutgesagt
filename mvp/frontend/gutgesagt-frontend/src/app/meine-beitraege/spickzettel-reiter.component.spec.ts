import { ComponentFixture, TestBed } from '@angular/core/testing';
import { signal } from '@angular/core';
import { provideRouter } from '@angular/router';
import { Clipboard } from '@angular/cdk/clipboard';
import { of } from 'rxjs';

import { HaeppchenGeraet } from '../haeppchen/haeppchen-geraet';
import { HaeppchenService, SpickzettelRegel } from '../services/haeppchen.service';
import { MerklisteService } from '../services/merkliste.service';
import {
  SPICKZETTEL_TEXTE,
  SpickzettelReiterComponent,
  WIEDERHOLEN_KARTEN,
  spickzettelKarten,
  wiederholenRunde,
} from './spickzettel-reiter.component';

const KOSTEN: SpickzettelRegel = {
  regel: 'Sag, wofür du bist.',
  antwort: 'Die Wärmepumpe spart über die Jahre mehr, als sie kostet.',
  masche: 'Angst vor Kosten',
  masche_motiv: '💸',
};
const OHNE_MASCHE: SpickzettelRegel = { regel: 'Frag nach dem Wie.', antwort: 'Wie würdest du es lösen?', masche: null };

describe('spickzettelKarten', () => {
  it('verbindet die Regeln aus dem Browser mit Antwort und Masche, neueste zuerst', () => {
    const karten = spickzettelKarten(['  sag, WOFÜR du bist. ', 'Frag nach dem Wie.', 'Alte Regel'], [KOSTEN, OHNE_MASCHE]);

    expect(karten.map((k) => k.regel)).toEqual(['Alte Regel', 'Frag nach dem Wie.', '  sag, WOFÜR du bist. ']);
    // Der Server kennt die Regel nicht mehr: ohne Antwort und Masche, mit Masken-Motiv
    expect(karten[0]).toEqual({ regel: 'Alte Regel', antwort: null, masche: null, motiv: '🎭' });
    expect(karten[1].masche).toBeNull();
    expect(karten[2]).toEqual({ regel: '  sag, WOFÜR du bist. ', antwort: KOSTEN.antwort, masche: 'Angst vor Kosten', motiv: '💸' });
  });
});

describe('wiederholenRunde', () => {
  it('nimmt nur Karten mit Masche und Antwort, höchstens fünf', () => {
    const viele = Array.from({ length: 8 }, (_, i) => ({ regel: `R${i}`, antwort: 'B', masche: 'M', motiv: '🎭' }));
    const runde = wiederholenRunde([...viele, { regel: 'ohne', antwort: 'B', masche: null, motiv: '🎭' }], () => 0);

    expect(runde.length).toBe(WIEDERHOLEN_KARTEN);
    expect(runde.some((k) => k.regel === 'ohne')).toBeFalse();
    expect(wiederholenRunde([{ regel: 'ohne', antwort: null, masche: 'M', motiv: '🎭' }])).toEqual([]);
  });
});

describe('SpickzettelReiterComponent', () => {
  let fixture: ComponentFixture<SpickzettelReiterComponent>;
  let regeln: string[];
  let kopieren: jasmine.Spy;
  const merklisteAn = signal(true);

  async function erstellen(): Promise<HTMLElement> {
    await TestBed.configureTestingModule({
      imports: [SpickzettelReiterComponent],
      providers: [
        provideRouter([]),
        { provide: HaeppchenGeraet, useValue: { regeln: () => regeln } },
        { provide: HaeppchenService, useValue: { regeln: () => of([KOSTEN, OHNE_MASCHE]) } },
        { provide: MerklisteService, useValue: { an: merklisteAn.asReadonly() } },
        { provide: Clipboard, useValue: { copy: kopieren } },
      ],
    }).compileComponents();
    fixture = TestBed.createComponent(SpickzettelReiterComponent);
    fixture.detectChanges();
    return fixture.nativeElement as HTMLElement;
  }

  beforeEach(() => {
    regeln = ['Sag, wofür du bist.', 'Frag nach dem Wie.'];
    kopieren = jasmine.createSpy('copy').and.returnValue(true);
    merklisteAn.set(true);
  });

  it('zeigt je Regel eine Karte mit Masche, Antwort und Kopieren', async () => {
    const el = await erstellen();

    const karten = el.querySelectorAll('[data-testid="spickzettel-karte"]');
    expect(karten.length).toBe(2);
    expect(karten[1].textContent).toContain('Angst vor Kosten');
    expect(karten[1].textContent).toContain(KOSTEN.antwort);

    (karten[1].querySelector('.kopier') as HTMLButtonElement).click();
    fixture.detectChanges();
    expect(kopieren).toHaveBeenCalledWith(KOSTEN.antwort);
    expect(karten[1].textContent).toContain(SPICKZETTEL_TEXTE.kopiert);
  });

  it('wiederholt wie Karteikarten: erst die Masche, nach dem Aufdecken die Regel', async () => {
    const el = await erstellen();

    (el.querySelector('[data-testid="wiederholen-knopf"]') as HTMLButtonElement).click();
    fixture.detectChanges();
    const karte = el.querySelector('[data-testid="wiederholen"]')!;
    expect(karte.textContent).toContain('Angst vor Kosten');
    expect(el.querySelector('[data-testid="wiederholen-antwort"]')).toBeNull();

    (el.querySelector('[data-testid="aufdecken"]') as HTMLButtonElement).click();
    fixture.detectChanges();
    expect(el.querySelector('[data-testid="wiederholen-antwort"]')!.textContent).toContain(KOSTEN.regel);

    // Eine Karte mit Masche: „Fertig“ führt zurück zur Liste
    (el.querySelector('[data-testid="wiederholen"] .knopf') as HTMLButtonElement).click();
    fixture.detectChanges();
    expect(el.querySelector('[data-testid="wiederholen"]')).toBeNull();
    expect(el.querySelectorAll('[data-testid="spickzettel-karte"]').length).toBe(2);
  });

  it('führt den Fokus durch die Runde und zurück auf „Wiederholen“ (WCAG 2.4.3)', async () => {
    const el = await erstellen();
    document.body.appendChild(el);

    (el.querySelector('[data-testid="wiederholen-knopf"]') as HTMLButtonElement).click();
    fixture.detectChanges();
    await fixture.whenStable();
    expect(document.activeElement?.classList.contains('frage')).toBeTrue();
    expect(el.textContent).toContain('Karte 1 von 1');

    (el.querySelector('[data-testid="aufdecken"]') as HTMLButtonElement).click();
    fixture.detectChanges();
    await fixture.whenStable();
    expect(document.activeElement?.getAttribute('data-testid')).toBe('wiederholen-antwort');

    (el.querySelector('[data-testid="beenden"]') as HTMLButtonElement).click();
    fixture.detectChanges();
    await fixture.whenStable();
    expect(document.activeElement?.getAttribute('data-testid')).toBe('wiederholen-knopf');
    el.remove();
  });

  it('leer: lädt zum Häppchen ein; der Weg zu „Gemerkt“ nur mit Merkliste', async () => {
    regeln = [];
    merklisteAn.set(false);
    const el = await erstellen();

    expect(el.querySelector('[data-testid="spickzettel-leer"]')).not.toBeNull();
    expect(el.querySelector('[data-testid="wiederholen-knopf"]')).toBeNull();
    expect(el.querySelector('[data-testid="zu-gemerkt"]')).toBeNull();

    merklisteAn.set(true);
    fixture.detectChanges();
    const zuGemerkt = jasmine.createSpy('zuGemerkt');
    fixture.componentInstance.zuGemerkt.subscribe(zuGemerkt);
    (el.querySelector('[data-testid="zu-gemerkt"]') as HTMLButtonElement).click();
    expect(zuGemerkt).toHaveBeenCalled();
  });
});
