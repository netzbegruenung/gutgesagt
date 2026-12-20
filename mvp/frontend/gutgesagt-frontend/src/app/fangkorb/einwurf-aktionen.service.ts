import { Injectable, inject } from '@angular/core';
import { Router } from '@angular/router';
import { Clipboard } from '@angular/cdk/clipboard';
import { MatBottomSheet } from '@angular/material/bottom-sheet';
import { MatSnackBar } from '@angular/material/snack-bar';
import { nutzerMeldung } from '../shared/buehne/nutzer-meldung';
import { BuehneService } from '../shared/buehne/buehne.service';
import { EMPTY, Observable, defer } from 'rxjs';
import { catchError, filter, map, switchMap, tap } from 'rxjs/operators';

import { EinwurfBeitragSheetComponent, EinwurfBeitragSheetDaten } from './einwurf-beitrag-sheet.component';
import { EinwurfThemenSheetComponent, EinwurfThemenSheetDaten } from './einwurf-themen-sheet.component';
import { SCHRITT_PARAM } from '../destillieren/destillier-uebergabe.service';
import { EinwurfService } from '../services/einwurf.service';
import { LoggingService } from '../services/logging.service';
import { verwerfenFehlertext } from '../shared/fangkorb-texte';
import { ROUTES } from '../shared/constants/app.constants';
import { EinwurfAktion, EinwurfBeitrag, KartenDaten } from '../beitragskarte/karten-daten';

/**
 * Was der Griff auf einer Einwurf-Karte ausloest, gleich ob sie im Fangkorb oder
 * unter "Meine Einwuerfe" steht.
 *
 * Destillieren und Ausformulieren fuehren beide in die Destillier-Ansicht: Dort
 * steht der eigene Satz schon im Feld, und "Weiter" fuehrt zur Typwahl. Mit einem
 * fremden Satz geht es dort ueber "Mit diesem Satz ausformulieren" weiter
 * (Entscheidung 28.11.2026).
 */
@Injectable({ providedIn: 'root' })
export class EinwurfAktionenService {
  private readonly buehne = inject(BuehneService);

  constructor(
    private einwurfService: EinwurfService,
    private router: Router,
    private logger: LoggingService,
    private bottomSheet: MatBottomSheet,
    private clipboard: Clipboard,
    private snackBar: MatSnackBar,
  ) {}

  /**
   * Meldet einmal, wenn der Einwurf verworfen ist oder seine Themen geaendert sind -
   * dann laedt die Seite ihre Liste neu. Alle anderen Griffe wirken sofort und melden
   * nichts. Verwerfen und das Themen-Sheet starten erst mit dem Abonnement; die Seite
   * haengt ihr eigenes Ende (takeUntil) an.
   */
  ausfuehren(karte: KartenDaten, aktion: EinwurfAktion): Observable<void> {
    const angaben = karte.einwurfAngaben;
    if (!angaben) {
      return EMPTY;
    }
    switch (aktion) {
      case 'ausformulieren':
        // Der Satz steht schon - dann beginnt das Ausformulieren bei der Typwahl,
        // nicht wieder im Satzfeld. Ohne eigenen Satz faellt die Ansicht selbst
        // auf das Satzfeld zurueck.
        this.router.navigate(['/destillieren', angaben.einwurfId], {
          queryParams: { [SCHRITT_PARAM]: 'typwahl' },
        });
        break;
      case 'destillieren':
      case 'weiterDestillieren':
        this.router.navigate(['/destillieren', angaben.einwurfId]);
        break;
      case 'ansehen':
        this.ansehen(karte, angaben.beitraege);
        break;
      case 'linkKopieren':
        this.linkKopieren(angaben.link);
        break;
      case 'verwerfen':
        return this.verwerfen(angaben.einwurfId);
      case 'themenAendern':
        return this.themenAendern(karte);
    }
    return EMPTY;
  }

  /**
   * Ein Beitrag: gleich auf seine Adresse (#300). Mehrere: erst die Auswahl im
   * Sheet, die dann auf die Adresse des gewaehlten fuehrt.
   */
  private ansehen(karte: KartenDaten, beitraege: EinwurfBeitrag[]): void {
    const [einziger] = beitraege;
    if (beitraege.length === 1 && einziger) {
      this.router.navigate([ROUTES.BEITRAG, einziger.contentId]);
      return;
    }
    if (beitraege.length > 1) {
      const daten: EinwurfBeitragSheetDaten = { beitraege, zurAdresse: true };
      this.bottomSheet.open(EinwurfBeitragSheetComponent, {
        data: daten,
        ariaLabel: karte.titel || 'Antworten zu diesem Fundstück',
      });
    }
  }

  /**
   * Die Themen im Sheet aendern; jeder Klick speichert dort gleich. Meldet nach dem
   * Schliessen, wenn sich etwas geaendert hat, auch beim Wegwischen, und erst, wenn alles
   * gespeichert ist.
   */
  private themenAendern(karte: KartenDaten): Observable<void> {
    const angaben = karte.einwurfAngaben!;
    return defer(() => {
      const daten: EinwurfThemenSheetDaten = {
        einwurfId: angaben.einwurfId,
        themen: angaben.themen ?? [],
        titel: karte.titel ?? angaben.linkText,
      };
      const ref = this.bottomSheet.open(EinwurfThemenSheetComponent, {
        data: daten,
        ariaLabel: 'Themen ändern',
      });
      return ref.afterDismissed().pipe(
        map((geaendert) => geaendert === true || ref.instance?.geaendert === true),
        filter((geaendert) => geaendert),
        // Erst neu laden, wenn alles gespeichert ist: Wer gleich nach dem Klick schliesst,
        // saehe sonst den alten Stand.
        switchMap(() => this.einwurfService.themenGespeichert(angaben.einwurfId)),
      );
    });
  }

  private linkKopieren(link: string | null): void {
    if (!link) {
      return;
    }
    const kopiert = this.clipboard.copy(link);
    nutzerMeldung(this.buehne, this.snackBar, kopiert ? 'Link kopiert.' : 'Kopieren hat nicht geklappt.', undefined, { duration: 3000 }, !kopiert);
  }

  private verwerfen(einwurfId: string): Observable<void> {
    return this.einwurfService.updateStatus(einwurfId, 'discarded').pipe(
      tap(() => nutzerMeldung(this.buehne, this.snackBar, 'Verworfen.', undefined, { duration: 3000 })),
      map(() => undefined),
      catchError((error) => {
        this.logger.error('Einwurf konnte nicht verworfen werden', error);
        nutzerMeldung(this.buehne, this.snackBar, verwerfenFehlertext(error?.status), 'OK', { duration: 6000 }, true);
        return EMPTY;
      }),
    );
  }
}
