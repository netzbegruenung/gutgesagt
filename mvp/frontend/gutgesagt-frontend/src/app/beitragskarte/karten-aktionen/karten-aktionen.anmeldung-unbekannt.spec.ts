import { ComponentFixture, TestBed, fakeAsync, tick } from '@angular/core/testing';
import { signal } from '@angular/core';
import { NoopAnimationsModule } from '@angular/platform-browser/animations';
import { Clipboard } from '@angular/cdk/clipboard';
import { MatDialog } from '@angular/material/dialog';
import { MatSnackBar } from '@angular/material/snack-bar';
import { provideRouter } from '@angular/router';
import { BehaviorSubject, of } from 'rxjs';

import { KartenAktionenComponent } from './karten-aktionen.component';
import { AuthService, UserInfo } from '../../auth/auth.service';
import { LoggingService } from '../../services/logging.service';
import { MeldungOhneKontoErgebnis, UsageTrackingService } from '../../services/usage-tracking.service';
import { VotingService } from '../../services/voting.service';
import { FunktionenService } from '../../services/funktionen.service';
import { TEILEN_NAVIGATOR } from '../../shared/teilen.service';
import { MeilensteinHinweisService } from '../../meine-beitraege/meilenstein-hinweis.service';
import { WegmarkenGeraetService } from '../../shared/wegmarken-geraet/wegmarken-geraet.service';
import { ZuletztGenutztService } from '../../shared/zuletzt-genutzt.service';

/**
 * Kaltstart auf /result: Die Karte steht, bevor /api/user-info antwortet. Bis dahin ist niemand
 * Besucher; die Zwischenablage wartet trotzdem nie (Safari kopiert nur in der Geste).
 */
