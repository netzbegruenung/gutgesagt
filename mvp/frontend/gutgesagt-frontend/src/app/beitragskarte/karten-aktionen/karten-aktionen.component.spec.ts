import { UmfrageService } from '../../shared/umfrage/umfrage.service';
import { ComponentFixture, TestBed, fakeAsync, flushMicrotasks, tick } from '@angular/core/testing';
import { NO_ERRORS_SCHEMA, SimpleChange, signal } from '@angular/core';
import { NoopAnimationsModule } from '@angular/platform-browser/animations';
import { Clipboard } from '@angular/cdk/clipboard';
import { KOPIEREN_GESCHEITERT } from './zwischenablage';
import { By } from '@angular/platform-browser';
import { MatTooltip } from '@angular/material/tooltip';
import { MatDialog } from '@angular/material/dialog';
import { MatSnackBar } from '@angular/material/snack-bar';
import { Router, provideRouter } from '@angular/router';
import { BehaviorSubject, Subject, of, throwError } from 'rxjs';
import { BlockierenService } from '../../services/blockieren.service';
import { BreakpointObserver, BreakpointState } from '@angular/cdk/layout';

import { KartenAktionenComponent } from './karten-aktionen.component';
import { AuthService } from '../../auth/auth.service';
import { LoggingService } from '../../services/logging.service';
import { UsageTrackingService } from '../../services/usage-tracking.service';
import { VotingService } from '../../services/voting.service';
import { FunktionenService } from '../../services/funktionen.service';
import { MerklisteService } from '../../services/merkliste.service';
import { TEILEN_LINK_KOPIERT, TEILEN_NAVIGATOR, TEILEN_TOUCH, TeilenNavigator } from '../../shared/teilen.service';
import { MeilensteinHinweisService } from '../../meine-beitraege/meilenstein-hinweis.service';
import { WegmarkenGeraetService } from '../../shared/wegmarken-geraet/wegmarken-geraet.service';
import { GEPOSTET_FRAGE, GEPOSTET_GEMELDET, GEPOSTET_NICHT_GEZAEHLT, JA_GEPOSTET } from './gepostet-texte';
import { KopiertErfolgStelle } from './kopiert-erfolg-stelle';
import { BuehneService } from '../../shared/buehne/buehne.service';
import { KOPIERT_KURZ } from './kopiert-erfolg';
import {
  DANK_EIGENER_BEITRAG,
  DANK_SCHLICHT,
  DANK_UNTER_DEN_ERSTEN,
  DANK_ZAEHLT,
  STIMM_DANK_MS,
} from './stimm-dank-texte';

/**
 * Portiert aus commentary-result-item.component.voting.spec.ts; statt eines
 * Suchpakets mit user_vote bekommt die Leiste nur noch die ID und die Stimme.
 * Seit dem Abgleich gegen den Ausgangszustand kommen die Folgen Like/Dislike/Like
 * hinzu, bei denen frueher eine Stimme verloren ging.
 */
