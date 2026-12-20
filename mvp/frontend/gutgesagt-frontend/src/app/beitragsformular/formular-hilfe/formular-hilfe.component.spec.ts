import { ComponentFixture, TestBed } from '@angular/core/testing';

import { FormularHilfeComponent } from './formular-hilfe.component';
import { FormularTyp } from '../../shared/formular-adresse';
import { SCHREIBHILFEN, SCHREIBREGELN, TITEL_BEISPIELE } from '../../shared/schreibregeln';

describe('FormularHilfeComponent', () => {
  let fixture: ComponentFixture<FormularHilfeComponent>;

  async function mitTyp(typ: FormularTyp): Promise<void> {
    await TestBed.configureTestingModule({ imports: [FormularHilfeComponent] }).compileComponents();
    fixture = TestBed.createComponent(FormularHilfeComponent);
    fixture.componentRef.setInput('typ', typ);
    fixture.detectChanges();
  }

  function seite(): HTMLElement {
    return fixture.nativeElement;
  }

  function aufklappen(): void {
    (seite().querySelector('.erklaerung-umschalter') as HTMLButtonElement).click();
    fixture.detectChanges();
  }

  function texte(selektor: string): string[] {
    return Array.from(seite().querySelectorAll(selektor)).map((e) => e.textContent!.replace(/\s+/g, ' ').trim());
  }

  it('führt nur bei der Antwort in den Rundgang: Zu den anderen Typen gibt es keinen Schritt', async () => {
    for (const typ of ['commentary', 'generictext', 'post', 'image'] as const) {
      TestBed.resetTestingModule();
      await mitTyp(typ);
      aufklappen();
      expect(texte('.im-rundgang')).withContext(typ).toEqual(typ === 'commentary' ? ['Im Rundgang zeigen: Antwort schreiben'] : []);
    }
  });

  describe('Kommentar', () => {
    beforeEach(() => mitTyp('commentary'));

    it('zeigt die Schreibregeln erst nach dem Info-Symbol', () => {
      expect(seite().querySelector('.schreibregeln')).toBeNull();

      aufklappen();

      expect(texte('.schreibregeln li').length).toBe(6);
    });

    it('nennt die sechs Schreibregeln in der Reihenfolge der Vision', () => {
      aufklappen();

      const regeln = texte('.schreibregeln li');
      expect(regeln[0]).toContain('Unentschiedenen');
      expect(regeln[1]).toContain('Vorwurf nicht');
      expect(regeln[2]).toContain('gemeinsam');
      expect(regeln[3]).toContain('wofür');
      expect(regeln[4]).toContain('Erfinde nichts');
      expect(regeln[4]).toContain('[Hier ein eigenes Erlebnis: …]');
      expect(regeln[5]).toContain('ohne Belehrung, ohne Häme');
    });

    it('zeigt die Schreibhilfen mit dem Küchenzuruf als Leitfrage für die Kurzfassung', () => {
      aufklappen();

      const hilfen = texte('.schreibhilfen li');
      expect(hilfen.length).toBe(SCHREIBHILFEN.length);
      expect(hilfen.join(' ')).toContain('Was würdest du in einem Satz durch die Küche rufen?');
      expect(hilfen.join(' ')).toContain('Kurzfassung');
      expect(hilfen.join(' ')).toContain('Aufhänger');
      expect(hilfen.join(' ')).toContain('Hauptfigur');
      expect(hilfen.join(' ')).toContain('Alltag');
    });

    it('zeigt schwach und besser zu „die Aussage nicht bestätigen“', () => {
      aufklappen();

      expect(texte('.vorher-nachher-kopf')[0]).toContain('Die Energiewende macht den Strom teurer.');
      const schwach = texte('.vorher-schwach');
      expect(schwach.length).toBe(1);
      expect(schwach[0]).toContain('zahlt seit 2022 der Bund');
      expect(schwach[0]).toContain('bestätigt');
      expect(texte('.nachher-besser')[0]).toContain('Sonne und Wind brauchen kein Gas.');
    });

    it('zeigt gute und schwache Titel, die schwachen mit Grund', () => {
      aufklappen();

      const gut = texte('.titel-gut');
      const schwach = texte('.titel-schwach');
      expect(gut.length).toBe(TITEL_BEISPIELE.gut.length);
      expect(gut[0]).toContain('Wärmepumpe lohnt sich auch im Altbau');
      expect(schwach.length).toBe(TITEL_BEISPIELE.schwach.length);
      expect(schwach.some((t) => t.includes('Lohnt sich die Wärmepumpe im Altbau?') && t.includes('Frage'))).toBeTrue();
      expect(schwach.some((t) => t.includes('Thema'))).toBeTrue();
    });

    it('fragt „Antworten oder liegen lassen?“ und nennt Erfundenes als Meldegrund', () => {
      aufklappen();

      const panel = seite().querySelector('.hilfe-panel')!.textContent!;
      expect(panel).toContain('Antworten oder liegen lassen?');
      expect(seite().querySelectorAll('.hilfe-panel app-antworten-oder-liegen-lassen li').length).toBe(3);
      expect(panel).toContain('Erfundene Erlebnisse oder Zahlen');
      expect(panel).toContain('„Erfunden oder sachlich falsch“');
    });

    it('behält die Beschreibung des Typs über den Schreibregeln', () => {
      aufklappen();

      expect(seite().querySelector('.hilfe-panel')!.textContent).toContain('Nimmt die Sorge hinter der Aussage ernst');
    });
  });

  describe('Post', () => {
    beforeEach(() => mitTyp('post'));

    it('zeigt Schreibregeln, Schreibhilfen und Hinweise, aber keine Titelbeispiele', () => {
      aufklappen();

      expect(texte('.schreibregeln li').length).toBe(6);
      expect(texte('.schreibhilfen li').length).toBe(SCHREIBHILFEN.length);
      expect(seite().querySelector('.hilfe-panel')!.textContent).toContain('Antworten oder liegen lassen?');
      // Post-Titel folgen der Behauptungsregel nicht (CODING_STANDARDS.md, "A Titel is a claim")
      expect(seite().querySelector('.titel-beispiele')).toBeNull();
      expect(seite().querySelector('.vorher-nachher')).toBeNull();
    });
  });

  describe('Hintergrundinfo', () => {
    beforeEach(() => mitTyp('generictext'));

    it('zeigt keine Schreibregeln', () => {
      aufklappen();

      expect(seite().querySelector('.hilfe-panel')).toBeTruthy();
      expect(seite().querySelector('.schreibregeln')).toBeNull();
      expect(seite().querySelector('.titel-beispiele')).toBeNull();
    });
  });

  it('pflegt genau sechs Schreibregeln', () => {
    expect(SCHREIBREGELN.length).toBe(6);
  });
});
