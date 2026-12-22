import { ComponentFixture, TestBed } from '@angular/core/testing';
import { MatDialog } from '@angular/material/dialog';
import { provideRouter } from '@angular/router';
import { BehaviorSubject, of } from 'rxjs';

import { BeitragAuswertungComponent, herkunftZeilen, linkKaputtText } from './beitrag-auswertung.component';
import { AuthService, UserInfo } from '../auth/auth.service';
import { KartenDaten } from '../beitragskarte/karten-daten';
import { beitragMerkmale } from '../netz/merkmale';
import { GepruefteHerkunft, HerkunftZustandService } from '../services/herkunft-zustand.service';
import { HinweisDialogComponent } from '../shared/hinweis/hinweis-dialog.component';

describe('BeitragAuswertungComponent („Auswertung dieser Antwort“, 17.12.2026)', () => {
  let fixture: ComponentFixture<BeitragAuswertungComponent>;
  let dialog: jasmine.SpyObj<MatDialog>;
  let angemeldet: boolean;
  let geprueft: GepruefteHerkunft[];
  let gefragt: string[][];

  function karteMit(felder: Partial<KartenDaten> = {}): KartenDaten {
    return {
      id: 'b-1',
      typ: 'commentary',
      titel: 'Niemand nimmt dir dein Auto weg',
      text: 'Text',
      erstellt: '2026-12-14T10:00:00Z',
      autor: 'k-1',
      autorName: 'Lena',
      eigen: false,
      quellen: [
        { id: 'r-1', url: 'https://www.umweltbundesamt.de/autoverkehr', beschreibung: 'Autoverkehr in Städten' },
        { id: 'r-2', url: 'https://destatis.de/pkw' },
        { id: 'r-3', url: 'https://www.umweltbundesamt.de/autoverkehr', beschreibung: 'doppelt' },
      ],
      guete: { wert: 7, erfuellt: [], hilfreich: 3, nichtHilfreich: 0, stimmenZaehlen: true },
      nutzung: 23,
      extra: { stil: 'sachlich' },
      ...felder,
    } as KartenDaten;
  }

  function zeigen(karte: KartenDaten = karteMit(), fundId: string | null = null): HTMLElement {
    const userInfo$ = new BehaviorSubject<UserInfo | null>(null);
    dialog = jasmine.createSpyObj('MatDialog', ['open']);
    TestBed.configureTestingModule({
      imports: [BeitragAuswertungComponent],
      providers: [
        provideRouter([]),
        { provide: AuthService, useValue: { userInfo$, getUserInfo: () => ({ isAuthenticated: angemeldet }) } },
        {
          provide: HerkunftZustandService,
          useValue: {
            zustaende: (ids: string[]) => {
              gefragt.push(ids);
              return of(new Map(geprueft.map((g) => [g.herkunft_id, g])));
            },
          },
        },
      ],
    });
    TestBed.overrideProvider(MatDialog, { useValue: dialog });
    fixture = TestBed.createComponent(BeitragAuswertungComponent);
    fixture.componentRef.setInput('karte', karte);
    fixture.componentRef.setInput('merkmale', beitragMerkmale(karte, true).filter((m) => !['typ', 'laenge', 'herkunft'].includes(m.schluessel)));
    fixture.componentRef.setInput('fundId', fundId);
    fixture.detectChanges();
    return fixture.nativeElement;
  }

  function sauber(el: Element | null): string {
    return (el?.textContent ?? '').replace(/\s+/g, ' ').trim();
  }

  beforeEach(() => {
    angemeldet = true;
    geprueft = [];
    gefragt = [];
  });

  it('zeigt am Handy zuerst nur die Vorschau und klappt auf; ein neuer Beitrag beginnt wieder zu', () => {
    const el = zeigen();
    const knopf = el.querySelector<HTMLButtonElement>('[data-testid="auswertung-vorschau"]')!;
    const inhalt = el.querySelector('.z-inhalt')!;
    expect(sauber(knopf)).toContain('Auswertung 2 Herkünfte · 23× genutzt');
    expect(knopf.getAttribute('aria-expanded')).toBe('false');
    expect(knopf.getAttribute('aria-controls')).toBe(inhalt.id);
    expect(inhalt.classList).toContain('zu');
    knopf.click();
    fixture.detectChanges();
    expect(knopf.getAttribute('aria-expanded')).toBe('true');
    expect(inhalt.classList).not.toContain('zu');
    fixture.componentRef.setInput('karte', karteMit({ id: 'b-9' }));
    fixture.detectChanges();
    expect(inhalt.classList).toContain('zu');
  });

  it('ist ein Abschnitt mit der Überschrift „Auswertung dieser Antwort“', () => {
    const el = zeigen();
    const abschnitt = el.querySelector('section')!;

    expect(sauber(el.querySelector('h2 .nur-breit'))).toBe('Auswertung dieser Antwort');
    expect(abschnitt.getAttribute('aria-labelledby')).toBe(el.querySelector('h2')!.id);
  });

  describe('Herkünfte', () => {
    it('listet jede Adresse einmal mit Domain als Link und Titel; ohne Titel nur die Domain', () => {
      const el = zeigen();
      const zeilen = el.querySelectorAll('.herkunft');

      expect(sauber(el.querySelector('[data-testid="auswertung-herkuenfte"] h3'))).toBe('Herkünfte 2');
      expect(zeilen.length).toBe(2);
      const link = zeilen[0].querySelector<HTMLAnchorElement>('a.domain')!;
      expect(link.href).toBe('https://www.umweltbundesamt.de/autoverkehr');
      expect(link.target).toBe('_blank');
      expect(link.rel).toBe('noopener noreferrer');
      expect(link.textContent).toContain('umweltbundesamt.de');
      expect(sauber(zeilen[0].querySelector('.h-titel'))).toBe('Autoverkehr in Städten');
      expect(zeilen[1].querySelector('.h-titel')).toBeNull();
    });

    it('nennt eine Herkunft ohne Adresse ohne Link und ohne „Link kaputt?“', () => {
      const el = zeigen(karteMit({ quellen: [{ id: 'r-9', beschreibung: 'Rede im Landtag, 3. März' }] }));

      expect(el.querySelector('a.domain')).toBeNull();
      expect(el.querySelector('[data-testid="link-kaputt"]')).toBeNull();
      expect(sauber(el.querySelector('.h-titel'))).toBe('Rede im Landtag, 3. März');
    });

    it('fehlt ganz ohne Herkunft und ohne Fund und bei Typen ohne Herkunftsangaben', () => {
      const karte = karteMit({ quellen: [] });
      const el = zeigen(karte);
      fixture.componentRef.setInput('merkmale', beitragMerkmale(karte, false));
      fixture.detectChanges();
      expect(el.querySelector('[data-testid="auswertung-herkuenfte"]')).toBeNull();
      expect(herkunftZeilen(karteMit({ typ: 'image' }))).toEqual([]);
    });

    it('„Link kaputt?“ öffnet „Hinweis geben“ mit vorgewähltem Fehler und vorbelegtem Text', () => {
      const el = zeigen();
      const knopf = el.querySelectorAll<HTMLButtonElement>('[data-testid="link-kaputt"]');
      expect(knopf.length).toBe(2);
      // Für Screenreader unterscheidbar: die Domain hängt am Namen
      expect(sauber(knopf[1])).toBe('Link kaputt? destatis.de');

      knopf[0].click();

      expect(dialog.open).toHaveBeenCalledTimes(1);
      expect(dialog.open.calls.mostRecent().args[0]).toBe(HinweisDialogComponent);
      expect(dialog.open.calls.mostRecent().args[1]!.data).toEqual({
        inhaltId: 'b-1',
        inhaltTyp: 'commentary',
        vorbelegt: 'Link geht nicht: umweltbundesamt.de – Autoverkehr in Städten',
      });
    });

    it('zeigt je Link, was die nächtliche Prüfung ergab, mit Wort und Datum (#1094)', () => {
      geprueft = [
        { herkunft_id: 'r-1', zustand: 'tot', geprueft_am: '2026-12-21T12:00:00Z' },
        { herkunft_id: 'r-2', zustand: 'nicht_pruefbar', geprueft_am: '2026-12-21T12:00:00Z' },
      ];
      const el = zeigen();
      const zustaende = Array.from(el.querySelectorAll('[data-testid="herkunft-zustand"]'));

      expect(zustaende.map(sauber)).toEqual([
        '✕ Link geht nicht mehr · geprüft am 21.12.2026',
        '– Link nicht automatisch prüfbar · geprüft am 21.12.2026',
      ]);
      expect(zustaende.map((z) => z.classList.contains('tot'))).toEqual([true, false]);
      expect(sauber(el.querySelector('.v-werte'))).toBe('2 Herkünfte · 1 Link geht nicht mehr · 23× genutzt');
      // Der Link bleibt anklickbar
      expect(el.querySelectorAll('a.domain').length).toBe(2);
    });

    it('sagt ohne Ergebnis nichts und fragt je Beitrag nur einmal, nur für Links', () => {
      const quellen = [{ id: 'r-1', url: 'https://destatis.de' }, { id: 'r-9', beschreibung: 'Rede' }];
      const el = zeigen(karteMit({ quellen }));
      fixture.componentRef.setInput('karte', karteMit({ quellen, nutzung: 24 }));
      fixture.detectChanges();

      expect(el.querySelector('[data-testid="herkunft-zustand"]')).toBeNull();
      expect(gefragt).toEqual([['r-1']]);
    });

    it('belegt ohne Titel nur mit der Domain vor', () => {
      expect(linkKaputtText({ domain: 'destatis.de', titel: '' })).toBe('Link geht nicht: destatis.de');
    });
  });

  describe('Gemessen', () => {
    it('zeigt nur Güte und Nutzung, keine Kachel für Herkünfte oder Länge', () => {
      const el = zeigen();
      const kacheln = Array.from(el.querySelectorAll('[data-testid="auswertung-gemessen"] [data-merkmal]')).map((k) =>
        k.getAttribute('data-merkmal'),
      );

      expect(kacheln).toEqual(['guete', 'nutzung']);
    });
  });

  describe('Etikett', () => {
    it('steht gestrichelt abgetrennt, mit „von Lena gewählt“', () => {
      const el = zeigen();

      expect(el.querySelector('hr.trenn')).not.toBeNull();
      expect(sauber(el.querySelector('[data-testid="etikett"]'))).toBe('Stil: sachlich');
      expect(sauber(el.querySelector('.wer'))).toBe('von Lena gewählt');
      // Der Stil steht nicht noch einmal als Kachel oder Abzeichen
      expect(el.querySelector('[data-merkmal="stil"]')).toBeNull();
    });

    it('nennt ohne Anmeldung keinen Namen, am eigenen Beitrag „von dir“', () => {
      angemeldet = false;
      expect(sauber(zeigen().querySelector('.wer'))).toBe('beim Schreiben gewählt');
      TestBed.resetTestingModule();
      angemeldet = true;
      expect(sauber(zeigen(karteMit({ eigen: true })).querySelector('.wer'))).toBe('von dir gewählt');
    });

    it('öffnet eine eigene, kurze Erklärung, nicht die der Maßzahlen; × und Escape schließen mit Fokus zurück', () => {
      const el = zeigen();
      // Im schmalen Testfenster steht zuerst nur die Vorschau; Verborgenes nimmt keinen Fokus
      el.querySelector<HTMLButtonElement>('.vorschau')!.click();
      const etikett = el.querySelector<HTMLButtonElement>('[data-testid="etikett"]')!;
      expect(etikett.getAttribute('aria-expanded')).toBe('false');

      etikett.click();
      fixture.detectChanges();

      const erklaerung = el.querySelector('[data-testid="etikett-erklaerung"]')!;
      expect(etikett.getAttribute('aria-expanded')).toBe('true');
      expect(etikett.getAttribute('aria-controls')).toBe(erklaerung.id);
      expect(sauber(erklaerung.querySelector('p'))).toBe('sachlich: bleibt bei den Fakten, ohne Spitzen. Beim Schreiben gewählt, nicht gemessen.');
      expect(erklaerung.textContent).not.toContain('Woher');
      // Die Erklärung der Maßzahlen bleibt zu
      expect(el.querySelector('.m-erklaerung')).toBeNull();

      erklaerung.querySelector<HTMLButtonElement>('.e-zu')!.click();
      fixture.detectChanges();
      expect(el.querySelector('[data-testid="etikett-erklaerung"]')).toBeNull();
      expect(document.activeElement).toBe(etikett);

      etikett.click();
      fixture.detectChanges();
      el.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
      fixture.detectChanges();
      expect(el.querySelector('[data-testid="etikett-erklaerung"]')).toBeNull();
    });

    it('zeigt nur den Stil: „aus einem Fundstück“ und „mit einer Frage“ stehen nicht im Etikett', () => {
      const el = zeigen(karteMit({ text: 'Wer soll das bezahlen?' }));
      const etikett = sauber(el.querySelector('[data-testid="auswertung-etikett"]'));

      expect(etikett).toContain('sachlich');
      expect(etikett).not.toContain('aus einem Fundstück');
      expect(etikett).not.toContain('mit einer Frage');
    });

    it('fehlt ohne Stil samt Trennlinie, auch wenn die Antwort aus einem Fundstück entstand', () => {
      const el = zeigen(karteMit({ extra: {} }));

      expect(el.querySelector('[data-testid="auswertung-etikett"]')).toBeNull();
      expect(el.querySelector('hr.trenn')).toBeNull();
      expect(el.querySelector('[data-testid="auswertung-entstanden"]')).toBeTruthy();
    });
  });

  describe('Entstanden (17.12.2026)', () => {
    it('steht als erste Zeile unter „Herkünfte“, mit Link zum Fund, solange es ihn gibt', () => {
      const el = zeigen(karteMit(), 'e-7');
      const abschnitt = el.querySelector('[data-testid="auswertung-herkuenfte"]')!;
      const zeile = abschnitt.querySelector('[data-testid="auswertung-entstanden"]')!;

      expect(abschnitt.children[1]).toBe(zeile);
      expect(sauber(zeile)).toBe('Entstanden aus einem Fundstück');
      const link = zeile.querySelector<HTMLAnchorElement>('[data-testid="auswertung-fund-link"]')!;
      expect(sauber(link)).toBe('aus einem Fundstück');
      expect(link.getAttribute('href')).toBe('/destillieren/e-7');
    });

    it('steht ohne Link, wenn es den Fund nicht mehr gibt', () => {
      const el = zeigen();

      expect(sauber(el.querySelector('[data-testid="auswertung-entstanden"]'))).toBe('Entstanden aus einem Fundstück');
      expect(el.querySelector('[data-testid="auswertung-fund-link"]')).toBeNull();
    });

    it('zeigt „Herkünfte“ auch ohne Quellen, dann ohne Zahl und ohne Liste', () => {
      const el = zeigen(karteMit({ quellen: [] }), 'e-7');

      expect(sauber(el.querySelector('[data-testid="auswertung-herkuenfte"] h3'))).toBe('Herkünfte');
      expect(el.querySelector('ul.herkuenfte')).toBeNull();
      expect(el.querySelector('[data-testid="auswertung-entstanden"]')).toBeTruthy();
    });

    it('fehlt, wenn die Antwort nicht aus dem Fangkorb kommt', () => {
      const karte = karteMit();
      const el = zeigen(karte);
      fixture.componentRef.setInput('merkmale', beitragMerkmale(karte, false));
      fixture.detectChanges();

      expect(el.querySelector('[data-testid="auswertung-entstanden"]')).toBeNull();
    });

    it('„mit einer Frage“ steht unter „Gemessen“: eine Regel erkennt es, gewählt wird es nicht', () => {
      const el = zeigen(karteMit({ text: 'Wer soll das bezahlen?' }));

      expect(sauber(el.querySelector('[data-testid="auswertung-gemessen"]'))).toContain('mit einer Frage');
    });
  });
});
