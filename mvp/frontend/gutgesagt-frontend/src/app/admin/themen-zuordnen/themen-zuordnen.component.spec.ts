import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { provideNoopAnimations } from '@angular/platform-browser/animations';
import { TESTSET_DATEI, ThemenZuordnenComponent } from './themen-zuordnen.component';
import { environment } from '../../../environments/environment';

const THEMEN_URL = `${environment.baseUrl}/api/v1/statement/themen`;
const THEMEN = [
  { schluessel: 'klima', name: 'Klima' },
  { schluessel: 'verkehr', name: 'Verkehr' },
];

describe('ThemenZuordnenComponent', () => {
  let fixture: ComponentFixture<ThemenZuordnenComponent>;
  let http: HttpTestingController;

  function element(): HTMLElement {
    return fixture.nativeElement as HTMLElement;
  }

  function zeilen(): HTMLElement[] {
    return Array.from(element().querySelectorAll('[data-testid="aussage-zum-zuordnen"]'));
  }

  function knopf(bereich: Element, name: string): HTMLButtonElement {
    const knoepfe = Array.from(bereich.querySelectorAll('button')) as HTMLButtonElement[];
    return knoepfe.find((k) => k.textContent?.trim() === name)!;
  }

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [ThemenZuordnenComponent],
      providers: [provideHttpClient(), provideHttpClientTesting(), provideNoopAnimations()],
    }).compileComponents();
    fixture = TestBed.createComponent(ThemenZuordnenComponent);
    http = TestBed.inject(HttpTestingController);
    fixture.detectChanges();
    http.expectOne(THEMEN_URL).flush({ themen: THEMEN });
    http.expectOne(`${THEMEN_URL}/aussagen`).flush({
      aussagen: [
        { statement_id: 'a-1', statement_text: 'Windräder töten Vögel', themen: [], im_testset: true, antworten: 4 },
        { statement_id: 'a-2', statement_text: 'Tempolimit bringt nichts', themen: [THEMEN[1]], im_testset: true },
        { statement_id: 'a-3', statement_text: 'tempolimit warum', themen: [THEMEN[1]], im_testset: false },
      ],
    });
    fixture.detectChanges();
  });

  afterEach(() => http.verify());

  it('zeigt alle Aussagen mit ihren Themen und den Stand', () => {
    expect(zeilen().length).toBe(3);
    expect(knopf(zeilen()[1], 'Verkehr').getAttribute('aria-pressed')).toBe('true');
    expect(element().textContent).toContain('2 von 3 zugeordnet, 1 davon im Testset');
  });

  it('nennt die Antworten je Aussage, wo der Dienst sie liefert', () => {
    expect(zeilen()[0].querySelector('[data-testid="aussage-antworten"]')?.textContent).toContain('4 Antworten');
    // Ältere Dienste ohne das Feld: keine Zeile statt „0“
    expect(zeilen()[1].querySelector('[data-testid="aussage-antworten"]')).toBeNull();
  });

  it('kennzeichnet Aussagen aus Suchanfragen, die nicht ins Testset gehen', () => {
    expect(zeilen()[0].querySelector('.nicht-im-testset')).toBeNull();
    expect(zeilen()[2].querySelector('.nicht-im-testset')?.textContent).toContain('nicht im Testset');
  });

  it('speichert eine Zuordnung sofort', () => {
    knopf(zeilen()[0], 'Klima').click();

    const anfrage = http.expectOne(`${THEMEN_URL}/zuordnen`);
    expect(anfrage.request.method).toBe('PUT');
    expect(anfrage.request.body).toEqual({ statement_id: 'a-1', themen: ['klima'] });
    anfrage.flush({ statement_id: 'a-1', themen: [THEMEN[0]] });
    fixture.detectChanges();

    expect(element().textContent).toContain('3 von 3 zugeordnet, 2 davon im Testset');
  });

  it('zählt vorgeschlagene Themen erst ins Testset, wenn sie von Hand gesetzt sind', () => {
    const a2 = fixture.componentInstance.aussagen![1];
    a2.vorgeschlagen = true;
    fixture.detectChanges();
    expect(element().textContent).toContain('2 von 3 zugeordnet, 0 davon im Testset');
    expect(zeilen()[1].textContent).toContain('Thema vorgeschlagen, nicht im Testset');

    knopf(zeilen()[1], 'Klima').click();
    http.expectOne(`${THEMEN_URL}/zuordnen`).flush('kaputt', { status: 500, statusText: 'Server Error' });
    fixture.detectChanges();
    expect(a2.vorgeschlagen).toBeTrue();

    knopf(zeilen()[1], 'Klima').click();
    http.expectOne(`${THEMEN_URL}/zuordnen`).flush({ statement_id: 'a-2', themen: THEMEN });
    fixture.detectChanges();
    expect(element().textContent).toContain('2 von 3 zugeordnet, 1 davon im Testset');

    // Scheitert danach ein Klick, bleibt die gespeicherte Zuordnung eine von Hand
    knopf(zeilen()[1], 'Klima').click();
    http.expectOne(`${THEMEN_URL}/zuordnen`).flush('kaputt', { status: 500, statusText: 'Server Error' });
    expect(a2.vorgeschlagen).toBeFalse();
  });

  it('kennzeichnet vorgeschlagene Themen auch an Aussagen aus Suchanfragen', () => {
    const a2 = fixture.componentInstance.aussagen![1];
    a2.vorgeschlagen = true;
    a2.im_testset = false;
    fixture.detectChanges();
    expect(zeilen()[1].textContent).toContain('Aus einer Suchanfrage, nicht im Testset');
    expect(zeilen()[1].textContent).toContain('Thema vorgeschlagen');
  });

  it('zeigt nach einem gescheiterten Speichern wieder den gespeicherten Stand', () => {
    knopf(zeilen()[1], 'Klima').click();
    fixture.detectChanges();
    expect(knopf(zeilen()[1], 'Klima').getAttribute('aria-pressed')).toBe('true');

    http.expectOne(`${THEMEN_URL}/zuordnen`).flush('kaputt', { status: 500, statusText: 'Server Error' });
    fixture.detectChanges();

    expect(knopf(zeilen()[1], 'Klima').getAttribute('aria-pressed')).toBe('false');
    expect(knopf(zeilen()[1], 'Verkehr').getAttribute('aria-pressed')).toBe('true');
    expect(element().textContent).toContain('Die Themen konnten nicht gespeichert werden');
  });

  it('lädt das Testset als JSON-Datei herunter', () => {
    const link = document.createElement('a');
    spyOn(link, 'click');
    spyOn(document, 'createElement').and.returnValue(link);

    knopf(element(), 'download Testset herunterladen').click();
    http.expectOne(`${THEMEN_URL}/testset`).flush({
      zuordnungen: [{ statement_id: 'a-2', text: 'Tempolimit bringt nichts', themen: ['verkehr'], zuordnungsart: 'von_hand' }],
    });

    expect(link.download).toBe(TESTSET_DATEI);
    expect(link.click).toHaveBeenCalled();
  });
});
