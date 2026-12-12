import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { provideNoopAnimations } from '@angular/platform-browser/animations';
import { provideRouter } from '@angular/router';

import { environment } from '../../../environments/environment';
import { ImportAntwort, SaalSpruchListe } from '../../services/saal-spruch.service';
import { AKTIONEN_TITEL, SaalSpruecheComponent, saalTag } from './saal-sprueche.component';

const URL = `${environment.baseUrl}/api/v1/moderation/saal-sprueche`;

function liste(teil: Partial<SaalSpruchListe> = {}): SaalSpruchListe {
  return {
    sprueche: [{ datum: '2026-12-04', text: 'Das bringt doch alles nichts.' }],
    schalter_wirksam: false,
    heute: '2026-12-04',
    text_max: 200,
    ...teil,
  };
}

describe('SaalSpruecheComponent', () => {
  let fixture: ComponentFixture<SaalSpruecheComponent>;
  let http: HttpTestingController;

  beforeEach(() => {
    TestBed.configureTestingModule({
      imports: [SaalSpruecheComponent],
      providers: [provideHttpClient(), provideHttpClientTesting(), provideNoopAnimations(), provideRouter([])],
    });
    fixture = TestBed.createComponent(SaalSpruecheComponent);
    http = TestBed.inject(HttpTestingController);
    fixture.detectChanges();
  });

  afterEach(() => http.verify());

  it('zeigt die Sprüche ab heute mit Tag und Schalterstand', () => {
    http.expectOne(URL).flush(liste());
    fixture.detectChanges();
    const el: HTMLElement = fixture.nativeElement;

    expect(el.querySelector('[data-testid="saal-sprueche-zustand"]')!.textContent).toContain('aus');
    const eintrag = el.querySelector('[data-testid="saal-spruch-eintrag"]')!;
    expect(eintrag.textContent).toContain('Fr 04.12.2026');
    expect(eintrag.textContent).toContain('heute');
    expect(eintrag.textContent).toContain('Das bringt doch alles nichts.');
  });

  it('legt einen Spruch je Tag fest, auch bei Schalter aus', () => {
    http.expectOne(URL).flush(liste({ sprueche: [] }));
    fixture.detectChanges();
    const komponente = fixture.componentInstance;
    komponente.datum = '2026-12-05';
    komponente.text = '  Klimaschutz kostet nur.  ';
    komponente.speichern();

    const anfrage = http.expectOne(`${URL}/2026-12-05`);
    expect(anfrage.request.method).toBe('PUT');
    expect(anfrage.request.body).toEqual({ text: 'Klimaschutz kostet nur.', anlass_titel: null });
    anfrage.flush(liste({ sprueche: [{ datum: '2026-12-05', text: 'Klimaschutz kostet nur.' }] }));
    fixture.detectChanges();

    expect(komponente.datum).toBe('');
    expect(fixture.nativeElement.textContent).toContain('Sa 05.12.2026');
  });

  for (const [treffer, warnt] of [[0, true], [3, false], [null, false]] as const) {
    it(`warnt nach dem Speichern bei ${treffer} Treffern: ${warnt} (Rundgang 2)`, () => {
      http.expectOne(URL).flush(liste({ sprueche: [] }));
      fixture.detectChanges();
      const komponente = fixture.componentInstance;
      komponente.datum = '2026-12-05';
      komponente.text = 'Klimaschutz kostet nur.';
      komponente.speichern();
      http.expectOne(`${URL}/2026-12-05`).flush(liste({ treffer_gespeichert: treffer }));
      fixture.detectChanges();

      const warnung = fixture.nativeElement.querySelector('[data-testid="saal-spruch-warnung"]') as HTMLElement;
      expect(warnung.getAttribute('role')).toBe('status');
      if (warnt) {
        expect(warnung.textContent).toContain('findet die Suche noch keine Antwort');
        expect(warnung.textContent).toContain('„Klimaschutz kostet nur.“');
      } else {
        expect(warnung.textContent!.trim()).toBe('');
      }
    });
  }

  it('entfernt einen Spruch und lädt die Liste neu', () => {
    http.expectOne(URL).flush(liste());
    fixture.detectChanges();
    fixture.componentInstance.entfernen({ datum: '2026-12-04', text: 'x' });

    const anfrage = http.expectOne(`${URL}/2026-12-04`);
    expect(anfrage.request.method).toBe('DELETE');
    anfrage.flush(null, { status: 204, statusText: 'No Content' });
    http.expectOne(URL).flush(liste({ sprueche: [] }));
    fixture.detectChanges();

    expect(fixture.nativeElement.textContent).toContain('Ab heute keine Aktion festgelegt.');
  });

  it('Entfernen: Eintrag sofort weg, auch wenn das Nachladen scheitert', () => {
    http.expectOne(URL).flush(liste());
    fixture.detectChanges();
    fixture.componentInstance.entfernen({ datum: '2026-12-04', text: 'x' });
    http.expectOne(`${URL}/2026-12-04`).flush(null, { status: 204, statusText: 'No Content' });
    http.expectOne(URL).flush(null, { status: 502, statusText: 'Bad Gateway' });
    fixture.detectChanges();

    expect(fixture.nativeElement.querySelector('[data-testid="saal-spruch-eintrag"]')).toBeNull();
  });

  it('„Ändern“ füllt das Formular und setzt den Fokus ins Textfeld', () => {
    http.expectOne(URL).flush(liste());
    fixture.detectChanges();
    const el: HTMLElement = fixture.nativeElement;
    (el.querySelector('[data-testid="saal-spruch-eintrag"] button') as HTMLButtonElement).click();
    fixture.detectChanges();

    expect(fixture.componentInstance.text).toBe('Das bringt doch alles nichts.');
    expect(document.activeElement).toBe(el.querySelector('[data-testid="saal-spruch-textfeld"]'));
  });

  it('„Suche ansehen“ zeigt, was „Antworten ansehen“ finden würde', () => {
    http.expectOne(URL).flush(liste());
    fixture.detectChanges();
    const link = fixture.nativeElement.querySelector('[data-testid="saal-spruch-suche"]') as HTMLAnchorElement;
    expect(link.getAttribute('href')).toBe(`/result?searchQuery=${encodeURIComponent('Das bringt doch alles nichts.')}`);
  });

  it('ohne Tag oder Text kein Speichern', () => {
    http.expectOne(URL).flush(liste());
    const komponente = fixture.componentInstance;
    komponente.datum = '2026-12-05';
    komponente.text = '   ';
    expect(komponente.vollstaendig()).toBeFalse();
    komponente.speichern();
    http.expectNone(`${URL}/2026-12-05`);
  });

  it('heißt „Aktionen“, öffentlich nie „Spruch“ (12.12.2026)', () => {
    http.expectOne(URL).flush(liste({ sprueche: [] }));
    fixture.detectChanges();
    const el: HTMLElement = fixture.nativeElement;

    expect(AKTIONEN_TITEL).toBe('Aktionen');
    expect(el.querySelector('h3')!.textContent!.trim()).toBe('Aktionen');
    expect(el.textContent).not.toMatch(/Spruch|Sprüche/);
    const anlass = el.querySelector('[data-testid="saal-spruch-anlassfeld"]') as HTMLInputElement;
    expect(anlass.getAttribute('placeholder')).toBe('z. B. ❄️ Eis am Windrad');
  });

  it('legt eine Aktion mit Anlass fest und zeigt den Anlass in der Liste', () => {
    http.expectOne(URL).flush(liste({ sprueche: [] }));
    fixture.detectChanges();
    const komponente = fixture.componentInstance;
    komponente.datum = '2026-12-14';
    komponente.text = 'Im Winter fliegt doch Eis vom Windrad!';
    komponente.anlass = '  ❄️ Eis am Windrad ';
    komponente.speichern();

    const anfrage = http.expectOne(`${URL}/2026-12-14`);
    expect(anfrage.request.body).toEqual({ text: 'Im Winter fliegt doch Eis vom Windrad!', anlass_titel: '❄️ Eis am Windrad' });
    anfrage.flush(
      liste({ sprueche: [{ datum: '2026-12-14', text: 'Im Winter fliegt doch Eis vom Windrad!', anlass_titel: '❄️ Eis am Windrad' }] }),
    );
    fixture.detectChanges();

    expect(komponente.anlass).toBe('');
    const anlass = fixture.nativeElement.querySelector('[data-testid="saal-spruch-anlass"]') as HTMLElement;
    expect(anlass.textContent!.trim()).toBe('❄️ Eis am Windrad');
  });

  it('„Ändern“ übernimmt den Anlass ins Formular', () => {
    http.expectOne(URL).flush(liste());
    fixture.componentInstance.bearbeiten({ datum: '2026-12-05', text: 'x', anlass_titel: '❄️ Eis' });
    expect(fixture.componentInstance.anlass).toBe('❄️ Eis');
    fixture.componentInstance.bearbeiten({ datum: '2026-12-05', text: 'x' });
    expect(fixture.componentInstance.anlass).toBe('');
  });

  describe('Aktionen-Datei importieren', () => {
    const DATEI = 'themen:\n  eis: {anlass: ❄️ Eis am Windrad, aussage: Eis!}\ntage:\n- {datum: 2026-12-14, thema: eis, aktion: true}\n';
    const VORSCHAU: ImportAntwort = {
      zeilen: [
        { datum: '2026-12-03', text: 'Eis!', anlass_titel: '❄️ Eis am Windrad', stand: 'vergangen', hinweis: null },
        { datum: '2026-12-14', text: 'Eis!', anlass_titel: '❄️ Eis am Windrad', stand: 'neu', hinweis: null },
        { datum: '2026-12-15', text: 'alt?', anlass_titel: null, stand: 'ersetzt', hinweis: null },
        { datum: '2026-12-16', text: null, anlass_titel: null, stand: 'fehler', hinweis: 'Thema fehlt unter „themen“.' },
      ],
      uebernommen: 0,
      liste: null,
    };

    function waehlen(inhalt = DATEI, name = 'aktionen.yaml'): Promise<void> {
      const datei = new File([inhalt], name, { type: 'application/yaml' });
      const feld = { files: [datei], value: 'C:\\fakepath\\aktionen.yaml' } as unknown as HTMLInputElement;
      return fixture.componentInstance.dateiGewaehlt({ target: feld } as unknown as Event);
    }

    beforeEach(() => {
      http.expectOne(URL).flush(liste({ sprueche: [] }));
      fixture.detectChanges();
    });

    it('zeigt erst eine Vorschau mit Tag, Anlass, Aussage und Stand; gespeichert wird nichts', async () => {
      await waehlen();
      const anfrage = http.expectOne(`${URL}/import`);
      expect(anfrage.request.method).toBe('POST');
      expect(anfrage.request.body).toEqual({ inhalt: DATEI, uebernehmen: false });
      anfrage.flush(VORSCHAU);
      fixture.detectChanges();

      const el: HTMLElement = fixture.nativeElement;
      const vorschau = el.querySelector('[data-testid="aktionen-vorschau"]') as HTMLElement;
      expect(vorschau.getAttribute('role')).toBe('region');
      expect(vorschau.textContent).toContain('aktionen.yaml');
      expect(vorschau.textContent).toContain('2 von 4 Tagen');
      const zeilen = Array.from(el.querySelectorAll('[data-testid="aktionen-vorschau-zeile"]')).map((z) =>
        z.textContent!.replace(/\s+/g, ' ').trim(),
      );
      expect(zeilen[0]).toContain('Do 03.12.2026 · vergangen, übersprungen');
      expect(zeilen[1]).toContain('Mo 14.12.2026 · neu');
      expect(zeilen[1]).toContain('❄️ Eis am Windrad');
      expect(zeilen[1]).toContain('„Eis!“');
      expect(zeilen[2]).toContain('ersetzt');
      expect(zeilen[3]).toContain('nicht lesbar, übersprungen');
      expect(zeilen[3]).toContain('Thema fehlt');
      const knopf = el.querySelector('[data-testid="aktionen-uebernehmen"]') as HTMLButtonElement;
      expect(knopf.textContent).toContain('Übernehmen (2)');
      expect(knopf.disabled).toBeFalse();
    });

    it('„Übernehmen“ schickt dieselbe Datei mit uebernehmen und zeigt die neue Liste', async () => {
      await waehlen();
      http.expectOne(`${URL}/import`).flush(VORSCHAU);
      fixture.detectChanges();
      (fixture.nativeElement.querySelector('[data-testid="aktionen-uebernehmen"]') as HTMLButtonElement).click();

      const anfrage = http.expectOne(`${URL}/import`);
      expect(anfrage.request.body).toEqual({ inhalt: DATEI, uebernehmen: true });
      anfrage.flush({
        ...VORSCHAU,
        uebernommen: 2,
        liste: liste({ sprueche: [{ datum: '2026-12-14', text: 'Eis!', anlass_titel: '❄️ Eis am Windrad' }] }),
      });
      fixture.detectChanges();

      const el: HTMLElement = fixture.nativeElement;
      expect(el.querySelector('[data-testid="aktionen-vorschau"]')).toBeNull();
      expect(el.querySelector('[data-testid="saal-spruch-anlass"]')!.textContent).toContain('❄️ Eis am Windrad');
    });

    it('ohne übernehmbare Tage bleibt „Übernehmen“ aus; „Verwerfen“ schließt die Vorschau', async () => {
      await waehlen();
      http.expectOne(`${URL}/import`).flush({ ...VORSCHAU, zeilen: [VORSCHAU.zeilen[0], VORSCHAU.zeilen[3]] });
      fixture.detectChanges();
      const el: HTMLElement = fixture.nativeElement;
      expect((el.querySelector('[data-testid="aktionen-uebernehmen"]') as HTMLButtonElement).disabled).toBeTrue();

      (el.querySelector('[data-testid="aktionen-verwerfen"]') as HTMLButtonElement).click();
      fixture.detectChanges();
      expect(el.querySelector('[data-testid="aktionen-vorschau"]')).toBeNull();
      // Fokus zurück auf den sichtbaren Knopf, nicht aufs versteckte Dateifeld
      expect(document.activeElement).toBe(el.querySelector('[data-testid="aktionen-datei-knopf"]'));
      http.expectNone(`${URL}/import`);
    });

    it('kaputte Datei: der Satz des Servers steht als Status da, keine Vorschau', async () => {
      await waehlen('tage: [offen');
      http.expectOne(`${URL}/import`).flush({ detail: 'Die Datei ist kein gültiges YAML (Zeile 1).' }, { status: 422, statusText: 'Unprocessable' });
      fixture.detectChanges();

      const el: HTMLElement = fixture.nativeElement;
      expect(el.querySelector('[data-testid="aktionen-vorschau"]')).toBeNull();
      expect(el.querySelector('[data-testid="aktionen-import-status"]')!.textContent).toContain('kein gültiges YAML');
    });

    it('zu große Datei: kein Abruf', async () => {
      await waehlen('x'.repeat(256_001));
      fixture.detectChanges();

      http.expectNone(`${URL}/import`);
      expect(fixture.nativeElement.querySelector('[data-testid="aktionen-import-status"]').textContent).toContain('zu groß');
    });
  });

  it('saalTag', () => {
    http.expectOne(URL).flush(liste());
    expect(saalTag('2026-12-06')).toBe('So 06.12.2026');
  });
});
