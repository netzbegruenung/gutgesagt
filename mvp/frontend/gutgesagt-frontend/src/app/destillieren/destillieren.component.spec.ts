import { ComponentFixture, TestBed, fakeAsync, tick } from '@angular/core/testing';
import { NoopAnimationsModule } from '@angular/platform-browser/animations';
import { ActivatedRoute, convertToParamMap, ParamMap, provideRouter, Router } from '@angular/router';
import { BehaviorSubject, of, Subject, throwError } from 'rxjs';

import { AUTOSAVE_VERZOEGERUNG_MS, DestillierenComponent, TYPEN } from './destillieren.component';
import { BeitragAnsehenService } from '../beitragsformular/beitrag-ansehen.service';
import { DestillierUebergabeService } from './destillier-uebergabe.service';
import { DESTILLIER_MOMENT_FRIST_MS, DESTILLIER_MOMENT_MS, DestillierMomentService } from './destillier-moment.service';
import { SatzResponse, Einwurf, EinwurfService, ThemenErgebnis } from '../services/einwurf.service';
import { AuthService, UserInfo } from '../auth/auth.service';
import { LoggingService } from '../services/logging.service';
import { FILTER_SCHLUESSEL, filterLaden } from '../fangkorb/fangkorb-filter';
import { NavigationService } from '../services/navigation.service';
import { CONSENT_HINWEIS_SATZ } from '../shared/consent-hinweis';
import { erwarteCc0Hinweis } from '../shared/cc0-hinweis/cc0-hinweis.testing';
import { Art9EinwilligungZustand } from '../services/art9-einwilligung-zustand';
import { entwurfHolen } from '../einwilligung/entwurf-vor-einwilligung';
import { ThemenService } from '../services/themen.service';
import { FunktionenService } from '../services/funktionen.service';
import { FormularStandService } from '../beitragsformular/reiter/formular-stand.service';
import { signal } from '@angular/core';
import { STARTSEITE_ERKLAERUNG, STARTSEITE_KNOPF, STARTSEITE_ZURUECK_KNOPF } from '../shared/satz-feed-texte';

const KLIMA = { schluessel: 'klima', name: 'Klima', motiv: 'themen/klima.svg' };
const VERKEHR = { schluessel: 'verkehr', name: 'Verkehr', motiv: 'themen/verkehr.svg' };

function einwurf(overrides: Partial<Einwurf> = {}): Einwurf {
  return {
    id: 'id-1',
    content: 'Guter Thread',
    url: 'https://example.org/post',
    image_url: null,
    // Wie der Server ihn Nicht-Admins liefert: ohne Kennung, mit Kennzeichen (#385).
    submitted_by: null,
    ist_eigener_einwurf: true,
    source_channel: 'share',
    status: 'open',
    created_at: '2026-09-13T12:00:00Z',
    own_draft: null,
    ...overrides,
  };
}

