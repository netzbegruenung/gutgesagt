import { Injector, inject } from '@angular/core';
import { MatDialog } from '@angular/material/dialog';
import { ActivatedRoute, Router } from '@angular/router';
import { EMPTY, Observable } from 'rxjs';
import { catchError, filter, map, switchMap, take } from 'rxjs/operators';

import { DestillierUebergabeService, Vorbefuellung } from '../../destillieren/destillier-uebergabe.service';
import { EINWURF_PARAM } from '../../destillieren/einwurf-adresse';
import { EinwurfService } from '../../services/einwurf.service';
import { FunktionenService } from '../../services/funktionen.service';
import {
  BestaetigungsDialogComponent,
  BestaetigungsDialogDaten,
} from '../../shared/components/bestaetigungs-dialog/bestaetigungs-dialog.component';
import { LoggingService } from '../../services/logging.service';
import { StatementService } from '../../services/statement.service';
import { AUSSAGE_PARAM, FORMULAR_PFAD, FormularTyp, SUCHTEXT_PARAM } from '../../shared/formular-adresse';
import type { AntwortAuf } from '../antwort-auf/antwort-auf.component';
import { kommentarEntwurfLoeschen } from '../kommentar-entwurf';
import { VORLAGE_PARAM } from '../vorlage';
import { FormularInhalt, FormularStand, FormularStandService } from './formular-stand.service';

/** Der Schalter der Reiter (GLOSSARY.md „Formular-Reiter“). */
export const FORMULAR_REITER = 'formular_reiter';

/** Was ein Beitragsformular für die Reiter kann. */
export interface ReiterFormular {
  /** Speichert gerade oder ist gespeichert: Dann wechselt nichts. */
  readonly reiterGesperrt: boolean;
  inhaltFuerReiter(): FormularInhalt;
}

export const TEXT_VERWERFEN_FRAGE: BestaetigungsDialogDaten = {
  titel: 'Ohne Speichern weiter?',
  text: 'Dein Text zu diesem Fundstück geht verloren.',
  ja: 'Weiter',
  nein: 'Hier bleiben',
};

/**
 * Die Reiter eines Beitragsformulars (Schalter formular_reiter): Jeder Reiter ist die Seite
 * seines Typs, der Wechsel nimmt das Geschriebene über FormularStandService mit. Die Adresse
 * behält ihre Parameter und ersetzt die vorige, damit „Zurück“ immer dorthin führt, woher das
 * Formular kam, und nicht durch die Reiter.
 *
 * Als Feld der Workflow-Komponente anlegen (braucht den Injektionskontext).
 */
export class ReiterWechsel {
  private readonly router = inject(Router);
  private readonly route = inject(ActivatedRoute);
  private readonly injector = inject(Injector);
  private readonly staende = inject(FormularStandService);
  private readonly an = inject(FunktionenService).an(FORMULAR_REITER);
  /** Was der vorige Reiter mitgibt; null beim ersten Öffnen. */
  readonly stand: FormularStand | null;
  /** Wohin gerade gewechselt wird: Der zweite Tipp eines Doppeltipps ändert daran nichts. */
  private unterwegs: FormularTyp | null = null;

  constructor(readonly typ: FormularTyp) {
    this.stand = this.staende.abholen(typ, this.parameter(EINWURF_PARAM));
  }

  private parameter(name: string): string | null {
    return this.route.snapshot?.queryParamMap?.get(name) ?? null;
  }

  /**
   * Die Aussage aus der Adresse für „Bild“ und „Post“, die sie ohne die Reiter nicht lesen: nach
   * dem Neuladen oder wenn der vorige Reiter sie noch nicht hatte. Sonst kommt nichts.
   */
  adressAussage(): Observable<AntwortAuf> {
    if (this.stand?.inhalt.aussage || !(this.parameter(AUSSAGE_PARAM) || this.parameter(SUCHTEXT_PARAM))) {
      return EMPTY;
    }
    return this.injector.get(FunktionenService).stand$(FORMULAR_REITER).pipe(
      filter((an) => an === true),
      take(1),
      switchMap(() => this.injector.get(StatementService).aussageAusAdresse(this.route.snapshot.queryParamMap)),
      map(({ statement_id, statement_text }) => ({ id: statement_id, text: statement_text })),
      catchError((error) => {
        this.injector.get(LoggingService).warn('Aussage aus der Adresse nicht ladbar', error);
        return EMPTY;
      }),
    );
  }

