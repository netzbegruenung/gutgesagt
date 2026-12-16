import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { NoopAnimationsModule } from '@angular/platform-browser/animations';
import { MatDialog } from '@angular/material/dialog';
import { of } from 'rxjs';
import { KontenZusammenfuehrenComponent } from './konten-zusammenfuehren.component';
import { Zusammenfuehrung } from './konten-zusammenfuehren.service';
import { environment } from '../../../environments/environment';

const URL = `${environment.baseUrl}/api/v1/moderation/konten-zusammenfuehren`;

function probe(teil: Partial<Zusammenfuehrung> = {}): Zusammenfuehrung {
  return {
    ausgefuehrt: false,
    ziel: { kennung: 'ziel-1', email: 'privat@example.org', aktiv: true, identity_provider: [], anzeigename: 'Anna B.' },
    quelle: { kennung: 'quelle-2', email: 'verein@example.org', aktiv: true, identity_provider: ['netzbegruenung'], anzeigename: null },
    zeilen: { 'votes.user_id': 3, 'raw_inputs.submitted_by': 2, 'punkte_einwilligung.user_id': 1, 'spielgefuehl.user_id': 1 },
    kollisionen: { 'votes.user_id': 1, 'users.user_id': 1 },
    saetze_bleiben: 0,
    beitraege: 4,
    hindernisse: [],
    hinweise: [],
    verknuepfungen_umziehen: ['netzbegruenung'],
    quelle_stillgelegt: false,
    ...teil,
  };
}

