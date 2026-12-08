import { ComponentFixture, TestBed, fakeAsync, tick } from '@angular/core/testing';
import { WritableSignal, signal } from '@angular/core';
import { NoopAnimationsModule } from '@angular/platform-browser/animations';
import { Clipboard } from '@angular/cdk/clipboard';
import { MatDialog } from '@angular/material/dialog';
import { MatSnackBar } from '@angular/material/snack-bar';
import { provideRouter } from '@angular/router';
import { NEVER, of, throwError } from 'rxjs';

import { KartenAktionenComponent } from './karten-aktionen.component';
import { AuthService } from '../../auth/auth.service';
import { LoggingService } from '../../services/logging.service';
import { UsageTrackingService } from '../../services/usage-tracking.service';
import { VotingService } from '../../services/voting.service';
import { FunktionenService } from '../../services/funktionen.service';
import { MeinTeam, MeineTeams, TeamsService } from '../../services/teams.service';
import { TEILEN_NAVIGATOR } from '../../shared/teilen.service';
import { MeilensteinHinweisService } from '../../meine-beitraege/meilenstein-hinweis.service';
import { WegmarkenGeraetService } from '../../shared/wegmarken-geraet/wegmarken-geraet.service';
import { GEPOSTET_NICHT_GEZAEHLT, gepostetDank, gepostetTeamSatz } from './gepostet-texte';

/**
 * „Zählt auch für dein Team“ nach „Ja, gepostet“ (Schalter team_stand, R26 Idee 1): nur
 * die eigene Mitgliedschaft, ohne Zahl und ohne Namen, nur für Teams, für die die Meldung
 * wirklich zählt (aktuelle Saison, Einwilligung deckt die Summe, ab 5 Mitgliedern).
 */
