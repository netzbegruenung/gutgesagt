import { Injectable, inject } from '@angular/core';
import { Router } from '@angular/router';
import { Observable, of } from 'rxjs';
import { catchError, map, switchMap, tap } from 'rxjs/operators';

import { BeitragsTyp, EinwurfService } from '../services/einwurf.service';
import { LoggingService } from '../services/logging.service';
import { MeilensteinHinweisService } from '../meine-beitraege/meilenstein-hinweis.service';
import { FangkorbTab } from '../fangkorb/fangkorb-filter';
import { trackingParameterEntfernen } from '../shared/url-bereinigen';
import { KartenDaten, ausEinwurf, istSichtbar } from '../beitragskarte/karten-daten';
import { bildAdresse, typVorschlag } from '../beitragsformular/reiter/typ-vorschlag';
import type { FormularTyp } from '../shared/formular-adresse';

/**
 * Query-Parameter, mit dem die Destillier-Ansicht direkt in einem Schritt oeffnet.
 * Heute nur ``typwahl``: Der Fangkorb schickt von "Ausformulieren" dorthin.
 */
export const SCHRITT_PARAM = 'schritt';

/** Query-Parameter, der den Tab fuer den Ruecksprung in den Fangkorb traegt. */
export const TAB_PARAM = 'tab';

/**
 * Query-Parameter der Serie: ``ausformulieren`` heisst, "Naechster Einwurf" bleibt beim
 * Ausformulieren (Entscheidung 13.11.2026). Ohne ihn geht es zum naechsten zum Destillieren.
 */
export const REIHE_PARAM = 'reihe';

/** Was aus dem Einwurf ins Beitragsformular uebernommen wird. Alles bleibt aenderbar. */
export interface Vorbefuellung {
  einwurfId: string;
  /** Der eigene Satz - er wird der Titel. */
  titel: string;
  /**
   * Der gewaehlte Satz, wenn es ihn noch gibt; sonst null, dann gilt wie bei ``titel`` der
   * eigene. Die Formulare nehmen ihn fuer die Verknuepfung, damit sie nicht auf einen
   * geloeschten Satz zeigt (422).
   */
  satzId?: string | null;
  /** Der Link des Einwurfs, ohne Tracking-Parameter - er wird die Herkunft. */
  url: string | null;
  /** Der Einwurf als Kopf ueber dem Formular: Fund-Karte, Link, der Satz. */
  kopf?: KartenDaten;
  /**
   * Die beim Einwerfen gewaehlten Themen (Schluessel): die Vorauswahl fuer eine neue
   * Aussage (ThemenWahl.vorschlagen). Leer oder fehlend ohne.
   */
  themen?: string[];
  /** Ist der Fund ein Bild (abgelegt oder als Link), dessen Adresse, fuer das Bild-Formular. */
  bildUrl?: string;
  /** Welchen Formular-Reiter die Regel vorwaehlt (typVorschlag), fuer den Satz an den Reitern. */
  typVorschlag?: FormularTyp;
  /** Ein sichtbarer Beitrag, mit dem der Einwurf schon verknuepft ist, fuer den Hinweis an den Reitern. */
  verknuepft?: { contentId: string; contentType: string | null };
}

/**
 * Die Naht zwischen Destillier-Ansicht und Beitragsformular.
 *
 * In der Adresse steht nur die ID des Einwurfs (?einwurf=...). Satz und Link
 * holt das Formular vom Server, damit ein PWA-Neustart nichts verliert und kein
 * Freitext in der Adresse landet. Nach dem Speichern wird der Einwurf mit dem
 * Beitrag verknuepft; den naechsten waehlt man auf der Ergebnisseite.
 */
@Injectable({ providedIn: 'root' })
export class DestillierUebergabeService {
  private meilensteinHinweis = inject(MeilensteinHinweisService);

  constructor(
    private einwurfService: EinwurfService,
    private router: Router,
    private logger: LoggingService,
  ) {}

