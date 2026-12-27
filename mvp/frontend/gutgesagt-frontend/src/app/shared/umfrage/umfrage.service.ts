import { DestroyRef, Injectable, computed, inject, signal } from '@angular/core';
import { NavigationEnd, Router } from '@angular/router';
import { filter } from 'rxjs/operators';

import { FunktionenService } from '../../services/funktionen.service';

/**
 * Fester Schlüssel im localStorage, Wert ist die Runde (JJJJ-MM-TT), ohne Angaben über die
 * Person. Er entsteht erst mit einem Klick (§ 25 TDDDG): „✕“ an der Zeile oder der Link zur
 * Umfrage, und nur, solange das Zeitfenster der Zeile läuft. Der Name mit „weggeklickt“ gehört zu den Merkern, die „Mein Konto wie neu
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
  // „?.“ in diesem Dienst: Ersatzdienste in Tests kennen die Methoden nicht, dann ist die Einladung aus
  private readonly funktionen = inject(FunktionenService);
  private readonly angabe = this.funktionen.umfrage?.() ?? signal(null);
  private readonly anmeldungen = this.funktionen.anmeldungen?.() ?? signal(0);
  /** Der Link zur Umfrage, nur als https-Adresse; sonst null. */
  readonly link = computed(() => {
    const link = this.angabe()?.link;
    return link && /^https:\/\//i.test(link) ? link : null;
  });
  /** Unter welcher Anmeldung die Zeile aufging; null: zu. */
  private readonly offenBei = signal<number | null>(null);
  /** Höchstens einmal je Seitenaufruf, nur im Arbeitsspeicher. */
  private gezeigt = false;
  readonly zeileSichtbar = computed(
    () => this.offenBei() === this.anmeldungen() && !!this.link() && this.angabe()?.zeile === true,
  );

  constructor() {
    const ende = inject(DestroyRef);
    // Die Zeile gehört zu dem Moment nach der Aufgabe: Beim Seitenwechsel geht sie, ohne zu speichern
    const wechsel = inject(Router)
      .events?.pipe(filter((ereignis) => ereignis instanceof NavigationEnd))
      .subscribe(() => this.offenBei.set(null));
    // In einem anderen Reiter weggeklickt: hier auch zu, nur gelesen
    const anderswo = (ereignis: StorageEvent) => {
      if (ereignis.key === UMFRAGE_SCHLUESSEL && ereignis.newValue) {
        this.gezeigt = true;
        this.offenBei.set(null);
      }
    };
    window.addEventListener('storage', anderswo);
    ende.onDestroy(() => {
      wechsel?.unsubscribe();
      window.removeEventListener('storage', anderswo);
    });
  }

  /** Nach einer erledigten Aufgabe („Ja, gepostet“): zeigt die Zeile, wenn sie dran ist; true, wenn jetzt. */
  aufgabeErledigt(): boolean {
    const angabe = this.angabe();
    if (this.gezeigt || !this.link() || !angabe?.zeile || !angabe.runde || gemerkteRunde() === angabe.runde) {
      return false;
    }
    this.gezeigt = true;
    this.offenBei.set(this.anmeldungen());
    return true;
  }

  /**
   * „✕“ oder Klick auf den Link: nimmt die Zeile weg und merkt die Runde, aber nur, solange
   * das Zeitfenster läuft; sonst wird nichts gespeichert. Die Zeile geht erst nach dem
   * Klick: Ein Link, der schon im Klick aus der Seite fällt, öffnet nichts.
   */
  weggeklickt(): void {
    this.gezeigt = true;
    const angabe = this.angabe();
    if (angabe?.zeile === true && angabe.runde) {
      try {
        localStorage.setItem(UMFRAGE_SCHLUESSEL, angabe.runde);
      } catch {
        // Ohne Speicher gilt das Wegklicken nur bis zum Neuladen.
      }
    }
    setTimeout(() => this.offenBei.set(null));
  }
}

function gemerkteRunde(): string | null {
  try {
    return localStorage.getItem(UMFRAGE_SCHLUESSEL);
  } catch {
    return null;
  }
}
