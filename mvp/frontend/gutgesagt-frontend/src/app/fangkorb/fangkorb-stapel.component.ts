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
import { NgIf } from '@angular/common';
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
import { ausEinwurf } from '../beitragskarte/karten-daten';
import { MeilensteinHinweisService, meilensteinText } from '../meine-beitraege/meilenstein-hinweis.service';
import { EinwurfAktionenService } from './einwurf-aktionen.service';
import { FangkorbFilter, LEER_ANSTOSS, LEER_ANSTOSS_KNOPF } from './fangkorb-filter';
import { FundstueckAnzeige, fundstueckAnzeige, linkZusatz } from './fundstueck-link';
import { GENUG_NACH, STAPEL_TEXTE, arbeitDerKarte, grundZeile, istFremdMitSatz, satzDerKarte, stapelReihe } from './fangkorb-stapel';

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
  imports: [NgIf, ReactiveFormsModule, EinwilligungHinweisComponent, Cc0HinweisComponent],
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
  readonly satzLimit = SATZ_LIMIT;
  readonly consentHinweis = CONSENT_HINWEIS;
  readonly leerText = LEER_ANSTOSS;
  readonly leerKnopf = LEER_ANSTOSS_KNOPF;
  readonly satz = new FormControl('', { nonNullable: true });

  karte: Einwurf | null = null;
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

  get grund(): string {
    return this.karte ? grundZeile(this.karte) : '';
  }

  /** Was auf der Karte zitiert wird: der Hinweis, sonst der Link als Text. */
  get zitat(): string {
    return this.karte?.content?.trim() || this.karte?.url || '';
  }

  get vorhandenerSatz(): string | null {
    return this.karte ? satzDerKarte(this.karte) : null;
  }

  /** Text und Link des Fundstücks getrennt, samt Plattform und Hostname. */
  get anzeige(): FundstueckAnzeige | null {
    return this.karte ? fundstueckAnzeige(this.karte) : null;
  }

  get originalWort(): string {
    return this.anzeige?.link?.ziel === 'bild' ? this.texte.bild : this.texte.original;
  }

  /** Nur für Screenreader: wohin der Link führt und dass ein neuer Tab aufgeht. */
  get originalZusatz(): string {
    const link = this.anzeige?.link;
    return link ? linkZusatz(link) : '';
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
