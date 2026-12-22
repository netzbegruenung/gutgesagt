import { ComponentFixture, TestBed } from '@angular/core/testing';
import { signal } from '@angular/core';
import { NoopAnimationsModule } from '@angular/platform-browser/animations';
import { Clipboard } from '@angular/cdk/clipboard';
import { MatDialog } from '@angular/material/dialog';
import { MatSnackBar } from '@angular/material/snack-bar';
import { provideRouter } from '@angular/router';
import { BehaviorSubject, of } from 'rxjs';

import { BeitragskarteComponent } from './beitragskarte.component';
import { ausSuchergebnis } from './karten-daten';
import { AuthService, UserInfo } from '../auth/auth.service';
import { BlockiertAusblenden, BlockierenService } from '../services/blockieren.service';
import { ContentService } from '../services/content.service';
import { FunktionenService } from '../services/funktionen.service';
import { LoggingService } from '../services/logging.service';
import { UsageTrackingService } from '../services/usage-tracking.service';
import { VotingService } from '../services/voting.service';
import { MeilensteinHinweisService } from '../meine-beitraege/meilenstein-hinweis.service';

/** „Person blockieren“ an der Karte (Schalter blockieren, Glossar „Blockieren“). */
describe('Beitragskarte: Person blockieren', () => {
  const ID = '123e4567-e89b-12d3-a456-426614174999';
  let fixture: ComponentFixture<BeitragskarteComponent>;
  let schalter: ReturnType<typeof signal<boolean>>;
  let angemeldet: boolean;
  let admin: boolean;
  let dialog: jasmine.SpyObj<MatDialog>;

  function zeigen(felder: Record<string, unknown> = {}, eingaben: Record<string, unknown> = {}): void {
    fixture = TestBed.createComponent(BeitragskarteComponent);
    Object.entries(eingaben).forEach(([name, wert]) => fixture.componentRef.setInput(name, wert));
    fixture.componentRef.setInput(
      'daten',
      ausSuchergebnis({
        score: 0.9,
        statement_text: null,
        statement_similarity_score: null,
        reply_relevance: null,
        user_vote: null,
        commentary_result: {
          id: ID,
          text: 'Wärmepumpen laufen mit Strom.',
          content_type: 'commentary',
          created: new Date(Date.now() - 5 * 24 * 3600 * 1000).toISOString(),
          title: 'Wärmepumpen sparen Geld',
          references: [],
          autor_name: 'Anna B.',
          ist_eigener_beitrag: false,
          ...felder,
        },
      } as any),
    );
    fixture.detectChanges();
  }

  async function menue(): Promise<string[]> {
    (fixture.nativeElement.querySelector('.menue-knopf') as HTMLButtonElement).click();
    fixture.detectChanges();
    await fixture.whenStable();
    return Array.from(document.querySelectorAll('.mat-mdc-menu-panel [mat-menu-item]')).map((e) =>
      e.textContent!.replace(/\s+/g, ' ').trim(),
    );
  }

  beforeEach(async () => {
    schalter = signal(true);
    angemeldet = true;
    admin = false;
    dialog = jasmine.createSpyObj('MatDialog', ['open']);
    const auth = jasmine.createSpyObj('AuthService', ['getUserInfo', 'login']);
    auth.getUserInfo.and.callFake(() => ({ isAuthenticated: angemeldet, isAdmin: admin, userId: 'kim' }) as UserInfo);
    (auth as any).userInfo$ = new BehaviorSubject<UserInfo | null>({ isAuthenticated: true, userId: 'kim' } as UserInfo);

    await TestBed.configureTestingModule({
      imports: [BeitragskarteComponent, NoopAnimationsModule],
      providers: [
        { provide: MeilensteinHinweisService, useValue: jasmine.createSpyObj('MeilensteinHinweisService', ['bestaetigen']) },
        { provide: VotingService, useValue: jasmine.createSpyObj('VotingService', { setLike: of(null), getUserVotesBatch: of({}) }) },
        { provide: ContentService, useValue: jasmine.createSpyObj('ContentService', ['beitragLaden']) },
        { provide: MatSnackBar, useValue: jasmine.createSpyObj('MatSnackBar', ['open']) },
        { provide: AuthService, useValue: auth },
        { provide: Clipboard, useValue: jasmine.createSpyObj('Clipboard', { copy: true }) },
        {
          provide: UsageTrackingService,
          useValue: jasmine.createSpyObj('UsageTrackingService', {
            trackContentUsage: undefined,
            gepostetBekannt: false,
            gepostetAngeboten: of(false),
          }),
        },
        {
          provide: LoggingService,
          useValue: jasmine.createSpyObj('LoggingService', ['error', 'debug', 'info', 'warn', 'logInteraction', 'logError']),
        },
        { provide: MatDialog, useValue: dialog },
        { provide: BlockierenService, useValue: { blockieren: () => of({ id: 'b1', name: 'Anna B.', angelegt_am: '' }) } },
        { provide: FunktionenService, useValue: { an: (name: string) => (name === 'blockieren' ? schalter : signal(false)) } },
        provideRouter([]),
      ],
    }).compileComponents();
  });

  afterEach(() => document.querySelectorAll('.cdk-overlay-container').forEach((c) => (c.innerHTML = '')));

  it('steht im ⋮-Menü fremder Beiträge', async () => {
    zeigen();
    expect(await menue()).toContain('blockPerson blockieren');
  });

  it('fehlt am eigenen Beitrag und ohne Schalter', async () => {
    zeigen({ ist_eigener_beitrag: true });
    expect(await menue()).not.toContain('blockPerson blockieren');

    schalter.set(false);
    zeigen();
    expect(await menue()).not.toContain('blockPerson blockieren');
  });

  it('fehlt für Admins: ihre Blockierungen wirken nicht', async () => {
    admin = true;
    zeigen();
    expect(fixture.componentInstance.blockierbar).toBeFalse();
    expect(await menue()).not.toContain('blockPerson blockieren');
  });

  it('fehlt ohne Anmeldung und an anonymen Posts', async () => {
    angemeldet = false;
    zeigen();
    expect(await menue()).not.toContain('blockPerson blockieren');
    document.querySelectorAll('.cdk-overlay-container').forEach((c) => (c.innerHTML = ''));

    angemeldet = true;
    zeigen();
    expect(fixture.componentInstance.blockierbar).toBeTrue();
    fixture.componentRef.setInput('daten', { ...fixture.componentInstance.daten, typ: 'post' });
    expect(fixture.componentInstance.blockierbar).toBeFalse();
  });

  it('nach dem Blockieren verschwindet die Karte ohne Neuladen', async () => {
    dialog.open.and.returnValue({ afterClosed: () => of(true) } as any);
    zeigen();
    await menue();

    (document.querySelector('[data-testid="person-blockieren"]') as HTMLElement).click();
    fixture.detectChanges();

    expect(fixture.nativeElement.classList).toContain('ausgeblendet');
    expect(getComputedStyle(fixture.nativeElement).display).toBe('none');
  });

  it('zeigt sich wieder, wenn dieselbe Karte danach einen anderen Beitrag bekommt', () => {
    zeigen();
    fixture.componentInstance.ausblenden();
    fixture.componentRef.setInput('daten', { ...fixture.componentInstance.daten, id: 'anderer' });
    fixture.detectChanges();

    expect(fixture.nativeElement.classList).not.toContain('ausgeblendet');
  });

  it('meldet sich als gezeigt an und verschwindet, wenn eine andere Karte ihre Person blockiert', () => {
    const karten = TestBed.inject(BlockiertAusblenden);
    zeigen();
    expect(karten.gezeigte()).toContain(ID);

    karten.ausblenden('b1', [ID]);
    fixture.detectChanges();

    expect(fixture.nativeElement.classList).toContain('ausgeblendet');
    fixture.destroy();
    expect(karten.gezeigte()).not.toContain(ID);
  });

  it('meldet sich auch an, wenn der Schalter erst nach dem Zeichnen kommt', () => {
    const karten = TestBed.inject(BlockiertAusblenden);
    schalter.set(false);
    zeigen();
    expect(karten.gezeigte()).toContain(ID);
  });

  it('auf der eigenen Seite des Beitrags bleibt die Karte stehen', () => {
    const karten = TestBed.inject(BlockiertAusblenden);
    zeigen({}, { ansichtVerlinkt: false });
    expect(karten.gezeigte()).not.toContain(ID);

    karten.ausblenden('b1', [ID]);
    fixture.componentInstance.ausblenden();
    fixture.detectChanges();

    expect(fixture.nativeElement.classList).not.toContain('ausgeblendet');
  });
});
