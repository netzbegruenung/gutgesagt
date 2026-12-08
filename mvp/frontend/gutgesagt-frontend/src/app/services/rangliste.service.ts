import { HttpClient } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { Observable } from 'rxjs';
import { map } from 'rxjs/operators';

import { environment } from '../../environments/environment';
import { stillerKontext } from '../shared/selbst-nachladen';

/** Ein Platz in der Rangliste: Ranglistenname oder, nur auf eigene Wahl, Anzeigename. */
export interface RanglistenPlatz {
  platz: number;
  name: string;
  punkte: number;
  /** Der eigene Eintrag */
  ich: boolean;
  /** Nur im Spielgefühl-Modell: erreichte Meilensteine des Servers (seit 28.11.2026 alle Arten). */
  abzeichen?: number | null;
}

export interface Rangliste {
  /** Die ersten zehn Plätze; gleiche Punkte teilen sich den Platz. */
  oben: RanglistenPlatz[];
  /** Der eigene Platz, wenn er nicht unter den ersten zehn steht. */
  eigener: RanglistenPlatz | null;
  teilnehmende: number;
}

/** GET /api/v1/rangliste (#793): nur für die angemeldete Person selbst. */
export interface RanglisteStand {
  /** false: Schalter aus (200 statt 404, Gateway-fail2ban); dann gibt es nichts zu zeigen. */
  aktiv?: boolean;
  gefragt: boolean;
  teilnehmen: boolean | null;
  mit_anzeigename: boolean;
  /** Art.-9-Einwilligung und „Punkte und Meilensteine“ gelten. */
  voraussetzungen: boolean;
  /** Erst mit dem ersten Ja vergeben. */
  ranglistenname: string | null;
  anzeigename: string | null;
  saison: { name: string; ende: string } | null;
  /** Nur für Teilnehmende mit laufender Saison. */
  eigene_punkte: number | null;
  /** null: nicht teilnehmend, keine laufende Saison oder unter min_teilnehmende. */
  rangliste: Rangliste | null;
  /** Vergangene Saisons nur als Summe der eigenen Punkte. */
  vergangene: { name: string; punkte: number }[];
  min_teilnehmende: number;
  aktueller_wortlaut: { kennung: string; text: string };
  /**
   * Spielgefühl-Modell (Schalter `spielgefuehl_buehne`): Teilnahme und Name wählt die Person
   * im Spielgefühl (app-spielgefuehl), hier steht nur die Liste.
   */
  buehne?: boolean;
  /**
   * Schalter `rangliste_fortschritt`: unter `min_teilnehmende` für alle Angemeldeten, auch wer
   * nicht mitspielt. `teilnehmende` erst ab `ab` (6), sonst null; nie Namen. Fehlt oder null:
   * Schalter aus, keine Saison oder ab zehn.
   */
  fortschritt?: RanglisteFortschritt | null;
}

/** Wie weit es bis zur Rangliste ist (Jura 08.12.2026: nur die Anzahl, ab sechs). */
export interface RanglisteFortschritt {
  teilnehmende: number | null;
  ab: number;
}

/**
 * Rangliste je Saison mit eigener Einwilligung (#793, Schalter „rangliste“). Ohne
 * wirksamen Schalter antwortet der Server beim Lesen mit 200 und `aktiv: false` (nie 404:
 * „Meine Beiträge“ lädt selbst nach, Gateway-fail2ban). Kein teilbarer Link, kein Export.
 */
@Injectable({ providedIn: 'root' })
export class RanglisteService {
  private readonly http = inject(HttpClient);
  private readonly baseUrl = `${environment.baseUrl}/api/v1/rangliste`;

  /**
   * Der eigene Stand; null bei ausgeschaltetem Schalter (`aktiv: false`).
   * ``still``: Nachladen im Hintergrund, ohne Umleitung zur Anmeldung bei 401.
   */
  laden(still = false): Observable<RanglisteStand | null> {
    return this.http
      .get<RanglisteStand>(this.baseUrl, { context: still ? stillerKontext() : undefined })
      .pipe(map((stand) => (stand?.aktiv === false ? null : stand)));
  }

  /** Ja oder Nein, mit der Kennung des gezeigten Wortlauts; jederzeit änderbar. */
  antworten(teilnehmen: boolean, mitAnzeigename: boolean, wortlaut: string): Observable<unknown> {
    return this.http.put(`${this.baseUrl}/einwilligung`, {
      teilnehmen,
      mit_anzeigename: mitAnzeigename,
      wortlaut,
    });
  }
}
