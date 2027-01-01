import { ComponentFixture, TestBed } from '@angular/core/testing';
import { ErsteBegruessung } from '../shared/nach-und-nach';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { provideNoopAnimations } from '@angular/platform-browser/animations';
import { ActivatedRoute, Router, convertToParamMap, provideRouter } from '@angular/router';
import { MatDialog } from '@angular/material/dialog';
import { Subject, of } from 'rxjs';
import { EinwilligungComponent, WIDERRUF_FRAGE } from './einwilligung.component';
import { Art9EinwilligungService, Art9EinwilligungStand } from '../services/art9-einwilligung.service';
import { environment } from '../../environments/environment';
import { PUNKTE_EINWILLIGUNG_AUS } from '../shared/punkte-einwilligung/punkte-einwilligung.testing';
import { signal } from '@angular/core';
import { FunktionenService } from '../services/funktionen.service';
import { EinwilligungsBudgetService } from '../shared/einwilligungs-budget/einwilligungs-budget.service';
import { SpielgefuehlService } from '../services/spielgefuehl.service';
import { KontoLoeschenService } from './konto-loeschen.service';

const URL = `${environment.baseUrl}/api/v1/art9-einwilligung`;
const WORTLAUT = { kennung: '2026-11-05', text: 'Ich willige ausdrücklich ein, dass …' };

function stand(teil: Partial<Art9EinwilligungStand> = {}): Art9EinwilligungStand {
  return {
    eingewilligt: false,
    wortlaut: null,
    eingewilligt_am: null,
    widerrufen_am: null,
    aktueller_wortlaut: WORTLAUT,
    ...teil,
  };
}

/** Die Art.-9-Einwilligung (#489): eigenes Haekchen, nichts vorbelegt, widerrufbar. */
const UPDATE_MAIL_URL = `${environment.baseUrl}/api/v1/update-mail/einwilligung`;
function updateMail(aktiv: boolean, eingewilligt: boolean) {
  return {
    aktiv,
    eingewilligt,
    wortlaut: eingewilligt ? 'update-mail-2026-12-09' : null,
    aktueller_wortlaut: { kennung: 'update-mail-2026-12-09', text: 'Ich möchte höchstens alle vier Wochen eine Mail …' },
  };
}

