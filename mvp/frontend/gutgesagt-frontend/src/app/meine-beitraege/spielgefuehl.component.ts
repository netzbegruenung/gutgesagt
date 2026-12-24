import {
  ChangeDetectionStrategy,
  ChangeDetectorRef,
  Component,
  DestroyRef,
  ElementRef,
  Input,
  OnInit,
  QueryList,
  ViewChild,
  ViewChildren,
  inject,
} from '@angular/core';
import { CommonModule } from '@angular/common';
import { MatButtonModule } from '@angular/material/button';
import { RouterLink } from '@angular/router';
import { Subject } from 'rxjs';
import { take } from 'rxjs/operators';

import {
  SpielgefuehlService,
  SpielgefuehlStand,
  SpielgefuehlStufe,
  SpielgefuehlStufenText,
} from '../services/spielgefuehl.service';
import { EinwilligungsBudgetService } from '../shared/einwilligungs-budget/einwilligungs-budget.service';
import { EinwilligungsMoment } from '../shared/einwilligungs-budget/einwilligungs-budget';
import { AUS_NACHLADEN_MS, NACHLADEN_MS, nachladeStrom, ohneRechte } from '../shared/selbst-nachladen';
import { ZeichenComponent } from '../shared/zeichen/zeichen.component';

/** Was nach einer Wahl per role="status" angesagt wird. */
export const ANSAGE_STUFE: Record<SpielgefuehlStufe, string> = {
  rangliste: 'Du spielst in der Saison-Rangliste mit.',
  fuer_mich: 'Punkte und Meilensteine sind an, nur für dich.',
  aus: 'Spielgefühl ist aus.',
};

/** Allgemeiner Fehlertext nach Wahl oder Würfeln. */
export const FEHLER_TEXT = 'Das hat nicht geklappt. Bitte versuch es noch einmal.';
/** Würfeln zu schnell hintereinander (429): höchstens ein Wurf je 10 Sekunden. */
export const ZU_SCHNELL_TEXT = 'Du hast gerade erst neu gewürfelt. Warte ein paar Sekunden, dann klappt es wieder.';

/**
 * Text, wenn die gewählte Stufe gerade nicht angeboten wird. Bisher kann das nur die
 * Rangliste sein (Schalter rangliste aus); Punkte und Meilensteine laufen dann weiter.
 */
export const NICHT_ANGEBOTEN_TEXT: Partial<Record<SpielgefuehlStufe, string>> = {
  rangliste:
    'Du hast gewählt, in der Saison-Rangliste mitzuspielen. Die Rangliste ist gerade ausgeschaltet; ' +
    'solange siehst du deine Punkte und Meilensteine nur für dich.',
};
const NICHT_ANGEBOTEN_STANDARD = 'Deine Wahl wird gerade nicht angeboten. Du kannst sie hier ändern.';

/** Eine Kurzzeile unter dem Titel einer Stufe: Symbol (nur Zierde) und Text. */
export interface KurzZeile {
  symbol: string;
  text: string;
}

/**
 * Symbole vor den Kurzzeilen je Stufe, in derselben Reihenfolge wie die Zeilen; nur Zierde
 * (aria-hidden), der Screenreader liest die Zeilen als Text.
 */
export const KURZ_SYMBOLE: Record<SpielgefuehlStufe, string[]> = {
  rangliste: ['📊', '👥', '🎭'],
  fuer_mich: ['📊', 'schloss'],
  aus: ['⭕'],
};

/** Die kurze Fassung, deren Einleitung die Übungen noch nicht nannte (backend domain/spielgefuehl.py). */
const KURZE_FASSUNG_OHNE_UEBUNGEN = 'spielgefuehl-2026-12-18';

/**
 * Über der Frage, wenn eine frühere Antwort weiter wirkt und neu gefragt wird (Jura 17.12.2026,
 * J9): die bisherige Stufe nennen, nicht vorauswählen. Ohne Titel (Stufe gerade nicht
 * angeboten) endet der Satz bei „Wahl.“. Was neu ist, hängt an der bisherigen Fassung (Wortlaut
 * Jura 23.12.2026): Wer schon die kurze vom 18.12. kennt, liest nur von den Übungen.
 */
export function neuFragenSatz(titel: string, bisherigerWortlaut?: string | null): string {
  const neu =
    bisherigerWortlaut === KURZE_FASSUNG_OHNE_UEBUNGEN
      ? 'Wir nennen im Text jetzt auch die Übungen.'
      : 'Wir haben den Text kürzer und einfacher gefasst und nennen jetzt auch die Übungen.';
  const wahl = titel ? `deine bisherige Wahl: „${titel}“.` : 'deine bisherige Wahl.';
  return `${neu} Bitte wähl noch einmal – bis dahin gilt ${wahl}`;
}