describe('KartenAktionenComponent - Ja, gepostet zählt fürs Team (team_stand)', () => {
  let fixture: ComponentFixture<KartenAktionenComponent>;
  let component: KartenAktionenComponent;
  let usage: jasmine.SpyObj<UsageTrackingService>;
  let teams: jasmine.SpyObj<TeamsService>;
  let schalter: Record<string, WritableSignal<boolean>>;

  const WIRKUNG = { woche: '2026-11-30', waechst_noch: false, beitraege: 'weniger als 10', bewertungen: 'weniger als 10', gepostet: 'weniger als 10' };

  function team(teil: Partial<MeinTeam> = {}): MeinTeam {
    return {
      id: 'm1',
      team_name: 'Stand Süd',
      motiv: null,
      motiv_name: null,
      saison: '2026',
      nummer: 3,
      eingetreten_am: '2026-11-20',
      aktuelle_saison: true,
      wirkung: WIRKUNG,
      ...teil,
    };
  }

  function stand(liste: MeinTeam[]): MeineTeams {
    return {
      aktuelle_saison: '2026',
      oeffentlich_verfuegbar: false,
      oeffentlich_zeigen: null,
      oeffentlich_kennung: null,
      oeffentlich_text: null,
      teams: liste,
    };
  }

  beforeEach(async () => {
    schalter = { team_stand: signal(false) };
    usage = jasmine.createSpyObj('UsageTrackingService', ['trackContentUsage', 'gepostetAngeboten', 'gepostetBekannt', 'gepostetMelden']);
    usage.gepostetBekannt.and.returnValue(true);
    usage.gepostetMelden.and.returnValue(of(4));
    // Ohne eigene Stimmen; die Leiste fragt sie mit einer Verzögerung ab (fakeAsync)
    const voting = jasmine.createSpyObj('VotingService', ['setLike', 'getUserVotesBatch']);
    voting.getUserVotesBatch.and.returnValue(of({}));
    teams = jasmine.createSpyObj('TeamsService', ['meine']);
    teams.meine.and.returnValue(of(stand([team()])));
    const auth = jasmine.createSpyObj('AuthService', ['getUserInfo', 'login']);
    auth.getUserInfo.and.returnValue({ isAuthenticated: true, userId: 'kim' } as any);
    await TestBed.configureTestingModule({
      imports: [KartenAktionenComponent, NoopAnimationsModule],
      providers: [
        { provide: VotingService, useValue: voting },
        { provide: LoggingService, useValue: jasmine.createSpyObj('LoggingService', ['logInteraction', 'error']) },
        { provide: MatSnackBar, useValue: jasmine.createSpyObj('MatSnackBar', ['open']) },
        { provide: Clipboard, useValue: jasmine.createSpyObj('Clipboard', ['copy']) },
        { provide: UsageTrackingService, useValue: usage },
        { provide: AuthService, useValue: auth },
        { provide: TeamsService, useValue: teams },
        { provide: MatDialog, useValue: jasmine.createSpyObj('MatDialog', ['open']) },
        provideRouter([]),
        { provide: TEILEN_NAVIGATOR, useValue: {} },
        { provide: MeilensteinHinweisService, useValue: jasmine.createSpyObj('MeilensteinHinweisService', ['bestaetigen']) },
        { provide: WegmarkenGeraetService, useValue: jasmine.createSpyObj('WegmarkenGeraetService', ['antwortGepostet']) },
        {
          provide: FunktionenService,
          useValue: { an: (name: string) => (schalter[name] ?? signal(false)).asReadonly() },
        },
      ],
    }).compileComponents();
    fixture = TestBed.createComponent(KartenAktionenComponent);
    component = fixture.componentInstance;
    component.inhaltId = '123e4567-e89b-12d3-a456-426614174000';
    component.kopierText = 'Windkraft schafft Arbeitsplätze.';
    fixture.detectChanges();
  });

  function jaGepostetTippen(): void {
    component.kopieren();
    fixture.detectChanges();
    (fixture.nativeElement.querySelector('.ja-gepostet') as HTMLButtonElement).click();
    fixture.detectChanges();
  }

  function dank(): string {
    return (fixture.nativeElement.querySelector('.erfolg-gepostet-dank')?.textContent ?? '').trim();
  }

  it('Schalter aus: der Dank wie bisher, keine Abfrage der Teams', () => {
    jaGepostetTippen();

    expect(dank()).toBe(gepostetDank(4));
    expect(teams.meine).not.toHaveBeenCalled();
  });

  it('Schalter an: hängt „zählt auch für dein Team“ an den Dank, ohne Namen und ohne Zahl', () => {
    schalter['team_stand'].set(true);

    jaGepostetTippen();

    expect(teams.meine).toHaveBeenCalledOnceWith(true);
    expect(dank()).toBe(`${gepostetDank(4)} ${gepostetTeamSatz(1)}`);
    expect(dank()).toContain('Dein „Ja, gepostet“ zählt diese Woche auch für dein Team.');
    expect(dank()).not.toContain('Stand Süd');
  });

  it('mehrere zählende Teams: „für deine Teams“', () => {
    schalter['team_stand'].set(true);
    teams.meine.and.returnValue(of(stand([team(), team({ id: 'm2', team_name: 'Kreis Nord' })])));

    jaGepostetTippen();

    expect(dank()).toContain('Dein „Ja, gepostet“ zählt diese Woche auch für deine Teams.');
  });

  it('nur Teams, für die die Meldung zählt: nicht unter 5, nicht ohne deckende Einwilligung, nicht vergangene Saison', () => {
    schalter['team_stand'].set(true);
    teams.meine.and.returnValue(
      of(
        stand([
          team({ wirkung: { ...WIRKUNG, waechst_noch: true } }),
          team({ id: 'm2', wirkung: null }),
          team({ id: 'm3', aktuelle_saison: false, saison: '2025' }),
        ]),
      ),
    );

    jaGepostetTippen();

    expect(dank()).toBe(gepostetDank(4));
  });

  it('Teams nicht lesbar: der Dank allein, kein Fehler', () => {
    schalter['team_stand'].set(true);
    teams.meine.and.returnValue(throwError(() => new Error('503')));

    jaGepostetTippen();

    expect(dank()).toBe(gepostetDank(4));
  });

  it('Teams antworten nicht: nach 3 s der Dank allein', fakeAsync(() => {
    schalter['team_stand'].set(true);
    teams.meine.and.returnValue(NEVER);

    jaGepostetTippen();
    tick(3000);
    fixture.detectChanges();

    expect(dank()).toBe(gepostetDank(4));
  }));

  it('nicht gezählt: keine Abfrage der Teams, der Hinweis wie bisher', () => {
    schalter['team_stand'].set(true);
    usage.gepostetMelden.and.returnValue(of(null));

    jaGepostetTippen();

    expect(dank()).toBe(GEPOSTET_NICHT_GEZAEHLT);
    expect(teams.meine).not.toHaveBeenCalled();
  });
});
