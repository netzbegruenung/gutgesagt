import { DestroyRef, Injector, inject } from '@angular/core';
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
import { Art9EinwilligungZustand } from '../../services/art9-einwilligung-zustand';
import { LoggingService } from '../../services/logging.service';
import { StatementService } from '../../services/statement.service';
import { AUSSAGE_PARAM, FORMULAR_PFAD, FormularTyp, SUCHTEXT_PARAM } from '../../shared/formular-adresse';
import type { AntwortAuf } from '../antwort-auf/antwort-auf.component';
import { kommentarEntwurfLoeschen } from '../kommentar-entwurf';
import { VORLAGE_PARAM } from '../vorlage';
import { hatEigenes } from './eigenes';
import { FormularInhalt, FormularStand, FormularStandService } from './formular-stand.service';

/** Der Schalter der Reiter (GLOSSARY.md „Formular-Reiter“). */
export const FORMULAR_REITER = 'formular_reiter';

/** Was ein Beitragsformular für die Reiter kann. */
export interface ReiterFormular {
  /** Speichert gerade oder ist gespeichert: Dann wechselt nichts. */
  readonly reiterGesperrt: boolean;
  /** ``abschliessen``: vorher noch übernehmen, was in einem Feld getippt, aber nicht bestätigt ist. */
  inhaltFuerReiter(abschliessen?: boolean): FormularInhalt;
}

/** Was die Seite des Reiters gerade hat; gelesen erst, wenn es gebraucht wird. */
export interface ReiterQuelle {
  /** undefined, solange die Aussage lädt und das Formular noch nicht steht. */
  formular: ReiterFormular | undefined;
  vorbefuellung: Vorbefuellung | null;
  /** Die Aussage aus der Adresse; null, wenn sie noch nicht geladen ist. */
  adressAussage: FormularStand['adressAussage'];
}

/** Der Satz unter den Reitern zum Typ-Vorschlag, je Regel. */
export const VORSCHLAG_GRUND: Record<FormularTyp, string> = {
  commentary: 'Vorschlag, weil das Fundstück nur Text ist.',
  generictext: 'Vorschlag, weil das Fundstück ein Artikel ist.',
  image: 'Vorschlag, weil das Fundstück ein Bild ist.',
  post: 'Vorschlag, weil das Fundstück ein Post ist.',
};

