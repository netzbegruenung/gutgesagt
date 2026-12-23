import { Component, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { By } from '@angular/platform-browser';
import { provideHttpClient } from '@angular/common/http';
import { provideHttpClientTesting } from '@angular/common/http/testing';
import { MatDialog } from '@angular/material/dialog';
import { provideNoopAnimations } from '@angular/platform-browser/animations';
import { Router, provideRouter } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import { NEVER, Subject, of } from 'rxjs';

import { AddCommentaryWorkflowComponent } from '../../add-commentary-workflow/add-commentary-workflow.component';
import { AddGenerictextWorkflowComponent } from '../../add-generictext-workflow/add-generictext-workflow.component';
import { AddImageWorkflowComponent } from '../../add-image-workflow/add-image-workflow.component';
import { AddPostWorkflowComponent } from '../../add-post-workflow/add-post-workflow.component';
import { DestillierUebergabeService, Vorbefuellung } from '../../destillieren/destillier-uebergabe.service';
import { EinwurfService } from '../../services/einwurf.service';
import { FunktionenService } from '../../services/funktionen.service';
import { StatementService } from '../../services/statement.service';
import { ThemenService } from '../../services/themen.service';
import { EinwilligungHinweisComponent } from '../../einwilligung/einwilligung-hinweis.component';
import { entwuerfeLoeschen } from '../../einwilligung/entwurf-vor-einwilligung';
import { KOMMENTAR_ENTWURF_SCHLUESSEL } from '../kommentar-entwurf';
import { FormularStandService } from './formular-stand.service';

@Component({ standalone: true, template: '' })
class LeerComponent {}

const AUSSAGE_ID = '22222222-2222-4222-8222-222222222222';

const FUND: Vorbefuellung = {
  einwurfId: 'e-1',
  titel: 'Wärmepumpen lohnen sich',
  satzId: 's-1',
  url: 'https://example.org/bild.png',
  bildUrl: 'https://example.org/bild.png',
  themen: [],
};

describe('Reiter im Beitragsformular (Schalter formular_reiter)', () => {
  let an: ReturnType<typeof signal<boolean>>;
  let uebergabe: jasmine.SpyObj<DestillierUebergabeService>;
  let aussagen: jasmine.SpyObj<StatementService>;
  let einwuerfe: jasmine.SpyObj<EinwurfService>;
  let harness: RouterTestingHarness;
  /** Haelt eine Navigation auf wie AuthGuard und Lazy-Chunk; null: gleich durch. */
  let sperre: Promise<boolean> | null;

  async function oeffnen(adresse: string, schalter = true, fund: Vorbefuellung = FUND): Promise<void> {
    an = signal(schalter);
    sperre = null;
    const canActivate = [() => sperre ?? true];
    uebergabe = jasmine.createSpyObj('DestillierUebergabeService', [
      'vorbefuellungLaden',
      'mitBeitragVerknuepfen',
      'zumNaechstenAusformulieren',
    ]);
    uebergabe.vorbefuellungLaden.and.returnValue(of(fund));
    uebergabe.mitBeitragVerknuepfen.and.returnValue(of(true));
    einwuerfe = jasmine.createSpyObj('EinwurfService', ['zurueckstellen']);
    aussagen = jasmine.createSpyObj('StatementService', ['aussageAusAdresse', 'aussageVorschlaege']);
    aussagen.aussageVorschlaege.and.returnValue(of([]));
    aussagen.aussageAusAdresse.and.callFake((params) =>
      of(
        params.get('searchQuery')
          ? { statement_id: '', statement_text: params.get('searchQuery')! }
          : { statement_id: '', statement_text: '' },
      ),
    );
    TestBed.configureTestingModule({
      providers: [
        provideNoopAnimations(),
        provideHttpClient(),
        provideHttpClientTesting(),
        provideRouter([
          { path: 'workflow/add-commentary', component: AddCommentaryWorkflowComponent, canActivate },
          { path: 'workflow/add-generictext', component: AddGenerictextWorkflowComponent, canActivate },
          { path: 'workflow/add-image', component: AddImageWorkflowComponent, canActivate },
          { path: 'workflow/add-post', component: AddPostWorkflowComponent, canActivate },
          { path: '**', component: LeerComponent },
        ]),
        {
          provide: FunktionenService,
          useValue: {
            an: (name: string) => (name === 'formular_reiter' ? an : signal(false)),
            stand$: (name: string) => of(name === 'formular_reiter' && an()),
          },
        },
        { provide: DestillierUebergabeService, useValue: uebergabe },
        { provide: EinwurfService, useValue: einwuerfe },
        { provide: StatementService, useValue: aussagen },
        { provide: ThemenService, useValue: { liste: () => of([]), vorschlaegeAn: () => of(false), vonAussage: () => of([]) } },
      ],
    });
    harness = await RouterTestingHarness.create(adresse);
  }

  const seite = () => harness.routeNativeElement!;
  const reiter = () => Array.from(seite().querySelectorAll<HTMLElement>('[role="tab"]'));
  const aktiver = () => seite().querySelector<HTMLElement>('[role="tab"][aria-selected="true"]')!;
  const feld = (id: string) => seite().querySelector<HTMLInputElement>(`#${id}`)!;

  function schreiben(id: string, text: string): void {
    feld(id).value = text;
    feld(id).dispatchEvent(new Event('input'));
    harness.detectChanges();
  }

  async function waehlen(name: string): Promise<void> {
    reiter()
      .find((r) => r.textContent === name)!
      .click();
    await harness.fixture.whenStable();
    harness.detectChanges();
  }

  async function taste(key: string): Promise<void> {
    aktiver().dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true }));
    await harness.fixture.whenStable();
    harness.detectChanges();
  }

  beforeEach(() => sessionStorage.removeItem(KOMMENTAR_ENTWURF_SCHLUESSEL));
  afterEach(() => sessionStorage.removeItem(KOMMENTAR_ENTWURF_SCHLUESSEL));

  for (const pfad of ['add-commentary', 'add-generictext', 'add-image', 'add-post']) {
    it(`Schalter aus: ${pfad} ohne Reiter und ohne Rolle am Formular`, async () => {
      await oeffnen(`/workflow/${pfad}`, false);

      expect(seite().querySelector('[role="tablist"]')).toBeNull();
      expect(seite().querySelector('[role="tabpanel"]')).toBeNull();
      expect(feld('title')).not.toBeNull();
    });
  }

  it('Schalter aus: das Bild-Formular lädt keinen Fund und verknüpft nichts', async () => {
    await oeffnen('/workflow/add-image?einwurf=e-1', false);

    expect(uebergabe.vorbefuellungLaden).not.toHaveBeenCalled();
    expect(feld('title').value).toBe('');
  });

  it('nennt Screenreadern Liste, Reiter und das gesteuerte Formular', async () => {
    await oeffnen('/workflow/add-commentary');

    expect(seite().querySelector('[role="tablist"]')!.getAttribute('aria-label')).toBe('Was wird daraus?');
    expect(reiter().map((r) => r.textContent)).toEqual(['Antwort', 'Hintergrund', 'Bild', 'Post']);
    expect(reiter().map((r) => r.getAttribute('aria-selected'))).toEqual(['true', 'false', 'false', 'false']);
    expect(reiter().map((r) => r.tabIndex)).toEqual([0, -1, -1, -1]);
    const flaeche = seite().querySelector('[role="tabpanel"]')!;
    expect(aktiver().getAttribute('aria-controls')).toBe(flaeche.id);
    expect(flaeche.getAttribute('aria-labelledby')).toBe(aktiver().id);
    expect(flaeche.contains(feld('text'))).toBeTrue();
  });

  it('geht mit Pfeiltasten, Pos1 und Ende durch die Reiter, der Fokus bleibt auf dem gewählten', async () => {
    await oeffnen('/workflow/add-commentary');
    aktiver().focus();

    for (const [key, name] of [
      ['ArrowRight', 'Hintergrund'],
      ['End', 'Post'],
      ['ArrowRight', 'Antwort'],
      ['ArrowLeft', 'Post'],
      ['Home', 'Antwort'],
    ]) {
      await taste(key);
      expect(aktiver().textContent).withContext(key).toBe(name);
      expect(document.activeElement).withContext(key).toBe(aktiver());
    }
  });

  it('nimmt beim ersten Öffnen den Fokus nicht', async () => {
    await oeffnen('/workflow/add-commentary');

    expect(document.activeElement).not.toBe(aktiver());
  });

  it('behält Titel, Text, Aussage und Herkunft durch alle vier Reiter', async () => {
    await oeffnen('/workflow/add-commentary?searchQuery=Wind%20ist%20teuer');
    schreiben('text', 'Windstrom ist heute am günstigsten.');
    schreiben('title', 'Wind ist günstig');

    for (const name of ['Hintergrund', 'Bild', 'Post', 'Antwort']) {
      await waehlen(name);
      expect(aktiver().textContent).toBe(name);
      expect(feld('title').value).withContext(name).toBe('Wind ist günstig');
      expect(feld('text').value).withContext(name).toBe('Windstrom ist heute am günstigsten.');
      expect(seite().querySelector<HTMLTextAreaElement>('app-antwort-auf textarea')!.value).withContext(name).toBe('Wind ist teuer');
    }
    // Die Aussage der Adresse wurde einmal geladen, nicht je Reiter
    expect(aussagen.aussageAusAdresse).toHaveBeenCalledTimes(1);
  });

  it('bringt eine entfernte Aussage aus der Adresse nicht zurück', async () => {
    await oeffnen('/workflow/add-commentary?searchQuery=Wind%20ist%20teuer');
    const aussage = seite().querySelector<HTMLTextAreaElement>('app-antwort-auf textarea')!;
    aussage.value = '';
    aussage.dispatchEvent(new Event('input'));

    await waehlen('Hintergrund');

    expect(seite().querySelector<HTMLTextAreaElement>('app-antwort-auf textarea')!.value).toBe('');
  });

  it('nimmt die Herkunft auch durch „Bild“ und „Post“ mit, die keine haben', async () => {
    await oeffnen('/workflow/add-commentary');
    const herkunft = [{ reference_string: 'https://example.org/quelle' }];
    harness.routeDebugElement!.componentInstance.formular.commentaryForm.patchValue({ references: herkunft });

    for (const name of ['Bild', 'Post', 'Hintergrund']) {
      await waehlen(name);
    }

    expect(harness.routeDebugElement!.componentInstance.formular.generictextForm.value.references).toEqual(herkunft);
  });

  for (const tipps of [['Bild', 'Bild'], ['Hintergrund', 'Bild'], ['Bild', 'Post', 'Antwort']]) {
    it(`bleibt beim ersten Tipp und behält alles, wenn ${tipps.join(', ')} schnell nacheinander getippt sind`, async () => {
      await oeffnen('/workflow/add-commentary');
      schreiben('text', 'Schon geschrieben');
      let weiter!: (an: boolean) => void;
      sperre = new Promise((r) => (weiter = r));

      for (const name of tipps) {
        reiter().find((r) => r.textContent === name)!.click();
      }
      weiter(true);
      await harness.fixture.whenStable();
      harness.detectChanges();

      expect(aktiver().textContent).toBe(tipps[0]);
      expect(feld('text').value).toBe('Schon geschrieben');
    });
  }

  it('gibt nach einem gescheiterten Wechsel nichts an einen späteren Besuch weiter', async () => {
    await oeffnen('/workflow/add-commentary?einwurf=e-1');
    schreiben('text', 'Zum ersten Fund');
    sperre = Promise.resolve(false);
    await waehlen('Bild');
    sperre = null;

    await harness.navigateByUrl('/workflow/add-image?einwurf=e-2');

    expect(feld('text').value).toBe('');
  });

  for (const pfad of ['add-image', 'add-post']) {
    it(`liest die Aussage beim Neuladen auch in ${pfad} aus der Adresse, ohne Schalter nicht`, async () => {
      await oeffnen(`/workflow/${pfad}?searchQuery=Wind%20ist%20teuer`);
      harness.detectChanges();
      expect(seite().querySelector<HTMLTextAreaElement>('app-antwort-auf textarea')!.value).toBe('Wind ist teuer');
      await waehlen('Antwort');
      expect(seite().querySelector<HTMLTextAreaElement>('app-antwort-auf textarea')!.value).toBe('Wind ist teuer');

      TestBed.resetTestingModule();
      await oeffnen(`/workflow/${pfad}?searchQuery=Wind%20ist%20teuer`, false);
      expect(aussagen.aussageAusAdresse).not.toHaveBeenCalled();
    });
  }

  it('verliert die Aussage nicht, wenn sie beim Wechsel noch lädt', async () => {
    await oeffnen('/workflow/add-post');
    aussagen.aussageAusAdresse.and.returnValue(NEVER);
    await harness.navigateByUrl('/workflow/add-commentary?aussage=a-1');
    await waehlen('Bild');
    schreiben('text', 'Unterschrift');
    aussagen.aussageAusAdresse.and.returnValue(of({ statement_id: AUSSAGE_ID, statement_text: 'Wind ist teuer' }));

    await waehlen('Antwort');

    expect(harness.routeDebugElement!.componentInstance.formular.aussage).toEqual(jasmine.objectContaining({ id: AUSSAGE_ID }));
    expect(feld('text').value).toBe('Unterschrift');
  });

  it('hebt die eigenen Felder eines Reiters fürs Zurückwechseln auf', async () => {
    await oeffnen('/workflow/add-post');
    schreiben('url', 'https://www.instagram.com/p/abc/');
    schreiben('author', '@konto');

    await waehlen('Antwort');
    await waehlen('Post');

    expect(feld('url').value).toBe('https://www.instagram.com/p/abc/');
    expect(feld('author').value).toBe('@konto');
    expect(harness.routeDebugElement!.componentInstance.formular.postForm.value.platform).toBe('instagram');
  });

  it('sagt gleich, wenn der Titel für den neuen Typ zu lang ist', async () => {
    await oeffnen('/workflow/add-image');
    schreiben('title', 'x'.repeat(150));

    await waehlen('Antwort');

    expect(feld('title').value.length).toBe(150);
    expect(seite().querySelector('.titel-feld mat-error')!.textContent).toContain('Höchstens 120');
  });

  it('ersetzt die Adresse, behält ihre Parameter und merkt sich die eigene Wahl zum Fund', async () => {
    await oeffnen('/workflow/add-commentary?einwurf=e-1&satz=s-1');
    const router = TestBed.inject(Router);
    const navigieren = spyOn(router, 'navigate').and.callThrough();

    await waehlen('Bild');

    expect(navigieren.calls.mostRecent().args[1]).toEqual({ queryParamsHandling: 'preserve', replaceUrl: true });
    expect(router.url).toBe('/workflow/add-image?einwurf=e-1&satz=s-1');
    expect(TestBed.inject(FormularStandService).eigeneWahl('e-1')).toBe('image');
    expect(uebergabe.vorbefuellungLaden).toHaveBeenCalledTimes(1);
  });

  it('nimmt aus einem Bild-Fund Satz und Bild und verknüpft ihn nach dem Speichern', async () => {
    await oeffnen('/workflow/add-image?einwurf=e-1&satz=s-1');

    expect(feld('title').value).toBe('Wärmepumpen lohnen sich');
    expect(feld('image_url').value).toBe('https://example.org/bild.png');

    harness.routeDebugElement!.componentInstance.onSuccess({ id: 'b-1', aussage: { id: '', text: '' }, verknuepft: true });
    await harness.fixture.whenStable();

    expect(uebergabe.mitBeitragVerknuepfen).toHaveBeenCalledOnceWith('e-1', 'b-1', 'image', 's-1');
    expect(TestBed.inject(Router).url).toBe('/workflow/add-image/gespeichert/b-1?einwurf=e-1');
  });

  it('überschreibt einen geänderten Titel beim Wechsel nicht mit dem Satz des Funds', async () => {
    await oeffnen('/workflow/add-generictext?einwurf=e-1');
    schreiben('title', 'Mein eigener Titel');

    await waehlen('Bild');

    expect(feld('title').value).toBe('Mein eigener Titel');
  });

  it('führt nach dem Speichern dorthin zurück, woher das Formular kam', async () => {
    await oeffnen('/workflow/add-commentary?von=hier-fehlt-eine-antwort&gesucht=4&searchQuery=Wind');

    await waehlen('Post');
    harness.routeDebugElement!.componentInstance.onSuccess({ id: 'p-1', aussage: { id: '', text: '' }, verknuepft: true });
    await harness.fixture.whenStable();

    expect(TestBed.inject(Router).url).toBe('/workflow/add-post/gespeichert/p-1?von=hier-fehlt-eine-antwort&gesucht=4');
  });

  it('räumt den Entwurf der Antwort weg, wenn sie als anderer Typ gespeichert ist', async () => {
    await oeffnen('/workflow/add-commentary');
    await waehlen('Hintergrund');
    sessionStorage.setItem(KOMMENTAR_ENTWURF_SCHLUESSEL, 'x');

    harness.routeDebugElement!.componentInstance.onSuccess({ id: 'h-1', aussage: { id: '', text: '' }, verknuepft: true });

    expect(sessionStorage.getItem(KOMMENTAR_ENTWURF_SCHLUESSEL)).toBeNull();
  });

  it('wechselt nicht, während gespeichert wird', async () => {
    await oeffnen('/workflow/add-commentary');
    harness.routeDebugElement!.componentInstance.formular.speichert = true;

    await waehlen('Post');
    expect(TestBed.inject(Router).url).toBe('/workflow/add-commentary');

    aktiver().focus();
    harness.detectChanges();
    await taste('ArrowRight');
    expect(document.activeElement).toBe(aktiver());
  });

  describe('Fund lädt spät', () => {
    for (const an of [true, false]) {
      for (const [pfad, felder] of [
        ['add-commentary', ['title']],
        ['add-generictext', ['title']],
        ['add-post', ['title', 'url']],
        ...(an ? [['add-image', ['title', 'image_url']] as const] : []),
      ] as const) {
        it(`${pfad}, Schalter ${an ? 'an' : 'aus'}: überschreibt nichts Eigenes, füllt den Rest`, async () => {
          const fund = new Subject<Vorbefuellung>();
          await oeffnen(`/workflow/${pfad}`, an);
          uebergabe.vorbefuellungLaden.and.returnValue(fund);
          await harness.navigateByUrl(`/workflow/${pfad}?einwurf=e-1`);
          await harness.navigateByUrl('/leer');
          await harness.navigateByUrl(`/workflow/${pfad}?einwurf=e-1`);
          for (const id of felder) {
            schreiben(id, 'https://example.org/eigenes');
          }

          fund.next(FUND);
          harness.detectChanges();

          for (const id of felder) {
            expect(feld(id).value).withContext(id).toBe('https://example.org/eigenes');
          }
          const form = harness.routeDebugElement!.componentInstance.formular;
          const herkunft = (form.commentaryForm ?? form.generictextForm)?.value.references;
          if (herkunft) {
            expect(herkunft).toEqual([{ reference_string: FUND.url }]);
          }
        });
      }
    }

    it('ersetzt den Titel, den die Antwort aus dem Text gebildet hat', async () => {
      const fund = new Subject<Vorbefuellung>();
      await oeffnen('/leer');
      uebergabe.vorbefuellungLaden.and.returnValue(fund);
      await harness.navigateByUrl('/workflow/add-commentary?einwurf=e-1');
      schreiben('text', 'Windstrom ist heute am günstigsten.');
      expect(feld('title').value).not.toBe('');

      fund.next(FUND);
      harness.detectChanges();

      expect(feld('title').value).toBe(FUND.titel);
      expect(feld('text').value).toBe('Windstrom ist heute am günstigsten.');
    });

    it('behält Titel und eigene Herkunft auch nach einem Reiterwechsel davor', async () => {
      const fund = new Subject<Vorbefuellung>();
      await oeffnen('/leer');
      uebergabe.vorbefuellungLaden.and.returnValue(fund);
      await harness.navigateByUrl('/workflow/add-commentary?einwurf=e-1');
      schreiben('title', 'Mein Titel');
      const eigene = [{ reference_string: 'https://example.org/eigene' }];
      harness.routeDebugElement!.componentInstance.formular.commentaryForm.patchValue({ references: eigene });
      await waehlen('Hintergrund');

      fund.next(FUND);
      harness.detectChanges();

      expect(feld('title').value).toBe('Mein Titel');
      expect(harness.routeDebugElement!.componentInstance.formular.generictextForm.value.references).toEqual(eigene);
    });
  });

  it('nimmt mit, was während des Wechsels noch geschrieben wurde', async () => {
    await oeffnen('/workflow/add-commentary');
    let weiter!: (an: boolean) => void;
    sperre = new Promise((r) => (weiter = r));
    reiter().find((r) => r.textContent === 'Bild')!.click();
    schreiben('text', 'Während des Ladens geschrieben');

    weiter(true);
    await harness.fixture.whenStable();
    harness.detectChanges();

    expect(feld('text').value).toBe('Während des Ladens geschrieben');
  });

  it('bringt alle Reiter, Herkunft und getippte Aussage über die Einwilligung und zurück', async () => {
    await oeffnen('/workflow/add-commentary');
    const herkunft = [{ reference_string: 'https://example.org/quelle' }];
    harness.routeDebugElement!.componentInstance.formular.commentaryForm.patchValue({ kurz: 'Kurz gesagt', references: herkunft });
    await waehlen('Post');
    schreiben('text', 'Text im Post');
    const aussage = seite().querySelector<HTMLTextAreaElement>('app-antwort-auf textarea')!;
    aussage.value = 'Wind ist teuer';
    aussage.dispatchEvent(new Event('input'));

    harness.routeDebugElement!.query(By.directive(EinwilligungHinweisComponent)).componentInstance.einwilligen();
    await harness.fixture.whenStable();
    expect(TestBed.inject(Router).url).toContain('/einwilligung');
    await harness.navigateByUrl('/workflow/add-post');

    expect(feld('text').value).toBe('Text im Post');
    expect(seite().querySelector<HTMLTextAreaElement>('app-antwort-auf textarea')!.value).toBe('Wind ist teuer');
    expect(document.activeElement).not.toBe(aktiver());
    await waehlen('Antwort');
    const form = harness.routeDebugElement!.componentInstance.formular.commentaryForm.value;
    expect(form.kurz).toBe('Kurz gesagt');
    expect(form.references).toEqual(herkunft);
    entwuerfeLoeschen();
  });

  describe('Satz zum Typ-Vorschlag', () => {
    const satz = () => seite().querySelector('.typ-vorschlag')?.textContent ?? null;
    const ARTIKEL: Vorbefuellung = { ...FUND, typVorschlag: 'generictext' };

    it('nennt den Grund am vorgewählten Reiter, bis die Person selbst wählt', async () => {
      await oeffnen('/workflow/add-generictext?einwurf=e-1', true, ARTIKEL);
      harness.detectChanges();
      expect(satz()).toBe('Vorschlag, weil das Fundstück einen Link hat.');
      expect(aktiver().getAttribute('aria-describedby')).toBe(seite().querySelector('.typ-vorschlag')!.id);

      await waehlen('Antwort');
      expect(satz()).toBeNull();
      await waehlen('Hintergrund');
      expect(satz()).toBeNull();
    });

    it('geht auch mit einem Tipp auf den vorgewählten Reiter', async () => {
      await oeffnen('/workflow/add-generictext?einwurf=e-1', true, ARTIKEL);
      await waehlen('Hintergrund');

      expect(satz()).toBeNull();
    });

    it('fehlt an einem anderen Reiter und ohne Schalter', async () => {
      await oeffnen('/workflow/add-commentary?einwurf=e-1', true, ARTIKEL);
      expect(satz()).toBeNull();

      TestBed.resetTestingModule();
      await oeffnen('/workflow/add-generictext?einwurf=e-1', false, ARTIKEL);
      expect(satz()).toBeNull();
    });
  });

  it('nennt ein verknüpftes Bild „Beitrag“ und lässt es ansehen', async () => {
    await oeffnen('/workflow/add-commentary?einwurf=e-1', true, { ...FUND, verknuepft: { contentId: 'b-1', contentType: 'image' } });
    harness.detectChanges();

    expect(seite().querySelector('app-formular-reiter .schon-verknuepft')!.textContent).toContain('schon einen Beitrag');
    expect(seite().querySelector('app-formular-reiter .beitrag-ansehen')).not.toBeNull();
  });

  it('zeigt mit einer Vorlage keine Reiter: Der Typ steht fest', async () => {
    await oeffnen('/workflow/add-commentary?vorlage=v-1');

    expect(reiter()).toEqual([]);
  });

  it('sagt, wenn es zum Fund schon eine Antwort gibt', async () => {
    await oeffnen('/workflow/add-commentary?einwurf=e-1', true, { ...FUND, verknuepft: { contentId: 'k-1', contentType: 'commentary' } });
    harness.detectChanges();

    expect(seite().querySelector('app-formular-reiter .schon-verknuepft')!.textContent).toContain('schon eine Antwort');
    expect(seite().querySelector('app-formular-reiter .naechster-einwurf')).toBeNull();
  });

  describe('„Nächstes Fundstück“ in der Serie', () => {
    const knopf = () => seite().querySelector<HTMLButtonElement>('.naechster-einwurf')!;

    it('geht ohne Text gleich weiter', async () => {
      await oeffnen('/workflow/add-commentary?einwurf=e-1&reihe=ausformulieren');

      knopf().click();

      expect(einwuerfe.zurueckstellen).toHaveBeenCalledOnceWith('e-1');
      expect(uebergabe.zumNaechstenAusformulieren).toHaveBeenCalledOnceWith('e-1');
    });

    for (const [was, feldId, wert, dann] of [
      ['eigenem Titel', 'title', 'Mein Titel', null],
      ['einer Kurzfassung in einem anderen Reiter', null, null, 'Post'],
    ] as const) {
      it(`fragt mit ${was} nach`, async () => {
        await oeffnen('/workflow/add-commentary?einwurf=e-1&reihe=ausformulieren');
        if (feldId) {
          schreiben(feldId, wert);
        } else {
          harness.routeDebugElement!.componentInstance.formular.commentaryForm.patchValue({ kurz: 'Kurz gesagt' });
          await waehlen(dann!);
        }
        const oeffnenDialog = spyOn(harness.routeDebugElement!.injector.get(MatDialog), 'open').and.returnValue({ afterClosed: () => of(false) } as never);

        knopf().click();

        expect(oeffnenDialog).toHaveBeenCalled();
        expect(uebergabe.zumNaechstenAusformulieren).not.toHaveBeenCalled();
      });
    }

    it('fragt nach allen Reitern nur mit Vorbelegtem nicht', async () => {
      await oeffnen('/workflow/add-commentary?einwurf=e-1&reihe=ausformulieren');
      for (const name of ['Hintergrund', 'Bild', 'Post']) {
        await waehlen(name);
      }

      knopf().click();

      expect(uebergabe.zumNaechstenAusformulieren).toHaveBeenCalledOnceWith('e-1');
    });

    it('fragt mit Text erst nach', async () => {
      await oeffnen('/workflow/add-commentary?einwurf=e-1&reihe=ausformulieren');
      schreiben('text', 'Schon geschrieben');
      const oeffnenDialog = spyOn(harness.routeDebugElement!.injector.get(MatDialog), 'open').and.returnValue({ afterClosed: () => of(false) } as never);

      knopf().click();

      expect(oeffnenDialog).toHaveBeenCalled();
      expect(uebergabe.zumNaechstenAusformulieren).not.toHaveBeenCalled();
    });
  });
});
