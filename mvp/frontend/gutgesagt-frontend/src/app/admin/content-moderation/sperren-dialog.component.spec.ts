import { TestBed } from '@angular/core/testing';
import { NoopAnimationsModule } from '@angular/platform-browser/animations';
import { MAT_DIALOG_DATA, MatDialogRef } from '@angular/material/dialog';
import { normalisiert } from '../../testing/rechtstext';
import { SperrenDialogComponent, SperrenDialogDaten } from './sperren-dialog.component';

describe('SperrenDialogComponent', () => {
  let schliessen: jasmine.Spy;

  function erzeugen(daten: SperrenDialogDaten) {
    schliessen = jasmine.createSpy('close');
    TestBed.configureTestingModule({
      imports: [SperrenDialogComponent, NoopAnimationsModule],
      providers: [
        { provide: MAT_DIALOG_DATA, useValue: daten },
        { provide: MatDialogRef, useValue: { close: schliessen } },
      ],
    });
    const fixture = TestBed.createComponent(SperrenDialogComponent);
    fixture.detectChanges();
    return fixture;
  }

  function sperrknopf(fixture: any): HTMLButtonElement {
    const knoepfe = Array.from(fixture.nativeElement.querySelectorAll('button')) as HTMLButtonElement[];
    return knoepfe.find((b) => b.textContent?.includes('Sperre'))!;
  }

  it('lässt ohne Sperrgrund und Begründung nicht sperren', () => {
    const fixture = erzeugen({ art: 'sperren', titel: 'T' });
    const c = fixture.componentInstance;

    expect(sperrknopf(fixture).disabled).toBeTrue();

    c.sperrgrund = 'unterstellung';
    c.begruendung = '   ';
    fixture.detectChanges();
    expect(sperrknopf(fixture).disabled).toBeTrue();

    c.begruendung = 'Unterstellt Bosheit.';
    fixture.detectChanges();
    expect(sperrknopf(fixture).disabled).toBeFalse();
  });

  it('gibt Sperrgrund und Begründung ohne Leerraum zurück', () => {
    const fixture = erzeugen({ art: 'sperren', titel: 'T' });
    const c = fixture.componentInstance;
    c.sperrgrund = 'ohne_bezug';
    c.begruendung = ' Werbung ';

    c.bestaetigen();

    expect(schliessen).toHaveBeenCalledWith({ sperrgrund: 'ohne_bezug', begruendung: 'Werbung' });
  });

  it('mit Adresse: Nachricht an die meldenden Personen, vorbelegt und getrennt von der Begründung (16.12.2026)', () => {
    const fixture = erzeugen({ art: 'sperren', titel: 'T', mitMail: true });
    const c = fixture.componentInstance;
    const feld = fixture.nativeElement.querySelector('[data-testid="nachricht-an-melder"]') as HTMLElement;

    expect(feld.textContent).toContain('Keine Namen oder Angaben über andere, auch nicht über die Autorin oder den Autor.');
    expect(c.nachricht).toBe('Danke für deine Meldung!');
    c.sperrgrund = 'ohne_bezug';
    c.begruendung = 'Werbung';
    c.bestaetigen();

    expect(schliessen).toHaveBeenCalledWith({
      sperrgrund: 'ohne_bezug',
      begruendung: 'Werbung',
      nachricht: 'Danke für deine Meldung!',
    });
  });

  it('sagt bei mehreren Meldenden, dass die Nachricht an alle geht (Review zu #1081)', () => {
    const einzeln = erzeugen({ art: 'sperren', titel: 'T', mitMail: true });
    const feldEinzeln = einzeln.nativeElement.querySelector('[data-testid="nachricht-an-melder"]') as HTMLElement;
    expect(feldEinzeln.textContent).toContain('Nachricht an die meldende Person');
    expect(feldEinzeln.textContent).not.toContain('Geht an alle');
    TestBed.resetTestingModule();

    const mehrere = erzeugen({ art: 'sperren', titel: 'T', mitMail: true, mehrereMeldende: true });
    const feld = mehrere.nativeElement.querySelector('[data-testid="nachricht-an-melder"]') as HTMLElement;
    const text = feld.textContent!.replace(/\s+/g, ' ');
    expect(text).toContain('Nachricht an die meldenden Personen');
    expect(text).toContain('Geht an alle, die diesen Inhalt gemeldet haben.');
    expect(text).toContain('Keine Namen oder Angaben über andere, auch nicht über die Autorin oder den Autor.');
  });

  it('ohne Adresse und beim Bestätigen kein Feld für eine Nachricht', () => {
    expect(erzeugen({ art: 'sperren', titel: 'T' }).nativeElement.querySelector('[data-testid="nachricht-an-melder"]')).toBeNull();
    TestBed.resetTestingModule();
    expect(
      erzeugen({ art: 'bestaetigen', titel: 'T', mitMail: true }).nativeElement.querySelector('[data-testid="nachricht-an-melder"]'),
    ).toBeNull();
  });

  it('verlangt beim Bestätigen nur die Begründung', () => {
    const fixture = erzeugen({ art: 'bestaetigen', titel: 'T' });
    const c = fixture.componentInstance;
    expect(fixture.nativeElement.textContent).not.toContain('Sperrgrund');

    c.begruendung = 'Bleibt.';
    c.bestaetigen();

    expect(schliessen).toHaveBeenCalledWith({ sperrgrund: null, begruendung: 'Bleibt.' });
  });

  describe('verwandte Posts (Anregungen #804)', () => {
    const VERWANDTE = [
      { id: 'p2', title: 'Gleicher Link', gruende: ['link'] },
      { id: 'p3', title: null, gruende: ['gepostet_von'] },
    ];

    it('nennt sie mit Grund; vorausgewählt nur gleicher Link', () => {
      const fixture = erzeugen({ art: 'sperren', titel: 'T', verwandte: VERWANDTE });
      const text = fixture.nativeElement.querySelector('[data-testid="sperren-verwandte"]')?.textContent ?? '';
      expect(text).toContain('„Gleicher Link“ (gleicher Link)');
      expect(text).toContain('„ohne Titel“ (gleiches „Gepostet von“)');

      const c = fixture.componentInstance;
      c.sperrgrund = 'rechtswidrig';
      c.begruendung = 'Original rechtswidrig';
      c.bestaetigen();

      expect(schliessen.calls.mostRecent().args[0].verwandte).toEqual(['p2']);
    });

    it('gleiches Konto einzeln angehakt, Link abgewählt', () => {
      const fixture = erzeugen({ art: 'sperren', titel: 'T', verwandte: VERWANDTE });
      const c = fixture.componentInstance;
      c.umschalten('p3', true);
      c.umschalten('p2', false);
      c.sperrgrund = 'rechtswidrig';
      c.begruendung = 'Widerspruch des Kontos';
      c.bestaetigen();

      expect(schliessen.calls.mostRecent().args[0].verwandte).toEqual(['p3']);
    });

    it('alles abgewählt: keine verwandten', () => {
      const fixture = erzeugen({ art: 'sperren', titel: 'T', verwandte: VERWANDTE });
      const c = fixture.componentInstance;
      c.umschalten('p2', false);
      c.sperrgrund = 'rechtswidrig';
      c.begruendung = 'Nur dieser';
      c.bestaetigen();

      expect('verwandte' in schliessen.calls.mostRecent().args[0]).toBeFalse();
    });

    it('ohne verwandte kein Kasten', () => {
      const fixture = erzeugen({ art: 'sperren', titel: 'T' });
      expect(fixture.nativeElement.querySelector('[data-testid="sperren-verwandte"]')).toBeNull();
    });
  });

  it('sagt beim Sperren am Feld, was in die Begründung gehört (Art. 17 Abs. 3 DSA), beim Bestätigen nicht', () => {
    const hilfe =
      'Nenn die Stelle, sag warum, und ob eine Meldung der Anlass war (nicht, von wem). Geht es um Recht, nenn auch das Gesetz. ' +
      'Bei „Anderer Verstoß“ nenn den Abschnitt der Nutzungsbedingungen.';
    const fixture = erzeugen({ art: 'sperren', titel: 'T' });
    const feld = fixture.nativeElement.querySelector('textarea') as HTMLElement;
    const beschreibung = fixture.nativeElement.querySelector('#begruendung-hilfe') as HTMLElement;
    expect(normalisiert(beschreibung.textContent)).toBe(hilfe);
    expect(feld.getAttribute('aria-describedby')?.split(' ')).toContain('begruendung-hilfe');

    TestBed.resetTestingModule();
    expect(erzeugen({ art: 'bestaetigen', titel: 'T' }).nativeElement.textContent).not.toContain('Nenn die Stelle');
  });

  it('nennt dem Admin, dass der Autor Grund und Begründung liest', () => {
    const fixture = erzeugen({ art: 'sperren', titel: 'T' });

    expect(fixture.nativeElement.textContent).toContain('Meine Antworten');
  });
});