describe('KartenAktionenComponent - Anmeldung noch unbekannt', () => {
  const INHALT_ID = '123e4567-e89b-12d3-a456-426614174000';
  const KIM: UserInfo = { isAuthenticated: true, userId: 'kim', userName: 'Kim', claims: null };
  const BESUCH: UserInfo = { isAuthenticated: false, userId: null, userName: null, claims: null };
  const KEINE_STIMME = { content_id: INHALT_ID, vote_type: null, message: '' };

  let fixture: ComponentFixture<KartenAktionenComponent>;
  let component: KartenAktionenComponent;
  let person$: BehaviorSubject<UserInfo | null>;
  let usage: jasmine.SpyObj<UsageTrackingService>;
  let voting: jasmine.SpyObj<VotingService>;
  let snackBar: jasmine.SpyObj<MatSnackBar>;
  let clipboard: jasmine.SpyObj<Clipboard>;
  let merken: jasmine.Spy;

  beforeEach(async () => {
    person$ = new BehaviorSubject<UserInfo | null>(null);
    usage = jasmine.createSpyObj('UsageTrackingService', [
      'trackContentUsage',
      'gepostetAngeboten',
      'gepostetBekannt',
      'gepostetMelden',
      'gepostetOhneKontoMelden',
      'gepostetTeamsGezaehlt',
      'dankeSagen',
    ]);
    usage.gepostetBekannt.and.returnValue(true);
    usage.gepostetMelden.and.returnValue(of(3));
    usage.gepostetOhneKontoMelden.and.returnValue(of<MeldungOhneKontoErgebnis>('gezaehlt'));
    voting = jasmine.createSpyObj('VotingService', ['setLike', 'removeLike', 'setDislike', 'removeDislike']);
    voting.setLike.and.returnValue(of({ ...KEINE_STIMME, vote_type: 'like' }));
    voting.setDislike.and.returnValue(of({ ...KEINE_STIMME, vote_type: 'dislike' }));
    snackBar = jasmine.createSpyObj('MatSnackBar', ['open']);
    snackBar.open.and.returnValue({ onAction: () => of() } as any);
    clipboard = jasmine.createSpyObj('Clipboard', { copy: true });
    await TestBed.configureTestingModule({
      imports: [KartenAktionenComponent, NoopAnimationsModule],
      providers: [
        { provide: VotingService, useValue: voting },
        { provide: LoggingService, useValue: jasmine.createSpyObj('LoggingService', ['logInteraction', 'error']) },
        { provide: MatSnackBar, useValue: snackBar },
        { provide: Clipboard, useValue: clipboard },
        { provide: UsageTrackingService, useValue: usage },
        {
          provide: AuthService,
          useValue: { userInfo$: person$.asObservable(), getUserInfo: () => person$.value, login: () => undefined },
        },
        { provide: MatDialog, useValue: jasmine.createSpyObj('MatDialog', ['open']) },
        provideRouter([]),
        { provide: TEILEN_NAVIGATOR, useValue: {} },
        { provide: MeilensteinHinweisService, useValue: jasmine.createSpyObj('MeilensteinHinweisService', ['bestaetigen']) },
        { provide: WegmarkenGeraetService, useValue: jasmine.createSpyObj('WegmarkenGeraetService', ['antwortGepostet']) },
        {
          provide: FunktionenService,
          useValue: { an: (name: string) => signal(name === 'gepostet_ohne_konto' || name === 'danke_ohne_konto').asReadonly() },
        },
      ],
    }).compileComponents();
    merken = spyOn(TestBed.inject(ZuletztGenutztService), 'merken');
    fixture = TestBed.createComponent(KartenAktionenComponent);
    component = fixture.componentInstance;
    component.inhaltId = INHALT_ID;
    component.stimme = null;
    component.kopierText = 'Windkraft schafft Arbeitsplätze.';
    fixture.detectChanges();
  });

  const finde = (wahl: string) => (fixture.nativeElement as HTMLElement).querySelector<HTMLElement>(wahl);

  function anmeldungKommt(person: UserInfo): void {
    person$.next(person);
    fixture.detectChanges();
  }

  describe('Abstimmen', () => {
    function daumen(richtung: 'hoch' | 'runter' = 'hoch'): void {
      richtung === 'hoch' ? component.toggleLike() : component.toggleDislike();
      tick(50);
    }

    it('die Stimme bleibt stehen und geht, sobald die Anmeldung da ist', fakeAsync(() => {
      daumen();
      expect(component.isLiked).toBeTrue();
      expect(voting.setLike).not.toHaveBeenCalled();
      expect(snackBar.open).not.toHaveBeenCalled();

      anmeldungKommt(KIM);

      expect(voting.setLike).toHaveBeenCalledOnceWith(INHALT_ID);
      expect(component.isLiked).toBeTrue();
      expect(snackBar.open).not.toHaveBeenCalled();
    }));

    it('ohne Konto: erst mit der Antwort zurück und um Anmeldung bitten', fakeAsync(() => {
      daumen();
      anmeldungKommt(BESUCH);

      expect(voting.setLike).not.toHaveBeenCalled();
      expect(component.isLiked).toBeFalse();
      expect(snackBar.open).toHaveBeenCalledTimes(1);
    }));

    it('umentschieden, während gewartet wird: nur die letzte Stimme geht, einmal', fakeAsync(() => {
      daumen('hoch');
      daumen('runter');
      anmeldungKommt(KIM);

      expect(voting.setLike).not.toHaveBeenCalled();
      expect(voting.setDislike).toHaveBeenCalledOnceWith(INHALT_ID);
      expect(component.isDisliked).toBeTrue();
    }));

    it('Seite verlassen, während gewartet wird: ohne Konto keine Bitte auf der nächsten Seite', fakeAsync(() => {
      daumen();
      fixture.destroy();
      person$.next(BESUCH);

      expect(voting.setLike).not.toHaveBeenCalled();
      expect(snackBar.open).not.toHaveBeenCalled();
    }));

    it('Seite verlassen, während gewartet wird: mit Konto geht die Stimme trotzdem', fakeAsync(() => {
      daumen();
      fixture.destroy();
      person$.next(KIM);

      expect(voting.setLike).toHaveBeenCalledOnceWith(INHALT_ID);
    }));

    it('zurückgenommen, während gewartet wird: nichts geht, auch keine Bitte', fakeAsync(() => {
      daumen();
      daumen();
      anmeldungKommt(BESUCH);

      expect(voting.setLike).not.toHaveBeenCalled();
      expect(snackBar.open).not.toHaveBeenCalled();
    }));
  });

  describe('Kopieren', () => {
    it('schreibt sofort in die Zwischenablage und sagt es, ohne nach „Gepostet?“ zu fragen', () => {
      component.kopieren();
      fixture.detectChanges();

      expect(clipboard.copy).toHaveBeenCalledOnceWith('Windkraft schafft Arbeitsplätze.');
      expect(usage.trackContentUsage).toHaveBeenCalledTimes(1);
      expect(finde('.kopiert-erfolg')).not.toBeNull();
      expect(finde('.ja-gepostet')).toBeNull();
      expect(merken).not.toHaveBeenCalled();
    });

    it('mit Konto: „Ja, gepostet“ zählt für die Person, nie anonym', () => {
      component.kopieren();
      fixture.detectChanges();
      anmeldungKommt(KIM);

      finde('.ja-gepostet')!.click();

      expect(usage.gepostetMelden).toHaveBeenCalledOnceWith('kim', INHALT_ID);
      expect(usage.gepostetOhneKontoMelden).not.toHaveBeenCalled();
      expect(merken).toHaveBeenCalledOnceWith(INHALT_ID);
    });

    it('ohne Konto: die Frage kommt mit der Antwort und zählt anonym', () => {
      component.kopieren();
      fixture.detectChanges();
      anmeldungKommt(BESUCH);

      finde('.ja-gepostet')!.click();

      expect(usage.gepostetOhneKontoMelden).toHaveBeenCalledTimes(1);
      expect(usage.gepostetMelden).not.toHaveBeenCalled();
    });

    it('zweimal kopiert, während gewartet wird: eine Frage, eine Meldung', () => {
      component.kopieren();
      component.kopieren();
      fixture.detectChanges();
      usage.gepostetBekannt.and.returnValue(null);
      usage.gepostetAngeboten.and.returnValue(of(true));
      anmeldungKommt(KIM);

      expect(usage.gepostetAngeboten).toHaveBeenCalledTimes(1);
      expect((fixture.nativeElement as HTMLElement).querySelectorAll('.ja-gepostet').length).toBe(1);
    });

    it('Kasten schon zu: Die Antwort drängt ihn nicht wieder auf', () => {
      component.kopieren();
      fixture.detectChanges();
      component.kopiertErfolgSchliessen();
      fixture.detectChanges();
      // „Danke“ ohne Konto erst, wenn feststeht, dass es kein Konto gibt
      expect(finde('.danke-knopf')).toBeNull();

      anmeldungKommt(BESUCH);

      expect(finde('.kopiert-erfolg')).toBeNull();
      expect(finde('.danke-knopf')).not.toBeNull();
    });
  });
});
