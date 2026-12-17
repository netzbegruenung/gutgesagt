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
  SimpleChanges,
  inject,
} from '@angular/core';
import { NgFor, NgIf } from '@angular/common';
import { FormControl, ReactiveFormsModule } from '@angular/forms';
import { Router, RouterLink } from '@angular/router';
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
import { Thema } from '../services/dtos/themenDtos';
import { EINWERFEN_TITEL, KETTEN_ICONS } from '../shared/fangkorb-texte';
import { FundstueckLinkzeileComponent } from '../shared/fundstueck-linkzeile/fundstueck-linkzeile.component';
import { RelativeTimePipe } from '../shared/pipes/relative-time.pipe';
import { MeilensteinHinweisService, meilensteinText } from '../meine-beitraege/meilenstein-hinweis.service';
import { EinwurfAktionenService } from './einwurf-aktionen.service';
import { FangkorbFilter, LEER_ANSTOSS, LEER_ANSTOSS_KNOPF } from './fangkorb-filter';
import { FundstueckAnzeige, fundstueckAnzeige } from './fundstueck-link';
import { GENUG_NACH, STAPEL_TEXTE, arbeitDerKarte, fundZeile, istFremdMitSatz, satzDerKarte, stapelKanten, stapelReihe, stufeDerKarte } from './fangkorb-stapel';
import { FundKarteComponent } from '../shared/stufen-bild/fund-karte.component';
import { FundArt, Stufe, stufenNummer } from '../shared/stufen-bild/stufen-bild';
import { StapelStufeService } from '../wegweiser/stapel-stufe.service';
import { BraunbrockenWeg } from '../services/einwurf.service';
import { BraunbrockenWegeComponent } from './braunbrocken-wege.component';
import { BRAUN_TEXTE, artDesEinwurfs } from './braunbrocken';

/** Höchstens so viele Themen auf der Fund-Karte; beim Einwerfen sind es höchstens zwei. */
const THEMEN_IM_BAND = 3;

/** Ab so vielen Zeichen (gut drei Zeilen) trägt der Text am Desktop die linke Spalte. */
const LANGER_TEXT_AB = 160;

/** Die eine Rückmeldung auf die letzte Handlung im Stapel (Bühnenregel: eine Stimme). */
interface StapelMoment {
  text: string;
  satz?: string;
  /** Neu erreichte Meilensteine, kurz im selben Moment (Sebastian 13.12.: „Meilensteine zeigen“). */
  meilenstein?: string;
}

/**
 * Der Stapel (Schalter `fangkorb_stapel`, Glossar „Stapel“): eine Karte nach der anderen,
 * eigene Einwürfe zuerst. Je Karte das Stufen-Bild (V3 „Form zum Ausfüllen“, Sebastian 17.12.2026):
 * der Fund als eigene kleine Fund-Karte mit leicht getöntem Kopfband und großem Icon im neutralen
 * Formular (Entwurf zettel6; darin „Mira hat etwas Gutes gefunden · vor 2 Std.“ und die Themen),
 * das Satzfeld als gestrichelte Blase bzw. der Satz als volle Blase und die Antwort als
 * gestrichelte Karte, darin ein gefüllter Knopf („Satz speichern“ oder „Antwort schreiben“).
 * Die Stufe meldet er dem Seitenkopf (StapelStufeService), damit die Bildzeile ihr folgt. Dazu leise
 * „Nicht für mich“ und „Später“ (Fundgold V1, Sebastian 17.12.2026). Nach GENUG_NACH erledigten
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
 * nichts in den Browser-Speicher. „Nicht für mich“ verwirft nicht, es legt nur für diese Runde weg.
 */
