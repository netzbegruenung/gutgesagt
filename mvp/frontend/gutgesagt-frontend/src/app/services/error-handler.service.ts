import { HttpErrorResponse } from '@angular/common/http';
import { Injectable, ErrorHandler, Injector } from '@angular/core';
import { MatSnackBar } from '@angular/material/snack-bar';
import { NeueVersionService, OFFLINE_TEXT, istLadefehler } from '../shared/neue-version';
import { LoggingService } from './logging.service';

/**
 * Meldung fuer jeden Fehler ohne HTTP-Status. Der rohe JS-Text geht nie an die Person, nur ins Log.
 * Ohne Versprechen: Niemand versucht nach einem unbehandelten Fehler etwas erneut, die Person darf es.
 */
export const ALLGEMEINER_FEHLER_TEXT = 'Da hat etwas nicht geklappt. Versuch es einfach noch mal.';
export const SITZUNG_ABGELAUFEN_TEXT = 'Deine Sitzung ist abgelaufen. Bitte melde dich erneut an.';
export const KEINE_BERECHTIGUNG_TEXT = 'Du hast keine Berechtigung für diese Aktion.';
export const NICHT_GEFUNDEN_TEXT = 'Das gibt es hier nicht (mehr).';
/** Status 0: Die Anfrage kam nie beim Server an (Netz weg, Server nicht erreichbar). */
export const NICHT_ERREICHBAR_TEXT = 'Gut gesagt ist gerade nicht erreichbar. Prüf deine Verbindung und versuch es gleich noch mal.';
export const SERVERFEHLER_TEXT = 'Gut gesagt hakt gerade. Versuch es in einer Minute noch mal.';

@Injectable({
  providedIn: 'root'
})
export class GlobalErrorHandler implements ErrorHandler {
  constructor(
    private snackBar: MatSnackBar,
    // Spaet geholt: Der ErrorHandler entsteht frueh, NeueVersionService haengt am Router.
    private injector: Injector,
    private logger: LoggingService,
  ) {}

  handleError(error: unknown): void {
    // Ein fehlender Chunk nach einem Deploy ist kein Fehler fuer die Person: neue Version laden.
    // Kommt der Fehler aus dem Router, hat der NavigationErrorHandler das schon angestossen.
    if (istLadefehler(error)) {
      this.injector.get(NeueVersionService).beiFehler(error);
      return;
    }

    // Der rohe Text samt Stack bleibt im Log, die Person sieht nur die Meldung.
    this.logger.error('Unbehandelter Fehler', error as Error);

    this.showErrorMessage(this.getClientMessage(error));
  }

  private getClientMessage(error: unknown): string {
    if (!navigator.onLine) {
      return OFFLINE_TEXT;
    }

    // Nur Antworten vom Server tragen einen Status (HttpErrorResponse). Alles andere ist ein Fehler
    // im Code, dessen Text die Person nicht versteht.
    const status = httpStatus(error);
    if (status === 0) {
      return NICHT_ERREICHBAR_TEXT;
    }
    if (status === 401) {
      return SITZUNG_ABGELAUFEN_TEXT;
    }
    if (status === 403) {
      return KEINE_BERECHTIGUNG_TEXT;
    }
    if (status === 404) {
      return NICHT_GEFUNDEN_TEXT;
    }
    if (status !== null && status >= 500) {
      return SERVERFEHLER_TEXT;
    }
    return ALLGEMEINER_FEHLER_TEXT;
  }

  private showErrorMessage(message: string): void {
    this.snackBar.open(message, 'Schließen', {
      duration: 5000,
      horizontalPosition: 'center',
      verticalPosition: 'bottom',
      panelClass: ['error-snackbar']
    });
  }
}

function httpStatus(error: unknown): number | null {
  return error instanceof HttpErrorResponse ? error.status : null;
}