import { ZuletztGenutztService } from '../../shared/zuletzt-genutzt.service';
describe('KartenAktionenComponent - Abstimmen', () => {
  const INHALT_ID = '123e4567-e89b-12d3-a456-426614174000';

  let component: KartenAktionenComponent;
  let fixture: ComponentFixture<KartenAktionenComponent>;
  let votingService: jasmine.SpyObj<VotingService>;
  let snackBar: jasmine.SpyObj<MatSnackBar>;
  let meilensteinHinweis: jasmine.SpyObj<MeilensteinHinweisService>;
  /** Das Teilen-Menue des Geraets; ohne share wie am Desktop ohne Web Share API. */
  let nav: TeilenNavigator;
  /** Breite unter 600 px (Handy) */
  let handy$: BehaviorSubject<BreakpointState>;
  /** Merkliste angeboten (Schalter und Einwilligung) */
  let merklisteBereit: ReturnType<typeof signal<boolean>>;

  function stimmeAendern(stimme: 'like' | 'dislike' | null | undefined, vorher?: 'like' | 'dislike' | null): void {
    component.stimme = stimme;
    component.ngOnChanges({ stimme: new SimpleChange(vorher, stimme, false) });
  }

  beforeEach(async () => {
    const votingSpy = jasmine.createSpyObj('VotingService', [
      'setLike',
      'removeLike',
      'setDislike',
      'removeDislike',
      'getUserVotesBatch',
    ]);
    votingSpy.getUserVotesBatch.and.returnValue(of({}));
    const loggingSpy = jasmine.createSpyObj('LoggingService', ['logInteraction', 'logError', 'error', 'debug', 'info', 'warn']);
    const snackBarSpy = jasmine.createSpyObj('MatSnackBar', ['open']);
    const clipboardSpy = jasmine.createSpyObj('Clipboard', { copy: true });
    const usageTrackingSpy = jasmine.createSpyObj('UsageTrackingService', [
      'trackContentUsage',
      'gepostetAngeboten',
      'gepostetBekannt',
      'gepostetMelden',
    ]);
    usageTrackingSpy.gepostetAngeboten.and.returnValue(of(false));
    usageTrackingSpy.gepostetBekannt.and.returnValue(null);
    nav = {};
    const authServiceSpy = jasmine.createSpyObj('AuthService', ['getUserInfo', 'login']);
    authServiceSpy.getUserInfo.and.returnValue({ isAuthenticated: true, userId: 'test-user' });
    authServiceSpy.userInfo$ = new BehaviorSubject({ isAuthenticated: true, userId: 'test-user' });
    handy$ = new BehaviorSubject<BreakpointState>({ matches: false, breakpoints: {} });
    merklisteBereit = signal(false);

    await TestBed.configureTestingModule({
      imports: [KartenAktionenComponent],
      providers: [
        { provide: VotingService, useValue: votingSpy },
        { provide: LoggingService, useValue: loggingSpy },
        { provide: MatSnackBar, useValue: snackBarSpy },
        { provide: Clipboard, useValue: clipboardSpy },
        { provide: UsageTrackingService, useValue: usageTrackingSpy },
        { provide: AuthService, useValue: authServiceSpy },
        { provide: MatDialog, useValue: jasmine.createSpyObj('MatDialog', ['open']) },
        { provide: BlockierenService, useValue: { blockieren: () => of() } },
        // Echter Router, navigate als Spion: Der Erfolgskasten verlinkt ohne Konto nach
        // „Ja, gepostet“ per routerLink zur Anmeldung, und routerLink braucht ActivatedRoute.
        provideRouter([]),
        { provide: TEILEN_NAVIGATOR, useFactory: () => nav },
        // Teilen-Menue nur auf Touch-Geraeten (17.12.2026); diese Specs pruefen das Menue
        { provide: TEILEN_TOUCH, useValue: () => true },
        { provide: MeilensteinHinweisService, useValue: jasmine.createSpyObj('MeilensteinHinweisService', ['bestaetigen']) },
        { provide: WegmarkenGeraetService, useValue: jasmine.createSpyObj('WegmarkenGeraetService', ['antwortGepostet']) },
        { provide: BreakpointObserver, useValue: { observe: () => handy$.asObservable() } },
        {
          provide: MerklisteService,
          useValue: {
            bereit: () => merklisteBereit(),
            eintraege: signal([]).asReadonly(),
            istGemerkt: () => false,
            sicherstellen: () => undefined,
            umschalten: () => of(true),
          },
        },
      ],
      schemas: [NO_ERRORS_SCHEMA],
    }).compileComponents();

    spyOn(TestBed.inject(Router), 'navigate').and.resolveTo(true);
    fixture = TestBed.createComponent(KartenAktionenComponent);
    component = fixture.componentInstance;
    meilensteinHinweis = TestBed.inject(MeilensteinHinweisService) as jasmine.SpyObj<MeilensteinHinweisService>;
    votingService = TestBed.inject(VotingService) as jasmine.SpyObj<VotingService>;
    snackBar = TestBed.inject(MatSnackBar) as jasmine.SpyObj<MatSnackBar>;

    component.inhaltId = INHALT_ID;
    component.typ = 'commentary';
    component.kopierText = 'Test text';
    // Wie aus der Suche: keine eigene Stimme, die Leiste fragt nicht nach.
    component.stimme = null;
    component.ngOnInit();
  });

  describe('Zuletzt von dir genutzt (Jura 28.11.)', () => {
    let merken: jasmine.Spy;

    beforeEach(() => {
      merken = spyOn(TestBed.inject(ZuletztGenutztService), 'merken');
    });

    it('merkt die Antwort nach dem Kopieren', fakeAsync(() => {
      component.kopieren();
      tick(600);

      expect(merken).toHaveBeenCalledOnceWith(INHALT_ID);
    }));

    it('merkt die Antwort nach dem Teilen, nicht nach einem Abbruch', async () => {
      nav.share = jasmine.createSpy('share').and.rejectWith(new DOMException('abgebrochen', 'AbortError'));
      await component.teilen();
      expect(merken).not.toHaveBeenCalled();

      nav.share = jasmine.createSpy('share').and.resolveTo(undefined);
      await component.teilen();
      expect(merken).toHaveBeenCalledOnceWith(INHALT_ID);
    });

    it('merkt nichts in der Vorschau', fakeAsync(() => {
      component.vorschau = true;
      component.kopieren();
      tick(600);

      expect(merken).not.toHaveBeenCalled();
    }));
  });

  describe('Sofort-Dank (20.11.2026)', () => {
    function liked(): void {
      votingService.setLike.and.returnValue(of({ content_id: INHALT_ID, vote_type: 'like', message: '' }));
      component.toggleLike();
      tick(50);
    }

    it('zeigt den Dank als Snackbar, nicht in der Karte: kein Layout-Sprung', fakeAsync(() => {
      component.stimmenZaehlen = false;
      fixture.detectChanges();

      liked();
      fixture.detectChanges();

      expect(meilensteinHinweis.bestaetigen).toHaveBeenCalledOnceWith(DANK_UNTER_DEN_ERSTEN.text, 'Schließen', STIMM_DANK_MS, DANK_UNTER_DEN_ERSTEN.icon, true);
      // Wortlaut vom 20.11.2026 geschärft (ux-offen R26 #18: „zählt sie“ war unklar); das Symbol
      // steht getrennt, damit es nicht vorgelesen wird.
      expect(DANK_UNTER_DEN_ERSTEN).toEqual({ icon: '🌱', text: 'Danke! Du bist unter den Ersten. Sobald 3 Leute abgestimmt haben, zählt deine Stimme mit.' });
      expect(DANK_ZAEHLT).toEqual({ icon: 'daumen', text: 'Danke! Deine Stimme zählt.' });
      expect(DANK_SCHLICHT).toEqual({ icon: 'daumen', text: 'Danke für deine Stimme!' });
      expect(DANK_EIGENER_BEITRAG).toEqual({ icon: '✔️', text: 'Gespeichert. Eigene Stimmen zählen nicht.' });
      expect(fixture.nativeElement.querySelector('.stimm-dank')).toBeNull();
      expect((fixture.nativeElement as HTMLElement).textContent).not.toContain('Danke');
      // Kein zweiter Weg daneben: nur die eine Snackbar ueber den Meilenstein-Dienst.
      expect(snackBar.open).not.toHaveBeenCalled();
    }));

    it('dankt ab der Schwelle kurz, auch fuer „Nicht hilfreich“', fakeAsync(() => {
      votingService.setDislike.and.returnValue(of({ content_id: INHALT_ID, vote_type: 'dislike', message: '' }));
      component.stimmenZaehlen = true;

      component.toggleDislike();
      tick(50);

      expect(meilensteinHinweis.bestaetigen).toHaveBeenCalledOnceWith(DANK_ZAEHLT.text, 'Schließen', STIMM_DANK_MS, DANK_ZAEHLT.icon, true);
    }));

    it('dankt ohne Angabe zur Guete schlicht', fakeAsync(() => {
      liked();

      expect(meilensteinHinweis.bestaetigen).toHaveBeenCalledOnceWith(DANK_SCHLICHT.text, 'Schließen', STIMM_DANK_MS, DANK_SCHLICHT.icon, true);
    }));

    it('sagt am eigenen Beitrag, dass die Stimme nicht in die Guete zaehlt', fakeAsync(() => {
      component.stimmenZaehlen = false;
      component.eigeneStimmeImZaehler = false;

      liked();

      expect(meilensteinHinweis.bestaetigen).toHaveBeenCalledOnceWith(DANK_EIGENER_BEITRAG.text, 'Schließen', STIMM_DANK_MS, DANK_EIGENER_BEITRAG.icon, true);
    }));

    it('dankt beim Zuruecknehmen nicht', fakeAsync(() => {
      votingService.removeLike.and.returnValue(of({ content_id: INHALT_ID, vote_type: null, message: '' }));
      component.stimmenZaehlen = false;
      liked();
      expect(meilensteinHinweis.bestaetigen).toHaveBeenCalledTimes(1);

      component.toggleLike();
      tick(50);

      expect(meilensteinHinweis.bestaetigen).toHaveBeenCalledTimes(1);
    }));

    it('dankt auch, während im Erfolgskasten die Frage „Gepostet?“ steht', fakeAsync(() => {
      (TestBed.inject(UsageTrackingService) as jasmine.SpyObj<UsageTrackingService>).gepostetBekannt.and.returnValue(true);
      component.kopieren();
      fixture.detectChanges();
      expect(fixture.nativeElement.querySelector('.ja-gepostet')).not.toBeNull();
      component.stimmenZaehlen = false;

      liked();
      fixture.detectChanges();

      expect(meilensteinHinweis.bestaetigen).toHaveBeenCalledTimes(1);
      // Die Frage bleibt im Kasten stehen, die Dank-Snackbar verdrängt sie nicht.
      expect(fixture.nativeElement.querySelector('.ja-gepostet')).not.toBeNull();
      tick(600);
    }));

    it('nach einer Stimme bleibt der Kasten, tritt aber zurück: deren Rückmeldung hat das Wort (Bühne)', fakeAsync(() => {
      const buehne = TestBed.inject(BuehneService);
      component.kopieren();
      fixture.detectChanges();
      expect(buehne.frei('punkteflug', 'rueckmeldung')).toBeFalse();
      component.stimmenZaehlen = false;

      liked();
      fixture.detectChanges();

      expect(component.kopiertErfolg()).toBeTrue();
      expect(buehne.frei('punkteflug', 'rueckmeldung')).toBeTrue();
      tick(600);
    }));

    it('zeigt bei einem Fehler keinen Dank', fakeAsync(() => {
      votingService.setLike.and.returnValue(throwError(() => ({ status: 500 })));
      component.stimmenZaehlen = false;

      component.toggleLike();
      tick(50);

      expect(meilensteinHinweis.bestaetigen).not.toHaveBeenCalled();
    }));

    it('laesst das Ziel des Rundgangs (.stimmen) bei den Knoepfen', () => {
      fixture.detectChanges();

      expect(fixture.nativeElement.querySelector('.stimmen')).not.toBeNull();
    });
  });

  describe('Klickziele (R9)', () => {
    it('Stimme und Mehr haben ein Klickziel von mindestens 44 x 44 px, die sichtbare Größe bleibt', () => {
      fixture.detectChanges();
      const el = fixture.nativeElement as HTMLElement;
      const knoepfe = Array.from(el.querySelectorAll<HTMLElement>('.stimme-knopf, .teilen-knopf, .menue-knopf'));
      expect(knoepfe.length).toBeGreaterThan(0);
      for (const k of knoepfe) {
        const box = k.getBoundingClientRect();
        const davor = getComputedStyle(k, '::before');
        const hoehe = Math.max(box.height, parseFloat(davor.height) || 0);
        const breite = Math.max(box.width, parseFloat(davor.width) || 0);
        expect(hoehe).withContext(k.className).toBeGreaterThanOrEqual(44);
        expect(breite).withContext(k.className).toBeGreaterThanOrEqual(44);
      }
      const teilen = el.querySelector<HTMLElement>('.teilen-knopf, .menue-knopf');
      if (teilen) {
        expect(teilen.getBoundingClientRect().width).toBeLessThanOrEqual(40.5);
      }
    });
  });

  describe('Vote Initialization', () => {
    it('should initialize with no votes', () => {
      expect(component.isLiked).toBeFalse();
      expect(component.isDisliked).toBeFalse();
    });

    it('should initialize with like from search results', () => {
      component.stimme = 'like';
      component.ngOnInit();
      expect(component.isLiked).toBeTrue();
      expect(component.isDisliked).toBeFalse();
    });

    it('should initialize with dislike from search results', () => {
      component.stimme = 'dislike';
      component.ngOnInit();
      expect(component.isLiked).toBeFalse();
      expect(component.isDisliked).toBeTrue();
    });
  });

  describe('Like Functionality', () => {
    it('should set like when not voted', fakeAsync(() => {
      votingService.setLike.and.returnValue(of({ content_id: INHALT_ID, vote_type: 'like', message: '' } as any));

      component.toggleLike();
      tick(50);

      expect(votingService.setLike).toHaveBeenCalledWith(INHALT_ID);
      expect(component.isLiked).toBeTrue();
      expect(component.isDisliked).toBeFalse();
    }));

    it('should remove like when already liked', fakeAsync(() => {
      component.isLiked = true;
      votingService.removeLike.and.returnValue(of({ content_id: INHALT_ID, vote_type: null, message: '' } as any));

      component.toggleLike();
      tick(50);

      expect(votingService.removeLike).toHaveBeenCalledWith(INHALT_ID);
      expect(component.isLiked).toBeFalse();
      expect(component.isDisliked).toBeFalse();
    }));

    it('should change from dislike to like', fakeAsync(() => {
      component.isDisliked = true;
      votingService.setLike.and.returnValue(of({ content_id: INHALT_ID, vote_type: 'like', message: '' } as any));

      component.toggleLike();
      tick(50);

      expect(votingService.setLike).toHaveBeenCalledWith(INHALT_ID);
      expect(component.isLiked).toBeTrue();
      expect(component.isDisliked).toBeFalse();
    }));

    it('should handle error when setting like', fakeAsync(() => {
      votingService.setLike.and.returnValue(throwError(() => ({ status: 500, message: 'Server error' })));

      expect(component.isLiked).toBeFalse();
      expect(component.isDisliked).toBeFalse();

      component.toggleLike();
      expect(component.isLiked).toBeTrue();
      expect(component.isDisliked).toBeFalse();

      tick(50);

      expect(snackBar.open).toHaveBeenCalledWith('Fehler beim Abstimmen', 'Schließen', { duration: 3000 });
      expect(component.isLiked).toBeFalse();
      expect(component.isDisliked).toBeFalse();
    }));
  });

  describe('Vote Button State Management', () => {
    it('should prevent multiple simultaneous vote requests', fakeAsync(() => {
      votingService.setLike.and.returnValue(of({} as any));
      component.isVoting = true;
      const initialLikedState = component.isLiked;
      const initialDislikedState = component.isDisliked;

      component.toggleLike();
      tick(50);

      expect(votingService.setLike.calls.count()).toBe(0);
      expect(component.isLiked).toBe(initialLikedState);
      expect(component.isDisliked).toBe(initialDislikedState);
    }));

    it('should maintain correct button states after rapid toggling', fakeAsync(() => {
      votingService.setLike.and.returnValue(of({} as any));
      votingService.removeLike.and.returnValue(of({} as any));

      component.toggleLike();
      component.toggleLike();
      component.toggleLike();

      tick(50);

      expect(component.isLiked).toBeTrue();
      expect(component.isDisliked).toBeFalse();
      expect(votingService.setLike.calls.count()).toBe(1);
    }));

    it('schickt bei Like, Dislike, Like jede Stimme ab (keine geht verloren)', fakeAsync(() => {
      votingService.setLike.and.returnValue(of({} as any));
      votingService.setDislike.and.returnValue(of({} as any));

      component.toggleLike();
      tick(50);
      component.toggleDislike();
      tick(50);
      component.toggleLike();
      tick(50);

      expect(votingService.setLike.calls.count()).toBe(2);
      expect(votingService.setDislike.calls.count()).toBe(1);
      expect(component.isLiked).toBeTrue();
      expect(component.isDisliked).toBeFalse();
    }));

    it('schickt bei Dislike, Like, Dislike jede Stimme ab', fakeAsync(() => {
      votingService.setLike.and.returnValue(of({} as any));
      votingService.setDislike.and.returnValue(of({} as any));

      component.toggleDislike();
      tick(50);
      component.toggleLike();
      tick(50);
      component.toggleDislike();
      tick(50);

      expect(votingService.setDislike.calls.count()).toBe(2);
      expect(votingService.setLike.calls.count()).toBe(1);
      expect(component.isDisliked).toBeTrue();
    }));

    it('nimmt nach Like, Dislike das Dislike wieder zurueck', fakeAsync(() => {
      votingService.setLike.and.returnValue(of({} as any));
      votingService.setDislike.and.returnValue(of({} as any));
      votingService.removeDislike.and.returnValue(of({} as any));

      component.toggleLike();
      tick(50);
      component.toggleDislike();
      tick(50);
      component.toggleDislike();
      tick(50);

      expect(votingService.removeDislike).toHaveBeenCalledWith(INHALT_ID);
      expect(votingService.removeLike).not.toHaveBeenCalled();
      expect(component.isLiked).toBeFalse();
      expect(component.isDisliked).toBeFalse();
    }));

    it('schickt bei Like und Dislike innerhalb der Entprellung nur den Endstand', fakeAsync(() => {
      votingService.setDislike.and.returnValue(of({} as any));

      component.toggleLike();
      component.toggleDislike();
      tick(50);

      expect(votingService.setLike).not.toHaveBeenCalled();
      expect(votingService.setDislike.calls.count()).toBe(1);
      expect(component.isDisliked).toBeTrue();
    }));

    it('schickt nichts, wenn der Endstand dem Ausgang entspricht', fakeAsync(() => {
      stimmeAendern('like');

      component.toggleDislike();
      component.toggleLike();
      tick(50);

      expect(votingService.setLike).not.toHaveBeenCalled();
      expect(votingService.setDislike).not.toHaveBeenCalled();
      expect(component.isLiked).toBeTrue();
    }));

    it('nimmt bei einem Fehler auf den gespeicherten Stand zurueck, nicht auf leer', fakeAsync(() => {
      stimmeAendern('like');
      votingService.setDislike.and.returnValue(throwError(() => ({ status: 500 })));

      component.toggleDislike();
      tick(50);

      expect(component.isLiked).toBeTrue();
      expect(component.isDisliked).toBeFalse();
    }));

    it('should reset vote states for non-authenticated users', fakeAsync(() => {
      const authService = TestBed.inject(AuthService) as jasmine.SpyObj<AuthService>;
      authService.getUserInfo.and.returnValue({ isAuthenticated: false } as any);
      snackBar.open.and.returnValue({ onAction: jasmine.createSpy('onAction').and.returnValue(of()) } as any);

      component.isLiked = false;
      component.isDisliked = false;

      component.toggleLike();
      tick(50);

      expect(component.isLiked).toBeFalsy();
      expect(component.isDisliked).toBeFalsy();
      expect(snackBar.open).toHaveBeenCalledWith('Bitte melde dich an, um abzustimmen', 'Anmelden', {
        duration: 5000,
      });
    }));

    it('"Anmelden" in der Snackbar meldet mit Anlass Abstimmen an; die Stimme gibt die App nicht ab', fakeAsync(() => {
      const authService = TestBed.inject(AuthService) as jasmine.SpyObj<AuthService>;
      authService.getUserInfo.and.returnValue({ isAuthenticated: false } as any);
      snackBar.open.and.returnValue({ onAction: () => of(undefined) } as any);

      component.toggleLike();
      tick(50);

      expect(authService.login).toHaveBeenCalledWith('abstimmen');
      expect(votingService.setLike).not.toHaveBeenCalled();
    }));
  });

  describe('Dislike Functionality', () => {
    it('should set dislike when not voted', fakeAsync(() => {
      votingService.setDislike.and.returnValue(of({} as any));

      component.toggleDislike();
      tick(50);

      expect(votingService.setDislike).toHaveBeenCalledWith(INHALT_ID);
      expect(component.isLiked).toBeFalse();
      expect(component.isDisliked).toBeTrue();
    }));

    it('should remove dislike when already disliked', fakeAsync(() => {
      component.isDisliked = true;
      votingService.removeDislike.and.returnValue(of({} as any));

      component.toggleDislike();
      tick(50);

      expect(votingService.removeDislike).toHaveBeenCalledWith(INHALT_ID);
      expect(component.isLiked).toBeFalse();
      expect(component.isDisliked).toBeFalse();
    }));

    it('should change from like to dislike', fakeAsync(() => {
      component.isLiked = true;
      votingService.setDislike.and.returnValue(of({} as any));

      component.toggleDislike();
      tick(50);

      expect(votingService.setDislike).toHaveBeenCalledWith(INHALT_ID);
      expect(component.isLiked).toBeFalse();
      expect(component.isDisliked).toBeTrue();
    }));

    it('should handle error when setting dislike', fakeAsync(() => {
      votingService.setDislike.and.returnValue(throwError(() => ({ status: 500, message: 'Server error' })));

      expect(component.isLiked).toBeFalse();
      expect(component.isDisliked).toBeFalse();

      component.toggleDislike();
      expect(component.isDisliked).toBeTrue();
      expect(component.isLiked).toBeFalse();

      tick(50);

      expect(snackBar.open).toHaveBeenCalledWith('Fehler beim Abstimmen', 'Schließen', { duration: 3000 });
      expect(component.isLiked).toBeFalse();
      expect(component.isDisliked).toBeFalse();
    }));
  });

  describe('Eigene Stimme, wo die Liste sie nicht kennt (Befund 01.12.)', () => {
    /** Eine Karte aus „Frisch aus der Community“: ohne user_vote, also stimme undefined. */
    function karteOhneStimme(id = INHALT_ID): void {
      component.inhaltId = id;
      stimmeAendern(undefined, null);
    }

    it('lädt die eigene Stimme nach und zeigt sie', fakeAsync(() => {
      votingService.getUserVotesBatch.and.returnValue(of({ [INHALT_ID]: 'like' }));

      karteOhneStimme();
      expect(component.stimmeLaedt).toBeTrue();
      flushMicrotasks();

      expect(votingService.getUserVotesBatch).toHaveBeenCalledOnceWith([INHALT_ID]);
      expect(component.isLiked).toBeTrue();
      expect(component.stimmeLaedt).toBeFalse();
    }));

    it('der zweite Daumen nimmt die Stimme zurück wie auf der Beitragsseite, ohne erneuten Dank', fakeAsync(() => {
      votingService.getUserVotesBatch.and.returnValue(of({ [INHALT_ID]: 'like' }));
      votingService.removeLike.and.returnValue(of({ content_id: INHALT_ID, vote_type: null, message: '' }));
      karteOhneStimme();
      flushMicrotasks();

      component.toggleLike();
      tick(50);

      expect(votingService.setLike).not.toHaveBeenCalled();
      expect(votingService.removeLike).toHaveBeenCalledOnceWith(INHALT_ID);
      expect(meilensteinHinweis.bestaetigen).not.toHaveBeenCalled();
      expect(component.isLiked).toBeFalse();
    }));

    it('ignoriert Klicks, solange die Stimme lädt', fakeAsync(() => {
      votingService.getUserVotesBatch.and.returnValue(of({ [INHALT_ID]: 'like' }));
      karteOhneStimme();

      component.toggleLike();
      tick(50);

      expect(votingService.setLike).not.toHaveBeenCalled();
      expect(votingService.removeLike).not.toHaveBeenCalled();
      expect(component.isLiked).toBeTrue();
    }));

    it('bleibt bedienbar ohne Stimme, wenn das Nachladen scheitert', fakeAsync(() => {
      votingService.getUserVotesBatch.and.returnValue(throwError(() => ({ status: 503 })));
      karteOhneStimme();
      flushMicrotasks();

      expect(component.stimmeLaedt).toBeFalse();
      expect(component.isLiked).toBeFalse();
    }));

    it('fragt mit Stimme aus der Liste (auch null) nicht nach', fakeAsync(() => {
      stimmeAendern('like', null);
      stimmeAendern(null, 'like');
      flushMicrotasks();

      expect(votingService.getUserVotesBatch).not.toHaveBeenCalled();
    }));

    it('fragt nicht nach, wenn niemand angemeldet ist', fakeAsync(() => {
      (TestBed.inject(AuthService) as jasmine.SpyObj<AuthService>).getUserInfo.and.returnValue({ isAuthenticated: false } as any);
      karteOhneStimme();
      flushMicrotasks();

      expect(votingService.getUserVotesBatch).not.toHaveBeenCalled();
      expect(component.stimmeLaedt).toBeFalse();
    }));

    it('fragt nicht nach in Vorschau, Album und ohne Stimm-Knöpfe', fakeAsync(() => {
      for (const setzen of [() => (component.vorschau = true), () => (component.album = true), () => (component.abstimmenSichtbar = false)]) {
        component.vorschau = false;
        component.album = false;
        component.abstimmenSichtbar = true;
        setzen();
        karteOhneStimme();
        flushMicrotasks();
      }

      expect(votingService.getUserVotesBatch).not.toHaveBeenCalled();
    }));

    it('zeigt eine eben abgegebene Stimme auf einer später geladenen Karte, ohne zu fragen', fakeAsync(() => {
      votingService.setLike.and.returnValue(of({ content_id: INHALT_ID, vote_type: 'like', message: '' }));
      component.toggleLike();
      tick(50);

      // Dieselbe Karte auf der Startseite, frisch angelegt: Ihre Liste kennt die Stimme nicht.
      const zweite = TestBed.createComponent(KartenAktionenComponent).componentInstance;
      zweite.inhaltId = INHALT_ID;
      zweite.ngOnInit();
      flushMicrotasks();

      expect(zweite.isLiked).toBeTrue();
      expect(votingService.getUserVotesBatch).not.toHaveBeenCalled();
    }));

    it('folgt einer Stimme an einer anderen Karte desselben Beitrags', fakeAsync(() => {
      const andere = TestBed.createComponent(KartenAktionenComponent).componentInstance;
      andere.inhaltId = INHALT_ID;
      andere.stimme = null;
      andere.ngOnInit();
      votingService.setDislike.and.returnValue(of({ content_id: INHALT_ID, vote_type: 'dislike', message: '' }));

      component.toggleDislike();
      tick(50);

      expect(andere.isDisliked).toBeTrue();
    }));

    it('bündelt alle Karten eines Durchlaufs in eine Anfrage', fakeAsync(() => {
      const ZWEITE_ID = '223e4567-e89b-12d3-a456-426614174000';
      votingService.getUserVotesBatch.and.returnValue(of({ [ZWEITE_ID]: 'dislike' }));
      const zweite = TestBed.createComponent(KartenAktionenComponent).componentInstance;
      zweite.inhaltId = ZWEITE_ID;

      karteOhneStimme();
      zweite.ngOnInit();
      flushMicrotasks();

      expect(votingService.getUserVotesBatch).toHaveBeenCalledOnceWith([INHALT_ID, ZWEITE_ID]);
      expect(component.isLiked || component.isDisliked).toBeFalse();
      expect(zweite.isDisliked).toBeTrue();
    }));

    it('vergisst die Stimmen beim Wechsel des Kontos (zwei Konten auf einem Gerät)', fakeAsync(() => {
      const auth = TestBed.inject(AuthService) as jasmine.SpyObj<AuthService>;
      votingService.setLike.and.returnValue(of({ content_id: INHALT_ID, vote_type: 'like', message: '' }));
      component.toggleLike();
      tick(50);

      auth.getUserInfo.and.returnValue({ isAuthenticated: true, userId: 'zweite-person' } as any);
      const karte = TestBed.createComponent(KartenAktionenComponent).componentInstance;
      karte.inhaltId = INHALT_ID;
      karte.ngOnInit();
      flushMicrotasks();

      expect(votingService.getUserVotesBatch).toHaveBeenCalledOnceWith([INHALT_ID]);
      expect(karte.isLiked).toBeFalse();
    }));

    it('gibt die Knöpfe frei, wenn während der Abfrage ein anderes Konto angemeldet wird', fakeAsync(() => {
      const antwort = new Subject<{ [key: string]: string }>();
      votingService.getUserVotesBatch.and.returnValue(antwort);
      karteOhneStimme();
      flushMicrotasks();

      (TestBed.inject(AuthService) as jasmine.SpyObj<AuthService>).getUserInfo.and.returnValue({
        isAuthenticated: true,
        userId: 'zweite-person',
      } as any);
      antwort.next({ [INHALT_ID]: 'like' });

      expect(component.stimmeLaedt).toBeFalse();
      expect(component.isLiked).toBeFalse();
    }));

    it('rechnet die nachgeladene Stimme nicht doppelt in den Zähler', fakeAsync(() => {
      votingService.getUserVotesBatch.and.returnValue(of({ [INHALT_ID]: 'like' }));
      component.hilfreich = 4;
      karteOhneStimme();
      flushMicrotasks();

      expect(component.zahlHilfreich).toBe(4);
    }));
  });

  describe('Vote State Management', () => {
    it('should update vote state when input changes with like', () => {
      stimmeAendern('like');

      expect(component.isLiked).toBeTrue();
      expect(component.isDisliked).toBeFalse();
    });

    it('should update vote state when input changes with dislike', () => {
      stimmeAendern('dislike');

      expect(component.isLiked).toBeFalse();
      expect(component.isDisliked).toBeTrue();
    });

    it('should reset vote state when input changes to no vote', () => {
      component.isLiked = true;
      component.isDisliked = false;

      stimmeAendern(null, 'like');

      expect(component.isLiked).toBeFalse();
      expect(component.isDisliked).toBeFalse();
    });
  });

  describe('Vote Button State', () => {
    beforeEach(() => {
      fixture.detectChanges();
    });

    function stimmKnoepfe(): HTMLButtonElement[] {
      return Array.from(fixture.nativeElement.querySelectorAll('.stimme-knopf'));
    }

    it('should apply active-button class when liked', () => {
      fixture.componentRef.setInput('stimme', 'like');
      fixture.detectChanges();

      expect(stimmKnoepfe()[0].classList.contains('active-button')).toBeTrue();
    });

    it('should apply active-button class when disliked', () => {
      fixture.componentRef.setInput('stimme', 'dislike');
      fixture.detectChanges();

      expect(stimmKnoepfe()[1].classList.contains('active-button')).toBeTrue();
    });

    it('should not apply active-button class when not voted', () => {
      stimmKnoepfe().forEach((knopf) => {
        expect(knopf.classList.contains('active-button')).toBeFalse();
      });
    });
  });

  describe('Rate Limiting', () => {
    const zuViele = { status: 429, headers: { get: (header: string) => (header === 'Retry-After' ? '30' : null) } };

    it('should handle rate limit error gracefully for like', fakeAsync(() => {
      votingService.setLike.and.returnValue(throwError(() => zuViele));

      component.toggleLike();
      tick(50);

      expect(snackBar.open).toHaveBeenCalledWith('Zu viele Anfragen. Bitte warte 30 Sekunden.', 'OK', {
        duration: 5000,
      });
    }));

    it('should handle rate limit error gracefully for dislike', fakeAsync(() => {
      votingService.setDislike.and.returnValue(throwError(() => zuViele));

      component.toggleDislike();
      tick(50);

      expect(snackBar.open).toHaveBeenCalledWith('Zu viele Anfragen. Bitte warte 30 Sekunden.', 'OK', {
        duration: 5000,
      });
    }));

    it('fordert ohne Art.-9-Einwilligung nicht zum Anmelden auf; den Hinweis zeigt der Interceptor (#489)', fakeAsync(() => {
      votingService.setLike.and.returnValue(
        throwError(() => ({ status: 403, error: { detail: 'art9_einwilligung_fehlt' } })),
      );

      component.toggleLike();
      tick(50);

      expect(snackBar.open).not.toHaveBeenCalled();
    }));
  });

  describe('Kopieren', () => {
    it('kopiert den Text, zaehlt die Nutzung und meldet es der Karte', () => {
      const clipboard = TestBed.inject(Clipboard) as jasmine.SpyObj<Clipboard>;
      const usage = TestBed.inject(UsageTrackingService) as jasmine.SpyObj<UsageTrackingService>;
      const kopiert = jasmine.createSpy('kopiert');
      component.kopiert.subscribe(kopiert);

      component.kopieren();

      expect(clipboard.copy).toHaveBeenCalledWith('Test text');
      expect(usage.trackContentUsage).toHaveBeenCalledWith(INHALT_ID, undefined);
      expect(kopiert).toHaveBeenCalled();
    });

    it('hat keinen Pfeil neben Kopieren, ohne zweite Variante auch keinen Menueeintrag (#641)', () => {
      fixture.detectChanges();
      fixture.nativeElement.querySelector('.menue-knopf').click();
      fixture.detectChanges();

      expect(fixture.nativeElement.querySelectorAll('.kopieren button').length).toBe(1);
      expect(document.querySelector('.zweite-kopie')).toBeNull();
    });

    it('zeigt die zweite Variante oben im ⋮-Menue, nach „Weiterschreiben“ (#641; "Link kopieren" ist in „Teilen“ aufgegangen)', () => {
      fixture.componentRef.setInput('zweiteKopie', { text: 'Test text', wort: 'Nur Text kopieren' });
      fixture.detectChanges();

      fixture.nativeElement.querySelector('.menue-knopf').click();
      fixture.detectChanges();

      const eintraege = Array.from(document.querySelectorAll('.mat-mdc-menu-item-text')).map((eintrag) => eintrag.textContent!.trim());
      // „Weiterschreiben“ zuerst (Variante A, 09.12.), „Als Bild teilen“ (Basisfunktion) wie bisher davor
      expect(eintraege.slice(0, 4)).toEqual(['Weiterschreiben', 'Teilen', 'Als Bild teilen', 'Nur Text kopieren']);
      expect(eintraege).not.toContain('Link kopieren');
      expect(fixture.nativeElement.querySelectorAll('.kopieren button').length).toBe(1);
    });

    it('sagt im Tooltip, was der Knopf kopiert (#641)', () => {
      fixture.componentRef.setInput('kopierHinweis', 'Kopiert Text und Quelle');
      fixture.detectChanges();

      const tooltip = fixture.debugElement.query(By.css('.kopieren-knopf')).injector.get(MatTooltip);
      expect(tooltip.message).toBe('Kopiert Text und Quelle');
    });

    it('kopiert die zweite Variante und zaehlt auch das als Nutzung', () => {
      const clipboard = TestBed.inject(Clipboard) as jasmine.SpyObj<Clipboard>;
      const usage = TestBed.inject(UsageTrackingService) as jasmine.SpyObj<UsageTrackingService>;
      const kopiert = jasmine.createSpy('kopiert');
      component.kopiert.subscribe(kopiert);
      component.zweiteKopie = { text: 'Test text', wort: 'Nur Text kopieren' };

      component.zweiteKopieren();

      expect(clipboard.copy).toHaveBeenCalledWith('Test text');
      expect(usage.trackContentUsage).toHaveBeenCalledWith(INHALT_ID, undefined);
      expect(kopiert).toHaveBeenCalled();
    });

    it('kopiert ueber den Knopf den Standardtext, auch wenn es eine zweite Variante gibt', () => {
      const clipboard = TestBed.inject(Clipboard) as jasmine.SpyObj<Clipboard>;
      const usage = TestBed.inject(UsageTrackingService) as jasmine.SpyObj<UsageTrackingService>;
      component.zweiteKopie = { text: 'Test text', wort: 'Nur Text kopieren' };

      component.kopieren();

      expect(clipboard.copy).toHaveBeenCalledWith('Test text');
      expect(usage.trackContentUsage).toHaveBeenCalledTimes(1);
    });

    it('meldet ohne Luecke im Erfolgskasten statt mit der Snackbar (#785, Basisfunktion)', () => {
      component.kopieren();

      expect(snackBar.open).not.toHaveBeenCalled();
      expect(component.kopiertErfolg()).toBeTrue();
    });

    describe('wenn der Browser das Kopieren ablehnt', () => {
      let usage: jasmine.SpyObj<UsageTrackingService>;
      let kopiert: jasmine.Spy;

      beforeEach(() => {
        usage = TestBed.inject(UsageTrackingService) as jasmine.SpyObj<UsageTrackingService>;
        kopiert = jasmine.createSpy('kopiert');
        component.kopiert.subscribe(kopiert);
      });

      function ablehnen(): void {
        (TestBed.inject(Clipboard) as jasmine.SpyObj<Clipboard>).copy.and.returnValue(false);
      }

      const abwarten = () => new Promise((fertig) => setTimeout(fertig));

      it('versucht es ein zweites Mal ueber navigator.clipboard und meldet erst dann „Kopiert.“', async () => {
        ablehnen();
        const schreiben = spyOn(navigator.clipboard, 'writeText').and.resolveTo();

        component.kopieren();
        expect(component.kopiertErfolg()).toBeFalse();
        await abwarten();

        expect(schreiben).toHaveBeenCalledOnceWith('Test text');
        expect(component.kopiertErfolg()).toBeTrue();
        expect(usage.trackContentUsage).toHaveBeenCalledTimes(1);
        expect(snackBar.open).not.toHaveBeenCalled();
      });

      it('sagt es ehrlich, wenn beide Wege scheitern: kein „Kopiert.“, keine Nutzung', async () => {
        ablehnen();
        spyOn(navigator.clipboard, 'writeText').and.rejectWith(new Error('gesperrt'));

        component.kopieren();
        await abwarten();

        expect(snackBar.open.calls.mostRecent().args[0]).toBe(KOPIEREN_GESCHEITERT);
        expect(component.kopiertErfolg()).toBeFalse();
        expect(usage.trackContentUsage).not.toHaveBeenCalled();
        expect(kopiert).not.toHaveBeenCalled();
      });

      it('laesst kein „Kopiert.“ von vorhin neben der Absage stehen', async () => {
        component.kopieren();
        expect(component.kopiertErfolg()).toBeTrue();

        ablehnen();
        spyOn(navigator.clipboard, 'writeText').and.rejectWith(new Error('gesperrt'));
        component.kopieren();
        await abwarten();

        expect(component.kopiertErfolg()).toBeFalse();
      });
    });

    describe('mit Platzhalter (Persona-Test Dennis)', () => {
      const MIT_PLATZHALTER = 'Gut. [Hier ein eigenes Erlebnis: …] Ende.';
      let dialog: jasmine.SpyObj<MatDialog>;
      let clipboard: jasmine.SpyObj<Clipboard>;
      let usage: jasmine.SpyObj<UsageTrackingService>;

      function dialogSchliesstMit(ergebnis: { text: string } | undefined): void {
        dialog.open.and.returnValue({ afterClosed: () => of(ergebnis) } as any);
      }

      beforeEach(() => {
        dialog = TestBed.inject(MatDialog) as jasmine.SpyObj<MatDialog>;
        clipboard = TestBed.inject(Clipboard) as jasmine.SpyObj<Clipboard>;
        usage = TestBed.inject(UsageTrackingService) as jasmine.SpyObj<UsageTrackingService>;
        component.kopierText = MIT_PLATZHALTER;
      });

      it('fragt vor dem Kopieren im Dialog nach dem eigenen Satz und kopiert selbst nichts', () => {
        dialogSchliesstMit(undefined);

        component.kopieren();

        expect(dialog.open).toHaveBeenCalledTimes(1);
        expect(dialog.open.calls.mostRecent().args[1]!.data).toEqual({ text: MIT_PLATZHALTER });
        expect(clipboard.copy).not.toHaveBeenCalled();
      });

      it('zaehlt abgebrochen nichts und meldet nichts', () => {
        const kopiert = jasmine.createSpy('kopiert');
        component.kopiert.subscribe(kopiert);
        dialogSchliesstMit(undefined);

        component.kopieren();

        expect(usage.trackContentUsage).not.toHaveBeenCalled();
        expect(kopiert).not.toHaveBeenCalled();
        expect(snackBar.open).not.toHaveBeenCalled();
      });

      it('zaehlt den gefuellten Text wie normales Kopieren und meldet es wie dort (Erfolgskasten)', () => {
        const kopiert = jasmine.createSpy('kopiert');
        component.kopiert.subscribe(kopiert);
        dialogSchliesstMit({ text: 'Gut. Mein Satz. Ende.' });

        component.kopieren();

        expect(usage.trackContentUsage).toHaveBeenCalledOnceWith(INHALT_ID, undefined);
        expect(kopiert).toHaveBeenCalledTimes(1);
        expect(snackBar.open).not.toHaveBeenCalled();
        expect(component.kopiertErfolg()).toBeTrue();
      });

      it('fragt beim Teilen nach dem eigenen Satz und teilt den gefuellten Text, nie die Klammer', async () => {
        nav.share = jasmine.createSpy('share').and.resolveTo(undefined);
        dialogSchliesstMit({ text: 'Gut. Mein Satz. Ende.' });

        await component.teilen();

        expect(dialog.open.calls.mostRecent().args[1]!.data).toEqual({ text: MIT_PLATZHALTER });
        expect((nav.share as jasmine.Spy).calls.mostRecent().args[0].text).toBe('Gut. Mein Satz. Ende.');
        expect(usage.trackContentUsage).toHaveBeenCalledTimes(1);
      });

      it('teilt abgebrochen nichts und zaehlt nichts', async () => {
        nav.share = jasmine.createSpy('share').and.resolveTo(undefined);
        dialogSchliesstMit(undefined);

        await component.teilen();

        expect(nav.share).not.toHaveBeenCalled();
        expect(usage.trackContentUsage).not.toHaveBeenCalled();
        // und danach geht Teilen wieder
        component.kopierText = 'Ohne Luecke';
        await component.teilen();
        expect(nav.share).toHaveBeenCalledTimes(1);
      });

      it('fragt auch bei "Nur Text kopieren" aus dem Menue', () => {
        dialogSchliesstMit({ text: 'Gut. Ende.' });
        component.zweiteKopie = { text: `${MIT_PLATZHALTER}`, wort: 'Nur Text kopieren' };

        component.zweiteKopieren();

        expect(dialog.open.calls.mostRecent().args[1]!.data).toEqual({ text: `${MIT_PLATZHALTER}` });
        expect(usage.trackContentUsage).toHaveBeenCalledTimes(1);
      });

      it('oeffnet in der Vorschau keinen Dialog', () => {
        component.vorschau = true;

        component.kopieren();

        expect(dialog.open).not.toHaveBeenCalled();
      });
    });

    it('oeffnet „Hinweis geben“ mit ID und Typ', () => {
      const dialog = TestBed.inject(MatDialog) as jasmine.SpyObj<MatDialog>;
      dialog.open.and.returnValue({ afterClosed: () => of(undefined) } as any);

      component.hinweisGeben();

      expect(dialog.open.calls.mostRecent().args[1]!.data).toEqual({
        inhaltId: INHALT_ID,
        inhaltTyp: 'commentary',
        unpassendAngeboten: false,
      });
    });
  });

  describe('Rückmeldung „Gepostet?“ (#643) im Erfolgskasten (kopiert_erfolg ist Basisfunktion)', () => {
    let usage: jasmine.SpyObj<UsageTrackingService>;

    beforeEach(() => {
      usage = TestBed.inject(UsageTrackingService) as jasmine.SpyObj<UsageTrackingService>;
      fixture.detectChanges();
    });

    function kopieren(): void {
      component.kopieren();
      fixture.detectChanges();
    }

    function kasten(): HTMLElement | null {
      return fixture.nativeElement.querySelector('.kopiert-erfolg');
    }

    function jaKnopf(): HTMLButtonElement | null {
      return fixture.nativeElement.querySelector('.ja-gepostet');
    }

    /** „✓ Gepostet“ als Text an der Stelle des Knopfs (15.12.2026). */
    function fertig(): HTMLElement | null {
      return fixture.nativeElement.querySelector('[data-testid="gepostet-fertig"]');
    }

    function dank(): string {
      return (fixture.nativeElement.querySelector('.erfolg-gepostet-dank')?.textContent ?? '').trim();
    }

    it('bestätigt sofort und stellt die Frage in den Kasten, sobald der Server sie anbietet', () => {
      const antwort = new Subject<boolean>();
      usage.gepostetAngeboten.and.returnValue(antwort.asObservable());

      kopieren();

      expect(snackBar.open).not.toHaveBeenCalled();
      expect(kasten()!.textContent).toContain(KOPIERT_KURZ);
      expect(usage.gepostetAngeboten).toHaveBeenCalledWith('test-user');
      expect(jaKnopf()).toBeNull();

      antwort.next(true);
      fixture.detectChanges();

      expect(kasten()!.textContent).toContain(GEPOSTET_FRAGE);
      expect(jaKnopf()!.textContent!.trim()).toBe(JA_GEPOSTET);
      expect(usage.gepostetMelden).not.toHaveBeenCalled();
    });

    it('fragt sofort im Kasten, wenn das Angebot schon bekannt ist', () => {
      usage.gepostetBekannt.and.returnValue(true);

      kopieren();

      expect(snackBar.open).not.toHaveBeenCalled();
      expect(jaKnopf()).not.toBeNull();
      expect(usage.gepostetAngeboten).not.toHaveBeenCalled();
    });

    it('der Knopf bleibt ohne Frist stehen, bis die Person den Kasten schließt', fakeAsync(() => {
      usage.gepostetBekannt.and.returnValue(true);
      kopieren();

      tick(10 * 60 * 1000);
      fixture.detectChanges();
      expect(jaKnopf()).not.toBeNull();

      (fixture.nativeElement.querySelector('.erfolg-schliessen') as HTMLButtonElement).click();
      fixture.detectChanges();
      expect(jaKnopf()).toBeNull();
      expect(kasten()).toBeNull();
    }));

    it('fragt den Server nicht, wenn schon feststeht, dass nichts angeboten wird', () => {
      usage.gepostetBekannt.and.returnValue(false);

      kopieren();

      expect(snackBar.open).not.toHaveBeenCalled();
      expect(usage.gepostetAngeboten).not.toHaveBeenCalled();
      expect(kasten()).not.toBeNull();
      expect(jaKnopf()).toBeNull();
    });

    it('dankt nicht und nimmt die Frage weg, wenn der Server sie inzwischen nicht mehr anbietet', () => {
      usage.gepostetBekannt.and.returnValue(true);
      usage.gepostetMelden.and.returnValue(of('nicht_angeboten' as const));
      const aufgabe = spyOn(TestBed.inject(UmfrageService), 'aufgabeErledigt');
      kopieren();

      jaKnopf()!.click();
      fixture.detectChanges();

      expect(usage.gepostetMelden).toHaveBeenCalledWith('test-user', INHALT_ID);
      expect(aufgabe).not.toHaveBeenCalled();
      expect(jaKnopf()).toBeNull();
      expect(dank()).toBe('');
      expect(snackBar.open).not.toHaveBeenCalled();
      // Nicht gezählt: keine Wegmarke „Erste Antwort gepostet“
      expect(TestBed.inject(WegmarkenGeraetService).antwortGepostet).not.toHaveBeenCalled();
    });

    it('in einem Blatt über der Seite kommt keine Einladung zur Umfrage (mitten im Ablauf)', () => {
      usage.gepostetBekannt.and.returnValue(true);
      usage.gepostetMelden.and.returnValue(of(3));
      const aufgabe = spyOn(TestBed.inject(UmfrageService), 'aufgabeErledigt');
      const blatt = document.createElement('div');
      blatt.className = 'cdk-overlay-container';
      document.body.appendChild(blatt);
      blatt.appendChild(fixture.nativeElement);
      kopieren();

      jaKnopf()!.click();
      fixture.detectChanges();

      expect(aufgabe).not.toHaveBeenCalled();
      blatt.remove();
    });

    it('scheitert das Zählen, steht der Knopf wieder bereit und ein zweites Tippen meldet erneut', () => {
      usage.gepostetBekannt.and.returnValue(true);
      usage.gepostetMelden.and.returnValues(of(null), of(3));
      const aufgabe = spyOn(TestBed.inject(UmfrageService), 'aufgabeErledigt');
      kopieren();
      // Kopieren allein ist noch keine erledigte Aufgabe
      expect(aufgabe).not.toHaveBeenCalled();

      jaKnopf()!.click();
      fixture.detectChanges();

      expect(dank()).toBe(GEPOSTET_NICHT_GEZAEHLT);
      // Gescheitert: auch keine Einladung zur Umfrage
      expect(aufgabe).not.toHaveBeenCalled();
      // Gescheitert: noch keine Wegmarke, erst nach dem Erfolg
      expect(TestBed.inject(WegmarkenGeraetService).antwortGepostet).not.toHaveBeenCalled();
      expect(jaKnopf()!.textContent!.trim()).toBe(JA_GEPOSTET);
      expect(jaKnopf()!.getAttribute('aria-disabled')).toBeNull();
      expect(kasten()!.textContent).toContain(GEPOSTET_FRAGE);

      jaKnopf()!.click();
      fixture.detectChanges();

      expect(usage.gepostetMelden).toHaveBeenCalledTimes(2);
      expect(aufgabe).toHaveBeenCalledTimes(1);
      expect(TestBed.inject(WegmarkenGeraetService).antwortGepostet).toHaveBeenCalledTimes(1);
      expect(jaKnopf()).toBeNull();
      expect(fertig()!.textContent).toContain(GEPOSTET_GEMELDET);
      expect(dank()).toContain('3 Menschen');
    });

    it('solange die Frage offen ist, hat „Kopieren“ nur einen Rand, aber erst nach der Erfolgsanimation', () => {
      jasmine.clock().install();
      try {
        usage.gepostetBekannt.and.returnValue(true);
        usage.gepostetMelden.and.returnValue(of(2));
        const knopf = () => fixture.nativeElement.querySelector('.kopieren-knopf') as HTMLElement;
        kopieren();
        expect(knopf().classList).not.toContain('nur-rand');

        jasmine.clock().tick(600);
        fixture.detectChanges();
        expect(knopf().classList).toContain('nur-rand');

        jaKnopf()!.click();
        fixture.detectChanges();
        expect(knopf().classList).not.toContain('nur-rand');
      } finally {
        jasmine.clock().uninstall();
      }
    });

    it('nach dem Melden steht die Frage nicht mehr über „Gepostet“', () => {
      usage.gepostetBekannt.and.returnValue(true);
      usage.gepostetMelden.and.returnValue(of(2));
      kopieren();

      jaKnopf()!.click();
      fixture.detectChanges();

      expect(kasten()!.textContent).not.toContain(GEPOSTET_FRAGE);
    });

    it('verschwindet der Knopf unter dem Fokus, geht der Fokus auf „Hinweis schließen“', () => {
      usage.gepostetBekannt.and.returnValue(true);
      usage.gepostetMelden.and.returnValue(of('nicht_angeboten' as const));
      kopieren();

      jaKnopf()!.focus();
      jaKnopf()!.click();
      fixture.detectChanges();

      expect(jaKnopf()).toBeNull();
      expect(document.activeElement).toBe(fixture.nativeElement.querySelector('.erfolg-schliessen'));
    });

    it('zählt erst mit „Ja, gepostet“ und dankt im Kasten mit der echten Zahl der Woche', () => {
      usage.gepostetAngeboten.and.returnValue(of(true));
      usage.gepostetMelden.and.returnValue(of(7));
      kopieren();
      snackBar.open.calls.reset();

      jaKnopf()!.click();
      fixture.detectChanges();

      expect(usage.gepostetMelden).toHaveBeenCalledTimes(1);
      expect(dank()).toBe('Danke, dass du das postest. Diese Woche haben das schon 7 Menschen gemeldet.');
      expect(fixture.nativeElement.querySelector('[role="status"].erfolg-gepostet-dank')).not.toBeNull();
      expect(snackBar.open).not.toHaveBeenCalled();
    });

    it('nach der Antwort steht „Gepostet“ als Text mit Fokus statt des Knopfs, ein Doppeltipp zählt einmal (15.12.2026)', () => {
      const antwort = new Subject<number | null>();
      usage.gepostetBekannt.and.returnValue(true);
      usage.gepostetMelden.and.returnValue(antwort.asObservable());
      kopieren();

      jaKnopf()!.focus();
      jaKnopf()!.click();
      fixture.detectChanges();
      jaKnopf()!.click();
      expect(jaKnopf()!.getAttribute('aria-disabled')).toBe('true');
      expect(jaKnopf()!.disabled).toBeFalse();

      antwort.next(4);
      fixture.detectChanges();

      expect(usage.gepostetMelden).toHaveBeenCalledTimes(1);
      expect(jaKnopf()).toBeNull();
      expect(fertig()!.textContent).toContain(GEPOSTET_GEMELDET);
      // Text, kein Knopf: nicht in der Tabreihenfolge, aber mit dem Fokus des verschwundenen Knopfs
      expect(fertig()!.tagName).toBe('P');
      expect(fertig()!.closest('button, [role="button"]')).toBeNull();
      expect(fertig()!.getAttribute('tabindex')).toBe('-1');
      expect(document.activeElement).toBe(fertig());
      // Angesagt wird der Dank in der Status-Zeile, die schon vorher dastand
      expect(fixture.nativeElement.querySelector('[role="status"].erfolg-gepostet-dank')!.textContent).toContain('4 Menschen');
    });

    it('holt den Fokus nach dem Melden nicht, wenn er inzwischen woanders liegt', () => {
      const antwort = new Subject<number | null>();
      usage.gepostetBekannt.and.returnValue(true);
      usage.gepostetMelden.and.returnValue(antwort.asObservable());
      kopieren();
      jaKnopf()!.focus();
      jaKnopf()!.click();
      fixture.detectChanges();
      const schliessen = fixture.nativeElement.querySelector('.erfolg-schliessen') as HTMLButtonElement;
      schliessen.focus();

      antwort.next(4);
      fixture.detectChanges();

      expect(document.activeElement).toBe(schliessen);
    });

    it('fragt nach dem Tippen auf dieser Karte nicht noch einmal', () => {
      usage.gepostetBekannt.and.returnValue(true);
      usage.gepostetMelden.and.returnValue(of(2));
      kopieren();
      jaKnopf()!.click();
      fixture.detectChanges();
      expect(kasten()).not.toBeNull();

      kopieren();

      // Der Kasten steht neu, ohne Frage
      expect(kasten()).not.toBeNull();
      expect(jaKnopf()).toBeNull();
      expect(snackBar.open).not.toHaveBeenCalled();
      expect(usage.gepostetMelden).toHaveBeenCalledTimes(1);
    });

    it('eine späte Antwort holt den Kasten nicht zurück, wenn inzwischen eine andere Karte kopiert wurde', () => {
      const antwort = new Subject<boolean>();
      usage.gepostetAngeboten.and.returnValue(antwort.asObservable());
      kopieren();
      const andere = {};
      TestBed.inject(KopiertErfolgStelle).zeigen(andere);

      antwort.next(true);
      fixture.detectChanges();

      expect(TestBed.inject(KopiertErfolgStelle).aktiv()).toBe(andere);
      expect(kasten()).toBeNull();
    });

    it('eine späte Antwort fragt nicht in ein neueres Kopieren hinein', () => {
      const erste = new Subject<boolean>();
      usage.gepostetAngeboten.and.returnValues(erste.asObservable(), new Subject<boolean>().asObservable());
      kopieren();
      kopieren();

      erste.next(true);
      fixture.detectChanges();

      expect(jaKnopf()).toBeNull();
    });

    it('bleibt ohne Angebot beim Erfolgstext, ohne Frage', () => {
      kopieren();

      expect(snackBar.open).not.toHaveBeenCalled();
      expect(kasten()).not.toBeNull();
      expect(usage.gepostetMelden).not.toHaveBeenCalled();
      expect(jaKnopf()).toBeNull();
    });

    it('fragt nach dem gefuellten Platzhalter wie sonst auch', () => {
      usage.gepostetBekannt.and.returnValue(true);
      (TestBed.inject(MatDialog) as jasmine.SpyObj<MatDialog>).open.and.returnValue({
        afterClosed: () => of({ text: 'Gut. Mein Satz. Ende.' }),
      } as any);
      component.kopierText = 'Gut. [Hier ein eigenes Erlebnis: …] Ende.';

      kopieren();

      expect(jaKnopf()).not.toBeNull();
      expect(snackBar.open).not.toHaveBeenCalled();
    });

    it('fragt Besucher nicht und fragt auch den Server nicht', () => {
      (TestBed.inject(AuthService) as jasmine.SpyObj<AuthService>).getUserInfo.and.returnValue({ isAuthenticated: false } as any);

      kopieren();

      expect(usage.gepostetAngeboten).not.toHaveBeenCalled();
      expect(snackBar.open).not.toHaveBeenCalled();
      expect(kasten()).not.toBeNull();
      expect(jaKnopf()).toBeNull();
    });
  });

  describe('Person blockieren (Schalter blockieren)', () => {
    let blockieren: jasmine.Spy;
    let dialog: jasmine.SpyObj<MatDialog>;

    beforeEach(() => {
      blockieren = spyOn(TestBed.inject(BlockierenService), 'blockieren').and.returnValue(
        of({ id: 'b1', name: 'Anna B.', angelegt_am: '2026-12-10T09:00:00Z' }),
      );
      dialog = TestBed.inject(MatDialog) as jasmine.SpyObj<MatDialog>;
    });

    function eintrag(): HTMLElement | null {
      fixture.detectChanges();
      fixture.nativeElement.querySelector('.menue-knopf').click();
      fixture.detectChanges();
      return document.querySelector('[data-testid="person-blockieren"]');
    }

    it('fehlt ohne blockierbar', () => {
      expect(eintrag()).toBeNull();
    });

    it('fragt mit Namen nach, blockiert dann und meldet es der Karte', () => {
      fixture.componentRef.setInput('blockierbar', true);
      fixture.componentRef.setInput('autorName', 'Anna B.');
      dialog.open.and.returnValue({ afterClosed: () => of(true) } as any);
      let blockiert = false;
      component.blockiert.subscribe(() => (blockiert = true));

      eintrag()!.click();

      expect((dialog.open.calls.mostRecent().args[1]?.data as { titel: string }).titel).toBe('Anna B. blockieren?');
      expect(blockieren).toHaveBeenCalledOnceWith(INHALT_ID);
      expect(blockiert).toBeTrue();
      expect(snackBar.open.calls.mostRecent().args[0]).toContain('Meine Antworten');
    });

    it('Abbrechen blockiert nicht', () => {
      fixture.componentRef.setInput('blockierbar', true);
      dialog.open.and.returnValue({ afterClosed: () => of(false) } as any);

      eintrag()!.click();

      expect(blockieren).not.toHaveBeenCalled();
    });

    it('422 sagt den Grund (etwa ehemalige Person)', () => {
      fixture.componentRef.setInput('blockierbar', true);
      dialog.open.and.returnValue({ afterClosed: () => of(true) } as any);
      blockieren.and.returnValue(throwError(() => ({ status: 422, error: { detail: 'Diese Person gibt es nicht mehr.' } })));

      eintrag()!.click();

      expect(snackBar.open.calls.mostRecent().args[0]).toBe('Diese Person gibt es nicht mehr.');
    });

    it('Fehler: Hinweis, die Karte bleibt', () => {
      fixture.componentRef.setInput('blockierbar', true);
      dialog.open.and.returnValue({ afterClosed: () => of(true) } as any);
      blockieren.and.returnValue(throwError(() => new Error('weg')));
      let blockiert = false;
      component.blockiert.subscribe(() => (blockiert = true));

      eintrag()!.click();

      expect(blockiert).toBeFalse();
      expect(snackBar.open.calls.mostRecent().args[0]).toContain('nicht geklappt');
    });
  });

  describe('Beitrag öffnen (#300)', () => {
    function menueEintrag(): HTMLElement | null {
      fixture.detectChanges();
      fixture.nativeElement.querySelector('.menue-knopf').click();
      fixture.detectChanges();
      return document.querySelector('.beitrag-oeffnen');
    }

    it('fuehrt aus dem Menue auf die eigene Adresse des Beitrags', () => {
      const router = TestBed.inject(Router) as jasmine.SpyObj<Router>;

      menueEintrag()!.click();

      expect(router.navigate).toHaveBeenCalledWith(['/beitrag', INHALT_ID]);
    });

    it('fehlt auf der eigenen Adresse selbst', () => {
      fixture.componentRef.setInput('ansichtVerlinkt', false);

      expect(menueEintrag()).toBeNull();
    });

    it('fuehrt in der Vorschau nirgendwohin', () => {
      const router = TestBed.inject(Router) as jasmine.SpyObj<Router>;
      fixture.componentRef.setInput('vorschau', true);

      component.beitragOeffnen();

      expect(router.navigate).not.toHaveBeenCalled();
    });
  });

  describe('Kurzwort am Kopieren-Knopf (Bild, Entscheidung 14.11.)', () => {
    it('zeigt das Kurzwort am Handy, der Name bleibt das lange Wort', () => {
      fixture.componentRef.setInput('kopierBeschriftung', 'Bildunterschrift kopieren');
      fixture.componentRef.setInput('kopierKurz', 'Kopieren');
      fixture.detectChanges();

      const knopf: HTMLButtonElement = fixture.nativeElement.querySelector('.kopieren-knopf');
      expect(knopf.classList).toContain('mit-kurzwort');
      expect(knopf.getAttribute('aria-label')).toBe('Bildunterschrift kopieren');
      expect(knopf.querySelector('.kopieren-wort--kurz')!.textContent!.trim()).toBe('Kopieren');
      expect(knopf.querySelector('.kopieren-wort--lang')!.textContent!.trim()).toBe('Bildunterschrift kopieren');
    });

    it('setzt ohne Kurzwort keinen eigenen Namen', () => {
      fixture.detectChanges();

      const knopf: HTMLButtonElement = fixture.nativeElement.querySelector('.kopieren-knopf');
      expect(knopf.classList).not.toContain('mit-kurzwort');
      expect(knopf.hasAttribute('aria-label')).toBeFalse();
      expect(knopf.querySelector('.kopieren-wort--kurz')).toBeNull();
    });
  });

  describe('Teilen (B7)', () => {
    const LINK = `${window.location.origin}/beitrag/${INHALT_ID}`;
    let clipboard: jasmine.SpyObj<Clipboard>;
    let usage: jasmine.SpyObj<UsageTrackingService>;

    function knopf(): HTMLButtonElement {
      fixture.detectChanges();
      return fixture.nativeElement.querySelector('button.teilen-knopf');
    }

    beforeEach(() => {
      clipboard = TestBed.inject(Clipboard) as jasmine.SpyObj<Clipboard>;
      usage = TestBed.inject(UsageTrackingService) as jasmine.SpyObj<UsageTrackingService>;
      fixture.componentRef.setInput('titel', 'Wärmepumpe lohnt sich auch im Altbau');
      // Diese Specs pruefen den Weg ueber den Knopf (Beitragsseite am Desktop)
      fixture.componentRef.setInput('teilenAlsKnopf', true);
    });

    it('ist ein echter Knopf neben dem Menue, mit dem Titel im Namen', () => {
      const teilen = knopf();
      expect(teilen).not.toBeNull();
      expect(teilen.getAttribute('aria-label')).toBe('Beitrag teilen: „Wärmepumpe lohnt sich auch im Altbau“');
      expect(teilen.parentElement!.querySelector('.menue-knopf')).not.toBeNull();
      // Der Kopieren-Knopf bleibt der Hauptknopf in der Mitte
      expect(fixture.nativeElement.querySelector('.kopieren .kopieren-knopf')).not.toBeNull();
    });

    it('oeffnet das Teilen-Menue des Geraets mit Text und Link und zaehlt als Nutzung', async () => {
      nav.share = jasmine.createSpy('share').and.resolveTo(undefined);
      const kopiert = jasmine.createSpy('kopiert');
      component.kopiert.subscribe(kopiert);

      await component.teilen();

      expect(nav.share).toHaveBeenCalledWith({
        url: LINK,
        text: 'Test text',
        title: 'Wärmepumpe lohnt sich auch im Altbau',
      });
      expect(clipboard.copy).not.toHaveBeenCalled();
      expect(snackBar.open).not.toHaveBeenCalled();
      expect(usage.trackContentUsage).toHaveBeenCalledOnceWith(INHALT_ID, undefined);
      expect(kopiert).toHaveBeenCalledTimes(1);
    });

    it('ignoriert einen zweiten Tipp, solange das Teilen-Menue offen ist', async () => {
      let schliessen!: () => void;
      nav.share = jasmine.createSpy('share').and.returnValue(new Promise<void>((ok) => (schliessen = ok)));

      const erstes = component.teilen();
      await component.teilen();
      expect(nav.share).toHaveBeenCalledTimes(1);
      expect(clipboard.copy).not.toHaveBeenCalled();

      schliessen();
      await erstes;
      expect(usage.trackContentUsage).toHaveBeenCalledTimes(1);

      // Danach geht es wieder
      await component.teilen();
      expect(nav.share).toHaveBeenCalledTimes(2);
    });

    it('zaehlt die angezeigte Fassung eines Kommentars', async () => {
      nav.share = jasmine.createSpy('share').and.resolveTo(undefined);
      fixture.componentRef.setInput('fassung', 'lang');

      await component.teilen();

      expect(usage.trackContentUsage).toHaveBeenCalledOnceWith(INHALT_ID, 'lang');
    });

    it('kopiert ohne Teilen-Menue den Link, meldet das und zaehlt als Nutzung', async () => {
      clipboard.copy.and.returnValue(true);

      knopf().click();
      await fixture.whenStable();

      expect(clipboard.copy).toHaveBeenCalledWith(LINK);
      expect(snackBar.open).toHaveBeenCalledWith(TEILEN_LINK_KOPIERT, 'OK', jasmine.objectContaining({ duration: 4000 }));
      expect(usage.trackContentUsage).toHaveBeenCalledOnceWith(INHALT_ID, undefined);
    });

    it('bricht still ab: keine Meldung, keine Nutzung (AbortError)', async () => {
      nav.share = jasmine.createSpy('share').and.rejectWith(new DOMException('abgebrochen', 'AbortError'));

      await component.teilen();

      expect(snackBar.open).not.toHaveBeenCalled();
      expect(clipboard.copy).not.toHaveBeenCalled();
      expect(usage.trackContentUsage).not.toHaveBeenCalled();
    });

    it('faellt bei einem anderen Fehler des Teilen-Menues aufs Kopieren zurueck', async () => {
      nav.share = jasmine.createSpy('share').and.rejectWith(new DOMException('nein', 'NotAllowedError'));
      clipboard.copy.and.returnValue(true);

      await component.teilen();

      expect(clipboard.copy).toHaveBeenCalledWith(LINK);
      expect(usage.trackContentUsage).toHaveBeenCalledTimes(1);
    });

    it('zaehlt nicht, wenn auch Kopieren scheitert', async () => {
      clipboard.copy.and.returnValue(false);

      await component.teilen();

      expect(snackBar.open).toHaveBeenCalledWith(`Kopieren hat nicht geklappt. Der Link: ${LINK}`, 'OK', { duration: 15000 });
      expect(usage.trackContentUsage).not.toHaveBeenCalled();
    });

    it('fehlt, wenn die Karte ihn nicht teilbar schaltet, und ohne Beitrag', () => {
      fixture.componentRef.setInput('teilbar', false);
      expect(knopf()).toBeNull();

      fixture.componentRef.setInput('teilbar', true);
      fixture.componentRef.setInput('inhaltId', '');
      expect(knopf()).toBeNull();
    });

    it('hat keinen Tooltip neben dem Namen (sonst doppelte Ansage)', () => {
      expect(knopf()).not.toBeNull();
      expect(fixture.debugElement.query(By.css('.teilen-knopf')).injector.get(MatTooltip, null)).toBeNull();
    });

    it('tut in der Vorschau nichts', async () => {
      nav.share = jasmine.createSpy('share').and.resolveTo(undefined);
      fixture.componentRef.setInput('vorschau', true);

      expect(knopf().getAttribute('aria-disabled')).toBe('true');
      await component.teilen();

      expect(nav.share).not.toHaveBeenCalled();
      expect(clipboard.copy).not.toHaveBeenCalled();
    });

    // Maintainer 23.12.2026: „Teilen“ steht im ⋮-Menü, damit „Kopieren“ ganz lesbar ist
    function menueEintrag(): HTMLButtonElement | null {
      fixture.detectChanges();
      fixture.nativeElement.querySelector('.menue-knopf').click();
      fixture.detectChanges();
      return document.querySelector('.mat-mdc-menu-panel .teilen-eintrag');
    }

    function rechts(): string[] {
      const zeile: HTMLElement = fixture.nativeElement.querySelector('.rechts');
      return Array.from(zeile.children).map((e) =>
        e.tagName.toLowerCase() === 'app-merken-knopf' ? 'merken' : e.classList.contains('teilen-knopf') ? 'teilen' : e.classList.contains('menue-knopf') ? 'menue' : e.tagName,
      );
    }

    it('steht an der Karte im ⋮-Menü, nicht in der Zeile, und teilt und zaehlt wie der Knopf', async () => {
      fixture.componentRef.setInput('teilenAlsKnopf', false);
      fixture.componentRef.setInput('merkbar', true);
      merklisteBereit.set(true);
      nav.share = jasmine.createSpy('share').and.resolveTo(undefined);

      expect(knopf()).toBeNull();
      expect(rechts()).toEqual(['merken', 'menue']);
      const eintrag = menueEintrag()!;
      expect(eintrag.textContent).toContain('Teilen');
      eintrag.click();
      await fixture.whenStable();

      expect(nav.share).toHaveBeenCalledTimes(1);
      expect(usage.trackContentUsage).toHaveBeenCalledOnceWith(INHALT_ID, undefined);
    });

    it('fehlt im Menü, wenn die Karte nicht teilbar ist, und in der Vorschau', () => {
      fixture.componentRef.setInput('teilenAlsKnopf', false);
      fixture.componentRef.setInput('teilbar', false);
      expect(menueEintrag()).toBeNull();

      fixture.componentRef.setInput('teilbar', true);
      fixture.componentRef.setInput('vorschau', true);
      expect(document.querySelector('.mat-mdc-menu-panel .teilen-eintrag')).toBeNull();
    });

    it('bleibt auf der Beitragsseite am Desktop ein Knopf neben Merken, ohne Menü-Eintrag', () => {
      fixture.componentRef.setInput('merkbar', true);
      merklisteBereit.set(true);

      expect(knopf()).not.toBeNull();
      expect(rechts()).toEqual(['merken', 'teilen', 'menue']);
      expect(menueEintrag()).toBeNull();
    });

    it('geht auf der Beitragsseite am Handy ins ⋮-Menü', () => {
      handy$.next({ matches: true, breakpoints: {} });

      expect(knopf()).toBeNull();
      expect(menueEintrag()).not.toBeNull();
    });

    it('hat im Menue kein "Link kopieren" mehr', () => {
      fixture.detectChanges();
      fixture.nativeElement.querySelector('.menue-knopf').click();
      fixture.detectChanges();

      expect(document.querySelector('.mat-mdc-menu-panel .link-kopieren')).toBeNull();
    });
  });

  describe('Ohne Abstimmen', () => {
    it('zeigt ohne Abstimmen keine Daumen, Kopieren und Menue bleiben', () => {
      fixture.componentRef.setInput('abstimmenSichtbar', false);
      fixture.detectChanges();

      expect(fixture.nativeElement.querySelector('.stimmen')).toBeNull();
      expect(fixture.nativeElement.querySelectorAll('.stimme-knopf').length).toBe(0);
      expect(fixture.nativeElement.querySelector('.kopieren-knopf')).not.toBeNull();
      expect(fixture.nativeElement.querySelector('.menue-knopf')).not.toBeNull();
    });

    it('zeigt die Daumen standardmaessig', () => {
      fixture.detectChanges();

      expect(fixture.nativeElement.querySelectorAll('.stimme-knopf').length).toBe(2);
    });
  });

  describe('Stimm-Knöpfe mit Material-Umriss-Daumen (#641)', () => {
    it('zeigt schlanke Umriss-Daumen hoch und runter im Kreis-Knopf, nicht die Hand des Siegels', () => {
      fixture.detectChanges();

      const knoepfe: HTMLElement[] = Array.from(fixture.nativeElement.querySelectorAll('.stimme-knopf'));
      expect(knoepfe.map((k) => k.querySelector('mat-icon')!.textContent!.trim())).toEqual([
        'thumb_up_off_alt',
        'thumb_down_off_alt',
      ]);
      expect(knoepfe.every((k) => k.hasAttribute('mat-icon-button'))).toBeTrue();
      expect(knoepfe.some((k) => k.querySelector('svg path'))).toBeFalse();
    });

    it('verbirgt die Daumen vor Screenreadern, der Knopf behält seinen Namen', () => {
      fixture.detectChanges();

      const knoepfe: HTMLElement[] = Array.from(fixture.nativeElement.querySelectorAll('.stimme-knopf'));
      expect(knoepfe.map((k) => k.querySelector('mat-icon')!.getAttribute('aria-hidden'))).toEqual(['true', 'true']);
      expect(knoepfe.map((k) => k.getAttribute('aria-label'))).toEqual(['Hilfreich', 'Nicht hilfreich']);
    });
  });

  describe('Weiterschreiben (#356, Variante A 09.12.)', () => {
    afterEach(() => document.querySelectorAll('.cdk-overlay-container').forEach((e) => (e.innerHTML = '')));

    it('ist der erste Eintrag im ⋮-Menue, mit Symbol', () => {
      fixture.detectChanges();
      const menueKnopf: HTMLElement = fixture.nativeElement.querySelector('.menue-knopf');
      menueKnopf.click();
      fixture.detectChanges();

      const eintraege = Array.from(document.querySelectorAll('.mat-mdc-menu-panel [mat-menu-item]')) as HTMLElement[];
      expect(eintraege[0].classList).toContain('als-vorlage');
      expect(eintraege[0].textContent!.replace(/\s+/g, ' ').trim()).toBe('edit_noteWeiterschreiben');
      expect(document.querySelector('.mat-mdc-menu-panel')!.textContent).not.toContain('Als Vorlage nehmen');
    });

    it('setzt den Rundgang-Anker nur, wo es „Weiterschreiben“ gibt', () => {
      component.typ = 'post';
      fixture.detectChanges();

      expect(fixture.nativeElement.querySelector('.menue-knopf').hasAttribute('data-rundgang')).toBeFalse();
    });

    it('fuehrt angemeldet ins Formular des Typs mit der Vorlage', () => {
      const navigieren = (TestBed.inject(Router) as jasmine.SpyObj<Router>).navigate;

      expect(component.kannAlsVorlage).toBeTrue();
      component.alsVorlageNehmen();

      expect(navigieren).toHaveBeenCalledOnceWith(['/workflow/add-commentary'], {
        queryParams: { vorlage: INHALT_ID },
      });
    });

    it('gibt es an der Hintergrundinfo, nicht an Post und Bild', () => {
      for (const [typ, erwartet] of [['generictext', true], ['post', false], ['image', false]] as const) {
        component.typ = typ;
        expect(component.kannAlsVorlage).withContext(typ).toBe(erwartet);
      }
    });

    it('gibt es nicht fuer Besucher und nicht in der Vorschau', () => {
      const authService = TestBed.inject(AuthService) as jasmine.SpyObj<AuthService>;
      authService.getUserInfo.and.returnValue({ isAuthenticated: false } as any);
      expect(component.kannAlsVorlage).toBeFalse();

      authService.getUserInfo.and.returnValue({ isAuthenticated: true, userId: 'test-user' } as any);
      component.vorschau = true;
      expect(component.kannAlsVorlage).toBeFalse();
    });
  });

  describe('Vorschau', () => {
    beforeEach(() => {
      fixture.componentRef.setInput('vorschau', true);
      fixture.detectChanges();
    });

    it('zeigt die Leiste sichtbar gesperrt, ohne Reaktion auf Zeiger und Fokus (#616)', () => {
      const leiste: HTMLElement = fixture.nativeElement.querySelector('.aktionen');
      const knoepfe: HTMLButtonElement[] = Array.from(fixture.nativeElement.querySelectorAll('button'));

      expect(getComputedStyle(leiste).pointerEvents).toBe('none');
      expect(Number(getComputedStyle(leiste).opacity)).toBeLessThan(1);
      expect(knoepfe.length).toBe(4); // zwei Daumen, Kopieren, Menue
      knoepfe.forEach((knopf) => {
        expect(knopf.getAttribute('aria-disabled')).toBe('true');
        expect(knopf.getAttribute('tabindex')).toBe('-1');
        expect(knopf.disabled).toBeFalse();
      });
    });

    it('kopiert auch die zweite Variante nicht und zaehlt keine Nutzung', () => {
      const clipboard = TestBed.inject(Clipboard) as jasmine.SpyObj<Clipboard>;
      const usage = TestBed.inject(UsageTrackingService) as jasmine.SpyObj<UsageTrackingService>;
      fixture.componentRef.setInput('zweiteKopie', { text: 'Test text', wort: 'Nur Text kopieren' });
      fixture.detectChanges();

      component.zweiteKopieren();

      expect(clipboard.copy).not.toHaveBeenCalled();
      expect(usage.trackContentUsage).not.toHaveBeenCalled();
    });

    it('stimmt nicht ab, kopiert nicht und meldet nicht', fakeAsync(() => {
      const clipboard = TestBed.inject(Clipboard) as jasmine.SpyObj<Clipboard>;
      const dialog = TestBed.inject(MatDialog) as jasmine.SpyObj<MatDialog>;

      component.toggleLike();
      component.kopieren();
      component.hinweisGeben();
      tick(50);

      expect(component.isLiked).toBeFalse();
      expect(votingService.setLike).not.toHaveBeenCalled();
      expect(clipboard.copy).not.toHaveBeenCalled();
      expect(dialog.open).not.toHaveBeenCalled();
    }));
  });

  describe('eigenes Album (Meine Beitraege, Variante A)', () => {
    function menue(): string[] {
      fixture.nativeElement.querySelector('.menue-knopf').click();
      fixture.detectChanges();
      const panele = document.querySelectorAll('.mat-mdc-menu-panel');
      return Array.from(panele[panele.length - 1].querySelectorAll('[mat-menu-item] .mat-mdc-menu-item-text')).map((e) =>
        e.textContent!.trim(),
      );
    }

    beforeEach(() => {
      fixture.componentRef.setInput('album', true);
      fixture.componentRef.setInput('aenderbar', true);
      fixture.componentRef.setInput('titel', 'Wärmepumpe lohnt sich auch im Altbau');
      fixture.detectChanges();
    });

    afterEach(() => document.querySelectorAll('.cdk-overlay-container').forEach((e) => (e.innerHTML = '')));

    it('zeigt Ändern links, Teilen als Hauptknopf und ⋮, ohne Abstimmen und Kopieren-Knopf', () => {
      const leiste: HTMLElement = fixture.nativeElement;
      expect(leiste.querySelector('.aendern-knopf')!.getAttribute('aria-label')).toBe(
        'Beitrag ändern: „Wärmepumpe lohnt sich auch im Altbau“',
      );
      expect(leiste.querySelector('.teilen-haupt')!.textContent).toContain('Teilen');
      expect(leiste.querySelector('.stimme-knopf')).toBeNull();
      expect(leiste.querySelector('.teilen-knopf')).toBeNull();
    });

    it('fuehrt im Menue Als Bild teilen, Kopieren, Oeffnen, Weiterschreiben und Loeschen, ohne Melden', () => {
      expect(menue()).toEqual(['Als Bild teilen', 'Kopieren', 'Beitrag öffnen', 'Weiterschreiben', 'Beitrag löschen']);
    });

    it('meldet Ändern und Löschen nach aussen', () => {
      const aendern = jasmine.createSpy('aendern');
      const loeschen = jasmine.createSpy('loeschen');
      component.aendern.subscribe(aendern);
      component.loeschen.subscribe(loeschen);

      fixture.nativeElement.querySelector('.aendern-knopf').click();
      menue();
      const eintraege = document.querySelectorAll('.loeschen-eintrag');
      (eintraege[eintraege.length - 1] as HTMLElement).click();

      expect(aendern).toHaveBeenCalledTimes(1);
      expect(loeschen).toHaveBeenCalledTimes(1);
    });

    it('zeigt Ändern nur, wo es geht (Kommentar, Hintergrundinfo)', () => {
      fixture.componentRef.setInput('aenderbar', false);
      fixture.detectChanges();

      expect(fixture.nativeElement.querySelector('.aendern-knopf')).toBeNull();
      expect(fixture.nativeElement.querySelector('.teilen-haupt')).not.toBeNull();
    });
  });
});

