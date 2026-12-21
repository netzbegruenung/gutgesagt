import { Clipboard } from '@angular/cdk/clipboard';
import { Injectable, InjectionToken, inject } from '@angular/core';
import { MatSnackBar } from '@angular/material/snack-bar';
import { nutzerMeldung } from '../shared/buehne/nutzer-meldung';
import { BuehneService } from '../shared/buehne/buehne.service';

import { ROUTES } from './constants/app.constants';

/** Rueckmeldung, wenn statt des Teilen-Menues der Link in der Zwischenablage liegt. */
export const TEILEN_LINK_KOPIERT = 'Link kopiert – füg ihn ein, wo du teilen willst.';
/** Scheitert auch das Kopieren, steht der Link zum Abschreiben oder Markieren in der Meldung. */
export function teilenNichtKopiert(url: string): string {
  return `Kopieren hat nicht geklappt. Der Link: ${url}`;
}

/** Was geteilt wird: der Link, dazu ein Text, den das Teilen-Menue mitgibt. */
export interface TeilenDaten {
  url: string;
  text?: string;
  titel?: string;
}

/**
 * geteilt: Das Teilen-Menue des Geraets hat abgeschlossen. kopiert: Der Link liegt in
 * der Zwischenablage (kein Teilen-Menue). abgebrochen: Die Person hat das Menue
 * geschlossen. fehlgeschlagen: Weder Teilen noch Kopieren hat geklappt.
 */
export type TeilenErgebnis = 'geteilt' | 'kopiert' | 'abgebrochen' | 'fehlgeschlagen';

/** Der Teil von `navigator`, den das Teilen braucht; in Tests ersetzbar. */
export interface TeilenNavigator {
  share?: (daten: ShareData) => Promise<void>;
  canShare?: (daten?: ShareData) => boolean;
}

export const TEILEN_NAVIGATOR = new InjectionToken<TeilenNavigator>('TEILEN_NAVIGATOR', {
  providedIn: 'root',
  factory: () => (typeof navigator === 'undefined' ? {} : navigator),
});

/**
 * Ob das Geraet ein Touch-Geraet ist (grober Zeiger, kein Hover): Nur dort nimmt das Teilen das
 * Teilen-Menue des Geraets; am Rechner kopiert es den Link (Maintainer 17.12.2026: „Desktop
 * kopiert, Handy teilt“; unter Windows oeffnete Edge/Chrome sonst das Fenster „Link teilen“).
 * In Tests ersetzbar.
 */
export function istTouchGeraet(): boolean {
  return (
    typeof window !== 'undefined' &&
    typeof window.matchMedia === 'function' &&
    (window.matchMedia('(pointer: coarse)').matches || window.matchMedia('(hover: none)').matches)
  );
}

export const TEILEN_TOUCH = new InjectionToken<() => boolean>('TEILEN_TOUCH', {
  providedIn: 'root',
  factory: () => istTouchGeraet,
});

/** Die Adresse einer Suche zum Teilen ("Ergebnis teilen"), wie sie die Ergebnisseite liest. */
export function sucheLink(suchtext: string, origin: string = window.location.origin): string {
  return `${origin}${ROUTES.RESULT}?searchQuery=${encodeURIComponent(suchtext)}`;
}

/** Wie lang ein roher Suchtext beim Teilen hoechstens mitgeht ("Ergebnis teilen" ohne erkannte Aussage). */
export const SUCHTEXT_TEILEN_MAX = 200;

/** Kuerzt einen Suchtext fuers Teilen auf SUCHTEXT_TEILEN_MAX Zeichen, am letzten Wortende davor. */
export function suchtextKuerzen(suchtext: string, max: number = SUCHTEXT_TEILEN_MAX): string {
  const text = suchtext.trim().replace(/\s+/g, ' ');
  if (text.length <= max) {
    return text;
  }
  const schnitt = text.slice(0, max);
  const wortende = schnitt.lastIndexOf(' ');
  return (wortende > max / 2 ? schnitt.slice(0, wortende) : schnitt).trimEnd();
}

/** Ob wirklich geteilt oder kopiert wurde; nur dann zaehlt das Teilen einer Karte als Nutzung. */
export function hatGeteilt(ergebnis: TeilenErgebnis): boolean {
  return ergebnis === 'geteilt' || ergebnis === 'kopiert';
}

/**
 * Teilen ohne Dritte (docs/VISION.md, Teilen): auf Touch-Geraeten mit dem Teilen-Menue des
 * Geraets (Web Share API), wo es eines gibt, sonst und am Rechner der Link in die Zwischenablage
 * (TEILEN_TOUCH). Keine
 * Share-Knoepfe fremder Dienste, kein Tracking.
 *
 * Die Rueckmeldung kommt als Snackbar (MatSnackBar sagt sie ueber eine Live-Region an):
 * beim Kopieren, dass der Link bereitliegt, sonst dass es nicht geklappt hat, samt Link. Nach dem
 * Teilen-Menue keine, das Menue selbst war die Rueckmeldung; nach einem Abbruch
 * (AbortError) auch keine.
 */
@Injectable({ providedIn: 'root' })
export class TeilenService {
  private clipboard = inject(Clipboard);
  private snackBar = inject(MatSnackBar);
  private readonly buehne = inject(BuehneService);
  private nav = inject(TEILEN_NAVIGATOR);
  private touch = inject(TEILEN_TOUCH);

  /** Ob „Teilen“ das Teilen-Menue des Geraets oeffnet; sonst kopiert es den Link. */
  get mitMenue(): boolean {
    return this.touch() && typeof this.nav.share === 'function';
  }

  async teilen(daten: TeilenDaten): Promise<TeilenErgebnis> {
    const anfrage: ShareData = { url: daten.url };
    if (daten.text) {
      anfrage.text = daten.text;
    }
    if (daten.titel) {
      anfrage.title = daten.titel;
    }

    if (this.kannTeilen(anfrage)) {
      try {
        await this.nav.share!(anfrage);
        return 'geteilt';
      } catch (fehler) {
        if ((fehler as { name?: string } | null)?.name === 'AbortError') {
          return 'abgebrochen';
        }
        // NotAllowedError, DataError u. a.: dann eben kopieren.
      }
    }
    return this.kopieren(daten.url);
  }

  private kannTeilen(anfrage: ShareData): boolean {
    if (!this.mitMenue) {
      return false;
    }
    return typeof this.nav.canShare === 'function' ? this.nav.canShare(anfrage) : true;
  }

  private kopieren(url: string): TeilenErgebnis {
    if (this.clipboard.copy(url)) {
      nutzerMeldung(this.buehne, this.snackBar, TEILEN_LINK_KOPIERT, 'OK', { duration: 4000 });
      return 'kopiert';
    }
    // Etwa nach NotAllowedError ohne Nutzergeste: der Link zum Selbstkopieren, laenger sichtbar.
    nutzerMeldung(this.buehne, this.snackBar, teilenNichtKopiert(url), 'OK', { duration: 15000 }, true);
    return 'fehlgeschlagen';
  }
}
