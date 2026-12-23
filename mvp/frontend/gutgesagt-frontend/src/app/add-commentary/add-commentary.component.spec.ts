import { ComponentFixture, TestBed, fakeAsync, flush, tick } from '@angular/core/testing';
import { SimpleChange } from '@angular/core';
import { Vorlage } from '../beitragsformular/vorlage';
import { HttpErrorResponse, provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { NoopAnimationsModule } from '@angular/platform-browser/animations';
import { MatDialog } from '@angular/material/dialog';
import { Router, provideRouter } from '@angular/router';
import { By } from '@angular/platform-browser';
import { BehaviorSubject, Subject, of, throwError } from 'rxjs';
import { BreakpointObserver, BreakpointState } from '@angular/cdk/layout';

import {
  AddCommentaryComponent,
  DUBLETTE_EIGEN_HINWEIS,
  GENOMMEN_HINWEIS,
  NEHMEN_FEHLGESCHLAGEN,
  VORHANDEN_WEG,
  SPEICHERN_FEHLGESCHLAGEN,
  ZUGESTIMMT_HINWEIS,
  ZUSTIMMEN_FEHLGESCHLAGEN,
} from './add-commentary.component';
import { VotingService } from '../services/voting.service';
import { CommentaryService } from '../services/commentary.service';
import { AddCommentaryRequest, AddCommentaryResponse } from '../services/dtos/commentaryDtos';
import { BeitragskarteComponent } from '../beitragskarte/beitragskarte.component';
import { BeitragskarteStubComponent } from '../beitragskarte/beitragskarte.stub';
import { AntwortAufComponent } from '../beitragsformular/antwort-auf/antwort-auf.component';
import { BeitragAnsehenService } from '../beitragsformular/beitrag-ansehen.service';
import { GegenlesenComponent } from '../beitragsformular/gegenlesen/gegenlesen.component';
import { erwarteSprachhinweisZumBeitrag } from '../shared/components/sprachhinweis/sprachhinweis.testing';
import { KuerzungsvorschlagComponent } from '../beitragsformular/kuerzungsvorschlag/kuerzungsvorschlag.component';
import { erwarteCc0Hinweis } from '../shared/cc0-hinweis/cc0-hinweis.testing';
import { environment } from '../../environments/environment';
import { MeilensteinHinweisService } from '../meine-beitraege/meilenstein-hinweis.service';
import { AuthService } from '../auth/auth.service';
import { Art9EinwilligungZustand } from '../services/art9-einwilligung-zustand';
import { Art9EinwilligungService } from '../services/art9-einwilligung.service';
import { KOMMENTAR_ENTWURF_SCHLUESSEL, kommentarEntwurfAufraeumen, kommentarEntwurfSichern } from '../beitragsformular/kommentar-entwurf';
import { entwuerfeLoeschen, entwurfSichern as entwurfVorEinwilligungSichern } from '../einwilligung/entwurf-vor-einwilligung';

describe('AddCommentaryComponent', () => {
  let component: AddCommentaryComponent;
  let fixture: ComponentFixture<AddCommentaryComponent>;
  let dialog: { open: jasmine.Spy };
  /** Ob das Formular einspaltig ist (EINSPALTIG); Standard: zweispaltig wie am Desktop. */
  let breite: BehaviorSubject<BreakpointState>;

  const ID = '5f0c4a8e-1b2c-4d3e-8f90-123456789abc';

  beforeEach(async () => {
    // Das Verlassen der Seite sichert den Entwurf: kein Rest und keine Sperre aus anderen Tests.
    sessionStorage.removeItem(KOMMENTAR_ENTWURF_SCHLUESSEL);
    kommentarEntwurfAufraeumen('kim-1');
    breite = new BehaviorSubject<BreakpointState>({ matches: false, breakpoints: {} });
    await TestBed.configureTestingModule({
      imports: [AddCommentaryComponent, NoopAnimationsModule],
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        provideRouter([]),
        { provide: BreakpointObserver, useValue: { observe: () => breite } },
      ],
    })
      .overrideComponent(AddCommentaryComponent, {
        remove: { imports: [BeitragskarteComponent] },
        add: { imports: [BeitragskarteStubComponent] },
      })
      .compileComponents();

    fixture = TestBed.createComponent(AddCommentaryComponent);
    component = fixture.componentInstance;
    fixture.detectChanges();
    // MatDialog kommt ueber die Imports der Komponente, nicht aus dem TestBed.
    dialog = { open: spyOn(fixture.debugElement.injector.get(MatDialog), 'open') };
  });

  function seite(): HTMLElement {
    return fixture.nativeElement;
  }

  function ausfuellen(): void {
    component.commentaryForm.patchValue({ title: 'Wärmepumpe lohnt sich im Altbau', text: 'Ein ausreichend langer Text.' });
    fixture.detectChanges();
  }

  function speichernMit(antwort: Partial<AddCommentaryResponse> = {}): jasmine.Spy {
    return spyOn(TestBed.inject(CommentaryService), 'addCommentary').and.returnValue(
      of({ id: 'k-1', ...antwort } as AddCommentaryResponse),
    );
  }

  function aussageAusAdresse(text: string, id = ''): void {
    component.statementText = text;
    component.statementId = id;
    component.ngOnChanges({ statementText: new SimpleChange('', text, true) });
    fixture.detectChanges();
  }

  it('liest unter der Vorschau Titel, Text und Aussage gegen, ohne das Speichern zu sperren (#358)', () => {
    aussageAusAdresse('Wärmepumpen sind zu teuer');
    ausfuellen();

    const vorschau = seite().querySelector('.preview-column')!;
    const gegenlesen = fixture.debugElement.query((el) => el.componentInstance instanceof GegenlesenComponent)!;
    expect(vorschau.contains(gegenlesen.nativeElement)).toBeTrue();
    const instanz = gegenlesen.componentInstance as GegenlesenComponent;
    expect([instanz.titel, instanz.text, instanz.aussage]).toEqual([
      'Wärmepumpe lohnt sich im Altbau',
      'Ein ausreichend langer Text.',
      'Wärmepumpen sind zu teuer',
    ]);
    expect(seite().querySelector<HTMLButtonElement>('.submit-btn')!.disabled).toBeFalse();
  });

  it('sagt dem Gegenlesen, ob eine Herkunft eingetragen ist (Zahlen ohne Herkunft)', () => {
    ausfuellen();
    const instanz = () => fixture.debugElement.query(By.directive(GegenlesenComponent)).componentInstance as GegenlesenComponent;
    expect(instanz().hatHerkunft).toBeFalse();

    component.commentaryForm.patchValue({ references: [{ reference_string: 'https://example.org/studie' }] });
    fixture.detectChanges();

    expect(instanz().hatHerkunft).toBeTrue();
  });

  it('nimmt einen Link in der Langfassung als Herkunft, ein "laut" nicht', () => {
    ausfuellen();
    component.commentaryForm.patchValue({ lang: 'Laut Umweltbundesamt sind es 30 Prozent.' });
    expect(component.hatHerkunft).toBeFalse();

    component.commentaryForm.patchValue({ lang: 'Quelle: https://example.org/studie' });
    expect(component.hatHerkunft).toBeTrue();
  });

  it('liest einspaltig kompakt direkt unter dem Textfeld gegen, nicht unter der Vorschau (Nutzerfuehrung 13.11.)', () => {
    breite.next({ matches: true, breakpoints: {} });
    ausfuellen();

    const alle = fixture.debugElement.queryAll(By.directive(GegenlesenComponent));
    expect(alle.length).toBe(1);
    const gegenlesen = alle[0];
    expect(seite().querySelector('.preview-column')!.contains(gegenlesen.nativeElement)).toBeFalse();
    expect((gegenlesen.componentInstance as GegenlesenComponent).kompakt).toBeTrue();
    const textfeld = seite().querySelector('#text')!.closest('mat-form-field')!;
    expect(textfeld.nextElementSibling).toBe(gegenlesen.nativeElement);
    expect((gegenlesen.componentInstance as GegenlesenComponent).text).toBe('Ein ausreichend langer Text.');
  });

  it('gibt Titel und Text dem Sprachhinweis über dem CC0-Hinweis, ohne das Speichern zu sperren (#405)', () => {
    ausfuellen();

    erwarteSprachhinweisZumBeitrag(fixture.debugElement, 'Wärmepumpe lohnt sich im Altbau', 'Ein ausreichend langer Text.');
    expect(seite().querySelector<HTMLButtonElement>('.submit-btn')!.disabled).toBeFalse();
  });

  it('should create', () => {
    expect(component).toBeTruthy();
  });

  describe('Aufbau', () => {
    it('hat kein Typband und keine Schrittnummern', () => {
      expect(seite().querySelector('.content-type-indicator')).toBeNull();
      expect(seite().querySelector('.step-indicator')).toBeNull();
      expect(seite().querySelector('.optional-toggle')).toBeNull();
    });

    it('zeigt die Qualitaetszeile mit dem Info-Symbol, anfangs zugeklappt', () => {
      expect(seite().querySelector('.hilfe-zeile')!.textContent).toContain('Schreib so, dass auch eine unentschiedene Nachbarin mitgeht.');
      expect(seite().querySelector('.hilfe-panel')).toBeNull();

      (seite().querySelector('.erklaerung-umschalter') as HTMLButtonElement).click();
      fixture.detectChanges();

      expect(seite().querySelector('.hilfe-panel')!.textContent).toContain('Nimmt die Sorge hinter der Aussage ernst');
    });

    it('zeigt hinter dem Info-Symbol die Schreibregeln, die das Speichern nicht sperren', () => {
      (seite().querySelector('.erklaerung-umschalter') as HTMLButtonElement).click();
      // Ein Titel als Frage widerspricht dem Beispiel in der Hilfe, gespeichert werden darf er trotzdem
      component.commentaryForm.patchValue({ title: 'Lohnt sich die Wärmepumpe im Altbau?', text: 'Ein ausreichend langer Text.' });
      fixture.detectChanges();

      expect(seite().querySelectorAll('.schreibregeln li').length).toBe(6);
      expect(seite().querySelector('.titel-beispiele')).toBeTruthy();
      expect((seite().querySelector('.submit-btn') as HTMLButtonElement).disabled).toBeFalse();
    });

    it('beschriftet Titel und Kommentar mit je einem Pflichtzeichen', () => {
      const labels = Array.from(seite().querySelectorAll('mat-label')).map((l) => l.textContent!.trim());
      expect(labels).toContain('Titel');
      expect(labels).toContain('Dein Text');
      expect(seite().textContent).not.toContain('Haupttext');
      expect(seite().textContent).not.toContain('Titel*');
    });

    it('fragt im Titelfeld nach dem Punkt in einem Satz', () => {
      const input: HTMLTextAreaElement = seite().querySelector('textarea#title')!;
      expect(input.placeholder).toBe('Was ist der Punkt? Ein Satz.');
    });

    it('zeigt über dem Absende-Knopf den CC0-Hinweis mit Links auf CC0 und die Nutzungsbedingungen (#415)', () => {
      erwarteCc0Hinweis(seite());
    });

    it('beschriftet den Knopf mit "Antwort speichern" und zeigt kein Info-Icon an der Vorschau', () => {
      expect(seite().querySelector('.submit-btn')!.textContent).toContain('Antwort speichern');
      expect(seite().querySelector('.preview-header mat-icon')).toBeNull();
    });
  });

  describe('Entwurf über einen App-Wechsel (E1)', () => {
    const anmelden = (userId = 'kim-1') =>
      TestBed.inject(AuthService).setUserInfo({ isAuthenticated: true, userId, userName: 'Kim', claims: null });
    const schreibbereit = () => {
      anmelden();
      TestBed.inject(Art9EinwilligungZustand).setzen('eingewilligt');
    };
    const ausblenden = () => {
      spyOnProperty(document, 'visibilityState', 'get').and.returnValue('hidden');
      document.dispatchEvent(new Event('visibilitychange'));
    };

    afterEach(() => sessionStorage.removeItem(KOMMENTAR_ENTWURF_SCHLUESSEL));

    it('sichert beim Ausblenden in den sessionStorage', () => {
      schreibbereit();
      aussageAusAdresse('Wärmepumpen sind zu teuer');
      ausfuellen();

      ausblenden();

      const roh = JSON.parse(sessionStorage.getItem(KOMMENTAR_ENTWURF_SCHLUESSEL)!);
      expect(roh.werte.text).toBe('Ein ausreichend langer Text.');
      expect(roh.aussage).toBe('Wärmepumpen sind zu teuer');
      expect(JSON.stringify(roh)).not.toContain('kim-1');
    });

    it('holt ihn nach dem Neuladen zurück, sobald die Anmeldung feststeht', () => {
      kommentarEntwurfSichern(
        { title: 'Eigener Titel', text: 'Ein ausreichend langer Text.', kurz: '', lang: '', zweck: null, stil: null },
        '',
        'kim-1',
      );
      fixture = TestBed.createComponent(AddCommentaryComponent);
      component = fixture.componentInstance;
      fixture.detectChanges();

      anmelden();

      expect(component.commentaryForm.value.text).toBe('Ein ausreichend langer Text.');
      expect(component.commentaryForm.value.title).toBe('Eigener Titel');
      expect(component.zeigtMehrAngaben).toBeFalse();
    });

    it('klappt "Mehr Angaben" auf, wenn der Entwurf dort etwas hat', () => {
      kommentarEntwurfSichern(
        { title: 'Eigener Titel', text: 'Ein ausreichend langer Text.', kurz: '', lang: '', zweck: null, stil: 'humorvoll' },
        '',
        'kim-1',
      );
      fixture = TestBed.createComponent(AddCommentaryComponent);
      component = fixture.componentInstance;
      fixture.detectChanges();

      anmelden();

      expect(component.commentaryForm.value.stil).toBe('humorvoll');
      expect(component.zeigtMehrAngaben).toBeTrue();
    });

    it('sichert nicht, wenn eine Vorlage im Formular steht', () => {
      schreibbereit();
      component.vorlageAnwenden({ id: 'v1', titel: 'Titel der Vorlage', text: 'Text der Vorlage hier.' });
      component.vorlage = { id: 'v1', titel: 'Titel der Vorlage', text: 'Text der Vorlage hier.' };

      ausblenden();

      expect(sessionStorage.getItem(KOMMENTAR_ENTWURF_SCHLUESSEL)).toBeNull();
    });

    it('führt einen zurückgeholten, unveränderten Titelvorschlag weiter nach', () => {
      kommentarEntwurfSichern(
        { title: 'Erster Satz hier.', text: 'Erster Satz hier. Und mehr.', kurz: '', lang: '', zweck: null, stil: null },
        '',
        'kim-1',
      );
      fixture = TestBed.createComponent(AddCommentaryComponent);
      component = fixture.componentInstance;
      fixture.detectChanges();
      anmelden();

      component.commentaryForm.get('text')!.setValue('Neuer Anfang. Und mehr.');
      expect(component.commentaryForm.value.title).toBe('Neuer Anfang.');
    });

    it('löscht ihn nach dem Speichern und beim Leeren', () => {
      schreibbereit();
      ausfuellen();
      ausblenden();
      expect(sessionStorage.getItem(KOMMENTAR_ENTWURF_SCHLUESSEL)).not.toBeNull();

      speichernMit();
      component.speichern();
      expect(sessionStorage.getItem(KOMMENTAR_ENTWURF_SCHLUESSEL)).toBeNull();

      kommentarEntwurfSichern({ title: 'T', text: 'Text', kurz: '', lang: '', zweck: null, stil: null }, '', 'kim-1');
      component.leeren();
      expect(sessionStorage.getItem(KOMMENTAR_ENTWURF_SCHLUESSEL)).toBeNull();
    });

    it('löscht ihn nach dem Zustimmen und sichert danach nicht wieder', fakeAsync(() => {
      schreibbereit();
      spyOn(TestBed.inject(CommentaryService), 'addCommentary').and.returnValue(
        of({ id: 'k-fremd', vorhanden: { eigen: false }, verknuepft: false } as AddCommentaryResponse),
      );
      spyOn(TestBed.inject(VotingService), 'setLike').and.returnValue(of({ content_id: 'k-fremd', vote_type: 'like', message: 'ok' }));
      ausfuellen();
      aussageAusAdresse('Wärmepumpen sind zu teuer', ID);
      component.speichern();
      flush();
      kommentarEntwurfSichern({ title: 'T', text: 'Text', kurz: '', lang: '', zweck: null, stil: null }, 'Wärmepumpen sind zu teuer', 'kim-1');

      component.zustimmen();
      flush();
      expect(sessionStorage.getItem(KOMMENTAR_ENTWURF_SCHLUESSEL)).toBeNull();

      ausblenden();
      expect(sessionStorage.getItem(KOMMENTAR_ENTWURF_SCHLUESSEL)).toBeNull();

      // Ein neuer Text verwirft den vorhandenen: Er darf wieder Entwurf werden (Review #686).
      component.commentaryForm.get('text')!.setValue('Ein ganz neuer, eigener Kommentartext.');
      document.dispatchEvent(new Event('visibilitychange'));
      expect(JSON.parse(sessionStorage.getItem(KOMMENTAR_ENTWURF_SCHLUESSEL)!).werte.text).toBe(
        'Ein ganz neuer, eigener Kommentartext.',
      );
    }));

    it('löscht ihn nach dem Nehmen und sichert danach nicht wieder; nach dem Leeren wieder', fakeAsync(() => {
      schreibbereit();
      spyOn(TestBed.inject(CommentaryService), 'addCommentary').and.returnValues(
        of({ id: 'k-alt', vorhanden: { eigen: true }, verknuepft: false } as AddCommentaryResponse),
        of({
          id: 'k-alt',
          vorhanden: { eigen: true },
          statement_id: ID,
          statement_text: 'Wärmepumpen sind zu teuer',
          verknuepft: true,
        } as AddCommentaryResponse),
      );
      ausfuellen();
      aussageAusAdresse('Wärmepumpen sind zu teuer', ID);
      component.speichern();
      flush();

      component.nehmen();
      flush();
      ausblenden();
      expect(sessionStorage.getItem(KOMMENTAR_ENTWURF_SCHLUESSEL)).toBeNull();

      component.leeren();
      ausfuellen();
      document.dispatchEvent(new Event('visibilitychange'));
      expect(sessionStorage.getItem(KOMMENTAR_ENTWURF_SCHLUESSEL)).not.toBeNull();
    }));
  });

  describe('Entwurf über einen Seitenwechsel in der App (Review 15.12.2026)', () => {
    const entwurf = () => sessionStorage.getItem(KOMMENTAR_ENTWURF_SCHLUESSEL);
    const einwilligungUrl = `${environment.baseUrl}/api/v1/art9-einwilligung`;
    const logoutUrl = `${environment.baseUrl}/api/auth/logout`;
    let auth: AuthService;
    let einwilligung: Art9EinwilligungService;
    let http: HttpTestingController;

    const anmelden = (userId = 'kim-1') =>
      auth.setUserInfo({ isAuthenticated: true, userId, userName: 'Kim', claims: null });
    const neuOeffnen = () => {
      fixture = TestBed.createComponent(AddCommentaryComponent);
      component = fixture.componentInstance;
      fixture.detectChanges();
    };

    beforeEach(() => {
      auth = TestBed.inject(AuthService);
      http = TestBed.inject(HttpTestingController);
      einwilligung = TestBed.inject(Art9EinwilligungService);
      einwilligung.starten();
      anmelden();
      TestBed.inject(Art9EinwilligungZustand).setzen('eingewilligt');
      ausfuellen();
    });

    afterEach(() => {
      fixture.destroy();
      sessionStorage.removeItem(KOMMENTAR_ENTWURF_SCHLUESSEL);
    });

    it('sichert beim Verlassen und füllt beim Wiederkommen', () => {
      fixture.destroy();
      expect(entwurf()).not.toBeNull();

      neuOeffnen();
      expect(component.commentaryForm.value.text).toBe('Ein ausreichend langer Text.');
    });

    const bestaetigen = () => {
      // Der echte Wechsel nähme den Karma-Runner mit
      spyOn(auth as unknown as { wechseln(ziel: string): void }, 'wechseln');
      http.expectOne(logoutUrl).flush({ redirectUrl: '/' });
    };
    const scheitern = () => http.expectOne(logoutUrl).error(new ProgressEvent('error'));

    it('löscht mit der Bestätigung und sichert beim Wechsel der Seite nichts neu', () => {
      auth.logout();
      window.dispatchEvent(new Event('pagehide'));
      expect(entwurf()).not.toBeNull(); // noch angemeldet

      bestaetigen();
      expect(entwurf()).toBeNull();
      window.dispatchEvent(new Event('pagehide'));
      fixture.destroy();
      expect(entwurf()).toBeNull();
    });

    it('löscht beim Abmelden auf einer anderen Seite; nach neuer Anmeldung geht es wieder', () => {
      fixture.destroy();
      auth.logout();
      bestaetigen();
      expect(entwurf()).toBeNull();

      anmelden();
      TestBed.inject(Art9EinwilligungZustand).setzen('eingewilligt');
      neuOeffnen();
      expect(component.commentaryForm.value.text).toBe('');
      ausfuellen();
      fixture.destroy();
      expect(entwurf()).not.toBeNull();
    });

    it('gescheitertes Abmelden: Der Text bleibt, im Formular und über einen Seitenwechsel', () => {
      auth.logout();
      scheitern();
      expect(component.commentaryForm.value.text).toBe('Ein ausreichend langer Text.');

      fixture.destroy();
      neuOeffnen();
      expect(component.commentaryForm.value.text).toBe('Ein ausreichend langer Text.');
    });

    it('gescheitertes Abmelden, dann ein anderes Konto: Es sieht den Entwurf nicht', () => {
      auth.logout();
      scheitern();
      fixture.destroy();
      expect(entwurf()).not.toBeNull();

      anmelden('bo-2');
      expect(entwurf()).toBeNull();
      neuOeffnen();
      expect(component.commentaryForm.value.text).toBe('');
    });

    /** Was beim 401 passiert: Interceptor und Einwilligungsdienst räumen auf, dann kommt der Fehler. */
    const sitzungLaeuftAb = () => {
      spyOn(TestBed.inject(CommentaryService), 'addCommentary').and.callFake(() => {
        auth.setUserInfo({ isAuthenticated: false, userId: null, userName: null, claims: null });
        return throwError(() => new HttpErrorResponse({ status: 401 }));
      });
      component.speichern();
    };

    it('Sitzung läuft beim Schreiben ab (401): Der Text bleibt, nur für dasselbe Konto', () => {
      sitzungLaeuftAb();
      fixture.destroy();
      expect(entwurf()).not.toBeNull();

      anmelden();
      TestBed.inject(Art9EinwilligungZustand).setzen('eingewilligt');
      neuOeffnen();
      expect(component.commentaryForm.value.text).toBe('Ein ausreichend langer Text.');
    });

    it('Sitzung abgelaufen, dann ein anderes Konto: Es sieht den Entwurf nicht', () => {
      sitzungLaeuftAb();
      fixture.destroy();
      expect(entwurf()).not.toBeNull();

      anmelden('bo-2');
      expect(entwurf()).toBeNull();
      neuOeffnen();
      expect(component.commentaryForm.value.text).toBe('');
    });

    it('sichert nach dem Widerruf nichts neu', () => {
      einwilligung.widerrufen().subscribe();
      http.expectOne((a) => a.method === 'DELETE' && a.url === einwilligungUrl).flush(null);

      fixture.destroy();
      expect(entwurf()).toBeNull();
    });

    it('löscht beim Widerruf auf einer anderen Seite', () => {
      fixture.destroy();
      expect(entwurf()).not.toBeNull();

      einwilligung.widerrufen().subscribe();
      http.expectOne((a) => a.method === 'DELETE' && a.url === einwilligungUrl).flush(null);
      expect(entwurf()).toBeNull();
    });

    it('sichert den Text nicht unter einem anderen Konto', () => {
      anmelden('bo-2');
      TestBed.inject(Art9EinwilligungZustand).setzen('eingewilligt');

      fixture.destroy();
      expect(entwurf()).toBeNull();
    });

    it('sichert nichts, solange der Stand der Einwilligung unbekannt ist', () => {
      TestBed.inject(Art9EinwilligungZustand).setzen('unbekannt');

      fixture.destroy();
      expect(entwurf()).toBeNull();
    });

    it('löscht einen liegenden Entwurf, wenn erst ein 403 die fehlende Einwilligung meldet', () => {
      window.dispatchEvent(new Event('pagehide'));
      expect(entwurf()).not.toBeNull();
      TestBed.inject(Art9EinwilligungZustand).setzen('fehlt');

      fixture.destroy();
      expect(entwurf()).toBeNull();
    });

    it('lässt ihn liegen, wenn nur die Zustimmung zu den Nutzungsbedingungen fehlt', () => {
      window.dispatchEvent(new Event('pagehide'));
      TestBed.inject(Art9EinwilligungZustand).setzen('fehlt');
      TestBed.inject(Art9EinwilligungZustand).nbSetzen(true);

      fixture.destroy();
      expect(entwurf()).not.toBeNull();
    });

    it('lässt ihn liegen, wenn die Seite zugeht, bevor die Anmeldung feststeht', () => {
      fixture.destroy();
      const vorher = entwurf();
      (auth as unknown as { userInfoSubject: { next(wert: null): void } }).userInfoSubject.next(null);
      sessionStorage.setItem(KOMMENTAR_ENTWURF_SCHLUESSEL, vorher!);
      neuOeffnen();

      fixture.destroy();
      expect(entwurf()).toBe(vorher);
    });

    it('löscht nach einem späten Erfolg nur den gespeicherten Text', () => {
      const antwort = new Subject<AddCommentaryResponse>();
      spyOn(TestBed.inject(CommentaryService), 'addCommentary').and.returnValue(antwort);
      component.speichern();
      fixture.destroy();
      expect(entwurf()).not.toBeNull();
      const gespeichert = entwurf()!;

      const anderer = gespeichert.replaceAll('Ein ausreichend langer Text.', 'Ein ganz anderer Text dazu.');
      sessionStorage.setItem(KOMMENTAR_ENTWURF_SCHLUESSEL, anderer);
      antwort.next({ id: 'k-1' } as AddCommentaryResponse);
      expect(entwurf()).toBe(anderer);
    });

    it('löscht den Entwurf, wenn der Erfolg erst nach dem Verlassen kommt', () => {
      const antwort = new Subject<AddCommentaryResponse>();
      spyOn(TestBed.inject(CommentaryService), 'addCommentary').and.returnValue(antwort);
      component.speichern();
      fixture.destroy();

      antwort.next({ id: 'k-1' } as AddCommentaryResponse);
      expect(entwurf()).toBeNull();
    });

    it('sichert nach dem Speichern nichts neu', () => {
      speichernMit();
      component.speichern();

      fixture.destroy();
      expect(entwurf()).toBeNull();
    });

    it('lässt den Entwurf zu einer anderen Aussage liegen, wenn ein leeres Formular zugeht', () => {
      fixture.destroy();
      neuOeffnen();
      component.commentaryForm.reset();
      aussageAusAdresse('Wärmepumpen sind zu teuer');

      fixture.destroy();
      expect(entwurf()).not.toBeNull();
    });
  });

  describe('Titel unter dem Text, vorbelegt (E2)', () => {
    const titel = () => component.commentaryForm.get('title')!;
    const text = () => component.commentaryForm.get('text')!;

    it('steht unter dem Kommentarfeld', () => {
      const kommentar = seite().querySelector('textarea#text')!;
      const titelFeld = seite().querySelector('textarea#title')!;
      expect(kommentar.compareDocumentPosition(titelFeld) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    });

    it('belegt den Titel mit dem ersten Satz vor und führt ihn beim Schreiben nach', () => {
      text().setValue('Wärmepumpen lohnen sich. Auch');
      expect(titel().value).toBe('Wärmepumpen lohnen sich.');

      text().setValue('Wärmepumpen lohnen sich im Altbau. Auch dort.');
      expect(titel().value).toBe('Wärmepumpen lohnen sich im Altbau.');
    });

    it('lässt einen geänderten Titel stehen', () => {
      text().setValue('Wärmepumpen lohnen sich. Auch');
      titel().setValue('Mein eigener Titel');

      text().setValue('Ganz anderer Text hier. Noch mehr.');
      expect(titel().value).toBe('Mein eigener Titel');
    });

    it('überschreibt keinen Titel aus der Vorlage', () => {
      component.vorlageAnwenden({ id: 'v1', titel: 'Titel der Vorlage', text: 'Text der Vorlage hier.' } as any);
      text().setValue('Neuer Text. Weiter.');
      expect(titel().value).toBe('Titel der Vorlage');
    });

    it('schlägt nach dem Leeren wieder vor', () => {
      text().setValue('Erster Satz hier. Zweiter.');
      titel().setValue('Eigener');
      component.leeren();

      text().setValue('Neuer erster Satz. Mehr.');
      expect(titel().value).toBe('Neuer erster Satz.');
    });
  });

  describe('Titel und Kartenbezug', () => {
    it('ist zweizeilig, waechst mit und bricht bei Enter nicht um', () => {
      const titel: HTMLTextAreaElement = seite().querySelector('textarea#title')!;
      expect(titel.hasAttribute('cdktextareaautosize')).toBeTrue();
      expect(titel.getAttribute('cdkautosizeminrows')).toBe('2');

      const enter = new KeyboardEvent('keydown', { key: 'Enter', cancelable: true, bubbles: true });
      titel.dispatchEvent(enter);
      expect(enter.defaultPrevented).toBeTrue();
    });

    it('zeigt Streifen in der Typfarbe und das Typ-Emoji vor der Hilfezeile', () => {
      const bereich: HTMLElement = seite().querySelector('.formular-bereich')!;
      expect(bereich.style.getPropertyValue('--typ-farbe')).toBe('var(--karte-kommentar)');
      expect(seite().querySelector('.hilfe-emoji')!.textContent!.trim()).toBe('💬');
    });
  });

  describe('Grenzen und Zaehler', () => {
    // Titel = Behauptung in einem Satz. Das Limit ist auf die Titelbox der
    // Suchkarte ausgemessen und muss mit dem Backend-Modell uebereinstimmen.
    it('begrenzt den Titel auf 120 und den Kommentar auf 500 Zeichen', () => {
      for (const [feld, limit] of [['title', 120], ['text', 500]] as const) {
        const control = component.commentaryForm.get(feld)!;
        control.setValue('a'.repeat(limit));
        expect(control.hasError('maxlength')).withContext(feld).toBeFalse();
        control.setValue('a'.repeat(limit + 1));
        expect(control.hasError('maxlength')).withContext(feld).toBeTrue();
      }
      expect((seite().querySelector('textarea#title') as HTMLTextAreaElement).maxLength).toBe(120);
      expect((seite().querySelector('textarea#text') as HTMLTextAreaElement).maxLength).toBe(500);
    });

    // Geschwaetzigkeit 09.12.: der Zaehler erst ab 80 % sichtbar, die Grenze hoeren Screenreader immer
    it('zaehlt "x / max" erst ab 80 % sichtbar, die Grenze steht vorher nur für Screenreader', () => {
      component.commentaryForm.patchValue({ title: 'abc', text: 'abcdefghij' });
      fixture.detectChanges();

      const zaehler = () => Array.from(seite().querySelectorAll('mat-hint.zaehler'));
      // sichtbarer Text ohne die nur vorgelesenen Teile („Höchstens N Zeichen“, „ Zeichen“ nach der Zahl)
      const sichtbar = () =>
        zaehler()
          .map((h) => {
            const kopie = h.cloneNode(true) as HTMLElement;
            kopie.querySelectorAll('.cdk-visually-hidden').forEach((v) => v.remove());
            return kopie.textContent!.trim();
          })
          .filter((t) => t !== '');
      expect(sichtbar()).toEqual([]);
      const verborgen = zaehler().map((h) => h.querySelector('.cdk-visually-hidden')?.textContent?.trim());
      expect(verborgen).toContain('Höchstens 120 Zeichen');
      expect(verborgen).toContain('Höchstens 500 Zeichen');
      // Die Grenze ist am Feld beschrieben (mat-hint landet in aria-describedby)
      const text = seite().querySelector('textarea#text')!;
      const beschreibung = (text.getAttribute('aria-describedby') ?? '').split(' ').map((id) => document.getElementById(id)?.textContent ?? '').join(' ');
      expect(beschreibung).toContain('Höchstens 500 Zeichen');

      component.commentaryForm.patchValue({ title: 'a'.repeat(96), text: 'a'.repeat(400) });
      fixture.detectChanges();
      expect(sichtbar()).toContain('96 / 120');
      expect(sichtbar()).toContain('400 / 500');
      // vorgelesen mit Einheit (Review #963)
      expect(document.getElementById(text.getAttribute('aria-describedby')!.split(' ').find((id) => document.getElementById(id)?.classList.contains('zaehler'))!)?.textContent).toContain('400 / 500 Zeichen');
    });

    it('sagt bis 280 Zeichen "passt auf Mastodon/Bluesky/X", darueber "zu lang", ohne Fehler', () => {
      component.commentaryForm.patchValue({ text: 'a'.repeat(280) });
      fixture.detectChanges();
      expect(seite().querySelector('.plattform-hinweis')!.textContent).toContain('passt auf Mastodon/Bluesky/X');

      component.commentaryForm.patchValue({ text: 'a'.repeat(281) });
      fixture.detectChanges();
      const hinweis = seite().querySelector('.plattform-hinweis')!;
      expect(hinweis.textContent).toContain('zu lang für Mastodon/Bluesky/X');
      expect(component.commentaryForm.get('text')!.valid).toBeTrue();
    });

    it('laesst das Kommentarfeld mitwachsen', () => {
      expect(seite().querySelector('textarea#text')!.hasAttribute('cdktextareaautosize')).toBeTrue();
    });
  });

  describe('Speichern', () => {
    it('schickt Titel, Text, Herkunft und Zweck, ohne Kurz, Lang und Stil, wenn sie leer sind', fakeAsync(() => {
      const hinzufuegen = speichernMit();
      ausfuellen();

      component.speichern();
      flush();

      const anfrage: AddCommentaryRequest = hinzufuegen.calls.mostRecent().args[0];
      expect(anfrage.commentary).toEqual({
        title: 'Wärmepumpe lohnt sich im Altbau',
        text: 'Ein ausreichend langer Text.',
        zweck: 'kommentarspalte',
        references: [],
      });
      expect('long_text' in anfrage.commentary).toBeFalse();
      expect(anfrage.statement_id).toBeUndefined();
      expect(anfrage.statement_text).toBeUndefined();
    }));

    it('speichert eingefuegte Umbrueche im Titel als Leerzeichen', fakeAsync(() => {
      const hinzufuegen = speichernMit();
      ausfuellen();
      component.commentaryForm.patchValue({ title: 'Wärmepumpen\nlohnen sich\r\n im Altbau' });

      component.speichern();
      flush();

      expect(hinzufuegen.calls.mostRecent().args[0].commentary.title).toBe('Wärmepumpen lohnen sich im Altbau');
    }));

    it('meldet nach dem Speichern ID, Aussage und Verknuepfung', fakeAsync(() => {
      speichernMit();
      const erfolg = spyOn(component.success, 'emit');
      ausfuellen();

      component.speichern();
      flush();

      expect(erfolg).toHaveBeenCalledOnceWith({ id: 'k-1', aussage: { id: '', text: '' }, verknuepft: true });
    }));

    it('überlässt neue Meilensteine nach dem Speichern der Seite „Gespeichert“: keine Snackbar darüber', fakeAsync(() => {
      speichernMit();
      const pruefen = spyOn(TestBed.inject(MeilensteinHinweisService), 'pruefen');
      ausfuellen();

      component.speichern();
      flush();

      expect(pruefen).not.toHaveBeenCalled();
    }));

    it('nennt neue Meilensteine als Hinweis, wenn das Formular während des Speicherns verlassen wurde', fakeAsync(() => {
      const antwort = new Subject<any>();
      spyOn(TestBed.inject(CommentaryService), 'addCommentary').and.returnValue(antwort);
      const pruefen = spyOn(TestBed.inject(MeilensteinHinweisService), 'pruefen');
      ausfuellen();
      component.speichern();
      flush();

      fixture.destroy();
      antwort.next({ id: 'k-1' });

      expect(pruefen).toHaveBeenCalledTimes(1);
    }));

    // UX-Review B4: ohne Einwilligung kein "versuche es erneut", der Hinweiskasten sagt es
    it('zeigt bei fehlender Einwilligung (403) keine Fehlermeldung und behaelt die Eingaben', fakeAsync(() => {
      spyOn(TestBed.inject(CommentaryService), 'addCommentary').and.returnValue(throwError(() => ({ status: 403, error: { detail: 'art9_einwilligung_fehlt' } })));
      ausfuellen();

      component.speichern();
      flush();
      fixture.detectChanges();

      expect(component.fehler).toBeNull();
      expect(seite().querySelector('.speicher-fehler')).toBeNull();
      expect(component.speichert).toBeFalse();
      expect(component.commentaryForm.value.title).toBe('Wärmepumpe lohnt sich im Altbau');
    }));

    it('behaelt bei einem Fehler die Eingaben, und "Erneut versuchen" speichert dasselbe noch einmal', fakeAsync(() => {
      const hinzufuegen = spyOn(TestBed.inject(CommentaryService), 'addCommentary').and.returnValues(
        throwError(() => new Error('500')),
        of({ id: 'k-1' } as AddCommentaryResponse),
      );
      const erfolg = spyOn(component.success, 'emit');
      ausfuellen();

      component.speichern();
      flush();
      fixture.detectChanges();

      expect(seite().querySelector('.speicher-fehler')!.textContent).toContain(SPEICHERN_FEHLGESCHLAGEN);
      // Knapp auch in der Leiste: am Handy laege die Meldung im Formular hinter ihr.
      expect(seite().querySelector('app-formular-leiste .leiste-fehler')!.textContent).toContain('Speichern hat nicht geklappt.');
      expect(component.commentaryForm.value.title).toBe('Wärmepumpe lohnt sich im Altbau');
      const knopf: HTMLButtonElement = seite().querySelector('.submit-btn')!;
      expect(knopf.textContent).toContain('Erneut versuchen');

      knopf.click();
      flush();

      expect(hinzufuegen).toHaveBeenCalledTimes(2);
      expect(hinzufuegen.calls.argsFor(1)[0]).toEqual(hinzufuegen.calls.argsFor(0)[0]);
      expect(erfolg).toHaveBeenCalledOnceWith(jasmine.objectContaining({ id: 'k-1' }));
    }));
  });

  describe('Antwort auf eine Aussage', () => {
    function antwortAuf(): AntwortAufComponent {
      return fixture.debugElement.query((el) => el.componentInstance instanceof AntwortAufComponent)
        .componentInstance;
    }

    it('schickt die Aussage aus der Adresse per ID', fakeAsync(() => {
      const hinzufuegen = speichernMit({ statement_id: ID, verknuepft: true });
      aussageAusAdresse('Wärmepumpen sind zu teuer', ID);
      ausfuellen();

      component.speichern();
      flush();

      const anfrage: AddCommentaryRequest = hinzufuegen.calls.mostRecent().args[0];
      expect(anfrage.statement_id).toBe(ID);
      // Der Text geht mit (Vormoderation: verborgene Suchanfrage, aussageFuerAnfrage).
      expect(anfrage.statement_text).toBe('Wärmepumpen sind zu teuer');
      expect(seite().querySelector('.gewaehlt-karte')).toBeTruthy();
    }));

    it('schickt nur den Text, wenn die Aussage keine gueltige ID hat', fakeAsync(() => {
      const hinzufuegen = speichernMit();
      aussageAusAdresse('Wärmepumpen sind zu teuer', 'None');
      ausfuellen();

      component.speichern();
      flush();

      const anfrage: AddCommentaryRequest = hinzufuegen.calls.mostRecent().args[0];
      expect(anfrage.statement_id).toBeUndefined();
      expect(anfrage.statement_text).toBe('Wärmepumpen sind zu teuer');
    }));

    it('schickt nichts, wenn die gewaehlte Aussage entfernt wurde', fakeAsync(() => {
      const hinzufuegen = speichernMit();
      aussageAusAdresse('Wärmepumpen sind zu teuer', ID);
      antwortAuf().entfernen();
      ausfuellen();

      component.speichern();
      flush();

      const anfrage: AddCommentaryRequest = hinzufuegen.calls.mostRecent().args[0];
      expect(anfrage.statement_id).toBeUndefined();
      expect(anfrage.statement_text).toBeUndefined();
    }));

    it('legt beim Oeffnen und Tippen keine Aussage an', () => {
      const http = TestBed.inject(HttpTestingController);

      aussageAusAdresse('Wärmepumpen sind zu teuer');
      const feld: HTMLTextAreaElement = seite().querySelector('.antwort-eingabe')!;
      feld.value = 'Ganz andere Aussage';
      feld.dispatchEvent(new Event('input'));
      feld.dispatchEvent(new Event('blur'));

      http.expectNone((r) => r.url.includes('/statement/addStatement') || r.url.includes('addReplysuggestion'));
      expect(component.aussage).toEqual({ id: '', text: 'Ganz andere Aussage' });
    });

    it('reicht eine gescheiterte Verknuepfung an die Ergebnisseite weiter', fakeAsync(() => {
      speichernMit({ verknuepft: false });
      const erfolg = spyOn(component.success, 'emit');
      aussageAusAdresse('Wärmepumpen sind zu teuer', ID);
      ausfuellen();

      component.speichern();
      flush();

      expect(erfolg).toHaveBeenCalledOnceWith({
        id: 'k-1',
        aussage: { id: ID, text: 'Wärmepumpen sind zu teuer' },
        verknuepft: false,
      });
    }));
  });

  describe('Validierungsfehler', () => {
    it('zeigt bei 422 die Meldung des Backends knapp, ohne "Erneut versuchen"', fakeAsync(() => {
      spyOn(TestBed.inject(CommentaryService), 'addCommentary').and.returnValue(
        throwError(
          () =>
            new HttpErrorResponse({
              status: 422,
              error: { detail: [{ msg: 'Value error, Die Aussage braucht mindestens 10 Zeichen', loc: ['body'] }] },
            }),
        ),
      );
      ausfuellen();

      component.speichern();
      flush();
      fixture.detectChanges();

      expect(seite().querySelector('app-formular-leiste .leiste-fehler')!.textContent!.trim()).toBe(
        'Die Aussage braucht mindestens 10 Zeichen',
      );
      expect(seite().querySelector('app-formular-leiste .submit-btn')!.textContent).not.toContain('Erneut versuchen');
    }));
  });

  describe('Antwort auf: Ergebnis und Mindestlaenge', () => {
    function tippeAussage(text: string): void {
      const feld: HTMLTextAreaElement = seite().querySelector('.antwort-eingabe')!;
      feld.value = text;
      feld.dispatchEvent(new Event('input'));
      fixture.detectChanges();
    }

    it('sperrt Speichern bei 1-9 Zeichen Aussage ohne Auswahl, leer ist erlaubt', fakeAsync(() => {
      const hinzufuegen = speichernMit();
      ausfuellen();

      tippeAussage('Windrad');
      expect(component.aussageZuKurz).toBeTrue();
      expect((seite().querySelector('app-formular-leiste .submit-btn') as HTMLButtonElement).disabled).toBeTrue();
      component.speichern();
      flush();
      expect(hinzufuegen).not.toHaveBeenCalled();

      tippeAussage('');
      expect(component.aussageZuKurz).toBeFalse();
      expect((seite().querySelector('app-formular-leiste .submit-btn') as HTMLButtonElement).disabled).toBeFalse();
    }));

    it('meldet die tatsaechlich verknuepfte Aussage aus der Antwort', fakeAsync(() => {
      speichernMit({ statement_id: ID, statement_text: 'Wärmepumpen sind viel zu teuer!', verknuepft: true });
      const erfolg = spyOn(component.success, 'emit');
      ausfuellen();
      tippeAussage('Wärmepumpen sind zu teuer');

      component.speichern();
      flush();

      expect(erfolg).toHaveBeenCalledOnceWith({
        id: 'k-1',
        aussage: { id: ID, text: 'Wärmepumpen sind viel zu teuer!' },
        verknuepft: true,
      });
    }));

    it('meldet eine neu angelegte Aussage nur, wenn der Server es sagt (#617)', fakeAsync(() => {
      speichernMit({ statement_id: ID, statement_text: 'Wärmepumpen sind zu teuer', verknuepft: true, aussage_neu: true });
      const erfolg = spyOn(component.success, 'emit');
      ausfuellen();
      tippeAussage('Wärmepumpen sind zu teuer');

      component.speichern();
      flush();

      expect(erfolg).toHaveBeenCalledOnceWith(jasmine.objectContaining({ aussageNeu: true }));
    }));

    it('behandelt ein fehlendes verknuepft wie false, wenn eine Aussage mitging', fakeAsync(() => {
      speichernMit({});
      const erfolg = spyOn(component.success, 'emit');
      ausfuellen();
      tippeAussage('Wärmepumpen sind zu teuer');

      component.speichern();
      flush();

      expect(erfolg).toHaveBeenCalledOnceWith(jasmine.objectContaining({ verknuepft: false }));
    }));

    it('braucht ohne Aussage kein verknuepft in der Antwort', fakeAsync(() => {
      speichernMit({});
      const erfolg = spyOn(component.success, 'emit');
      ausfuellen();

      component.speichern();
      flush();

      expect(erfolg).toHaveBeenCalledOnceWith(jasmine.objectContaining({ verknuepft: true }));
    }));
  });

  describe('Dublette', () => {
    it('Dublette ohne Aussage: bleibt im Formular, zeigt den Hinweis mit Link, meldet keinen Erfolg', fakeAsync(() => {
      speichernMit({ id: 'k-alt', vorhanden: {}, verknuepft: false });
      const erfolg = spyOn(component.success, 'emit');
      const ansehen = spyOn(fixture.debugElement.injector.get(BeitragAnsehenService), 'oeffnen');
      ausfuellen();

      component.speichern();
      flush();
      fixture.detectChanges();

      expect(erfolg).not.toHaveBeenCalled();
      expect(component.responseId).toBe('');
      expect(seite().querySelector('.dubletten-hinweis')!.textContent).toContain('Es gibt schon eine sehr ähnliche Antwort von jemand anderem.');
      expect(seite().querySelector('app-formular-leiste .leiste-hinweis')!.textContent).toContain('Etwas sehr Ähnliches gibt es schon.');
      expect(component.commentaryForm.value.title).toBe('Wärmepumpe lohnt sich im Altbau');

      expect(component.vorhanden!.aussage).toBeNull();
      (seite().querySelector('.dublette-ansehen') as HTMLButtonElement).click();
      expect(ansehen).toHaveBeenCalledOnceWith('k-alt', 'commentary');
    }));

    it('fremde Dublette mit Aussage: nennt den anderen Autor und den Weg über die Karte', fakeAsync(() => {
      // Keine Aussage in der Antwort, obwohl eine mitgeschickt wurde: der vorhandene
      // Kommentar ist von jemand anderem und wurde nicht verknuepft (verknuepft: false).
      speichernMit({ id: 'k-alt', vorhanden: {}, verknuepft: false });
      const ansehen = spyOn(fixture.debugElement.injector.get(BeitragAnsehenService), 'oeffnen');
      ausfuellen();
      aussageAusAdresse('Wärmepumpen sind zu teuer');

      component.speichern();
      flush();
      fixture.detectChanges();

      const hinweis = seite().querySelector('.dubletten-hinweis')!.textContent!;
      expect(hinweis).toContain('Es gibt schon eine sehr ähnliche Antwort von jemand anderem.');
      expect(hinweis).toContain('Du kannst sie dieser Aussage später über die Karte zuordnen.');
      expect(component.vorhanden!.aussage).toBeNull();

      (seite().querySelector('.dublette-ansehen') as HTMLButtonElement).click();
      expect(ansehen).toHaveBeenCalledOnceWith('k-alt', 'commentary');
    }));

    it('eigene Dublette mit Aussage: verknuepft noch nichts, bietet Nehmen und Trotzdem speichern an', fakeAsync(() => {
      speichernMit({ id: 'k-alt', vorhanden: { eigen: true }, verknuepft: false });
      const erfolg = spyOn(component.success, 'emit');
      const ansehen = spyOn(fixture.debugElement.injector.get(BeitragAnsehenService), 'oeffnen');
      ausfuellen();
      aussageAusAdresse('Wärmepumpen sind zu teuer', ID);

      component.speichern();
      flush();
      fixture.detectChanges();

      expect(erfolg).not.toHaveBeenCalled();
      expect(component.responseId).toBe('');
      expect(component.vorhanden!.aussage).toBeNull();
      expect(seite().querySelector('.dubletten-hinweis')!.textContent).toContain(DUBLETTE_EIGEN_HINWEIS);
      expect(seite().querySelector('.dubletten-hinweis')!.textContent).not.toContain('verknüpft');
      expect(seite().querySelector('.dublette-zustimmen')).toBeNull();
      expect(seite().querySelector('.dublette-nehmen')).toBeTruthy();
      expect(seite().querySelector('.dublette-trotzdem')).toBeTruthy();

      (seite().querySelector('.dublette-ansehen') as HTMLButtonElement).click();
      expect(ansehen).toHaveBeenCalledOnceWith('k-alt', 'commentary');
    }));

    it('Nehmen mit Aussage: schickt vorhanden_nehmen und meldet den vorhandenen, jetzt verknuepft', fakeAsync(() => {
      const speichern = spyOn(TestBed.inject(CommentaryService), 'addCommentary').and.returnValues(
        of({ id: 'k-alt', vorhanden: { eigen: true }, verknuepft: false } as AddCommentaryResponse),
        of({
          id: 'k-alt',
          vorhanden: { eigen: true },
          statement_id: ID,
          statement_text: 'Wärmepumpen sind zu teuer',
          verknuepft: true,
        } as AddCommentaryResponse),
      );
      const gewaehlt = spyOn(component.vorhandenGewaehlt, 'emit');
      const erfolg = spyOn(component.success, 'emit');
      const stimme = spyOn(TestBed.inject(VotingService), 'setLike');
      const pruefen = spyOn(TestBed.inject(MeilensteinHinweisService), 'pruefen');
      ausfuellen();
      aussageAusAdresse('Wärmepumpen sind zu teuer', ID);
      component.speichern();
      flush();
      fixture.detectChanges();

      (seite().querySelector('.dublette-nehmen') as HTMLButtonElement).click();
      flush();
      fixture.detectChanges();

      const [erste, zweite] = speichern.calls.allArgs().map(([anfrage]) => anfrage as AddCommentaryRequest);
      expect(erste.vorhanden_nehmen).toBeUndefined();
      expect(zweite).toEqual({ ...erste, vorhanden_nehmen: 'k-alt' });
      expect(gewaehlt).toHaveBeenCalledOnceWith('k-alt');
      expect(pruefen).toHaveBeenCalledTimes(1);
      expect(stimme).not.toHaveBeenCalled();
      expect(erfolg).not.toHaveBeenCalled();
      expect(seite().querySelector('.dubletten-hinweis')!.textContent).toContain(
        'Diese Antwort gibt es schon – sie ist jetzt auch mit „Wärmepumpen sind zu teuer“ verknüpft.',
      );
      expect(seite().querySelector('.dublette-nehmen')).toBeNull();
      expect(seite().querySelector('.dublette-trotzdem')).toBeNull();
    }));

    it('Nehmen scheitert beim Verknuepfen: sagt es, die Entscheidung bleibt offen', fakeAsync(() => {
      spyOn(TestBed.inject(CommentaryService), 'addCommentary').and.returnValues(
        of({ id: 'k-alt', vorhanden: { eigen: true }, verknuepft: false } as AddCommentaryResponse),
        of({ id: 'k-alt', vorhanden: { eigen: true }, statement_text: null, verknuepft: false } as AddCommentaryResponse),
      );
      const gewaehlt = spyOn(component.vorhandenGewaehlt, 'emit');
      ausfuellen();
      aussageAusAdresse('Wärmepumpen sind zu teuer');
      component.speichern();
      flush();
      fixture.detectChanges();

      component.nehmen();
      flush();
      fixture.detectChanges();

      expect(gewaehlt).not.toHaveBeenCalled();
      expect(seite().querySelector('.entscheidungs-fehler')!.textContent).toContain(NEHMEN_FEHLGESCHLAGEN);
      expect(seite().querySelector('.dublette-nehmen')).toBeTruthy();
      expect(seite().querySelector('.dublette-trotzdem')).toBeTruthy();
    }));

    it('Nehmen scheitert mit 422: zeigt die Meldung des Backends', fakeAsync(() => {
      spyOn(TestBed.inject(CommentaryService), 'addCommentary').and.returnValues(
        of({ id: 'k-alt', vorhanden: { eigen: true }, verknuepft: false } as AddCommentaryResponse),
        throwError(
          () =>
            new HttpErrorResponse({
              status: 422,
              error: { detail: [{ msg: 'Value error, Die Aussage braucht mindestens 10 Zeichen' }] },
            }),
        ),
      );
      ausfuellen();
      aussageAusAdresse('Wärmepumpen sind zu teuer');
      component.speichern();
      flush();
      fixture.detectChanges();

      component.nehmen();
      flush();
      fixture.detectChanges();

      const fehler = seite().querySelector('.entscheidungs-fehler')!.textContent!;
      expect(fehler).toContain('Die Aussage braucht mindestens 10 Zeichen');
      expect(fehler).not.toContain(NEHMEN_FEHLGESCHLAGEN);
      expect(seite().querySelector('.dublette-nehmen')).toBeTruthy();
    }));

    it('Nehmen, aber der vorhandene ist weg: sagt es und laesst neu speichern', fakeAsync(() => {
      spyOn(TestBed.inject(CommentaryService), 'addCommentary').and.returnValues(
        of({ id: 'k-alt', vorhanden: { eigen: true }, verknuepft: false } as AddCommentaryResponse),
        throwError(() => new HttpErrorResponse({ status: 409 })),
      );
      const gewaehlt = spyOn(component.vorhandenGewaehlt, 'emit');
      ausfuellen();
      aussageAusAdresse('Wärmepumpen sind zu teuer');
      component.speichern();
      flush();
      fixture.detectChanges();

      component.nehmen();
      flush();
      fixture.detectChanges();

      expect(gewaehlt).not.toHaveBeenCalled();
      expect(component.vorhanden).toBeNull();
      expect(component.fehler).toBe(VORHANDEN_WEG);
      expect(component.commentaryForm.value.title).toBe('Wärmepumpe lohnt sich im Altbau');
      expect(seite().querySelector('app-formular-leiste .submit-btn')!.textContent).toContain('Antwort speichern');
    }));

    it('Nehmen findet inzwischen einen anderen vorhandenen: zeigt erst ihn, ohne Entscheidung', fakeAsync(() => {
      const speichern = spyOn(TestBed.inject(CommentaryService), 'addCommentary').and.returnValues(
        of({ id: 'k-alt', vorhanden: { eigen: true }, verknuepft: false } as AddCommentaryResponse),
        of({ id: 'k-anderer', vorhanden: { eigen: true }, verknuepft: false } as AddCommentaryResponse),
        of({
          id: 'k-anderer',
          vorhanden: { eigen: true },
          statement_text: 'Wärmepumpen sind zu teuer',
          verknuepft: true,
        } as AddCommentaryResponse),
      );
      const gewaehlt = spyOn(component.vorhandenGewaehlt, 'emit');
      ausfuellen();
      aussageAusAdresse('Wärmepumpen sind zu teuer');
      component.speichern();
      flush();

      component.nehmen();
      flush();
      fixture.detectChanges();

      expect(gewaehlt).not.toHaveBeenCalled();
      expect(component.vorhanden!.id).toBe('k-anderer');
      expect(component.offeneEntscheidung).toBeTrue();
      expect(component.vorhanden!.anfrage.vorhanden_nehmen).toBeUndefined();

      component.nehmen();
      flush();

      expect((speichern.calls.mostRecent().args[0] as AddCommentaryRequest).vorhanden_nehmen).toBe('k-anderer');
      expect(gewaehlt).toHaveBeenCalledOnceWith('k-anderer');
    }));

    it('nach Trotzdem speichern ein anderer eigener vorhandener: Nehmen schickt nur vorhanden_nehmen', fakeAsync(() => {
      const speichern = spyOn(TestBed.inject(CommentaryService), 'addCommentary').and.returnValues(
        of({ id: 'k-alt', vorhanden: { eigen: true }, verknuepft: false } as AddCommentaryResponse),
        of({ id: 'k-anderer', vorhanden: { eigen: true }, verknuepft: false } as AddCommentaryResponse),
        of({
          id: 'k-anderer',
          vorhanden: { eigen: true },
          statement_text: 'Wärmepumpen sind zu teuer',
          verknuepft: true,
        } as AddCommentaryResponse),
      );
      ausfuellen();
      aussageAusAdresse('Wärmepumpen sind zu teuer');
      component.speichern();
      flush();
      component.trotzdemSpeichern();
      flush();

      component.nehmen();
      flush();

      const nehmen = speichern.calls.mostRecent().args[0] as AddCommentaryRequest;
      // Beides zusammen lehnt das Backend mit 422 ab.
      expect(nehmen.trotz_dublette_von).toBeUndefined();
      expect(nehmen.vorhanden_nehmen).toBe('k-anderer');
      expect(component.vorhanden!.gewaehlt).toBe('genommen');
    }));

    it('waehrend Nehmen: Knoepfe gesperrt, Speichern dreht sich nicht', fakeAsync(() => {
      const verknuepfen = new Subject<AddCommentaryResponse>();
      spyOn(TestBed.inject(CommentaryService), 'addCommentary').and.returnValues(
        of({ id: 'k-alt', vorhanden: { eigen: true }, verknuepft: false } as AddCommentaryResponse),
        verknuepfen,
      );
      ausfuellen();
      aussageAusAdresse('Wärmepumpen sind zu teuer');
      component.speichern();
      flush();
      fixture.detectChanges();

      component.nehmen();
      fixture.detectChanges();

      expect(component.speichert).toBeFalse();
      expect(seite().querySelector('app-formular-leiste mat-spinner')).toBeNull();
      expect(seite().querySelector('.dublette-nehmen mat-spinner')).toBeTruthy();
      expect((seite().querySelector('.dublette-nehmen') as HTMLButtonElement).disabled).toBeTrue();
      expect((seite().querySelector('.dublette-trotzdem') as HTMLButtonElement).disabled).toBeTrue();
      expect((seite().querySelector('app-formular-leiste .submit-btn') as HTMLButtonElement).disabled).toBeTrue();

      verknuepfen.next({ id: 'k-alt', vorhanden: { eigen: true }, statement_text: 'Wärmepumpen sind zu teuer', verknuepft: true });
      verknuepfen.complete();
      flush();
      expect(component.nimmt).toBeFalse();
      expect(component.vorhanden!.gewaehlt).toBe('genommen');
    }));

    it('Nehmen mit zu kurzer Aussage: gesperrt, keine Anfrage', fakeAsync(() => {
      const speichern = speichernMit({ id: 'k-alt', vorhanden: { eigen: true }, verknuepft: false });
      ausfuellen();
      aussageAusAdresse('Wärmepumpen sind zu teuer');
      component.speichern();
      flush();
      fixture.detectChanges();

      const feld: HTMLTextAreaElement = seite().querySelector('.antwort-eingabe')!;
      feld.value = 'Windrad';
      feld.dispatchEvent(new Event('input'));
      fixture.detectChanges();

      expect(component.aussageZuKurz).toBeTrue();
      expect((seite().querySelector('.dublette-nehmen') as HTMLButtonElement).disabled).toBeTrue();
      component.nehmen();
      flush();
      expect(speichern).toHaveBeenCalledTimes(1);
      expect(component.vorhanden!.gewaehlt).toBeNull();
    }));

    it('nennt den Titel des vorhandenen Kommentars und bietet Zustimmen und Trotzdem speichern an', fakeAsync(() => {
      speichernMit({ id: 'k-alt', vorhanden: { titel: 'Wärmepumpen rechnen sich auch im Altbau' }, verknuepft: false });
      ausfuellen();

      component.speichern();
      flush();
      fixture.detectChanges();

      expect(seite().querySelector('.vorhanden-titel')!.textContent).toContain('Wärmepumpen rechnen sich auch im Altbau');
      expect(seite().querySelector('.dublette-zustimmen')!.textContent).toContain('Zustimmen');
      expect(seite().querySelector('.dublette-trotzdem')!.textContent).toContain('Trotzdem speichern');
    }));

    it('Zustimmen: gibt dem vorhandenen Kommentar eine Stimme, meldet sie und keinen Erfolg', fakeAsync(() => {
      speichernMit({ id: 'k-alt', vorhanden: {}, verknuepft: false });
      const stimme = spyOn(TestBed.inject(VotingService), 'setLike').and.returnValue(
        of({ content_id: 'k-alt', vote_type: 'like', message: 'ok' }),
      );
      const erfolg = spyOn(component.success, 'emit');
      const zugestimmt = spyOn(component.vorhandenGewaehlt, 'emit');
      ausfuellen();
      component.speichern();
      flush();
      fixture.detectChanges();

      (seite().querySelector('.dublette-zustimmen') as HTMLButtonElement).click();
      flush();
      fixture.detectChanges();

      expect(stimme).toHaveBeenCalledOnceWith('k-alt');
      expect(zugestimmt).toHaveBeenCalledOnceWith('k-alt');
      expect(erfolg).not.toHaveBeenCalled();
      expect(component.responseId).toBe('');
      expect(seite().querySelector('.dubletten-hinweis')!.textContent).toContain(ZUGESTIMMT_HINWEIS);
      expect(seite().querySelector('.dublette-zustimmen')).toBeNull();
      expect(seite().querySelector('.dublette-trotzdem')).toBeNull();
      expect(seite().querySelector('.dublette-ansehen')).toBeTruthy();
    }));

    it('Zustimmen scheitert: sagt es, das Formular bleibt, nichts wird gemeldet', fakeAsync(() => {
      speichernMit({ id: 'k-alt', vorhanden: {}, verknuepft: false });
      spyOn(TestBed.inject(VotingService), 'setLike').and.returnValue(
        throwError(() => new HttpErrorResponse({ status: 503 })),
      );
      const zugestimmt = spyOn(component.vorhandenGewaehlt, 'emit');
      ausfuellen();
      component.speichern();
      flush();
      fixture.detectChanges();

      component.zustimmen();
      flush();
      fixture.detectChanges();

      expect(zugestimmt).not.toHaveBeenCalled();
      expect(seite().querySelector('.entscheidungs-fehler')!.textContent).toContain(ZUSTIMMEN_FEHLGESCHLAGEN);
      expect(seite().querySelector('.dublette-zustimmen')).toBeTruthy();
    }));

    it('Trotzdem speichern: schickt dasselbe mit trotz_dublette_von und meldet den neuen Kommentar', fakeAsync(() => {
      const speichern = spyOn(TestBed.inject(CommentaryService), 'addCommentary').and.returnValues(
        of({ id: 'k-alt', vorhanden: {}, verknuepft: false } as AddCommentaryResponse),
        of({ id: 'k-neu', verknuepft: true } as AddCommentaryResponse),
      );
      const erfolg = spyOn(component.success, 'emit');
      ausfuellen();
      aussageAusAdresse('Wärmepumpen sind zu teuer');
      component.speichern();
      flush();
      fixture.detectChanges();

      (seite().querySelector('.dublette-trotzdem') as HTMLButtonElement).click();
      flush();
      fixture.detectChanges();

      const [erste, zweite] = speichern.calls.allArgs().map(([anfrage]) => anfrage as AddCommentaryRequest);
      expect(erste.trotz_dublette_von).toBeUndefined();
      expect(zweite).toEqual({ ...erste, trotz_dublette_von: 'k-alt' });
      expect(erfolg).toHaveBeenCalledOnceWith(jasmine.objectContaining({ id: 'k-neu' }));
      expect(component.vorhanden).toBeNull();
    }));

    it('verschwindet, sobald der Text geaendert wird: der Hinweis galt dem alten Text', fakeAsync(() => {
      speichernMit({ id: 'k-alt', vorhanden: {}, verknuepft: false });
      ausfuellen();
      component.speichern();
      flush();
      fixture.detectChanges();

      component.commentaryForm.patchValue({ text: 'Ein ganz anderer, eigener Text.' });
      fixture.detectChanges();

      expect(component.vorhanden).toBeNull();
      expect(seite().querySelector('.dubletten-hinweis')).toBeNull();
      expect(seite().querySelector('app-formular-leiste .leiste-fehler')).toBeNull();
    }));

    it('eigene Dublette: kein Zustimmen, aber Trotzdem speichern', fakeAsync(() => {
      speichernMit({ id: 'k-alt', vorhanden: { eigen: true }, verknuepft: false });
      ausfuellen();
      component.speichern();
      flush();
      fixture.detectChanges();

      expect(seite().querySelector('.dublette-zustimmen')).toBeNull();
      expect(seite().querySelector('.dublette-trotzdem')).toBeTruthy();
    }));

    it('eigene Dublette ohne Aussage: kein Zustimmen, ausserhalb des Fangkorbs auch kein Nehmen', fakeAsync(() => {
      speichernMit({ id: 'k-alt', vorhanden: { eigen: true }, verknuepft: false });
      ausfuellen();
      component.speichern();
      flush();
      fixture.detectChanges();

      expect(seite().querySelector('.dublette-zustimmen')).toBeNull();
      expect(seite().querySelector('.dublette-nehmen')).toBeNull();
      expect(seite().querySelector('.dublette-trotzdem')).toBeTruthy();
    }));

    it('eigene Dublette aus dem Fangkorb ohne Aussage: Nehmen meldet den vorhandenen ohne Stimme', fakeAsync(() => {
      const speichern = speichernMit({ id: 'k-alt', vorhanden: { eigen: true }, verknuepft: false });
      const stimme = spyOn(TestBed.inject(VotingService), 'setLike');
      const gewaehlt = spyOn(component.vorhandenGewaehlt, 'emit');
      const erfolg = spyOn(component.success, 'emit');
      component.vorbefuellung = { einwurfId: 'id-1', titel: 'Wärmepumpe lohnt sich im Altbau', url: null, kopf: {} as any };
      ausfuellen();
      component.speichern();
      flush();
      fixture.detectChanges();

      expect(seite().querySelector('.dublette-zustimmen')).toBeNull();
      (seite().querySelector('.dublette-nehmen') as HTMLButtonElement).click();
      fixture.detectChanges();

      expect(gewaehlt).toHaveBeenCalledOnceWith('k-alt');
      // Ohne Aussage gibt es nichts zu verknuepfen: kein zweiter Aufruf.
      expect(speichern).toHaveBeenCalledTimes(1);
      expect(stimme).not.toHaveBeenCalled();
      expect(erfolg).not.toHaveBeenCalled();
      expect(seite().querySelector('.dubletten-hinweis')!.textContent).toContain(GENOMMEN_HINWEIS);
      expect(seite().querySelector('.dublette-nehmen')).toBeNull();
      expect(seite().querySelector('.dublette-trotzdem')).toBeNull();
    }));

    it('liest nur den Hinweis als Statusmeldung vor, nicht die Knoepfe', fakeAsync(() => {
      speichernMit({ id: 'k-alt', vorhanden: {}, verknuepft: false });
      ausfuellen();
      component.speichern();
      flush();
      fixture.detectChanges();

      const status = seite().querySelector('.dubletten-hinweis [role="status"]')!;
      expect(status.textContent).toContain('Es gibt schon eine sehr ähnliche Antwort von jemand anderem.');
      expect(status.querySelector('.dublette-zustimmen, .dublette-trotzdem')).toBeNull();
    }));

    it('nach dem Zustimmen steht in der Leiste kein Fehler', fakeAsync(() => {
      speichernMit({ id: 'k-alt', vorhanden: {}, verknuepft: false });
      spyOn(TestBed.inject(VotingService), 'setLike').and.returnValue(
        of({ content_id: 'k-alt', vote_type: 'like', message: 'ok' }),
      );
      ausfuellen();
      component.speichern();
      flush();
      component.zustimmen();
      flush();
      fixture.detectChanges();

      expect(seite().querySelector('app-formular-leiste .leiste-fehler, app-formular-leiste .leiste-hinweis')).toBeNull();
      expect(seite().querySelector('app-formular-leiste .leiste-aktion')).toBeNull();
    }));

    it('Leiste: mit Wahl springt "Zur Auswahl" zum Kasten und nimmt den Fokus mit (#616)', fakeAsync(() => {
      speichernMit({ id: 'k-alt', vorhanden: {}, verknuepft: false });
      ausfuellen();
      component.speichern();
      flush();
      fixture.detectChanges();

      const aktion = seite().querySelector('app-formular-leiste .leiste-aktion') as HTMLButtonElement;
      expect(aktion.textContent!.trim()).toBe('Zur Auswahl');
      expect(seite().querySelector('app-formular-leiste .leiste-hinweis')!.getAttribute('role')).toBeNull();
      const scroll = spyOn(component.dublettenKasten!.nativeElement, 'scrollIntoView');
      aktion.click();

      expect(scroll).toHaveBeenCalled();
      expect(document.activeElement).toBe(seite().querySelector('.dublette-zustimmen'));
    }));

    it('Leiste: ohne Wahl (eigene, ohne Aussage) heisst der Link "Ansehen" und oeffnet den vorhandenen', fakeAsync(() => {
      speichernMit({ id: 'k-alt', vorhanden: { eigen: true }, verknuepft: false });
      const ansehen = spyOn(fixture.debugElement.injector.get(BeitragAnsehenService), 'oeffnen');
      ausfuellen();
      component.speichern();
      flush();
      fixture.detectChanges();

      const aktion = seite().querySelector('app-formular-leiste .leiste-aktion') as HTMLButtonElement;
      expect(aktion.textContent!.trim()).toBe('Ansehen');
      aktion.click();
      expect(ansehen).toHaveBeenCalledOnceWith('k-alt', 'commentary');
    }));

    it('Hauptknopf heisst bei offener Entscheidung "Trotzdem speichern"', fakeAsync(() => {
      speichernMit({ id: 'k-alt', vorhanden: { eigen: true }, verknuepft: false });
      ausfuellen();
      component.speichern();
      flush();
      fixture.detectChanges();

      expect(seite().querySelector('.submit-btn')!.textContent).toContain('Trotzdem speichern');
      // Kein zweiter Trotzdem-Knopf im Kasten
      expect(seite().querySelector('.dubletten-hinweis')!.textContent).not.toContain('Trotzdem speichern');
    }));

    it('verschwindet mit Zuruecksetzen, auch der Link in der Leiste', fakeAsync(() => {
      speichernMit({ id: 'k-alt', vorhanden: {}, verknuepft: false });
      ausfuellen();
      component.speichern();
      flush();
      fixture.detectChanges();
      expect(seite().querySelector('.dubletten-hinweis')).toBeTruthy();

      dialog.open.and.returnValue({ afterClosed: () => of(true) } as any);
      component.zuruecksetzen();
      fixture.detectChanges();

      expect(component.vorhanden).toBeNull();
      expect(seite().querySelector('.dubletten-hinweis')).toBeNull();
      expect(seite().querySelector('app-formular-leiste .leiste-fehler, app-formular-leiste .leiste-hinweis')).toBeNull();
      expect(seite().querySelector('app-formular-leiste .leiste-aktion')).toBeNull();
    }));
  });

  describe('Mehr Angaben (Rueckmeldung 30.11.)', () => {
    function knopf(): HTMLButtonElement {
      return seite().querySelector<HTMLButtonElement>('.mehr-angaben-link')!;
    }

    afterEach(() => entwuerfeLoeschen());

    it('sind anfangs zu: Fassungen, Zweck, Stil und Herkunft eingeklappt', () => {
      expect(knopf().getAttribute('aria-expanded')).toBe('false');
      expect(knopf().hasAttribute('aria-controls')).toBeFalse();
      expect(knopf().textContent).toContain('Mehr Angaben');
      for (const sel of ['textarea#kurz', 'textarea#lang', '.zweck-wahl', '.stil-feld', 'app-reference-input']) {
        expect(seite().querySelector(sel)).withContext(sel).toBeNull();
      }
    });

    it('klappt per Knopf auf und wieder zu, der Fokus bleibt auf dem Knopf', () => {
      knopf().focus();
      knopf().click();
      fixture.detectChanges();

      expect(knopf().getAttribute('aria-expanded')).toBe('true');
      expect(knopf().getAttribute('aria-controls')).toBe('mehr-angaben');
      const bereich = seite().querySelector('#mehr-angaben')!;
      for (const sel of ['textarea#kurz', 'textarea#lang', '.zweck-wahl', '.stil-feld', 'app-reference-input']) {
        expect(bereich.querySelector(sel)).withContext(sel).not.toBeNull();
      }
      expect(document.activeElement).toBe(knopf());

      knopf().click();
      fixture.detectChanges();

      expect(knopf().getAttribute('aria-expanded')).toBe('false');
      expect(seite().querySelector('#mehr-angaben')).toBeNull();
    });

    it('klappt auf, wenn die Eingabe nach der Einwilligung mit Stil oder Herkunft zurueckkommt', () => {
      const adresse = TestBed.inject(Router).url;
      entwurfVorEinwilligungSichern(
        adresse,
        { text: 'Ein ausreichend langer Text.', stil: 'humorvoll', references: [{ reference_string: 'https://example.org' }] },
        TestBed.inject(Art9EinwilligungZustand).kennung,
      );
      fixture = TestBed.createComponent(AddCommentaryComponent);
      component = fixture.componentInstance;
      fixture.detectChanges();

      expect(component.commentaryForm.value.stil).toBe('humorvoll');
      expect(component.zeigtMehrAngaben).toBeTrue();
      expect(seite().querySelector('.mehr-angaben-link')!.getAttribute('aria-expanded')).toBe('true');
    });

    it('bleibt zu, wenn die zurueckgekommene Eingabe dort nichts hat', () => {
      const adresse = TestBed.inject(Router).url;
      entwurfVorEinwilligungSichern(adresse, { text: 'Ein ausreichend langer Text.' }, TestBed.inject(Art9EinwilligungZustand).kennung);
      fixture = TestBed.createComponent(AddCommentaryComponent);
      component = fixture.componentInstance;
      fixture.detectChanges();

      expect(component.commentaryForm.value.text).toBe('Ein ausreichend langer Text.');
      expect(component.zeigtMehrAngaben).toBeFalse();
    });

    it('ist ein echter Knopf, per Tastatur erreichbar', () => {
      expect(knopf().tagName).toBe('BUTTON');
      expect(knopf().type).toBe('button');
    });

    it('laesst die Themen ausserhalb', () => {
      knopf().click();
      fixture.detectChanges();

      expect(seite().querySelector('#mehr-angaben app-themen-auswahl')).toBeNull();
      expect(seite().querySelector('#mehr-angaben app-aussage-themen')).toBeNull();
    });
  });

  describe('Weitere Fassungen (#355)', () => {
    function aufklappen(): void {
      (seite().querySelector('.mehr-angaben-link') as HTMLButtonElement).click();
      fixture.detectChanges();
    }

    it('sind anfangs zugeklappt und lassen sich unter "Mehr Angaben" aufklappen', () => {
      expect(seite().querySelector('textarea#kurz')).toBeNull();
      expect(seite().querySelector('textarea#lang')).toBeNull();

      aufklappen();

      expect(seite().querySelector('textarea#kurz')).not.toBeNull();
      expect(seite().querySelector('textarea#lang')).not.toBeNull();
    });

    it('begrenzt Kurz auf 280 Zeichen fuer Mastodon/Bluesky/X und Lang auf 2000', () => {
      aufklappen();

      for (const [feld, limit] of [['kurz', 280], ['lang', 2000]] as const) {
        const control = component.commentaryForm.get(feld)!;
        control.setValue('a'.repeat(limit));
        expect(control.hasError('maxlength')).withContext(feld).toBeFalse();
        control.setValue('a'.repeat(limit + 1));
        expect(control.hasError('maxlength')).withContext(feld).toBeTrue();
      }
      expect((seite().querySelector('textarea#kurz') as HTMLTextAreaElement).maxLength).toBe(280);
      expect((seite().querySelector('textarea#lang') as HTMLTextAreaElement).maxLength).toBe(2000);
      expect(seite().querySelector('.kurz-feld')!.textContent).toContain('Mastodon/Bluesky/X');
    });

    it('sind optional: Speichern geht ohne sie', () => {
      ausfuellen();
      aufklappen();

      expect(component.commentaryForm.valid).toBeTrue();
    });

    it('schickt ausgefuellte Fassungen mit', fakeAsync(() => {
      const hinzufuegen = speichernMit();
      ausfuellen();
      component.commentaryForm.patchValue({ kurz: 'Die Pumpe rechnet sich.', lang: 'Mit Förderung gerechnet.' });

      component.speichern();
      flush();

      const anfrage: AddCommentaryRequest = hinzufuegen.calls.mostRecent().args[0];
      expect(anfrage.commentary.short_text).toBe('Die Pumpe rechnet sich.');
      expect(anfrage.commentary.long_text).toBe('Mit Förderung gerechnet.');
    }));

    it('zeigt die Fassungen in der Vorschau als Reiter', () => {
      ausfuellen();
      component.commentaryForm.patchValue({ kurz: 'Die Pumpe rechnet sich.' });

      expect(component.vorschauKarte.extra?.kurz).toBe('Die Pumpe rechnet sich.');
      expect(component.vorschauKarte.extra?.lang).toBeUndefined();
    });

    it('zeigt Aufzaehlungen in allen Fassungen der Vorschau mit Punkten', () => {
      ausfuellen();
      component.commentaryForm.patchValue({ text: 'Darum:\n- billig\n- sauber', kurz: '* kurz', lang: '- lang' });

      expect(component.vorschauKarte.text).toBe('Darum:\n• billig\n• sauber');
      expect(component.vorschauKarte.extra?.kurz).toBe('• kurz');
      expect(component.vorschauKarte.extra?.lang).toBe('• lang');
    });

    it('zeigt den Aufzaehlungshinweis am Kommentar nur bei leerem Feld, danach den Plattform-Hinweis', () => {
      fixture.detectChanges();
      const hinweisAmText = () =>
        fixture.nativeElement.querySelector('#text')?.closest('mat-form-field')?.querySelector('.aufzaehlung-hinweis');
      expect(hinweisAmText()?.textContent).toContain('Aufzählung: Zeile mit „-“ beginnen');

      component.commentaryForm.patchValue({ text: 'Die Pumpe rechnet sich.' });
      fixture.detectChanges();
      expect(hinweisAmText()).toBeNull();
    });

    it('bieten unter der Kurzfassung einen Kuerzungsvorschlag aus dem Kommentar an (#403)', () => {
      ausfuellen();
      aufklappen();

      const vorschlag = fixture.debugElement.query((el) => el.componentInstance instanceof KuerzungsvorschlagComponent)!;
      expect(seite().querySelector('.fassungen')!.contains(vorschlag.nativeElement)).toBeTrue();
      const instanz = vorschlag.componentInstance as KuerzungsvorschlagComponent;
      expect(instanz.text).toBe(component.commentaryForm.value.text);
      expect(component.commentaryForm.value.kurz).toBe('');

      instanz.uebernehmen.emit('Die Pumpe rechnet sich.');
      fixture.detectChanges();

      expect(component.commentaryForm.value.kurz).toBe('Die Pumpe rechnet sich.');
      expect(component.commentaryForm.get('kurz')!.dirty).toBeTrue();
    });

    it('zaehlen fuers Zuruecksetzen als Eingabe und werden mit geleert', () => {
      aufklappen();
      component.commentaryForm.patchValue({ kurz: 'Die Pumpe rechnet sich.' });
      dialog.open.and.returnValue({ afterClosed: () => of(true) } as any);

      component.zuruecksetzen();
      fixture.detectChanges();

      expect(dialog.open).toHaveBeenCalled();
      expect(component.commentaryForm.value.kurz).toBe('');
      expect(seite().querySelector('textarea#kurz')).toBeNull();
    });
  });

  describe('Zweck und Stil (#357)', () => {
    const BESCHRIFTUNG: Record<string, string> = {
      kommentarspalte: 'Antwort in Kommentarspalten',
      eigene_leute: 'Für Gleichgesinnte',
    };

    beforeEach(() => {
      seite().querySelector<HTMLButtonElement>('.mehr-angaben-link')!.click();
      fixture.detectChanges();
    });

    function zweckKnopf(zweck: string): HTMLButtonElement {
      const knoepfe = Array.from(seite().querySelectorAll<HTMLButtonElement>('.zweck-wahl button'));
      return knoepfe.find((knopf) => knopf.textContent?.trim() === BESCHRIFTUNG[zweck])!;
    }

    it('Zweck steht auf Kommentarspalte, Stil ist leer: Speichern geht ohne Wahl', () => {
      ausfuellen();

      expect(component.commentaryForm.value.zweck).toBe('kommentarspalte');
      expect(component.commentaryForm.value.stil).toBeNull();
      expect(zweckKnopf('kommentarspalte').closest('mat-button-toggle')!.classList).toContain('mat-button-toggle-checked');
      expect(seite().querySelector('.stil-feld mat-label')!.textContent).toContain('Stil (optional)');
      expect(component.commentaryForm.valid).toBeTrue();
    });

    it('nennt die leere Stil-Wahl „Kein bestimmter Stil“, nicht „Ohne“ (Persona-Test P39)', fakeAsync(() => {
      component.zeigtMehrAngaben = true;
      fixture.detectChanges();
      (seite().querySelector('.stil-feld .mat-mdc-select-trigger') as HTMLElement).click();
      fixture.detectChanges();
      flush();

      const optionen = Array.from(document.querySelectorAll('.cdk-overlay-container mat-option')).map((o) => o.textContent!.trim());
      expect(optionen[0]).toBe('Kein bestimmter Stil');
      expect(optionen).not.toContain('Ohne');
    }));

    it('schickt ohne Wahl keinen Stil und den Zweck Kommentarspalte', fakeAsync(() => {
      const hinzufuegen = speichernMit();
      ausfuellen();

      component.speichern();
      flush();

      const anfrage: AddCommentaryRequest = hinzufuegen.calls.mostRecent().args[0];
      expect(anfrage.commentary.zweck).toBe('kommentarspalte');
      expect('style' in anfrage.commentary).toBeFalse();
    }));

    it('schickt Zweck und Stil mit', fakeAsync(() => {
      const hinzufuegen = speichernMit();
      ausfuellen();
      zweckKnopf('eigene_leute').click();
      component.commentaryForm.patchValue({ stil: 'bissig' });

      component.speichern();
      flush();

      const anfrage: AddCommentaryRequest = hinzufuegen.calls.mostRecent().args[0];
      expect(anfrage.commentary.zweck).toBe('eigene_leute');
      expect(anfrage.commentary.style).toBe('bissig');
    }));

    it('bietet bissig nur fuer die eigenen Leute an', () => {
      expect(component.stile).not.toContain('bissig');

      zweckKnopf('eigene_leute').click();
      fixture.detectChanges();

      expect(component.stile).toContain('bissig');
    });

    it('nimmt bissig zurueck, wenn der Zweck wieder Kommentarspalte wird', () => {
      zweckKnopf('eigene_leute').click();
      component.commentaryForm.patchValue({ stil: 'bissig' });
      fixture.detectChanges();

      zweckKnopf('kommentarspalte').click();
      fixture.detectChanges();

      expect(component.commentaryForm.value.stil).toBeNull();
    });

    it('behaelt einen anderen Stil beim Wechsel des Zwecks', () => {
      component.commentaryForm.patchValue({ zweck: 'eigene_leute', stil: 'humorvoll' });

      component.commentaryForm.patchValue({ zweck: 'kommentarspalte' });

      expect(component.commentaryForm.value.stil).toBe('humorvoll');
    });

    it('zeigt Stil und Markierung in der Vorschau', () => {
      ausfuellen();
      component.commentaryForm.patchValue({ zweck: 'eigene_leute', stil: 'humorvoll' });

      expect(component.vorschauKarte.extra?.stil).toBe('humorvoll');
      expect(component.vorschauKarte.extra?.fuerEigeneLeute).toBeTrue();
    });

    it('zaehlen fuers Zuruecksetzen als Eingabe und werden mit geleert', () => {
      component.commentaryForm.patchValue({ zweck: 'eigene_leute', stil: 'sachlich' });
      expect(component.hatEingaben).toBeTrue();
      dialog.open.and.returnValue({ afterClosed: () => of(true) } as any);

      component.zuruecksetzen();

      expect(component.commentaryForm.value.zweck).toBe('kommentarspalte');
      expect(component.commentaryForm.value.stil).toBeNull();
      expect(component.hatEingaben).toBeFalse();
    });
  });

  describe('Themen der Aussage (#455)', () => {
    const THEMEN = [
      { schluessel: 'klima', name: 'Klima' },
      { schluessel: 'energie-heizen', name: 'Energie und Heizen' },
      { schluessel: 'soziales', name: 'Soziales' },
    ];

    function themenLaden(themen = THEMEN): void {
      TestBed.inject(HttpTestingController)
        .expectOne(`${environment.baseUrl}/api/v1/statement/themen`)
        .flush({ themen });
      fixture.detectChanges();
    }

    /** Wie "Als neue Aussage anlegen" im Antwort-auf-Block: erst dann gibt es Themen (#617). */
    function alsNeueAussage(text: string): void {
      aussageAusAdresse(text);
      component.aussageSetzen({ id: '', text, neuGewaehlt: true });
      fixture.detectChanges();
    }

    function auswahl(): HTMLElement | null {
      return seite().querySelector('.optionale-angaben app-themen-auswahl');
    }

    function thema(name: string): HTMLButtonElement {
      return Array.from(auswahl()!.querySelectorAll<HTMLButtonElement>('.thema-chip')).find(
        (knopf) => knopf.textContent?.trim() === name,
      )!;
    }

    it('bietet die Themenwahl fuer eine neue Aussage per Text an', () => {
      themenLaden();
      expect(auswahl()).toBeNull();

      // Nur getippt (oder aus der Adresse): noch keine Themen, darunter stehen erst vorhandene (#617)
      aussageAusAdresse('Wärmepumpen sind zu teuer');
      expect(auswahl()).toBeNull();

      alsNeueAussage('Wärmepumpen sind zu teuer');

      expect(auswahl()).toBeTruthy();
      // Wie in „Hier fehlt eine Antwort“.
      expect(seite().querySelector('.themen-feld')!.textContent).toContain('Themen der neuen Aussage');
      expect(auswahl()!.querySelector('[role=group]')!.getAttribute('aria-label')).toBe('Themen der neuen Aussage');
      expect(thema('Klima')).toBeTruthy();
    });

    it('bietet keine Themenwahl, wenn eine vorhandene Aussage gewaehlt ist', () => {
      themenLaden();

      aussageAusAdresse('Wärmepumpen sind zu teuer', ID);

      expect(auswahl()).toBeNull();
    });

    it('bietet keine Themenwahl, wenn die Themenliste nicht ladbar ist', () => {
      TestBed.inject(HttpTestingController)
        .expectOne(`${environment.baseUrl}/api/v1/statement/themen`)
        .flush('weg', { status: 503, statusText: 'Service Unavailable' });

      alsNeueAussage('Wärmepumpen sind zu teuer');

      expect(auswahl()).toBeNull();
    });

    it('schickt die gewaehlten Themen mit dem Text der Aussage', fakeAsync(() => {
      const hinzufuegen = speichernMit();
      themenLaden();
      alsNeueAussage('Wärmepumpen sind zu teuer');
      ausfuellen();

      thema('Energie und Heizen').click();
      fixture.detectChanges();
      thema('Soziales').click();
      fixture.detectChanges();
      component.speichern();
      flush();

      const anfrage: AddCommentaryRequest = hinzufuegen.calls.mostRecent().args[0];
      expect(anfrage.statement_text).toBe('Wärmepumpen sind zu teuer');
      expect(anfrage.themen).toEqual(['energie-heizen', 'soziales']);
      expect('themen' in anfrage.commentary).toBeFalse();
    }));

    it('laesst hoechstens drei Themen waehlen', () => {
      themenLaden([...THEMEN, { schluessel: 'europa', name: 'Europa' }]);
      alsNeueAussage('Wärmepumpen sind zu teuer');

      thema('Klima').click();
      fixture.detectChanges();
      thema('Soziales').click();
      fixture.detectChanges();
      expect(thema('Energie und Heizen').disabled).toBeFalse();
      thema('Energie und Heizen').click();
      fixture.detectChanges();

      expect(thema('Europa').disabled).toBeTrue();
    });

    it('schickt ohne Wahl keine Themen', fakeAsync(() => {
      const hinzufuegen = speichernMit();
      themenLaden();
      alsNeueAussage('Wärmepumpen sind zu teuer');
      ausfuellen();

      component.speichern();
      flush();

      expect('themen' in hinzufuegen.calls.mostRecent().args[0]).toBeFalse();
    }));

    it('schickt zu einer gewaehlten Aussage keine Themen: Sie behaelt ihre', fakeAsync(() => {
      const hinzufuegen = speichernMit({ statement_id: ID, verknuepft: true });
      themenLaden();
      alsNeueAussage('Wärmepumpen sind zu teuer');
      thema('Klima').click();
      aussageAusAdresse('Wärmepumpen sind zu teuer', ID);
      ausfuellen();
      // Nicht unsichtbar mitgefuehrt: Zurueck beim Text kaeme sie sonst ungesehen mit.
      expect(component.commentaryForm.value.themen).toEqual([]);

      component.speichern();
      flush();

      const anfrage: AddCommentaryRequest = hinzufuegen.calls.mostRecent().args[0];
      expect(anfrage.statement_id).toBe(ID);
      expect('themen' in anfrage).toBeFalse();
    }));

    it('meldet der Ergebnisseite, wenn die Aussage ihre Themen behielt', fakeAsync(() => {
      speichernMit({
        statement_id: ID,
        statement_text: 'Wärmepumpen sind viel zu teuer',
        verknuepft: true,
        themen: [THEMEN[0]],
      });
      const erfolg = spyOn(component.success, 'emit');
      themenLaden();
      alsNeueAussage('Wärmepumpen sind zu teuer');
      ausfuellen();
      thema('Soziales').click();

      component.speichern();
      flush();

      expect(erfolg.calls.mostRecent().args[0]!.themenHinweis).toBe('Diese Aussage gibt es schon. Themen: Klima.');
    }));

    it('meldet der Ergebnisseite, wenn das Zuordnen scheiterte', fakeAsync(() => {
      speichernMit({ statement_id: ID, statement_text: 'Wärmepumpen sind zu teuer', verknuepft: true, themen: [] });
      const erfolg = spyOn(component.success, 'emit');
      themenLaden();
      alsNeueAussage('Wärmepumpen sind zu teuer');
      ausfuellen();
      thema('Soziales').click();

      component.speichern();
      flush();

      expect(erfolg.calls.mostRecent().args[0]!.themenHinweis).toBe('Themen nicht gespeichert.');
    }));

    it('meldet nichts, wenn die Aussage die gewaehlten Themen bekam', fakeAsync(() => {
      speichernMit({ statement_id: ID, statement_text: 'Wärmepumpen sind zu teuer', verknuepft: true, themen: [THEMEN[2]] });
      const erfolg = spyOn(component.success, 'emit');
      themenLaden();
      alsNeueAussage('Wärmepumpen sind zu teuer');
      ausfuellen();
      thema('Soziales').click();

      component.speichern();
      flush();

      expect('themenHinweis' in erfolg.calls.mostRecent().args[0]!).toBeFalse();
    }));

    it('zaehlen fuers Zuruecksetzen als Eingabe und werden mit geleert', () => {
      themenLaden();
      alsNeueAussage('Wärmepumpen sind zu teuer');
      thema('Klima').click();
      dialog.open.and.returnValue({ afterClosed: () => of(true) } as any);

      component.zuruecksetzen();

      expect(component.commentaryForm.value.themen).toEqual([]);
      expect(component.hatEingaben).toBeFalse();
      expect(dialog.open.calls.mostRecent().args[1]!.data.text).toContain('Themen');
    });

    it('baut die Vorschau bei einem Themenklick nicht neu: Die Karte zeigt keine Themen', () => {
      themenLaden();
      alsNeueAussage('Wärmepumpen sind zu teuer');
      ausfuellen();
      const vorher = component.vorschauKarte;

      thema('Klima').click();
      fixture.detectChanges();

      expect(component.vorschauKarte).toBe(vorher);
    });

    it('nennt in der Rueckfrage keine Themen, solange die Auswahl verborgen ist', () => {
      themenLaden();
      ausfuellen();
      dialog.open.and.returnValue({ afterClosed: () => of(false) } as any);

      component.zuruecksetzen();

      expect(dialog.open.calls.mostRecent().args[1]!.data.text).not.toContain('Themen');
    });
  });

  describe('Vorschau', () => {
    it('zeigt weder Nutzung noch Neu-Datum', () => {
      ausfuellen();

      expect(component.vorschauKarte.nutzung).toBeNull();
      expect(component.vorschauKarte.erstellt).toBe('');
      expect(component.vorschauKarte.titel).toBe('Wärmepumpe lohnt sich im Altbau');
    });

    it('bleibt dieselbe Karte, solange sich nichts aendert', () => {
      ausfuellen();
      expect(component.vorschauKarte).toBe(component.vorschauKarte);
    });
  });

  describe('Zuruecksetzen', () => {
    it('fragt nach, sobald etwas eingetragen ist, und leert erst nach Ja', () => {
      ausfuellen();
      dialog.open.and.returnValue({ afterClosed: () => of(false) } as any);

      component.zuruecksetzen();
      expect(dialog.open).toHaveBeenCalledTimes(1);
      expect(component.commentaryForm.value.title).toBe('Wärmepumpe lohnt sich im Altbau');

      dialog.open.and.returnValue({ afterClosed: () => of(true) } as any);
      component.zuruecksetzen();
      expect(component.commentaryForm.value.title).toBe('');
      expect(component.aussage).toEqual({ id: '', text: '' });
    });

    it('fragt nach, wenn nur eine Aussage vorbelegt ist', () => {
      aussageAusAdresse('Wärmepumpen sind zu teuer', ID);
      dialog.open.and.returnValue({ afterClosed: () => of(true) } as any);

      component.zuruecksetzen();

      expect(dialog.open).toHaveBeenCalled();
      expect(component.aussage).toEqual({ id: '', text: '' });
    });

    it('fragt bei leerem Formular nicht nach', () => {
      component.zuruecksetzen();
      expect(dialog.open).not.toHaveBeenCalled();
    });
  });

  describe('Als Vorlage nehmen (#356)', () => {
    function alsVorlage(vorlage: Partial<Vorlage> = {}): void {
      component.vorlage = {
        id: 'original-1',
        titel: 'Wärmepumpen lohnen sich auch im Altbau',
        text: 'Mit Förderung rechnet sich die Pumpe schon nach wenigen Jahren.',
        ...vorlage,
      };
      component.ngOnChanges({ vorlage: new SimpleChange(null, component.vorlage, true) });
      fixture.detectChanges();
    }

    it('belegt Titel, Text, Fassungen, Zweck und Stil mit dem Original vor', () => {
      alsVorlage({ kurz: 'Kurz gesagt.', lang: 'Ausführlich.', zweck: 'eigene_leute', stil: 'humorvoll' });

      expect(component.commentaryForm.value).toEqual(
        jasmine.objectContaining({
          title: 'Wärmepumpen lohnen sich auch im Altbau',
          text: 'Mit Förderung rechnet sich die Pumpe schon nach wenigen Jahren.',
          kurz: 'Kurz gesagt.',
          lang: 'Ausführlich.',
          zweck: 'eigene_leute',
          stil: 'humorvoll',
          references: [],
        }),
      );
      expect(component.zeigtMehrAngaben).toBeTrue();
      expect(seite().querySelector('.vorlage-hinweis')!.textContent).toContain(
        'Deine Variante von „Wärmepumpen lohnen sich auch im Altbau“, unter deinem Namen.',
      );
    });

    // 17.12.2026 („Aussage mitnehmen + klarer“)
    it('belegt „Antwort auf“ mit der Aussage des Originals vor, die Adresse geht vor', () => {
      alsVorlage({ aussage: { id: 'a-7', text: 'Wärmepumpen sind zu teuer' } });
      expect(component.aussage).toEqual(jasmine.objectContaining({ id: 'a-7', text: 'Wärmepumpen sind zu teuer' }));
      expect(component.aussageVorbelegt.id).toBe('a-7');

      component.statementId = 'a-9';
      component.statementText = 'Wärmepumpen sind laut';
      component.ngOnChanges({ statementText: new SimpleChange('', 'Wärmepumpen sind laut', false) });
      expect(component.aussageVorbelegt.text).toBe('Wärmepumpen sind laut');
    });

    it('öffnet über „Hinweis geben“ den Hinweis-Dialog für das Original', () => {
      alsVorlage({ typ: 'commentary' });
      const oeffnen = dialog.open.and.returnValue({ afterClosed: () => of(undefined) } as any);
      oeffnen.calls.reset();

      (seite().querySelector('[data-testid="vorlage-hinweis-geben"]') as HTMLButtonElement).click();

      expect(oeffnen).toHaveBeenCalledTimes(1);
      expect(oeffnen.calls.mostRecent().args[1]!.data).toEqual(jasmine.objectContaining({ inhaltId: component.vorlage!.id, inhaltTyp: 'commentary' }));
    });

    it('vergisst beim Zurücksetzen die Aussage des Originals', () => {
      alsVorlage({ aussage: { id: 'a-7', text: 'Wärmepumpen sind zu teuer' } });
      component.leeren();
      expect(component.aussageAusVorlage).toBeNull();
      expect(component.aussageVorbelegt.text).toBe('');
    });

    it('übernimmt die Herkunft des Originals und zeigt sie unter "Mehr Angaben" (Persona-Test P41)', () => {
      alsVorlage({ zweck: 'kommentarspalte', stil: null, herkunft: [{ reference_string: 'https://example.org/studie' }] });

      expect(component.commentaryForm.value.references).toEqual([{ reference_string: 'https://example.org/studie' }]);
      expect(component.zeigtMehrAngaben).toBeTrue();
    });

    it('klappt "Mehr Angaben" auch fuer einen Stil oder Zweck allein auf', () => {
      alsVorlage({ stil: 'humorvoll' });
      expect(component.zeigtMehrAngaben).withContext('Stil').toBeTrue();

      component.zeigtMehrAngaben = false;
      alsVorlage({ zweck: 'eigene_leute' });
      expect(component.zeigtMehrAngaben).withContext('Zweck').toBeTrue();
    });

    it('laesst "Mehr Angaben" zu, wenn das Original dort nichts hat', () => {
      alsVorlage({ zweck: 'kommentarspalte', stil: null });

      expect(component.zeigtMehrAngaben).toBeFalse();
    });

    it('schickt beim Speichern mit, worauf der neue Kommentar beruht', fakeAsync(() => {
      const hinzufuegen = speichernMit();
      alsVorlage();
      component.commentaryForm.patchValue({ text: 'Mit Förderung rechnet sich die Pumpe nach sieben Jahren.' });

      component.speichern();
      flush();

      expect(hinzufuegen.calls.mostRecent().args[0].beruht_auf).toBe('original-1');
    }));

    it('vergisst die Vorlage beim Zuruecksetzen', fakeAsync(() => {
      const hinzufuegen = speichernMit();
      alsVorlage();

      component.leeren();
      fixture.detectChanges();
      ausfuellen();
      component.speichern();
      flush();

      expect(seite().querySelector('.vorlage-hinweis')).toBeNull();
      expect('beruht_auf' in hinzufuegen.calls.mostRecent().args[0]).toBeFalse();
    }));

    it('ohne Vorlage kein Hinweis und kein beruht_auf', fakeAsync(() => {
      const hinzufuegen = speichernMit();
      ausfuellen();

      component.speichern();
      flush();

      expect(seite().querySelector('.vorlage-hinweis')).toBeNull();
      expect('beruht_auf' in hinzufuegen.calls.mostRecent().args[0]).toBeFalse();
    }));
  });

  describe('Vorbefuellung aus dem Destillier-Ablauf', () => {
    function vorbefuellen(url: string | null): void {
      component.vorbefuellung = { einwurfId: 'id-1', titel: 'Wärmepumpe lohnt sich auch im Altbau', url, kopf: {} as any };
      component.ngOnChanges({ vorbefuellung: new SimpleChange(null, component.vorbefuellung, true) });
    }

    it('markiert den Satz als Vorschlag, bis er geaendert ist (Vorbelegen)', () => {
      vorbefuellen(null);
      fixture.detectChanges();

      const zeile = seite().querySelector('app-vorschlag-hinweis');
      expect(zeile!.textContent).toContain('Vorschlag aus dem Satz – passe ihn an.');
      expect(seite().querySelector('textarea#title')!.getAttribute('aria-describedby')).toContain('titel-vorschlag');

      component.commentaryForm.patchValue({ title: 'Wärmepumpe lohnt sich, auch im Altbau' });
      fixture.detectChanges();
      expect(seite().querySelector('app-vorschlag-hinweis')).toBeNull();
    });

    it('leert den vorgeschlagenen Titel mit „Leeren“ und setzt den Fokus hinein', () => {
      vorbefuellen(null);
      fixture.detectChanges();

      seite().querySelector<HTMLButtonElement>('app-vorschlag-hinweis button.vorschlag-leeren')!.click();
      fixture.detectChanges();

      expect(component.commentaryForm.value.title).toBe('');
      expect(seite().querySelector('app-vorschlag-hinweis')).toBeNull();
      expect(document.activeElement).toBe(seite().querySelector('textarea#title'));
    });

    it('uebernimmt den Satz als Titel und den Link als Herkunft', () => {
      vorbefuellen('https://example.org/p');

      expect(component.commentaryForm.value.title).toBe('Wärmepumpe lohnt sich auch im Altbau');
      expect(component.commentaryForm.value.references).toEqual([{ reference_string: 'https://example.org/p' }]);
    });

    describe('Herkunft als Zeile, „Mehr Angaben“ zu (UX-Test 23.12.2026)', () => {
      const zeile = () => seite().querySelector<HTMLElement>('.herkunft-zeile');

      it('laesst „Mehr Angaben“ zu und nennt die Herkunft in einer Zeile', () => {
        vorbefuellen('https://www.example.org/studie');
        fixture.detectChanges();

        expect(seite().querySelector('.mehr-angaben-link')!.getAttribute('aria-expanded')).toBe('false');
        expect(zeile()!.querySelector('.herkunft-zeile-text')!.textContent).toBe('Herkunft: example.org/studie');
      });

      it('zeigt ohne Link keine Zeile', () => {
        vorbefuellen(null);
        fixture.detectChanges();

        expect(zeile()).toBeNull();
      });

      it('„Ändern“ klappt auf, der Fokus steht im Feld der Herkunft, die Zeile geht', () => {
        vorbefuellen('https://example.org/p');
        fixture.detectChanges();

        zeile()!.querySelector('button')!.click();
        fixture.detectChanges();

        expect(component.zeigtMehrAngaben).toBeTrue();
        expect(zeile()).toBeNull();
        expect(seite().querySelector('#mehr-angaben .reference-url')!.textContent).toBe('https://example.org/p');
        expect(document.activeElement).toBe(seite().querySelector('.reference-source-input'));
      });

      it('zaehlt weitere Angaben und nimmt Text, der keine Adresse ist, wie er ist', () => {
        vorbefuellen(null);
        component.commentaryForm.patchValue({ references: [{ reference_string: 'Flyer vom Infostand' }, { reference_string: 'b' }, { reference_string: 'c' }] });

        expect(component.herkunftZeile).toBe('Flyer vom Infostand und 2 weitere');
      });

      it('schickt die uebernommene Herkunft mit, ohne dass „Mehr Angaben“ offen war', fakeAsync(() => {
        const hinzufuegen = speichernMit();
        vorbefuellen('https://example.org/p');
        fixture.detectChanges();
        component.commentaryForm.patchValue({ text: 'Ein ausreichend langer Text.' });

        component.speichern();
        flush();

        expect(component.zeigtMehrAngaben).toBeFalse();
        expect(hinzufuegen.calls.mostRecent().args[0].references).toEqual([{ reference_string: 'https://example.org/p' }] as any);
      }));

      it('bleibt zu, wenn die Eingabe nach der Einwilligung mit der Herkunft zurueckkommt, nicht aber mit einem Stil', () => {
        vorbefuellen('https://example.org/p');

        component.eingabeZurueck();
        expect(component.zeigtMehrAngaben).toBeFalse();

        component.commentaryForm.patchValue({ stil: 'humorvoll' });
        component.eingabeZurueck();
        expect(component.zeigtMehrAngaben).toBeTrue();
      });

      it('klappt bei einem Fehler unter „Mehr Angaben“ auf und zeigt ihn', () => {
        vorbefuellen('https://example.org/p');
        fixture.detectChanges();

        component.commentaryForm.patchValue({ kurz: 'a'.repeat(281) });
        fixture.detectChanges();

        expect(component.zeigtMehrAngaben).toBeTrue();
        expect(seite().querySelector('.kurz-feld mat-error')!.textContent).toContain('Höchstens 280 Zeichen');
      });

      // Zu lange Kurz- oder Langfassung und unpassender Zweck kommen als body.commentary, ohne Feld
      for (const [loc, angaben, offen] of [
        [['body', 'references', 0, 'reference_string'], {}, true],
        [['body', 'commentary'], { kurz: 'Kurz gesagt' }, true],
        [['body', 'commentary'], { lang: 'Lang gesagt' }, true],
        [['body', 'commentary'], { stil: 'humorvoll' }, true],
        [['body', 'commentary'], {}, false],
        [['body', 'commentary', 'title'], { kurz: 'Kurz gesagt' }, false],
      ] as const) {
        it(`beanstandet das Backend ${loc.join('.')} mit ${JSON.stringify(angaben)}, ist „Mehr Angaben“ ${offen ? 'offen' : 'weiter zu'}`, () => {
          spyOn(TestBed.inject(CommentaryService), 'addCommentary').and.returnValue(
            throwError(() => new HttpErrorResponse({ status: 422, error: { detail: [{ loc, msg: 'Value error, Passt nicht' }] } })),
          );
          vorbefuellen('https://example.org/p');
          component.commentaryForm.patchValue({ text: 'Ein ausreichend langer Text.', ...angaben });

          component.speichern();

          expect(component.fehler).toBe('Passt nicht');
          expect(component.zeigtMehrAngaben).toBe(offen);
        });
      }
    });

    it('laesst die Herkunft zu, wenn der Einwurf keinen Link hat', () => {
      vorbefuellen(null);

      expect(component.commentaryForm.value.title).toBe('Wärmepumpe lohnt sich auch im Altbau');
      expect(component.commentaryForm.value.references).toEqual([]);
      expect(component.zeigtMehrAngaben).toBeFalse();
      fixture.detectChanges();
      expect(seite().querySelector('.mehr-angaben-link')!.getAttribute('aria-expanded')).toBe('false');
    });

    it('zeigt den Einwurf als Kopf ueber dem Formular', () => {
      component.vorbefuellung = {
        einwurfId: 'id-1',
        titel: 'Satz',
        url: null,
        kopf: { id: 'id-1', typ: null, titel: 'Notiz', text: null, erstellt: '', autor: null, autorName: null, nutzung: null, quellen: [] },
      };
      component.ngOnChanges({ vorbefuellung: new SimpleChange(null, component.vorbefuellung, true) });
      fixture.detectChanges();

      expect(seite().querySelector('.einwurf-kopf')!.textContent).toContain('Notiz');
    });

    function themenListe(antwort: { themen: { schluessel: string; name: string }[] } | null): void {
      const anfrage = TestBed.inject(HttpTestingController).expectOne(`${environment.baseUrl}/api/v1/statement/themen`);
      if (antwort) {
        anfrage.flush(antwort);
      } else {
        anfrage.flush('kaputt', { status: 500, statusText: 'Server Error' });
      }
    }

    const LISTE = {
      themen: [
        { schluessel: 'klima', name: 'Klima' },
        { schluessel: 'verkehr', name: 'Verkehr' },
        { schluessel: 'europa', name: 'Europa' },
      ],
    };

    it('setzt die Themen des Einwurfs als Vorauswahl, sobald eine neue Aussage gewaehlt ist', () => {
      themenListe(LISTE);
      component.vorbefuellung = {
        einwurfId: 'id-1',
        titel: 'Satz',
        url: null,
        kopf: {} as any,
        themen: ['verkehr', 'klima'],
      };
      component.ngOnChanges({ vorbefuellung: new SimpleChange(null, component.vorbefuellung, true) });
      // Noch keine Aussage: keine Themenwahl, also auch keine Vorauswahl
      expect(component.commentaryForm.value.themen).toEqual([]);

      component.aussageSetzen({ id: '', text: 'Eine neue Aussage mit Text', neuGewaehlt: true });
      expect(component.commentaryForm.value.themen).toEqual(['verkehr', 'klima']);

      // Aenderbar: Wer alle abwaehlt, bekommt sie nicht zurueck, solange die Wahl offen bleibt
      component.themenWahl.setzen([]);
      component.aussageSetzen({ id: '', text: 'Eine neue Aussage mit mehr Text', neuGewaehlt: true });
      expect(component.commentaryForm.value.themen).toEqual([]);

      // Eine vorhandene Aussage behaelt ihre Themen: die Vorauswahl faellt weg
      component.themenWahl.setzen(['klima']);
      component.aussageSetzen({ id: 'a-1', text: 'Vorhandene Aussage' });
      expect(component.commentaryForm.value.themen).toEqual([]);
    });

    it('zeigt bei einer vorhandenen Aussage deren Themen zum Aendern statt der Themenwahl', () => {
      themenListe(LISTE);
      component.aussageSetzen({ id: 'a-1', text: 'Vorhandene Aussage' });
      TestBed.inject(HttpTestingController)
        .expectOne((r) => r.url === `${environment.baseUrl}/api/v1/statement/themen/von` && r.params.get('statement_id') === 'a-1')
        .flush({ statement_id: 'a-1', themen: [{ schluessel: 'klima', name: 'Klima' }] });
      fixture.detectChanges();

      const block = seite().querySelector('.themen-der-aussage')!;
      expect(block.textContent).toContain('Themen der Aussage');
      expect(block.querySelector('app-aussage-themen .thema-marke')!.textContent!.trim()).toBe('Klima');
      expect(block.textContent).toContain('Gelten für alle Beiträge zu dieser Aussage.');
      expect(seite().textContent).not.toContain('Themen der neuen Aussage');
    });

    it('setzt die Vorauswahl gleich, wenn die neue Aussage schon gewaehlt ist', () => {
      themenListe(LISTE);
      component.aussageSetzen({ id: '', text: 'Eine neue Aussage mit Text', neuGewaehlt: true });
      component.vorbefuellung = { einwurfId: 'id-1', titel: 'Satz', url: null, kopf: {} as any, themen: ['europa'] };
      component.ngOnChanges({ vorbefuellung: new SimpleChange(null, component.vorbefuellung, true) });

      expect(component.commentaryForm.value.themen).toEqual(['europa']);
    });

    it('setzt ohne ladbare Themenliste nichts vor: ungesehen kaemen die Themen sonst mit der Aussage', () => {
      themenListe(null);
      component.vorbefuellung = { einwurfId: 'id-1', titel: 'Satz', url: null, kopf: {} as any, themen: ['klima'] };
      component.ngOnChanges({ vorbefuellung: new SimpleChange(null, component.vorbefuellung, true) });
      component.aussageSetzen({ id: '', text: 'Eine neue Aussage mit Text', neuGewaehlt: true });

      expect(component.commentaryForm.value.themen).toEqual([]);
    });

    it('setzt vor, sobald die Liste kommt, waehrend die neue Aussage schon gewaehlt ist', () => {
      component.vorbefuellung = { einwurfId: 'id-1', titel: 'Satz', url: null, kopf: {} as any, themen: ['europa', 'weggefallen'] };
      component.ngOnChanges({ vorbefuellung: new SimpleChange(null, component.vorbefuellung, true) });
      component.aussageSetzen({ id: '', text: 'Eine neue Aussage mit Text', neuGewaehlt: true });
      expect(component.commentaryForm.value.themen).toEqual([]);

      themenListe(LISTE);

      expect(component.commentaryForm.value.themen).toEqual(['europa']);
    });

    it('schlaegt nach dem Zuruecksetzen mit der naechsten neuen Aussage wieder vor', () => {
      themenListe(LISTE);
      component.vorbefuellung = { einwurfId: 'id-1', titel: 'Satz', url: null, kopf: {} as any, themen: ['klima'] };
      component.ngOnChanges({ vorbefuellung: new SimpleChange(null, component.vorbefuellung, true) });
      component.aussageSetzen({ id: '', text: 'Eine neue Aussage mit Text', neuGewaehlt: true });

      component.leeren();
      expect(component.commentaryForm.value.themen).toEqual([]);
      component.aussageSetzen({ id: '', text: 'Wieder eine neue Aussage', neuGewaehlt: true });

      expect(component.commentaryForm.value.themen).toEqual(['klima']);
    });

    it('zeigt die Herkunft kompakt', () => {
      vorbefuellen('https://example.org/p');
      component.mehrAngabenUmschalten();
      fixture.detectChanges();

      expect(seite().querySelector('.reference-input-container.kompakt')).toBeTruthy();
    });
  });
});