/** Teilen als Bild (#756): Basisfunktion seit dem Schalter-Umbau 27.11. */
describe('KartenAktionenComponent - Als Bild teilen', () => {
  const INHALT_ID = '123e4567-e89b-12d3-a456-426614174000';
  let fixture: ComponentFixture<KartenAktionenComponent>;
  let component: KartenAktionenComponent;
  let dialog: jasmine.SpyObj<MatDialog>;
  let usage: jasmine.SpyObj<UsageTrackingService>;
  beforeEach(async () => {
    dialog = jasmine.createSpyObj('MatDialog', ['open']);
    usage = jasmine.createSpyObj('UsageTrackingService', ['trackContentUsage', 'gepostetAngeboten', 'gepostetBekannt']);
    const auth = jasmine.createSpyObj('AuthService', ['getUserInfo']);
    auth.getUserInfo.and.returnValue({ isAuthenticated: false });
    await TestBed.configureTestingModule({
      imports: [KartenAktionenComponent, NoopAnimationsModule],
      providers: [
        { provide: VotingService, useValue: jasmine.createSpyObj('VotingService', ['setLike']) },
        { provide: LoggingService, useValue: jasmine.createSpyObj('LoggingService', ['logInteraction', 'logError']) },
        { provide: MatSnackBar, useValue: jasmine.createSpyObj('MatSnackBar', ['open']) },
        { provide: Clipboard, useValue: jasmine.createSpyObj('Clipboard', { copy: true }) },
        { provide: UsageTrackingService, useValue: usage },
        { provide: AuthService, useValue: auth },
        { provide: MatDialog, useValue: dialog },
        { provide: Router, useValue: jasmine.createSpyObj('Router', ['navigate']) },
        { provide: TEILEN_NAVIGATOR, useValue: {} },
        { provide: MeilensteinHinweisService, useValue: jasmine.createSpyObj('MeilensteinHinweisService', ['bestaetigen']) },
        { provide: WegmarkenGeraetService, useValue: jasmine.createSpyObj('WegmarkenGeraetService', ['antwortGepostet']) },
        // Alle Schalter aus: Teilen als Bild braucht keinen
        { provide: FunktionenService, useValue: { an: () => signal(false).asReadonly() } },
      ],
    }).compileComponents();
    fixture = TestBed.createComponent(KartenAktionenComponent);
    component = fixture.componentInstance;
    component.inhaltId = INHALT_ID;
    component.titel = 'Windkraft schafft Arbeitsplätze';
    component.kopierText = 'Text mit Herkunft';
    component.bildText = 'Text der Fassung';
    component.aussage = 'Windräder kosten Jobs.';
    component.thema = { name: 'Klima', motiv: 'themen/klima.svg' };
    fixture.detectChanges();
  });

  async function menueEintraege(): Promise<string[]> {
    (fixture.nativeElement.querySelector('.menue-knopf') as HTMLButtonElement).click();
    fixture.detectChanges();
    await fixture.whenStable();
    return Array.from(document.querySelectorAll('.mat-mdc-menu-panel .sharepic-eintrag')).map((e) =>
      e.textContent!.replace(/\s+/g, ' ').trim(),
    );
  }

  afterEach(() => document.querySelectorAll('.cdk-overlay-container').forEach((c) => (c.innerHTML = '')));

  it('zeigt ohne Schalter „Als Bild teilen“ mit Symbol und Text', async () => {
    expect(component.sharepicSichtbar).toBeTrue();
    expect(await menueEintraege()).toEqual(['imageAls Bild teilen']);
  });

  it('nicht in der Formular-Vorschau', () => {
    component.vorschau = true;
    expect(component.sharepicSichtbar).toBeFalse();
  });

  it('oeffnet den Dialog mit Fassung, Aussage, Thema und Link und zaehlt nichts', () => {
    component.alsBildTeilen();

    const daten = dialog.open.calls.mostRecent().args[1]!.data as any;
    expect(daten).toEqual(
      jasmine.objectContaining({
        titel: 'Windkraft schafft Arbeitsplätze',
        text: 'Text der Fassung',
        aussage: 'Windräder kosten Jobs.',
        thema: { name: 'Klima', motiv: 'themen/klima.svg' },
      }),
    );
    expect(daten.link).toContain(`/beitrag/${INHALT_ID}`);
    expect(usage.trackContentUsage).not.toHaveBeenCalled();
  });

  it('nicht bei einer Vorlage mit Platzhalter', () => {
    component.bildText = 'Wir wollen [Hier dein Ort] besser machen.';

    expect(component.sharepicSichtbar).toBeFalse();
  });

  it('oeffnet bei einer Vorlage mit Platzhalter nichts', () => {
    component.bildText = 'Wir wollen [Hier dein Ort] besser machen.';
    component.alsBildTeilen();
    expect(dialog.open).not.toHaveBeenCalled();
  });

});
