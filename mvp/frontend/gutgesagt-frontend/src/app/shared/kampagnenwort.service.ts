import { DOCUMENT } from '@angular/common';
import { HttpClient } from '@angular/common/http';
import { DestroyRef, Injectable, inject } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { NavigationEnd, Router } from '@angular/router';
import { filter, take } from 'rxjs/operators';
import { environment } from '../../environments/environment';
import { FunktionenService } from '../services/funktionen.service';
import { stillerKontext } from './selbst-nachladen';

/** Name des Adresszusatzes: gutgesagt.de/?k=sticker (GLOSSARY.md „Kampagnenwort“). */
export const KAMPAGNENWORT_PARAM = 'k';

/**
 * Die ersten Schritte nach einer Ankunft (GLOSSARY.md „Erster Weg“), wie der Server sie kennt
 * (services/erster_weg_service.py SCHRITTE): eine Perle des Wegweisers, gesucht, kopiert oder
 * gepostet.
 */
export type ErsterSchritt = 'perle_finden' | 'perle_ueben' | 'perle_mitschreiben' | 'gesucht' | 'kopiert' | 'gepostet';

/** Was als Kampagnenwort gilt; alles andere wird ignoriert, nicht gemeldet. */
const WORT_MUSTER = /^[a-z0-9-]{1,20}$/;

/** Das Kampagnenwort aus einem Adresszusatz („?k=BDK“ → „bdk“), sonst null. */
export function kampagnenwortAus(suche: string | null | undefined): string | null {
  let wert: string | null;
  try {
    wert = new URLSearchParams(suche ?? '').get(KAMPAGNENWORT_PARAM);
  } catch {
    return null;
  }
  const wort = wert?.trim().toLowerCase() ?? '';
  return WORT_MUSTER.test(wort) ? wort : null;
}

/**
 * Die Adresse ohne den Parameter `k`, sonst null, wenn keiner drin ist. Andere Parameter und
 * der Anker bleiben, wie sie sind.
 */
export function ohneKampagnenwort(url: string): string | null {
  const anker = url.indexOf('#');
  const vorAnker = anker < 0 ? url : url.slice(0, anker);
  const nachAnker = anker < 0 ? '' : url.slice(anker);
  const frage = vorAnker.indexOf('?');
  if (frage < 0) return null;
  const params = new URLSearchParams(vorAnker.slice(frage + 1));
  if (!params.has(KAMPAGNENWORT_PARAM)) return null;
  params.delete(KAMPAGNENWORT_PARAM);
  const rest = params.toString();
  return vorAnker.slice(0, frage) + (rest ? `?${rest}` : '') + nachAnker;
}

/**
 * Das Kampagnenwort, mit dem die App geöffnet wurde (?k=sticker, ?k=bdk, ?k=g1 …). Gelesen
 * einmal beim Start aus der Adresse und nur im Arbeitsspeicher gehalten: kein Speicher im
 * Browser, kein Cookie. Vier Funktionen hängen daran, je hinter ihrem Schalter (Standard aus,
 * vorläufige Jura-Einschätzung 26.11.2026):
 *
 * - Begrüßung nach dem Wort (`k_begruessung`, RundgangService): nur Anzeige.
 * - Gruß zur Sticker-Aktion (`k_gruss`, KGrussComponent): nur Anzeige, einmal je Seite.
 * - Ankunft melden (`k_ankuenfte`): einmal je geöffneter Seite `POST /api/v1/ankunft` mit dem
 *   Wort im Body, ohne Kennung; der Server zählt nur Wörter seiner Positivliste je Tag.
 * - Ersten Weg melden (`k_erster_weg`, 19.12.2026): einmal je geöffneter Seite der erste Schritt
 *   danach, `POST /api/v1/erster-weg` mit Wort und Schritt im Body, ohne Kennung.
 */