/**
 * Der Server kennt den Wortlaut nicht mehr (422 „Unbekannter Wortlaut“, etwa nach einem Update
 * während die Seite offen war): Die Karte lädt den neuen Wortlaut selbst und sagt das so.
 */
export const WORTLAUT_NEU_TEXT = 'Der Text hat sich gerade geändert. Lies ihn bitte und wähl noch einmal.';

let laufendeNummer = 0;

/**
 * Spielgefühl als eine Einstellung (Schalter `spielgefuehl_buehne`, seit 01.12. auf der Seite
 * „Fortschritt“ bzw. in den Datenschutz-Einstellungen,
 * GLOSSARY.md „Spielgefühl“): eine Auswahl (Radiogruppe) mit drei gleich großen, neutralen
 * Stufen, Gemeinschaft zuerst (In der Saison-Rangliste mitspielen, Nur für mich, Aus), je mit
 * einer Kurzzeile, und ein Knopf „Speichern“ (17.12.2026, Klickfalle: vorher speicherte jeder
 * Stufen-Knopf sofort). Beim ersten Mal ist nichts gewählt und „Speichern“ gesperrt, sonst zeigt
 * die Gruppe den gespeicherten Stand; geändert wird nur mit „Speichern“. „Aus“ steht in
 * derselben Gruppe. Der volle Wortlaut kommt unverändert vom Server und steht hinter „Ganzen
 * Wortlaut lesen“ (Jura 17.12.2026).
 *
 * - Stufe Rangliste braucht beim Wechsel dorthin eine Pflichtwahl „In der Rangliste als: mein
 *   Anzeigename / ein Zufallsname“ ohne Vorauswahl; ohne Wahl ist „Speichern“ gesperrt
 *   (Jura 26.11.). Anzeigename zuerst, beide gleich groß, der Datenschutz-Tipp als neutraler
 *   Hilfetext.
 * - Bei Stufe Rangliste: Namenswechsel mit einem Klick, sofort wirksam; „Neuen Namen würfeln“.
 * - Wirkt eine Antwort zu einem früheren Wortlaut weiter (`neu_fragen`, Jura 17.12.2026 b1): oben
 *   der Satz für Bestehende mit der bisherigen Stufe (J9), darunter die Frage ohne Vorauswahl; auch die gleiche
 *   Stufe lässt sich dann speichern. Lehnt der Server einen veralteten Wortlaut ab (422), lädt die
 *   Karte den neuen selbst nach und sagt das.
 * - Ohne Antwort im neuen Modell fragt die Seite; mit Schalter `einwilligung_im_gewinn`
 *   erst nach dem ersten Gewinn und höchstens eine Frage je Besuch
 *   (shared/einwilligungs-budget, Frage „punkte“).
 *
 * Ohne Schalter (`aktiv: false`) zeigt die Komponente nichts; dann gilt das bisherige
 * Modell mit drei Einwilligungen. Sie lädt selbst nach.
 */