describe('EinwilligungComponent', () => {
  let fixture: ComponentFixture<EinwilligungComponent>;
  let http: HttpTestingController;
  let router: Router;
  let dialog: jasmine.SpyObj<MatDialog>;
  /** Was die Rueckfrage vor dem Widerruf antwortet (B3). */
  let rueckfrage: boolean | undefined;
  /** Schalter nach_und_nach; die übrigen sind aus. */
  let nachUndNach = false;
  beforeEach(() => (nachUndNach = false));

  function starten(returnUrl: string | null = '/einwerfen') {
    rueckfrage = true;
    dialog = jasmine.createSpyObj('MatDialog', ['open']);
    dialog.open.and.callFake((() => ({ afterClosed: () => of(rueckfrage) })) as any);
    TestBed.configureTestingModule({
      imports: [EinwilligungComponent],
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        provideNoopAnimations(),
        PUNKTE_EINWILLIGUNG_AUS,
        // Konto löschen hat eine eigene Spec (konto-loeschen.component.spec.ts)
        {
          provide: KontoLoeschenService,
          useValue: { stand: () => of({ beantragt: false, beantragt_am: null, frist: null }), beantragen: () => of() },
        },
        // Alle Schalter aus: Einwilligung im Moment des Gewinns ist Basisfunktion (#788, Umbau 27.11.)
        {
          provide: FunktionenService,
          useValue: {
            an: (name: string) => signal(name === 'nach_und_nach' && nachUndNach),
            frisch: () => of(false),
            stand$: () => of(false),
          },
        },
        provideRouter([]),
        {
          provide: ActivatedRoute,
          useValue: { snapshot: { queryParamMap: convertToParamMap(returnUrl ? { returnUrl } : {}) } },
        },
      ],
    });
    TestBed.overrideProvider(MatDialog, { useValue: dialog });
    fixture = TestBed.createComponent(EinwilligungComponent);
    http = TestBed.inject(HttpTestingController);
    router = TestBed.inject(Router);
    spyOn(router, 'navigateByUrl').and.resolveTo(true);
    spyOn(router, 'navigate').and.resolveTo(true);
    fixture.detectChanges();
  }

  function standLiefern(s: Art9EinwilligungStand) {
    http.expectOne({ method: 'GET', url: URL }).flush(s);
    fixture.detectChanges();
  }

  function el(): HTMLElement {
    return fixture.nativeElement as HTMLElement;
  }

  function knopf(text: string): HTMLButtonElement {
    const treffer = Array.from(el().querySelectorAll('button')).find((b) => b.textContent?.includes(text));
    if (!treffer) {
      throw new Error(`Kein Knopf "${text}"`);
    }
    return treffer as HTMLButtonElement;
  }

  afterEach(() => {
    // "Ohne Einwilligung weiter" geht als POST an den Server (B2); nur der eigene Test prueft ihn.
    http.match({ method: 'POST', url: `${URL}/ohne` }).forEach((r) => r.flush(null, { status: 204, statusText: 'No Content' }));
    // Die Widerrufszeilen fragen beim Öffnen (widerrufbar.component.spec.ts prüft sie).
    // Ein Anstoß während einer laufenden Abfrage fragt danach noch einmal (nachladeStrom).
    for (let runde = 0; runde < 5; runde++) {
      const offen = http.match({ method: 'GET', url: `${environment.baseUrl}/api/v1/usage/users/me/widerrufbar` });
      if (!offen.length) break;
      offen.forEach((r) => r.flush({ spielgefuehl: null, punkte: null, rangliste: null, abzeichen: null }));
    }
    // Das Häkchen „Neuigkeiten per Mail“ lädt die Seite selbst (eigene Tests unten).
    http
      .match({ method: 'GET', url: UPDATE_MAIL_URL })
      .forEach((r) => r.flush(updateMail(false, false)));
    http.verify();
  });

  // Eine Seite fuer beides (Entscheidung Maintainer, 20.11.2026): zwei getrennte, nicht
  // vorbelegte Haekchen, die Nutzungsbedingungen Pflicht, die Einwilligung freiwillig.
  describe('mit Nutzungsbedingungen', () => {
    const NB_URL = `${environment.baseUrl}/api/v1/nutzungsbedingungen`;
    const NB_FEHLT = {
      zugestimmt: false,
      stand: null,
      zugestimmt_am: null,
      aktueller_stand: { kennung: '2026-11-19', stand: '19. November 2026' },
    };

    function haekchen(testid: string): HTMLInputElement {
      return el().querySelector(`[data-testid=${testid}] input[type=checkbox]`) as HTMLInputElement;
    }

    /** Template-driven: ngModel meldet sich erst nach einem Takt am Formular an. */
    async function anhaken(testid: string) {
      await fixture.whenStable();
      haekchen(testid).click();
      fixture.detectChanges();
    }

    it('zeigt zwei getrennte Haekchen, keins angehakt, und einen Knopf "Weiter" ohne "Alle annehmen"', async () => {
      starten();
      standLiefern(stand({ nutzungsbedingungen: NB_FEHLT }));

      expect(haekchen('nb-haekchen').checked).toBeFalse();
      expect(haekchen('art9-haekchen').checked).toBeFalse();
      expect(el().querySelector('[data-testid=nb-haekchen]')!.textContent).not.toContain('Einwilligung');
      expect(el().querySelector('[data-testid=kasten-freiwillig] legend')!.textContent!.trim()).toBe('Freiwillig');
      expect(el().querySelector('#art9-freiwillig')!.textContent).toContain('Ohne diese Einwilligung kannst du suchen und lesen, aber nicht mitmachen. Du kannst sie jederzeit unter');
      expect(el().textContent).toContain('widerrufen');
      expect(el().querySelector('a[href="/nutzungsbedingungen"]')).not.toBeNull();
      expect(knopf('Weiter').disabled).toBeFalse();
      expect(el().textContent).not.toContain('Alle annehmen');
      expect(el().textContent).not.toContain('Ohne Einwilligung weiter');
    });

    // UX-Check 28.11.: nach dem Teamlink umgeleitet; sagen, dass es der letzte Schritt ist
    it('sagt nach dem Umleiten „Letzter Schritt, dann bist du drin.“ direkt über den Kästen, ohne Einleitung', () => {
      starten('/einladung');
      standLiefern(stand({ nutzungsbedingungen: NB_FEHLT }));

      const satz = el().querySelector('[data-testid=letzter-schritt]')!;
      expect(satz.textContent!.trim()).toBe('Letzter Schritt, dann bist du drin.');
      expect(satz.nextElementSibling!.getAttribute('data-testid')).toBe('kasten-pflicht');
      expect(el().textContent).not.toContain('stimm bitte den Nutzungsbedingungen zu');
    });

    // Maintainer 17.12.2026: „Zwei klare Kästen“, Komplexität raus
    it('zeigt je Häkchen einen eigenen Kasten (fieldset) mit Marke als legend, beide gleich gestaltet', () => {
      starten('/einladung');
      standLiefern(stand({ nutzungsbedingungen: NB_FEHLT }));

      const kaesten = Array.from(el().querySelectorAll<HTMLFieldSetElement>('fieldset.kasten'));
      expect(kaesten.map((k) => k.getAttribute('data-testid'))).toEqual(['kasten-pflicht', 'kasten-freiwillig']);
      expect(kaesten.map((k) => k.querySelector('legend')!.textContent!.trim())).toEqual(['Pflicht', 'Freiwillig']);
      expect(kaesten[0].className).toBe(kaesten[1].className);
      expect(kaesten[0].querySelector('[data-testid=nb-haekchen]')).not.toBeNull();
      expect(kaesten[1].querySelector('[data-testid=art9-haekchen]')).not.toBeNull();
      // Die Zeile unter dem Häkchen beschreibt es
      expect(kaesten[0].querySelector('#nb-pflicht')!.textContent).toContain('Damit kannst du mit deinem Konto beitragen und bewerten.');
      expect(kaesten[0].querySelector('#nb-pflicht')!.textContent).toContain('(Stand: 19. November 2026)');
      expect(kaesten[1].querySelector('#art9-freiwillig')!.textContent).toContain('widerrufen');
      expect(haekchen('nb-haekchen').getAttribute('aria-describedby')).toContain('nb-pflicht');
      expect(haekchen('art9-haekchen').getAttribute('aria-describedby')).toContain('art9-freiwillig');
      // Verantwortlicher und Datenschutz als kleine Fußzeile unter den Kästen
      const fuss = el().querySelector('.fussnote')!;
      expect(kaesten[1].compareDocumentPosition(fuss) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
      expect(fuss.querySelector('a[href="/datenschutz"]')).not.toBeNull();
    });

    it('zeigt auf dieser Seite kein „Angemeldet als“, „Konto löschen“ mit Anker aber schon (Kontomenü)', () => {
      starten('/einladung');
      standLiefern(stand({ nutzungsbedingungen: NB_FEHLT }));
      expect(el().querySelector('app-konto-anzeige')).toBeNull();
      expect(el().querySelector('#konto-loeschen')).not.toBeNull();
      // Unter dem Formular
      const karte = el().querySelector('mat-card')!;
      expect(karte.compareDocumentPosition(el().querySelector('#konto-loeschen')!) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    });

    for (const [fall, ziel] of [['ohne returnUrl', null], ['mit fremdem Ziel', '//example.com'], ['mit dieser Seite als Ziel', '/einwilligung']] as const) {
      it(`zeigt den Satz ${fall} nicht`, () => {
        starten(ziel);
        standLiefern(stand({ nutzungsbedingungen: NB_FEHLT }));
        expect(el().querySelector('[data-testid=letzter-schritt]')).toBeNull();
      });
    }

    it('zeigt den Satz nicht bei einem neuen Stand der Nutzungsbedingungen (früher schon zugestimmt)', () => {
      starten('/search');
      standLiefern(stand({ nutzungsbedingungen: { ...NB_FEHLT, stand: '2026-11-01', zugestimmt_am: '2026-11-02T10:00:00Z' } }));
      expect(el().querySelector('[data-testid=nb-haekchen]')).not.toBeNull();
      expect(el().querySelector('[data-testid=letzter-schritt]')).toBeNull();
    });

    it('zeigt den Satz nicht, wenn nur die Einwilligung fehlt (Nutzungsbedingungen schon zugestimmt)', () => {
      starten('/einladung');
      standLiefern(stand({ nutzungsbedingungen: { ...NB_FEHLT, zugestimmt: true, stand: '2026-11-19' } }));
      expect(el().querySelector('[data-testid=letzter-schritt]')).toBeNull();
      expect(el().textContent).toContain('Einwilligen und weiter');
    });

    it('lässt „Weiter“ am Handy über der unteren Leiste kleben (UX-Check 28.11.)', () => {
      starten('/einladung');
      standLiefern(stand({ nutzungsbedingungen: NB_FEHLT }));
      const knoepfe = el().querySelector('[data-testid=nb-knoepfe]')!;
      expect(knoepfe.classList).toContain('knoepfe-klebend');
      expect(knoepfe.contains(knopf('Weiter'))).toBeTrue();
    });

    it('ohne Haekchen der Nutzungsbedingungen: Fehlermeldung am Haekchen, Fokus dorthin, nichts gesendet', async () => {
      starten();
      standLiefern(stand({ nutzungsbedingungen: NB_FEHLT }));
      await anhaken('art9-haekchen');

      knopf('Weiter').click();
      fixture.detectChanges();

      const fehler = el().querySelector('[data-testid=nb-fehler]');
      expect(fehler?.getAttribute('role')).toBe('alert');
      expect(haekchen('nb-haekchen').getAttribute('aria-describedby')).toContain('nb-fehler');
      expect(document.activeElement).toBe(haekchen('nb-haekchen'));
      http.expectNone(NB_URL);
      http.expectNone({ method: 'POST', url: URL });

      await anhaken('nb-haekchen');
      expect(el().querySelector('[data-testid=nb-fehler]')).toBeNull();
    });

    it('nur Nutzungsbedingungen: stimmt zu, merkt "ohne Einwilligung" und geht weiter', async () => {
      starten();
      standLiefern(stand({ nutzungsbedingungen: NB_FEHLT }));
      await anhaken('nb-haekchen');

      knopf('Weiter').click();
      const nb = http.expectOne({ method: 'POST', url: NB_URL });
      expect(nb.request.body).toEqual({ stand: '2026-11-19' });
      nb.flush(null, { status: 204, statusText: 'No Content' });

      const ohne = http.expectOne({ method: 'POST', url: `${URL}/ohne` });
      expect(ohne.request.body).toEqual({ wortlaut: WORTLAUT.kennung });
      ohne.flush(null, { status: 204, statusText: 'No Content' });
      http.expectNone({ method: 'POST', url: URL });
      expect(router.navigateByUrl).toHaveBeenCalledWith('/einwerfen');
    });

    it('ohne Einwilligung weiter: eine Probe aus dem Probiermodus geht sofort (Jura 09.12.)', async () => {
      sessionStorage.setItem('gutgesagt-probe', JSON.stringify({ proben: [{ art: 'kommentar', titel: 'Titel', text: 'Ein Text hier' }], hinweis: false }));
      starten();
      standLiefern(stand({ nutzungsbedingungen: NB_FEHLT }));
      await anhaken('nb-haekchen');
      knopf('Weiter').click();
      http.expectOne({ method: 'POST', url: NB_URL }).flush(null, { status: 204, statusText: 'No Content' });
      http.expectOne({ method: 'POST', url: `${URL}/ohne` }).flush(null, { status: 204, statusText: 'No Content' });
      expect(sessionStorage.getItem('gutgesagt-probe')).toBeNull();
    });

    it('beide Haekchen: erst die Nutzungsbedingungen, dann die Einwilligung', async () => {
      starten();
      standLiefern(stand({ nutzungsbedingungen: NB_FEHLT }));
      await anhaken('nb-haekchen');
      await anhaken('art9-haekchen');

      knopf('Weiter').click();
      http.expectNone({ method: 'POST', url: URL });
      http.expectOne({ method: 'POST', url: NB_URL }).flush(null, { status: 204, statusText: 'No Content' });
      const einwilligung = http.expectOne({ method: 'POST', url: URL });
      expect(einwilligung.request.body).toEqual({ wortlaut: WORTLAUT.kennung });
      einwilligung.flush(null, { status: 204, statusText: 'No Content' });

      expect(router.navigateByUrl).toHaveBeenCalledWith('/einwerfen');
    });

    it('Nutzungsbedingungen gespeichert, Einwilligung 400: laedt neu, fragt nur noch die Einwilligung', async () => {
      starten();
      standLiefern(stand({ nutzungsbedingungen: NB_FEHLT }));
      await anhaken('nb-haekchen');
      await anhaken('art9-haekchen');

      knopf('Weiter').click();
      http.expectOne({ method: 'POST', url: NB_URL }).flush(null, { status: 204, statusText: 'No Content' });
      http.expectOne({ method: 'POST', url: URL }).flush({}, { status: 400, statusText: 'Bad Request' });
      standLiefern(stand({ nutzungsbedingungen: { ...NB_FEHLT, zugestimmt: true, stand: '2026-11-19' } }));

      expect(el().querySelector('[data-testid=wortlaut-geaendert]')).not.toBeNull();
      expect(el().querySelector('[data-testid=nb-haekchen]')).toBeNull();
      expect(knopf('Einwilligen und weiter')).toBeTruthy();
      expect(router.navigateByUrl).not.toHaveBeenCalled();
    });

    it('schon eingewilligt (Bestandskonto): nur das Haekchen der Nutzungsbedingungen', async () => {
      starten();
      standLiefern(
        stand({ eingewilligt: true, wortlaut: WORTLAUT.kennung, eingewilligt_am: '2026-11-05T09:00:00Z', nutzungsbedingungen: NB_FEHLT }),
      );

      expect(el().querySelector('[data-testid=art9-haekchen]')).toBeNull();
      expect(el().textContent).toContain('Deine Einwilligung zur Mitwirkung besteht weiter.');
      await anhaken('nb-haekchen');
      knopf('Weiter').click();
      http.expectOne({ method: 'POST', url: NB_URL }).flush(null, { status: 204, statusText: 'No Content' });

      http.expectNone({ method: 'POST', url: URL });
      expect(router.navigateByUrl).toHaveBeenCalledWith('/einwerfen');
    });

    it('wer beides hat, sieht nichts Neues: den Stand mit dem Datum der Zustimmung', async () => {
      starten();
      standLiefern(
        stand({
          eingewilligt: true,
          wortlaut: WORTLAUT.kennung,
          eingewilligt_am: '2026-11-05T09:00:00Z',
          nutzungsbedingungen: { ...NB_FEHLT, zugestimmt: true, stand: '2026-11-19', zugestimmt_am: '2026-11-20T09:00:00Z' },
        }),
      );

      expect(el().querySelector('[data-testid=nb-haekchen]')).toBeNull();
      expect(el().querySelector('[data-testid=nb-zugestimmt]')!.textContent).toContain('20.11.2026');
      expect(knopf('Einwilligung widerrufen')).toBeTruthy();
      // Auf der Einstellungsseite bleiben „Angemeldet als“ und „Konto löschen“
      expect(el().querySelector('app-konto-anzeige')).not.toBeNull();
      expect(el().querySelector('app-konto-loeschen')).not.toBeNull();
    });

    it('nach einer reinen Korrektur: Datum und Stand der eigenen Zustimmung, nicht der neue Stand (Jura 17.12.2026)', async () => {
      starten();
      standLiefern(
        stand({
          eingewilligt: true,
          wortlaut: WORTLAUT.kennung,
          eingewilligt_am: '2026-12-12T09:00:00Z',
          nutzungsbedingungen: {
            zugestimmt: true,
            stand: '2026-12-11',
            zugestimmt_am: '2026-12-12T09:00:00Z',
            aktueller_stand: { kennung: '2026-12-17', stand: '17. Dezember 2026' },
          },
        }),
      );

      const text = el().querySelector('[data-testid=nb-zugestimmt]')!.textContent!;
      expect(text).toContain('am 12.12.2026 zugestimmt');
      expect(text).toContain('Stand vom 11.12.2026');
      expect(el().textContent).not.toContain('17. Dezember 2026');
      expect(el().textContent).not.toContain('17.12.2026');
      expect(el().querySelector('[data-testid=nb-haekchen]')).toBeNull();
    });

    it('Stand der Nutzungsbedingungen gilt nicht mehr (400): laedt neu und sagt es', async () => {
      starten();
      standLiefern(stand({ nutzungsbedingungen: NB_FEHLT }));
      await anhaken('nb-haekchen');

      knopf('Weiter').click();
      http.expectOne({ method: 'POST', url: NB_URL }).flush({}, { status: 400, statusText: 'Bad Request' });
      standLiefern(stand({ nutzungsbedingungen: NB_FEHLT }));

      expect(el().querySelector('[data-testid=wortlaut-geaendert]')).not.toBeNull();
      await fixture.whenStable();
      fixture.detectChanges();
      expect(haekchen('nb-haekchen').checked).toBeFalse();
    });
  });

  describe('Frage', () => {
    it('zeigt den Wortlaut vom Backend am Haekchen, nicht angehakt', () => {
      starten();
      standLiefern(stand());

      const haekchen = el().querySelector('mat-checkbox input[type=checkbox]') as HTMLInputElement;
      expect(el().querySelector('mat-checkbox')?.textContent).toContain(WORTLAUT.text);
      expect(haekchen.checked).toBeFalse();
      expect(knopf('Einwilligen und weiter').disabled).toBeTrue();
    });

    // #620: ein Satz am Haekchen, der ganze Wortlaut aufklappbar darunter, Text unveraendert
    it('zeigt am Haekchen den ersten Satz und den ganzen Wortlaut aufklappbar darunter', () => {
      const lang = {
        kennung: '2026-11-05-b',
        text: 'Ich willige ausdrücklich ein (Art. 9 Abs. 2 lit. a DSGVO). Das betrifft Beiträge. Ich kann widerrufen.',
      };
      starten();
      standLiefern(stand({ aktueller_wortlaut: lang }));

      expect(el().querySelector('mat-checkbox')!.textContent!.trim()).toBe(
        'Ich willige ausdrücklich ein (Art. 9 Abs. 2 lit. a DSGVO).',
      );
      const aufklapp = el().querySelector('details.wortlaut-aufklapp') as HTMLDetailsElement;
      expect(aufklapp.open).toBeFalse();
      expect(aufklapp.querySelector('summary')!.textContent!.trim()).toBe('Ganzen Wortlaut lesen');
      expect(aufklapp.querySelector('.wortlaut-voll')!.textContent!.trim()).toBe(lang.text);
      const eingabe = el().querySelector('mat-checkbox input[type=checkbox]') as HTMLInputElement;
      expect(eingabe.getAttribute('aria-describedby')).toBe('einwilligung-wortlaut-voll');
    });

    // ErwG 42 DSGVO: Verantwortlicher und Datenschutzerklaerung direkt an der Frage
    it('nennt den Verantwortlichen und verlinkt die Datenschutzerklaerung', () => {
      starten();
      standLiefern(stand());

      const fussnote = el().querySelector('.fussnote')!;
      expect(fussnote.textContent).toContain('Verantwortlich ist NETZBEGRÜNUNG');
      expect(fussnote.querySelector('a')!.getAttribute('href')).toBe('/datenschutz');
    });

    it('zeigt einen Wortlaut aus einem Satz ganz am Haekchen, ohne Aufklapper', () => {
      starten();
      standLiefern(stand());

      expect(el().querySelector('details.wortlaut-aufklapp')).toBeNull();
    });

    it('ohne Haekchen geht nichts ans Backend', () => {
      starten();
      standLiefern(stand());

      fixture.componentInstance.einwilligen();

      http.expectNone({ method: 'POST', url: URL });
      expect(router.navigateByUrl).not.toHaveBeenCalled();
    });

    it('mit Haekchen schickt die Kennung des gezeigten Wortlauts und fuehrt zurueck', () => {
      starten('/einwerfen?von=fangkorb');
      standLiefern(stand());

      fixture.componentInstance.angehakt = true;
      fixture.detectChanges();
      knopf('Einwilligen und weiter').click();

      const anfrage = http.expectOne({ method: 'POST', url: URL });
      expect(anfrage.request.body).toEqual({ wortlaut: '2026-11-05' });
      anfrage.flush(null, { status: 204, statusText: 'No Content' });
      expect(router.navigateByUrl).toHaveBeenCalledWith('/einwerfen?von=fangkorb');
    });

    it('laedt bei einem veralteten Wortlaut (400) den aktuellen selbst und sagt es darueber', () => {
      starten();
      standLiefern(stand());
      fixture.componentInstance.angehakt = true;
      fixture.detectChanges();

      knopf('Einwilligen und weiter').click();
      http.expectOne({ method: 'POST', url: URL }).flush(null, { status: 400, statusText: 'Bad Request' });
      const neu = { kennung: '2026-11-13', text: 'Ich willige ausdrücklich ein, neu …' };
      standLiefern(stand({ aktueller_wortlaut: neu }));

      expect(el().querySelector('[data-testid="wortlaut-geaendert"]')?.textContent).toContain(
        'Der Text hat sich gerade geändert. Bitte lies ihn und stimm neu zu.',
      );
      expect(el().textContent).toContain(neu.text);
      expect(fixture.componentInstance.angehakt).toBeFalse();
      expect(el().textContent).not.toContain('Noch einmal');
      expect(router.navigateByUrl).not.toHaveBeenCalled();
    });

    it('ohne Einwilligung weiter speichert nichts', () => {
      starten('/einwerfen');
      standLiefern(stand());

      knopf('Ohne Einwilligung weiter').click();

      http.expectNone({ method: 'POST', url: URL });
      expect(router.navigateByUrl).toHaveBeenCalledWith('/einwerfen');
    });

    // UX-Review B2: wer bewusst ohne weitergeht, wird nicht bei jedem Start wieder hergefuehrt
    it('ohne Einwilligung weiter merkt sich die Entscheidung mit dem gezeigten Wortlaut', () => {
      starten('/einwerfen');
      standLiefern(stand());

      knopf('Ohne Einwilligung weiter').click();

      // Am Konto, nicht im Browser (Entscheidung Maintainer 13.11.2026)
      const anfrage = http.expectOne({ method: 'POST', url: `${URL}/ohne` });
      expect(anfrage.request.body).toEqual({ wortlaut: WORTLAUT.kennung });
      anfrage.flush(null, { status: 204, statusText: 'No Content' });
      expect(router.navigateByUrl).toHaveBeenCalledWith('/einwerfen');
    });

    it('ohne Einwilligung öffnet sich die Hilfe danach nicht wieder (Parameter hilfe fällt weg)', () => {
      starten('/result?searchQuery=x&hilfe=1');
      standLiefern(stand());

      knopf('Ohne Einwilligung weiter').click();

      expect(router.navigateByUrl).toHaveBeenCalledWith('/result?searchQuery=x');
    });

    it('mit Einwilligung bleibt der Parameter hilfe, die Hilfe öffnet sich danach', () => {
      starten('/search?hilfe=1');
      standLiefern(stand());

      fixture.componentInstance.angehakt = true;
      fixture.detectChanges();
      knopf('Einwilligen und weiter').click();
      http.expectOne({ method: 'POST', url: URL }).flush(null, { status: 204, statusText: 'No Content' });

      expect(router.navigateByUrl).toHaveBeenCalledWith('/search?hilfe=1');
    });

    it('fuehrt nur innerhalb der App zurueck', () => {
      starten('//fremd.example/');
      standLiefern(stand());

      knopf('Ohne Einwilligung weiter').click();

      expect(router.navigateByUrl).toHaveBeenCalledWith('/search');
    });
  });

  describe('Begrüßung nach der ersten Einwilligung (Schalter nach_und_nach)', () => {
    function einwilligen(returnUrl: string | null, teil: Partial<Art9EinwilligungStand> = {}): string {
      starten(returnUrl);
      standLiefern(stand(teil));
      fixture.componentInstance.angehakt = true;
      fixture.detectChanges();
      knopf('Einwilligen und weiter').click();
      http.expectOne({ method: 'POST', url: URL }).flush(null, { status: 204, statusText: 'No Content' });
      return (router.navigateByUrl as jasmine.Spy).calls.mostRecent().args[0] as string;
    }

    const anstehend = () => TestBed.inject(ErsteBegruessung).anstehend();

    for (const ziel of [null, '/', '/search']) {
      it(`bleibt ohne anderes Ziel (${ziel ?? 'keins'}) auf der Startseite und merkt die Begrüßung vor`, () => {
        nachUndNach = true;
        expect(einwilligen(ziel)).toBe(ziel ?? '/search');
        expect(anstehend()).toBeTrue();
      });
    }

    it('merkt die Begrüßung nur im Arbeitsspeicher', () => {
      nachUndNach = true;
      const geraet = () => JSON.stringify([{ ...localStorage }, { ...sessionStorage }, document.cookie, history.state]);
      const vorher = geraet();
      einwilligen(null);
      expect(geraet()).toBe(vorher);
    });

    it('ohne Schalter wie bisher zum Start, ohne Begrüßung', () => {
      expect(einwilligen(null)).toBe('/search');
      expect(anstehend()).toBeFalse();
    });

    for (const ziel of ['/einwerfen', '/einladung', '/search?hilfe=1', '/search#suchfeld', '/?hilfe=1', '/result?searchQuery=x']) {
      it(`behält das Ziel ${ziel}`, () => {
        nachUndNach = true;
        expect(einwilligen(ziel)).toBe(ziel);
        expect(anstehend()).toBeFalse();
      });
    }

    it('kennt die App schon (früher eingewilligt, neuer Wortlaut oder Widerruf): wie bisher', () => {
      nachUndNach = true;
      expect(einwilligen(null, { wortlaut: '2026-01-01' })).toBe('/search');
      expect(anstehend()).toBeFalse();
    });

    it('früher ohne Einwilligung weitergegangen, jetzt eingewilligt (Profilmenü): keine Begrüßung', () => {
      nachUndNach = true;
      expect(einwilligen(null, { ohne_wortlaut: WORTLAUT.kennung })).toBe('/search');
      expect(anstehend()).toBeFalse();
    });

    it('erste Einwilligung zusammen mit den Nutzungsbedingungen: auch mit Begrüßung', async () => {
      nachUndNach = true;
      starten(null);
      standLiefern(
        stand({
          nutzungsbedingungen: {
            zugestimmt: false,
            stand: null,
            zugestimmt_am: null,
            aktueller_stand: { kennung: '2026-11-19', stand: '19. November 2026' },
          },
        }),
      );
      // Template-driven: ngModel meldet sich erst nach einem Takt am Formular an.
      await fixture.whenStable();
      for (const testid of ['nb-haekchen', 'art9-haekchen']) {
        (el().querySelector(`[data-testid=${testid}] input[type=checkbox]`) as HTMLInputElement).click();
        fixture.detectChanges();
      }
      knopf('Weiter').click();
      http
        .expectOne({ method: 'POST', url: `${environment.baseUrl}/api/v1/nutzungsbedingungen` })
        .flush(null, { status: 204, statusText: 'No Content' });
      http.expectOne({ method: 'POST', url: URL }).flush(null, { status: 204, statusText: 'No Content' });

      expect(router.navigateByUrl).toHaveBeenCalledOnceWith('/search');
      expect(anstehend()).toBeTrue();
    });

    it('ohne Einwilligung weiter: keine Begrüßung', () => {
      nachUndNach = true;
      starten(null);
      standLiefern(stand());
      knopf('Ohne Einwilligung weiter').click();
      expect(router.navigateByUrl).toHaveBeenCalledWith('/search');
      expect(anstehend()).toBeFalse();
    });
  });

  describe('Stand und Widerruf', () => {
    it('zeigt Zeitpunkt und Wortlaut der Einwilligung', () => {
      starten(null);
      standLiefern(stand({ eingewilligt: true, wortlaut: '2026-11-05', eingewilligt_am: '2026-11-05T09:30:00Z' }));

      expect(el().textContent).toContain('05.11.2026');
      expect(el().querySelector('.wortlaut')?.textContent).toContain(WORTLAUT.text);
      expect(el().querySelector('mat-checkbox')).toBeNull();
    });

    it('zeigt das Datum eines Wortlauts mit Suffix in der Kennung (2026-11-05-b)', () => {
      starten(null);
      const zweiter = { kennung: '2026-11-05-b', text: 'Dazu gehören ein Punktestand, ein Level, Quests und Meilenstein-Abzeichen …' };
      standLiefern(
        stand({
          eingewilligt: true,
          wortlaut: '2026-11-05-b',
          eingewilligt_am: '2026-11-06T09:30:00Z',
          aktueller_wortlaut: zweiter,
        }),
      );

      expect(el().textContent).toContain('Wortlaut vom 05.11.2026');
      expect(el().querySelector('.wortlaut')?.textContent).toContain(zweiter.text);
    });

    it('sagt vor dem Widerruf, was mit Beiträgen, Einwürfen und Sätzen geschieht (Löschauftrag)', () => {
      starten(null);
      standLiefern(stand({ eingewilligt: true, wortlaut: '2026-11-05', eingewilligt_am: '2026-11-05T09:30:00Z' }));

      const text = el().textContent!.replace(/\s+/g, ' ');
      expect(text).toContain('Innerhalb von sieben Tagen zeigen deine Beiträge dann „ehemalige Person“');
      expect(text).toContain('deine Einwürfe werden gelöscht');
      expect(text).toContain('Dein Konto bleibt.');
      expect(text).toContain('Was du nach einer neuen Einwilligung beiträgst, bleibt davon unberührt.');
      expect(text).not.toContain('bleibt, bis du es löschst');
    });

    // UX-Review B3: Rueckfrage mit den Folgen, bevor etwas geloescht wird
    it('fragt vor dem Widerruf nach und nennt die Folgen', () => {
      starten(null);
      standLiefern(stand({ eingewilligt: true, wortlaut: '2026-11-05', eingewilligt_am: '2026-11-05T09:30:00Z' }));

      knopf('Einwilligung widerrufen').click();

      expect(dialog.open).toHaveBeenCalledTimes(1);
      const daten = dialog.open.calls.mostRecent().args[1]!.data as typeof WIDERRUF_FRAGE;
      expect(daten.ja).toBe('Widerrufen');
      expect(daten.nein).toBe('Abbrechen');
      expect(daten.text).toContain('Bewertungen werden sofort gelöscht');
      expect(daten.text).toContain('sieben Tagen');
      expect(daten.text).toContain('Danach zeigen wir dir deine Texte, und du wählst, was ganz gelöscht wird.');
      // Der Widerruf gilt sofort, die Wahl der Texte kommt danach
      expect(router.navigate).not.toHaveBeenCalled();
      http.expectOne({ method: 'DELETE', url: URL }).flush(null, { status: 204, statusText: 'No Content' });
      expect(router.navigate).toHaveBeenCalledWith(['/einwilligung/texte'], { queryParams: { anlass: 'widerruf' } });
      standLiefern(stand({ wortlaut: '2026-11-05', widerrufen_am: '2026-11-06T09:30:00Z' }));
    });

    it('oeffnet bei einem Doppelklick nur eine Rueckfrage', () => {
      starten(null);
      standLiefern(stand({ eingewilligt: true, wortlaut: '2026-11-05', eingewilligt_am: '2026-11-05T09:30:00Z' }));
      const offen = new Subject<boolean>();
      dialog.open.and.callFake((() => ({ afterClosed: () => offen.asObservable() })) as any);

      knopf('Einwilligung widerrufen').click();
      knopf('Einwilligung widerrufen').click();
      expect(dialog.open).toHaveBeenCalledTimes(1);

      offen.next(false);
      offen.complete();
      knopf('Einwilligung widerrufen').click();
      expect(dialog.open).toHaveBeenCalledTimes(2);
    });

    it('widerruft nach Abbrechen nicht', () => {
      starten(null);
      standLiefern(stand({ eingewilligt: true, wortlaut: '2026-11-05', eingewilligt_am: '2026-11-05T09:30:00Z' }));
      rueckfrage = false;

      knopf('Einwilligung widerrufen').click();
      fixture.detectChanges();

      http.expectNone({ method: 'DELETE', url: URL });
      expect(knopf('Einwilligung widerrufen').disabled).toBeFalse();
    });

    it('widerruft nicht, wenn die Rueckfrage ohne Antwort schliesst (Escape)', () => {
      starten(null);
      standLiefern(stand({ eingewilligt: true, wortlaut: '2026-11-05', eingewilligt_am: '2026-11-05T09:30:00Z' }));
      rueckfrage = undefined;

      knopf('Einwilligung widerrufen').click();

      http.expectNone({ method: 'DELETE', url: URL });
      expect(dialog.open).toHaveBeenCalledTimes(1);
    });

    it('widerrufen fragt danach erneut, ohne Haekchen', () => {
      starten(null);
      standLiefern(stand({ eingewilligt: true, wortlaut: '2026-11-05', eingewilligt_am: '2026-11-05T09:30:00Z' }));

      knopf('Einwilligung widerrufen').click();
      http.expectOne({ method: 'DELETE', url: URL }).flush(null, { status: 204, statusText: 'No Content' });
      standLiefern(stand({ wortlaut: '2026-11-05', widerrufen_am: '2026-11-06T09:30:00Z' }));

      expect(el().textContent).toContain('widerrufen');
      expect(fixture.componentInstance.angehakt).toBeFalse();
      expect(knopf('Einwilligen und weiter').disabled).toBeTrue();
    });

    it('zeigt einen frueheren Widerruf auch nach dem Neuladen', () => {
      starten(null);
      standLiefern(stand({ wortlaut: '2026-11-05', widerrufen_am: '2026-11-06T09:30:00Z' }));

      expect(el().querySelector('.hinweis')?.textContent).toContain('06.11.2026');
      expect(el().querySelector('mat-checkbox')).not.toBeNull();
    });

    it('zeigt beim ersten Mal keinen Hinweis auf einen Widerruf', () => {
      starten(null);
      standLiefern(stand());

      expect(el().querySelector('.hinweis')).toBeNull();
      expect(el().textContent).not.toContain('Frühere Einwilligung widerrufen');
    });

    it('zeigt Eingewilligten den eigenen Wortlaut, auch wenn inzwischen ein anderer gezeigt wird', () => {
      starten(null);
      standLiefern(
        stand({
          eingewilligt: true,
          wortlaut: '2026-11-01',
          wortlaut_text: 'Mein damaliger Text',
          eingewilligt_am: '2026-11-01T09:30:00Z',
        }),
      );

      expect(el().querySelector('blockquote.wortlaut')?.textContent?.trim()).toBe('Mein damaliger Text');
    });

    // Seit 2026-11-13 zaehlen nur GELTENDE_WORTLAUTE; eine fruehere Einwilligung fragt neu
    it('fragt neu, wer einem frueheren Wortlaut zugestimmt hat, und laesst ihn widerrufen', () => {
      starten(null);
      standLiefern(stand({ wortlaut: '2026-11-12', eingewilligt_am: '2026-11-12T09:30:00Z' }));

      expect(el().querySelector('mat-checkbox')).not.toBeNull();
      expect(el().querySelector('.hinweis')?.textContent).toContain('12.11.2026 einem früheren Wortlaut zugestimmt');

      knopf('Frühere Einwilligung widerrufen').click();
      fixture.detectChanges();
      // Waehrend des Widerrufs: weiter die Frage, gesperrt, nicht der Block fuer Eingewilligte
      expect(el().querySelector('mat-checkbox')).not.toBeNull();
      expect(el().textContent).not.toContain('Widerrufst du, kannst du nichts mehr beitragen');
      expect(knopf('Frühere Einwilligung widerrufen').disabled).toBeTrue();
      expect(knopf('Einwilligen und weiter').disabled).toBeTrue();
      http.expectOne({ method: 'DELETE', url: URL }).flush(null, { status: 204, statusText: 'No Content' });
      standLiefern(stand({ wortlaut: '2026-11-12', eingewilligt_am: '2026-11-12T09:30:00Z', widerrufen_am: '2026-11-13T09:30:00Z' }));

      expect(el().querySelector('.hinweis')?.textContent).toContain('13.11.2026 widerrufen');
      expect(el().textContent).not.toContain('Frühere Einwilligung widerrufen');
    });
  });

  it('holt den Stand neu, wenn der Tab wieder sichtbar wird (Widerruf in einem anderen Tab)', () => {
    starten(null);
    standLiefern(stand({ eingewilligt: true, wortlaut: '2026-11-05', eingewilligt_am: '2026-11-05T09:30:00Z' }));

    document.dispatchEvent(new Event('visibilitychange'));
    standLiefern(stand({ wortlaut: '2026-11-05', widerrufen_am: '2026-11-06T09:30:00Z' }));

    expect(el().querySelector('mat-checkbox')).not.toBeNull();
    expect(el().querySelector('.hinweis')?.textContent).toContain('06.11.2026');
  });

  it('laedt beim Zurueckkommen nicht neu, wenn das Haekchen schon gesetzt ist', () => {
    starten(null);
    standLiefern(stand());
    fixture.componentInstance.angehakt = true;

    document.dispatchEvent(new Event('visibilitychange'));

    http.expectNone({ method: 'GET', url: URL });
  });

  it('zeigt einen Fehler, wenn der Stand nicht kommt', () => {
    starten();
    http.expectOne({ method: 'GET', url: URL }).flush(null, { status: 500, statusText: 'Fehler' });
    fixture.detectChanges();

    expect(el().querySelector('[role=alert]')).not.toBeNull();
  });

  describe('Einwilligung im Moment des Gewinns (#788)', () => {
    it('ohne Schalter keine zweite Frage neben der Art.-9-Einwilligung, und der Besuch ist verbraucht', () => {
      starten();
      const budget = TestBed.inject(EinwilligungsBudgetService);
      spyOn(budget, 'gezeigt');
      standLiefern(stand());

      expect(el().querySelector('app-punkte-einwilligung')).toBeNull();
      expect(budget.gezeigt).toHaveBeenCalledWith('art9');
    });

    it('ohne Schalter bleibt das Häkchen in der Übersicht nach der Einwilligung', () => {
      starten();
      standLiefern(stand({ eingewilligt: true, wortlaut: WORTLAUT.kennung, eingewilligt_am: '2026-11-20T10:00:00Z' }));

      expect(el().querySelector('app-punkte-einwilligung')).not.toBeNull();
    });
  });

  // Update-Mail (Jura-Akte 09.12.2026): eigenes Häkchen, nur in der Übersicht.
  describe('Neuigkeiten per Mail', () => {
    function haekchen(): HTMLInputElement | null {
      return el().querySelector('[data-testid=update-mail-haekchen] input[type=checkbox]');
    }

    it('steht nach der Einwilligung in der Übersicht, getrennt und nicht vorbelegt', () => {
      starten(null);
      http.expectOne(UPDATE_MAIL_URL).flush(updateMail(true, false));
      standLiefern(stand({ eingewilligt: true, wortlaut: WORTLAUT.kennung, eingewilligt_am: '2026-11-20T10:00:00Z' }));

      expect(haekchen()).not.toBeNull();
      expect(haekchen()!.checked).toBeFalse();
    });

    it('steht nicht neben der ersten Frage', () => {
      starten();
      http.expectOne(UPDATE_MAIL_URL).flush(updateMail(true, false));
      standLiefern(stand());

      expect(haekchen()).toBeNull();
    });

    it('mit gespeichertem Ja immer, auch ohne Art.-9-Einwilligung, zum Abbestellen', () => {
      starten();
      http.expectOne(UPDATE_MAIL_URL).flush(updateMail(false, true));
      standLiefern(stand());

      expect(haekchen()!.checked).toBeTrue();
    });
  });

  // Sebastian 01.12.: „Wenn aktiviert, wandert der in die weiteren Einstellungen.“
  describe('Spielgefühl in den Datenschutz-Einstellungen', () => {
    it('steht als Stand mit Anker, sobald eine Stufe gewählt ist; ohne Wahl nicht', () => {
      starten(null);
      standLiefern(stand({ eingewilligt: true, wortlaut: WORTLAUT.kennung, eingewilligt_am: '2026-11-20T10:00:00Z' }));
      expect(el().querySelector('#spielgefuehl')).toBeNull();

      TestBed.inject(SpielgefuehlService).melden({
        stufe: 'fuer_mich',
        mit_anzeigename: null,
        ranglistenname: null,
        anzeigename: null,
        abzeichen_hinweis: null,
        aktueller_wortlaut: { stufen: [], namenswahl: {} } as any,
      });
      fixture.detectChanges();

      expect(el().querySelector('#spielgefuehl app-spielgefuehl')).not.toBeNull();
      // Eigene Karte ueber der Einwilligung, nicht mehr in ihr (Sebastian 01.12.)
      const spielgefuehl = el().querySelector('#spielgefuehl')!;
      const karte = el().querySelector('mat-card.einwilligung')!;
      expect(karte.contains(spielgefuehl)).toBeFalse();
      expect(spielgefuehl.compareDocumentPosition(karte) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    });

    it('in der Wartezeit bis zur neuen Antwort (neu_fragen) die Karte mit der wirksamen Stufe, nie „noch nicht gewählt“', () => {
      starten(null);
      standLiefern(stand({ eingewilligt: true, wortlaut: WORTLAUT.kennung, eingewilligt_am: '2026-11-20T10:00:00Z' }));
      TestBed.inject(SpielgefuehlService).melden({
        stufe: 'rangliste',
        neu_fragen: true,
        mit_anzeigename: false,
        ranglistenname: null,
        anzeigename: null,
        abzeichen_hinweis: null,
        aktueller_wortlaut: { stufen: [], namenswahl: {} } as any,
      });
      fixture.detectChanges();

      expect(el().querySelector('#spielgefuehl app-spielgefuehl')).not.toBeNull();
      expect(el().querySelector('[data-testid="spielgefuehl-offen"]')).toBeNull();
    });

    it('hat den Anker auch ohne gewählte Stufe, mit dem Weg zur Frage auf „Fortschritt“', () => {
      starten(null);
      standLiefern(stand({ eingewilligt: true, wortlaut: WORTLAUT.kennung, eingewilligt_am: '2026-11-20T10:00:00Z' }));
      TestBed.inject(SpielgefuehlService).melden({
        stufe: null,
        mit_anzeigename: null,
        ranglistenname: null,
        anzeigename: null,
        abzeichen_hinweis: null,
        aktueller_wortlaut: { stufen: [], namenswahl: {} } as any,
      });
      fixture.detectChanges();

      const anker = el().querySelector('#spielgefuehl')!;
      expect(anker.getAttribute('data-testid')).toBe('spielgefuehl-offen');
      expect(anker.querySelector('a')!.getAttribute('href')).toBe('/fortschritt');
      expect(el().querySelector('app-spielgefuehl')).toBeNull();
    });

    const NB_NEU = {
      zugestimmt: false,
      stand: null,
      zugestimmt_am: null,
      aktueller_stand: { kennung: '2026-11-19', stand: '19. November 2026' },
    };

    function ohneWahl(): void {
      TestBed.inject(SpielgefuehlService).melden({
        stufe: null,
        mit_anzeigename: null,
        ranglistenname: null,
        anzeigename: null,
        abzeichen_hinweis: null,
        aktueller_wortlaut: { stufen: [], namenswahl: {} } as any,
      });
      fixture.detectChanges();
    }

    // Rangliste-Befund 10.12.2026: Der Kasten ging neben dem Pflichtformular unter und lenkte ab
    it('zeigt den Kasten ohne Wahl nicht beim ersten Besuch (Nutzungsbedingungen zum ersten Mal)', () => {
      starten(null);
      standLiefern(stand({ nutzungsbedingungen: NB_NEU }));
      ohneWahl();

      expect(el().querySelector('[data-testid=spielgefuehl-offen]')).toBeNull();
      expect(el().querySelector('[data-testid=nb-haekchen]')).not.toBeNull();
    });

    it('zeigt den Kasten ab dem zweiten Besuch, auch wenn ein neuer Stand der Nutzungsbedingungen kommt', () => {
      starten(null);
      standLiefern(
        stand({ nutzungsbedingungen: { ...NB_NEU, stand: '2026-11-01', zugestimmt_am: '2026-11-02T10:00:00Z' } }),
      );
      ohneWahl();

      expect(el().querySelector('[data-testid=spielgefuehl-offen]')).not.toBeNull();
    });

    it('zeigt den Kasten nicht, solange der Stand lädt', () => {
      starten(null);
      ohneWahl();

      expect(el().querySelector('[data-testid=spielgefuehl-offen]')).toBeNull();
      standLiefern(stand({ eingewilligt: true, wortlaut: WORTLAUT.kennung, eingewilligt_am: '2026-11-20T10:00:00Z' }));
      expect(el().querySelector('[data-testid=spielgefuehl-offen]')).not.toBeNull();
    });
  });
});
