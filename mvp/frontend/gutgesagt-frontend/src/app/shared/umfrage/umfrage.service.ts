import { Injectable, computed, inject, signal } from '@angular/core';

import { FunktionenService } from '../../services/funktionen.service';

/**
 * Fester Schlüssel im localStorage, Wert ist die Runde (JJJJ-MM-TT), ohne Angaben über die
 * Person. Er entsteht erst mit einem Klick (§ 25 TDDDG): „✕“ an der Zeile oder der Link zur
 * Umfrage. Der Name mit „weggeklickt“ gehört zu den Merkern, die „Mein Konto wie neu
 * ansehen“ löscht.
 */
export const UMFRAGE_SCHLUESSEL = 'gutgesagt-umfrage-weggeklickt';

/** Die Frage der schmalen Zeile. */
export const UMFRAGE_FRAGE = 'Wie läuft Gut gesagt für dich?';

/**
 * Die Einladung zur Nutzerumfrage (Glossar „Umfrage-Einladung“). Ohne Link vom Server ist
 * alles aus. Der Link wird unverändert benutzt: keine Kennung, kein Team, keine Rolle.
 */
@Injectable({ providedIn: 'root' })
export class UmfrageService {
  // „?.“: Ersatzdienste in Tests kennen umfrage() nicht, dann ist die Einladung aus
  private readonly angabe = inject(FunktionenService).umfrage?.() ?? signal(null);
  /** Der Link zur Umfrage, nur als https-Adresse; sonst null. */
  readonly link = computed(() => {
    const link = this.angabe()?.link;
    return link && /^https:\/\//i.test(link) ? link : null;
  });
  private readonly offen = signal(false);
  /** Höchstens einmal je Seitenaufruf, nur im Arbeitsspeicher. */
  private gezeigt = false;
  readonly zeileSichtbar = computed(() => this.offen() && !!this.link() && this.angabe()?.zeile === true);

  /** Nach einer erledigten Aufgabe („Ja, gepostet“): zeigt die Zeile, wenn sie dran ist. */
  aufgabeErledigt(): void {
    const angabe = this.angabe();
    if (this.gezeigt || !this.link() || !angabe?.zeile || !angabe.runde || gemerkteRunde() === angabe.runde) {
      return;
    }
    this.gezeigt = true;
    this.offen.set(true);
  }

  /**
   * „✕“ oder Klick auf den Link: merkt die Runde und nimmt die Zeile weg. Ohne Runde wird
   * nichts gespeichert. Die Zeile geht erst nach dem Klick: Ein Link, der schon im
   * Klick aus der Seite fällt, öffnet nichts.
   */
  weggeklickt(): void {
    this.gezeigt = true;
    const runde = this.angabe()?.runde;
    if (runde) {
      try {
        localStorage.setItem(UMFRAGE_SCHLUESSEL, runde);
      } catch {
        // Ohne Speicher gilt das Wegklicken nur bis zum Neuladen.
      }
    }
    setTimeout(() => this.offen.set(false));
  }
}

function gemerkteRunde(): string | null {
  try {
    return localStorage.getItem(UMFRAGE_SCHLUESSEL);
  } catch {
    return null;
  }
}
