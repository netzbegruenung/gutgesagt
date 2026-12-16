import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { BehaviorSubject, of, throwError } from 'rxjs';

import { AuthService, UserInfo } from '../auth/auth.service';
import { MeinTeam, MeineTeams, TeamsService } from '../services/teams.service';
import { TeamZeileComponent } from './team-zeile.component';

const ANGEMELDET: UserInfo = { isAuthenticated: true, userId: 'kim', userName: null, claims: null };
const BESUCHER: UserInfo = { isAuthenticated: false, userId: null, userName: null, claims: null };

function team(teil: Partial<MeinTeam> = {}): MeinTeam {
  return {
    id: 't-1',
    team_name: 'KV Beispielstadt',
    motiv: '🌻',
    motiv_name: 'Sonnenblume',
    saison: 'Winter 2026',
    nummer: 7,
    eingetreten_am: '2026-12-01',
    aktuelle_saison: true,
    ...teil,
  };
}

function antwort(teams: MeinTeam[], teamsAktiv = true): MeineTeams {
  return {
    teams_aktiv: teamsAktiv,
    aktuelle_saison: 'Winter 2026',
    oeffentlich_verfuegbar: false,
    oeffentlich_zeigen: null,
    oeffentlich_kennung: null,
    oeffentlich_text: null,
    teams,
  };
}

describe('Team-Zeile auf der Startseite (Rückkehr-Rundgang 07.12.2026, Hebel 3)', () => {
  let meine: jasmine.Spy;

  function starten(wer: UserInfo, teams: MeinTeam[] | 'fehler', teamsAktiv = true) {
    meine = jasmine
      .createSpy('meine')
      .and.returnValue(teams === 'fehler' ? throwError(() => ({ status: 500 })) : of(antwort(teams, teamsAktiv)));
    TestBed.configureTestingModule({
      imports: [TeamZeileComponent],
      providers: [
        provideRouter([]),
        { provide: AuthService, useValue: { userInfo$: new BehaviorSubject<UserInfo | null>(wer), getCurrentUserId: () => wer.userId } },
        { provide: TeamsService, useValue: { meine } },
      ],
    });
    const fixture = TestBed.createComponent(TeamZeileComponent);
    fixture.detectChanges();
    return fixture.nativeElement as HTMLElement;
  }

  const zeile = (el: HTMLElement) => el.querySelector('[data-testid="team-zeile"]');

  it('nennt das eigene Team mit Motiv, ohne Zahl, und führt zu „Meine Teams“', () => {
    const el = starten(ANGEMELDET, [team()]);

    expect(meine).toHaveBeenCalledWith(true);
    const text = zeile(el)!.textContent!.replace(/\s+/g, ' ');
    expect(text).toContain('Dein Team:');
    expect(text).toContain('KV Beispielstadt');
    // Ohne Zahl: keine Nr., keine Mitglieder, kein Wochenstand (Jura nur mit Zahl)
    expect(text).not.toMatch(/\d/);
    expect(el.querySelector('app-team-pille')).not.toBeNull();
    const link = el.querySelector('[data-testid="team-zeile-link"]') as HTMLAnchorElement;
    // Der Name beginnt mit dem sichtbaren Text (WCAG 2.5.3) und nennt das Ziel
    expect(link.getAttribute('aria-label')).toBe('Dein Team: KV Beispielstadt – Meine Teams');
    expect(link.getAttribute('href')).toBe('/fortschritt?tab=teams');
  });

  it('mehrere Teams der Saison: „Deine Teams:“; vergangene Saisons nicht', () => {
    const el = starten(ANGEMELDET, [
      team(),
      team({ id: 't-2', team_name: 'OV Musterdorf' }),
      team({ id: 't-alt', team_name: 'Altes Team', aktuelle_saison: false }),
    ]);

    const text = zeile(el)!.textContent!;
    expect(text).toContain('Deine Teams:');
    expect(text).toContain('OV Musterdorf');
    expect(text).not.toContain('Altes Team');
  });

  it('ohne Team, nur mit vergangenen, nach einem Fehler, bei Schalter aus und für Besucher: keine Zeile', () => {
    expect(zeile(starten(ANGEMELDET, []))).toBeNull();
    TestBed.resetTestingModule();
    expect(zeile(starten(ANGEMELDET, [team({ aktuelle_saison: false })]))).toBeNull();
    TestBed.resetTestingModule();
    expect(zeile(starten(ANGEMELDET, 'fehler'))).toBeNull();
    TestBed.resetTestingModule();
    // Schalter teams aus: Die eigenen Teams kommen noch (Verlassen), die Zeile wirbt nicht dafür
    expect(zeile(starten(ANGEMELDET, [team()], false))).toBeNull();
    TestBed.resetTestingModule();
    expect(zeile(starten(BESUCHER, [team()]))).toBeNull();
    expect(meine).not.toHaveBeenCalled();
  });
});
