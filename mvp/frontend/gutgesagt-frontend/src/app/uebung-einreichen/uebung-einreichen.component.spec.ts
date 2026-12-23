import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';

import { LEGAL_ENTITY } from '../shared/legal-entity';
import { entwuerfeLoeschen } from '../einwilligung/entwurf-vor-einwilligung';
import { Art9EinwilligungZustand } from '../services/art9-einwilligung-zustand';
import { UEBUNG_EINREICHEN_URL } from '../services/uebung-einreichen.service';
import { leereUebung, UebungEinreichenComponent } from './uebung-einreichen.component';

describe('UebungEinreichenComponent', () => {
  let fixture: ComponentFixture<UebungEinreichenComponent>;
  let http: HttpTestingController;
  const seite = () => fixture.nativeElement as HTMLElement;

  beforeEach(() => {
    TestBed.configureTestingModule({
      imports: [UebungEinreichenComponent],
      providers: [provideHttpClient(), provideHttpClientTesting(), provideRouter([])],
    });
    fixture = TestBed.createComponent(UebungEinreichenComponent);
    http = TestBed.inject(HttpTestingController);
    fixture.detectChanges();
  });

  afterEach(() => {
    http.verify();
    entwuerfeLoeschen();
  });

  const antworten = (aktiv: boolean, einreichungen: unknown[] = []) => {
    http.expectOne(UEBUNG_EINREICHEN_URL).flush({ aktiv, einreichungen });
    fixture.detectChanges();
  };

  it('zeigt ohne Schalter kein Formular, die eigenen mit Grund aber schon', () => {
    antworten(false, [{ id: 'e1', art: 'antworten', inhalt: leereUebung(), status: 'abgelehnt', grund: 'Ton passt nicht' }]);
    expect(seite().querySelector('form')).toBeNull();
    expect(seite().querySelector('[data-testid="eigene-uebung"]')!.textContent).toContain('Ton passt nicht');
  });

  it('nennt bei einer abgelehnten den Weg zum Widerspruch, sonst nicht', () => {
    const uebung = (id: string, status: string) => ({ id, art: 'antworten', inhalt: leereUebung(), status, grund: null });
    antworten(true, [uebung('e1', 'abgelehnt'), uebung('e2', 'erschienen')]);
    const saetze = seite().querySelectorAll('[data-testid="widerspruch"]');
    expect(saetze.length).toBe(1);
    expect(saetze[0].textContent).toBe(`Du hältst das für falsch? Schreib an ${LEGAL_ENTITY.KONTAKT_MAIL}.`);
    expect(saetze[0].querySelector('a')!.getAttribute('href')).toBe(`mailto:${LEGAL_ENTITY.KONTAKT_MAIL}`);
  });

  it('sagt über dem Knopf, was gespeichert wird und dass der Widerruf löscht', () => {
    antworten(true);
    const hinweis = seite().querySelector('[data-testid="einreichen-datenschutz"]')!;
    expect(hinweis.textContent!.replace(/\s+/g, ' ').trim()).toBe(
      'Deine Übung speichern wir mit deinem Konto. Deine Einwilligung zu besonderen Daten gilt auch für sie; ' +
        'widerrufst du, löschen wir sie. Datenschutz',
    );
    expect(hinweis.querySelector('a')!.getAttribute('href')).toBe('/datenschutz#uebung-einreichen');
  });

  it('sagt über dem Knopf, wer prüft und was bei einer Ablehnung gilt (Wortlaut Jura 23.12.2026)', () => {
    antworten(true);
    const hinweis = seite().querySelector('[data-testid="einreichen-pruefung"]')!;
    expect(hinweis.textContent!.replace(/\s+/g, ' ').trim()).toBe(
      'Ein Mensch aus unserem Team prüft jede Übung. Einen Anspruch auf Veröffentlichung gibt es nicht. Wir lehnen etwa ab, ' +
        'was gegen Abschnitt 6 der Nutzungsbedingungen verstößt oder nicht zu den Übungen passt, und können eine Übung auch ' +
        'später zurückziehen. Den Grund siehst du unter „Deine Übungen“. Hältst du die Entscheidung für falsch, schreib uns; ' +
        'ein Mensch prüft sie erneut.',
    );
    expect(Array.from(hinweis.querySelectorAll('a'), (a) => [a.textContent, a.getAttribute('href')])).toEqual([
      ['Nutzungsbedingungen', '/nutzungsbedingungen'],
      ['schreib uns', `mailto:${LEGAL_ENTITY.KONTAKT_MAIL}`],
    ]);
    const knopf = seite().querySelector('button[type="submit"]')!;
    expect(hinweis.compareDocumentPosition(knopf) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  it('schickt die Übung mit der Kennung des CC0-Hinweises', () => {
    antworten(true);
    const komponente = fixture.componentInstance;
    komponente.inhalt.beste = 'c';
    komponente.einreichen({ invalid: false, resetForm: () => undefined } as never);
    const anfrage = http.expectOne({ method: 'POST', url: UEBUNG_EINREICHEN_URL });
    expect(anfrage.request.body.art).toBe('antworten');
    expect(anfrage.request.body.cc0_wortlaut).toContain('formular');
    anfrage.flush({ aktiv: true, einreichungen: [] });
    expect(anfrage.request.body.inhalt.beste).toBe('c');
    expect(komponente.meldung()).toContain('Redaktion');
    expect(komponente.inhalt.beste).withContext('die nächste beginnt wieder ohne Wahl').toBeNull();
  });

  it('Art und beste Antwort: Auswahlfeld und Radios der App, mit Namen für Screenreader', async () => {
    antworten(true);
    await fixture.whenStable();
    fixture.detectChanges();
    const auswahl = seite().querySelector('[role="combobox"]') as HTMLElement;
    expect(seite().querySelector('#art-name')!.textContent).toBe('Art');
    expect(auswahl.getAttribute('aria-labelledby')).toContain('art-name');
    auswahl.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown', keyCode: 40 } as KeyboardEventInit));
    expect(fixture.componentInstance.art).toBe('nachfragen');

    const radios = seite().querySelectorAll<HTMLInputElement>('input[type="radio"]');
    expect(Array.from(radios, (r) => r.checked)).withContext('keine Vorauswahl').toEqual([false, false, false]);
    expect(radios[2].labels![0].textContent!.trim()).toBe('Antwort C: Wirkt am besten');
    radios[2].click();
    expect(fixture.componentInstance.inhalt.beste).toBe('c');
  });

  it('ohne Einwilligung steht der Hinweis über dem Formular; mit ihr nicht', () => {
    antworten(true);
    const hinweis = () => seite().querySelector('[data-testid="einwilligung-hinweis"]');
    expect(hinweis()).toBeNull();
    TestBed.inject(Art9EinwilligungZustand).setzen('fehlt');
    fixture.detectChanges();
    expect(hinweis()!.compareDocumentPosition(seite().querySelector('form')!) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  it('403 ohne Einwilligung: kein Fehlercode, der Hinweis zeigt sich, das Geschriebene bleibt', () => {
    antworten(true);
    const zeigen = spyOn(TestBed.inject(Art9EinwilligungZustand), 'hinweisZeigen');
    fixture.componentInstance.inhalt.aussage = 'Mein Satz';
    fixture.componentInstance.inhalt.beste = 'a';
    fixture.componentInstance.einreichen({ invalid: false } as never);
    http.expectOne({ method: 'POST', url: UEBUNG_EINREICHEN_URL })
      .flush({ detail: 'art9_einwilligung_fehlt' }, { status: 403, statusText: 'Forbidden' });
    expect(fixture.componentInstance.meldung()).toBe('');
    expect(zeigen).toHaveBeenCalledTimes(1);
    expect(fixture.componentInstance.inhalt.aussage).toBe('Mein Satz');
  });

  it('das Geschriebene übersteht den Umweg über die Einwilligung', async () => {
    antworten(true);
    TestBed.inject(Art9EinwilligungZustand).setzen('fehlt');
    await fixture.whenStable();
    fixture.detectChanges();
    const satz = () => seite().querySelector<HTMLTextAreaElement>('#aussage')!;
    satz().value = 'Mein Satz';
    satz().dispatchEvent(new Event('input'));
    fixture.componentInstance.art = 'einladen';
    seite().querySelector<HTMLButtonElement>('[data-testid="einwilligung-hinweis"] button')!.click();
    fixture.destroy();

    fixture = TestBed.createComponent(UebungEinreichenComponent);
    fixture.detectChanges();
    antworten(true);
    await fixture.whenStable();
    fixture.detectChanges();
    expect(satz().value).toBe('Mein Satz');
    expect(fixture.componentInstance.art).toBe('einladen');
    expect(fixture.componentInstance.inhalt.beste).withContext('noch nicht gewählt bleibt so').toBeNull();
    expect(seite().querySelector('input[type="radio"]:checked')).toBeNull();

    // Noch einmal, jetzt mit eigener Wahl
    seite().querySelectorAll<HTMLInputElement>('input[type="radio"]')[2].click();
    seite().querySelector<HTMLButtonElement>('[data-testid="einwilligung-hinweis"] button')!.click();
    fixture.destroy();
    fixture = TestBed.createComponent(UebungEinreichenComponent);
    fixture.detectChanges();
    antworten(true);
    await fixture.whenStable();
    fixture.detectChanges();
    expect(Array.from(seite().querySelectorAll<HTMLInputElement>('input[type="radio"]'), (r) => r.checked)).toEqual([false, false, true]);
  });

  it('Einreichen geht erst nach eigener Wahl; bis dahin steht da, dass sie fehlt', async () => {
    antworten(true);
    await fixture.whenStable();
    for (const feld of Array.from(seite().querySelectorAll<HTMLInputElement>('input[type="text"], textarea'))) {
      feld.value = 'Text';
      feld.dispatchEvent(new Event('input'));
    }
    fixture.detectChanges();
    const knopf = seite().querySelector<HTMLButtonElement>('button[type="submit"]')!;
    const gruppe = seite().querySelector('[role="radiogroup"]')!;
    const hinweis = () => seite().querySelector('[data-testid="wahl-fehlt"]');
    expect(knopf.disabled).toBeTrue();
    expect(hinweis()!.textContent).toBe('Wähl noch, welche Antwort am besten wirkt.');
    expect(gruppe.getAttribute('aria-describedby')).toBe(hinweis()!.id);
    expect(gruppe.getAttribute('aria-required')).toBe('true');
    fixture.componentInstance.einreichen({ invalid: false } as never);
    http.expectNone({ method: 'POST', url: UEBUNG_EINREICHEN_URL });

    seite().querySelectorAll<HTMLInputElement>('input[type="radio"]')[0].click();
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();
    expect(knopf.disabled).toBeFalse();
    expect(hinweis()).toBeNull();
    expect(gruppe.hasAttribute('aria-describedby')).toBeFalse();
  });

  it('nennt den Grund des Servers, wenn er nicht annimmt', () => {
    antworten(true);
    fixture.componentInstance.inhalt.beste = 'a';
    fixture.componentInstance.einreichen({ invalid: false } as never);
    http.expectOne({ method: 'POST', url: UEBUNG_EINREICHEN_URL })
      .flush({ detail: 'Es warten schon 5 Übungen.' }, { status: 409, statusText: 'Conflict' });
    expect(fixture.componentInstance.meldung()).toBe('Es warten schon 5 Übungen.');
  });
});
