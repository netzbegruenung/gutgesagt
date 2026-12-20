import { Injectable, signal } from '@angular/core';

/** Wie lange der Ring am Ziel-Knopf höchstens steht, wenn niemand scrollt oder tippt. */
export const RING_DAUER_MS = 8000;

/**
 * Merker pro App-Start: Der Ring am Ziel-Knopf der Startseite ist eine Einladung, kein Dauerzustand.
 * Hat er einmal gestanden (8 s, erstes Scrollen oder Tippen), kommt er bis zum nächsten App-Start nicht wieder.
 */
@Injectable({ providedIn: 'root' })
export class RingMerker {
  readonly vorbei = signal(false);

  beenden(): void {
    this.vorbei.set(true);
  }
}
