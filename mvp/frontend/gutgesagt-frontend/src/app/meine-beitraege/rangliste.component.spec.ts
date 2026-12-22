import { signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { provideNoopAnimations } from '@angular/platform-browser/animations';
import { provideRouter } from '@angular/router';

import { RANGLISTE_JA, RANGLISTE_NEIN, RanglisteComponent } from './rangliste.component';
import { RanglisteStand, RanglistenPlatz } from '../services/rangliste.service';
import { FunktionenService } from '../services/funktionen.service';
import { environment } from '../../environments/environment';

const URL = `${environment.baseUrl}/api/v1/rangliste`;
const WORTLAUT = 'Ich willige ausdrücklich ein, dass ich in der Rangliste der laufenden Saison erscheine …';

function stand(teil: Partial<RanglisteStand> = {}): RanglisteStand {
  return {
    gefragt: false,
    teilnehmen: null,
    mit_anzeigename: false,
    voraussetzungen: true,
    ranglistenname: 'Flinke Amsel 42',
    anzeigename: 'Kim B.',
    saison: { name: 'Winter 26', ende: '2027-02-28' },
    eigene_punkte: null,
    rangliste: null,
    vergangene: [],
    min_teilnehmende: 10,
    aktueller_wortlaut: { kennung: 'rangliste-2026-11-25', text: WORTLAUT },
    ...teil,
  };
}

function plaetze(ich = 3): RanglistenPlatz[] {
  return Array.from({ length: 10 }, (_, i) => ({ platz: i + 1, name: `Name ${i + 1}`, punkte: 100 - i, ich: i + 1 === ich }));
}

describe('RanglisteComponent', () => {
  let fixture: ComponentFixture<RanglisteComponent>;
  let http: HttpTestingController;
  const miteinander = signal(false);

  beforeEach(async () => {
    miteinander.set(false);
    await TestBed.configureTestingModule({
      imports: [RanglisteComponent],
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        provideNoopAnimations(),
        provideRouter([]),
        { provide: FunktionenService, useValue: { an: () => miteinander.asReadonly() } },
      ],
    }).compileComponents();
    fixture = TestBed.createComponent(RanglisteComponent);
    http = TestBed.inject(HttpTestingController);
    fixture.detectChanges();
  });

  afterEach(() => {
    fixture.destroy();
    http.verify();
  });

  function el(): HTMLElement {
    return fixture.nativeElement as HTMLElement;
  }

  function laden(daten: RanglisteStand): void {
    http.expectOne(URL).flush(daten);
    fixture.detectChanges();
  }

  function knopf(testid: string): HTMLButtonElement {
    return el().querySelector(`[data-testid="${testid}"]`) as HTMLButtonElement;
  }

  it('fragt einmal mit vollem Wortlaut und zwei gleichwertigen Knöpfen', () => {
    laden(stand());

    expect(el().querySelector('#rangliste-wortlaut')!.textContent).toContain(WORTLAUT);
    expect(knopf('ja').textContent!.trim()).toBe(RANGLISTE_JA);
    expect(knopf('nein').textContent!.trim()).toBe(RANGLISTE_NEIN);
    // Gleichwertig: dieselbe Art Knopf, keiner hervorgehoben
    expect(knopf('ja').className).toBe(knopf('nein').className);
    expect(el().querySelector('[data-testid="platz"]')).toBeNull();
  });

  it('sagt „1 Meilenstein“ im Singular, sonst „Meilensteine“', () => {
    const oben = plaetze(1).map((p, i) => ({ ...p, abzeichen: i === 0 ? 1 : i === 1 ? 2 : null }));
    laden(stand({ buehne: true, gefragt: true, teilnehmen: true, rangliste: { oben, eigener: null, teilnehmende: 10 } }));

    const [eins, zwei] = Array.from(el().querySelectorAll('[data-testid="abzeichen"]')).map((x) => x.textContent!);
    expect(eins).toContain('1 Meilenstein');
    expect(eins).not.toContain('Meilensteine');
    expect(zwei).toContain('2 Meilensteine');
  });

  it('zeigt im Spielgefühl-Modell nur die Liste mit Abzeichen, ohne eigene Frage und Namenswahl', () => {
    const oben = plaetze(1).map((p, i) => ({ ...p, abzeichen: i === 0 ? 4 : null }));
    laden(stand({ buehne: true, gefragt: true, teilnehmen: true, rangliste: { oben, eigener: null, teilnehmende: 10 } }));

    expect(el().querySelectorAll('[data-testid="platz"]').length).toBe(10);
    expect(el().querySelectorAll('[data-testid="abzeichen"]').length).toBe(1);
    expect(el().querySelector('[data-testid="abzeichen"]')!.textContent).toContain('4 Meilensteine');
    expect(el().querySelector('[data-testid="frage"]')).toBeNull();
    expect(el().querySelector('.rangliste-name')).toBeNull();
    expect(knopf('raus')).toBeNull();
  });

  it('sagt im Spielgefühl-Modell, warum die Liste fehlt, wenn die Einwilligung zur Mitwirkung fehlt', () => {
    laden(stand({ buehne: true, gefragt: true, teilnehmen: true, voraussetzungen: false }));

    expect(el().querySelector('[data-testid="ruhend-buehne"]')!.textContent).toContain('Einwilligung zur Mitwirkung');
    expect(knopf('raus-ruhend')).toBeNull();
  });

  it('zeigt im Spielgefühl-Modell nichts, solange die Person nicht mitspielt', () => {
    laden(stand({ buehne: true, gefragt: false, teilnehmen: null }));

    expect(el().querySelector('[data-testid="rangliste"]')).toBeNull();
  });

  it('zeigt nichts ohne Schalter (200 mit aktiv false, kein 404 im Saal)', () => {
    http.expectOne(URL).flush({ ...stand(), aktiv: false, gefragt: true, voraussetzungen: true });
    fixture.detectChanges();

    expect(el().querySelector('[data-testid="rangliste"]')).toBeNull();
  });

  it('zeigt nichts ohne Schalter bei einem älteren Backend (404)', () => {
    http.expectOne(URL).flush('', { status: 404, statusText: 'Not Found' });
    fixture.detectChanges();

    expect(el().querySelector('[data-testid="rangliste"]')).toBeNull();
  });

  it('fragt nicht ohne Voraussetzungen und nicht ohne laufende Saison', () => {
    laden(stand({ voraussetzungen: false }));
    expect(el().querySelector('[data-testid="frage"]')).toBeNull();

    fixture.componentInstance.stand = stand({ saison: null });
    fixture.componentInstance['cdr'].markForCheck();
    fixture.detectChanges();
    expect(el().querySelector('[data-testid="frage"]')).toBeNull();
  });

  it('Ja speichert mit der Kennung, ohne Anzeigename, und lädt nach', () => {
    laden(stand());

    knopf('ja').click();
    const anfrage = http.expectOne((r) => r.method === 'PUT' && r.url === `${URL}/einwilligung`);
    expect(anfrage.request.body).toEqual({ teilnehmen: true, mit_anzeigename: false, wortlaut: 'rangliste-2026-11-25' });
    anfrage.flush(null);
    fixture.detectChanges();

    expect(el().querySelector('[data-testid="frage"]')).toBeNull();
    expect(el().querySelector('.rangliste-status')!.textContent).toContain('Du bist in der Rangliste.');
    http.expectOne(URL).flush(stand({ gefragt: true, teilnehmen: true }));
  });

  it('zeigt Top 10 mit eigenem Platz und Namen erst ab zehn', () => {
    laden(stand({ gefragt: true, teilnehmen: true, eigene_punkte: 98, rangliste: { oben: plaetze(3), eigener: null, teilnehmende: 12 } }));

    const eintraege = el().querySelectorAll('[data-testid="platz"]');
    expect(eintraege.length).toBe(10);
    expect(eintraege[2].classList).toContain('ich');
    expect(eintraege[2].textContent).toContain('(du)');
    expect(el().textContent).toContain('12 machen mit');
  });

  // Geschwaetzigkeit 09.12.: sichtbar nur die Zahl, „Punkte“ je Zeile hoeren Screenreader
  it('zeigt je Zeile nur die Zahl, „Punkte“ nur für Screenreader', () => {
    laden(stand({ gefragt: true, teilnehmen: true, eigene_punkte: 98, rangliste: { oben: plaetze(3), eigener: null, teilnehmende: 12 } }));

    const punkte = el().querySelector('[data-testid="platz"] .rangliste-punkte')!;
    const wort = punkte.querySelector('.cdk-visually-hidden');
    expect(wort?.textContent?.trim()).toBe('Punkte');
    const sichtbar = Array.from(punkte.childNodes).filter((n) => n !== wort).map((n) => n.textContent).join('').trim();
    expect(sichtbar).toMatch(/^\d+$/);
    expect(el().textContent).toContain('12 machen mit');
  });

  it('zeigt den eigenen Platz unter den ersten zehn extra', () => {
    laden(
      stand({
        gefragt: true,
        teilnehmen: true,
        rangliste: { oben: plaetze(0), eigener: { platz: 14, name: 'Flinke Amsel 42', punkte: 3, ich: true }, teilnehmende: 20 },
      }),
    );

    expect(knopf('eigener').textContent).toContain('14.');
    expect(knopf('eigener').textContent).toContain('Flinke Amsel 42');
  });

  it('unter zehn Teilnehmenden nur der Hinweis und die eigenen Punkte', () => {
    laden(stand({ gefragt: true, teilnehmen: true, eigene_punkte: 30 }));

    expect(el().querySelector('[data-testid="platz"]')).toBeNull();
    expect(knopf('zu-wenige').textContent).toContain('sobald 10 mitmachen');
    expect(knopf('zu-wenige').textContent).toContain('Deine Punkte in dieser Saison: 30');
  });

  it('Anzeigename nur auf aktive Wahl, standardmäßig der Ranglistenname', () => {
    laden(stand({ gefragt: true, teilnehmen: true }));
    const radios = el().querySelectorAll<HTMLInputElement>('input[type="radio"]');
    expect(radios[0].checked).toBeTrue();
    expect(radios[1].checked).toBeFalse();

    radios[1].click();
    const anfrage = http.expectOne((r) => r.method === 'PUT');
    expect(anfrage.request.body).toEqual({ teilnehmen: true, mit_anzeigename: true, wortlaut: 'rangliste-2026-11-25' });
    anfrage.flush(null);
    http.expectOne(URL).flush(stand({ gefragt: true, teilnehmen: true, mit_anzeigename: true }));
  });

  it('setzt die Namenswahl zurück, wenn das Speichern scheitert', () => {
    laden(stand({ gefragt: true, teilnehmen: true }));
    const zufall = knopf('name-zufall') as unknown as HTMLInputElement;
    const anzeigename = knopf('name-anzeigename') as unknown as HTMLInputElement;

    anzeigename.click();
    expect(anzeigename.checked).toBeTrue();
    http.expectOne((r) => r.method === 'PUT').flush('', { status: 500, statusText: 'Fehler' });
    fixture.detectChanges();

    expect(el().querySelector('.rangliste-fehler')).not.toBeNull();
    expect(zufall.checked).toBeTrue();
    expect(anzeigename.checked).toBeFalse();
  });

  it('setzt auch die Rückkehr zum Ranglistennamen zurück, wenn das Speichern scheitert', () => {
    laden(stand({ gefragt: true, teilnehmen: true, mit_anzeigename: true }));
    const zufall = knopf('name-zufall') as unknown as HTMLInputElement;
    const anzeigename = knopf('name-anzeigename') as unknown as HTMLInputElement;
    expect(anzeigename.checked).toBeTrue();

    zufall.click();
    http.expectOne((r) => r.method === 'PUT').flush('', { status: 500, statusText: 'Fehler' });
    fixture.detectChanges();

    expect(anzeigename.checked).toBeTrue();
    expect(zufall.checked).toBeFalse();
  });

  it('zeigt einen Platzhalter, solange der Ranglistenname noch nicht vergeben ist', () => {
    laden(stand({ gefragt: true, teilnehmen: true, ranglistenname: null }));

    expect(el().querySelector('.rangliste-name')!.textContent).toContain('wird gerade vergeben');
  });

  it('„Aus der Rangliste nehmen“ wirkt sofort ohne Rückfrage', () => {
    laden(stand({ gefragt: true, teilnehmen: true, mit_anzeigename: true }));

    knopf('raus').click();
    const anfrage = http.expectOne((r) => r.method === 'PUT');
    expect(anfrage.request.body).toEqual({ teilnehmen: false, mit_anzeigename: false, wortlaut: 'rangliste-2026-11-25' });
    anfrage.flush(null);
    fixture.detectChanges();

    expect(knopf('ohne').textContent).toContain('Du bist nicht in der Rangliste.');
    http.expectOne(URL).flush(stand({ gefragt: true, teilnehmen: false }));
  });

  it('nach einem Nein erneut nur mit dem Wortlaut vor Augen', () => {
    laden(stand({ gefragt: true, teilnehmen: false }));
    expect(el().querySelector('[data-testid="frage"]')).toBeNull();

    (el().querySelector('.rangliste-doch') as HTMLButtonElement).click();
    fixture.detectChanges();

    expect(el().querySelector('#rangliste-wortlaut')!.textContent).toContain(WORTLAUT);
  });

  it('ohne Voraussetzung nicht in der Liste, Widerruf bleibt erreichbar', () => {
    laden(stand({ gefragt: true, teilnehmen: true, voraussetzungen: false }));

    expect(el().querySelector('[data-testid="platz"]')).toBeNull();
    expect(knopf('ruhend').textContent).toContain('stehst aber gerade nicht darin');
    knopf('raus-ruhend').click();
    const anfrage = http.expectOne((r) => r.method === 'PUT');
    expect(anfrage.request.body.teilnehmen).toBeFalse();
    anfrage.flush(null);
    http.expectOne(URL).flush(stand({ gefragt: true, teilnehmen: false, voraussetzungen: false }));
  });

  it('vergangene Saisons nur als Summe', () => {
    laden(stand({ gefragt: true, teilnehmen: true, vergangene: [{ name: 'Herbst 26', punkte: 40 }] }));

    expect(knopf('vergangene').textContent).toContain('Herbst 26: 40 Punkte');
  });

  it('meldet einen Fehler beim Speichern', () => {
    laden(stand());

    knopf('nein').click();
    http.expectOne((r) => r.method === 'PUT').flush('', { status: 500, statusText: 'Fehler' });
    fixture.detectChanges();

    expect(el().querySelector('.rangliste-fehler')).not.toBeNull();
    expect(el().querySelector('[data-testid="frage"]')).not.toBeNull();
  });

  describe('Fortschritt bis zur Rangliste (Schalter rangliste_fortschritt, 08.12.2026)', () => {
    function balken(): HTMLElement | null {
      return el().querySelector('[role="progressbar"]');
    }

    function einladung(): HTMLAnchorElement | null {
      return el().querySelector('[data-testid="einladung"] a');
    }

    it('wer mitspielt, sieht ab sechs „N von 10“ mit Leiste, ohne Einladung', () => {
      laden(stand({ buehne: true, gefragt: true, teilnehmen: true, eigene_punkte: 12, fortschritt: { teilnehmende: 7, ab: 6 } }));

      const text = el().querySelector('[data-testid="fortschritt"]')!.textContent!.replace(/\s+/g, ' ');
      expect(text).toContain('7 von 10 machen schon mit, die Rangliste startet ab 10.');
      // Nicht nur Farbe: Zahl im Text, die Leiste mit Wert für Screenreader
      expect(balken()!.getAttribute('aria-valuenow')).toBe('7');
      expect(balken()!.getAttribute('aria-valuemin')).toBe('0');
      expect(balken()!.getAttribute('aria-valuemax')).toBe('10');
      expect(balken()!.getAttribute('aria-valuetext')).toBe('7 von 10');
      expect(balken()!.getAttribute('aria-label')).toBeTruthy();
      expect(el().textContent).toContain('Deine Punkte in dieser Saison: 12.');
      expect(einladung()).toBeNull();
      expect(el().querySelector('[data-testid="zu-wenige"]')).toBeNull();
    });

    it('wer mitspielt, sieht unter sechs weiter nur den bisherigen Satz, ohne Zahl und Leiste', () => {
      laden(stand({ buehne: true, gefragt: true, teilnehmen: true, eigene_punkte: 12, fortschritt: { teilnehmende: null, ab: 6 } }));

      expect(el().querySelector('[data-testid="zu-wenige"]')!.textContent).toContain('Die Rangliste erscheint, sobald 10 mitmachen.');
      expect(balken()).toBeNull();
      expect(einladung()).toBeNull();
    });

    it('wer nicht mitspielt, sieht ab sechs Zahl, Leiste und eine Einladung zur Spielgefühl-Wahl', () => {
      laden(stand({ buehne: true, gefragt: false, teilnehmen: false, fortschritt: { teilnehmende: 6, ab: 6 } }));

      const text = el().querySelector('[data-testid="fortschritt"]')!.textContent!.replace(/\s+/g, ' ');
      expect(text).toContain('6 von 10 machen schon mit, die Rangliste startet ab 10.');
      expect(balken()!.getAttribute('aria-valuenow')).toBe('6');
      expect(el().querySelector('[data-testid="einladung"]')!.textContent).toContain('Mach mit, wenn du magst.');
      expect(einladung()!.getAttribute('href')).toBe('/einwilligung#spielgefuehl');
      // Keine Vorauswahl, keine eigene Frage, kein Name: nur der Weg zur Wahl
      expect(el().querySelector('button')).toBeNull();
      expect(el().querySelector('input')).toBeNull();
      expect(el().querySelector('[data-testid="platz"]')).toBeNull();
    });

    it('wer nicht mitspielt, sieht unter sechs den Satz von Jura ohne Zahl und Leiste', () => {
      laden(stand({ buehne: true, gefragt: false, teilnehmen: null, voraussetzungen: false, fortschritt: { teilnehmende: null, ab: 6 } }));

      const text = el().querySelector('[data-testid="einladung"]')!.textContent!.replace(/\s+/g, ' ');
      expect(text).toContain('Die Rangliste startet ab 10. Mach mit, wenn du magst.');
      expect(text).not.toMatch(/\d+ von/);
      expect(balken()).toBeNull();
      expect(einladung()).not.toBeNull();
    });

    it('führt auf Wunsch zur Wahl auf derselben Seite', () => {
      fixture.componentRef.setInput('wahlPfad', '/fortschritt');
      fixture.componentRef.setInput('wahlAnker', 'spielgefuehl-wahl');
      laden(stand({ buehne: true, teilnehmen: false, fortschritt: { teilnehmende: 8, ab: 6 } }));

      expect(einladung()!.getAttribute('href')).toBe('/fortschritt#spielgefuehl-wahl');
    });

    it('meldet, ob die Einladung steht', () => {
      const meldungen: boolean[] = [];
      fixture.componentInstance.einladungSichtbar.subscribe((x) => meldungen.push(x));
      laden(stand({ buehne: true, teilnehmen: false, fortschritt: { teilnehmende: 8, ab: 6 } }));

      expect(meldungen).toEqual([true]);
    });

    it('ohne Fortschritt (Schalter aus oder ab zehn) für Nicht-Mitspielende nichts', () => {
      const meldungen: boolean[] = [];
      fixture.componentInstance.einladungSichtbar.subscribe((x) => meldungen.push(x));
      laden(stand({ buehne: true, teilnehmen: false, fortschritt: null }));

      expect(el().querySelector('[data-testid="rangliste"]')).toBeNull();
      expect(meldungen).toEqual([false]);
    });
  });

  it('ohne Schalter rangliste_klein und herausforderung fragt und zeigt keiner der Teile etwas', () => {
    laden(stand({ buehne: true, teilnehmen: true, eigene_punkte: 45, fortschritt: { teilnehmende: null, ab: 6 } }));

    expect(el().querySelector('app-kleine-rangliste, app-herausforderung')).toBeNull();
    expect(el().querySelector('[data-testid="zu-wenige"]')).not.toBeNull();
  });

  it('mit Schalter: Steht die kleine Rangliste, entfällt „erscheint, sobald …“', () => {
    miteinander.set(true);
    laden(stand({ buehne: true, teilnehmen: true, eigene_punkte: 45, fortschritt: { teilnehmende: null, ab: 6 } }));
    http.expectOne(`${URL}/miteinander`).flush({
      aktiv: true,
      spielt_mit: true,
      klein: {
        frage: { ja: true, wortlaut: 'w', text: 't' },
        moeglich: true,
        plaetze: [{ platz: 1, name: 'Stille Eule 3', zahl: 45, ich: true }],
        eigene_punkte: 45,
        abstand: null,
        naechster_platz: null,
        mitspielende: 3,
        ab: 10,
        ab_personen: 3,
      },
      teams: [],
      herausforderung: null,
    });
    fixture.detectChanges();

    expect(el().querySelector('[data-testid="kleine-rangliste"]')).not.toBeNull();
    expect(el().querySelector('[data-testid="zu-wenige"]')).toBeNull();
  });
});