export const TEXT_VERWERFEN_FRAGE: BestaetigungsDialogDaten = {
  titel: 'Ohne Speichern weiter?',
  text: 'Was du zu diesem Fundstück geschrieben hast, geht verloren.',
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
  /** Was der vorige Reiter mitgibt oder vor der Einwilligung dastand; null beim ersten Öffnen. */
  readonly stand: FormularStand | null;
  /** Eben über einen Reiter gekommen: Dann bleibt der Fokus auf ihm. */
  readonly gewechselt: boolean;
  /** Wohin gerade gewechselt wird: Der zweite Tipp eines Doppeltipps ändert daran nichts. */
  private unterwegs: FormularTyp | null = null;

  constructor(
    readonly typ: FormularTyp,
    private readonly quelle: () => ReiterQuelle,
  ) {
    const vomReiter = this.staende.abholen(typ, this.parameter(EINWURF_PARAM));
    this.gewechselt = !!vomReiter;
    this.stand = vomReiter ?? (this.zeigt ? this.nachEinwilligung() : null);
    const leser = () => (this.zeigt ? this.standFuer(this.typ, true) : null);
    this.staende.anmelden(leser);
    inject(DestroyRef).onDestroy(() => {
      this.staende.abmelden(leser);
      this.mitgeben();
    });
  }

  private nachEinwilligung(): FormularStand | null {
    const kennung = this.injector.get(Art9EinwilligungZustand).kennung;
    return this.staende.nachEinwilligung(this.router.url ?? '/', kennung, this.typ);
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

  /**
   * Warum dieser Reiter vorgewählt ist (Typ-Vorschlag); null, sobald die Person zu diesem Fund
   * selbst einen gewählt hat oder die Regel einen anderen nennt.
   */
  vorschlagGrund(vorbefuellung: Vorbefuellung | null): string | null {
    return vorbefuellung?.typVorschlag === this.typ && !this.staende.eigeneWahl(vorbefuellung.einwurfId)
      ? VORSCHLAG_GRUND[this.typ]
      : null;
  }

  wechseln(zu: FormularTyp): void {
    const formular = this.quelle().formular;
    if (zu === this.unterwegs || formular?.reiterGesperrt) {
      return;
    }
    const einwurfId = this.parameter(EINWURF_PARAM);
    if (einwurfId) {
      // Auch ein Tipp auf den vorgewählten Reiter ist eine eigene Wahl.
      this.staende.waehlen(einwurfId, zu);
    }
    if (zu === this.typ) {
      return;
    }
    // Eine getippte, nicht bestätigte Herkunft jetzt übernehmen; gelesen wird erst in mitgeben().
    formular?.inhaltFuerReiter();
    this.unterwegs = zu;
    const gescheitert = () => {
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
   * Beim Verlassen, unmittelbar bevor das andere Formular entsteht: Bis dahin laden Anmeldung und
   * Seite nach, und wer weiterschreibt, verliert nichts. Führt der Weg woandershin, geht nichts mit.
   */
  private mitgeben(): void {
    const zu = this.unterwegs;
    if (zu && this.router.getCurrentNavigation()?.finalUrl?.toString().split('?')[0] === FORMULAR_PFAD[zu]) {
      const stand = this.standFuer(zu, false);
      if (stand) {
        this.staende.uebergeben(stand);
      }
    }
  }

  /** Alles, was jetzt dasteht, für den Reiter ``fuer``; null, wenn es noch nichts gibt. */
  private standFuer(fuer: FormularTyp, abschliessen: boolean): FormularStand | null {
    const { formular, vorbefuellung, adressAussage } = this.quelle();
    // Ohne Formular (die Aussage lädt noch) geht weiter, was der vorige Reiter mitgab.
    const inhalt = formular?.inhaltFuerReiter(abschliessen) ?? this.stand?.inhalt;
    if (!inhalt) {
      return null;
    }
    // Kam die Aussage der Adresse noch nicht an, ist das leere Feld keine Entscheidung der Person.
    const aussageOffen =
      !adressAussage && !inhalt.aussage?.text && !!(this.parameter(AUSSAGE_PARAM) || this.parameter(SUCHTEXT_PARAM));
    // „Bild“ und „Post“ haben keine Herkunft: Die aus dem Reiter davor geht durch sie hindurch.
    const references = inhalt.references ?? this.stand?.inhalt.references;
    return {
      fuer,
      einwurfId: this.parameter(EINWURF_PARAM),
      inhalt: { ...inhalt, ...(aussageOffen ? { aussage: null } : {}), ...(references ? { references } : {}) },
      jeTyp: { ...this.stand?.jeTyp, ...(formular ? { [this.typ]: inhalt.felder } : {}) },
      vorbefuellung,
      adressAussage,
    };
  }

  /**
   * „Nächstes Fundstück“ in der Serie beim Ausformulieren, wie vorher auf der Seite zur Typwahl;
   * steht in einem der Reiter etwas Eigenes, erst nach Rückfrage.
   */
  naechstesFundstueck(einwurfId: string | null): void {
    if (!einwurfId || this.quelle().formular?.reiterGesperrt) {
      return;
    }
    const weiter = () => {
      this.injector.get(EinwurfService).zurueckstellen(einwurfId);
      this.injector.get(DestillierUebergabeService).zumNaechstenAusformulieren(einwurfId);
    };
    const stand = this.standFuer(this.typ, true);
    if (!stand || !hatEigenes(stand)) {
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
