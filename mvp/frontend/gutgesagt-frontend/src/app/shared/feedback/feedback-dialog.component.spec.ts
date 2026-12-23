import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { provideAnimations } from '@angular/platform-browser/animations';
import { MAT_DIALOG_DATA, MatDialogRef } from '@angular/material/dialog';
import { FeedbackDialogComponent } from './feedback-dialog.component';
import { FEEDBACK_TEXT_MAX } from './feedback.service';
import { environment } from '../../../environments/environment';

const URL = `${environment.baseUrl}/api/v1/feedback/senden`;

describe('FeedbackDialogComponent', () => {
  let fixture: ComponentFixture<FeedbackDialogComponent>;
  let http: HttpTestingController;
  let dialogRef: jasmine.SpyObj<MatDialogRef<FeedbackDialogComponent>>;

  beforeEach(async () => {
    dialogRef = jasmine.createSpyObj('MatDialogRef', ['close']);
    await TestBed.configureTestingModule({
      imports: [FeedbackDialogComponent],
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        provideAnimations(),
        { provide: MatDialogRef, useValue: dialogRef },
      ],
    }).compileComponents();

    fixture = TestBed.createComponent(FeedbackDialogComponent);
    http = TestBed.inject(HttpTestingController);
    fixture.detectChanges();
  });

  afterEach(() => http.verify());

  function element(): HTMLElement {
    return fixture.nativeElement as HTMLElement;
  }

  async function eingeben(selektor: string, wert: string) {
    const feld = element().querySelector(selektor) as HTMLInputElement | HTMLTextAreaElement;
    feld.value = wert;
    feld.dispatchEvent(new Event('input'));
    fixture.detectChanges();
    await fixture.whenStable();
  }

  function sendenKnopf(): HTMLButtonElement {
    return element().querySelector('[data-testid="feedback-senden"]') as HTMLButtonElement;
  }

  it('hat im Kopf ein X zum Schließen mit Beschriftung und 44-px-Fläche', () => {
    const x = fixture.nativeElement.querySelector('[data-testid="feedback-x"]') as HTMLButtonElement;
    expect(x.getAttribute('aria-label')).toBe('Schließen');
    expect(x.getBoundingClientRect().width).toBeGreaterThanOrEqual(44);
    expect(x.getBoundingClientRect().height).toBeGreaterThanOrEqual(44);
    expect(x.closest('.dialog-kopf')).not.toBeNull();
  });

  it('sendet erst, wenn ein Text dasteht', async () => {
    expect(sendenKnopf().disabled).toBeTrue();

    await eingeben('textarea[name="text"]', '   ');
    expect(sendenKnopf().disabled).toBeTrue();

    await eingeben('textarea[name="text"]', 'Die Suche ist toll');
    expect(sendenKnopf().disabled).toBeFalse();
  });

  it('sendet Text und Kontakt und bedankt sich', async () => {
    await eingeben('textarea[name="text"]', 'Kopieren klappt mobil nicht');
    await eingeben('input[name="kontakt"]', 'anna@example.org');

    sendenKnopf().click();
    const anfrage = http.expectOne(URL);
    expect(anfrage.request.method).toBe('POST');
    expect(anfrage.request.body).toEqual({ text: 'Kopieren klappt mobil nicht', kontakt: 'anna@example.org' });
    anfrage.flush({ success: true }, { status: 201, statusText: 'Created' });
    fixture.detectChanges();

    expect(element().textContent).toContain('Danke');
    expect(element().querySelector('textarea')).toBeNull();
  });

  it('schickt ohne Kontakt keinen mit', async () => {
    await eingeben('textarea[name="text"]', 'Gefällt mir');

    sendenKnopf().click();
    const anfrage = http.expectOne(URL);
    expect(anfrage.request.body).toEqual({ text: 'Gefällt mir', kontakt: null });
    anfrage.flush({ success: true });
  });

  it('sagt vor dem Senden, was gespeichert wird und wann es geloescht wird', () => {
    const text = element().textContent ?? '';
    expect(text).toContain('optional');
    expect(text).toContain('180 Tagen');
    expect(text).toContain('dein Konto nicht mitgespeichert');
  });

  it('behaelt den Text, wenn das Senden scheitert', async () => {
    await eingeben('textarea[name="text"]', 'Mein langer Text');

    sendenKnopf().click();
    http.expectOne(URL).flush('kaputt', { status: 500, statusText: 'Server Error' });
    fixture.detectChanges();
    await fixture.whenStable();

    expect(element().textContent).toContain('nicht gesendet');
    expect((element().querySelector('textarea') as HTMLTextAreaElement).value).toBe('Mein langer Text');
    expect(dialogRef.close).not.toHaveBeenCalled();
  });

  it('nennt das Limit, wenn zu viel in kurzer Zeit kommt', async () => {
    await eingeben('textarea[name="text"]', 'Noch eins');

    sendenKnopf().click();
    http.expectOne(URL).flush('zu viel', { status: 429, statusText: 'Too Many Requests' });
    fixture.detectChanges();

    expect(element().textContent).toContain('ein paar Minuten');
  });

  it('Abbrechen schliesst ohne zu senden', () => {
    (element().querySelector('[data-testid="feedback-abbrechen"]') as HTMLButtonElement).click();

    expect(dialogRef.close).toHaveBeenCalled();
    http.expectNone(URL);
  });

  it('zeigt den Hinweis zu „Woher kennst du uns?“ nur beim Einladungswunsch', () => {
    expect(element().querySelector('#einladung-woher-hinweis')).toBeNull();
    expect(element().querySelector('textarea')!.getAttribute('aria-describedby') ?? '').not.toContain('einladung-woher-hinweis');
    expect(element().querySelector('[data-testid="einladung-datenschutz"]')).toBeNull();
  });

  it('ist ohne Vorbelegung leer', () => {
    expect(fixture.componentInstance.text).toBe('');
  });
});