@Component({
  selector: 'app-spielgefuehl',
  standalone: true,
  imports: [ZeichenComponent, CommonModule, MatButtonModule, RouterLink],
  templateUrl: './spielgefuehl.component.html',
  styleUrls: ['./spielgefuehl.component.css'],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class SpielgefuehlComponent implements OnInit {
  /**
   * Wann die offene Frage steht (Sebastian 01.12.):
   * - ``budget``: nach dem Einwilligungs-Budget wie bisher.
   * - ``frage``: immer, solange keine Antwort gespeichert ist: auf der Seite „Fortschritt“,
   *   die die Person selbst geöffnet hat. Das zählt nicht ins Budget.
   * - ``stand``: nie; nur eine gespeicherte Wahl mit „Ändern“ (Datenschutz-Einstellungen,
   *   wohin die Wahl wandert, sobald das Spielgefühl an ist).
   */
  @Input() modus: 'budget' | 'frage' | 'stand' = 'budget';
  stand: SpielgefuehlStand | null = null;
  /** In der Gruppe angeklickt, noch nicht gespeichert; null = der gespeicherte Stand gilt. */
  auswahl: SpielgefuehlStufe | null = null;
  /** Stufe Rangliste gewählt (vorher nicht), Namenswahl offen. */
  namenswahlOffen = false;
  /** Die Namenswahl in der Frage: null = noch keine (keine Vorauswahl). */
  namenswahl: boolean | null = null;
  speichert = false;
  fehler = false;
  /** Text zum Fehler: bei 429 beim Würfeln ein eigener. */
  fehlerText = FEHLER_TEXT;
  ansage = '';
  /** Mit Schalter einwilligung_im_gewinn: Die Frage darf in diesem Besuch stehen. */
  budgetFrei = false;
  readonly nummer = ++laufendeNummer;
  readonly gruppenName = `spielgefuehl-${this.nummer}`;
  readonly wortlautLesen = 'Ganzen Wortlaut lesen';
  readonly soFunktionierts = 'So funktioniert’s';
  @ViewChild('titel') titel?: ElementRef<HTMLElement>;
  /** Die beiden Knöpfe für den Namen im Stand; nach einem Fehler zurück auf die gespeicherte Wahl. */
  @ViewChildren('nameWahl') nameWahl?: QueryList<ElementRef<HTMLInputElement>>;

  private readonly service = inject(SpielgefuehlService);
  private readonly budget = inject(EinwilligungsBudgetService);
  private readonly cdr = inject(ChangeDetectorRef);
  private readonly destroyRef = inject(DestroyRef);
  private readonly anstoss$ = new Subject<void>();
  private erstes = true;
  private aus = false;
  private moment: EinwilligungsMoment | null = null;
  private momentGeladen = false;

  ngOnInit(): void {
    // Ist der Stand schon geladen (etwa von der Navigation für das Punkte-Abzeichen),
    // gilt er sofort und ohne zweiten Abruf; sonst lädt die Karte selbst gleich.
    let bekannt = false;
    this.service.stand$.pipe(take(1)).subscribe((stand) => {
      if (stand !== undefined) {
        this.stand = stand;
        this.erstes = false;
        this.aus = stand === null;
        bekannt = true;
      }
    });
    const abo = nachladeStrom(() => this.service.laden(!this.erstes), {
      sofort: !bekannt,
      ms: () => (this.aus ? AUS_NACHLADEN_MS : NACHLADEN_MS),
      aufhoerenBei: ohneRechte,
      anstoss$: this.anstoss$,
    }).subscribe((lauf) => {
      this.erstes = false;
      this.aus = lauf.fehler === null && lauf.daten === null;
      if (lauf.fehler === null) {
        this.stand = lauf.daten;
      } else {
        const status = (lauf.fehler as { status?: number } | null)?.status;
        if (status === 404 || status === 401 || status === 403) {
          this.stand = null;
        }
      }
      this.entscheiden();
      this.cdr.markForCheck();
    });
    this.destroyRef.onDestroy(() => abo.unsubscribe());
    // Das Budget fragt nur, wer nach ihm fragt (modus budget).
    if (this.modus !== 'budget') {
      return;
    }
    const momentAbo = this.budget.moment().subscribe((moment) => {
      this.moment = moment;
      this.momentGeladen = true;
      this.entscheiden();
      this.cdr.markForCheck();
    });
    // Ein Lob (Stimme, „Ja, gepostet“): Die Frage kommt nie direkt danach.
    const gewinnAbo = this.budget.gewinn$.subscribe(() => {
      this.entscheiden();
      this.cdr.markForCheck();
    });
    this.destroyRef.onDestroy(() => {
      momentAbo.unsubscribe();
      gewinnAbo.unsubscribe();
    });
  }

  /**
   * Gefragt wird nach dem Budget (höchstens eine neue Frage je Besuch, vier im ersten
   * Monat), seit dem Schalter-Umbau immer. Ohne Moment (Fehler, Zeitüberschreitung) fragt
   * die Seite in diesem Besuch nicht: Die Grenzen lassen sich dann nicht prüfen.
   */
  private entscheiden(): void {
    if (this.modus !== 'budget') {
      return;
    }
    if (!this.momentGeladen || !this.stand || this.stand.stufe !== null) {
      return;
    }
    if (!this.moment) {
      this.budgetFrei = false;
      return;
    }
    const faellig = this.budget.punkteFaellig(this.moment);
    if (faellig && !this.budgetFrei) {
      this.budget.gezeigt('punkte');
    }
    this.budgetFrei = faellig;
  }

  /**
   * Die Frage steht: noch keine Antwort (und das Budget erlaubt sie), oder eine frühere Antwort
   * wirkt weiter und wird neu gefragt (``neuFragen``).
   */
  get fragen(): boolean {
    if (!this.stand) {
      return false;
    }
    if (this.neuFragen) {
      return true;
    }
    const offen = this.modus === 'frage' || (this.modus === 'budget' && this.budgetFrei);
    return this.stand.stufe === null && offen;
  }

  /**
   * Eine frühere Antwort wirkt weiter, gefragt wird trotzdem neu (Jura 17.12.2026, b1): der
   * Satz mit der bisherigen Stufe oben, darunter die Frage ohne Vorauswahl; auf „Fortschritt“ und in den
   * Datenschutz-Einstellungen, nicht nach dem Budget.
   */
  get neuFragen(): boolean {
    return !!this.stand?.neu_fragen && this.stand.stufe !== null && this.modus !== 'budget';
  }

  /** Der Satz über der Frage für Bestehende, mit dem Titel der bisherigen Stufe. */
  get neuFragenText(): string {
    return neuFragenSatz(this.gewaehlt, this.stand?.bisheriger_wortlaut);
  }

  /** Der Satz direkt über „Speichern“, wörtlich aus dem Wortlaut. */
  get einwilligungsSatz(): string {
    return this.stand?.aktueller_wortlaut.speichern_satz ?? '';
  }

  /** Die drei Stufen in der Reihenfolge vom Server: Gemeinschaft zuerst. */
  get stufen(): SpielgefuehlStufenText[] {
    return this.stand?.aktueller_wortlaut.stufen ?? [];
  }

  /** Titel der gewählten Stufe; leer, wenn der Server sie gerade nicht anbietet. */
  get gewaehlt(): string {
    return this.stufen.find((s) => s.stufe === this.stand?.stufe)?.titel ?? '';
  }

  /** Ersatz für „Deine Wahl“, wenn die gewählte Stufe gerade nicht angeboten wird. */
  get nichtAngebotenText(): string {
    const stufe = this.stand?.stufe;
    return (stufe && NICHT_ANGEBOTEN_TEXT[stufe]) || NICHT_ANGEBOTEN_STANDARD;
  }

  /**
   * Was die Gruppe zeigt: die angeklickte Stufe, sonst die gespeicherte (beim ersten Mal und beim
   * Neu-Fragen keine: keine Vorauswahl).
   */
  get gruppenWahl(): SpielgefuehlStufe | null {
    if (this.neuFragen) {
      return this.auswahl;
    }
    return this.auswahl ?? this.stand?.stufe ?? null;
  }

  /**
   * Die Kurzzeilen einer Stufe unter dem Titel (Jura 17.12.2026, J7): was berechnet wird und wer es
   * sieht. Text und Reihenfolge nur aus dem Wortlaut (Nachweis, Art. 7 Abs. 1 DSGVO); hat er keine,
   * steht keine (Review #1088 Befund 8: nie ein Text, der nicht im Nachweis steht). Symbol je Platz.
   */
  kurz(s: SpielgefuehlStufenText): KurzZeile[] {
    return (s.kurz ?? []).map((text, i) => ({ symbol: KURZ_SYMBOLE[s.stufe][i] ?? '', text }));
  }

  /** Eine angeklickte Stufe ist eine neue Wahl: anders als die gespeicherte oder beim Neu-Fragen jede. */
  private get neueWahl(): boolean {
    return this.auswahl !== null && (this.neuFragen || this.auswahl !== this.stand?.stufe);
  }

  /** Der Satz zur Einwilligung über „Speichern“: nur bei einer neu gewählten Stufe außer „Aus“. */
  get einwilligungsSatzZeigen(): boolean {
    return this.neueWahl && this.auswahl !== 'aus' && !!this.einwilligungsSatz;
  }

  /** Warnung an der Namenswahl (J10) sichtbar; ohne sie (frühere Fassungen) der ganze Tipp. */
  get namensHinweis(): string {
    const namenswahl = this.stand?.aktueller_wortlaut.namenswahl;
    return namenswahl?.warnung || namenswahl?.tipp || '';
  }

  private get vorbelegung(): boolean | null {
    return this.stand?.aktueller_wortlaut.namenswahl.vorbelegung_anzeigename ?? null;
  }

  /** „Speichern“ geht erst mit einer neuen Wahl; für die Rangliste auch mit dem Namen. */
  get speichernMoeglich(): boolean {
    if (this.speichert || !this.neueWahl) {
      return false;
    }
    return !this.namenswahlOffen || this.namenswahl !== null;
  }

  /** Eine Stufe in der Gruppe angeklickt: nur merken, gespeichert wird mit „Speichern“. */
  auswaehlen(stufe: SpielgefuehlStufe): void {
    this.auswahl = !this.neuFragen && stufe === this.stand?.stufe ? null : stufe;
    this.fehler = false;
    this.namenswahlOffen = this.auswahl === 'rangliste' && this.vorbelegung === null;
    if (!this.namenswahlOffen) {
      this.namenswahl = null;
    }
    this.cdr.markForCheck();
  }

  speichernGeklickt(): void {
    if (!this.speichernMoeglich || this.auswahl === null) {
      return;
    }
    const mitAnzeigename = this.auswahl === 'rangliste' ? (this.namenswahlOffen ? this.namenswahl : this.vorbelegung) : null;
    this.speichern(this.auswahl, mitAnzeigename);
  }

  /** Im Stand: Anzeigename oder Zufallsname, ein Klick, sofort wirksam. */
  nameUmstellen(mitAnzeigename: boolean): void {
    if (!this.stand || this.stand.mit_anzeigename === mitAnzeigename) {
      return;
    }
    if (this.speichert) {
      // Während des Speicherns keine zweite Wahl: die angeklickte zurücksetzen.
      this.nameWahlZuruecksetzen();
      return;
    }
    this.speichern('rangliste', mitAnzeigename);
  }

  wuerfeln(): void {
    const stand = this.stand;
    if (!stand || this.speichert) {
      return;
    }
    this.speichert = true;
    this.fehler = false;
    this.fehlerText = FEHLER_TEXT;
    this.ansage = '';
    this.service.wuerfeln().subscribe({
      next: ({ ranglistenname }) => {
        this.speichert = false;
        this.stand = { ...stand, ranglistenname };
        this.ansage = `Dein neuer Zufallsname: ${ranglistenname}.`;
        this.cdr.markForCheck();
      },
      error: (fehler: { status?: number } | null) => {
        this.speichert = false;
        this.fehler = true;
        this.fehlerText = fehler?.status === 429 ? ZU_SCHNELL_TEXT : FEHLER_TEXT;
        this.cdr.markForCheck();
      },
    });
  }

  private speichern(stufe: SpielgefuehlStufe, mitAnzeigename: boolean | null): void {
    const stand = this.stand;
    if (!stand || this.speichert) {
      return;
    }
    this.speichert = true;
    this.fehler = false;
    this.fehlerText = FEHLER_TEXT;
    this.ansage = '';
    this.service.waehlen(stufe, mitAnzeigename, stand.aktueller_wortlaut.kennung).subscribe({
      next: () => {
        this.speichert = false;
        this.auswahl = null;
        this.namenswahlOffen = false;
        this.namenswahl = null;
        const neu: SpielgefuehlStand = {
          ...stand,
          stufe,
          neu_fragen: false,
          bisheriger_wortlaut: null,
          mit_anzeigename: stufe === 'rangliste' ? mitAnzeigename : null,
          abzeichen_hinweis: null,
        };
        this.stand = neu;
        this.service.melden(neu);
        const nurName = stufe === 'rangliste' && stand.stufe === 'rangliste' && !stand.neu_fragen;
        this.ansage = nurName ? this.namensAnsage(mitAnzeigename) : ANSAGE_STUFE[stufe];
        this.cdr.detectChanges();
        // Beim Namenswechsel bleibt der Fokus in der Gruppe; nur eine neue Stufe springt zur Überschrift.
        if (!nurName) {
          this.titel?.nativeElement.focus();
        }
        // Den Zufallsnamen beim ersten Mitspielen vergibt der Server: frisch holen.
        this.anstoss$.next();
      },
      error: (fehler: { status?: number; error?: { detail?: string } } | null) => {
        this.speichert = false;
        this.fehler = true;
        this.fehlerText = FEHLER_TEXT;
        if (fehler?.status === 422 && fehler.error?.detail === 'Unbekannter Wortlaut') {
          // Neuer Wortlaut auf dem Server: selbst nachladen, neu wählen lassen, nichts vorauswählen
          this.fehlerText = WORTLAUT_NEU_TEXT;
          this.auswahl = null;
          this.namenswahlOffen = false;
          this.namenswahl = null;
          this.anstoss$.next();
        }
        // [checked] hat sich nicht geändert, Angular setzt den angeklickten Knopf also nicht
        // zurück: Sonst sähe die Person eine Wahl, die nicht gespeichert ist.
        this.nameWahlZuruecksetzen();
        this.cdr.markForCheck();
      },
    });
  }

  private nameWahlZuruecksetzen(): void {
    const gespeichert = this.stand?.mit_anzeigename ? 'anzeigename' : 'zufall';
    this.nameWahl?.forEach((ref) => (ref.nativeElement.checked = ref.nativeElement.value === gespeichert));
  }

  private namensAnsage(mitAnzeigename: boolean | null): string {
    return mitAnzeigename ? 'In der Rangliste steht jetzt dein Anzeigename.' : 'In der Rangliste steht jetzt dein Zufallsname.';
  }
}
