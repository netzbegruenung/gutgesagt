import { ChangeDetectionStrategy, Component, computed, inject } from '@angular/core';
import { RouterLink } from '@angular/router';
import { toSignal } from '@angular/core/rxjs-interop';
import { Observable, of } from 'rxjs';
import { distinctUntilChanged, filter, map, switchMap } from 'rxjs/operators';

import { AuthService } from '../auth/auth.service';
import { MeinTeam, MeineTeams, TeamsService } from '../services/teams.service';
import { ROUTES } from '../shared/constants/app.constants';
import { AUS_NACHLADEN_MS, nachladeStrom, ohneRechte } from '../shared/selbst-nachladen';
import { MEINE_TEAMS_TITEL } from '../shared/team-texte';
import { TeamPilleComponent } from '../shared/teams/team-pille.component';
import { StartMerker } from '../start-einfach/start-merker';

/**
 * Eine stille Zeile unter der Suche (alte und einfache Startseite, dort mit Klasse `im-raster`): „Dein Team: [Pille] →“, ganz ein Link auf „Meine Teams“ (Rückkehr-Rundgang
 * 07.12.2026, Hebel 3). Das Team, über das jemand kam, kam auf der Startseite nicht vor, auch
 * in einer ruhigen Woche nicht. Bewusst ohne Zahl: Mit einer Zahl bräuchte die Zeile die
 * juristische Prüfung wie der Team-Fortschritt; ohne Zahl zeigt sie nur, was die Person über
 * sich selbst schon weiß. Keine Karte, kein Knopf: Die Hauptrolle behält, was darüber steht. Nur auf
 * der einfachen Startseite ab 900 px sieht sie aus wie die Zeilen-Karten daneben, mit „›“ statt „→“.
 *
 * Nur für Angemeldete mit einem Team der laufenden Saison und nur bei Schalter teams an
 * (`teams_aktiv`): Bei Schalter aus liefert der Server die eigenen Teams weiter, damit „Team
 * verlassen“ erreichbar bleibt; die Startseite wirbt dann nicht für ein pausiertes Teams. Lädt selten nach (AUS_NACHLADEN_MS), damit
 * ein Beitritt oder Austritt ohne Neuladen ankommt; nach 401/403 fragt sie nicht weiter.
 */
