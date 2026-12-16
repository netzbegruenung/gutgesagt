import { ComponentFixture, TestBed, fakeAsync, tick } from '@angular/core/testing';
import { NoopAnimationsModule } from '@angular/platform-browser/animations';
import { MatDialog, MatDialogRef, MAT_DIALOG_DATA } from '@angular/material/dialog';
import { of, throwError } from 'rxjs';

import { HinweisDialogComponent, HinweisDialogDaten } from './hinweis-dialog.component';
import { HINWEIS_TEXTE } from './hinweis-texte';
import { FeedbackService } from '../feedback/feedback.service';
import { ReportDialogComponent } from '../components/report-dialog/report-dialog.component';

describe('HinweisDialogComponent („Hinweis geben“, 16.12.2026)', () => {
  let fixture: ComponentFixture<HinweisDialogComponent>;
  let feedback: jasmine.SpyObj<FeedbackService>;
  let ref: jasmine.SpyObj<MatDialogRef<HinweisDialogComponent>>;
  let dialog: jasmine.SpyObj<MatDialog>;

  function oeffnen(daten: Partial<HinweisDialogDaten> = {}): HTMLElement {
    feedback = jasmine.createSpyObj('FeedbackService', ['hinweisSenden']);
    feedback.hinweisSenden.and.returnValue(of({}));
    ref = jasmine.createSpyObj('MatDialogRef', ['close']);
    dialog = jasmine.createSpyObj('MatDialog', ['open']);
    TestBed.configureTestingModule({
      imports: [HinweisDialogComponent, NoopAnimationsModule],
      providers: [
        { provide: FeedbackService, useValue: feedback },
        { provide: MatDialogRef, useValue: ref },
        { provide: MAT_DIALOG_DATA, useValue: { inhaltId: 'b-1', inhaltTyp: 'commentary', ...daten } },
      ],
    });
    // Der Dialog bringt MatDialogModule mit; der Spion muss dessen MatDialog ersetzen
    TestBed.overrideProvider(MatDialog, { useValue: dialog });
    fixture = TestBed.createComponent(HinweisDialogComponent);
    fixture.detectChanges();
    return fixture.nativeElement;
  }

  function knopf(el: HTMLElement, testid: string): HTMLButtonElement | null {
    return el.querySelector<HTMLButtonElement>(`[data-testid="${testid}"]`);
  }

  it('fragt „Was ist los?“ mit zwei Wahlen, ohne „Passt nicht“ außerhalb der Suche', () => {
    const el = oeffnen();

    expect(el.querySelector('h2')!.textContent!.trim()).toBe('Was ist los?');
    expect(knopf(el, 'hinweis-fehler')!.textContent).toContain('Fehler oder Idee zur Verbesserung');
    expect(knopf(el, 'hinweis-melden')!.textContent).toContain('Verstößt gegen Regeln oder Recht (melden)');
    expect(knopf(el, 'hinweis-unpassend')).toBeNull();
  });

  it('bietet in der Suche „Passt nicht zu meiner Suche“ an und schließt damit für die Seite', () => {
    const el = oeffnen({ unpassendAngeboten: true });

    knopf(el, 'hinweis-unpassend')!.click();

    expect(ref.close).toHaveBeenCalledWith('unpassend');
    expect(feedback.hinweisSenden).not.toHaveBeenCalled();
  });

  it('„Verstößt gegen Regeln oder Recht“ öffnet den Melde-Dialog unverändert (DSA Art. 16)', () => {
    const el = oeffnen();

    knopf(el, 'hinweis-melden')!.click();

    expect(ref.close).toHaveBeenCalledWith('gemeldet');
    expect(dialog.open.calls.mostRecent().args[0]).toBe(ReportDialogComponent);
    expect(dialog.open.calls.mostRecent().args[1]!.data).toEqual({ contentId: 'b-1', contentType: 'commentary' });
  });

  it('„Fehler oder Idee“ schickt den Text als Feedback mit dem Inhalt und dankt', fakeAsync(() => {
    const el = oeffnen();
    knopf(el, 'hinweis-fehler')!.click();
    fixture.detectChanges();
    tick();

    const feld = el.querySelector('textarea') as HTMLTextAreaElement;
    expect(document.activeElement).toBe(feld);
    expect(knopf(el, 'hinweis-senden')!.disabled).toBeTrue();
    feld.value = '  Katzen im Titel, im Text nicht mehr.  ';
    feld.dispatchEvent(new Event('input'));
    fixture.detectChanges();
    knopf(el, 'hinweis-senden')!.click();
    fixture.detectChanges();
    tick();

    expect(feedback.hinweisSenden).toHaveBeenCalledOnceWith('Katzen im Titel, im Text nicht mehr.', 'b-1', 'commentary');
    const dank = knopf(el, 'hinweis-danke') ?? el.querySelector<HTMLElement>('[data-testid="hinweis-danke"]');
    expect(dank!.textContent).toContain(HINWEIS_TEXTE.danke);
    expect(dank!.getAttribute('role')).toBe('status');
    expect(document.activeElement).toBe(dank);
    expect(dialog.open).not.toHaveBeenCalled();
  }));

  it('nennt unter dem Feld den Meldeweg und springt dorthin (Jura 16.12.2026)', () => {
    const el = oeffnen();
    knopf(el, 'hinweis-fehler')!.click();
    fixture.detectChanges();

    expect(el.querySelector('.zum-meldeweg')!.textContent).toContain(
      'Geht es um einen Verstoß gegen Regeln oder Recht? Dann hier melden.',
    );
    knopf(el, 'hinweis-zum-meldeweg')!.click();

    expect(dialog.open.calls.mostRecent().args[0]).toBe(ReportDialogComponent);
  });

  it('sagt bei einem Fehler, dass nichts gesendet wurde, und bleibt beim Text', () => {
    const el = oeffnen();
    feedback.hinweisSenden.and.returnValue(throwError(() => ({ status: 500 })));
    knopf(el, 'hinweis-fehler')!.click();
    fixture.detectChanges();
    fixture.componentInstance.text = 'Tippfehler';
    fixture.detectChanges();

    knopf(el, 'hinweis-senden')!.click();
    fixture.detectChanges();

    expect(el.querySelector('[role="alert"]')!.textContent).toContain(HINWEIS_TEXTE.fehler);
    expect(el.querySelector('textarea')).not.toBeNull();
  });

  it('Zurück führt zur Wahl', () => {
    const el = oeffnen();
    knopf(el, 'hinweis-fehler')!.click();
    fixture.detectChanges();

    const zurueck = Array.from(el.querySelectorAll('button')).find((b) => b.textContent!.trim() === 'Zurück')!;
    zurueck.click();
    fixture.detectChanges();

    expect(knopf(el, 'hinweis-fehler')).not.toBeNull();
  });
});
