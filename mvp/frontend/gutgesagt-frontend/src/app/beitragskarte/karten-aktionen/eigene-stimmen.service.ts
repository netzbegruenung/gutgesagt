import { DestroyRef, Injectable, inject } from '@angular/core';
import { Observable, Subject, of } from 'rxjs';
import { filter, map, take } from 'rxjs/operators';

import { AuthService } from '../../auth/auth.service';
import { VotingService } from '../../services/voting.service';

/** Die eigene Stimme an einem Beitrag; null = keine. */
export type EigeneStimme = 'like' | 'dislike' | null;

/** Eine Stimme, die die Person eben an einer Karte abgegeben oder zurückgenommen hat. */
export interface StimmAenderung {
  inhaltId: string;
  stimme: EigeneStimme;
}

/**
 * Die eigenen Stimmen der angemeldeten Person, eine Quelle für alle Karten (Befund 01.12.):
 * Suche und Beitragsseite liefern die Stimme mit (user_vote), „Frisch aus der Community“,
 * „Oft genutzt“, Varianten und Konter-Probe nicht. Dort zeigte die Karte keine Stimme, ein
 * zweiter Klick setzte dieselbe Stimme noch einmal und dankte erneut.
 *
 * - ``merken``: nach jeder gelungenen Stimme. Was hier steht, ist neuer als jede vorher
 *   geladene Liste; andere Karten desselben Beitrags folgen über ``aenderungen$``.
 * - ``laden``: für Karten ohne mitgelieferte Stimme. Alle Karten eines Durchlaufs gehen in
 *   eine Anfrage (POST /voting/votes/batch, nur lesend), nur angemeldet.
 *
 * Gilt für eine Kennung: Meldet sich auf dem Gerät eine andere Person an, beginnt der Stand
 * leer, sonst sähe sie die Stimmen der vorigen.
 */
@Injectable({ providedIn: 'root' })
export class EigeneStimmenService {
  private readonly auth = inject(AuthService);
  private readonly voting = inject(VotingService);

  private kennung: string | null = null;
  private stimmen = new Map<string, EigeneStimme>();
  /** Beiträge, deren Stimme schon angefragt ist; ihre Antwort kommt über ``geladen``. */
  private angefragt = new Set<string>();
  private offen = new Set<string>();
  private geplant = false;
  private beendet = false;
  private geladen = new Subject<Map<string, EigeneStimme | undefined>>();
  private aenderung = new Subject<StimmAenderung>();

  constructor() {
    // Endet die App im selben Durchlauf (in Tests), fragte die geplante Abfrage sonst einen abgebauten Injector
    inject(DestroyRef).onDestroy(() => (this.beendet = true));
  }

  /** Stimmen, die an einer Karte gesetzt oder zurückgenommen wurden. */
  readonly aenderungen$: Observable<StimmAenderung> = this.aenderung.asObservable();

  /** Die bekannte eigene Stimme; undefined = unbekannt (oder nicht angemeldet). */
  bekannt(inhaltId: string): EigeneStimme | undefined {
    if (!this.pruefeKennung()) {
      return undefined;
    }
    return this.stimmen.get(inhaltId);
  }

  /** Nach einer gelungenen Stimme an einer Karte. */
  merken(inhaltId: string, stimme: EigeneStimme): void {
    if (!this.pruefeKennung()) {
      return;
    }
    this.stimmen.set(inhaltId, stimme);
    this.aenderung.next({ inhaltId, stimme });
  }

  /**
   * Die eigene Stimme vom Server, gebündelt mit allen Karten desselben Durchlaufs.
   * undefined, wenn niemand angemeldet ist oder die Abfrage scheitert: Die Karte bleibt
   * dann, wie sie ist.
   */
  laden(inhaltId: string): Observable<EigeneStimme | undefined> {
    if (!this.pruefeKennung()) {
      return of(undefined);
    }
    if (this.stimmen.has(inhaltId)) {
      return of(this.stimmen.get(inhaltId));
    }
    const antwort = this.geladen.pipe(
      filter((stand) => stand.has(inhaltId)),
      take(1),
      map((stand) => stand.get(inhaltId)),
    );
    if (!this.angefragt.has(inhaltId)) {
      this.angefragt.add(inhaltId);
      this.offen.add(inhaltId);
      this.planen();
    }
    return antwort;
  }

  private planen(): void {
    if (this.geplant) {
      return;
    }
    this.geplant = true;
    // Nach dem laufenden Durchlauf: Alle Karten einer Liste melden sich, bevor gefragt wird.
    Promise.resolve().then(() => this.beendet || this.abfragen());
  }

  private abfragen(): void {
    this.geplant = false;
    const ids = [...this.offen];
    this.offen.clear();
    if (ids.length === 0) {
      return;
    }
    const kennung = this.kennung;
    const unbekannt = () => {
      // Unbekannt lassen; beim nächsten Laden derselben Karte wird neu gefragt. Die
      // wartenden Karten bekommen trotzdem eine Antwort, sonst blieben ihre Knöpfe gesperrt.
      const stand = new Map<string, EigeneStimme | undefined>();
      for (const id of ids) {
        this.angefragt.delete(id);
        stand.set(id, undefined);
      }
      this.geladen.next(stand);
    };
    this.voting.getUserVotesBatch(ids).subscribe({
      next: (antwort) => {
        this.pruefeKennung();
        if (kennung !== this.kennung) {
          // Inzwischen ist eine andere Person angemeldet: ihre Stimmen sind das nicht.
          unbekannt();
          return;
        }
        const stand = new Map<string, EigeneStimme | undefined>();
        for (const id of ids) {
          this.angefragt.delete(id);
          const wert = antwort?.[id];
          const stimme: EigeneStimme = wert === 'like' || wert === 'dislike' ? wert : null;
          // Eine Stimme, die während der Abfrage an einer Karte fiel, ist neuer.
          if (!this.stimmen.has(id)) {
            this.stimmen.set(id, stimme);
          }
          stand.set(id, this.stimmen.get(id));
        }
        this.geladen.next(stand);
      },
      error: unbekannt,
    });
  }

  /** Angemeldet? Wechselt die Kennung, beginnt der Stand leer. */
  private pruefeKennung(): boolean {
    const info = this.auth.getUserInfo();
    const kennung = info?.isAuthenticated ? info.userId ?? null : null;
    if (kennung !== this.kennung) {
      this.kennung = kennung;
      this.stimmen.clear();
      this.angefragt.clear();
      this.offen.clear();
    }
    return kennung !== null;
  }
}