describe('DestillierenComponent', () => {
  let fixture: ComponentFixture<DestillierenComponent>;
  let component: DestillierenComponent;
  let einwurfService: jasmine.SpyObj<EinwurfService>;
  let uebergabe: jasmine.SpyObj<DestillierUebergabeService>;
  let nutzer: UserInfo;
  let navigation: jasmine.SpyObj<NavigationService>;
  let beitragAnsehen: jasmine.SpyObj<BeitragAnsehenService>;
  let router: Router;
  let params: BehaviorSubject<ParamMap>;
  let queryParams: ParamMap;

  async function erstellen(id: string | null, geladen: Einwurf = einwurf(), vorher?: () => void) {
    params = new BehaviorSubject(convertToParamMap(id ? { id } : {}));
    beitragAnsehen = jasmine.createSpyObj('BeitragAnsehenService', ['oeffnen', 'kannAnsehen']);
    beitragAnsehen.kannAnsehen.and.returnValue(true);
    navigation = jasmine.createSpyObj('NavigationService', [
      'goBack',
      'registerBeforeBack',
      'unregisterBeforeBack',
    ]);
    einwurfService.einwurfLaden.and.returnValue(of(geladen));

    await TestBed.configureTestingModule({
      imports: [DestillierenComponent, NoopAnimationsModule],
      providers: [
        provideRouter([]),
        {
          provide: ActivatedRoute,
          useValue: {
            paramMap: params.asObservable(),
            get snapshot() {
              return { queryParamMap: queryParams };
            },
          },
        },
        { provide: EinwurfService, useValue: einwurfService },
        { provide: DestillierUebergabeService, useValue: uebergabe },
        { provide: NavigationService, useValue: navigation },
        { provide: BeitragAnsehenService, useValue: beitragAnsehen },
        { provide: ThemenService, useValue: { liste: () => of([KLIMA, VERKEHR]) } },
        {
          provide: AuthService,
          useValue: {
            getCurrentUserId: () => nutzer.userId,
            getUserInfo: () => nutzer,
            userInfo$: of(nutzer),
            fetchUserInfo: () => of(nutzer),
          },
        },
        {
          provide: LoggingService,
          useValue: jasmine.createSpyObj('LoggingService', ['debug', 'error', 'warn']),
        },
      ],
    }).compileComponents();

    router = TestBed.inject(Router);
    spyOn(router, 'navigate').and.resolveTo(true);
    vorher?.();
    fixture = TestBed.createComponent(DestillierenComponent);
    component = fixture.componentInstance;
    fixture.detectChanges();
  }

  function text(): string {
    return fixture.nativeElement.textContent;
  }

  function knopf(klasse: string): HTMLButtonElement | null {
    return fixture.nativeElement.querySelector(`button.${klasse}`);
  }

  beforeEach(() => {
    // Tab und Chip liegen im sessionStorage - sonst traegt ein Test den Stand des
    // vorigen weiter.
    sessionStorage.removeItem(FILTER_SCHLUESSEL);
    nutzer = { isAuthenticated: true, userId: 'alice', userName: null, claims: null };
    queryParams = convertToParamMap({});
    einwurfService = jasmine.createSpyObj('EinwurfService', [
      'einwurfLaden',
      'satzSpeichern',
      'satzSpeichernKeepalive',
      'updateStatus',
      'naechsterOffenerEinwurf',
      'zurueckstellen',
      'rundeBeginnen',
      'fangkorbLaden',
      'naechsterZumAusformulieren',
      'themenSetzen',
      'themenAendern',
      'startseiteFreigeben',
      'startseiteZuruecknehmen',
    ]);
    einwurfService.themenAendern.and.callFake((id: string, schluessel: string[], fertig: (e: ThemenErgebnis) => void) =>
      einwurfService.themenSetzen(id, schluessel).subscribe({
        next: (e) => fertig({ offen: 0, themen: e.themen ?? [], fehler: null }),
        error: (fehler) => fertig({ offen: 0, themen: null, fehler }),
      }),
    );
    einwurfService.fangkorbLaden.and.returnValue(of({ results: [], results_count: 0, total_records_count: 0 }));
    einwurfService.satzSpeichern.and.callFake((id: string, sentence: string) =>
      of({ raw_input_id: id, sentence, updated_at: null }),
    );
    einwurfService.updateStatus.and.returnValue(of(einwurf({ status: 'discarded' })));
    uebergabe = jasmine.createSpyObj('DestillierUebergabeService', ['zumNaechsten', 'zumNaechstenAusformulieren']);
  });

  afterEach(() => sessionStorage.removeItem(FILTER_SCHLUESSEL));

  describe('Satz', () => {
    it('laedt den Einwurf und uebernimmt den eigenen Satz', async () => {
      await erstellen('id-1', einwurf({ own_draft: 'Mein Satz' }));

      expect(einwurfService.einwurfLaden).toHaveBeenCalledWith('id-1');
      expect(component.satz.value).toBe('Mein Satz');
      expect(text()).toContain('Was ist der Punkt? Ein Satz.');
      expect(text()).toContain('9 / 120');
      // Die Adresse steht im Kopfband, dort gekuerzt ohne Schema.
      expect(text()).toContain('example.org');
    });

    it('stellt die Frage als Beschriftung über das Feld und erklärt sie hinter dem Info-Symbol (15.12.2026)', async () => {
      await erstellen('id-1');
      const feld: HTMLTextAreaElement = fixture.nativeElement.querySelector('#satz');
      expect(Array.from(feld.labels!).map((l) => l.textContent!.trim())).toEqual(['Was ist der Punkt? Ein Satz.']);

      const symbol: HTMLButtonElement = fixture.nativeElement.querySelector('.erklaerung-umschalter');
      expect(symbol.getAttribute('aria-label')).toBe('Was schreibe ich hier?');
      expect(symbol.getAttribute('aria-expanded')).toBe('false');
      expect(symbol.closest('label')).toBeNull();
      symbol.click();
      fixture.detectChanges();
      expect(symbol.getAttribute('aria-expanded')).toBe('true');
      const erklaerung = fixture.nativeElement.querySelector('#' + symbol.getAttribute('aria-controls')).textContent;
      expect(erklaerung).toContain('„Wärmepumpe lohnt sich auch im Altbau“');
      expect(erklaerung).toContain('Titel der Antwort');
    });

    it('zeigt über den Knöpfen den CC0-Hinweis mit dem Wortlaut fürs Speichern beim Tippen und beiden Links (#415)', async () => {
      await erstellen('id-1');

      const hinweis = erwarteCc0Hinweis(fixture.nativeElement.querySelector('section.satz'), CONSENT_HINWEIS_SATZ);
      expect(hinweis.nextElementSibling!.classList).toContain('knoepfe');
    });

    it('sperrt Weiter ohne Satz und gibt es mit Satz frei', async () => {
      // Ohne Hinweis gibt es keinen Vorschlag: Das Feld ist leer.
      await erstellen('id-1', einwurf({ content: null }));

      expect(knopf('weiter')!.disabled).toBeTrue();

      component.satz.setValue('Waermepumpe lohnt sich auch im Altbau');
      fixture.detectChanges();
      expect(knopf('weiter')!.disabled).toBeFalse();
    });

    it('sperrt Weiter ueber 120 Zeichen', async () => {
      await erstellen('id-1');

      component.satz.setValue('a'.repeat(121));
      fixture.detectChanges();

      expect(component.kannWeiter).toBeFalse();
      const feld: HTMLTextAreaElement = fixture.nativeElement.querySelector('textarea#satz');
      expect(feld.getAttribute('maxlength')).toBe('120');
    });

    it('speichert verzoegert beim Tippen', fakeAsync(() => {
      erstellen('id-1');
      tick();

      component.satz.setValue('Erster Satz');
      tick(AUTOSAVE_VERZOEGERUNG_MS - 1);
      expect(einwurfService.satzSpeichern).not.toHaveBeenCalled();

      tick(1);
      expect(einwurfService.satzSpeichern).toHaveBeenCalledOnceWith('id-1', 'Erster Satz');
      fixture.destroy();
    }));

    // Re-Review zu #670: ohne Einwilligung kein Autosave, und ein 403 im Hintergrund holt
    // weder den Hinweiskasten noch nimmt es der Person den Fokus aus dem Feld
    it('schickt ohne Einwilligung keinen Autosave und kein Speichern beim Verlassen', async () => {
      await erstellen('id-1');
      TestBed.inject(Art9EinwilligungZustand).setzen('fehlt');
      component.satz.setValue('Mein Satz', { emitEvent: false });

      component.onBlur();
      fixture.destroy();

      expect(einwurfService.satzSpeichern).not.toHaveBeenCalled();
      expect(einwurfService.satzSpeichernKeepalive).not.toHaveBeenCalled();
    });

    it('laesst Pfeil und Haus ohne Einwilligung sofort durch und legt den Satz in den Entwurf', async () => {
      await erstellen('id-1');
      const zustand = TestBed.inject(Art9EinwilligungZustand);
      zustand.setzen('fehlt');
      zustand.kennung = 'kim';
      component.satz.setValue('Mein Satz', { emitEvent: false });
      const vorZurueck = navigation.registerBeforeBack.calls.mostRecent().args[0] as () => Promise<void>;

      await vorZurueck();

      expect(einwurfService.satzSpeichern).not.toHaveBeenCalled();
      expect(entwurfHolen(TestBed.inject(Router).url, 'kim')).toBe('Mein Satz');
    });

    it('laesst den Fokus im Feld, wenn ein Autosave mit 403 scheitert', fakeAsync(() => {
      einwurfService.satzSpeichern.and.returnValue(
        throwError(() => ({ status: 403, error: { detail: 'art9_einwilligung_fehlt' } })),
      );
      erstellen('id-1');
      tick();
      fixture.detectChanges();
      const gezeigt = spyOn(TestBed.inject(Art9EinwilligungZustand), 'hinweisZeigen');
      const feld = (fixture.nativeElement as HTMLElement).querySelector<HTMLElement>('#satz')!;
      feld.focus();

      component.satz.setValue('Erster Satz');
      tick(AUTOSAVE_VERZOEGERUNG_MS);
      tick();

      expect(einwurfService.satzSpeichern).toHaveBeenCalled();
      expect(gezeigt).not.toHaveBeenCalled();
      expect(document.activeElement).toBe(feld);
      expect(component.fehler).toBeNull();
      fixture.destroy();
    }));

    it('speichert beim Verlassen des Felds, aber nicht doppelt', async () => {
      await erstellen('id-1');
      component.satz.setValue('Mein Satz', { emitEvent: false });

      component.onBlur();
      component.onBlur();

      expect(einwurfService.satzSpeichern).toHaveBeenCalledOnceWith('id-1', 'Mein Satz');
    });

    it('sichert beim Wegwechseln der App per keepalive', async () => {
      await erstellen('id-1');
      component.satz.setValue('Mein Satz', { emitEvent: false });
      spyOnProperty(document, 'visibilityState', 'get').and.returnValue('hidden');

      document.dispatchEvent(new Event('visibilitychange'));

      expect(einwurfService.satzSpeichernKeepalive).toHaveBeenCalledOnceWith('id-1', 'Mein Satz');
    });

    it('sichert beim Wegwechseln nichts, was schon gespeichert ist', async () => {
      await erstellen('id-1', einwurf({ own_draft: 'Mein Satz' }));
      spyOnProperty(document, 'visibilityState', 'get').and.returnValue('hidden');

      document.dispatchEvent(new Event('visibilitychange'));

      expect(einwurfService.satzSpeichernKeepalive).not.toHaveBeenCalled();
    });
  });

  describe('Vorbelegen (Entscheidung 28.11.2026)', () => {
    const HINWEIS = 'Wärmepumpe lohnt sich auch im Altbau';

    function vorschlagZeile(): HTMLElement | null {
      return fixture.nativeElement.querySelector('app-vorschlag-hinweis');
    }

    it('belegt das Feld ohne eigenen Satz mit dem Hinweis vor und markiert ihn als Vorschlag', async () => {
      await erstellen('id-1', einwurf({ content: `${HINWEIS} https://example.org/post` }));

      expect(component.satz.value).toBe(HINWEIS);
      expect(vorschlagZeile()!.textContent).toContain('Vorschlag aus dem Hinweis – passe ihn an.');
      const feld: HTMLTextAreaElement = fixture.nativeElement.querySelector('textarea#satz');
      expect(feld.getAttribute('aria-describedby')).toContain('satz-vorschlag');
      expect(text()).not.toContain('Satz wird gemerkt.');
      expect(knopf('weiter')!.disabled).toBeFalse();
    });

    it('nimmt den eigenen Satz statt des Hinweises', async () => {
      await erstellen('id-1', einwurf({ content: HINWEIS, own_draft: 'Mein Satz' }));

      expect(component.satz.value).toBe('Mein Satz');
      expect(vorschlagZeile()).toBeNull();
    });

    it('speichert den unveraenderten Vorschlag nie im Hintergrund', fakeAsync(() => {
      erstellen('id-1', einwurf({ content: HINWEIS }));
      tick();
      spyOnProperty(document, 'visibilityState', 'get').and.returnValue('hidden');

      component.onBlur();
      document.dispatchEvent(new Event('visibilitychange'));
      tick(AUTOSAVE_VERZOEGERUNG_MS);
      fixture.destroy();

      expect(einwurfService.satzSpeichern).not.toHaveBeenCalled();
      expect(einwurfService.satzSpeichernKeepalive).not.toHaveBeenCalled();
    }));

    it('ueberspringt mit „Nächstes Fundstück“, ohne den Vorschlag als Satz zu speichern', async () => {
      await erstellen('id-1', einwurf({ content: HINWEIS }));

      knopf('naechster-einwurf')!.click();

      expect(einwurfService.satzSpeichern).not.toHaveBeenCalled();
      expect(uebergabe.zumNaechsten).toHaveBeenCalledOnceWith('id-1', 'destillieren');
    });

    it('legt den Vorschlag ohne Einwilligung nicht in den Entwurf', async () => {
      await erstellen('id-1', einwurf({ content: HINWEIS }));
      const zustand = TestBed.inject(Art9EinwilligungZustand);
      zustand.setzen('fehlt');
      zustand.kennung = 'kim';
      const vorZurueck = navigation.registerBeforeBack.calls.mostRecent().args[0] as () => Promise<void>;

      await vorZurueck();

      expect(entwurfHolen(TestBed.inject(Router).url, 'kim')).toBeFalsy();
    });

    it('speichert den Vorschlag erst, wenn die Person mit ihm ausformuliert', async () => {
      await erstellen('id-1', einwurf({ content: HINWEIS }));

      knopf('weiter')!.click();
      fixture.detectChanges();

      expect(einwurfService.satzSpeichern).toHaveBeenCalledOnceWith('id-1', HINWEIS);
      expect(component.schritt).toBe('typwahl');
    });

    it('bleibt Vorschlag, wenn das Speichern beim Ausformulieren scheitert', async () => {
      einwurfService.satzSpeichern.and.returnValue(throwError(() => ({ status: 500 })));
      await erstellen('id-1', einwurf({ content: HINWEIS }));

      knopf('weiter')!.click();
      fixture.detectChanges();
      einwurfService.satzSpeichern.calls.reset();
      component.onBlur();

      expect(component.zeigtVorschlag).toBeTrue();
      expect(component.schritt).toBe('satz');
      expect(einwurfService.satzSpeichern).not.toHaveBeenCalled();
    });

    it('springt mit ?schritt=typwahl ohne eigenen Satz nicht mit dem Vorschlag in die Typwahl', async () => {
      queryParams = convertToParamMap({ schritt: 'typwahl' });
      await erstellen('id-1', einwurf({ content: HINWEIS }));

      expect(component.schritt).toBe('satz');
      expect(component.zeigtVorschlag).toBeTrue();
    });

    it('wird mit der ersten Aenderung zum eigenen Satz und wie jeder gespeichert', fakeAsync(() => {
      erstellen('id-1', einwurf({ content: HINWEIS }));
      tick();

      component.satz.setValue(`${HINWEIS}, sagt die Verbraucherzentrale`);
      fixture.detectChanges();
      tick(AUTOSAVE_VERZOEGERUNG_MS);

      expect(vorschlagZeile()).toBeNull();
      expect(einwurfService.satzSpeichern).toHaveBeenCalledOnceWith('id-1', `${HINWEIS}, sagt die Verbraucherzentrale`);
      fixture.destroy();
    }));

    it('leert mit „Leeren“ das Feld und setzt den Fokus hinein', async () => {
      await erstellen('id-1', einwurf({ content: HINWEIS }));
      const feld: HTMLTextAreaElement = fixture.nativeElement.querySelector('textarea#satz');

      vorschlagZeile()!.querySelector<HTMLButtonElement>('button.vorschlag-leeren')!.click();
      fixture.detectChanges();

      expect(component.satz.value).toBe('');
      expect(vorschlagZeile()).toBeNull();
      expect(document.activeElement).toBe(feld);
      expect(knopf('weiter')!.disabled).toBeTrue();
    });

    it('speichert beim Ausformulieren mit fremdem Satz den Vorschlag nicht als eigenen', async () => {
      const fremd = {
        id: 's-1',
        user_id: null,
        user_name: 'Bob K.',
        ist_eigener_satz: false,
        sentence: 'Satz von Bob',
        updated_at: '2026-09-13T12:00:00Z',
      };
      await erstellen('id-1', einwurf({ content: HINWEIS, status: 'in_progress', drafts: [fremd] }));

      component.mitSatzAusformulieren(fremd);

      expect(einwurfService.satzSpeichern).not.toHaveBeenCalled();
      expect(component.gewaehlterSatz).toBe(fremd);
    });
  });

  describe('Knoepfe', () => {
    it('zeigt Verwerfen nur beim eigenen Einwurf', async () => {
      await erstellen('id-1', einwurf({ ist_eigener_einwurf: false }));

      expect(knopf('verwerfen')).toBeNull();
      // Destillieren als Serie: weiter mit dem naechsten, ohne Umweg ueber den Fangkorb
      expect(knopf('spaeter')!.textContent!.trim()).toBe('Nächstes Fundstück');
    });

    it('zeigt Admins Verwerfen auch beim fremden Einwurf', async () => {
      nutzer = { ...nutzer, userId: 'admin', isAdmin: true };
      await erstellen('id-1', einwurf({ ist_eigener_einwurf: false }));

      knopf('verwerfen')!.click();

      expect(einwurfService.updateStatus).toHaveBeenCalledWith('id-1', 'discarded');
      expect(uebergabe.zumNaechsten).toHaveBeenCalledWith('id-1', 'destillieren');
    });

    it('zeigt Verwerfen bei Ausformuliertem und Verworfenem niemandem', async () => {
      nutzer = { ...nutzer, isAdmin: true };
      await erstellen('id-1', einwurf({ status: 'processed' }));
      expect(knopf('verwerfen')).toBeNull();

      TestBed.resetTestingModule();
      await erstellen('id-1', einwurf({ status: 'discarded' }));
      expect(knopf('verwerfen')).toBeNull();
    });

    it('zeigt Mitwirkenden ohne Adminrechte bei fremdem Einwurf kein Verwerfen', async () => {
      nutzer = { ...nutzer, isAdmin: false };
      await erstellen('id-1', einwurf({ ist_eigener_einwurf: false, status: 'in_progress' }));

      expect(knopf('verwerfen')).toBeNull();
    });

    it('verwirft den eigenen Einwurf und oeffnet den naechsten', async () => {
      await erstellen('id-1');

      knopf('verwerfen')!.click();

      expect(einwurfService.updateStatus).toHaveBeenCalledWith('id-1', 'discarded');
      // Verworfenes ohne Satz liegt unter "Destillieren" hinter einem Chip - und der
      // wird eingeschaltet, sonst waere der Einwurf nach dem Verwerfen scheinbar
      // spurlos weg.
      expect(uebergabe.zumNaechsten).toHaveBeenCalledWith('id-1', 'destillieren');
      expect(filterLaden().verworfenSichtbar).toBeTrue();
    });

    it('nennt nach dem Verwerfen mit gespeichertem Satz den Tab "Ausformulieren"', async () => {
      await erstellen('id-1', einwurf({ status: 'in_progress', own_draft: 'Waermepumpe lohnt sich' }));

      knopf('verwerfen')!.click();

      expect(uebergabe.zumNaechsten).toHaveBeenCalledWith('id-1', 'ausformulieren');
      expect(filterLaden().verworfenSichtbar).toBeTrue();
    });

    it('nennt bei einer Ablehnung, wer verwerfen darf', async () => {
      await erstellen('id-1');
      einwurfService.updateStatus.and.returnValue(throwError(() => ({ status: 403 })));

      knopf('verwerfen')!.click();

      expect(component.fehler).toBe('Verwerfen können nur die Person, die es abgelegt hat, und Admins.');
      expect(component.arbeitet).toBeFalse();
      expect(uebergabe.zumNaechsten).not.toHaveBeenCalled();
    });

    it('speichert bei Spaeter den Satz und oeffnet den naechsten', async () => {
      await erstellen('id-1');
      component.satz.setValue('Noch nicht ganz', { emitEvent: false });

      knopf('spaeter')!.click();

      expect(einwurfService.satzSpeichern).toHaveBeenCalledWith('id-1', 'Noch nicht ganz');
      // Zurueckgestellt heisst: Satz steht, Beitrag fehlt - Tab "Ausformulieren".
      expect(uebergabe.zumNaechsten).toHaveBeenCalledWith('id-1', 'ausformulieren');
      expect(einwurfService.zurueckstellen).toHaveBeenCalledWith('id-1');
    });

    it('stellt bei Spaeter ohne Satz zurueck und nennt den Tab "Destillieren"', async () => {
      await erstellen('id-1');

      knopf('spaeter')!.click();

      expect(einwurfService.satzSpeichern).not.toHaveBeenCalled();
      expect(einwurfService.zurueckstellen).toHaveBeenCalledWith('id-1');
      expect(uebergabe.zumNaechsten).toHaveBeenCalledWith('id-1', 'destillieren');
    });

    it('nennt bei Spaeter ohne eigenen, aber mit fremdem Satz den Tab "Ausformulieren"', async () => {
      await erstellen(
        'id-1',
        einwurf({
          status: 'in_progress',
          drafts: [
            {
              id: 's-1',
              user_id: null,
              ist_eigener_satz: false,
              sentence: 'Satz von Bob',
              updated_at: '2026-09-13T12:00:00Z',
            },
          ],
        }),
      );

      knopf('spaeter')!.click();

      expect(uebergabe.zumNaechsten).toHaveBeenCalledWith('id-1', 'ausformulieren');
    });

    // UX-Review B4: ohne Einwilligung kein "versuche es erneut", der Hinweiskasten sagt es
    it('zeigt bei fehlender Einwilligung (403) keine Fehlermeldung', async () => {
      await erstellen('id-1');
      einwurfService.satzSpeichern.and.returnValue(throwError(() => ({ status: 403, error: { detail: 'art9_einwilligung_fehlt' } })));
      component.satz.setValue('Noch nicht ganz', { emitEvent: false });

      knopf('spaeter')!.click();

      expect(component.fehler).toBeNull();
      expect(component.satz.value).toBe('Noch nicht ganz');
    });

    it('stellt bei gescheitertem Speichern nichts zurueck', async () => {
      await erstellen('id-1');
      einwurfService.satzSpeichern.and.returnValue(throwError(() => ({ status: 500 })));
      component.satz.setValue('Noch nicht ganz', { emitEvent: false });

      knopf('spaeter')!.click();

      expect(einwurfService.zurueckstellen).not.toHaveBeenCalled();
      expect(uebergabe.zumNaechsten).not.toHaveBeenCalled();
    });

    it('fuehrt mit Weiter zur Typwahl, Kommentar ist vorausgewaehlt', async () => {
      await erstellen('id-1');
      component.satz.setValue('Waermepumpe lohnt sich auch im Altbau', { emitEvent: false });
      fixture.detectChanges();

      knopf('weiter')!.click();
      fixture.detectChanges();

      expect(einwurfService.satzSpeichern).toHaveBeenCalledWith(
        'id-1',
        'Waermepumpe lohnt sich auch im Altbau',
      );
      expect(component.schritt).toBe('typwahl');
      expect(component.typ).toBe('commentary');
      expect(text()).toContain('Antwort');
      expect(text()).toContain('Hintergrundinfo');
      expect(text()).not.toContain('Bild');
    });

    it('oeffnet das Formular nur mit der ID in der Adresse', async () => {
      await erstellen('id-1');
      component.schritt = 'typwahl';

      component.formularOeffnen();
      expect(router.navigate).toHaveBeenCalledWith(['/workflow/add-commentary'], {
        queryParams: { einwurf: 'id-1' },
      });

      component.typ = 'generictext';
      component.formularOeffnen();
      expect(router.navigate).toHaveBeenCalledWith(['/workflow/add-generictext'], {
        queryParams: { einwurf: 'id-1' },
      });

      component.typ = 'post';
      component.formularOeffnen();
      expect(router.navigate).toHaveBeenCalledWith(['/workflow/add-post'], {
        queryParams: { einwurf: 'id-1' },
      });
    });
  });

  describe('Warteschlange', () => {
    it('oeffnet ohne ID den naechsten offenen Einwurf', async () => {
      queryParams = convertToParamMap({ nach: 'id-vorher' });
      einwurfService.naechsterOffenerEinwurf.and.returnValue(of(einwurf({ id: 'id-9' })));

      await erstellen(null);

      expect(einwurfService.naechsterOffenerEinwurf).toHaveBeenCalledWith('id-vorher');
      expect(router.navigate).toHaveBeenCalledWith(['/destillieren', 'id-9'], {
        replaceUrl: true,
      });
      // Mitten im Ablauf bleibt Zurueckgestelltes zurueckgestellt.
      expect(einwurfService.rundeBeginnen).not.toHaveBeenCalled();
    });

    it('beginnt ohne "nach" eine neue Runde, bevor es sucht', async () => {
      einwurfService.naechsterOffenerEinwurf.and.returnValue(of(einwurf({ id: 'id-9' })));

      await erstellen(null);

      expect(einwurfService.rundeBeginnen).toHaveBeenCalledBefore(einwurfService.naechsterOffenerEinwurf);
    });

    it('beginnt am Ende des Ablaufs eine neue Runde', async () => {
      queryParams = convertToParamMap({ nach: 'id-vorher', tab: 'destillieren' });
      einwurfService.naechsterOffenerEinwurf.and.returnValue(of(null));

      await erstellen(null);

      expect(einwurfService.rundeBeginnen).toHaveBeenCalled();
      expect(filterLaden().tab).toBe('destillieren');
      expect(router.navigate).toHaveBeenCalledWith(['/fangkorb'], { replaceUrl: true });
    });

    it('sagt den leeren Zustand und dass auch beim Ausformulieren nichts wartet', async () => {
      einwurfService.naechsterOffenerEinwurf.and.returnValue(of(null));

      await erstellen(null);
      fixture.detectChanges();

      expect(text()).toContain('Hier wartet gerade nichts. Bei „Antwort“ wartet auch nichts.');
      const link: HTMLAnchorElement = fixture.nativeElement.querySelector('a[href="/fangkorb"]');
      expect(link).toBeTruthy();
      expect(knopf('zum-ausformulieren')).toBeNull();
    });

    describe('Serie beim Ausformulieren (Entscheidung 13.11.2026)', () => {
      beforeEach(() => {
        queryParams = convertToParamMap({ nach: 'id-vorher', reihe: 'ausformulieren' });
      });

      it('oeffnet den naechsten Einwurf zum Ausformulieren gleich in der Typwahl', async () => {
        einwurfService.naechsterZumAusformulieren.and.returnValue(of(einwurf({ id: 'id-2', own_draft: 'Satz' })));

        await erstellen(null);

        expect(einwurfService.naechsterZumAusformulieren).toHaveBeenCalledWith('id-vorher');
        expect(einwurfService.naechsterOffenerEinwurf).not.toHaveBeenCalled();
        expect(router.navigate).toHaveBeenCalledWith(['/destillieren', 'id-2'], {
          queryParams: { schritt: 'typwahl', reihe: 'ausformulieren' },
          replaceUrl: true,
        });
      });

      it('sagt den leeren Zustand und zeigt auf das Destillieren, wenn keiner mehr wartet', async () => {
        einwurfService.naechsterZumAusformulieren.and.returnValue(of(null));
        einwurfService.fangkorbLaden.and.returnValue(
          of({ results: [einwurf({ id: 'roh' })], results_count: 1, total_records_count: 1 }),
        );

        await erstellen(null);
        fixture.detectChanges();

        expect(text()).toContain('Hier wartet gerade nichts. Bei „In einem Satz“ wartet 1 Fundstück.');
        knopf('zum-destillieren')!.click();
        expect(router.navigate).toHaveBeenCalledWith(['/fangkorb']);
        expect(JSON.parse(sessionStorage.getItem(FILTER_SCHLUESSEL)!).tab).toBe('destillieren');
      });

      it('bleibt nach dem Verwerfen in der Serie', async () => {
        queryParams = convertToParamMap({ reihe: 'ausformulieren' });
        await erstellen('id-1', einwurf({ own_draft: 'Mein Satz' }));

        knopf('verwerfen')!.click();

        expect(uebergabe.zumNaechstenAusformulieren).toHaveBeenCalledWith('id-1');
        expect(uebergabe.zumNaechsten).not.toHaveBeenCalled();
      });

      it('zeigt in der Typwahl "Naechster Einwurf", solange die Serie laeuft', async () => {
        queryParams = convertToParamMap({ reihe: 'ausformulieren', schritt: 'typwahl' });
        await erstellen('id-1', einwurf({ own_draft: 'Mein Satz' }));
        fixture.detectChanges();

        expect(component.schritt).toBe('typwahl');
        knopf('naechster-einwurf')!.click();

        expect(uebergabe.zumNaechstenAusformulieren).toHaveBeenCalledWith('id-1');
      });

      it('bleibt bei "Naechster Einwurf" in der Serie', async () => {
        queryParams = convertToParamMap({ reihe: 'ausformulieren' });
        await erstellen('id-1', einwurf({ own_draft: 'Mein Satz' }));

        knopf('spaeter')!.click();

        expect(uebergabe.zumNaechstenAusformulieren).toHaveBeenCalledWith('id-1');
        expect(uebergabe.zumNaechsten).not.toHaveBeenCalled();
      });
    });

    it('zeigt im leeren Zustand, wie viele beim Ausformulieren warten, und fuehrt dorthin', async () => {
      einwurfService.naechsterOffenerEinwurf.and.returnValue(of(null));
      const mitSatz = (id: string) =>
        einwurf({
          id,
          status: 'in_progress',
          drafts: [{ id: `s-${id}`, user_id: 'bob', sentence: 'Ein Satz', updated_at: '2026-09-13T12:00:00Z' }],
        });
      einwurfService.fangkorbLaden.and.returnValue(
        of({
          // Zwei destillierte zaehlen; offene, verworfene und ausformulierte nicht.
          results: [mitSatz('a'), mitSatz('b'), einwurf({ id: 'roh' }), einwurf({ id: 'weg', status: 'discarded' })],
          results_count: 4,
          total_records_count: 4,
        }),
      );

      await erstellen(null);
      fixture.detectChanges();

      expect(text()).toContain('Hier wartet gerade nichts. Bei „Antwort“ warten 2 Fundstücke.');
      knopf('zum-ausformulieren')!.click();

      expect(router.navigate).toHaveBeenCalledWith(['/fangkorb']);
      expect(JSON.parse(sessionStorage.getItem(FILTER_SCHLUESSEL)!).tab).toBe('ausformulieren');
    });

    it('springt aus dem Ablauf in den Tab der Handlung, ohne Halt in der History', async () => {
      queryParams = convertToParamMap({ nach: 'id-vorher', tab: 'ausformulieren' });
      einwurfService.naechsterOffenerEinwurf.and.returnValue(of(null));

      await erstellen(null);

      expect(filterLaden().tab).toBe('ausformulieren');
      // replaceUrl: Sonst bliebe /destillieren?nach=... in der History stehen, und
      // das System-Zurueck liefe von hier wieder in dieselbe Weiterleitung.
      expect(router.navigate).toHaveBeenCalledWith(['/fangkorb'], { replaceUrl: true });
    });

    it('nimmt ohne Tab-Angabe den Tab "Ausformulieren"', async () => {
      queryParams = convertToParamMap({ nach: 'id-vorher' });
      einwurfService.naechsterOffenerEinwurf.and.returnValue(of(null));

      await erstellen(null);

      expect(filterLaden().tab).toBe('ausformulieren');
    });

    it('oeffnet mit ?schritt=typwahl die Typwahl, wenn ein eigener Satz dasteht', async () => {
      queryParams = convertToParamMap({ schritt: 'typwahl' });

      await erstellen('id-1', einwurf({ own_draft: 'Waermepumpe lohnt sich auch im Altbau' }));

      expect(component.schritt).toBe('typwahl');
      expect(text()).toContain('Waermepumpe lohnt sich auch im Altbau');
    });

    const ausformuliert = () =>
      einwurf({
        own_draft: 'Waermepumpe lohnt sich',
        status: 'processed',
        links: [{ content_id: 'k-1', content_type: 'commentary', draft_id: null, processed_by: 'alice', processed_at: '' }],
      } as any);

    it('zeigt bei einem ausformulierten Einwurf die Typwahl mit Hinweis statt umzuleiten (Rueckweg von der Ergebnisseite)', async () => {
      queryParams = convertToParamMap({ schritt: 'typwahl' });

      await erstellen('id-1', ausformuliert());

      expect(router.navigate).not.toHaveBeenCalledWith(['/fangkorb'], jasmine.anything());
      expect(component.schritt).toBe('typwahl');
      const hinweis: HTMLElement = fixture.nativeElement.querySelector('.schon-verknuepft');
      expect(hinweis.textContent).toContain('Zu diesem Fundstück gibt es schon eine Antwort');
      expect(fixture.nativeElement.querySelector('.typen')).toBeTruthy();

      (hinweis.querySelector('.beitrag-ansehen') as HTMLButtonElement).click();
      expect(beitragAnsehen.oeffnen).toHaveBeenCalledOnceWith('k-1', 'commentary');
    });

    it('zeigt keinen Hinweis, wenn der verknuepfte Beitrag gesperrt oder geloescht ist (#507)', async () => {
      queryParams = convertToParamMap({ schritt: 'typwahl' });
      const weg = ausformuliert();
      weg.links = weg.links!.map((link) => ({ ...link, zustand: 'gesperrt' as const }));

      await erstellen('id-1', weg);

      expect(fixture.nativeElement.querySelector('.schon-verknuepft')).toBeNull();
    });

    it('zeigt ohne verknuepften Beitrag keinen Hinweis', async () => {
      queryParams = convertToParamMap({ schritt: 'typwahl' });

      await erstellen('id-1', einwurf({ own_draft: 'Waermepumpe lohnt sich' }));

      expect(fixture.nativeElement.querySelector('.schon-verknuepft')).toBeNull();
    });

    it('laesst einen ausformulierten Einwurf ohne ?schritt beim Satz (Weiter destillieren)', async () => {
      await erstellen('id-1', ausformuliert());

      expect(router.navigate).not.toHaveBeenCalledWith(['/fangkorb'], jasmine.anything());
      expect(component.schritt).toBe('satz');
    });

    it('zeigt in der Typwahl den Einwurf als Kopfband statt rohem Link und Text', async () => {
      queryParams = convertToParamMap({ schritt: 'typwahl' });

      await erstellen('id-1', einwurf({ own_draft: 'Waermepumpe lohnt sich auch im Altbau' }));

      const seite: HTMLElement = fixture.nativeElement;
      expect(seite.querySelector('.einwurf-link')).toBeNull();
      expect(seite.querySelector('.satz-vorschau')).toBeNull();
      expect(seite.querySelector('.einwurf-kopf app-fund-karte .band')).toBeTruthy();
      expect(seite.querySelector('.einwurf-kopf .einwurf-titel')!.textContent).toContain('Guter Thread');
      expect(seite.querySelector('.einwurf-kopf .einwurf-kopfsatz')!.textContent).toContain('Waermepumpe lohnt sich auch im Altbau');
      // Mit Satz ist der Einwurf auszuformulieren - auch wenn er vor dem Speichern geladen wurde.
      expect(seite.querySelector('.einwurf-kopf .karte')!.classList).toContain('stufe-destilliert');
    });

    it('beschreibt die Typen mit den Saetzen aus der Registry', () => {
      expect(TYPEN.map((t) => t.erlaeuterung)).toEqual([
        'Ein kurzer Text zu einer Aussage, den du direkt posten kannst.',
        'Fakten und Zahlen, die eine Antwort stützen.',
        'Ein gelungener Beitrag aus einem sozialen Netzwerk, zum Teilen.',
      ]);
    });

    it('oeffnet mit ?schritt=typwahl die Typwahl mit dem Satz einer anderen Person, wenn es nur den gibt', async () => {
      queryParams = convertToParamMap({ schritt: 'typwahl' });
      const fremd = {
        id: 's-1',
        user_id: null,
        user_name: 'Bob K.',
        ist_eigener_satz: false,
        sentence: 'Satz von Bob',
        updated_at: '2026-09-13T12:00:00Z',
      };

      await erstellen('id-1', einwurf({ status: 'in_progress', own_draft: null, drafts: [fremd] }));

      expect(component.schritt).toBe('typwahl');
      expect(component.gewaehlterSatz?.id).toBe('s-1');
      expect(text()).not.toContain('Was ist der Punkt? Ein Satz.');
    });

    it('bleibt mit ?schritt=typwahl ohne eigenen Satz beim Satzfeld', async () => {
      queryParams = convertToParamMap({ schritt: 'typwahl' });

      await erstellen('id-1', einwurf({ own_draft: null }));

      expect(component.schritt).toBe('satz');
      expect(text()).toContain('Was ist der Punkt? Ein Satz.');
    });
  });
  describe('Destillier-Moment (V2, Entscheidung 28.11.2026)', () => {
    function moment(): HTMLElement | null {
      return fixture.nativeElement.querySelector('.destillier-moment');
    }

    function mitMoment(satz: string): () => void {
      return () => TestBed.inject(DestillierMomentService).merken(satz);
    }

    it('merkt bei "Naechster Einwurf" den Satz fuer den naechsten Einwurf', async () => {
      await erstellen('id-1');
      component.satz.setValue('  Tempolimit spart sofort.  ', { emitEvent: false });

      knopf('spaeter')!.click();

      expect(TestBed.inject(DestillierMomentService).abholen()).toBe('Tempolimit spart sofort.');
    });

    it('merkt ohne Satz nichts', async () => {
      await erstellen('id-1');

      knopf('spaeter')!.click();

      expect(TestBed.inject(DestillierMomentService).abholen()).toBeNull();
    });

    it('merkt in der Serie beim Ausformulieren nichts: Dort entsteht kein neuer Satz', async () => {
      queryParams = convertToParamMap({ reihe: 'ausformulieren' });
      await erstellen('id-1', einwurf({ own_draft: 'Mein Satz' }));

      knopf('spaeter')!.click();

      expect(TestBed.inject(DestillierMomentService).abholen()).toBeNull();
    });

    it('zeigt ueber dem naechsten Einwurf die Statuszeile mit Satz und Kette', async () => {
      await erstellen('id-2', einwurf({ id: 'id-2' }), mitMoment('Tempolimit spart sofort.'));

      const zeile = moment()!;
      expect(zeile).not.toBeNull();
      expect(zeile.closest('[role="status"]')).not.toBeNull();
      expect(zeile.querySelector('.destillier-moment-titel')!.textContent!.replace(/\s+/g, ' ').trim()).toBe(
        '⚗️In einem Satz. „Tempolimit spart sofort.“',
      );
      expect(zeile.querySelector('.destillier-moment-satz')!.textContent!.trim()).toBe(
        'Der Kern steht. Jetzt kann jemand daraus einen Beitrag machen, auch du.',
      );
      const stufen = Array.from(zeile.querySelectorAll('.kette-stufe')).map((s) => [
        s.textContent!.replace(/\s+/g, ' ').trim(),
        s.classList.contains('fertig'),
      ]);
      expect(stufen).toEqual([
        ['📥 Fund', true],
        ['⚗️ Satz', true],
        ['🖋️ Beitrag', false],
      ]);
      // Die Live-Region steht vor dem Einwurf, die Zeile also darueber
      const box: HTMLElement = fixture.nativeElement.querySelector('.destillieren');
      expect(box.firstElementChild!.getAttribute('role')).toBe('status');
    });

    it('verschwindet nach etwa sechs Sekunden', fakeAsync(() => {
      erstellen('id-2', einwurf({ id: 'id-2' }), mitMoment('Ein Satz.'));
      tick();
      fixture.detectChanges();
      expect(moment()).not.toBeNull();

      tick(DESTILLIER_MOMENT_MS - 1);
      fixture.detectChanges();
      expect(moment()).not.toBeNull();

      tick(1);
      fixture.detectChanges();
      expect(moment()).toBeNull();
      fixture.destroy();
    }));

    it('zaehlt die sechs Sekunden erst ab dem geladenen Einwurf', fakeAsync(() => {
      const geladen$ = new Subject<Einwurf>();
      erstellen('id-2', einwurf({ id: 'id-2' }), () => {
        einwurfService.einwurfLaden.and.returnValue(geladen$);
        TestBed.inject(DestillierMomentService).merken('Ein Satz.');
      });
      tick(DESTILLIER_MOMENT_MS + 1000);
      fixture.detectChanges();
      expect(moment()).toBeNull();

      geladen$.next(einwurf({ id: 'id-2' }));
      fixture.detectChanges();
      expect(moment()).not.toBeNull();
      tick(DESTILLIER_MOMENT_MS);
      fixture.detectChanges();
      expect(moment()).toBeNull();
      fixture.destroy();
    }));

    it('verschwindet mit der naechsten Eingabe', fakeAsync(() => {
      erstellen('id-2', einwurf({ id: 'id-2' }), mitMoment('Ein Satz.'));
      tick();
      fixture.detectChanges();
      expect(moment()).not.toBeNull();

      component.satz.setValue('N');
      fixture.detectChanges();
      expect(moment()).toBeNull();
      tick(AUTOSAVE_VERZOEGERUNG_MS);
      fixture.destroy();
    }));

    it('steht nur einmal: der uebernaechste Einwurf zeigt sie nicht mehr', async () => {
      await erstellen('id-2', einwurf({ id: 'id-2' }), mitMoment('Ein Satz.'));
      expect(moment()).not.toBeNull();

      params.next(convertToParamMap({ id: 'id-3' }));
      fixture.detectChanges();
      expect(moment()).toBeNull();
    });

    it('laesst den Moment fuer den Fangkorb liegen, wenn kein naechster Einwurf kommt (Fund 10)', async () => {
      queryParams = convertToParamMap({ nach: 'id-1', tab: 'ausformulieren' });
      einwurfService.naechsterOffenerEinwurf.and.returnValue(of(null));

      await erstellen(null, einwurf(), mitMoment('Ein Satz.'));

      expect(router.navigate).toHaveBeenCalledWith(['/fangkorb'], { replaceUrl: true });
      expect(TestBed.inject(DestillierMomentService).abholen()).toBe('Ein Satz.');
    });

    it('zeigt den Moment ueber den leeren Zustand (Fund 10)', async () => {
      einwurfService.naechsterOffenerEinwurf.and.returnValue(of(null));

      await erstellen(null, einwurf(), mitMoment('Ein Satz.'));

      expect(fixture.nativeElement.querySelector('.leer-gefischt')).not.toBeNull();
      expect(moment()!.textContent).toContain('„Ein Satz.“');
    });

    it('wirft den Moment weg, wenn der Fangkorb nicht laedt', async () => {
      queryParams = convertToParamMap({ nach: 'id-1' });
      einwurfService.naechsterOffenerEinwurf.and.returnValue(throwError(() => new Error('weg')));

      await erstellen(null, einwurf(), mitMoment('Ein Satz.'));

      expect(TestBed.inject(DestillierMomentService).abholen()).toBeNull();
    });

    it('der Dienst gibt den Satz einmal und nach der Frist nicht mehr heraus', () => {
      const dienst = new DestillierMomentService();
      dienst.merken('Satz', 1000);
      expect(dienst.abholen(1000 + DESTILLIER_MOMENT_FRIST_MS)).toBe('Satz');
      expect(dienst.abholen(1000)).toBeNull();

      dienst.merken('Satz', 1000);
      expect(dienst.abholen(1001 + DESTILLIER_MOMENT_FRIST_MS)).toBeNull();
    });
  });

  describe('Saetze anderer', () => {
    const saetze = [
      {
        id: 's-1',
        user_id: null,
        user_name: 'Bob K.',
        ist_eigener_satz: false,
        sentence: 'Satz von Bob',
        updated_at: '2026-09-13T12:00:00Z',
      },
      {
        id: 's-2',
        user_id: null,
        user_name: 'Alice M.',
        ist_eigener_satz: true,
        sentence: 'Mein Satz',
        updated_at: '2026-09-13T12:05:00Z',
      },
    ];

    it('zeigt vorhandene Saetze anderer oberhalb des eigenen Felds, nicht editierbar', async () => {
      await erstellen(
        'id-1',
        einwurf({ status: 'in_progress', own_draft: 'Mein Satz', drafts: saetze }),
      );
      const fremde: HTMLElement[] = Array.from(fixture.nativeElement.querySelectorAll('.fremder-satz'));
      const feld: HTMLTextAreaElement = fixture.nativeElement.querySelector('textarea#satz');

      expect(fremde.length).toBe(1);
      expect(fremde[0].textContent).toContain('Satz von Bob');
      expect(fremde[0].querySelector('.person')!.textContent!.trim()).toBe('Bob K.');
      expect(fremde[0].querySelector('.person')!.hasAttribute('title')).toBeFalse();
      expect(fixture.nativeElement.querySelector('.fremde-saetze textarea, .fremde-saetze input')).toBeNull();
      expect(fremde[0].compareDocumentPosition(feld) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
      expect(component.satz.value).toBe('Mein Satz');
    });

    describe('Mit diesem Satz weiterschreiben (Entscheidung 28.11.2026)', () => {
      function knopfAmFremden(): HTMLButtonElement {
        return fixture.nativeElement.querySelector('.fremder-satz button.mit-satz-ausformulieren');
      }

      it('fuehrt mit dem fremden Satz zur Typwahl und speichert vorher den eigenen', async () => {
        await erstellen('id-1', einwurf({ status: 'in_progress', drafts: [saetze[0]] }));
        component.satz.setValue('Mein neuer Satz', { emitEvent: false });

        expect(knopfAmFremden().textContent!.trim()).toBe('Mit diesem Satz antworten');
        knopfAmFremden().click();
        fixture.detectChanges();

        expect(einwurfService.satzSpeichern).toHaveBeenCalledWith('id-1', 'Mein neuer Satz');
        expect(component.schritt).toBe('typwahl');
        expect(component.gewaehlterSatz?.id).toBe('s-1');
        expect(router.navigate).toHaveBeenCalledWith([], jasmine.objectContaining({
          queryParams: { schritt: 'typwahl', satz: 's-1' },
        }));
        // Der Kopf der Typwahl zeigt den fremden Satz
        expect(component.einwurfKopf!.einwurfAngaben!.kopfSatz).toBe('Satz von Bob');
      });

      it('geht auch ohne eigenen Satz und oeffnet das Formular mit der Satz-ID', async () => {
        await erstellen('id-1', einwurf({ status: 'in_progress', drafts: [saetze[0]] }));

        knopfAmFremden().click();
        component.formularOeffnen();

        expect(einwurfService.satzSpeichern).not.toHaveBeenCalled();
        expect(router.navigate).toHaveBeenCalledWith(['/workflow/add-commentary'], {
          queryParams: { einwurf: 'id-1', satz: 's-1' },
        });
      });

      it('vergisst den fremden Satz mit "Zurück"', async () => {
        await erstellen('id-1', einwurf({ status: 'in_progress', drafts: [saetze[0]] }));
        knopfAmFremden().click();

        component.zurueckZumSatz();
        component.formularOeffnen();

        expect(component.gewaehlterSatz).toBeNull();
        expect(router.navigate).toHaveBeenCalledWith(['/workflow/add-commentary'], { queryParams: { einwurf: 'id-1' } });
      });

      it('oeffnet mit ?schritt=typwahl&satz= die Typwahl mit dem fremden Satz, auch ohne eigenen', async () => {
        queryParams = convertToParamMap({ schritt: 'typwahl', satz: 's-1' });
        await erstellen('id-1', einwurf({ status: 'in_progress', drafts: [saetze[0]] }));

        expect(component.schritt).toBe('typwahl');
        expect(component.gewaehlterSatz?.sentence).toBe('Satz von Bob');
      });

      it('bleibt beim Satzfeld, wenn es den gewaehlten Satz nicht mehr gibt', async () => {
        queryParams = convertToParamMap({ schritt: 'typwahl', satz: 's-weg' });
        await erstellen('id-1', einwurf({ status: 'in_progress', drafts: [saetze[0]] }));

        expect(component.schritt).toBe('satz');
        expect(component.gewaehlterSatz).toBeNull();
      });

      it('nimmt nie den eigenen Satz als fremden', async () => {
        queryParams = convertToParamMap({ schritt: 'typwahl', satz: 's-2' });
        await erstellen('id-1', einwurf({ status: 'in_progress', drafts: saetze }));

        expect(component.gewaehlterSatz).toBeNull();
        expect(fixture.nativeElement.querySelectorAll('button.mit-satz-ausformulieren').length).toBe(1);
      });
    });

    it('nennt einen Satz ohne Anzeigenamen "Mitglied"', async () => {
      const ohneName = { ...saetze[0], user_name: null };
      await erstellen('id-1', einwurf({ status: 'in_progress', drafts: [ohneName] }));

      const person = fixture.nativeElement.querySelector('.fremder-satz .person');
      expect(person.textContent.trim()).toBe('Mitglied');
    });

    it('zeigt einen Satz ohne Kennzeichen nicht, statt den eigenen doppelt', async () => {
      const ohneKennzeichen = { ...saetze[0], ist_eigener_satz: null };
      await erstellen('id-1', einwurf({ status: 'in_progress', drafts: [ohneKennzeichen] }));

      expect(fixture.nativeElement.querySelector('.fremde-saetze')).toBeNull();
    });

    it('zeigt keinen Kasten, wenn nur der eigene Satz existiert', async () => {
      await erstellen('id-1', einwurf({ status: 'in_progress', drafts: [saetze[1]] }));

      expect(fixture.nativeElement.querySelector('.fremde-saetze')).toBeNull();
    });
  });

  describe('Nachlese', () => {
    /** Was die Ansicht beim Dienst angemeldet hat, damit der Pfeil im Kopf es abwartet. */
    function angemeldeterHook(): () => Promise<void> {
      return navigation.registerBeforeBack.calls.mostRecent().args[0] as () => Promise<void>;
    }

    /** Denselben Hook ausfuehren - so, wie der Dienst es beim Pfeil tut. */
    function hookAusfuehren(): Promise<void> {
      return angemeldeterHook()();
    }

    it('hat keinen eigenen Pfeil mehr, sondern meldet das Speichern beim Dienst an', async () => {
      await erstellen('id-1');

      expect(fixture.nativeElement.querySelector('button.zurueck-pfeil')).toBeNull();
      expect(text()).not.toContain('Zurück zu den Fundstücken');
      expect(navigation.registerBeforeBack).toHaveBeenCalledTimes(1);
    });

    it('meldet den Dienst beim Verlassen wieder ab', async () => {
      await erstellen('id-1');
      const angemeldet = angemeldeterHook();

      fixture.destroy();

      expect(navigation.unregisterBeforeBack).toHaveBeenCalledWith(angemeldet);
    });

    it('ist erst fertig, wenn der Satz gespeichert ist', async () => {
      await erstellen('id-1');
      const antwort = new Subject<SatzResponse>();
      einwurfService.satzSpeichern.and.returnValue(antwort);
      component.satz.setValue('Frisch getippt', { emitEvent: false });

      let fertig = false;
      const lauf = hookAusfuehren().then(() => (fertig = true));

      expect(einwurfService.satzSpeichern).toHaveBeenCalledOnceWith('id-1', 'Frisch getippt');
      await Promise.resolve();
      expect(fertig).toBeFalse();

      antwort.next({ raw_input_id: 'id-1', sentence: 'Frisch getippt', updated_at: null });
      antwort.complete();
      await lauf;

      expect(fertig).toBeTrue();
    });

    it('scheitert bei einem zu langen Satz und nennt die Laenge als Grund', async () => {
      await erstellen('id-1');
      component.satz.setValue('a'.repeat(121), { emitEvent: false });

      await expectAsync(hookAusfuehren()).toBeRejected();
      fixture.detectChanges();

      // Nicht speicherbar heisst: nicht verlassen. Frueher lief das still als
      // "nichts zu tun" durch, und der Satz war nach dem Pfeil weg.
      expect(einwurfService.satzSpeichern).not.toHaveBeenCalled();
      expect(text()).toContain('Der Satz ist zu lang');
      expect(navigation.goBack).not.toHaveBeenCalled();
    });

    it('scheitert und bleibt stehen, wenn das Speichern nicht klappt', async () => {
      await erstellen('id-1');
      einwurfService.satzSpeichern.and.returnValue(throwError(() => new Error('offline')));
      component.satz.setValue('Frisch getippt', { emitEvent: false });

      await expectAsync(hookAusfuehren()).toBeRejected();
      fixture.detectChanges();

      expect(text()).toContain('Der Satz konnte nicht gespeichert werden');
    });

    it('fuehrt aus der Typwahl mit dem Zurueck-Knopf zurueck zum Satz', async () => {
      await erstellen('id-1');
      component.schritt = 'typwahl';
      fixture.detectChanges();

      fixture.nativeElement.querySelector('button.zurueck').click();
      fixture.detectChanges();

      expect(component.schritt).toBe('satz');
      expect(navigation.goBack).not.toHaveBeenCalled();
    });

    it('erlaeutert in der Typwahl beide Typen und faerbt den gewaehlten', async () => {
      await erstellen('id-1');
      component.schritt = 'typwahl';
      fixture.detectChanges();

      expect(text()).toContain('Ein kurzer Text zu einer Aussage, den du direkt posten kannst.');
      expect(text()).toContain('Fakten und Zahlen, die eine Antwort stützen.');
      const gewaehlt: HTMLElement = fixture.nativeElement.querySelector('.typ.gewaehlt');
      expect(gewaehlt.classList).toContain('typ-commentary');
    });
  });

  describe('Themen des Fundstücks', () => {
    function chip(name: string): HTMLButtonElement {
      return (Array.from(fixture.nativeElement.querySelectorAll('.thema-chip')) as HTMLButtonElement[]).find(
        (k) => k.textContent?.trim() === name,
      )!;
    }

    function kopfMarken(): string[] {
      return Array.from(fixture.nativeElement.querySelectorAll('.einwurf-kopf .thema')).map(
        (m) => (m as HTMLElement).textContent!.trim(),
      );
    }

    const hinweis = (bereich: string) =>
      (fixture.nativeElement.querySelector(`${bereich} .einwurf-themen-aendern .themen-hinweis`) as HTMLElement).textContent!.trim();

    it('stehen offen ueber CC0-Hinweis und Knoepfen, gespeichert am Einwurf und gleich im Kopf', async () => {
      await erstellen('id-1', einwurf({ themen: [KLIMA] }));
      einwurfService.themenSetzen.and.returnValue(of(einwurf({ themen: [KLIMA, VERKEHR] })));
      const themen: HTMLElement = fixture.nativeElement.querySelector('.satz .einwurf-themen-aendern');
      expect(themen.nextElementSibling!.nextElementSibling!.classList).toContain('knoepfe');
      expect(themen.querySelector('.themen-umschalter')).toBeNull();
      expect(themen.querySelector('.themen-auswahl-knopf')!.getAttribute('aria-expanded')).toBe('false');
      expect(kopfMarken()).toEqual(['Klima']);
      expect(chip('Klima').getAttribute('aria-pressed')).toBe('true');

      chip('Verkehr').click();
      fixture.detectChanges();

      expect(einwurfService.themenSetzen).toHaveBeenCalledOnceWith('id-1', ['klima', 'verkehr']);
      expect(kopfMarken()).toEqual(['Klima', 'Verkehr']);
      expect(component.einwurf!.themen).toEqual([KLIMA, VERKEHR]);
    });

    it('sagt ohne Thema, was zu tun ist, und erinnert in der Typwahl golden daran, ohne Pflicht', async () => {
      await erstellen('id-1', einwurf({ own_draft: 'Der Punkt' }));
      expect(hinweis('.satz')).toBe('Tipp an, worum es geht: bis zu zwei Themen, optional.');

      component.schritt = 'typwahl';
      fixture.detectChanges();

      const typwahlHinweis: HTMLElement = fixture.nativeElement.querySelector('.typwahl .einwurf-themen-aendern .themen-hinweis');
      expect(typwahlHinweis.textContent!.trim()).toBe('Noch kein Thema gewählt. Tipp an, worum es geht.');
      expect(typwahlHinweis.classList).toContain('fehlt');
      expect(fixture.nativeElement.querySelector('.typwahl .einwurf-themen-aendern').nextElementSibling.classList).toContain(
        'knoepfe',
      );
      expect(fixture.nativeElement.querySelector('.formular-oeffnen').disabled).toBeFalse();
    });

    it('stellt nach einem Fehler den Stand davor wieder her und sagt es', async () => {
      await erstellen('id-1', einwurf({ themen: [KLIMA] }));
      einwurfService.themenSetzen.and.returnValue(throwError(() => ({ status: 500 })));

      chip('Verkehr').click();
      fixture.detectChanges();

      expect(kopfMarken()).toEqual(['Klima']);
      expect(fixture.nativeElement.querySelector('.themen-fehler').textContent).toContain('Themen nicht gespeichert.');
    });

    it('laesst hoechstens zwei waehlen; mit Thema keine Erinnerung in der Typwahl', async () => {
      await erstellen('id-1', einwurf({ themen: [KLIMA, VERKEHR], own_draft: 'Der Punkt' }));
      expect(hinweis('.satz')).toBe('Bis zu zwei Themen, optional.');

      component.schritt = 'typwahl';
      fixture.detectChanges();

      expect(hinweis('.typwahl')).toBe('Bis zu zwei Themen, optional.');
    });
  });

  // Reiter im Beitragsformular statt der Typwahl (Entscheidung 23.12.2026), Standard aus
  describe('Formular-Reiter (Schalter formular_reiter)', () => {
    const SATZ = { own_draft: 'Mein Satz' };

    function schalter(stand: boolean | null = true) {
      return () => {
        const funktionen = TestBed.inject(FunktionenService);
        spyOn(funktionen, 'an').and.callFake((name: string) => signal(stand !== null && name === 'formular_reiter'));
        spyOn(funktionen, 'stand$').and.returnValue(of(stand));
      };
    }

    for (const [url, pfad] of [
      [null, '/workflow/add-commentary'],
      ['https://example.org/artikel', '/workflow/add-generictext'],
      ['https://www.tiktok.com/@a/video/1', '/workflow/add-post'],
      ['https://example.org/plakat.png', '/workflow/add-image'],
    ] as const) {
      it(`„Antwort schreiben“ öffnet zu ${url ?? 'nur Text'} direkt ${pfad}`, async () => {
        await erstellen('id-1', einwurf({ ...SATZ, url }), schalter());

        knopf('weiter')!.click();

        expect(component.schritt).toBe('satz');
        expect(router.navigate).toHaveBeenCalledOnceWith([pfad], { queryParams: { einwurf: 'id-1' } });
      });
    }

    it('nimmt den selbst gewählten Reiter statt des Vorschlags', async () => {
      await erstellen('id-1', einwurf(SATZ), schalter());
      TestBed.inject(FormularStandService).waehlen('id-1', 'post');

      knopf('weiter')!.click();

      expect(router.navigate).toHaveBeenCalledOnceWith(['/workflow/add-post'], { queryParams: { einwurf: 'id-1' } });
    });

    it('geht auch mit einem fremden Satz direkt ins Formular', async () => {
      const fremd = { id: 's-1', user_id: null, ist_eigener_satz: false, sentence: 'Satz von Bob', updated_at: '' };
      await erstellen('id-1', einwurf({ url: null, drafts: [fremd] }), schalter());

      (fixture.nativeElement.querySelector('.mit-satz-ausformulieren') as HTMLButtonElement).click();

      expect(router.navigate).toHaveBeenCalledOnceWith(['/workflow/add-commentary'], {
        queryParams: { einwurf: 'id-1', satz: 's-1' },
      });
    });

    it('leitet alte Links auf die Typwahl ins Formular um und ersetzt sie im Verlauf', async () => {
      queryParams = convertToParamMap({ schritt: 'typwahl', reihe: 'ausformulieren' });
      await erstellen('id-1', einwurf({ ...SATZ, url: null }), schalter());

      expect(router.navigate).toHaveBeenCalledOnceWith(['/workflow/add-commentary'], {
        queryParams: { einwurf: 'id-1', reihe: 'ausformulieren' },
        replaceUrl: true,
      });
      expect(fixture.nativeElement.querySelector('.typwahl')).toBeNull();
    });

    it('bleibt beim Satzfeld, wenn es zum alten Link noch keinen Satz gibt', async () => {
      queryParams = convertToParamMap({ schritt: 'typwahl' });
      await erstellen('id-1', einwurf(), schalter());

      expect(router.navigate).not.toHaveBeenCalled();
      expect(fixture.nativeElement.querySelector('#satz')).not.toBeNull();
    });

    for (const stand of [false, null]) {
      it(`zeigt die Typwahl weiter, wenn der Schalter ${stand === null ? 'unbekannt' : 'aus'} ist`, async () => {
        queryParams = convertToParamMap({ schritt: 'typwahl' });
        await erstellen('id-1', einwurf(SATZ), () => {
          spyOn(TestBed.inject(FunktionenService), 'stand$').and.returnValue(of(stand));
        });

        expect(router.navigate).not.toHaveBeenCalled();
        expect(fixture.nativeElement.querySelector('.typwahl')).not.toBeNull();
      });
    }

    it('klappt die Themen am Satz hinter „Thema (optional)“ ein', async () => {
      await erstellen('id-1', einwurf({ ...SATZ, themen: [KLIMA] }), schalter());
      const zeile = fixture.nativeElement.querySelector('.themen-aufklappen') as HTMLButtonElement;

      expect(zeile.textContent).toContain('Klima');
      expect(fixture.nativeElement.querySelectorAll('.thema-chip').length).toBe(0);

      zeile.click();
      fixture.detectChanges();

      expect(fixture.nativeElement.querySelectorAll('.thema-chip').length).toBe(2);
    });
  });

  // Satz-Feed (Jura-Akte 08.12.2026): Freigabe je Satz, nur unter dem eigenen, Standard aus
  describe('Satz-Feed', () => {
    function satzFeed(an: boolean) {
      return () => spyOn(TestBed.inject(FunktionenService), 'an').and.callFake((name: string) => signal(an && name === 'satz_feed'));
    }

    function freigabe(): HTMLElement | null {
      return fixture.nativeElement.querySelector('[data-testid="startseite"]');
    }

    it('zeigt bei Schalter aus keinen Knopf', async () => {
      await erstellen('id-1', einwurf({ own_draft: 'Mein Satz' }), satzFeed(false));

      expect(freigabe()).toBeNull();
    });

    it('zeigt ohne eigenen Satz keinen Knopf, auch wenn fremde Sätze dastehen', async () => {
      await erstellen(
        'id-1',
        einwurf({
          content: null,
          own_draft: null,
          drafts: [{ id: 's-bob', user_id: null, ist_eigener_satz: false, sentence: 'Satz von Bob', updated_at: '2026-12-08T10:00:00Z' } as any],
        }),
        satzFeed(true),
      );

      expect(text()).toContain('Satz von Bob');
      expect(freigabe()).toBeNull();
    });

    it('zeigt unter dem eigenen Satz die Erklärung wörtlich über dem Knopf, Standard nicht freigegeben', async () => {
      await erstellen('id-1', einwurf({ own_draft: 'Mein Satz' }), satzFeed(true));

      const stelle = freigabe()!;
      expect(stelle.querySelector('#startseite-erklaerung')!.textContent!.trim()).toBe(STARTSEITE_ERKLAERUNG.text);
      expect(stelle.querySelector('[role="status"]')!.textContent!.trim()).toBe('');
      const knopf = stelle.querySelector('[data-testid="startseite-freigeben"]') as HTMLButtonElement;
      expect(knopf.textContent!.trim()).toBe(STARTSEITE_KNOPF);
      expect(einwurfService.startseiteFreigeben).not.toHaveBeenCalled();
    });

    it('gibt frei und bietet danach „Von der Startseite nehmen“', async () => {
      einwurfService.startseiteFreigeben.and.returnValue(of({ freigegeben: true }));
      einwurfService.startseiteZuruecknehmen.and.returnValue(of({ freigegeben: false }));
      await erstellen('id-1', einwurf({ own_draft: 'Mein Satz' }), satzFeed(true));

      (freigabe()!.querySelector('[data-testid="startseite-freigeben"]') as HTMLButtonElement).click();
      fixture.detectChanges();

      expect(einwurfService.startseiteFreigeben).toHaveBeenCalledOnceWith('id-1', 'Mein Satz');
      const zurueck = freigabe()!.querySelector('[data-testid="startseite-zuruecknehmen"]') as HTMLButtonElement;
      expect(zurueck.textContent!.trim()).toBe(STARTSEITE_ZURUECK_KNOPF);

      zurueck.click();
      fixture.detectChanges();
      expect(einwurfService.startseiteZuruecknehmen).toHaveBeenCalledOnceWith('id-1');
      expect(freigabe()!.querySelector('[data-testid="startseite-freigeben"]')).not.toBeNull();
    });

    it('speichert einen geänderten Satz vor der Freigabe', async () => {
      einwurfService.startseiteFreigeben.and.returnValue(of({ freigegeben: true }));
      await erstellen('id-1', einwurf({ own_draft: 'Alt' }), satzFeed(true));

      component.satz.setValue('Neu formuliert');
      component.startseiteFreigeben();

      expect(einwurfService.satzSpeichern).toHaveBeenCalledWith('id-1', 'Neu formuliert');
      expect(einwurfService.startseiteFreigeben).toHaveBeenCalledWith('id-1', 'Neu formuliert');
    });

    it('zeigt bei 409 den Grund des Servers in der Statusregion und bleibt nicht freigegeben', async () => {
      einwurfService.startseiteFreigeben.and.returnValue(
        throwError(() => ({ status: 409, error: { detail: 'Diesen Satz hat die Moderation von der Startseite genommen.' } })),
      );
      await erstellen('id-1', einwurf({ own_draft: 'Mein Satz' }), satzFeed(true));

      component.startseiteFreigeben();
      fixture.detectChanges();

      const status = freigabe()!.querySelector('[role="status"]')!;
      expect(status.textContent!.trim()).toBe('Diesen Satz hat die Moderation von der Startseite genommen.');
      expect(component.startseiteFreigegeben).toBeFalse();
    });

    it('setzt nach dem Freigeben den Fokus auf „Von der Startseite nehmen“', fakeAsync(() => {
      einwurfService.startseiteFreigeben.and.returnValue(of({ freigegeben: true }));
      erstellen('id-1', einwurf({ own_draft: 'Mein Satz' }), satzFeed(true));
      tick();

      (freigabe()!.querySelector('[data-testid="startseite-freigeben"]') as HTMLButtonElement).click();
      fixture.detectChanges();
      tick();

      expect(document.activeElement?.getAttribute('data-testid')).toBe('startseite-zuruecknehmen');
      expect(freigabe()!.querySelector('[role="status"]')!.textContent).toContain('Freigegeben');
    }));

    it('bietet keinen Knopf, wenn der Satz den Hinweis des Einwurfs übernimmt (Jura 08.12.2026)', async () => {
      await erstellen(
        'id-1',
        einwurf({ content: 'Windkraft zerstört die Landschaft! https://example.org/x', own_draft: 'windkraft zerstört die Landschaft.' }),
        satzFeed(true),
      );

      expect(freigabe()!.querySelector('[data-testid="startseite-freigeben"]')).toBeNull();
      expect(freigabe()!.querySelector('[data-testid="startseite-aus-dem-hinweis"]')!.textContent).toContain(
        'mit eigenen Worten',
      );

      component.satz.setValue('Windräder schaffen Arbeitsplätze vor Ort.');
      fixture.detectChanges();
      expect(freigabe()!.querySelector('[data-testid="startseite-freigeben"]')).not.toBeNull();
    });

    it('zeigt nach dem Herausnehmen durch die Moderation Grund und Rechtsbehelfe statt Knopf (Art. 17 DSA)', async () => {
      await erstellen(
        'id-1',
        einwurf({ own_draft: 'Mein Satz', own_startseite_gesperrt: 'personendaten_dritter' }),
        satzFeed(true),
      );

      const stelle = freigabe()!;
      expect(stelle.querySelector('button')).toBeNull();
      const text = stelle.querySelector('[data-testid="startseite-gesperrt"]')!.textContent!.replace(/\s+/g, ' ').trim();
      expect(text).toMatch(
        /^Die Moderation hat diesen Satz von der Startseite genommen: Personenbezogene Daten Dritter\. Nicht einverstanden\? Schreib an \S+@\S+; du kannst auch vor Gericht gehen und, soweit der DSA das vorsieht, eine zugelassene Streitbeilegungsstelle anrufen\.$/,
      );
      expect(stelle.querySelector('a[href^="mailto:"]')).not.toBeNull();
    });

    it('zeigt den Grund auch, wenn die Sperre erst beim Freigeben auffällt (409)', async () => {
      einwurfService.startseiteFreigeben.and.returnValue(
        throwError(() => ({ status: 409, error: { detail: { gesperrt: 'rechtswidrig' } } })),
      );
      await erstellen('id-1', einwurf({ own_draft: 'Mein Satz' }), satzFeed(true));

      component.startseiteFreigeben();
      fixture.detectChanges();

      expect(freigabe()!.querySelector('[data-testid="startseite-gesperrt"]')!.textContent).toContain('Rechtswidriger Inhalt');
    });

    it('zeigt bei offener Meldung „Gemeldet, wird geprüft.“ statt „Freigegeben“', async () => {
      await erstellen(
        'id-1',
        einwurf({ own_draft: 'Mein Satz', own_startseite: true, own_startseite_gemeldet: true }),
        satzFeed(true),
      );

      expect(freigabe()!.querySelector('[role="status"]')!.textContent!.trim()).toBe('Gemeldet, wird geprüft.');
      expect(freigabe()!.querySelector('[data-testid="startseite-zuruecknehmen"]')).not.toBeNull();
    });

    it('ein geänderter Satz ist nicht mehr freigegeben, bis er neu freigegeben wird', async () => {
      await erstellen('id-1', einwurf({ own_draft: 'Mein Satz', own_startseite: true }), satzFeed(true));

      expect(component.startseiteFreigegeben).toBeTrue();

      component.satz.setValue('Mein geänderter Satz');
      // Speichern wie nach der Tipppause
      (component as any).satzSpeichern();
      fixture.detectChanges();

      expect(component.startseiteFreigegeben).toBeFalse();
      expect(freigabe()!.querySelector('[data-testid="startseite-freigeben"]')).not.toBeNull();
    });
  });
});
