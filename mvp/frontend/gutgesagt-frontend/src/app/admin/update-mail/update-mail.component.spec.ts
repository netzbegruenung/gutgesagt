import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { provideNoopAnimations } from '@angular/platform-browser/animations';
import { MatDialog } from '@angular/material/dialog';
import { of } from 'rxjs';

import { environment } from '../../../environments/environment';
import { UpdateMailAdminComponent, UpdateMailStand } from './update-mail.component';

describe('UpdateMailAdminComponent (Admin-Seite „Update-Mail“)', () => {
  const URL = `${environment.baseUrl}/api/v1/moderation/update-mail`;
  let fixture: ComponentFixture<UpdateMailAdminComponent>;
  let http: HttpTestingController;
  let dialog: jasmine.SpyObj<MatDialog>;
  let antwort: boolean;

  const STAND: UpdateMailStand = {
    aktiv: true,
    fehlt: [],
    letzter_versand: null,
    naechster_versand_ab: null,
    mindestabstand_tage: 28,
  };

  function starten(stand: UpdateMailStand = STAND) {
    antwort = true;
    dialog = jasmine.createSpyObj('MatDialog', ['open']);
    dialog.open.and.callFake((() => ({ afterClosed: () => of(antwort) })) as any);
    TestBed.configureTestingModule({
      imports: [UpdateMailAdminComponent],
      providers: [provideHttpClient(), provideHttpClientTesting(), provideNoopAnimations()],
    });
    TestBed.overrideProvider(MatDialog, { useValue: dialog });
    http = TestBed.inject(HttpTestingController);
    fixture = TestBed.createComponent(UpdateMailAdminComponent);
    fixture.detectChanges();
    http.expectOne({ method: 'GET', url: URL }).flush(stand);
    fixture.detectChanges();
  }

  function el(): HTMLElement {
    return fixture.nativeElement as HTMLElement;
  }

  function knopf(text: string): HTMLButtonElement {
    const treffer = Array.from(el().querySelectorAll('button')).find((b) => b.textContent?.includes(text));
    if (!treffer) throw new Error(`Kein Knopf "${text}"`);
    return treffer as HTMLButtonElement;
  }

  function ausfuellen() {
    fixture.componentInstance.betreff = 'Drei Neuigkeiten';
    fixture.componentInstance.text = 'Hallo **alle**';
    fixture.detectChanges();
  }

  afterEach(() => {
    fixture?.destroy();
    http.verify();
  });

  it('sagt ohne Schalter nur, dass er aus ist', () => {
    starten({ ...STAND, aktiv: false });
    expect(el().textContent).toContain('Schalter „update_mail“ ist aus');
    expect(el().querySelector('form')).toBeNull();
  });

  it('nennt, was in der Konfiguration fehlt', () => {
    starten({ ...STAND, fehlt: ['anschrift', 'smtp'] });
    expect(el().querySelector('[data-testid=fehlt]')?.textContent).toContain('Anschrift des Vereins');
    expect(knopf('An alle verschicken').disabled).toBeTrue();
  });

  it('zeigt die Vorschau in einem abgeschotteten Rahmen', () => {
    starten();
    ausfuellen();
    knopf('Vorschau').click();
    const anfrage = http.expectOne({ method: 'POST', url: `${URL}/vorschau` });
    expect(anfrage.request.body).toEqual({ betreff: 'Drei Neuigkeiten', text: 'Hallo **alle**', bilder: [] });
    anfrage.flush({ betreff: 'Gut gesagt-Update: Drei Neuigkeiten', html: '<p style="color:#123456">Hallo</p>', text: 'Hallo' });
    fixture.detectChanges();

    const rahmen = el().querySelector('iframe') as HTMLIFrameElement;
    expect(rahmen.getAttribute('sandbox')).toBe('');
    expect(rahmen.getAttribute('title')).toContain('Vorschau');
    // Die Inline-Styles der Mail bleiben (kein Filter), der Rahmen hat keine Rechte
    expect(rahmen.getAttribute('srcdoc')).toContain('<p style="color:#123456">Hallo</p>');
    expect(el().textContent).toContain('Gut gesagt-Update: Drei Neuigkeiten');
  });

  it('schickt den Test nur an die eigene Adresse', () => {
    starten();
    ausfuellen();
    knopf('Test an mich').click();
    http.expectOne({ method: 'POST', url: `${URL}/test` }).flush(null, { status: 204, statusText: 'No Content' });
    fixture.detectChanges();
    expect(el().querySelector('[role=status]')?.textContent).toContain('an deine eigene Adresse');
  });

  it('fragt vor dem Versand mit der Zahl der Empfänger:innen und schickt sie mit', () => {
    starten();
    ausfuellen();
    knopf('An alle verschicken').click();
    http.expectOne({ method: 'GET', url: `${URL}/empfaenger` }).flush({ anzahl: 42 });
    fixture.detectChanges();

    const daten = dialog.open.calls.mostRecent().args[1]!.data as { titel: string };
    expect(daten.titel).toContain('42');
    const versand = http.expectOne({ method: 'POST', url: `${URL}/versand` });
    expect(versand.request.body.anzahl).toBe(42);
    versand.flush({ anzahl: 42 }, { status: 202, statusText: 'Accepted' });
    fixture.detectChanges();

    expect(el().querySelector('[role=status]')?.textContent).toContain('42');
    // Danach den Stand neu holen
    http.expectOne({ method: 'GET', url: URL }).flush({ ...STAND });
  });

  it('verschickt nichts, wenn der Dialog abgebrochen wird', () => {
    starten();
    ausfuellen();
    antwort = false;
    knopf('An alle verschicken').click();
    http.expectOne({ method: 'GET', url: `${URL}/empfaenger` }).flush({ anzahl: 3 });
    http.expectNone({ method: 'POST', url: `${URL}/versand` });
    fixture.detectChanges();
    expect(knopf('An alle verschicken').disabled).toBeFalse();
  });

  it('nennt einen abgebrochenen Versand so und sperrt nicht', () => {
    starten({
      ...STAND,
      letzter_versand: {
        am: new Date(Date.now() - 2 * 24 * 3600 * 1000).toISOString(),
        betreff: 'Gut gesagt-Update: Alt',
        anzahl: 0,
        fehlgeschlagen: 0,
        laeuft: false,
        abgebrochen: true,
      },
      naechster_versand_ab: null,
    });
    expect(el().querySelector('[data-testid=letzter]')?.textContent).toContain('abgebrochen nach 0 Mails');
    ausfuellen();
    expect(knopf('An alle verschicken').disabled).toBeFalse();
  });

  it('sperrt den Versand bis 28 Tage nach dem letzten', () => {
    const ab = new Date(Date.now() + 5 * 24 * 3600 * 1000).toISOString();
    starten({
      ...STAND,
      letzter_versand: {
        am: new Date().toISOString(),
        betreff: 'Gut gesagt-Update: Alt',
        anzahl: 12,
        fehlgeschlagen: 0,
        laeuft: false,
      },
      naechster_versand_ab: ab,
    });
    expect(knopf('An alle verschicken').disabled).toBeTrue();
    expect(el().textContent).toContain('frühestens');
    expect(el().textContent).toContain('12');
  });

  it('meldet einen zu frühen Versand vom Server', () => {
    starten();
    ausfuellen();
    knopf('An alle verschicken').click();
    http.expectOne({ method: 'GET', url: `${URL}/empfaenger` }).flush({ anzahl: 2 });
    http
      .expectOne({ method: 'POST', url: `${URL}/versand` })
      .flush({ detail: 'zu_frueh', ab: '2027-01-05T10:00:00+00:00' }, { status: 409, statusText: 'Conflict' });
    fixture.detectChanges();
    expect(el().querySelector('[role=alert]')?.textContent).toContain('28 Tage');
    http.expectOne({ method: 'GET', url: URL }).flush(STAND);
  });

  it('nimmt nur PNG und JPEG bis 200 KB und nennt den Baustein für den Text', async () => {
    starten();
    const seite = fixture.componentInstance;
    const png = new File([new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 1, 2])], 'a.png', {
      type: 'image/png',
    });
    // Auf das echte Ende des Lesens warten statt auf ein Zeitfenster: loadend kommt nach dem
    // onload-Handler der Komponente, das Bild ist dann schon in der Liste.
    const echtesLesen = FileReader.prototype.readAsDataURL;
    const gelesen = new Promise<void>((fertig) => {
      spyOn(FileReader.prototype, 'readAsDataURL').and.callFake(function (this: FileReader, blob: Blob) {
        this.addEventListener('loadend', () => fertig(), { once: true });
        echtesLesen.call(this, blob);
      });
    });
    seite.bildDazu(png);
    // Liest die Komponente gar nicht, scheitert der Test hier statt am Jasmine-Timeout
    expect(FileReader.prototype.readAsDataURL).toHaveBeenCalledTimes(1);
    await gelesen;
    fixture.detectChanges();
    expect(seite.bilder.length).toBe(1);
    expect(el().textContent).toContain('![Beschreibung](bild1)');

    const gross = new File([new Uint8Array(200_001)], 'b.png', { type: 'image/png' });
    seite.bildDazu(gross);
    fixture.detectChanges();
    expect(seite.bilder.length).toBe(1);
    expect(el().querySelector('[role=alert]')?.textContent).toContain('200 KB');
  });
});
