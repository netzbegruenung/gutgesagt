import { ComponentFixture, TestBed } from '@angular/core/testing';
import { MatDialog } from '@angular/material/dialog';
import { BehaviorSubject } from 'rxjs';

import { BeitragAuswertungComponent, herkunftZeilen, linkKaputtText } from './beitrag-auswertung.component';
import { AuthService, UserInfo } from '../auth/auth.service';
import { KartenDaten } from '../beitragskarte/karten-daten';
import { beitragMerkmale } from '../netz/merkmale';
import { HinweisDialogComponent } from '../shared/hinweis/hinweis-dialog.component';

describe('BeitragAuswertungComponent („Auswertung dieser Antwort“, 17.12.2026)', () => {
  let fixture: ComponentFixture<BeitragAuswertungComponent>;
  let dialog: jasmine.SpyObj<MatDialog>;
  let angemeldet: boolean;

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

  function zeigen(karte: KartenDaten = karteMit()): HTMLElement {
    const userInfo$ = new BehaviorSubject<UserInfo | null>(null);
    dialog = jasmine.createSpyObj('MatDialog', ['open']);
    TestBed.configureTestingModule({
      imports: [BeitragAuswertungComponent],
      providers: [
        { provide: AuthService, useValue: { userInfo$, getUserInfo: () => ({ isAuthenticated: angemeldet }) } },
      ],
    });
    TestBed.overrideProvider(MatDialog, { useValue: dialog });
    fixture = TestBed.createComponent(BeitragAuswertungComponent);
    fixture.componentRef.setInput('karte', karte);
    fixture.componentRef.setInput('merkmale', beitragMerkmale(karte, true).filter((m) => !['typ', 'laenge', 'herkunft'].includes(m.schluessel)));
    fixture.detectChanges();
    return fixture.nativeElement;
  }

  function sauber(el: Element | null): string {
    return (el?.textContent ?? '').replace(/\s+/g, ' ').trim();
  }

  beforeEach(() => (angemeldet = true));

  it('ist ein Abschnitt mit der Überschrift „Auswertung dieser Antwort“', () => {
    const el = zeigen();
    const abschnitt = el.querySelector('section')!;

    expect(sauber(el.querySelector('h2'))).toBe('Auswertung dieser Antwort');
    expect(abschnitt.getAttribute('aria-labelledby')).toBe(el.querySelector('h2')!.id);
  });

  describe('Herkünfte', () => {
    it('listet jede Adresse einmal mit Domain als Link und Titel; ohne Titel nur die Domain', () => {
      const el = zeigen();
      const zeilen = el.querySelectorAll('.herkunft');

      expect(sauber(el.querySelector('[data-testid="auswertung-herkuenfte"] h3'))).toBe('📚 Herkünfte 2');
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

    it('fehlt ganz ohne Herkunft und bei Typen ohne Herkunftsangaben', () => {
      expect(zeigen(karteMit({ quellen: [] })).querySelector('[data-testid="auswertung-herkuenfte"]')).toBeNull();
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
      expect(sauber(el.querySelector('[data-testid="etikett"]'))).toBe('🎙️Stil: sachlich');
      expect(sauber(el.querySelector('.wer'))).toBe('✋ von Lena gewählt');
      // Der Stil steht nicht noch einmal als Kachel oder Abzeichen
      expect(el.querySelector('[data-merkmal="stil"]')).toBeNull();
    });

    it('nennt ohne Anmeldung keinen Namen, am eigenen Beitrag „von dir“', () => {
      angemeldet = false;
      expect(sauber(zeigen().querySelector('.wer'))).toBe('✋ beim Schreiben gewählt');
      TestBed.resetTestingModule();
      angemeldet = true;
      expect(sauber(zeigen(karteMit({ eigen: true })).querySelector('.wer'))).toBe('✋ von dir gewählt');
    });

    it('öffnet eine eigene, kurze Erklärung, nicht die der Maßzahlen; × und Escape schließen mit Fokus zurück', () => {
      const el = zeigen();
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

    it('zeigt weitere Abzeichen (aus einem Fundstück) unter dem Etikett, ohne Stil fehlt der Anhänger', () => {
      const el = zeigen(karteMit({ extra: {} }));

      expect(el.querySelector('[data-testid="etikett"]')).toBeNull();
      expect(sauber(el.querySelector('[data-testid="auswertung-etikett"]'))).toContain('aus einem Fundstück');
    });

    it('fehlt ohne Stil und ohne weitere Abzeichen samt Trennlinie', () => {
      const karte = karteMit({ extra: {} });
      const el = zeigen(karte);
      fixture.componentRef.setInput('merkmale', beitragMerkmale(karte).filter((m) => m.stufe === 'wert'));
      fixture.detectChanges();

      expect(el.querySelector('[data-testid="auswertung-etikett"]')).toBeNull();
      expect(el.querySelector('hr.trenn')).toBeNull();
    });
  });
});
