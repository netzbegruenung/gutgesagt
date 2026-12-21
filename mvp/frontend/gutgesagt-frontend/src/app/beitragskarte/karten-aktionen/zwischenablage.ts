import { Clipboard } from '@angular/cdk/clipboard';
import { MatSnackBar } from '@angular/material/snack-bar';

import { BuehneService } from '../../shared/buehne/buehne.service';
import { nutzerMeldung } from '../../shared/buehne/nutzer-meldung';

/** Wenn beide Wege in die Zwischenablage scheitern (etwa in einem App-Browser). */
export const KOPIEREN_GESCHEITERT = 'Das Kopieren ging nicht. Markiere den Text und kopier ihn selbst.';

/**
 * Den Text kopieren und erst bei echtem Erfolg `kopiert` aufrufen. Der erste Weg läuft sofort
 * und in der Geste (manche Browser verlangen das); lehnt der Browser ihn ab, kommt
 * `navigator.clipboard` dran. Scheitert auch das, sagt es die Snackbar, und `kopiert` bleibt aus.
 */
export function inZwischenablageKopieren(
  clipboard: Clipboard,
  snackBar: MatSnackBar,
  text: string,
  kopiert: () => void,
  gescheitert?: () => void,
  buehne?: BuehneService,
): void {
  if (clipboard.copy(text)) {
    kopiert();
    return;
  }
  const zweiterWeg = navigator.clipboard?.writeText(text) ?? Promise.reject(new Error('Keine Zwischenablage'));
  zweiterWeg.then(kopiert, () => {
    // So lange wie beim Teilen-Link: Wer selbst kopiert, braucht die Zeit
    if (buehne) {
      nutzerMeldung(buehne, snackBar, KOPIEREN_GESCHEITERT, 'OK', { duration: 15000 }, true);
    } else {
      snackBar.open(KOPIEREN_GESCHEITERT, 'OK', { duration: 15000 });
    }
    gescheitert?.();
  });
}