@Component({
  selector: 'app-fangkorb-stapel',
  standalone: true,
  imports: [NgFor, NgIf, ReactiveFormsModule, RouterLink, EinwilligungHinweisComponent, Cc0HinweisComponent, FundstueckLinkzeileComponent, RelativeTimePipe, FundKarteComponent, BraunbrockenWegeComponent],
  templateUrl: './fangkorb-stapel.component.html',
  styleUrls: ['./fangkorb-stapel.component.css'],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class FangkorbStapelComponent implements OnChanges, OnDestroy {
  /** Alle geladenen Einwürfe; Reihenfolge und Auswahl macht stapelReihe. */
  @Input({ required: true }) einwuerfe: readonly Einwurf[] = [];
  @Input({ required: true }) filter!: FangkorbFilter;
  /** Diese Karte zuerst (aus der Liste: „Was tun?“ an einem Braunbrocken); danach wie gewohnt. */
  @Input() zuerst: string | null = null;
  /** „Alle ansehen“: zur Liste mit Arbeitslisten und Filtern. */
  @Output() alleAnsehen = new EventEmitter<void>();
  @Output() einwerfen = new EventEmitter<void>();
  /** Ein Einwurf hat sich auf dem Server geändert (Satz, verworfen): Die Seite lädt neu. */
  @Output() geaendert = new EventEmitter<void>();

  readonly texte = STAPEL_TEXTE;
  readonly braunTexte = BRAUN_TEXTE;
  readonly einwerfenEmoji = KETTEN_ICONS.einwerfen;
  readonly einwerfenWort = EINWERFEN_TITEL;
  readonly satzLimit = SATZ_LIMIT;
  readonly consentHinweis = CONSENT_HINWEIS;
  readonly leerText = LEER_ANSTOSS;
  readonly leerKnopf = LEER_ANSTOSS_KNOPF;
  readonly hierFehltRoute = ROUTES.HIER_FEHLT_EINE_ANTWORT;
  readonly satz = new FormControl('', { nonNullable: true });

  karte: Einwurf | null = null;
  /** Ohne Karte, aber mit übersprungenen: „Du hast alle angesehen.“ */
  alleGesehen = false;
  genugFragen = false;
  /** Angedeutete Kanten unter der Karte (stapelKanten), Deko ohne Zahl; je Eintrag eine Kante. */
  kanten: readonly number[] = [];
  moment: StapelMoment | null = null;
  fehler: string | null = null;
  arbeitet = false;

  private readonly erledigt = new Set<string>();
  /** Braunbrocken, deren Zitat die Person in dieser Runde aufgedeckt hat; nur im Arbeitsspeicher. */
  private readonly gezeigt = new Set<string>();
  /** Braunbrocken, an denen in dieser Runde ein Weg gewählt ist: Weiter heißt dann erledigt. */
  private readonly wegGewaehlt = new Set<string>();
  /** Braunbrocken, die die Person in dieser Runde ignoriert hat. */
  private readonly ignoriert = new Set<string>();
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
  private readonly stapelStufe = inject(StapelStufeService);

  constructor() {
    stimme('fangkorb-stapel', 'tun', () => true, { imInhalt: true });
  }

  /**
   * Neue Daten (stilles Neuladen der Seite): Die Karte, an der die Person gerade ist, bleibt
   * stehen, solange sie noch im Stapel liegt; sonst wechselte sie unter dem Finger, etwa wenn
   * inzwischen ein neuerer Einwurf kam. Hat jemand anderes inzwischen einen Satz gespeichert,
   * bleibt bei getipptem Text die alte Fassung, damit das Feld nicht verschwindet.
   */
  ngOnChanges(changes?: SimpleChanges): void {
    if (changes?.['zuerst']?.currentValue) {
      // Ausdrücklich gewählt: diese Karte, auch wenn eine andere offen war
      this.karte = null;
    }
    const jetzt = this.karte;
    const neu = jetzt ? stapelReihe(this.einwuerfe, this.filter, this.ausser()).find((e) => e.id === jetzt.id) : undefined;
    if (jetzt && neu && !this.genugFragen) {
      const getippt = !!this.satz.value.trim() && arbeitDerKarte(neu) !== arbeitDerKarte(jetzt);
      this.karte = getippt ? jetzt : neu;
      this.kantenZaehlen();
      this.stufeMelden();
      this.cdr.markForCheck();
      return;
    }
    this.weiter(false);
  }

  get arbeit(): 'destillieren' | 'ausformulieren' | null {
    return this.karte ? arbeitDerKarte(this.karte) : null;
  }

  /** „Mira hat etwas Gutes gefunden“ bzw. „… hat Mist gefunden“: die Metazeile im Kopfband der Fund-Karte. */
  get fundZeile(): string {
    return fundZeile(this.von, this.fundArt);
  }

  /** Die Themen des Einwurfs, wie sie der Server schon liefert; ohne Themen kein Platz dafür. */
  get themen(): readonly Thema[] {
    return (this.karte?.themen ?? []).slice(0, THEMEN_IM_BAND);
  }

  /** Wer es abgelegt hat, wie auf den Karten der Liste; null, wenn der Server nichts dazu sagt. */
  get von(): string | null {
    const karte = this.karte;
    if (!karte || (!karte.submitted_by && karte.ist_eigener_einwurf == null)) {
      return null;
    }
    return karte.ist_eigener_einwurf ? 'Du' : karte.submitted_by_name || 'Mitglied';
  }

  /** Die Stufe der Karte; die Fund-Karte sagt sie an („Goldnugget. Stufe 1 von 3: Fund. …“). */
  get stufe(): Stufe {
    return this.karte ? stufeDerKarte(this.karte) : 'fund';
  }

  /** Die Art des Fundes: wählt, wer ablegt (Fundstück-Woche); ältere Funde sind Goldnuggets. */
  get fundArt(): FundArt {
    return artDesEinwurfs(this.karte);
  }

  /** Braunbrocken: Zitat verdeckt bis „Zeigen“, statt Satz und Antwort die fünf Wege. */
  get istBraun(): boolean {
    return this.fundArt === 'braun';
  }

  /** Ob das Zitat des Braunbrockens aufgedeckt ist (Goldnuggets: immer). */
  get zitatSichtbar(): boolean {
    return !this.istBraun || (!!this.karte && this.gezeigt.has(this.karte.id));
  }

  /** Ob an diesem Braunbrocken in dieser Runde schon ein Weg gewählt ist. */
  get braunErledigt(): boolean {
    return this.istBraun && !!this.karte && this.wegGewaehlt.has(this.karte.id);
  }

  /** Gerade ignoriert: Die Bestätigung trägt „Nächster Fund ›“, die leise Zeile entfällt. */
  get braunIgnoriert(): boolean {
    return this.braunErledigt && this.ignoriert.has(this.karte!.id);
  }

  /** „Zeigen“: das Zitat aufdecken; danach stehen die Wege da. */
  zitatZeigen(): void {
    if (!this.karte) {
      return;
    }
    this.gezeigt.add(this.karte.id);
    this.cdr.detectChanges();
    this.host.nativeElement.querySelector<HTMLElement>('.stapel-zitat')?.focus();
  }

  /** Ein Weg ist gewählt: Die Karte bleibt stehen (Bestätigung, Links), „Weiter“ legt sie dann weg. */
  wegGewaehltAm(weg: BraunbrockenWeg): void {
    if (this.karte) {
      this.wegGewaehlt.add(this.karte.id);
      if (weg === 'ignorieren') {
        this.ignoriert.add(this.karte.id);
      }
      this.cdr.markForCheck();
    }
  }

  /** Der Link als Kachel nur, wenn er die linke Spalte füllt: bei wenig Text und ohne Satz darunter. */
  get kachel(): boolean {
    return !this.langerText && this.arbeit === 'destillieren';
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

  /** „Später“ (bis 17.12.2026 „Überspringen“): nach hinten, nach „Noch einmal von vorn“ wieder da. */
  ueberspringen(): void {
    if (!this.karte || this.arbeitet) {
      return;
    }
    if (this.braunErledigt) {
      // Nach einem Weg: erledigt, nicht nur nach hinten gelegt; ein ignorierter ist für alle weg
      this.erledigt.add(this.karte.id);
      this.geschafft++;
      this.moment = null;
      this.weiter(true);
      this.geaendert.emit();
      return;
    }
    this.uebersprungen.add(this.karte.id);
    this.moment = null;
    this.weiter(true);
  }

  /**
   * „Nicht für mich“ (bis 17.12.2026 „Passt nicht“): legt die Karte für diese Runde weg, für alle gleich, auch für Admins.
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
    this.stapelStufe.melden(null);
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

  /** Wie viele Karten nach der aktuellen noch im Stapel liegen, als Kanten; ohne Karte keine. */
  private kantenZaehlen(): void {
    const karte = this.karte;
    const danach = karte && !this.genugFragen
      ? stapelReihe(this.einwuerfe, this.filter, this.ausser()).filter((einwurf) => einwurf.id !== karte.id).length
      : 0;
    const anzahl = stapelKanten(danach);
    if (anzahl !== this.kanten.length) {
      this.kanten = Array.from({ length: anzahl }, (_, i) => i);
    }
  }

  /**
   * Die Bildzeile im Seitenkopf folgt der obersten Karte: aktuell ist der Schritt nach ihrer Stufe
   * (ohne Satz der Satz, mit Satz die Antwort). Ohne Karte oder bei „Genug für heute?“ keine
   * Meldung, dann gilt der feste Wert der Seite.
   */
  private stufeMelden(): void {
    const karte = this.genugFragen ? null : this.karte;
    this.stapelStufe.melden(karte ? stufenNummer(stufeDerKarte(karte)) : null);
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
    const reihe = stapelReihe(this.einwuerfe, this.filter, this.ausser(), this.satzVorher);
    const gewuenscht = this.zuerst ? reihe.find((einwurf) => einwurf.id === this.zuerst) : undefined;
    this.zuerst = null;
    this.karte = gewuenscht ?? reihe[0] ?? null;
    this.alleGesehen = !this.karte && this.uebersprungen.size > 0;
    this.kantenZaehlen();
    this.stufeMelden();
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