describe('FeedbackDialogComponent mit Vorbelegung', () => {
  it('belegt das Textfeld mit dem uebergebenen Text vor', async () => {
    await TestBed.configureTestingModule({
      imports: [FeedbackDialogComponent],
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        provideAnimations(),
        { provide: MatDialogRef, useValue: jasmine.createSpyObj('MatDialogRef', ['close']) },
        { provide: MAT_DIALOG_DATA, useValue: { text: 'Vorbelegt' } },
      ],
    }).compileComponents();
    const fixture = TestBed.createComponent(FeedbackDialogComponent);
    fixture.detectChanges();
    await fixture.whenStable();

    expect(fixture.componentInstance.text).toBe('Vorbelegt');
    expect(fixture.componentInstance.kannSenden).toBeTrue();
  });
});

describe('FeedbackDialogComponent als „Was hat dich gestört?“ (Schalter feedback_gestoert)', () => {
  let fixture: ComponentFixture<FeedbackDialogComponent>;
  let http: HttpTestingController;

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [FeedbackDialogComponent],
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        provideAnimations(),
        { provide: MatDialogRef, useValue: jasmine.createSpyObj('MatDialogRef', ['close']) },
        { provide: MAT_DIALOG_DATA, useValue: { kategorie: 'gestoert' } },
      ],
    }).compileComponents();
    fixture = TestBed.createComponent(FeedbackDialogComponent);
    http = TestBed.inject(HttpTestingController);
    fixture.detectChanges();
    await fixture.whenStable();
  });

  afterEach(() => http.verify());

  function element(): HTMLElement {
    return fixture.nativeElement as HTMLElement;
  }

  async function senden(text: string) {
    const feld = element().querySelector('textarea[name="text"]') as HTMLTextAreaElement;
    feld.value = text;
    feld.dispatchEvent(new Event('input'));
    fixture.detectChanges();
    await fixture.whenStable();
    (element().querySelector('[data-testid="feedback-senden"]') as HTMLButtonElement).click();
  }

  it('fragt „Was hat dich gestört?“ mit dem Hinweis wörtlich und ohne Kontaktfeld', () => {
    expect(element().querySelector('h2')?.textContent).toContain('Was hat dich gestört?');
    expect(element().querySelector('[data-testid="feedback-keine-namen"]')?.textContent?.trim()).toBe(
      'Bitte keine Namen oder Daten anderer.'
    );
    expect(element().querySelector('input[name="kontakt"]')).toBeNull();
  });

  it('nennt den Löschtag statt der 180 Tage', () => {
    const text = (element().textContent ?? '').replace(/\s+/g, ' ');
    expect(text).toContain('Am 31.12.2026 wird alles gelöscht');
    expect(text).not.toContain('180 Tagen');
    expect(text).toContain('dein Konto nicht mitgespeichert');
  });

  it('sendet nur den Text mit der Kategorie, ohne Kontakt', async () => {
    await senden('Die Suche war langsam');

    const anfrage = http.expectOne(URL);
    expect(anfrage.request.body).toEqual({ text: 'Die Suche war langsam', kontakt: null, kategorie: 'gestoert' });
    anfrage.flush({ success: true }, { status: 201, statusText: 'Created' });
    fixture.detectChanges();
    expect(element().textContent).toContain('Danke');
  });

  it('sagt bei 409, dass der Knopf gerade aus ist, und nennt den anderen Weg', async () => {
    await senden('Noch was');

    http.expectOne(URL).flush('aus', { status: 409, statusText: 'Conflict' });
    fixture.detectChanges();

    expect(element().textContent).toContain('Dieser Knopf ist gerade aus');
    expect(element().textContent).toContain('„Feedback“ im Menü „Mehr“');
  });
});