  /**
   * Erst wenn geaenderte Themen des Einwurfs gespeichert sind (Destillier-Ansicht, gleich
   * danach „Formular öffnen“), sonst kaeme die alte Vorauswahl.
   */
  vorbefuellungLaden(einwurfId: string, satzId: string | null = null): Observable<Vorbefuellung> {
    return this.einwurfService.themenGespeichert(einwurfId).pipe(
      switchMap(() => this.einwurfService.einwurfLaden(einwurfId)),
      map((einwurf) => {
        const karte = ausEinwurf(einwurf);
        // Der gewaehlte Satz, auch ein fremder (Entscheidung 28.11.2026); gibt es ihn
        // nicht mehr, der eigene wie bisher.
        const gewaehlt = satzId ? einwurf.drafts?.find((satz) => satz.id === satzId) : undefined;
        const titel = gewaehlt?.sentence ?? einwurf.own_draft ?? '';
        const bildUrl = bildAdresse(einwurf);
        const beitrag = einwurf.links?.find(istSichtbar);
        return {
          einwurfId: einwurf.id,
          titel,
          satzId: gewaehlt?.id ?? null,
          url: einwurf.url ? trackingParameterEntfernen(einwurf.url) : null,
          themen: (einwurf.themen ?? []).map((t) => t.schluessel),
          typVorschlag: typVorschlag(einwurf),
          ...(bildUrl ? { bildUrl } : {}),
          ...(beitrag ? { verknuepft: { contentId: beitrag.content_id, contentType: beitrag.content_type } } : {}),
          kopf: karte.einwurfAngaben ? { ...karte, einwurfAngaben: { ...karte.einwurfAngaben, kopfSatz: titel || undefined } } : karte,
        };
      }),
    );
  }

  /**
   * Den Einwurf mit einem Beitrag verknuepfen, ohne weiterzuspringen: einem eben
   * gespeicherten oder, bei einer Dublette, dem vorhandenen. Damit ist er ausformuliert.
   *
   * Liefert, ob das Verknuepfen geklappt hat; ein Fehler bricht nichts ab, der
   * Beitrag ist ja da. Den naechsten Einwurf waehlt der Aufrufer. ``satzId`` ist der
   * ausformulierte Satz, auch ein fremder zum selben Einwurf; ohne ihn nimmt der Server
   * den eigenen.
   */
  mitBeitragVerknuepfen(
    einwurfId: string,
    contentId: string,
    typ: BeitragsTyp,
    satzId: string | null = null,
  ): Observable<boolean> {
    return this.einwurfService.updateStatus(einwurfId, 'processed', contentId, typ, satzId).pipe(
      map(() => true),
      // Ein fremder Einwurf kann „Erster fremder Einwurf ausformuliert“ bringen (#351).
      tap(() => this.meilensteinHinweis.pruefen()),
      catchError((error) => {
        this.logger.error('Einwurf konnte nicht mit dem Beitrag verknuepft werden', error);
        return of(false);
      }),
    );
  }

  /**
   * Den naechsten offenen Einwurf oeffnen; ``nach`` wird dabei uebersprungen.
   *
   * ``tab`` sagt, wo der Fangkorb aufgehen soll, falls keiner mehr offen ist -
   * der Tab, in dem das Ergebnis der gerade beendeten Handlung liegt. Er wird
   * durchgereicht statt geraten: Nur die Handlung selbst weiss, was sie bewirkt
   * hat. Ausformuliertes liegt in keinem Tab; nach dem Ausformulieren ist es die
   * Arbeitsliste, aus der der Einwurf kam: "ausformulieren".
   */
  zumNaechsten(nach: string, tab: FangkorbTab): void {
    this.router.navigate(['/destillieren'], { queryParams: { nach, [TAB_PARAM]: tab } });
  }

  /**
   * Die Serie beim Ausformulieren: der naechste Einwurf, der ausformuliert werden kann,
   * gleich in der Typwahl; ``nach`` wird uebersprungen. Ist keiner mehr da, sagt die
   * Destillier-Ansicht "Hier wartet gerade nichts" und zeigt auf das Destillieren.
   */
  zumNaechstenAusformulieren(nach: string): void {
    this.router.navigate(['/destillieren'], { queryParams: { nach, [REIHE_PARAM]: 'ausformulieren' } });
  }
}
