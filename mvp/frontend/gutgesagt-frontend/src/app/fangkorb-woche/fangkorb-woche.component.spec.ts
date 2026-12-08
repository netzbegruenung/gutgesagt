import { TestBed, fakeAsync, tick } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { BehaviorSubject, of, throwError } from 'rxjs';

import { AuthService, UserInfo } from '../auth/auth.service';
import { ContentRefreshService } from '../services/content-refresh.service';
import { ContentService, FangkorbWoche } from '../services/content.service';
import { AUS_NACHLADEN_MS } from '../shared/selbst-nachladen';
import { FangkorbWocheComponent, LEER_SATZ, fangkorbSatz, grobeZahlText } from './fangkorb-woche.component';

const ANGEMELDET: UserInfo = { isAuthenticated: true, userId: 'u', userName: 'Testperson', claims: null } as UserInfo;
const BESUCH: UserInfo = { isAuthenticated: false, userId: null, userName: null, claims: null } as UserInfo;

const WOCHE: FangkorbWoche = {
  gefangen: { art: 'rund', zahl: 10 },
  warten: { art: 'genau', zahl: 3 },
  themen: [
    { schluessel: 'klima', name: 'Klima', motiv: 'themen/klima.svg', anzahl: { art: 'einige' } },
    { schluessel: 'verkehr', name: 'Verkehr', motiv: 'themen/verkehr.svg', anzahl: { art: 'rund', zahl: 10 } },
  ],
};

const LEER: FangkorbWoche = { gefangen: { art: 'keine' }, warten: { art: 'keine' }, themen: [] };

describe('grobeZahlText', () => {
  it('sagt grob, nie genauer als der Dienst', () => {
    expect(grobeZahlText({ art: 'keine' })).toBeNull();
    expect(grobeZahlText({ art: 'einige' })).toBe('einige');
    expect(grobeZahlText({ art: 'genau', zahl: 3 })).toBe('3');
    expect(grobeZahlText({ art: 'rund', zahl: 10 })).toBe('rund 10');
  });
});

describe('fangkorbSatz', () => {
  it('nennt eingeworfen und wartend', () => {
    expect(fangkorbSatz(WOCHE)).toBe('Diese Woche rund 10 Einwürfe im Fangkorb, 3 davon warten noch auf einen Beitrag.');
  });

  it('sagt ohne Zahl „neue Einwürfe“, wenn beide Zahlen „einige“ sind', () => {
    expect(fangkorbSatz({ gefangen: { art: 'einige' }, warten: { art: 'einige' }, themen: [] })).toBe(
      'Diese Woche sind neue Einwürfe im Fangkorb, ein paar warten noch auf einen Beitrag.',
    );
  });

  it('sagt „ein paar davon“, wenn nur die Wartenden „einige“ sind', () => {
    expect(fangkorbSatz({ gefangen: { art: 'genau', zahl: 5 }, warten: { art: 'einige' }, themen: [] })).toBe(
      'Diese Woche 5 Einwürfe im Fangkorb, ein paar davon warten noch auf einen Beitrag.',
    );
    expect(fangkorbSatz({ gefangen: { art: 'rund', zahl: 15 }, warten: { art: 'einige' }, themen: [] })).toBe(
      'Diese Woche rund 15 Einwürfe im Fangkorb, ein paar davon warten noch auf einen Beitrag.',
    );
  });

  it('sagt bei wenigen ohne Wartende „keiner wartet mehr“', () => {
    expect(fangkorbSatz({ gefangen: { art: 'einige' }, warten: { art: 'keine' }, themen: [] })).toBe(
      'Diese Woche einige Einwürfe im Fangkorb, keiner wartet mehr auf einen Beitrag.',
    );
  });

  it('sagt, wenn keiner mehr wartet', () => {
    expect(fangkorbSatz({ gefangen: { art: 'genau', zahl: 5 }, warten: { art: 'keine' }, themen: [] })).toBe(
      'Diese Woche 5 Einwürfe im Fangkorb, keiner wartet mehr auf einen Beitrag.',
    );
  });

  it('sagt nie zweimal „einige“ (UX-Blick 08.12.2026)', () => {
    const arten: FangkorbWoche['gefangen'][] = [
      { art: 'keine' }, { art: 'einige' }, { art: 'genau', zahl: 5 }, { art: 'rund', zahl: 10 },
    ];
    for (const gefangen of arten) {
      for (const warten of arten) {
        const satz = fangkorbSatz({ gefangen, warten, themen: [] }) ?? '';
        expect((satz.match(/einige/g) ?? []).length).toBeLessThanOrEqual(1);
      }
    }
  });

  it('hat ohne Einwuerfe keinen Satz', () => {
    expect(fangkorbSatz({ gefangen: { art: 'keine' }, warten: { art: 'keine' }, themen: [] })).toBeNull();
  });
});

