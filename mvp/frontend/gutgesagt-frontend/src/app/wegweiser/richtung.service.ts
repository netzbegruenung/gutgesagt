import { Injectable, computed, inject, signal } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';

import { RICHTUNG_MERKER } from '../shared/geraetespeicher-schalter';
import { FunktionenService } from '../services/funktionen.service';
import { HaeppchenGeraet } from '../haeppchen/haeppchen-geraet';
import { SpielgefuehlService, SpielgefuehlStand } from '../services/spielgefuehl.service';
import { START_EINFACH } from '../start-einfach/weg.service';
import { NavEintrag, Richtung, RichtungStand, STANDARD_RICHTUNG, navEintraege, neuInNav, standLesen } from './richtung';

/** Fester Schlüssel im Browser; geschrieben erst beim Tipp auf eine Perle. */
export const RICHTUNG_SCHLUESSEL = 'gutgesagt-richtung';

function speicherLesen(): string | null {
  try {
    return localStorage.getItem(RICHTUNG_SCHLUESSEL);
  } catch {
    return null;
  }
}

function speicherSchreiben(stand: RichtungStand): void {
  try {
    localStorage.setItem(RICHTUNG_SCHLUESSEL, JSON.stringify(stand));
  } catch {
    // Ohne Speicher gilt die Wahl bis zum Neuladen; mehr passiert nicht.
  }
}

/**
 * Üben ist aus dem Spielgefühl schon an: eine wirksame Stufe über „Aus“ oder eine offene Neu-Frage
 * (`neu_fragen`). Dann steht „Fortschritt“ in der Navigation, und dort steht die Neu-Frage.
 */
export function uebenAusSpielgefuehl(stand: SpielgefuehlStand | null | undefined): boolean {
  return !!stand && (stand.neu_fragen === true || (stand.stufe !== null && stand.stufe !== 'aus'));
}

/**
 * Die Richtung dieses Browsers (GLOSSARY.md „Richtung“, Entwurf Wegweiser 17.12.2026): welche
 * Perle gewählt ist, welche schon einmal gewählt waren und welcher Rundgang schon lief. Nur mit
 * dem Schalter `start_einfach`; geschrieben wird erst beim Tipp auf eine Perle, nur mit dem
 * Not-Aus RICHTUNG_MERKER an, ohne Kennung und ohne Zeitpunkt; nichts geht an den Server.
 *
 * Dazu nur im Arbeitsspeicher: Richtungen, die aus vorhandenen Daten schon an sind
 * (`automatisch`: eigene Beiträge oder Fundstücke für Mitschreiben, gesetzt beim App-Start von
 * richtungAusBestand; geübte Häppchen und ein Spielgefühl über „Aus“ oder mit Neu-Frage für Üben), und
 * die Einträge der Navigation, die gerade erst dazugekommen sind (Neu-Punkt, bis sie offen waren).
 */
@Injectable({ providedIn: 'root' })
export class RichtungService {
  private readonly merker = inject(RICHTUNG_MERKER);
  private readonly geraet = inject(HaeppchenGeraet);
  private readonly spielgefuehl = toSignal(inject(SpielgefuehlService).stand$);
  /** Ob es den Wegweiser gibt (Schalter `start_einfach`); aus heißt: Navigation wie bisher. */
  readonly einfach = inject(FunktionenService).an(START_EINFACH);

  private readonly stand = signal<RichtungStand>(standLesen(this.merker ? speicherLesen() : null));
  private readonly automatisch = signal<ReadonlySet<Richtung>>(new Set());
  private readonly _neu = signal<ReadonlySet<NavEintrag>>(new Set());

  /** Die gewählte Richtung; ohne Wahl Finden. */
  readonly jetzt = computed(() => this.stand().jetzt);

  /** Was an ist: gemerkt, gewählt, aus vorhandenen Daten oder schon geübt. */
  readonly an = computed<ReadonlySet<Richtung>>(() => {
    const an = new Set<Richtung>([STANDARD_RICHTUNG, ...this.stand().an, ...this.automatisch()]);
    if (this.geraet.geuebt() > 0 || uebenAusSpielgefuehl(this.spielgefuehl())) {
      an.add('ueben');
    }
    return an;
  });

  /** Die Einträge der Navigation, die zu sehen sind; null ohne Schalter (dann alle wie bisher). */
  readonly nav = computed<ReadonlySet<NavEintrag> | null>(() => (this.einfach() ? navEintraege(this.an()) : null));

  /** Gerade erst dazugekommen: tragen den Neu-Punkt, bis ihre Seite offen war (nur Arbeitsspeicher). */
  readonly neu = this._neu.asReadonly();

  /**
   * Tipp auf eine Perle. Zurück kommt, was neu in die Navigation kam, und ob der Rundgang dieser
   * Richtung jetzt laufen soll (erster Tipp auf diese Perle in diesem Browser).
   */
  waehlen(r: Richtung): { neu: NavEintrag[]; rundgang: boolean } {
    const alt = this.stand();
    const neu = neuInNav(this.an(), r);
    const rundgang = !alt.gezeigt.includes(r);
    const stand: RichtungStand = {
      jetzt: r,
      an: alt.an.includes(r) ? alt.an : [...alt.an, r],
      gezeigt: rundgang ? [...alt.gezeigt, r] : alt.gezeigt,
    };
    this.stand.set(stand);
    if (neu.length) {
      this._neu.update((n) => new Set([...n, ...neu]));
    }
    if (this.merker) {
      speicherSchreiben(stand);
    }
    return { neu, rundgang };
  }

  /**
   * Aus vorhandenen Daten an (Bestandsnutzer) oder wieder aus (anderes Konto), ohne Neu-Punkt und
   * ohne Vermerk im Browser: Das ändert nur die Anzeige, `gutgesagt-richtung` bleibt unberührt.
   */
  automatischSetzen(r: Richtung, an: boolean): void {
    if (this.automatisch().has(r) !== an) {
      this.automatisch.update((a) => (an ? new Set([...a, r]) : new Set([...a].filter((x) => x !== r))));
    }
  }

  /** Die Seite des Eintrags war offen: Sein Neu-Punkt erlischt. */
  geoeffnet(e: NavEintrag): void {
    if (this._neu().has(e)) {
      this._neu.update((n) => new Set([...n].filter((x) => x !== e)));
    }
  }
}
