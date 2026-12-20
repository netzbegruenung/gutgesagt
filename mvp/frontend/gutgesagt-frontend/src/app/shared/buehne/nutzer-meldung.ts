import { EMPTY } from 'rxjs';
import { MatSnackBar, MatSnackBarConfig, MatSnackBarRef, TextOnlySnackBar } from '@angular/material/snack-bar';

import { meldungAufBuehne } from '../../meine-beitraege/meilenstein-hinweis.service';
import { BuehneService } from './buehne.service';

/**
 * Eine Meldung an die Nutzerin („Beitrag geändert“, „Kopieren hat nicht geklappt“) als Stimme der
 * Bühne (Rang rueckmeldung, v1.9.0): Sie trifft nicht mit Setzling oder Wegmarken-Moment zusammen und
 * weicht, wie die Meilenstein-Hinweise, Kopieren-Knöpfen aus. Gleiche Form wie `MatSnackBar.open`.
 *
 * `immer`: eine Meldung, die stehen muss (Fehler, Hinweise mit Folgen); sie hält Setzling und
 * Wartende auf, statt zu entfallen. Ohne: Hat gerade eine andere das Wort, entfällt sie (null).
 * Meldungen der Verwaltung (Admin) gehen weiter direkt über die Snackbar.
 */
export function nutzerMeldung(
  buehne: BuehneService,
  snackBar: MatSnackBar,
  text: string,
  aktion?: string,
  config: MatSnackBarConfig = {},
  immer = false,
): MatSnackBarRef<TextOnlySnackBar> | null {
  return meldungAufBuehne(
    buehne,
    'nutzer',
    'rueckmeldung',
    (lage) => {
      const ref = snackBar.open(text, aktion, { ...config, ...lage });
      // Eine Snackbar-Attrappe ohne vollständige Rückgabe (Tests) darf die Bühne nicht zum Absturz bringen
      return typeof ref?.afterDismissed === 'function'
        ? ref
        : ({ afterDismissed: () => EMPTY } as unknown as MatSnackBarRef<TextOnlySnackBar>);
    },
    immer,
  );
}