describe('FangkorbWocheComponent', () => {
  let dienst: jasmine.SpyObj<ContentService>;
  let info: BehaviorSubject<UserInfo | null>;

  function erstellen(woche: FangkorbWoche | Error, wer: UserInfo | null = BESUCH) {
    info = new BehaviorSubject<UserInfo | null>(wer);
    dienst = jasmine.createSpyObj('ContentService', ['getFangkorbWoche']);
    dienst.getFangkorbWoche.and.returnValue(woche instanceof Error ? throwError(() => woche) : of(woche));
    TestBed.configureTestingModule({
      imports: [FangkorbWocheComponent],
      providers: [
        provideRouter([]),
        { provide: ContentService, useValue: dienst },
        { provide: AuthService, useValue: { userInfo$: info } },
      ],
    });
    const fixture = TestBed.createComponent(FangkorbWocheComponent);
    fixture.detectChanges();
    return fixture;
  }

  const el = (fixture: { nativeElement: HTMLElement }, testid: string) =>
    fixture.nativeElement.querySelector(`[data-testid="${testid}"]`) as HTMLElement | null;
  const alle = (fixture: { nativeElement: HTMLElement }, testid: string) =>
    Array.from(fixture.nativeElement.querySelectorAll(`[data-testid="${testid}"]`)) as HTMLElement[];

  it('zeigt Satz und Themen mit Motiv und grober Anzahl', () => {
    const fixture = erstellen(WOCHE);

    expect(el(fixture, 'fangkorb-woche-satz')!.textContent).toContain('rund 10 Einwürfe');
    const themen = alle(fixture, 'fangkorb-woche-thema');
    // Screenreader-Text: unter 10 „einige“ statt einer Zahl (Jura 08.12.2026)
    expect(themen.map((t) => t.textContent!.replace(/\s+/g, ' ').trim())).toEqual(['Klima: einige Einwürfe', 'Verkehr: rund 10 Einwürfe']);
    expect(themen[0].querySelector('img')!.getAttribute('src')).toBe('themen/klima.svg');
    expect(themen[0].querySelector('img')!.getAttribute('alt')).toBe('');
  });

  it('zeigt im Chip unter 10 sichtbar keine Zahl, nur das Thema', () => {
    const fixture = erstellen(WOCHE);

    const [klima, verkehr] = alle(fixture, 'fangkorb-woche-thema');
    expect(klima.querySelector('.thema-anzahl')).toBeNull();
    const sichtbar = (t: HTMLElement) =>
      Array.from(t.childNodes)
        .filter((n) => n.nodeType === Node.TEXT_NODE || (n instanceof HTMLElement && !n.classList.contains('visually-hidden')))
        .map((n) => n.textContent)
        .join(' ')
        .replace(/\s+/g, ' ')
        .trim();
    expect(sichtbar(klima)).toBe('Klima');
    expect(sichtbar(verkehr)).toBe('Verkehr rund 10');
  });

  it('zeigt nichts aus Einwuerfen: keine Links ausser zum Fangkorb', () => {
    const fixture = erstellen(WOCHE, ANGEMELDET);

    const links = Array.from(fixture.nativeElement.querySelectorAll('a')) as HTMLAnchorElement[];
    expect(links.map((a) => a.getAttribute('href'))).toEqual(['/fangkorb']);
  });

  it('fuehrt Besucher nicht zum Fangkorb, sondern sagt, was mit Konto geht', () => {
    const fixture = erstellen(WOCHE, BESUCH);

    expect(el(fixture, 'fangkorb-woche-link')).toBeNull();
    expect(el(fixture, 'fangkorb-woche-konto')!.textContent).toContain('Mit Konto');
  });

  it('zeigt den Link nicht, solange die Anmeldepruefung noch nicht geantwortet hat', () => {
    const fixture = erstellen(WOCHE, null);

    expect(el(fixture, 'fangkorb-woche-link')).toBeNull();
    expect(el(fixture, 'fangkorb-woche-konto')).not.toBeNull();
  });

  it('fuehrt Angemeldete zum Fangkorb', () => {
    const fixture = erstellen(WOCHE, ANGEMELDET);

    expect(el(fixture, 'fangkorb-woche-link')!.getAttribute('href')).toBe('/fangkorb');
    expect(el(fixture, 'fangkorb-woche-konto')).toBeNull();
  });

  it('gibt es ohne Einwuerfe in dieser Woche fuer Besucher nicht', () => {
    const fixture = erstellen(LEER, BESUCH);

    expect(el(fixture, 'fangkorb-woche')).toBeNull();
  });

  it('gibt es ohne Einwuerfe nicht, solange die Anmeldepruefung noch nicht geantwortet hat', () => {
    const fixture = erstellen(LEER, null);

    expect(el(fixture, 'fangkorb-woche')).toBeNull();
  });

  it('stoesst Angemeldete bei leerem Fangkorb zum Einwerfen an, mit nur einem Link', () => {
    const fixture = erstellen(LEER, ANGEMELDET);

    expect(el(fixture, 'fangkorb-woche-satz')!.textContent!.trim()).toBe(LEER_SATZ);
    const links = Array.from(fixture.nativeElement.querySelectorAll('a')) as HTMLAnchorElement[];
    expect(links.map((a) => a.getAttribute('href'))).toEqual(['/einwerfen']);
    expect(el(fixture, 'fangkorb-woche-einwerfen')!.textContent!.trim()).toBe('Einwerfen');
    expect(el(fixture, 'fangkorb-woche-link')).toBeNull();
    expect(alle(fixture, 'fangkorb-woche-thema')).toEqual([]);
  });

  it('wechselt vom Anstoss zu den Zahlen, sobald etwas eingeworfen ist', () => {
    const fixture = erstellen(LEER, ANGEMELDET);

    dienst.getFangkorbWoche.and.returnValue(of(WOCHE));
    TestBed.inject(ContentRefreshService).triggerRefresh();
    fixture.detectChanges();

    expect(el(fixture, 'fangkorb-woche-einwerfen')).toBeNull();
    expect(el(fixture, 'fangkorb-woche-link')!.getAttribute('href')).toBe('/fangkorb');
    expect(el(fixture, 'fangkorb-woche-satz')!.textContent).toContain('rund 10 Einwürfe');
  });

  it('gibt es nach einem Fehler nicht', () => {
    const fixture = erstellen(new Error('weg'));

    expect(el(fixture, 'fangkorb-woche')).toBeNull();
  });

  it('laedt selbst nach, ohne Neuladen der Seite', fakeAsync(() => {
    spyOnProperty(document, 'visibilityState', 'get').and.returnValue('visible');
    const fixture = erstellen({ gefangen: { art: 'keine' }, warten: { art: 'keine' }, themen: [] });
    expect(el(fixture, 'fangkorb-woche')).toBeNull();

    dienst.getFangkorbWoche.and.returnValue(of(WOCHE));
    tick(AUS_NACHLADEN_MS);
    fixture.detectChanges();

    expect(el(fixture, 'fangkorb-woche')).not.toBeNull();
    fixture.destroy();
  }));

  it('laedt nach eigenen Handlungen sofort nach', () => {
    const fixture = erstellen({ gefangen: { art: 'keine' }, warten: { art: 'keine' }, themen: [] });

    dienst.getFangkorbWoche.and.returnValue(of(WOCHE));
    TestBed.inject(ContentRefreshService).triggerRefresh();
    fixture.detectChanges();

    expect(el(fixture, 'fangkorb-woche')).not.toBeNull();
  });
});
