import { ComponentFixture, TestBed } from '@angular/core/testing';
import { WritableSignal, signal } from '@angular/core';
import { NoopAnimationsModule } from '@angular/platform-browser/animations';
import { Clipboard } from '@angular/cdk/clipboard';
import { MatDialog } from '@angular/material/dialog';
import { MatSnackBar } from '@angular/material/snack-bar';
import { provideRouter } from '@angular/router';
import { of } from 'rxjs';

import { KartenAktionenComponent } from './karten-aktionen.component';
import { AuthService } from '../../auth/auth.service';
import { LoggingService } from '../../services/logging.service';
import { UsageTrackingService } from '../../services/usage-tracking.service';
import { VotingService } from '../../services/voting.service';
import { FunktionenService } from '../../services/funktionen.service';
import { TEILEN_NAVIGATOR } from '../../shared/teilen.service';
import { MeilensteinHinweisService } from '../../meine-beitraege/meilenstein-hinweis.service';
import { WegmarkenGeraetService } from '../../shared/wegmarken-geraet/wegmarken-geraet.service';
import { GEPOSTET_NICHT_GEZAEHLT, gepostetDank, gepostetTeamSatz } from './gepostet-texte';

/**
 * „Zählt auch für dein Team“ nach „Ja, gepostet“ (Schalter team_stand, R26 Idee 1): nur
 * die eigene Mitgliedschaft, ohne Zahl und ohne Namen, und nur, wenn der Server die Meldung
 * gerade für ein eigenes Team gezählt hat (``teams_gezaehlt`` der Antwort, Entscheidung
 * Meister Gut gesagt mit Jura 08.12.2026).
 */
describe('KartenAktionenComponent - Ja, gepostet zählt fürs Team (team_stand)', () => {
  let fixture: ComponentFixture<KartenAktionenComponent>;
  let component: KartenAktionenComponent;
  let usage: jasmine.SpyObj<UsageTrackingService>;
  let schalter: Record<string, WritableSignal<boolean>>;

  beforeEach(async () => {
    schalter = { team_stand: signal(false) };
    usage = jasmine.createSpyObj('UsageTrackingService', [
      'trackContentUsage',
      'gepostetAngeboten',
      'gepostetBekannt',
      'gepostetMelden',
      'gepostetTeamsGezaehlt',
    ]);
    usage.gepostetBekannt.and.returnValue(true);
    usage.gepostetMelden.and.returnValue(of(4));
    usage.gepostetTeamsGezaehlt.and.returnValue(1);
    const auth = jasmine.createSpyObj('AuthService', ['getUserInfo', 'login']);
    auth.getUserInfo.and.returnValue({ isAuthenticated: true, userId: 'kim' } as any);
    await TestBed.configureTestingModule({
      imports: [KartenAktionenComponent, NoopAnimationsModule],
      providers: [
        { provide: VotingService, useValue: jasmine.createSpyObj('VotingService', ['setLike']) },
        { provide: LoggingService, useValue: jasmine.createSpyObj('LoggingService', ['logInteraction', 'error']) },
        { provide: MatSnackBar, useValue: jasmine.createSpyObj('MatSnackBar', ['open']) },
        { provide: Clipboard, useValue: jasmine.createSpyObj('Clipboard', ['copy']) },
        { provide: UsageTrackingService, useValue: usage },
        { provide: AuthService, useValue: auth },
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

  it('Schalter aus: der Dank wie bisher', () => {
    jaGepostetTippen();

    expect(dank()).toBe(gepostetDank(4));
  });

  it('Schalter an: hängt den Satz an den Dank, wenn der Server für ein Team gezählt hat, ohne Namen und ohne Zahl', () => {
    schalter['team_stand'].set(true);

    jaGepostetTippen();

    expect(usage.gepostetTeamsGezaehlt).toHaveBeenCalledWith('kim');
    expect(dank()).toBe(`${gepostetDank(4)} ${gepostetTeamSatz(1)}`);
    expect(dank()).toContain('Dein „Ja, gepostet“ zählt diese Woche auch für dein Team.');
  });

  it('mehrere gezählte Teams: „für deine Teams“', () => {
    schalter['team_stand'].set(true);
    usage.gepostetTeamsGezaehlt.and.returnValue(2);

    jaGepostetTippen();

    expect(dank()).toContain('Dein „Ja, gepostet“ zählt diese Woche auch für deine Teams.');
  });

  it('nichts gezählt (kein Team, unter 5, schon diese Woche gemeldet) oder Feld fehlt: der Dank allein', () => {
    schalter['team_stand'].set(true);
    usage.gepostetTeamsGezaehlt.and.returnValue(0);
    jaGepostetTippen();
    expect(dank()).toBe(gepostetDank(4));

    const zweite = TestBed.createComponent(KartenAktionenComponent);
    zweite.componentInstance.inhaltId = '223e4567-e89b-12d3-a456-426614174000';
    zweite.componentInstance.kopierText = 'Noch ein Text.';
    zweite.detectChanges();
    usage.gepostetTeamsGezaehlt.and.returnValue(null);
    zweite.componentInstance.kopieren();
    zweite.detectChanges();
    (zweite.nativeElement.querySelector('.ja-gepostet') as HTMLButtonElement).click();
    zweite.detectChanges();
    expect(zweite.nativeElement.querySelector('.erfolg-gepostet-dank').textContent.trim()).toBe(gepostetDank(4));
  });

  it('nicht gezählt: der Hinweis wie bisher, ohne Team-Satz', () => {
    schalter['team_stand'].set(true);
    usage.gepostetMelden.and.returnValue(of(null));

    jaGepostetTippen();

    expect(dank()).toBe(GEPOSTET_NICHT_GEZAEHLT);
  });
});
