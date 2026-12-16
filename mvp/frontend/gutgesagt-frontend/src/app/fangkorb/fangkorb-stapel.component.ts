import {
  ChangeDetectionStrategy,
  ChangeDetectorRef,
  Component,
  ElementRef,
  EventEmitter,
  Input,
  OnChanges,
  OnDestroy,
  Output,
  inject,
} from '@angular/core';
import { NgFor, NgIf } from '@angular/common';
import { FormControl, ReactiveFormsModule } from '@angular/forms';
import { Router } from '@angular/router';
import { Subject } from 'rxjs';
import { takeUntil } from 'rxjs/operators';

import { Einwurf, EinwurfService, SATZ_LIMIT } from '../services/einwurf.service';
import { LoggingService } from '../services/logging.service';
import { Art9EinwilligungZustand } from '../services/art9-einwilligung-zustand';
import { einwilligungFehlt } from '../services/art9-einwilligung.service';
import { entwurfSichern } from '../einwilligung/entwurf-vor-einwilligung';
import { EinwilligungHinweisComponent } from '../einwilligung/einwilligung-hinweis.component';
import { Cc0HinweisComponent } from '../shared/cc0-hinweis/cc0-hinweis.component';
import { CONSENT_HINWEIS } from '../shared/consent-hinweis';
import { ROUTES } from '../shared/constants/app.constants';
import { stimme } from '../shared/buehne/buehne.service';
import { STUFEN, StufenAnzeige, ausEinwurf, domainAus, hinweisTitel } from '../beitragskarte/karten-daten';
import { EINWERFEN_TITEL, KETTEN_ICONS } from '../shared/fangkorb-texte';
import { FundstueckLinkzeileComponent } from '../shared/fundstueck-linkzeile/fundstueck-linkzeile.component';
import { RelativeTimePipe } from '../shared/pipes/relative-time.pipe';
import { MeilensteinHinweisService, meilensteinText } from '../meine-beitraege/meilenstein-hinweis.service';
import { EinwurfAktionenService } from './einwurf-aktionen.service';
import { FangkorbFilter, LEER_ANSTOSS, LEER_ANSTOSS_KNOPF } from './fangkorb-filter';
import { FundstueckAnzeige, fundstueckAnzeige } from './fundstueck-link';
import { GENUG_NACH, STAPEL_TEXTE, arbeitDerKarte, istFremdMitSatz, satzDerKarte, stapelReihe } from './fangkorb-stapel';

/** Ab so vielen Zeichen (gut drei Zeilen) trägt der Text am Desktop die linke Spalte. */
const LANGER_TEXT_AB = 160;

/**
 * ENTWURF (16.12.2026, Aila: „ein Gefühl dafür, wie viele da liegen“): drei Varianten, wie der
 * Stapel zeigt, was nach der Karte noch wartet. Nur für Mockups, gewählt über den Browser-Speicher
 * `gg-fund-entwurf` (a, b, c); ohne Eintrag bleibt alles wie heute.
 */
type StapelEntwurf = 'heute' | 'a' | 'b' | 'c';

function entwurfLesen(): StapelEntwurf {
  try {
    const wert = localStorage.getItem('gg-fund-entwurf');
    return wert === 'a' || wert === 'b' || wert === 'c' ? wert : 'heute';
  } catch {
    return 'heute';
  }
}

/** Eine Zeile Vorschau auf eine der nächsten Karten (Variante B und C). */
export interface StapelVorschau {
  id: string;
  emoji: string;
  titel: string;
  quelle: string;
}

/** Die eine Rückmeldung auf die letzte Handlung im Stapel (Bühnenregel: eine Stimme). */
interface StapelMoment {
  text: string;
  satz?: string;
  /** Neu erreichte Meilensteine, kurz im selben Moment (Sebastian 13.12.: „Meilensteine zeigen“). */
  meilenstein?: string;
}

/**
 * Der Stapel (Schalter `fangkorb_stapel`, Glossar „Stapel“): eine Karte nach der anderen,
 * eigene Einwürfe zuerst. Je Karte ein gefüllter Knopf („Satz speichern“ oder
 * „Ausformulieren“), dazu leise „Überspringen · Passt nicht“. Nach GENUG_NACH erledigten
 * Karten fragt er einmal „Genug für heute?“. Keine Zahl, keine Punkte: Nach der Handlung
 * sagt eine Zeile, was sie bewirkt.
 *
 * Solange der Stapel steht, hat er auf der Bühne den Rang „tun“ (die Person arbeitet gerade):
 * Meldungen mit schwächerem Rang entfallen,
 * statt über der Karte zu liegen (Startseiten-Check 13.12.2026); auch Rückmeldungen wie
 * der Setzling schweigen hier; neue Meilensteine nennt der Moment des Stapels selbst. Ein Rundgang
 * zeigt sich trotzdem (RundgangService fragt die Bühne nicht).
 *
 * Was erledigt oder übersprungen ist, merkt sich der Stapel nur im Arbeitsspeicher dieser
 * Ansicht; an den Server geht nur der Satz (derselbe Endpunkt wie in der Destillier-Ansicht),
 * nichts in den Browser-Speicher. „Passt nicht“ verwirft nicht, es legt nur für diese Runde weg.
 */