@Component({
  selector: 'app-team-zeile',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [RouterLink, TeamPilleComponent],
  template: `
    @if (teams().length) {
      <!-- Eine Zeile, ganz ein Link: Am Handy schiebt sie die Karten darunter nur um eine Zeile -->
      <p class="team-zeile" data-testid="team-zeile">
        <a class="team-zeile-link" data-testid="team-zeile-link" [routerLink]="fortschritt" [queryParams]="teamsReiter"
           [attr.aria-label]="beschriftung()">
          <span class="team-zeile-wort">{{ teams().length === 1 ? 'Dein Team:' : 'Deine Teams:' }}</span>
          @for (team of teams(); track team.id) {
            <app-team-pille [name]="team.team_name" [motiv]="team.motiv" [motivName]="team.motiv_name"
                            [nummer]="null" [klein]="true"></app-team-pille>
          }
          <span class="team-zeile-pfeil" aria-hidden="true"></span>
        </a>
      </p>
    }
  `,
  styles: [
    `
      :host {
        display: block;
      }

      /* Im Raster der einfachen Startseite: Abstände gibt das Raster; ohne Team kein leerer Platz */
      :host(.im-raster) {
        display: contents;
      }

      :host(.im-raster) .team-zeile {
        margin: 0;
        font-size: var(--e-klein, 14px);
        animation: einblenden var(--e-blende, 0s) ease-out;
      }

      @keyframes einblenden {
        from {
          opacity: 0.01;
        }
      }

      :host(.im-raster) .team-zeile-link {
        min-height: 44px;
      }

      /* Einfache Startseite ab 900 px: eine Zeile in voller Breite wie die anderen dort */
      @media (min-width: 900px) {
        :host(.im-raster) .team-zeile {
          font-size: var(--e-text, 17px);
        }

        :host(.im-raster) .team-zeile-link {
          display: flex;
          box-sizing: border-box;
          min-height: 58px;
          padding: 6px 24px;
          border: 1px solid var(--karten-kante, var(--linie));
          border-radius: 18px;
          background: var(--flaeche);
          box-shadow: var(--karten-schatten);
        }

        :host(.im-raster) .team-zeile-wort {
          color: var(--text);
          font-weight: 700;
          text-decoration: none;
        }

        :host(.im-raster) .team-zeile-pfeil {
          margin-left: auto;
          font-size: var(--e-titel, 28px);
          line-height: 1;
        }

        :host(.im-raster) .team-zeile-pfeil::before {
          content: '›';
        }
      }

      /* Kanten wie die Karten darunter: 16 px Einzug, ab 752 px die 720er-Spalte */
      .team-zeile {
        margin: 12px max(var(--spacing-md, 16px), calc((100% - var(--lesespalte, 720px)) / 2)) 0;
        font-size: 15px;
      }

      .team-zeile-link {
        display: inline-flex;
        flex-wrap: wrap;
        align-items: center;
        gap: 4px 6px;
        min-height: 32px;
        color: var(--text);
        text-decoration: none;
      }

      .team-zeile-wort {
        text-decoration: underline;
        text-underline-offset: 3px;
        color: var(--akzent-schrift);
      }

      .team-zeile-pfeil {
        color: var(--akzent-schrift);
      }

      .team-zeile-pfeil::before {
        content: '→';
      }

      .team-zeile-link:focus-visible {
        outline: 2px solid var(--akzent-tanne);
        outline-offset: 2px;
      }
    `,
  ],
})
export class TeamZeileComponent {
  readonly fortschritt = ROUTES.FORTSCHRITT;
  readonly teamsReiter = { tab: 'teams' };

  private readonly service = inject(TeamsService);
  private readonly merker = inject(StartMerker);

  private readonly alle = toSignal(
    inject(AuthService).userInfo$.pipe(
      map((info) => info?.isAuthenticated === true),
      distinctUntilChanged(),
      switchMap((angemeldet) =>
        angemeldet
          ? nachladeStrom(this.holen(), {
              ms: AUS_NACHLADEN_MS,
              sofort: true,
              aufhoerenBei: ohneRechte,
            }).pipe(
              // Ein Fehler lässt den letzten Stand stehen; der nächste Takt versucht es neu
              filter((lauf) => lauf.fehler === null),
              map((lauf) => (lauf.daten?.teams_aktiv === false ? [] : (lauf.daten?.teams ?? []))),
            )
          : of([] as MeinTeam[]),
      ),
    ),
    { initialValue: [] as MeinTeam[] },
  );

  /** Das erste Mal mit dem gemerkten Stand: Bei der Rückkehr schiebt die Zeile dann nichts nach unten. */
  private holen(): () => Observable<MeineTeams> {
    let erstes = true;
    return () => {
      const meine$ = this.service.meine(true);
      const mitMerker = erstes;
      erstes = false;
      return mitMerker ? this.merker.mitStand('teams', meine$) : meine$;
    };
  }

  /** Die Teams der laufenden Saison; vergangene sind Abzeichen und gehören nicht hierher. */
  readonly teams = computed(() => this.alle().filter((team) => team.aktuelle_saison));

  /** Name des Links: beginnt mit dem sichtbaren Text (WCAG 2.5.3) und sagt, wohin er führt. */
  readonly beschriftung = computed(() => {
    const teams = this.teams();
    const wort = teams.length === 1 ? 'Dein Team:' : 'Deine Teams:';
    return `${wort} ${teams.map((t) => t.team_name).join(', ')} – ${MEINE_TEAMS_TITEL}`;
  });
}
