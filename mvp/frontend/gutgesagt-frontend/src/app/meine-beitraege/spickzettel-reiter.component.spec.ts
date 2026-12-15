import { ComponentFixture, TestBed } from '@angular/core/testing';
import { signal } from '@angular/core';
import { provideRouter } from '@angular/router';
import { Clipboard } from '@angular/cdk/clipboard';
import { of, throwError } from 'rxjs';

import { HaeppchenGeraet } from '../haeppchen/haeppchen-geraet';
import { HaeppchenService, SpickzettelRegel } from '../services/haeppchen.service';
import { MerklisteService } from '../services/merkliste.service';
import { KontoEintrag, SpickzettelKontoService } from '../services/spickzettel-konto.service';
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
const OHNE_MASCHE: SpickzettelRegel = { regel: 'Frag nach dem Wie.', antwort: 'Wie würdest du es lösen?', masche: null, woche: '2026-12-07', art: 'nachfragen' };
const IM_KONTO: KontoEintrag = {
  woche: '2026-11-30',
  art: 'antworten',
  tag: '2026-12-02',
  regel: 'Sag, wofür du bist.',
  antwort: KOSTEN.antwort,
  masche: 'Angst vor Kosten',
  masche_motiv: '💸',
};

describe('spickzettelKarten', () => {
  it('verbindet die Regeln aus dem Browser mit Antwort und Masche, neueste zuerst', () => {
    const karten = spickzettelKarten(['  sag, WOFÜR du bist. ', 'Frag nach dem Wie.', 'Alte Regel'], [KOSTEN, OHNE_MASCHE]);

    expect(karten.map((k) => k.regel)).toEqual(['Alte Regel', 'Frag nach dem Wie.', '  sag, WOFÜR du bist. ']);
    // Der Server kennt die Regel nicht mehr: ohne Antwort und Masche, mit Masken-Motiv
    expect(karten[0]).toEqual({ regel: 'Alte Regel', antwort: null, masche: null, motiv: '🎭', konto: [], geraet: true, herkunft: null });
    expect(karten[1].masche).toBeNull();
    expect(karten[1].herkunft).toEqual({ woche: '2026-12-07', art: 'nachfragen' });
    expect(karten[2]).toEqual({
      regel: '  sag, WOFÜR du bist. ',
      antwort: KOSTEN.antwort,
      masche: 'Angst vor Kosten',
      motiv: '💸',
      konto: [],
      geraet: true,
      herkunft: null,
    });
  });

  it('zeigt Einträge im Konto zuerst, je Regel eine Karte, ohne Doppel aus dem Browser', () => {
    const zweites: KontoEintrag = { ...IM_KONTO, woche: '2026-12-07', art: 'einladen' };
    const karten = spickzettelKarten(['Sag, wofür du bist.', 'Frag nach dem Wie.'], [KOSTEN, OHNE_MASCHE], [IM_KONTO, zweites]);

    expect(karten.map((k) => k.regel)).toEqual(['Sag, wofür du bist.', 'Frag nach dem Wie.']);
    expect(karten[0].konto).toEqual([
      { woche: '2026-11-30', art: 'antworten' },
      { woche: '2026-12-07', art: 'einladen' },
    ]);
    expect(karten[0].geraet).toBeTrue();
    expect(karten[1].konto).toEqual([]);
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
  const kontoBereit = signal(false);
  const abgelehnt = signal(false);
  let kontoListe: KontoEintrag[];
  const schalterAn = signal(true);
  let konto: {
    schalterAn: () => boolean;
    bereit: () => boolean;
    uebernahmeAbgelehnt: () => boolean;
    ablehnen: jasmine.Spy;
    laden: jasmine.Spy;
    uebernehmen: jasmine.Spy;
    entfernen: jasmine.Spy;
  };
  let geraet: { regeln: () => string[]; regelEntfernen: jasmine.Spy };

  async function erstellen(): Promise<HTMLElement> {
    await TestBed.configureTestingModule({
      imports: [SpickzettelReiterComponent],
      providers: [
        provideRouter([]),
        { provide: HaeppchenGeraet, useValue: geraet },
        { provide: SpickzettelKontoService, useValue: konto },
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
    kontoBereit.set(false);
    abgelehnt.set(false);
    kontoListe = [];
    geraet = {
      regeln: () => [...regeln],
      regelEntfernen: jasmine.createSpy('regelEntfernen').and.callFake((r: string) => {
        regeln = regeln.filter((x) => x !== r);
        return true;
      }),
    };
    schalterAn.set(true);
    konto = {
      schalterAn: () => schalterAn(),
      bereit: () => kontoBereit(),
      uebernahmeAbgelehnt: () => abgelehnt(),
      ablehnen: jasmine.createSpy('ablehnen').and.callFake(() => abgelehnt.set(true)),
      laden: jasmine.createSpy('laden').and.callFake(() => of(kontoListe)),
      uebernehmen: jasmine.createSpy('uebernehmen').and.returnValue(of(1)),
      entfernen: jasmine.createSpy('entfernen').and.returnValue(of(null)),
    };
  });

  it('ohne Schalter: kein „Entfernen“, alles wie bisher', async () => {
    schalterAn.set(false);
    const el = await erstellen();
    expect(el.querySelector('[data-testid="entfernen"]')).toBeNull();
    expect(el.textContent).toContain(SPICKZETTEL_TEXTE.nurHier);
  });

  it('Widerruf in der Sitzung: Karten aus dem Konto verschwinden', async () => {
    kontoBereit.set(true);
    kontoListe = [{ ...IM_KONTO, regel: 'Nur im Konto.' }];
    const el = await erstellen();
    expect(el.textContent).toContain('Nur im Konto.');
    kontoBereit.set(false);
    fixture.detectChanges();
    expect(el.textContent).not.toContain('Nur im Konto.');
  });

  it('ohne Einwilligung: „Nur auf diesem Gerät“, kein Angebot, Entfernen nur im Browser', async () => {
    const el = await erstellen();

    expect(el.textContent).toContain(SPICKZETTEL_TEXTE.nurHier);
    expect(el.querySelector('[data-testid="uebernahme"]')).toBeNull();
    expect(konto.laden).not.toHaveBeenCalled();

    (el.querySelectorAll('[data-testid="entfernen"]')[0] as HTMLButtonElement).click();
    fixture.detectChanges();
    expect(geraet.regelEntfernen).toHaveBeenCalledOnceWith('Frag nach dem Wie.');
    expect(konto.entfernen).not.toHaveBeenCalled();
    expect(el.querySelectorAll('[data-testid="spickzettel-karte"]').length).toBe(1);
  });

  it('mit Konto: bietet Regeln nur aus dem Browser an; „Übernehmen“ schickt ihr Häppchen', async () => {
    kontoBereit.set(true);
    kontoListe = [IM_KONTO];
    const el = await erstellen();

    expect(konto.laden).toHaveBeenCalledTimes(1);
    expect(el.textContent).not.toContain(SPICKZETTEL_TEXTE.nurHier);
    expect(el.querySelector('[data-testid="uebernahme"]')!.textContent).toContain(SPICKZETTEL_TEXTE.uebernehmenFrage(1));

    kontoListe = [IM_KONTO, { ...IM_KONTO, woche: '2026-12-07', art: 'nachfragen', regel: OHNE_MASCHE.regel, antwort: OHNE_MASCHE.antwort }];
    (el.querySelector('[data-testid="uebernehmen"]') as HTMLButtonElement).click();
    fixture.detectChanges();
    expect(konto.uebernehmen).toHaveBeenCalledOnceWith([{ woche: '2026-12-07', art: 'nachfragen' }]);
    expect(el.querySelector('[data-testid="uebernahme"]')).toBeNull();
    expect(geraet.regelEntfernen).not.toHaveBeenCalled();
  });

  it('„Nein“ lässt die Regeln im Browser und fragt nicht weiter', async () => {
    kontoBereit.set(true);
    const el = await erstellen();

    (el.querySelector('[data-testid="nein"]') as HTMLButtonElement).click();
    fixture.detectChanges();
    expect(konto.uebernehmen).not.toHaveBeenCalled();
    expect(geraet.regelEntfernen).not.toHaveBeenCalled();
    expect(el.querySelector('[data-testid="uebernahme"]')).toBeNull();
    expect(el.querySelectorAll('[data-testid="spickzettel-karte"]').length).toBe(2);
  });

  it('Entfernen nimmt die Regel aus Browser und Konto; scheitert das Konto, wird neu gelesen', async () => {
    kontoBereit.set(true);
    kontoListe = [IM_KONTO];
    const el = await erstellen();
    konto.entfernen.and.returnValue(throwError(() => new Error('weg')));

    (el.querySelectorAll('[data-testid="entfernen"]')[0] as HTMLButtonElement).click();
    fixture.detectChanges();

    expect(geraet.regelEntfernen).toHaveBeenCalledOnceWith('Sag, wofür du bist.');
    expect(konto.entfernen).toHaveBeenCalledOnceWith({ woche: '2026-11-30', art: 'antworten' });
    expect(konto.laden).toHaveBeenCalledTimes(2);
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
