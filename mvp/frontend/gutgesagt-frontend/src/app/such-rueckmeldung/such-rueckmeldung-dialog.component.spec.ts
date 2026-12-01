import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { provideAnimations } from '@angular/platform-browser/animations';
import { MAT_DIALOG_DATA, MatDialogRef } from '@angular/material/dialog';
import {
  SUCH_RUECKMELDUNG_DANKE,
  SUCH_RUECKMELDUNG_DATENSCHUTZ_SATZ,
  SuchRueckmeldungDialogComponent,
} from './such-rueckmeldung-dialog.component';
import { SuchRueckmeldungKontext, gezeigteTreffer } from './such-rueckmeldung.service';
import { environment } from '../../environments/environment';

const URL = `${environment.baseUrl}/api/v1/suchrueckmeldung/senden`;

const KONTEXT: SuchRueckmeldungKontext = {
  suchtext: 'Die Grünen wollen das Auto verbieten',
  aussage_id: 'a1',
  aussage_text: 'Die Grünen wollen Autos verbieten',
  themenfilter: null,
  gezeigte_treffer: [
    { beitrag_id: 'b1', gruppe: 'beste', score: 0.8 },
    { beitrag_id: 'b2', gruppe: 'weniger', score: null },
  ],
  markierter_treffer: 'b2',
};

describe('SuchRueckmeldungDialogComponent', () => {
  let fixture: ComponentFixture<SuchRueckmeldungDialogComponent>;
  let http: HttpTestingController;
  let dialogRef: jasmine.SpyObj<MatDialogRef<SuchRueckmeldungDialogComponent, boolean>>;

  function erstellen(kontext: SuchRueckmeldungKontext) {
    dialogRef = jasmine.createSpyObj('MatDialogRef', ['close']);
    TestBed.configureTestingModule({
      imports: [SuchRueckmeldungDialogComponent],
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        provideAnimations(),
        { provide: MatDialogRef, useValue: dialogRef },
        { provide: MAT_DIALOG_DATA, useValue: kontext },
      ],
    });
    fixture = TestBed.createComponent(SuchRueckmeldungDialogComponent);
    http = TestBed.inject(HttpTestingController);
    fixture.detectChanges();
  }

  afterEach(() => http.verify());

  function element(): HTMLElement {
    return fixture.nativeElement as HTMLElement;
  }

  function knopf(testid: string): HTMLButtonElement {
    return element().querySelector(`[data-testid="${testid}"]`) as HTMLButtonElement;
  }

  async function eingeben(wert: string) {
    const feld = element().querySelector('[data-testid="such-rueckmeldung-freitext"]') as HTMLInputElement;
    feld.value = wert;
    feld.dispatchEvent(new Event('input'));
    fixture.detectChanges();
    await fixture.whenStable();
  }

  it('zeigt den Satz zum Datenschutz im Wortlaut von Jura', () => {
    erstellen(KONTEXT);
    expect(element().querySelector('[data-testid="such-rueckmeldung-datenschutz"]')?.textContent?.trim()).toBe(
      SUCH_RUECKMELDUNG_DATENSCHUTZ_SATZ,
    );
    expect(element().textContent).toContain('Passt nicht zu deiner Suche?');
  });

  it('sendet ohne Freitext, was die Seite gezeigt hat, und bedankt sich mit Fokus auf Schließen', async () => {
    erstellen(KONTEXT);

    knopf('such-rueckmeldung-senden').click();
    const anfrage = http.expectOne(URL);
    expect(anfrage.request.method).toBe('POST');
    expect(anfrage.request.body).toEqual({ ...KONTEXT, freitext: null });
    anfrage.flush({ success: true }, { status: 201, statusText: 'Created' });
    fixture.detectChanges();

    const danke = element().querySelector('[data-testid="such-rueckmeldung-danke"]');
    expect(danke?.textContent?.trim()).toBe(SUCH_RUECKMELDUNG_DANKE);
    expect(danke?.closest('[aria-live="polite"]')).not.toBeNull();
    expect(document.activeElement).toBe(knopf('such-rueckmeldung-schliessen'));

    knopf('such-rueckmeldung-schliessen').click();
    expect(dialogRef.close).toHaveBeenCalledWith(true);
  });

  it('sendet den Freitext getrimmt mit', async () => {
    erstellen({ ...KONTEXT, markierter_treffer: null });
    expect(element().textContent).toContain('Nichts Passendes dabei?');

    await eingeben('  es ging um Verkehr  ');
    knopf('such-rueckmeldung-senden').click();

    const anfrage = http.expectOne(URL);
    expect(anfrage.request.body.freitext).toBe('es ging um Verkehr');
    expect(anfrage.request.body.markierter_treffer).toBeNull();
    anfrage.flush({ success: true });
  });

  it('kürzt den Suchtext auf 500 Zeichen (Jura 30.11.)', () => {
    erstellen({ ...KONTEXT, suchtext: 'x'.repeat(800) });

    knopf('such-rueckmeldung-senden').click();

    const anfrage = http.expectOne(URL);
    expect(anfrage.request.body.suchtext.length).toBe(500);
    anfrage.flush({ success: true });
  });

  it('sagt bei 429 freundlich, dass es gerade zu viel ist, und bleibt offen', () => {
    erstellen(KONTEXT);

    knopf('such-rueckmeldung-senden').click();
    http.expectOne(URL).flush({}, { status: 429, statusText: 'Too Many Requests' });
    fixture.detectChanges();

    expect(element().querySelector('[role="alert"]')?.textContent).toContain('ein paar Minuten');
    expect(knopf('such-rueckmeldung-senden').disabled).toBeFalse();
  });

  it('sagt bei 409, dass die Funktion abgeschaltet ist', () => {
    erstellen(KONTEXT);

    knopf('such-rueckmeldung-senden').click();
    http.expectOne(URL).flush({}, { status: 409, statusText: 'Conflict' });
    fixture.detectChanges();

    expect(element().querySelector('[role="alert"]')?.textContent).toContain('abgeschaltet');
  });

  it('Abbrechen schließt ohne Senden', () => {
    erstellen(KONTEXT);

    knopf('such-rueckmeldung-abbrechen').click();

    expect(dialogRef.close).toHaveBeenCalledWith(false);
  });
});

describe('gezeigteTreffer', () => {
  it('behält die Reihenfolge, nimmt jede Karte einmal und den Score, wo es einen gibt', () => {
    const scores: Record<string, number> = { a: 0.9, c: 0.4 };
    expect(
      gezeigteTreffer(
        [
          { id: 'a', gruppe: 'beste' },
          { id: 'b', gruppe: 'beste' },
          { id: 'a', gruppe: 'weniger' },
          { id: 'c', gruppe: 'weniger' },
        ],
        (id) => scores[id],
      ),
    ).toEqual([
      { beitrag_id: 'a', gruppe: 'beste', score: 0.9 },
      { beitrag_id: 'b', gruppe: 'beste', score: null },
      { beitrag_id: 'c', gruppe: 'weniger', score: 0.4 },
    ]);
  });

  it('schickt höchstens 100 Treffer', () => {
    const karten = Array.from({ length: 150 }, (_, i) => ({ id: `k${i}`, gruppe: 'beste' as const }));
    expect(gezeigteTreffer(karten, () => null).length).toBe(100);
  });
});
