import { ComponentFixture, TestBed } from '@angular/core/testing';
import { NoopAnimationsModule } from '@angular/platform-browser/animations';
import { MAT_DIALOG_DATA, MatDialogRef } from '@angular/material/dialog';
import { provideRouter } from '@angular/router';
import { NEVER, of, Subject, throwError } from 'rxjs';

import { BeitragAendernDialogComponent, aendernFehlertext } from './beitrag-aendern-dialog.component';
import { KartenDaten } from './karten-daten';
import { MeineBeitraegeService } from '../services/meine-beitraege.service';
import { ReferenceService } from '../services/reference.service';
import { ThemenService } from '../services/themen.service';
import { AuthService } from '../auth/auth.service';

const KLIMA = { schluessel: 'klima', name: 'Klima', motiv: 'themen/klima.svg' };

describe('BeitragAendernDialogComponent', () => {
  let fixture: ComponentFixture<BeitragAendernDialogComponent>;
  let komponente: BeitragAendernDialogComponent;
  let dialogRef: jasmine.SpyObj<MatDialogRef<BeitragAendernDialogComponent>>;
  let beitraege: jasmine.SpyObj<MeineBeitraegeService>;
  let themenService: jasmine.SpyObj<ThemenService>;

  const daten: KartenDaten = {
    id: 'b-1',
    typ: 'commentary',
    titel: 'Wärmepumpen rechnen sich im Altbau',
    text: 'Mit Förderung liegt die Wärmepumpe nach zehn Jahren vorn.',
    erstellt: '2026-09-12T10:00:00',
    autor: 'user-001',
    autorName: null,
    nutzung: 3,
    quellen: [
      { id: 'r-1', url: 'https://example.org/studie', beschreibung: 'Feldtest', notiz: 'Feldtest' },
      // Ohne eigene Notiz zeigt die Karte den Text der Herkunft; der wird keine Notiz.
      { id: 'r-2', url: 'https://example.org/zweite', beschreibung: 'Text einer anderen Person' },
    ],
  };

  function erstellen(karte: KartenDaten = daten): void {
    TestBed.overrideProvider(MAT_DIALOG_DATA, { useValue: karte });
    fixture = TestBed.createComponent(BeitragAendernDialogComponent);
    komponente = fixture.componentInstance;
    fixture.detectChanges();
  }

  function speichernKnopf(): HTMLButtonElement {
    return fixture.nativeElement.querySelector('.speichern-knopf');
  }

  beforeEach(() => {
    dialogRef = jasmine.createSpyObj('MatDialogRef', ['close']);
    beitraege = jasmine.createSpyObj('MeineBeitraegeService', ['beitragAendern']);
    themenService = jasmine.createSpyObj('ThemenService', ['liste', 'aendern']);
    themenService.liste.and.returnValue(of([KLIMA]));

    TestBed.configureTestingModule({
      imports: [BeitragAendernDialogComponent, NoopAnimationsModule],
      providers: [
        provideRouter([]),
        { provide: MAT_DIALOG_DATA, useValue: daten },
        { provide: MatDialogRef, useValue: dialogRef },
        { provide: MeineBeitraegeService, useValue: beitraege },
        { provide: ReferenceService, useValue: jasmine.createSpyObj('ReferenceService', ['addReference', 'isValidUrl']) },
        { provide: ThemenService, useValue: themenService },
        {
          provide: AuthService,
          useValue: { userInfo$: of({ isAuthenticated: true, userId: 'u-1', userName: null, claims: null }) },
        },
      ],
    });
  });

  it('füllt Titel, Text und Herkunft aus dem Beitrag vor', () => {
    erstellen();

    expect(komponente.formular.value).toEqual({
      title: daten.titel!,
      text: daten.text!,
      kurz: '',
      lang: '',
      references: [
        { reference_string: 'https://example.org/studie', description: 'Feldtest' },
        { reference_string: 'https://example.org/zweite', description: undefined },
      ],
    });
  });

  it('behält eine Herkunft ohne Webadresse im Formular: Speichern ersetzt die ganze Liste', () => {
    erstellen({
      ...daten,
      quellen: [
        { id: 'r-1', url: 'https://example.org/studie', notiz: 'Feldtest' },
        { id: 'r-2', url: 'Broschüre der Ortsgruppe, Mai 2026' },
        { id: 'r-3', url: 'www.example.org/ohne-schema' },
      ],
    });

    expect(komponente.formular.value.references).toEqual([
      { reference_string: 'https://example.org/studie', description: 'Feldtest' },
      { reference_string: 'Broschüre der Ortsgruppe, Mai 2026', description: undefined },
      { reference_string: 'www.example.org/ohne-schema', description: undefined },
    ]);
  });

  describe('Themen der Aussage', () => {
    it('zeigt ohne bekannte Aussage keine Themen', () => {
      erstellen();

      expect(fixture.nativeElement.querySelector('.themen-der-aussage')).toBeNull();
    });

    it('zeigt die Themen der Aussage zum Aendern und merkt sich eine Aenderung', () => {
      erstellen({
        ...daten,
        statement: { text: 'Wärmepumpen sind zu teuer', aehnlichkeit: 0, antwortqualitaet: 0, id: 'a-1', themen: [KLIMA] },
      });
      const block: HTMLElement = fixture.nativeElement.querySelector('.themen-der-aussage');

      expect(block.querySelector('.thema-marke')!.textContent!.trim()).toBe('Klima');
      expect(block.textContent).toContain('Gelten für alle Beiträge zu „Wärmepumpen sind zu teuer“');
      expect(komponente.themenGeaendert).toBeFalse();

      (block.querySelector('.themen-umschalter') as HTMLButtonElement).click();
      fixture.detectChanges();
      (block.querySelector('.thema-chip') as HTMLButtonElement).click();

      expect(themenService.aendern).toHaveBeenCalled();
      expect(komponente.themenGeaendert).toBeTrue();
    });
  });

  describe('Kurz- und Langfassung (#551)', () => {
    const mitFassungen: KartenDaten = {
      ...daten,
      extra: {
        kurz: 'Wärmepumpe lohnt sich.',
        lang: 'Mit Förderung und Flächenheizung liegt die Wärmepumpe nach zehn Jahren vorn.',
      },
    };

    function feld(id: string): HTMLTextAreaElement | null {
      return fixture.nativeElement.querySelector(`textarea#${id}`);
    }

    it('zeigt beim Kommentar beide Fassungen, vorbefüllt', () => {
      erstellen(mitFassungen);

      expect(feld('aendern-kurz')!.value).toBe(mitFassungen.extra!.kurz!);
      expect(feld('aendern-lang')!.value).toBe(mitFassungen.extra!.lang!);
    });

    it('zeigt bei der Hintergrundinfo keine Fassungen', () => {
      erstellen({ ...daten, typ: 'generictext' });

      expect(feld('aendern-kurz')).toBeNull();
      expect(feld('aendern-lang')).toBeNull();
    });

    it('speichert geänderte Fassungen beim Kommentar mit', () => {
      beitraege.beitragAendern.and.returnValue(of(undefined));
      erstellen(mitFassungen);
      komponente.formular.controls.kurz.setValue(' Wärmepumpe spart Geld. ');

      speichernKnopf().click();

      const gesendet = beitraege.beitragAendern.calls.mostRecent().args[1];
      expect(gesendet.short_text).toBe('Wärmepumpe spart Geld.');
      expect(gesendet.long_text).toBe(mitFassungen.extra!.lang!);
    });

    it('schickt eine geleerte Fassung leer, damit sie entfällt', () => {
      beitraege.beitragAendern.and.returnValue(of(undefined));
      erstellen(mitFassungen);
      komponente.formular.controls.lang.setValue('   ');

      speichernKnopf().click();

      expect(beitraege.beitragAendern.calls.mostRecent().args[1].long_text).toBe('');
    });

    it('schickt bei der Hintergrundinfo keine Fassungen', () => {
      beitraege.beitragAendern.and.returnValue(of(undefined));
      erstellen({ ...daten, typ: 'generictext' });

      speichernKnopf().click();

      const gesendet = beitraege.beitragAendern.calls.mostRecent().args[1];
      expect('short_text' in gesendet).toBeFalse();
      expect('long_text' in gesendet).toBeFalse();
    });

    it('nimmt die Grenzen des Formulars: Kurz 280, Lang 2000 Zeichen', () => {
      erstellen(mitFassungen);
      komponente.formular.controls.kurz.setValue('x'.repeat(281));
      expect(komponente.formular.valid).toBeFalse();

      komponente.formular.controls.kurz.setValue('x'.repeat(280));
      komponente.formular.controls.lang.setValue('x'.repeat(2001));
      expect(komponente.formular.valid).toBeFalse();

      komponente.formular.controls.lang.setValue('x'.repeat(2000));
      expect(komponente.formular.valid).toBeTrue();
    });
  });

  it('nimmt beim Kommentar die Grenze des Formulars: 500 Zeichen', () => {
    erstellen();
    komponente.formular.controls.text.setValue('x'.repeat(501));

    expect(komponente.formular.valid).toBeFalse();
  });

  it('nimmt bei der Hintergrundinfo die Grenze des Formulars: 2000 Zeichen', () => {
    erstellen({ ...daten, typ: 'generictext' });
    komponente.formular.controls.text.setValue('x'.repeat(501));
    expect(komponente.formular.valid).toBeTrue();

    komponente.formular.controls.text.setValue('x'.repeat(2001));
    expect(komponente.formular.valid).toBeFalse();
  });

  it('speichert Titel, Text und Herkunft und schliesst mit true', () => {
    beitraege.beitragAendern.and.returnValue(of(undefined));
    erstellen();
    komponente.formular.controls.title.setValue('  Wärmepumpen sparen auch im Altbau Geld ');

    speichernKnopf().click();

    expect(beitraege.beitragAendern).toHaveBeenCalledOnceWith('b-1', {
      title: 'Wärmepumpen sparen auch im Altbau Geld',
      text: daten.text!,
      short_text: '',
      long_text: '',
      references: [
        { reference_string: 'https://example.org/studie', description: 'Feldtest' },
        { reference_string: 'https://example.org/zweite', description: undefined },
      ],
    });
    expect(dialogRef.close).toHaveBeenCalledOnceWith(true);
  });

  it('übernimmt beim Speichern eine getippte, noch nicht bestätigte Herkunft', () => {
    beitraege.beitragAendern.and.returnValue(of(undefined));
    erstellen();
    const herkuenfte = TestBed.inject(ReferenceService) as jasmine.SpyObj<ReferenceService>;
    herkuenfte.isValidUrl.and.returnValue(true);
    herkuenfte.addReference.and.returnValue(NEVER);
    komponente.referenceInput!.urlControl.setValue('https://example.org/dritte');

    speichernKnopf().click();

    const gesendet = beitraege.beitragAendern.calls.mostRecent().args[1];
    expect(gesendet.references.map((h) => h.reference_string)).toEqual([
      'https://example.org/studie',
      'https://example.org/zweite',
      'https://example.org/dritte',
    ]);
  });

  it('zeigt über dem Speichern-Knopf den CC0-Hinweis', () => {
    erstellen();

    expect(fixture.nativeElement.querySelector('p[appCc0Hinweis]').textContent).toContain('CC0');
  });

  it('speichert nicht mit einem Text unter 10 Zeichen, wie beim Anlegen', () => {
    erstellen();
    komponente.formular.controls.text.setValue('Zu kurz');
    fixture.detectChanges();

    expect(speichernKnopf().disabled).toBeTrue();
  });

  it('speichert nicht mit einem Titel unter 3 Zeichen', () => {
    erstellen();
    komponente.formular.controls.title.setValue('ab');
    fixture.detectChanges();

    expect(speichernKnopf().disabled).toBeTrue();
  });

  it('nimmt einen Titel nur aus Leerzeichen als fehlend, mit dem Hinweis fuer leere Pflichtfelder', () => {
    erstellen();
    komponente.formular.controls.title.setValue('     ');
    komponente.formular.controls.title.markAsTouched();
    fixture.detectChanges();

    expect(speichernKnopf().disabled).toBeTrue();
    expect(fixture.nativeElement.textContent).toContain('Der Titel fehlt.');
  });

  it('bleibt offen und zeigt den Fehler, wenn Speichern scheitert', () => {
    beitraege.beitragAendern.and.returnValue(
      throwError(() => ({ status: 400, error: { detail: 'Ungültige Adresse' } })),
    );
    erstellen();

    speichernKnopf().click();
    fixture.detectChanges();

    expect(dialogRef.close).not.toHaveBeenCalled();
    expect(fixture.nativeElement.querySelector('.fehler').textContent).toContain('Ungültige Adresse');
    expect(speichernKnopf().disabled).toBeFalse();
  });

  it('speichert bei zweitem Klick nicht doppelt, solange die Anfrage läuft', () => {
    const laeuft = new Subject<void>();
    beitraege.beitragAendern.and.returnValue(laeuft);
    erstellen();

    speichernKnopf().click();
    fixture.detectChanges();
    speichernKnopf().click();

    expect(beitraege.beitragAendern).toHaveBeenCalledTimes(1);
    expect(speichernKnopf().disabled).toBeTrue();
  });

  describe('aendernFehlertext', () => {
    it('nennt bei 400 den Grund des Servers', () => {
      expect(aendernFehlertext({ status: 400, error: { detail: 'Der Text ist zu lang' } })).toBe(
        'Der Text ist zu lang',
      );
    });

    it('nennt bei 409 (Meldung offen) den Grund des Servers', () => {
      expect(
        aendernFehlertext({ status: 409, error: { detail: 'Der Beitrag lässt sich gerade nicht ändern.' } }),
      ).toBe('Der Beitrag lässt sich gerade nicht ändern.');
    });

    it('rät bei 403 und 404 nicht zum erneuten Versuch', () => {
      expect(aendernFehlertext({ status: 403 })).toBe('Ändern kann nur der Autor des Beitrags.');
      expect(aendernFehlertext({ status: 404 })).toBe('Den Beitrag gibt es nicht mehr.');
    });

    it('nennt bei fehlender Art.-9-Einwilligung die Einwilligung, nicht die Autorschaft (#489)', () => {
      expect(aendernFehlertext({ status: 403, error: { detail: 'art9_einwilligung_fehlt' } })).toBe(
        'Zum Ändern brauchst du deine Einwilligung.',
      );
    });

    it('nennt bei 422 die Grenzen von Titel, Text und Herkunft', () => {
      const text = aendernFehlertext({ status: 422 });
      expect(text).toContain('3 bis 120 Zeichen');
      expect(text).toContain('höchstens 10 Herkünfte');
    });

    it('rät sonst zum erneuten Versuch', () => {
      expect(aendernFehlertext({ status: 500 })).toBe('Speichern hat nicht geklappt. Versuch es gleich noch einmal.');
    });
  });
});
