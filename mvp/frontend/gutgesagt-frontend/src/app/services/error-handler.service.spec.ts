import { HttpErrorResponse } from '@angular/common/http';
import { TestBed } from '@angular/core/testing';
import { MatSnackBar } from '@angular/material/snack-bar';
import {
  ALLGEMEINER_FEHLER_TEXT,
  GlobalErrorHandler,
  KEINE_BERECHTIGUNG_TEXT,
  NICHT_ERREICHBAR_TEXT,
  NICHT_GEFUNDEN_TEXT,
  SERVERFEHLER_TEXT,
  SITZUNG_ABGELAUFEN_TEXT,
} from './error-handler.service';
import { LoggingService } from './logging.service';
import { OFFLINE_TEXT } from '../shared/neue-version';

describe('GlobalErrorHandler', () => {
  let handler: GlobalErrorHandler;
  let snackBar: jasmine.SpyObj<MatSnackBar>;
  let logger: jasmine.SpyObj<LoggingService>;
  let online: boolean;

  function gezeigt(): string {
    expect(snackBar.open).toHaveBeenCalledTimes(1);
    return snackBar.open.calls.mostRecent().args[0];
  }

  function httpFehler(status: number): HttpErrorResponse {
    return new HttpErrorResponse({ status, url: '/api/beispiel', statusText: 'Fehler' });
  }

  beforeEach(() => {
    online = true;
    spyOnProperty(navigator, 'onLine', 'get').and.callFake(() => online);
    snackBar = jasmine.createSpyObj('MatSnackBar', ['open']);
    logger = jasmine.createSpyObj('LoggingService', ['error']);

    TestBed.configureTestingModule({
      providers: [
        GlobalErrorHandler,
        { provide: MatSnackBar, useValue: snackBar },
        { provide: LoggingService, useValue: logger },
      ],
    });
    handler = TestBed.inject(GlobalErrorHandler);
  });

  it('zeigt bei einem Fehler im Code nie den rohen Text, sondern die allgemeine Meldung', () => {
    const fehler = new TypeError("Cannot read properties of undefined (reading 'flatMap')");

    handler.handleError(fehler);

    expect(gezeigt()).toBe(ALLGEMEINER_FEHLER_TEXT);
    expect(gezeigt()).not.toContain('flatMap');
  });

  it('gibt den rohen Fehler ins Log', () => {
    const fehler = new TypeError("Cannot read properties of undefined (reading 'flatMap')");

    handler.handleError(fehler);

    expect(logger.error).toHaveBeenCalledWith(jasmine.any(String), fehler);
  });

  it('deutet eine Zahl im Fehlertext nicht als HTTP-Status', () => {
    handler.handleError(new Error('Index 404 liegt ausserhalb der Liste'));

    expect(gezeigt()).toBe(ALLGEMEINER_FEHLER_TEXT);
  });

  it('zeigt auch bei einem Fehler ohne Text die allgemeine Meldung', () => {
    handler.handleError(new Error(''));

    expect(gezeigt()).toBe(ALLGEMEINER_FEHLER_TEXT);
  });

  it('zeigt bei Werten, die keine Antwort vom Server sind, die allgemeine Meldung', () => {
    const werte: unknown[] = [
      null,
      undefined,
      'roher Text',
      { status: 500 },
      Object.assign(new Error('Uncaught (in promise): x'), { rejection: {} }),
    ];
    for (const wert of werte) {
      snackBar.open.calls.reset();
      expect(() => handler.handleError(wert)).not.toThrow();
      expect(gezeigt()).withContext(String(wert)).toBe(ALLGEMEINER_FEHLER_TEXT);
    }
  });

  it('spricht bei abgelaufener Sitzung mit du an', () => {
    handler.handleError(httpFehler(401));

    expect(gezeigt()).toBe(SITZUNG_ABGELAUFEN_TEXT);
    expect(gezeigt()).toContain('Deine Sitzung');
  });

  it('ordnet die HTTP-Status 0, 403, 404 und 5xx ihren Meldungen zu', () => {
    const faelle: [number, string][] = [
      [0, NICHT_ERREICHBAR_TEXT],
      [403, KEINE_BERECHTIGUNG_TEXT],
      [404, NICHT_GEFUNDEN_TEXT],
      [500, SERVERFEHLER_TEXT],
      [503, SERVERFEHLER_TEXT],
      [422, ALLGEMEINER_FEHLER_TEXT],
    ];
    for (const [status, text] of faelle) {
      snackBar.open.calls.reset();
      handler.handleError(httpFehler(status));
      expect(gezeigt()).withContext(`Status ${status}`).toBe(text);
    }
  });

  it('nennt bei Status 0 den Dienst und duzt', () => {
    handler.handleError(httpFehler(0));

    expect(gezeigt()).toBe('Gut gesagt ist gerade nicht erreichbar. Prüf deine Verbindung und versuch es gleich noch mal.');
  });

  it('sagt bei 404 schlicht, dass es das nicht (mehr) gibt', () => {
    handler.handleError(httpFehler(404));

    expect(gezeigt()).toBe('Das gibt es hier nicht (mehr).');
  });

  it('zeigt den allgemeinen Fehler mit der Einladung, es noch mal zu versuchen', () => {
    handler.handleError(new Error('egal'));

    expect(gezeigt()).toBe('Da hat etwas nicht geklappt. Versuch es einfach noch mal.');
  });

  it('sagt bei 5xx, dass Gut gesagt gerade hakt', () => {
    handler.handleError(httpFehler(502));

    expect(gezeigt()).toBe('Gut gesagt hakt gerade. Versuch es in einer Minute noch mal.');
  });

  it('meldet ohne Netz die fehlende Verbindung mit „deine Verbindung“', () => {
    online = false;

    handler.handleError(new Error('egal'));

    expect(gezeigt()).toBe(OFFLINE_TEXT);
    expect(gezeigt()).toContain('deine Verbindung');
  });

  it('siezt in keiner Meldung', () => {
    const texte = [
      ALLGEMEINER_FEHLER_TEXT,
      SITZUNG_ABGELAUFEN_TEXT,
      KEINE_BERECHTIGUNG_TEXT,
      NICHT_GEFUNDEN_TEXT,
      NICHT_ERREICHBAR_TEXT,
      SERVERFEHLER_TEXT,
      OFFLINE_TEXT,
    ];
    for (const text of texte) {
      expect(text).withContext(text).not.toMatch(/\b(Sie|Ihre?|Ihnen|Ihren)\b/);
    }
  });
});
