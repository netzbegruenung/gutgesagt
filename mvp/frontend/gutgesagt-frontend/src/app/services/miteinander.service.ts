import { HttpClient } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { Observable, Subject } from 'rxjs';
import { scan, shareReplay, tap } from 'rxjs/operators';

import { environment } from '../../environments/environment';
import { AUS_NACHLADEN_MS, NACHLADEN_MS, nachladeStrom, ohneRechte, stillerKontext } from '../shared/selbst-nachladen';

/** Die drei eigenen Einwilligungen. */
export type MiteinanderArt = 'klein' | 'team' | 'herausforderung';

/** Je Teil ein Schalter (Glossar „Kleine Rangliste“, „Rangliste im Team“, „Herausforderung“). */
export const MITEINANDER_SCHALTER: Record<MiteinanderArt, string> = {
  klein: 'rangliste_klein',
  team: 'rangliste_team',
  herausforderung: 'herausforderung',
};

export interface MiteinanderFrage {
  ja: boolean;
  /** Kennung des Wortlauts, geht mit der Antwort zurück. */
  wortlaut: string;
  text: string;
}

export interface MiteinanderPlatz {
  platz: number;
  name: string;
  /** Kleine Rangliste: Punkte der Saison; Team: Antworten der laufenden Woche. */
  zahl: number;
  ich: boolean;
}

export interface KleineRangliste {
  frage: MiteinanderFrage;
  /** Es läuft eine Saison, und weniger als zehn spielen mit. */
  moeglich: boolean;
  plaetze: MiteinanderPlatz[];
  eigene_punkte: number | null;
  /** Punkte bis zum nächsthöheren Platz; null ganz vorn. */
  abstand: number | null;
  naechster_platz: number | null;
  /** null, wenn die Zahl mehr verriete als die Liste. */
  mitspielende: number | null;
  ab: number;
  /** Plätze gibt es erst ab so vielen Sichtbaren. */
  ab_personen: number;
}

export interface TeamRangliste {
  mitgliedschaft_id: string;
  team_name: string;
  frage: MiteinanderFrage;
  plaetze: MiteinanderPlatz[];
  /** Plätze gibt es erst ab so vielen Sichtbaren. */
  ab_personen: number;
  gemeinsam: number | null;
  ziel: number | null;
}

export interface HerausforderungStand {
  frage: MiteinanderFrage;
  ziel: number;
  einladungen: { id: string; name: string; thema: MiteinanderThema }[];
  laufend: { name: string; thema: MiteinanderThema; ich: number; gegenueber: number }[];
  /** Wen ich diese Woche eingeladen habe; „Nicht jetzt“ sagt der Server nicht. */
  eingeladen: string[];
  einladbar: { adresse: string; name: string }[];
}

export interface MiteinanderThema {
  schluessel: string;
  name: string;
}

/** GET /api/v1/rangliste/miteinander: nur für die angemeldete Person selbst; Teile mit Schalter aus fehlen. */
export interface MiteinanderStand {
  aktiv: boolean;
  /** false: spielt nicht in der Rangliste mit; dann ist alles andere leer. */
  spielt_mit: boolean;
  klein: KleineRangliste | null;
  teams: TeamRangliste[];
  herausforderung: HerausforderungStand | null;
}

/**
 * Rangliste miteinander (Schalter `MITEINANDER_SCHALTER`). Ein gemeinsamer Stand für alle
 * Karten, der selbst nachlädt, solange eine ihn zeigt. Nach einem Fehler bleibt der letzte
 * stehen, ohne Anmeldung ist er null.
 */
@Injectable({ providedIn: 'root' })
export class MiteinanderService {
  private readonly http = inject(HttpClient);
  private readonly baseUrl = `${environment.baseUrl}/api/v1/rangliste`;
  private readonly anstoss$ = new Subject<void>();
  private aus = false;

  readonly stand$: Observable<MiteinanderStand | null> = nachladeStrom(
    () => this.http.get<MiteinanderStand>(`${this.baseUrl}/miteinander`, { context: stillerKontext() }),
    {
      sofort: true,
      ms: () => (this.aus ? AUS_NACHLADEN_MS : NACHLADEN_MS),
      aufhoerenBei: ohneRechte,
      anstoss$: this.anstoss$,
    },
  ).pipe(
    scan((bisher: MiteinanderStand | null, lauf) => {
      if (lauf.fehler !== null) {
        return ohneRechte(lauf.fehler) ? null : bisher;
      }
      this.aus = !lauf.daten?.aktiv;
      return this.aus ? null : lauf.daten;
    }, null),
    shareReplay({ bufferSize: 1, refCount: true }),
  );

  /** Ja oder Nein, mit der Kennung des gezeigten Wortlauts; ein Nein geht immer. */
  antworten(art: MiteinanderArt, ja: boolean, wortlaut: string, mitgliedschaftId?: string): Observable<unknown> {
    return this.danachLaden(
      this.http.put(`${this.baseUrl}/miteinander/${art}`, {
        ja,
        wortlaut,
        ...(mitgliedschaftId ? { mitgliedschaft_id: mitgliedschaftId } : {}),
      }),
    );
  }

  herausfordern(adresse: string): Observable<unknown> {
    return this.danachLaden(this.http.post(`${this.baseUrl}/herausforderungen`, { adresse }));
  }

  /** Annehmen oder „Nicht jetzt“. */
  beantworten(id: string, annehmen: boolean): Observable<unknown> {
    const weg = annehmen ? 'annehmen' : 'ablehnen';
    return this.danachLaden(this.http.post(`${this.baseUrl}/herausforderungen/${encodeURIComponent(id)}/${weg}`, {}));
  }

  /** Auch nach einem Fehler: Dann stimmt der gezeigte Stand nicht mehr. */
  private danachLaden<T>(anfrage: Observable<T>): Observable<T> {
    const neu = () => this.anstoss$.next();
    return anfrage.pipe(tap({ next: neu, error: neu }));
  }
}
