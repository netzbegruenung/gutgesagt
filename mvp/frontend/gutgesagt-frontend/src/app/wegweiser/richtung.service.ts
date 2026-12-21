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
 * Fortschritt hängt am Spielgefühl, nicht an Üben (Sebastian 17.12.2026): Er steht in der
 * Navigation, sobald die wirksame Stufe über „Aus“ liegt oder eine Neu-Frage offen ist
 * (`neu_fragen`, dort steht sie). Üben schaltet das nicht an: Sonst stünde eine Üben-Perle,
 * die niemand gewählt hat.
 */
export function fortschrittAusSpielgefuehl(stand: SpielgefuehlStand | null | undefined): boolean {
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
 * richtungAusBestand; geübte Häppchen für Üben), und
 * die Einträge der Navigation, die gerade erst dazugekommen sind (Neu-Punkt, bis sie offen waren).
 */
@Injectable({ providedIn: 'root' })
export class RichtungService {
  private readonly merker = inject(RICHTUNG_MERKER);
  private readonly geraet = inject(HaeppchenGeraet);
  private readonly spielgefuehl = toSignal(inject(SpielgefuehlService).stand$);
  /** Ob es den Wegweiser gibt (Schalter `start_einfach`); aus heißt: Navigation wie bisher. */
  readonly einfach = inject(FunktionenService).an(START_EINFACH);

  /**
   * Die Seite zeigt ihren eigenen „Fundstück ablegen“-Knopf (Satz im Listenmodus): Dann entfällt die
   * Pille „Ablegen“ in der Schrittreihe (21.12.2026), damit nicht zwei dasselbe sagen.
   */
  readonly ablegenKnopfDa = signal(false);

  private readonly stand = signal<RichtungStand>(standLesen(this.merker ? speicherLesen() : null));
  private readonly automatisch = signal<ReadonlySet<Richtung>>(new Set());
  /** „Meine“ ohne Mitschreiben: Es gibt Einträge, auf die die Datenschutzerklärung dort verweist (meineAusBestand). */
  private readonly meineAutomatisch = signal(false);
  private readonly _neu = signal<ReadonlySet<NavEintrag>>(new Set());

  /** Die gewählte Richtung; ohne Wahl Finden. */
  readonly jetzt = computed(() => this.stand().jetzt);

  /** Was an ist: gemerkt, gewählt, aus vorhandenen Daten oder schon geübt (nicht aus dem Spielgefühl). */
  readonly an = computed<ReadonlySet<Richtung>>(() => {
    const an = new Set<Richtung>([STANDARD_RICHTUNG, ...this.stand().an, ...this.automatisch()]);
    if (this.geraet.geuebt() > 0) {
      an.add('ueben');
    }
    return an;
  });

  /**
   * Die Einträge der Navigation, die zu sehen sind; null ohne Schalter (dann alle wie bisher).
   * Fortschritt kommt mit Üben und, unabhängig davon, mit dem Spielgefühl (fortschrittAusSpielgefuehl).
   */
  readonly nav = computed<ReadonlySet<NavEintrag> | null>(() => {
    if (!this.einfach()) {
      return null;
    }
    const nav = navEintraege(this.an());
    if (fortschrittAusSpielgefuehl(this.spielgefuehl())) {
      nav.add('fortschritt');
    }
    if (this.meineAutomatisch()) {
      nav.add('meine');
    }
    return nav;
  });

  /** Gerade erst dazugekommen: tragen den Neu-Punkt, bis ihre Seite offen war (nur Arbeitsspeicher). */
  readonly neu = this._neu.asReadonly();

  /**
   * Tipp auf eine Perle. Zurück kommt, was neu in die Navigation kam, und ob der Rundgang dieser
   * Richtung jetzt laufen soll (erster Tipp auf diese Perle in diesem Browser).
   */
  waehlen(r: Richtung): { neu: NavEintrag[]; rundgang: boolean } {
    const alt = this.stand();
    // Was schon zu sehen ist (etwa Fortschritt aus dem Spielgefühl), ist nicht neu
    const sichtbar = this.nav();
    const neu = neuInNav(this.an(), r).filter((e) => !sichtbar?.has(e));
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

  /**
   * „Meine“ steht auch ohne Mitschreiben, solange es dort etwas zu verwalten gibt: Merkliste,
   * Spickzettel, „Zuletzt von dir genutzt“ oder Blockierungen (Review #1088 Befund 6, Art. 12 DSGVO:
   * Die Datenschutzerklärung schickt zum Löschen und Aufheben dorthin). Reine Anzeige, ohne Neu-Punkt.
   */
  meineAutomatischSetzen(an: boolean): void {
    this.meineAutomatisch.set(an);
  }

  /** Die Seite des Eintrags war offen: Sein Neu-Punkt erlischt. */
  geoeffnet(e: NavEintrag): void {
    if (this._neu().has(e)) {
      this._neu.update((n) => new Set([...n].filter((x) => x !== e)));
    }
  }
}
