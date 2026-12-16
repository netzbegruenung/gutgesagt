import { Injectable, computed, inject, signal } from '@angular/core';
import { Subscription, of } from 'rxjs';
import { catchError, filter, finalize, map, switchMap, take, timeout } from 'rxjs/operators';

import { AuthService } from '../auth/auth.service';
import { FunktionenService } from '../services/funktionen.service';
import { HaeppchenArt, HaeppchenService, HaeppchenStand } from '../services/haeppchen.service';
import { RanglisteService, RanglistenPlatz } from '../services/rangliste.service';
import { MeinTeam, TeamsService } from '../services/teams.service';

export const HAEPPCHEN_PUNKTE_SCHALTER = 'haeppchen_punkte';

/**
 * Was ein geübtes Häppchen mit Schalter `haeppchen_punkte` zeigt (#931, #936): Punkte und
 * Meilenstein (nur ab Spielgefühl „Nur für mich“, das entscheidet der Server), das eigene
 * Team der Saison mit dem Häppchen-Ziel (auch bei „Aus“) und eine Mini-Rangliste (nur wer in
 * der Saison-Rangliste mitspielt). Ohne Anmeldung oder Schalter passiert nichts.
 */
@Injectable()
export class HaeppchenBelohnung {
  private readonly service = inject(HaeppchenService);
  private readonly teams = inject(TeamsService);
  private readonly rangliste = inject(RanglisteService);
  private readonly auth = inject(AuthService);
  private readonly an = inject(FunktionenService).an(HAEPPCHEN_PUNKTE_SCHALTER);

  readonly laedt = signal(false);
  readonly stand = signal<HaeppchenStand | null>(null);
  readonly team = signal<MeinTeam | null>(null);
  /** Die ersten drei und der eigene Platz; null: nicht mitspielend oder Schalter aus. */
  readonly rang = signal<{ oben: RanglistenPlatz[]; eigener: RanglistenPlatz | null } | null>(null);
  readonly sammelt = computed(() => !!this.stand()?.sammelt);

  private lauf: Subscription | null = null;

  melden(woche: string, art: HaeppchenArt, beste: boolean): void {
    if (!this.an()) {
      return;
    }
    // Eine noch laufende Antwort des vorigen Häppchens darf den neuen Stand nicht überschreiben
    this.lauf?.unsubscribe();
    // Beim nächsten Häppchen nicht erst den Stand des vorigen zeigen
    this.stand.set(null);
    this.team.set(null);
    this.rang.set(null);
    this.laedt.set(true);
    this.lauf = this.auth.userInfo$
      .pipe(
        filter((info) => info !== null),
        take(1),
        // Team erst nach angenommener Meldung: sonst stünde „zählt fürs Team“ auch, wenn
        // der Server nichts gezählt hat (Schalter, Art.-9-Einwilligung, Netz)
        switchMap((info) => (info?.isAuthenticated ? this.service.geuebt(woche, art, beste) : of(null))),
        switchMap((stand) =>
          stand === null
            ? of({ stand: null, team: null })
            : this.teams.meine(true).pipe(
                map((m) => m.teams.find((t) => t.aktuelle_saison && (t.haeppchen_ziel || t.wirkung)) ?? null),
                catchError(() => of(null)),
                map((team) => ({ stand, team })),
              ),
        ),
        switchMap(({ stand, team }) =>
          (stand?.sammelt ? this.rangliste.laden(true).pipe(catchError(() => of(null))) : of(null)).pipe(
            map((r) => ({ stand, team, r })),
          ),
        ),
        // Hängt etwas, bleibt „Noch eins?“ nicht hinter einem leeren Bild 2 stehen
        timeout(8000),
        catchError(() => of({ stand: null, team: null, r: null })),
        finalize(() => this.laedt.set(false)),
      )
      .subscribe(({ stand, team, r }) => {
        this.stand.set(stand);
        this.team.set(team);
        const liste = r?.teilnehmen ? r.rangliste : null;
        this.rang.set(
          liste ? { oben: liste.oben.slice(0, 3), eigener: liste.oben.slice(0, 3).some((p) => p.ich) ? null : liste.eigener ?? liste.oben.find((p) => p.ich) ?? null } : null,
        );
        this.laedt.set(false);
      });
  }
}