describe('FeedbackDialogComponent als Wunsch nach einer Einladung', () => {
  let fixture: ComponentFixture<FeedbackDialogComponent>;
  let http: HttpTestingController;
  const el = () => fixture.nativeElement as HTMLElement;
  const knopf = () => el().querySelector('[data-testid="feedback-senden"]') as HTMLButtonElement;

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [FeedbackDialogComponent],
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        provideAnimations(),
        { provide: MatDialogRef, useValue: jasmine.createSpyObj('MatDialogRef', ['close']) },
        { provide: MAT_DIALOG_DATA, useValue: { text: 'Bitte eine Einladung.', einladung: true } },
      ],
    }).compileComponents();
    fixture = TestBed.createComponent(FeedbackDialogComponent);
    http = TestBed.inject(HttpTestingController);
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();
  });

  afterEach(() => http.verify());

  async function mail(wert: string) {
    const feld = el().querySelector('input[name="kontakt"]') as HTMLInputElement;
    feld.value = wert;
    feld.dispatchEvent(new Event('input'));
    fixture.detectChanges();
    await fixture.whenStable();
  }

  it('heißt „Einladung“, Fokus auf der Mail-Adresse, der Speicherhinweis nennt sie als Pflicht', () => {
    expect(el().querySelector('h2')?.textContent).toBe('Einladung');
    expect(el().querySelectorAll('[cdkFocusInitial]').length).toBe(1);
    expect(el().querySelector('[cdkFocusInitial]')?.getAttribute('name')).toBe('kontakt');
    expect(el().textContent).toContain('Wohin dürfen wir uns melden? Wir antworten meist innerhalb eines Tages.');
    expect(el().textContent).toContain('Deine Mail-Adresse');
    expect(el().textContent).toContain('Woher kennst du uns? (optional)');
    expect(fixture.componentInstance.text).toBe('');
    expect(el().textContent).not.toContain('Kontakt (optional)');
    const hinweis = el().querySelector('[data-testid="einladung-datenschutz"]')!.closest('.hinweis')!.textContent!.replace(/\s+/g, ' ').trim();
    expect(hinweis).toBe(
      'Gespeichert werden nur deine Mail-Adresse, deine Antwort und der Tag. Nur Admins lesen es. Nach 180 Tagen wird alles gelöscht. Datenschutz',
    );
  });

  it('sagt an „Woher kennst du uns?“ den Hinweis der Jura, mit dem Feld verknüpft, und verlinkt den Abschnitt „Feedback“', () => {
    const ids = el().querySelector('textarea')!.getAttribute('aria-describedby')!.split(' ');
    expect(ids).toContain('einladung-woher-hinweis');
    expect(el().querySelector('#einladung-woher-hinweis')!.textContent).toBe(
      'Freiwillig. Bitte keine Namen anderer. Zeigt deine Antwort deine politische Nähe, willigst du mit dem Senden ein, dass wir sie dafür speichern.',
    );
    expect(el().querySelector('[data-testid="einladung-datenschutz"]')!.getAttribute('href')).toBe('/datenschutz#feedback');
  });

  it('sendet nur mit Mail-Adresse, über denselben Weg wie Feedback mit Kontakt', async () => {
    for (const falsch of ['', '   ', 'anna', 'anna@example']) {
      await mail(falsch);
      knopf().click();
      fixture.detectChanges();
      http.expectNone(URL);
      expect(el().querySelector('mat-error')?.textContent).withContext(falsch).toContain('Bitte gib eine Mail-Adresse an.');
    }
    await mail('anna@example.org');
    expect(el().querySelector('mat-error')).toBeNull();
    knopf().click();
    const anfrage = http.expectOne(URL);
    expect(anfrage.request.body).toEqual({ text: 'Bitte eine Einladung.', kontakt: 'anna@example.org' });
    anfrage.flush({ success: true });
    fixture.detectChanges();
    expect(el().querySelector('.danke')?.textContent).toBe('Danke, wir melden uns meist innerhalb eines Tages.');
  });

  async function antwort(wert: string) {
    const feld = el().querySelector('textarea') as HTMLTextAreaElement;
    feld.value = wert;
    feld.dispatchEvent(new Event('input'));
    fixture.detectChanges();
    await fixture.whenStable();
  }

  it('setzt den Satz für die Admins vor die Antwort auf „Woher kennst du uns?“', async () => {
    await mail('anna@example.org');
    await antwort('  Vom Infostand  ');
    knopf().click();
    const anfrage = http.expectOne(URL);
    expect(anfrage.request.body).toEqual({ text: 'Bitte eine Einladung.\nVom Infostand', kontakt: 'anna@example.org' });
    anfrage.flush({ success: true });
  });

  it('hält mit dem Satz davor die Höchstlänge ein', async () => {
    const platz = (el().querySelector('textarea') as HTMLTextAreaElement).maxLength;
    await mail('anna@example.org');
    await antwort('x'.repeat(platz));
    knopf().click();
    const anfrage = http.expectOne(URL);
    expect((anfrage.request.body as { text: string }).text.length).toBe(FEEDBACK_TEXT_MAX);
    anfrage.flush({ success: true });
  });
});
