import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideNoopAnimations } from '@angular/platform-browser/animations';
import { of, throwError } from 'rxjs';

import { SperrnachrichtenComponent } from './sperrnachrichten.component';
import { Sperrnachricht, SperrnachrichtService } from '../services/sperrnachricht.service';
import { LEGAL_ENTITY } from '../shared/legal-entity';
import { SPERRGRUENDE } from '../shared/sperrgruende';
import { normalisiert } from '../testing/rechtstext';

function nachricht(felder: Partial<Sperrnachricht> = {}): Sperrnachricht {
  return {
    id: 'sperre-1',
    content_id: 'b1',
    content_type: 'commentary',
    titel: 'Tempolimit rettet Leben',
    sperrgrund: 'unterstellung',
    begruendung: 'Unterstellt der Gegenseite Bosheit.',
    gesperrt_am: '2026-10-29T10:00:00+00:00',
    aufgehoben_am: null,
    widerspruch: null,
    widerspruch_am: null,
    pruefergebnis: null,
    pruefung_begruendung: null,
    geprueft_am: null,
    ...felder,
  };
}

describe('SperrnachrichtenComponent', () => {
  let fixture: ComponentFixture<SperrnachrichtenComponent>;
  let service: jasmine.SpyObj<SperrnachrichtService>;

  function anzeigen(...nachrichten: Sperrnachricht[]) {
    service.meine.and.returnValue(of(nachrichten));
    fixture = TestBed.createComponent(SperrnachrichtenComponent);
    fixture.detectChanges();
  }

  function text(): string {
    return fixture.nativeElement.textContent;
  }

  function knopf(beschriftung: string): HTMLButtonElement | undefined {
    const knoepfe = Array.from(fixture.nativeElement.querySelectorAll('button')) as HTMLButtonElement[];
    return knoepfe.find((b) => b.textContent?.includes(beschriftung));
  }

  beforeEach(() => {
    service = jasmine.createSpyObj('SperrnachrichtService', ['meine', 'widersprechen']);
    service.widersprechen.and.returnValue(of({ success: true }));
    TestBed.configureTestingModule({
      imports: [SperrnachrichtenComponent],
      providers: [provideNoopAnimations(), { provide: SperrnachrichtService, useValue: service }],
    });
  });

  it('zeigt ohne Sperre nichts', () => {
    anzeigen();

    expect(fixture.nativeElement.querySelector('section')).toBeNull();
  });

  it('nennt Entscheidung, Sperrgrund, Begründung und Widerspruchsweg', () => {
    anzeigen(nachricht());

    expect(text()).toContain('„Tempolimit rettet Leben“');
    expect(text()).toContain('gesperrt');
    expect(text()).toContain('Unterstellung über Motive');
    expect(text()).toContain('Unterstellt der Gegenseite Bosheit.');
    expect(text()).toContain('widersprechen');
    expect(text()).toContain(LEGAL_ENTITY.KONTAKT_MAIL);
    expect(knopf('Widersprechen')).toBeTruthy();
  });

  it('nennt einen Beitrag ohne Titel allgemein', () => {
    anzeigen(nachricht({ titel: null }));

    expect(text()).toContain('einen deiner Beiträge');
  });

  it('schickt den Widerspruch und lädt den neuen Stand', () => {
    anzeigen(nachricht());
    knopf('Widersprechen')!.click();
    fixture.detectChanges();
    fixture.componentInstance.widerspruchText = 'Das ist belegt.';
    service.meine.and.returnValue(of([nachricht({ widerspruch_am: '2026-10-29T12:00:00+00:00' })]));

    knopf('Widerspruch senden')!.click();
    fixture.detectChanges();

    expect(service.widersprechen).toHaveBeenCalledWith('sperre-1', 'Das ist belegt.');
    expect(text()).toContain('liegt bei uns');
    expect(knopf('Widersprechen')).toBeUndefined();
  });

  it('meldet einen Fehler beim Senden und lässt das Feld offen', () => {
    service.widersprechen.and.returnValue(throwError(() => ({ status: 500 })));
    anzeigen(nachricht());
    knopf('Widersprechen')!.click();
    fixture.detectChanges();

    knopf('Widerspruch senden')!.click();
    fixture.detectChanges();

    expect(text()).toContain('ging nicht raus');
    expect(knopf('Widerspruch senden')).toBeTruthy();
  });

  it('zeigt den eigenen Widerspruch', () => {
    anzeigen(nachricht({ widerspruch: 'Das ist belegt.', widerspruch_am: '2026-10-29T12:00:00+00:00' }));

    expect(text()).toContain('Dein Widerspruch');
    expect(text()).toContain('Das ist belegt.');
  });

  it('sagt beim Weg per E-Mail, dass die Antwort per E-Mail kommt', () => {
    anzeigen(nachricht());

    expect(text()).toContain('dann antworten wir dir per E-Mail');
  });

  it('zeigt das Ergebnis der erneuten Prüfung', () => {
    anzeigen(
      nachricht({
        widerspruch_am: '2026-10-29T12:00:00+00:00',
        pruefergebnis: 'sperre_bleibt',
        pruefung_begruendung: 'Bleibt eine Unterstellung.',
        geprueft_am: '2026-10-30T09:00:00+00:00',
      }),
    );

    expect(text()).toContain('Sie bleibt.');
    expect(text()).toContain('Bleibt eine Unterstellung.');
    expect(text()).not.toContain('liegt bei uns');
  });

  it('sagt nach erfolgreichem Widerspruch, dass die Sperre aufgehoben ist', () => {
    anzeigen(
      nachricht({
        aufgehoben_am: '2026-10-30T09:00:00+00:00',
        widerspruch_am: '2026-10-29T12:00:00+00:00',
        pruefergebnis: 'entsperrt',
        geprueft_am: '2026-10-30T09:00:00+00:00',
      }),
    );

    expect(text()).toContain('aufgehoben');
    expect(text()).toContain('wieder sichtbar');
    expect(text()).not.toContain('aus Suche und Ansicht genommen');
    expect(text()).not.toContain('liegt bei uns');
  });

  describe('Pflichtangaben nach Art. 17 Abs. 3 DSA', () => {
    const DAUER = 'Die Sperre gilt, bis wir sie aufheben.';
    const KLAUSEL = '(Abschnitt 6 der Nutzungsbedingungen)';
    const RECHTSBEHELFE =
      'Du kannst auch vor Gericht gehen und, soweit der DSA das vorsieht, eine zugelassene Streitbeilegungsstelle anrufen.';

    const offen = (felder: Partial<Sperrnachricht> = {}) => nachricht(felder);
    const laufend = (felder: Partial<Sperrnachricht> = {}) =>
      nachricht({ widerspruch: 'Das ist belegt.', widerspruch_am: '2026-10-29T12:00:00+00:00', ...felder });
    const abgelehnt = (felder: Partial<Sperrnachricht> = {}) =>
      laufend({
        pruefergebnis: 'sperre_bleibt',
        pruefung_begruendung: 'Bleibt eine Unterstellung.',
        geprueft_am: '2026-10-30T09:00:00+00:00',
        ...felder,
      });
    const aufgehoben = (felder: Partial<Sperrnachricht> = {}) =>
      laufend({
        aufgehoben_am: '2026-10-30T09:00:00+00:00',
        pruefergebnis: 'entsperrt',
        geprueft_am: '2026-10-30T09:00:00+00:00',
        ...felder,
      });

    /** Wie oft ein Satz im sichtbaren Text steht. */
    function anzahl(satz: string): number {
      return normalisiert(text()).split(satz).length - 1;
    }

    for (const [stand, sperre] of [
      ['ohne Widerspruch', offen],
      ['bei laufendem Widerspruch', laufend],
      ['bei abgelehntem Widerspruch', abgelehnt],
    ] as const) {
      it(`nennt ${stand} Dauer, Klausel und Rechtsbehelfe`, () => {
        anzeigen(sperre());

        expect(anzahl(DAUER)).toBe(1);
        expect(normalisiert(text())).toContain(`aber nicht gelöscht. ${DAUER}`);
        expect(normalisiert(text())).toContain(`Unterstellung über Motive oder pauschale Zuschreibung an Gruppen ${KLAUSEL}`);
        expect(anzahl(RECHTSBEHELFE)).toBe(1);
      });
    }

    for (const { value } of SPERRGRUENDE) {
      it(`Sperrgrund „${value}“: Abschnitt 6 ${value === 'anderer_verstoss' ? 'nicht' : 'genannt'}`, () => {
        anzeigen(offen({ sperrgrund: value }));

        expect(anzahl(KLAUSEL)).toBe(value === 'anderer_verstoss' ? 0 : 1);
        expect(anzahl(DAUER)).toBe(1);
        expect(anzahl(RECHTSBEHELFE)).toBe(1);
      });
    }

    it('nennt nichts davon, wenn alle Sperren aufgehoben sind', () => {
      anzeigen(aufgehoben({ id: 's1' }), aufgehoben({ id: 's2' }));

      expect(anzahl(DAUER)).toBe(0);
      expect(anzahl(KLAUSEL)).toBe(0);
      expect(anzahl(RECHTSBEHELFE)).toBe(0);
    });

    it('nennt bei gemischten Ständen Dauer und Klausel je gesperrtem Beitrag, die Rechtsbehelfe einmal am Ende', () => {
      anzeigen(aufgehoben({ id: 's1' }), offen({ id: 's2' }), abgelehnt({ id: 's3' }));

      expect(anzahl(DAUER)).toBe(2);
      expect(anzahl(KLAUSEL)).toBe(2);
      expect(anzahl(RECHTSBEHELFE)).toBe(1);
      const abschnittElement = fixture.nativeElement.querySelector('section') as HTMLElement;
      expect(normalisiert(abschnittElement.lastElementChild!.textContent)).toBe(RECHTSBEHELFE);
    });
  });
});
