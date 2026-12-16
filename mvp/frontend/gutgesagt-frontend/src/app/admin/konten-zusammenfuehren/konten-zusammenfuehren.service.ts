import { Injectable, inject } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { Observable } from 'rxjs';
import { environment } from '../../../environments/environment';

export interface ZusammenfuehrenKonto {
  kennung: string;
  email: string | null;
  aktiv: boolean;
  identity_provider: string[];
  anzeigename: string | null;
}

/** Antwort von Probelauf und Lauf (api/v1/konten_zusammenfuehren.py). */
export interface Zusammenfuehrung {
  ausgefuehrt: boolean;
  ziel: ZusammenfuehrenKonto;
  quelle: ZusammenfuehrenKonto;
  /** "tabelle.spalte" -> Zeilen der Quelle */
  zeilen: Record<string, number>;
  /** "tabelle.spalte" -> Zeilen der Quelle, die mit einer des Ziels zusammenstoßen */
  kollisionen: Record<string, number>;
  saetze_bleiben: number;
  beitraege: number;
  hindernisse: string[];
  hinweise: string[];
  verknuepfungen_umziehen: string[];
  quelle_stillgelegt: boolean;
}

/** Konten zusammenführen, nur für Admins. Adressen nur im Körper, nie in der Adresse. */
@Injectable({ providedIn: 'root' })
export class KontenZusammenfuehrenService {
  private readonly http = inject(HttpClient);
  private readonly url = `${environment.baseUrl}/api/v1/moderation/konten-zusammenfuehren`;

  probelauf(ziel: string, quelle: string): Observable<Zusammenfuehrung> {
    return this.http.post<Zusammenfuehrung>(`${this.url}/probelauf`, { ziel, quelle });
  }

  /** Mit den Kennungen aus dem Probelauf: ausgeführt wird genau, was er zeigte. */
  ausfuehren(zielKennung: string, quelleKennung: string): Observable<Zusammenfuehrung> {
    return this.http.post<Zusammenfuehrung>(this.url, { ziel: zielKennung, quelle: quelleKennung, bestaetigt: true });
  }
}
