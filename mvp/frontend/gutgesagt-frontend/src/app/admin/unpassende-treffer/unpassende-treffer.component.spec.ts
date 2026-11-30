import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { NoopAnimationsModule } from '@angular/platform-browser/animations';
import { provideRouter } from '@angular/router';
import { MatDialog } from '@angular/material/dialog';
import { MatSnackBar } from '@angular/material/snack-bar';
import { of } from 'rxjs';
import { UnpassendeTrefferComponent } from './unpassende-treffer.component';
import { SuchRueckmeldungEintrag } from '../../such-rueckmeldung/such-rueckmeldung.service';
import { environment } from '../../../environments/environment';

const URL = `${environment.baseUrl}/api/v1/suchrueckmeldung`;
const OFFEN = `${URL}?erledigt=false`;
const ERLEDIGT = `${URL}?erledigt=true`;

function eintrag(overrides: Partial<SuchRueckmeldungEintrag> = {}): SuchRueckmeldungEintrag {
  return {
    id: 'r1',
    suchtext: 'Die Grünen wollen das Auto verbieten',
    aussage_id: 'a1',
    aussage_text: 'Die Grünen wollen Autos verbieten',
    themenfilter: null,
    gezeigte_treffer: [
      { beitrag_id: '11111111-aaaa', gruppe: 'beste', score: 0.81 },
      { beitrag_id: '22222222-bbbb', gruppe: 'weniger', score: 0.5 },
    ],
    markierter_treffer: '22222222-bbbb',
    freitext: 'geht um Heizung',
    eingegangen_am: '2026-11-30',
    erledigt: false,
    ...overrides,
  };
}

describe('UnpassendeTrefferComponent', () => {
  let fixture: ComponentFixture<UnpassendeTrefferComponent>;
  let http: HttpTestingController;
  let dialog: jasmine.SpyObj<MatDialog>;
  let snackBar: jasmine.SpyObj<MatSnackBar>;

  beforeEach(async () => {
    dialog = jasmine.createSpyObj('MatDialog', ['open']);
    snackBar = jasmine.createSpyObj('MatSnackBar', ['open']);
    await TestBed.configureTestingModule({
      imports: [UnpassendeTrefferComponent, NoopAnimationsModule],
      providers: [provideHttpClient(), provideHttpClientTesting(), provideRouter([])],
    });
    TestBed.overrideProvider(MatDialog, { useValue: dialog });
    TestBed.overrideProvider(MatSnackBar, { useValue: snackBar });

    fixture = TestBed.createComponent(UnpassendeTrefferComponent);
    http = TestBed.inject(HttpTestingController);
    fixture.detectChanges();
  });

  afterEach(() => http.verify());

  function element(): HTMLElement {
    return fixture.nativeElement as HTMLElement;
  }

  function laden(url: string, eintraege: SuchRueckmeldungEintrag[]) {
    http.expectOne(url).flush({ aufbewahrung_tage: 90, eintraege });
    fixture.detectChanges();
  }

  function knopf(beschriftung: string, wurzel: Element = element()): HTMLButtonElement | undefined {
    return (Array.from(wurzel.querySelectorAll('button')) as HTMLButtonElement[]).find((b) =>
      b.textContent?.includes(beschriftung),
    );
  }

  it('zeigt Suchtext, erkannte Aussage, markierten Treffer mit Link und Platz, Freitext und Tag', () => {
    laden(OFFEN, [eintrag()]);

    const text = element().textContent ?? '';
    expect(text).toContain('„Die Grünen wollen das Auto verbieten“');
    expect(text).toContain('Erkannt als: „Die Grünen wollen Autos verbieten“');
    expect(text).toContain('geht um Heizung');
    expect(text).toContain('30.11.2026');
    expect(text).toContain('90 Tagen');
    const markiert = element().querySelector('[data-testid="unpassend-markiert"]')!;
    expect(markiert.querySelector('a')?.getAttribute('href')).toBe('/beitrag/22222222-bbbb');
    expect(markiert.textContent).toContain('Platz 2, weniger passend, Score 0.500');
  });

  it('zeigt „Nichts passend“ ohne markierten Treffer', () => {
    laden(OFFEN, [eintrag({ markierter_treffer: null, freitext: null })]);

    expect(element().querySelector('[data-testid="unpassend-markiert"]')?.textContent).toContain('Nichts passend');
  });

  it('markiert als erledigt und nimmt den Eintrag aus der offenen Liste', () => {
    laden(OFFEN, [eintrag()]);

    knopf('Erledigt', element().querySelector('[data-testid="unpassend-eintrag"]')!)!.click();
    const anfrage = http.expectOne(`${URL}/r1`);
    expect(anfrage.request.method).toBe('PATCH');
    expect(anfrage.request.body).toEqual({ erledigt: true });
    anfrage.flush(eintrag({ erledigt: true }));
    fixture.detectChanges();

    expect(element().querySelectorAll('[data-testid="unpassend-eintrag"]').length).toBe(0);
    expect(element().textContent).toContain('Keine offenen Rückmeldungen');
  });

  it('zeigt erledigte und nimmt erledigt zurück', () => {
    laden(OFFEN, []);
    knopf('Erledigt', element().querySelector('[data-testid="unpassende-filter"]')!)!.click();
    fixture.detectChanges();
    laden(ERLEDIGT, [eintrag({ erledigt: true })]);

    knopf('Wieder offen')!.click();
    const anfrage = http.expectOne(`${URL}/r1`);
    expect(anfrage.request.body).toEqual({ erledigt: false });
    anfrage.flush(eintrag());
  });

  it('löscht erst nach Bestätigung', () => {
    laden(OFFEN, [eintrag()]);
    dialog.open.and.returnValue({ afterClosed: () => of(true) } as any);

    knopf('Löschen')!.click();
    const anfrage = http.expectOne(`${URL}/r1`);
    expect(anfrage.request.method).toBe('DELETE');
    anfrage.flush(null, { status: 204, statusText: 'No Content' });
    fixture.detectChanges();

    expect(element().querySelectorAll('[data-testid="unpassend-eintrag"]').length).toBe(0);
  });

  it('löscht nicht ohne Bestätigung', () => {
    laden(OFFEN, [eintrag()]);
    dialog.open.and.returnValue({ afterClosed: () => of(false) } as any);

    knopf('Löschen')!.click();

    http.expectNone(`${URL}/r1`);
  });

  it('meldet einen Fehler beim Ändern und lässt den Eintrag stehen', () => {
    laden(OFFEN, [eintrag()]);

    knopf('Erledigt', element().querySelector('[data-testid="unpassend-eintrag"]')!)!.click();
    http.expectOne(`${URL}/r1`).flush({}, { status: 500, statusText: 'Error' });
    fixture.detectChanges();

    expect(snackBar.open).toHaveBeenCalled();
    expect(element().querySelectorAll('[data-testid="unpassend-eintrag"]').length).toBe(1);
  });
});