@Component({
  selector: 'app-fangkorb-stapel',
  standalone: true,
  imports: [NgFor, NgIf, ReactiveFormsModule, EinwilligungHinweisComponent, Cc0HinweisComponent, FundstueckLinkzeileComponent, RelativeTimePipe],
  templateUrl: './fangkorb-stapel.component.html',
  styleUrls: ['./fangkorb-stapel.component.css'],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class FangkorbStapelComponent implements OnChanges, OnDestroy {
  /** Alle geladenen Einwürfe; Reihenfolge und Auswahl macht stapelReihe. */
  @Input({ required: true }) einwuerfe: readonly Einwurf[] = [];
  @Input({ required: true }) filter!: FangkorbFilter;
  /** „Alle ansehen“: zur Liste mit Arbeitslisten und Filtern. */
  @Output() alleAnsehen = new EventEmitter<void>();
  @Output() einwerfen = new EventEmitter<void>();
  /** Ein Einwurf hat sich auf dem Server geändert (Satz, verworfen): Die Seite lädt neu. */
  @Output() geaendert = new EventEmitter<void>();

  readonly texte = STAPEL_TEXTE;
  readonly einwerfenEmoji = KETTEN_ICONS.einwerfen;
  readonly einwerfenWort = EINWERFEN_TITEL;
  readonly satzLimit = SATZ_LIMIT;
  readonly consentHinweis = CONSENT_HINWEIS;
  readonly leerText = LEER_ANSTOSS;
  readonly leerKnopf = LEER_ANSTOSS_KNOPF;
  readonly satz = new FormControl('', { nonNullable: true });

  karte: Einwurf | null = null;
  readonly entwurf: StapelEntwurf = entwurfLesen();
  /** Ohne Karte, aber mit übersprungenen: „Du hast alle angesehen.“ */
  alleGesehen = false;
  genugFragen = false;
  moment: StapelMoment | null = null;
  fehler: string | null = null;
  arbeitet = false;

  private readonly erledigt = new Set<string>();
  private readonly uebersprungen = new Set<string>();
  private geschafft = 0;
  /**
   * Wie viele fremde Karten mit Satz direkt vor der aktuellen in Folge dran waren (für
   * stapelReihe). Die aktuelle zählt erst, wenn sie weg ist: so bleibt sie bei einem zweiten
   * Aufruf (Neuladen, „Noch einer“) stehen, und bekommt sie unterdessen einen Satz, zählt der mit.
   */
  private satzVorher = 0;
  private genugGefragt = false;
  private readonly destroy$ = new Subject<void>();

  private readonly cdr = inject(ChangeDetectorRef);
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
  private readonly einwurfService = inject(EinwurfService);
  private readonly einwurfAktionen = inject(EinwurfAktionenService);
  private readonly logger = inject(LoggingService);
  private readonly router = inject(Router);
  private readonly einwilligung = inject(Art9EinwilligungZustand);
  private readonly meilensteine = inject(MeilensteinHinweisService);

  constructor() {
    stimme('fangkorb-stapel', 'tun', () => true, { imInhalt: true });
  }

  /**
   * Neue Daten (stilles Neuladen der Seite): Die Karte, an der die Person gerade ist, bleibt
   * stehen, solange sie noch im Stapel liegt; sonst wechselte sie unter dem Finger, etwa wenn
   * inzwischen ein neuerer Einwurf kam. Hat jemand anderes inzwischen einen Satz gespeichert,
   * bleibt bei getipptem Text die alte Fassung, damit das Feld nicht verschwindet.
   */
  ngOnChanges(): void {
    const jetzt = this.karte;
    const neu = jetzt ? stapelReihe(this.einwuerfe, this.filter, this.ausser()).find((e) => e.id === jetzt.id) : undefined;
    if (jetzt && neu && !this.genugFragen) {
      const getippt = !!this.satz.value.trim() && arbeitDerKarte(neu) !== arbeitDerKarte(jetzt);
      this.karte = getippt ? jetzt : neu;
      this.cdr.markForCheck();
      return;
    }
    this.weiter(false);
  }

  get arbeit(): 'destillieren' | 'ausformulieren' | null {
    return this.karte ? arbeitDerKarte(this.karte) : null;
  }

  /** Zeichen und Wort im Band, wie auf den Karten der Liste. */
  get stufe(): StufenAnzeige {
    return STUFEN[this.arbeit === 'ausformulieren' ? 'destilliert' : 'offen'];
  }

  /** Wer es abgelegt hat, wie auf den Karten der Liste; null, wenn der Server nichts dazu sagt. */
  get von(): string | null {
    const karte = this.karte;
    if (!karte || (!karte.submitted_by && karte.ist_eigener_einwurf == null)) {
      return null;
    }
    return karte.ist_eigener_einwurf ? 'Du' : karte.submitted_by_name || 'Mitglied';
  }

  get vorhandenerSatz(): string | null {
    return this.karte ? satzDerKarte(this.karte) : null;
  }

  /** Text und Link des Fundstücks getrennt: nie die rohe Adresse. */
  get anzeige(): FundstueckAnzeige | null {
    return this.karte ? fundstueckAnzeige(this.karte) : null;
  }

  /**
   * Ob der Text am Desktop die linke Spalte trägt. Sonst füllt sie der Link als Kachel, und ohne
   * Link steht alles in einer Spalte: nie eine leere Fläche neben dem Formular.
   */
  get langerText(): boolean {
    return (this.anzeige?.text.map((teil) => teil.text).join('').length ?? 0) >= LANGER_TEXT_AB;
  }

  /** ENTWURF: die Karten nach der aktuellen, in der Reihenfolge des Stapels. */
  get naechste(): Einwurf[] {
    const jetzt = this.karte?.id;
    return stapelReihe(this.einwuerfe, this.filter, this.ausser(), this.satzVorher).filter((e) => e.id !== jetzt);
  }

  /** ENTWURF A: wie viele dahinter liegen, als kurzer Satz. */
  get restSatz(): string {
    const n = this.naechste.length;
    return n === 0 ? 'Nur dieses wartet gerade.' : n === 1 ? 'Noch eins wartet.' : `Noch ${n} warten.`;
  }

  /** ENTWURF A: angedeutete Kanten hinter der Karte, grob nach Menge: 1, 2 (2 bis 5) oder 3 (ab 6). */
  get kanten(): number[] {
    const n = this.naechste.length;
    return [0, 1, 2].slice(0, n === 0 ? 0 : n === 1 ? 1 : n < 6 ? 2 : 3);
  }

  /** ENTWURF B und C: die nächsten Karten als Vorschau. */
  vorschau(anzahl: number): StapelVorschau[] {
    return this.naechste.slice(0, anzahl).map((e) => ({
      id: e.id,
      emoji: STUFEN[arbeitDerKarte(e) === 'ausformulieren' ? 'destilliert' : 'offen'].emoji,
      titel: hinweisTitel(e.content, e.url) || domainAus(e.url) || 'Fundstück',
      quelle: domainAus(e.url) ?? 'Hinweis',
    }));
  }

  /** ENTWURF B: zur Liste unter der Karte scrollen. */
  zurListe(): void {
    this.host.nativeElement.querySelector('#stapel-danach')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }

  /** ENTWURF B und C: eine Karte aus der Vorschau nach vorn holen; die aktuelle gilt als übersprungen. */
  springen(id: string): void {
    const ziel = this.einwuerfe.find((e) => e.id === id);
    if (!ziel || this.arbeitet) {
      return;
    }
    if (this.karte) {
      this.uebersprungen.add(this.karte.id);
    }
    this.karte = ziel;
    this.satz.setValue(ziel.own_draft ?? '');
    this.moment = null;
    this.fehler = null;
    this.cdr.markForCheck();
  }

  satzSpeichern(): void {
    const karte = this.karte;
    if (!karte || this.arbeitet) {
      return;
    }
    const satz = this.satz.value.trim();
    if (!satz) {
      this.fehler = this.texte.satzFehlt;
      return;
    }
    if (this.einwilligung.wert === 'fehlt') {
      this.einwilligungHolen();
      return;
    }
    this.arbeitet = true;
    this.fehler = null;
    this.einwurfService
      .satzSpeichern(karte.id, satz, this.consentHinweis)
      .pipe(takeUntil(this.destroy$))
      .subscribe({
        next: () => {
          this.arbeitet = false;
          this.erledigt.add(karte.id);
          this.geschafft++;
          this.moment = { text: this.texte.gespeichert, satz };
          this.weiter(true);
          this.geaendert.emit();
          this.meilensteinNachfragen();
        },
        error: (error) => {
          this.arbeitet = false;
          this.logger.warn('Satz im Stapel konnte nicht gespeichert werden', error);
          if (einwilligungFehlt(error)) {
            this.einwilligungHolen();
          } else {
            this.fehler = this.texte.speichernFehler;
          }
          this.cdr.markForCheck();
        },
      });
  }

  /** Führt in die Destillier-Ansicht, Schritt Typwahl (wie der Knopf auf der Karte). */
  ausformulieren(): void {
    if (!this.karte) {
      return;
    }
    this.einwurfAktionen.ausfuehren(ausEinwurf(this.karte), 'ausformulieren').subscribe();
  }

  ueberspringen(): void {
    if (!this.karte || this.arbeitet) {
      return;
    }
    this.uebersprungen.add(this.karte.id);
    this.moment = null;
    this.weiter(true);
  }

  /**
   * „Passt nicht“: legt die Karte für diese Runde weg, für alle gleich, auch für Admins.
   * Verwerfen bleibt im Kartenmenü der Liste („Alle ansehen“): Es wirkt für alle und lässt
   * sich hier nicht rückgängig machen (Review 13.12., Fachfrage im PR).
   */
  passtNicht(): void {
    const karte = this.karte;
    if (!karte || this.arbeitet) {
      return;
    }
    this.erledigt.add(karte.id);
    this.moment = { text: this.texte.weggelegt };
    this.weiter(true);
  }

  genugFertig(): void {
    this.router.navigate([ROUTES.HOME]);
  }

  genugWeiter(): void {
    this.genugFragen = false;
    this.moment = null;
    this.weiter(true);
  }

  vonVorn(): void {
    this.uebersprungen.clear();
    this.satzVorher = 0;
    this.moment = null;
    this.weiter(true);
  }

  ngOnDestroy(): void {
    this.destroy$.next();
    this.destroy$.complete();
  }

  /**
   * Neu erreichte Meilensteine gehören zum Moment nach der Handlung, stehen aber unter der Karte
   * (getrennt vom „Gespeichert“, die späte Antwort verschiebt die Karte nicht), nie als Snackbar
   * darüber (Sebastian 13.12.: „Meilensteine zeigen“). Sie bleiben bis zur nächsten Handlung,
   * ohne Weg nach Fortschritt. Gemerkt werden sie, sobald sie im Moment stehen; kommt vorher eine
   * neue Handlung oder geht der Stapel, bleiben sie ungemerkt und kommen beim nächsten Mal.
   * Ein Satz selbst bringt keinen Meilenstein, er kann anderswo erreicht worden sein.
   */
  private meilensteinNachfragen(): void {
    const moment = this.moment;
    this.meilensteine
      .neueErreichte()
      .pipe(takeUntil(this.destroy$))
      .subscribe((neu) => {
        if (!neu.length || this.moment !== moment || !moment) {
          return;
        }
        this.moment = { ...moment, meilenstein: meilensteinText(neu) };
        this.meilensteine.merken(neu);
        this.cdr.markForCheck();
      });
  }

  /** Ohne Einwilligung: den getippten Satz für den Umweg sichern, dann den Hinweis holen. */
  private einwilligungHolen(): void {
    if (this.satz.value.trim()) {
      entwurfSichern(this.router.url, this.satz.value, this.einwilligung.kennung);
    }
    this.einwilligung.hinweisZeigen();
  }

  private ausser(): Set<string> {
    return new Set([...this.erledigt, ...this.uebersprungen]);
  }

  /**
   * Die nächste Karte aus dem Stapel. `fokus`: nach einer Handlung der Person geht der Fokus
   * auf die neue Karte (bzw. die Frage), damit Tastatur und Screenreader nicht im Leeren landen.
   */
  private weiter(fokus: boolean): void {
    if (!this.genugGefragt && this.geschafft >= GENUG_NACH) {
      this.genugGefragt = true;
      this.genugFragen = true;
    }
    const alt = this.karte;
    const vorher = alt?.id;
    const altWeg = !!alt && !stapelReihe(this.einwuerfe, this.filter, this.ausser()).some((e) => e.id === alt.id);
    if (altWeg) {
      this.satzVorher = istFremdMitSatz(alt) ? this.satzVorher + 1 : 0;
    }
    this.karte = stapelReihe(this.einwuerfe, this.filter, this.ausser(), this.satzVorher)[0] ?? null;
    this.alleGesehen = !this.karte && this.uebersprungen.size > 0;
    if (this.karte?.id !== vorher) {
      this.satz.setValue(this.karte?.own_draft ?? '');
      this.fehler = null;
    }
    this.cdr.markForCheck();
    if (fokus) {
      this.cdr.detectChanges();
      this.host.nativeElement.querySelector<HTMLElement>('.stapel-fokus')?.focus();
    }
  }
}