  /** Beim Weiterschreiben einer Vorlage steht der Typ fest: dann keine Reiter. */
  get zeigt(): boolean {
    return this.an() && !this.parameter(VORLAGE_PARAM);
  }

  /** Der Fund, wenn der vorige Reiter ihn schon geladen hat. */
  geladenerFund(einwurfId: string | null): Vorbefuellung | null {
    const fund = this.stand?.vorbefuellung;
    return fund && fund.einwurfId === einwurfId ? fund : null;
  }

  wechseln(
    zu: FormularTyp,
    formular: ReiterFormular | undefined,
    vorbefuellung: Vorbefuellung | null,
    adressAussage: FormularStand['adressAussage'] = this.stand?.adressAussage ?? null,
  ): void {
    if (zu === this.typ || zu === this.unterwegs || formular?.reiterGesperrt) {
      return;
    }
    const einwurfId = this.parameter(EINWURF_PARAM);
    if (einwurfId) {
      this.staende.waehlen(einwurfId, zu);
    }
    // Ohne Formular (die Aussage lädt noch) geht weiter, was der vorige Reiter mitgab.
    const inhalt = formular?.inhaltFuerReiter() ?? this.stand?.inhalt;
    let stand: FormularStand | null = null;
    if (inhalt) {
      // Kam die Aussage der Adresse noch nicht an, ist das leere Feld keine Entscheidung der Person.
      const aussageOffen =
        !adressAussage && !inhalt.aussage?.text && !!(this.parameter(AUSSAGE_PARAM) || this.parameter(SUCHTEXT_PARAM));
      // „Bild“ und „Post“ haben keine Herkunft: Die aus dem Reiter davor geht durch sie hindurch.
      const references = inhalt.references ?? this.stand?.inhalt.references;
      stand = {
        fuer: zu,
        einwurfId,
        inhalt: { ...inhalt, ...(aussageOffen ? { aussage: null } : {}), ...(references ? { references } : {}) },
        jeTyp: { ...this.stand?.jeTyp, ...(formular ? { [this.typ]: inhalt.felder } : {}) },
        vorbefuellung,
        adressAussage,
      };
      this.staende.uebergeben(stand);
    }
    this.unterwegs = zu;
    const gescheitert = () => {
      if (stand) {
        this.staende.verwerfen(stand);
      }
      if (this.unterwegs === zu) {
        this.unterwegs = null;
      }
    };
    void this.router
      .navigate([FORMULAR_PFAD[zu]], { queryParamsHandling: 'preserve', replaceUrl: true })
      .then(
        (gewechselt) => {
          if (!gewechselt) {
            gescheitert();
          }
        },
        (error: unknown) => {
          gescheitert();
          throw error;
        },
      );
  }

  /**
   * „Nächstes Fundstück“ in der Serie beim Ausformulieren, wie vorher auf der Seite zur Typwahl;
   * steht schon Text da, erst nach Rückfrage.
   */
  naechstesFundstueck(formular: ReiterFormular | undefined, einwurfId: string | null): void {
    if (!einwurfId || formular?.reiterGesperrt) {
      return;
    }
    const weiter = () => {
      this.injector.get(EinwurfService).zurueckstellen(einwurfId);
      this.injector.get(DestillierUebergabeService).zumNaechstenAusformulieren(einwurfId);
    };
    if (!formular?.inhaltFuerReiter().text.trim()) {
      weiter();
      return;
    }
    this.injector
      .get(MatDialog)
      .open(BestaetigungsDialogComponent, { data: TEXT_VERWERFEN_FRAGE, autoFocus: 'dialog' })
      .afterClosed()
      .pipe(filter((ja) => ja === true))
      .subscribe(weiter);
  }

  /** Gespeichert als anderer Typ: Der Entwurf aus dem Reiter „Antwort“ käme sonst später zurück. */
  gespeichert(): void {
    if (this.stand?.jeTyp.commentary) {
      kommentarEntwurfLoeschen();
    }
  }
}
