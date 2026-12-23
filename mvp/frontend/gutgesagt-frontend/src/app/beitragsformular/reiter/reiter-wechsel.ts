import { Injector, inject } from '@angular/core';
import { MatDialog } from '@angular/material/dialog';
import { ActivatedRoute, Router } from '@angular/router';
import { filter } from 'rxjs/operators';

import { DestillierUebergabeService, Vorbefuellung } from '../../destillieren/destillier-uebergabe.service';
import { EINWURF_PARAM } from '../../destillieren/einwurf-adresse';
import { EinwurfService } from '../../services/einwurf.service';
import { FunktionenService } from '../../services/funktionen.service';
import {
  BestaetigungsDialogComponent,
  BestaetigungsDialogDaten,
} from '../../shared/components/bestaetigungs-dialog/bestaetigungs-dialog.component';
import { FORMULAR_PFAD, FormularTyp } from '../../shared/formular-adresse';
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

  constructor(readonly typ: FormularTyp) {
    this.stand = this.staende.abholen(typ);
  }

  /** Beim Weiterschreiben einer Vorlage steht der Typ fest: dann keine Reiter. */
  get zeigt(): boolean {
    return this.an() && !this.route.snapshot?.queryParamMap?.get(VORLAGE_PARAM);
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
    if (zu === this.typ || formular?.reiterGesperrt) {
      return;
    }
    const einwurfId = this.route.snapshot?.queryParamMap?.get(EINWURF_PARAM);
    if (einwurfId) {
      this.staende.waehlen(einwurfId, zu);
    }
    // Ohne Formular (die Aussage lädt noch) geht weiter, was der vorige Reiter mitgab.
    const inhalt = formular?.inhaltFuerReiter() ?? this.stand?.inhalt;
    if (inhalt) {
      this.staende.uebergeben({
        fuer: zu,
        inhalt,
        jeTyp: { ...this.stand?.jeTyp, ...(formular ? { [this.typ]: inhalt.felder } : {}) },
        vorbefuellung,
        adressAussage,
      });
    }
    void this.router
      .navigate([FORMULAR_PFAD[zu]], { queryParamsHandling: 'preserve', replaceUrl: true })
      .then((gewechselt) => {
        if (!gewechselt) {
          this.staende.verwerfen();
        }
      });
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
