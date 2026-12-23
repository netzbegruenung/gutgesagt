import { HttpClient } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { Observable } from 'rxjs';
import { environment } from '../../environments/environment';

/** Anker der Karte auf den Datenschutz-Einstellungen, auch für das Profilmenü. */
export const KONTO_LOESCHEN_ANKER = 'konto-loeschen';

/** Stand des Löschantrags (GET/POST /api/v1/konto/loeschantrag, Glossar „Löschantrag“). */
export interface LoeschantragStand {
  beantragt: boolean;
  beantragt_am: string | null;
  frist: string | null;
}

/** Konto löschen in der App: beantragen und den Stand lesen. */
@Injectable({ providedIn: 'root' })
export class KontoLoeschenService {
  private readonly http = inject(HttpClient);
  private readonly url = `${environment.baseUrl}/api/v1/konto/loeschantrag`;

  stand(): Observable<LoeschantragStand> {
    return this.http.get<LoeschantragStand>(this.url, { withCredentials: true });
  }

  /**
   * Nur nach der Rückfrage: ohne `bestaetigt` lehnt der Dienst ab. `ohneAuswahl`: Die Person hat
   * „Was soll ganz weg?“ übersprungen, das Team sieht ihre Texte durch.
   */
  beantragen(ohneAuswahl = false): Observable<LoeschantragStand> {
    const body = ohneAuswahl ? { bestaetigt: true, ohne_auswahl: true } : { bestaetigt: true };
    return this.http.post<LoeschantragStand>(this.url, body, { withCredentials: true });
  }
}