@Injectable({ providedIn: 'root' })
export class KampagnenwortService {
  private readonly http = inject(HttpClient, { optional: true });
  private readonly funktionen = inject(FunktionenService);
  private readonly router = inject(Router, { optional: true });
  /** Das Wort aus der Adresse beim Start, klein geschrieben; null ohne ?k=. */
  readonly wort: string | null = kampagnenwortAus(inject(DOCUMENT).location?.search);
  private gemeldet = false;
  /** Der erste Schritt dieser Seite ist vorbei (gemeldet oder nicht); nur im Arbeitsspeicher. */
  private ersterSchrittVorbei = false;
  /**
   * Der Gruß zur Aktion (`k_gruss`, search-view/k-gruss.component.ts) stand schon da und ist
   * geschlossen oder die Startseite verlassen: einmal je geöffneter Seite, nur hier im
   * Arbeitsspeicher, nie im Browser-Speicher.
   */
  grussVorbei = false;

  /**
   * Einmal je geöffneter Seite: die Ankunft melden, wenn ein Wort da ist und der Server den
   * Schalter als an meldet. Bei unbekanntem Stand (Server kennt den Schalter nicht, etwa ein
   * neues Frontend vor dem neuen Suchdienst, oder /funktionen scheitert) wird nicht gefragt:
   * sonst drohten 401/404 (docs/ARCHITECTURE.md „Automatically requested endpoints“). Eine
   * verpasste Ankunft ist der kleinere Preis. Fehler bleiben still: Für die Person ändert sich
   * dadurch nichts.
   */
  /**
   * Nimmt `?k=` nach dem ersten Laden aus der Adresse, ohne neuen Verlaufseintrag (Review #955):
   * Sonst nähme eine Anmeldung das Wort im Rückkehrziel mit zum Server und zählte nach der
   * Rückkehr ein zweites Mal, ebenso Neuladen oder eine aus der Adresszeile geteilte Adresse.
   * Das Wort selbst bleibt für diese Seite im Arbeitsspeicher (`wort`).
   */
  ausAdresseNehmen(destroyRef: DestroyRef): void {
    const router = this.router;
    if (!this.wort || !router) return;
    router.events
      .pipe(
        filter((e): e is NavigationEnd => e instanceof NavigationEnd),
        take(1),
        takeUntilDestroyed(destroyRef),
      )
      .subscribe(() => {
        const ohne = ohneKampagnenwort(router.url);
        if (ohne !== null) void router.navigateByUrl(ohne, { replaceUrl: true }).catch(() => false);
      });
  }

  ankunftMelden(): void {
    const wort = this.wort;
    if (!wort || this.gemeldet || !this.http) return;
    this.gemeldet = true;
    this.funktionen.stand$('k_ankuenfte').subscribe((an) => {
      if (an !== true) return;
      this.http!
        .post(`${environment.baseUrl}/api/v1/ankunft`, { k: wort }, { context: stillerKontext() })
        .subscribe({ error: () => undefined });
    });
  }

  /**
   * Den ersten Schritt dieser Seite melden (GLOSSARY.md „Erster Weg“): nur mit Kampagnenwort, nur
   * der erste Aufruf je geöffneter Seite, und nur, wenn der Server `k_erster_weg` als an meldet.
   * Jeder spätere Schritt ändert nichts, auch wenn der erste nicht gemeldet wurde (Schalter aus,
   * unbekannter Stand): Ein späterer Schritt ist kein erster. Fehler bleiben still. Ob auch
   * `k_ankuenfte` wirkt, prüft der Server (api/v1/erster_weg.py).
   */
  ersterSchritt(schritt: ErsterSchritt): void {
    const wort = this.wort;
    if (!wort || this.ersterSchrittVorbei || !this.http) return;
    this.ersterSchrittVorbei = true;
    this.funktionen.stand$('k_erster_weg').subscribe((an) => {
      if (an !== true) return;
      this.http!
        .post(`${environment.baseUrl}/api/v1/erster-weg`, { k: wort, schritt }, { context: stillerKontext() })
        .subscribe({ error: () => undefined });
    });
  }
}
