import { HttpClient } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { Observable } from 'rxjs';
import { environment } from '../../environments/environment';

export type TextArt = 'beitrag' | 'aussage' | 'herkunft' | 'satz' | 'uebung' | 'einwurf' | 'einreichung';

export interface TextSchluessel {
  art: TextArt;
  id: string;
}

/** Ein eigener Text (Glossar „Eigene Texte“), wie api/v1/eigene_inhalte.py ihn liefert. */
export interface EigenerText extends TextSchluessel {
  typ: string;
  titel: string;
  felder: { name: string; text: string }[];
  angelegt_am: string | null;
  zustand: 'sichtbar' | 'gesperrt' | 'geloescht';
  hinweis: string | null;
  bild_url: string | null;
  waehlbar: boolean;
  /** Nur beim Löschauftrag: ab der neuen Einwilligung angelegt, bleibt an der Person. */
  bleibt_ohnehin: boolean;
}

export interface EigeneTexte {
  stand: string;
  eintraege: EigenerText[];
}

export type Anlass = 'widerruf' | 'konto';

export interface TexteLoeschen {
  anlass: Anlass;
  stand: string;
  fassung: string;
  auswahl: TextSchluessel[];
  rest_bestaetigt: boolean;
}

export interface TexteGeloescht {
  geloescht: number;
  fehlgeschlagen: TextSchluessel[];
  bestaetigt: boolean;
}

@Injectable({ providedIn: 'root' })
export class EigeneTexteService {
  private readonly http = inject(HttpClient);
  private readonly url = `${environment.baseUrl}/api/v1/konto/inhalte`;

  liste(): Observable<EigeneTexte> {
    return this.http.get<EigeneTexte>(this.url, { withCredentials: true });
  }

  loeschen(anfrage: TexteLoeschen): Observable<TexteGeloescht> {
    return this.http.post<TexteGeloescht>(`${this.url}/loeschen`, anfrage, { withCredentials: true });
  }
}