describe('KontenZusammenfuehrenComponent', () => {
  let fixture: ComponentFixture<KontenZusammenfuehrenComponent>;
  let http: HttpTestingController;
  let dialog: jasmine.SpyObj<MatDialog>;
  let antwortImDialog: boolean;

  beforeEach(async () => {
    antwortImDialog = true;
    dialog = jasmine.createSpyObj<MatDialog>('MatDialog', ['open']);
    dialog.open.and.callFake(() => ({ afterClosed: () => of(antwortImDialog) }) as never);
    await TestBed.configureTestingModule({
      imports: [KontenZusammenfuehrenComponent, NoopAnimationsModule],
      providers: [provideHttpClient(), provideHttpClientTesting()],
    })
      .overrideProvider(MatDialog, { useValue: dialog })
      .compileComponents();
    fixture = TestBed.createComponent(KontenZusammenfuehrenComponent);
    http = TestBed.inject(HttpTestingController);
    fixture.detectChanges();
  });

  afterEach(() => {
    fixture.destroy();
    http.verify();
  });

  function el(): HTMLElement {
    return fixture.nativeElement as HTMLElement;
  }

  function q(testid: string): HTMLElement | null {
    return el().querySelector(`[data-testid="${testid}"]`);
  }

  async function eingeben(ziel: string, quelle: string): Promise<void> {
    fixture.componentInstance.ziel = ziel;
    fixture.componentInstance.quelle = quelle;
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();
  }

  async function probelauf(antwort = probe()): Promise<void> {
    await eingeben(' privat@example.org ', 'verein@example.org');
    (q('probelauf') as HTMLButtonElement).click();
    const anfrage = http.expectOne(`${URL}/probelauf`);
    expect(anfrage.request.method).toBe('POST');
    expect(anfrage.request.body).toEqual({ ziel: 'privat@example.org', quelle: 'verein@example.org' });
    anfrage.flush(antwort);
    fixture.detectChanges();
  }

  it('lädt nichts von selbst und lässt den Probelauf erst mit zwei Eingaben zu', async () => {
    http.expectNone(() => true);
    expect((q('probelauf') as HTMLButtonElement).disabled).toBeTrue();
    await eingeben('privat@example.org', '');
    expect((q('probelauf') as HTMLButtonElement).disabled).toBeTrue();
  });

  it('zeigt nach dem Probelauf beide Konten, was umzieht, je Bereich zusammengezählt, und die Kollisionen', async () => {
    await probelauf();

    expect(q('konto-ziel')?.textContent).toContain('privat@example.org');
    expect(q('konto-ziel')?.textContent).toContain('Anna B.');
    expect(q('konto-quelle')?.textContent).toContain('verknüpft mit Netzbegrünung');
    const bereiche = q('bereiche')!.textContent!;
    expect(bereiche).toContain('3 Bewertungen');
    expect(bereiche).toContain('2 Einwürfe');
    expect(bereiche).toContain('2 Einwilligungen und Antworten');
    expect(bereiche).toContain('4 Beiträge');
    expect(bereiche).toContain('Anmeldung über Netzbegrünung');
    const kollisionen = q('kollisionen')!.textContent!;
    expect(kollisionen).toContain('Bewertung desselben Beitrags: die des Ziels bleibt');
    expect(kollisionen).toContain('Anzeigename: der des Ziels bleibt');
  });

  it('führt erst nach Häkchen und Rückfrage mit beiden Adressen aus, mit den Kennungen aus dem Probelauf', async () => {
    await probelauf();
    const knopf = q('ausfuehren') as HTMLButtonElement;
    expect(knopf.disabled).toBeTrue();

    fixture.componentInstance.bestaetigt = true;
    fixture.detectChanges();
    expect(knopf.disabled).toBeFalse();
    knopf.click();

    const daten = dialog.open.calls.mostRecent().args[1]!.data as { text: string; warnung: boolean };
    expect(daten.text).toContain('„verein@example.org“');
    expect(daten.text).toContain('„privat@example.org“');
    expect(daten.text).toContain('Das lässt sich nicht rückgängig machen; Doppeltes der Quelle geht verloren.');
    expect(daten.warnung).toBeTrue();
    const lauf = http.expectOne(URL);
    expect(lauf.request.body).toEqual({ ziel: 'ziel-1', quelle: 'quelle-2', bestaetigt: true });
    lauf.flush(probe({ ausgefuehrt: true, quelle_stillgelegt: true }));
    fixture.detectChanges();

    expect(q('erledigt')?.textContent).toContain('Zusammengeführt');
    expect(q('loeschliste')?.textContent).toBe('quelle-2');
    expect(q('danach')?.textContent).toContain('14 Tage');
    expect(q('ausfuehren')).toBeNull();
  });

  it('schickt nichts, wenn die Rückfrage abgebrochen wird', async () => {
    await probelauf();
    antwortImDialog = false;
    fixture.componentInstance.bestaetigt = true;
    fixture.detectChanges();
    (q('ausfuehren') as HTMLButtonElement).click();
    http.expectNone(URL);
  });

  it('zeigt Hindernisse statt Zahlen und bietet kein Ausführen an', async () => {
    await probelauf(probe({ hindernisse: ['offener_loeschantrag'], zeilen: {}, kollisionen: {} }));

    expect(q('hindernisse')?.textContent).toContain('offenen Löschantrag');
    expect(q('bereiche')).toBeNull();
    expect(q('ausfuehren')).toBeNull();
  });

  it('nennt Hinweise, etwa stehen gebliebene Sätze und eine Admin-Quelle', async () => {
    await probelauf(probe({ hinweise: ['saetze_bleiben', 'quelle_admin'] }));
    const text = q('hinweise')!.textContent!;
    expect(text).toContain('Sätze der Quelle bleiben stehen');
    expect(text).toContain('ADMIN_USER_IDS');
  });

  it('sagt, welches Konto nicht gefunden wurde', async () => {
    await eingeben('privat@example.org', 'weg@example.org');
    (q('probelauf') as HTMLButtonElement).click();
    http
      .expectOne(`${URL}/probelauf`)
      .flush({ detail: { code: 'konto_nicht_gefunden', welches: 'quelle' } }, { status: 404, statusText: 'Not Found' });
    fixture.detectChanges();
    expect(q('fehler')?.textContent).toContain('Zur Quelle gibt es kein Konto.');
  });

  it('sagt, wenn der Server keinen Zugang zu Keycloak hat', async () => {
    await eingeben('a@example.org', 'b@example.org');
    (q('probelauf') as HTMLButtonElement).click();
    http.expectOne(`${URL}/probelauf`).flush({ detail: 'x' }, { status: 503, statusText: 'Service Unavailable' });
    fixture.detectChanges();
    expect(q('fehler')?.textContent).toContain('Zugang zu Keycloak');
  });

  it('zeigt ein neues Hindernis beim Ausführen und schreibt nichts', async () => {
    await probelauf();
    fixture.componentInstance.bestaetigt = true;
    fixture.detectChanges();
    (q('ausfuehren') as HTMLButtonElement).click();
    http
      .expectOne(URL)
      .flush({ detail: { code: 'zusammenfuehren_abgelehnt', gruende: ['offener_loeschauftrag'] } }, { status: 409, statusText: 'Conflict' });
    fixture.detectChanges();
    expect(q('hindernisse')?.textContent).toContain('offenen Löschauftrag');
    expect(q('erledigt')).toBeNull();
  });
  it('beschriftet Moderationshandlungen an Einwürfen nicht als Einwürfe', async () => {
    await probelauf(probe({ zeilen: { 'raw_inputs.submitted_by': 2, 'raw_inputs.destilled_by': 5 } }));
    const bereiche = q('bereiche')!.textContent!;
    expect(bereiche).toContain('2 Einwürfe');
    expect(bereiche).toContain('5 Moderationshandlungen');
  });

  it('nennt verschiedene Art.-9-Stände als Hindernis', async () => {
    await probelauf(probe({ hindernisse: ['art9_unterschiedlich'], zeilen: {}, kollisionen: {} }));
    expect(q('hindernisse')?.textContent).toContain('Die Person muss erst in einem Konto neu entscheiden.');
    expect(q('ausfuehren')).toBeNull();
  });

  it('nennt zusammengezählte Stände bei der Kollision im Fortschritt', async () => {
    await probelauf(probe({ kollisionen: { 'gesehene_nutzung.user_id': 1 } }));
    expect(q('kollisionen')?.textContent).toContain('Fortschritt: die Stände werden zusammengezählt');
  });

  it('hat eine dauerhafte Statuszeile mit einer Zusammenfassung statt aria-live am Ergebnis', async () => {
    const status = q('status')!;
    expect(status.getAttribute('role')).toBe('status');
    expect(status.textContent!.trim()).toBe('');
    await probelauf();
    expect(q('status')).toBe(status);
    expect(status.textContent).toContain('Probelauf fertig: 7 Einträge und 4 Beiträge ziehen um, 2 Kollisionen.');
    expect(q('ergebnis')!.hasAttribute('aria-live')).toBeFalse();

    await probelauf(probe({ hindernisse: ['offener_loeschantrag'] }));
    expect(status.textContent).toContain('nicht möglich, ein Hindernis');
  });

  it('verwirft den Probelauf, sobald sich eine Eingabe ändert', async () => {
    await probelauf();
    expect(q('ergebnis')).not.toBeNull();

    const feld = q('quelle') as HTMLInputElement;
    feld.value = 'andere@example.org';
    feld.dispatchEvent(new Event('input'));
    fixture.detectChanges();

    expect(q('ergebnis')).toBeNull();
    expect(q('ausfuehren')).toBeNull();
    expect(fixture.componentInstance.bestaetigt).toBeFalse();
  });

  it('nimmt die Antwort eines Probelaufs zu geänderten Eingaben nicht mehr an', async () => {
    await eingeben('privat@example.org', 'verein@example.org');
    (q('probelauf') as HTMLButtonElement).click();
    const anfrage = http.expectOne(`${URL}/probelauf`);

    const feld = q('ziel') as HTMLInputElement;
    feld.value = 'anders@example.org';
    feld.dispatchEvent(new Event('input'));
    anfrage.flush(probe());
    fixture.detectChanges();

    expect(q('ergebnis')).toBeNull();
  });

  it('sagt nach einem Fehler hinter dem Deaktivieren, dass die Quelle schon aus ist, und nennt die Kennung', async () => {
    await probelauf();
    fixture.componentInstance.bestaetigt = true;
    fixture.detectChanges();
    (q('ausfuehren') as HTMLButtonElement).click();
    http
      .expectOne(URL)
      .flush(
        { detail: { code: 'nach_stilllegen_gescheitert', quelle_stillgelegt: true, quelle: 'quelle-2' } },
        { status: 502, statusText: 'Bad Gateway' },
      );
    fixture.detectChanges();

    expect(q('fehler')?.textContent).toContain('Quelle schon deaktiviert');
    expect(q('fehler')?.textContent).toContain('Bitte erneut ausführen.');
    expect(q('stillgelegt-kennung')?.textContent).toContain('quelle-2');
    expect(q('stillgelegt-kennung')?.textContent).toContain('geloeschte-konten.txt');
    // Erneut ausführen geht nach neuem Häkchen
    expect(q('ausfuehren')).not.toBeNull();
    expect(fixture.componentInstance.bestaetigt).toBeFalse();
  });
});
