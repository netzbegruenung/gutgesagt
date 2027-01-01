import { ChangeDetectionStrategy, Component, DestroyRef, computed, effect, inject, input, linkedSignal, signal } from '@angular/core';
import { takeUntilDestroyed, toObservable, toSignal } from '@angular/core/rxjs-interop';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { Observable, combineLatest, merge, of, race, timer } from 'rxjs';
import { catchError, distinctUntilChanged, filter, ignoreElements, map, shareReplay, skip, switchMap, take, takeUntil, tap, timeout } from 'rxjs/operators';

import { AuthService } from '../auth/auth.service';
import { RING_DAUER_MS, RingMerker } from './ring-merker';
import { HaeppchenGeraet, einstiegsArt } from '../haeppchen/haeppchen-geraet';
import { UEBEN_PFAD } from '../ueben/ueben.component';
import { SearchComponent } from '../search/search.component';
import { SUCHFELD_FOKUS_FRAGMENT } from '../naechster-schritt/naechster-schritt';
import { TeamZeileComponent } from '../search-view/team-zeile.component';
import { START_WARTEZEIT_MS, SeitLetztemBesuchService } from '../seit-letztem-besuch/seit-letztem-besuch.service';
import { RECENT_CONTENT_TITEL, istFrisch } from '../recent-content/recent-content.component';
import type { NeuesArt } from '../seit-letztem-besuch/neues-liste';
import { TITEL_WOCHE, browserTag, kartenTitel } from '../saal-spruch/saal-spruch.component';
import { AnregungenService } from '../services/anregungen.service';
import { ContentService } from '../services/content.service';
import { FunktionenService } from '../services/funktionen.service';
import { EinwurfService } from '../services/einwurf.service';
import { HaeppchenService } from '../services/haeppchen.service';
import { MeineBeitraegeService } from '../services/meine-beitraege.service';
import { SaalSpruchHeute, SaalSpruchService } from '../services/saal-spruch.service';
import { UsageTrackingService } from '../services/usage-tracking.service';
import { stimme } from '../shared/buehne/buehne.service';
import { ROUTES } from '../shared/constants/app.constants';
import { mitNachladen } from '../shared/lade-wiederholung';
import { FORMULAR_PFAD, aussageParameter, SUCHTEXT_PARAM } from '../shared/formular-adresse';
import { vornameFuerDanke } from '../shared/vorname';
import { FrischerBeitrag, GESPRAECHE_HOECHSTENS, NetzAussage, beispiele, ganz, gespraeche, netzAussage } from './community';
import { EigeneZeile, eigeneZeile } from './deins';
import * as T from './start-einfach-texte';
import { HauptnavigationComponent } from '../shared/components/hauptnavigation/hauptnavigation.component';
import { StartBlaseComponent } from './start-blase.component';
import { StartGemerktComponent } from './start-gemerkt.component';
import { StartMerker } from './start-merker';
import { ErsteBegruessung } from '../shared/nach-und-nach';
import { StartNetzComponent } from './start-netz.component';
import { Ziel, zielWaehlen } from './weg';
import { GartenService } from '../garten/garten.service';
import { ALLE_THEMEN_MOTIVE, STANDARD_THEMEN, ReihenThema, themenReihe } from './themen-reihe';
import { AussageBlaseComponent } from '../shared/aussage-blase/aussage-blase.component';
import { ZeichenComponent } from '../shared/zeichen/zeichen.component';

/** So viele eigene Beiträge und Einwürfe liest „Deins“ (eine Seite, Höchstwert des Endpunkts). */
export const DEINS_SEITE = 100;

/** So viele neue Beiträge, nach Themen gemischt, fragt die Seite ab, für Gespräche, Netz und Beispiele (Höchstwert des Endpunkts). */
export const FRISCH_ANZAHL = 20;
/** Die Gespräche wählen nur aus den ersten (das Neueste je Thema zuerst); mehr als gezeigt, weil je Aussage nur eins steht. */
export const GESPRAECHE_AUS = 10;

/**
 * Ohne Konto wartet die sichtbare Suche so lange auf die Aussage des Tages. Kommt sie später, behält die
 * Suche ihren Platz, und die Aktion steht als Gespräch darunter, statt sich darüberzuschieben.
 */
export const AKTION_WARTEZEIT_MS = 250;

/** Ein Abruf für die Startseite: ein Fehler gilt als „nichts“, die Seite bleibt stehen. */
function still<V>(quelle: Observable<V>, leer: V): Observable<V> {
  return quelle.pipe(catchError(() => of(leer)));
}

/** Die eine Zeile in der Sprechblase: das Eigene oder „Üben“. */
export type BlasenZeile = EigeneZeile | { art: 'ueben'; text: string; uebenArt: string };

/** Am eigenen Tag der Aktion („Heute im Netz“) und nur, wenn die Suche dazu sicher Antworten hat. */
function istAktionstag(spruch: SaalSpruchHeute | null | undefined): boolean {
  return !!spruch && spruch.antworten === true && kartenTitel(spruch) !== TITEL_WOCHE;
}

/**
 * Die einfache Startseite (Schalter `start_einfach`, Startseiten-Check 13.12.2026,
 * Entscheidung Maintainer 13.12.: „Ja, hinter Schalter“). Regeln: drei Schriftstufen (Titel,
 * Text, Klein), eine Kartenebene, genau ein gefüllter Knopf mit Ring (zielWaehlen in weg.ts),
 * alles andere leise (Gefüllt = tun, Sebastian 16.12.2026). Reihenfolge (Startseite ruhiger,
 * 01.01.2027): oben die Sprechblase, mit Konto höchstens eine unterstrichene Zeile darin (Neues,
 * sonst ein wartendes Fundstück, sonst „Üben“); die Suche; darunter das Eigene (ab 900 px, am
 * Aktionstag und wenn jemand schon sucht auch am Handy) und das Team; die Themen; „Gemerkt“; ein
 * Gespräch (Aussage und Antwort als Sprechblasen) aus der Community, davor die „Aussage der
 * Woche“; bei dünner Datenlage Beispielaussagen (ab 900 px); der Weg zu den Anregungen. Am
 * Aktionstag ist die Aussage des Tages („Heute im Netz“) das Ziel.
 * Ab 900 px (Designrunde 15.12.2026, „BC3: Helle Öffnung“): oben eine Öffnung im zarten Grün über
 * die ganze Fensterbreite mit Begrüßung und Wegweiser, darunter alles in voller Inhaltsbreite. Was
 * nur dort steht, trägt `.nur-breit`, was nur am Handy steht, `.nur-schmal`; so ist die
 * Reihenfolge im DOM überall die sichtbare.
 * Serie, Spickzettel-Zahl, Saisonziel, Punkte und Level stehen hier nicht, nur unter
 * „Fortschritt“.
 *
 * Die Richtung merkt sich RichtungService (erst beim Tipp auf eine Perle). Der Wegweiser steht
 * immer da, ein „×“ gibt es seit 19.12.2026 nicht mehr (Entscheidung Maintainer: die Perlen sind die zentrale
 * Einstellung, wohin man sich bewegt). Nur das Neue meldet sich auf der Bühne (Rang `eigenes`).
 *
 * Gleich nach der ersten Einwilligung (Schalter nach_und_nach, ErsteBegruessung) steht für diesen
 * einen Besuch ein Begrüßungssatz in der Such-Karte, und unter der Themen-Reihe kommt nichts. Die
 * Blase trägt dann keinen Satz, immer ist die Suche das Ziel (zielSichtbar), und Aussage des Tages,
 * Eigenes und die Team-Zeile fehlen. Wechselt das Konto, endet das.
 */
@Component({
  selector: 'app-start-einfach',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [ZeichenComponent, AussageBlaseComponent, RouterLink, HauptnavigationComponent, SearchComponent, StartBlaseComponent, StartGemerktComponent, StartNetzComponent, TeamZeileComponent],
  templateUrl: './start-einfach.component.html',
  styleUrls: ['./start-einfach.component.css'],
  host: { '[class.zurueck]': 'sofort' },
})
export class StartEinfachComponent {
  /** Am Desktop mit Maus springt der Fokus beim Laden ins Suchfeld (search-view, AUTOFOKUS_MEDIEN). */
  readonly autofokus = input(false);
  private readonly erste = inject(ErsteBegruessung);
  /** Besuch gleich nach der ersten Einwilligung; beim Aufbau einmal gelesen und festgehalten. */
  protected readonly begruessung = signal(this.erste.anstehend());
  protected readonly keineSaetze: readonly string[] = [];
  readonly T = T;
  readonly uebenZiel = UEBEN_PFAD;
  readonly beitragenZiel = ROUTES.CONTRIBUTE;
  readonly anregungenZiel = '/anregungen';
  readonly ergebnisse = ROUTES.RESULT;
  readonly garten = ROUTES.GARTEN;
  readonly themaAdresse = ROUTES.THEMA;
  readonly alleThemenMotive = ALLE_THEMEN_MOTIVE;
  /** Platzhalter der Reihe, solange die Themen laden (unsichtbar). */
  readonly standardThemen = STANDARD_THEMEN;
  readonly kommentarFormular = FORMULAR_PFAD.commentary;

  private readonly geraet = inject(HaeppchenGeraet);
  private readonly neuesDienst = inject(SeitLetztemBesuchService);

  private readonly userInfo = toSignal(inject(AuthService).userInfo$, { initialValue: null });
  private readonly angemeldet$ = inject(AuthService).userInfo$.pipe(
    map((info) => (typeof info?.isAuthenticated === 'boolean' ? info.isAuthenticated : undefined)),
    distinctUntilChanged(),
  );
  /** undefined, solange nicht feststeht, ob jemand angemeldet ist. */
  readonly angemeldet = toSignal(this.angemeldet$);

  private readonly beitraegeDienst = inject(MeineBeitraegeService);
  private readonly einwurfDienst = inject(EinwurfService);
  private readonly merker = inject(StartMerker);

  /** Mit Konto die erste Seite der eigenen Beiträge; null ohne Konto, undefined solange sie lädt. */
  private readonly beitraege = toSignal(
    this.angemeldet$.pipe(
      switchMap((an) =>
        an === undefined
          ? of(undefined)
          : an
            ? this.eigenes(this.merker.mitStand('beitraege', this.beitraegeDienst.meineBeitraege(1, DEINS_SEITE)).pipe(map((s) => s.results ?? [])))
            : of(null),
      ),
    ),
  );
  /** Mit Konto die neuesten eigenen Einwürfe; wie `beitraege`. */
  private readonly einwuerfe = toSignal(
    this.angemeldet$.pipe(
      switchMap((an) =>
        an === undefined
          ? of(undefined)
          : an
            ? this.eigenes(this.merker.mitStand('einwuerfe', this.einwurfDienst.eigeneLaden(1, DEINS_SEITE)).pipe(map((s) => s.results ?? [])))
            : of(null),
      ),
    ),
  );
  private readonly sucheSteht = signal(false);
  private readonly frist = timer(START_WARTEZEIT_MS)
    .pipe(takeUntilDestroyed())
    .subscribe(() => {
      if (this.angemeldet() && this.besuch() === null) {
        this.neuesDienst.besuchAbgewartet = true;
      }
      if (this.angemeldet() !== false && !this.zielBereit()) {
        this.sucheHalten();
      }
    });
  private readonly kurzeFrist = combineLatest([timer(AKTION_WARTEZEIT_MS), this.angemeldet$.pipe(filter((an) => an !== undefined))])
    .pipe(take(1), takeUntilDestroyed())
    .subscribe(() => {
      if (this.wartetAufAktion()) {
        this.sucheHalten();
      }
    });
  private readonly besuchStand$ = inject(UsageTrackingService).besuchStand$;
  /** Die Antwort auf den Besuch kam nicht rechtzeitig (etwa nach einem Ausfall, RueckmeldungService fragt nach). */
  private besuchUeberfaellig = false;
  /** Vor `besuch`: `spaet()` muss noch sehen, was ohne diese Antwort in der Blase steht. */
  private readonly besuchSpaet = this.besuchStand$
    .pipe(filter((b) => b !== null && this.besuchUeberfaellig), take(1), takeUntilDestroyed())
    .subscribe(() => this.spaet());
  private readonly besuch = toSignal(this.besuchStand$, { initialValue: null });
  /**
   * Ob die Antwort auf den Besuch da ist (oder START_WARTEZEIT_MS um sind): Erst dann stehen
   * das Eigene und damit das Ziel fest; nichts springt unter dem Finger.
   */
  private readonly besuchGeklaert = toSignal(
    race(
      this.besuchStand$.pipe(filter((b) => b !== null), take(1)),
      timer(this.neuesDienst.besuchAbgewartet ? 0 : START_WARTEZEIT_MS).pipe(tap(() => (this.besuchUeberfaellig = true))),
    ).pipe(map(() => true)),
    { initialValue: false },
  );
  private readonly erledigt = toSignal(this.neuesDienst.erledigt$, { initialValue: new Set<NeuesArt>() });

  /**
   * undefined = lädt noch; nach START_WARTEZEIT_MS zählt es als nicht da, damit „Üben“ nicht spät
   * dazwischenrutscht. Nur nach einem Ausfall gilt die nachgeladene Antwort noch (nachAusfall).
   */
  private readonly woche = toSignal(this.nachAusfall(this.merker.mitStand('woche', inject(HaeppchenService).woche()), null, START_WARTEZEIT_MS));
  /**
   * undefined, solange sie lädt: Die Gespräche warten darauf, weil sie das erste wäre. Nach
   * START_WARTEZEIT_MS stehen sie ohne sie da; eine spätere Antwort gilt dann nicht mehr, damit
   * nichts umspringt. Nur nach einem Ausfall lädt sie nach (nachAusfall) und steht dann als Gespräch, nie als Ziel. Zurück auf der Seite gilt sofort der letzte Stand dieses Tages (nur im
   * Arbeitsspeicher, wie bei der Karte der alten Startseite); die neue Antwort zählt beim nächsten Mal.
   */
  /**
   * „Worum geht's?“: die fünf Themen mit den meisten Antworten aus der Gartenansicht (120 s Cache am
   * Server), sonst die feste Liste. undefined, solange sie lädt: Dann hält die Reihe nur ihren Platz,
   * damit darunter nichts springt. Nach START_WARTEZEIT_MS steht die feste Liste.
   */
  protected readonly themen = toSignal<ReihenThema[] | undefined>(
    this.nachAusfall(this.merker.mitStand('themen', inject(GartenService).beete().pipe(map((g) => themenReihe(g.beete)))), [...STANDARD_THEMEN], START_WARTEZEIT_MS),
  );
  private readonly spruch$ = this.spruchLaden().pipe(shareReplay({ bufferSize: 1, refCount: true }));
  private readonly spruch = toSignal(this.spruch$);
  private readonly recent$ = mitNachladen(
    this.merker
      .mitStand('frisch', inject(ContentService).getRecentContent(FRISCH_ANZAHL, true))
      .pipe(map((r): FrischerBeitrag[] => r?.results ?? [])),
    [],
  ).pipe(shareReplay({ bufferSize: 1, refCount: true }));
  /**
   * Umgekehrt wartet die Aussage des Tages als Gespräch höchstens START_WARTEZEIT_MS auf die Community
   * und steht dann allein da. Sonst (auch, wenn sie das Ziel ist) kommen die Gespräche, sobald sie geladen sind.
   * Ein zweiter Wert kommt nur nach einem Ausfall (mitNachladen): Er gilt auch, dort stand bis dahin nichts.
   */
  private readonly frisch = toSignal(
    merge(
      combineLatest([
        this.spruch$,
        merge(this.recent$, timer(START_WARTEZEIT_MS).pipe(map(() => null), takeUntil(this.recent$))),
      ]).pipe(
        filter(([spruch, beitraege]) => beitraege !== null || (!!spruch && !istAktionstag(spruch))),
        take(1),
        map(([, beitraege]) => beitraege ?? []),
      ),
      this.recent$.pipe(skip(1)),
    ),
  );

  /** Dieselbe Antwort für das Netz und die Beispiele, auch wenn sie für die Gespräche zu spät kam. */
  private readonly geladen = toSignal(this.recent$);

  /** Eigene Daten da: ohne Konto sofort, mit Konto nach Beiträgen und Einwürfen. Dann stehen Gruß und Wegweiser. */
  readonly bereit = computed(() => {
    const an = this.angemeldet();
    return (
      an === false ||
      (an === true && this.beitraege() !== undefined && this.einwuerfe() !== undefined && this.besuchGeklaert())
    );
  });

  /**
   * Mit Konto hängt die Zeile „Üben“ der Blase am Häppchen der Woche; sonst blitzte sie erst nach dem
   * Aufbau auf und schöbe die Suche nach unten. Höchstens START_WARTEZEIT_MS (nachAusfall).
   */
  private readonly wartetAufWoche = computed(
    () => this.angemeldet() === true && this.woche() === undefined && (this.begruessung() || (!this.aktionstag() && !this.vorUeben())),
  );
  /** Dazu die Aussage des Tages (höchstens START_WARTEZEIT_MS): Dann steht das Ziel fest und springt nicht mehr. */
  readonly zielBereit = computed(() => this.bereit() && this.spruch() !== undefined && !this.wartetAufWoche());
  /**
   * Ohne Konto ist die Suche das Ziel, wenn die Aussage des Tages (noch unterwegs) keine Aktion ist. So
   * lange, höchstens AKTION_WARTEZEIT_MS, hält die ganze Öffnung ihren Platz: Am Aktionstag ist sie flacher.
   */
  readonly wartetAufAktion = computed(
    // Roh: nur ohne Konto, und ohne Konto gibt es keine Begrüßung
    () => this.angemeldet() === false && this.spruch() === undefined && this.ziel() === 'suche' && !this.schonGesucht(),
  );
  /**
   * Mit Konto hält die Suchkarte bis dahin nur ihren Platz, höchstens START_WARTEZEIT_MS: Sonst stünde
   * sie erst oben, und die Zeile der Blase schöbe sie nach unten. Ohne Konto nur, solange das Ziel offen ist (etwa „Üben“
   * nach dem Kopieren), und höchstens AKTION_WARTEZEIT_MS auf die Aussage des Tages. Sie bleibt fokussierbar; wer schon tippt, sieht sie sofort.
   */
  readonly sucheWartet = computed(
    // Roh (ziel() === null): ob die Wahl schon gefallen ist, auch beim Begrüßungs-Besuch
    () => !this.zielBereit() && !this.sucheSteht() && (this.angemeldet() !== false || this.ziel() === null || this.wartetAufAktion()),
  );

  /**
   * Bis dahin hält auch die Sprechblase nur ihren Platz: Mit Konto hängt er daran, ob eine Zeile in der Blase steht oder der
   * Wegweiser kommt. Sie erscheint dann mit dem Ziel und der Suche zusammen, nicht vor ihnen.
   */
  readonly obenWartet = computed(() => !this.bereit() || this.sucheWartet());

  /** Die eine eigene Zeile (Neues, Fundstück oder „Deins ansehen“); null ohne Konto und bei der Begrüßung. */
  readonly eigene = computed(() =>
    this.angemeldet() === true && this.bereit() && !this.begruessung()
      ? eigeneZeile(this.besuch(), this.erledigt(), this.beitraege() ?? [], this.einwuerfe() ?? [])
      : null,
  );
  /** Neues und Fundstück stehen in der Blase vor „Üben“, „Deins ansehen“ erst danach. */
  private readonly vorUeben = computed(() => {
    const e = this.eigene();
    return !!e && e.art !== 'deins';
  });

  /** Das Häppchen dieser Woche für die Karte „Üben“; null ohne Häppchen. */
  readonly ueben = computed(() => {
    const woche = this.woche();
    if (!woche || woche.haeppchen.length === 0) {
      return null;
    }
    const verfuegbar = woche.haeppchen.map((h) => h.art);
    const erledigt = this.geraet.erledigt(woche.woche);
    const spaeter = this.geraet.spaeter(woche.woche);
    const geschafft = !spaeter && verfuegbar.every((a) => erledigt.includes(a));
    const art = einstiegsArt(verfuegbar, erledigt, spaeter) ?? verfuegbar[0];
    const h = woche.haeppchen.find((x) => x.art === art) ?? woche.haeppchen[0];
    return { geschafft, art, satz: T.uebenSatz(h.inhalt.masche || T.ART_NAME[h.art]), aussage: h.inhalt.aussage };
  });

  readonly ziel = computed<Ziel | null>(() => {
    if (this.schonGesucht()) {
      return 'suche';
    }
    if (!this.bereit()) {
      return null;
    }
    const ziel = zielWaehlen({
      aktion: this.aktionstag(),
      heute:
        this.angemeldet() === true &&
        (this.gehalten()?.heute || !this.vorUeben()) &&
        !!this.spruch() &&
        this.spruch()?.antworten !== false &&
        !this.spruchSpaet(),
    });
    // Solange die Aussage des Tages lädt, steht die Suche schon als Ziel da, wenn sie es ohne sie wäre:
    // Dann ändert sich nur am Aktionstag noch etwas
    return this.zielBereit() || (ziel === 'suche' && !this.wartetAufWoche()) ? ziel : null;
  });

  /**
   * Das Ziel, wie die Seite es zeigt: Beim Begrüßungs-Besuch ist es immer die Suche. Die Wahl
   * selbst (ziel, weg.ts) bleibt.
   */
  readonly zielSichtbar = computed<Ziel | null>(() => (this.begruessung() ? 'suche' : this.ziel()));

  /**
   * Was beim ersten zu späten Wert oben stand: die Zeile der Blase (auch keine) und ob die Aussage
   * des Tages das Ziel war. Bleibt für diesen Besuch (spaet()); null, solange alles rechtzeitig kam.
   */
  private readonly gehalten = signal<{ zeile: BlasenZeile | null; heute: boolean } | null>(null);
  /**
   * Das Eigene steht auch am Handy unter der Suche: am Aktionstag, wenn jemand schon sucht und wenn
   * es zu spät kam, um noch in die Blase zu dürfen.
   */
  readonly eigeneUnten = computed(() => {
    const oben = this.gehalten();
    const eigene = this.eigene();
    return (
      !this.begruessung() &&
      (this.ziel() === 'aktion' || this.schonGesucht() || (!!oben && !!eigene && eigene.text !== oben.zeile?.text))
    );
  });
  /**
   * Die eine Zeile der Gruß-Blase: das Neue oder das Fundstück, sonst „Üben“ (das Häppchen der Woche
   * ist noch nicht geschafft, weder Aktionstag noch jemand, der schon sucht), sonst „Deins ansehen“.
   */
  readonly zeileInBlase = computed<BlasenZeile | null>(() => {
    const z = this.zielSichtbar();
    if (this.angemeldet() !== true || z === null) {
      return null;
    }
    const gehalten = this.gehalten();
    if (gehalten) {
      return gehalten.zeile;
    }
    const eigene = this.eigeneUnten() ? null : this.eigene();
    if (eigene && eigene.art !== 'deins') {
      return eigene;
    }
    const u = this.ueben();
    return u && !u.geschafft && z !== 'aktion' && !this.schonGesucht() ? { art: 'ueben', text: u.satz, uebenArt: u.art } : eigene;
  });

  /**
   * Ob die Aussage des Tages das Ziel ist: nur am Tag der Aktion („Heute im Netz“, nicht „Aussage
   * der Woche“) und nur, wenn die Suche dazu Antworten hat. Wer schon sucht, behält das Feld
   * (schonGesucht); dann steht sie als Gespräch darunter.
   */
  readonly aktionstag = computed(() => istAktionstag(this.spruch()) && !this.schonGesucht() && !this.spruchSpaet());
  /** Die Aussage des Tages kam erst nach einem Ausfall. */
  private readonly spruchSpaet = signal(false);
  /**
   * Die Suche ist das Ziel für diesen Aufruf: Sie wurde angefasst, als noch keine Karte darüber stand,
   * jemand kam über einen Link ins Suchfeld (`#suchen`), oder das Ziel stand zu spät fest.
   */
  private readonly schonGesucht = signal(false);
  readonly heute = computed(() => {
    const s = this.spruch();
    return s
      ? {
          // Ein Emoji am Anfang des Anlasses bleibt beim Wort danach
          titel: kartenTitel(s).replace(/:$/, '').replace(/(\p{Extended_Pictographic}\uFE0F?) /u, '$1\u00a0'),
          spruch: s.spruch,
          ohneAntwort: s.antworten === false,
          suche: { [SUCHTEXT_PARAM]: s.spruch },
          beitragen: aussageParameter(null, s.spruch),
        }
      : null;
  });

  /** Sonst ist sie das erste Gespräch; als Ziel-Karte steht sie nicht noch einmal darunter (roh: Gespräche gibt es bei der Begrüßung nicht). */
  readonly heuteGespraech = computed(() => (this.aktionstag() || this.ziel() === 'heute' ? null : this.heute()));

  /**
   * Beide Abrufe beantwortet (oder die Wartezeit um): Erst dann stehen Gespräche und Beispiele da. Kann
   * die Zeile „Üben“ noch über ihnen erscheinen, warten sie auch auf das Häppchen der Woche. Nie vor
   * der Suche: Sonst rutschten sie unter dem Eigenen weg.
   */
  readonly untenBereit = computed(
    () => !this.sucheWartet() && this.spruch() !== undefined && this.frisch() !== undefined && !this.wartetAufWoche(),
  );
  /** Gespräche aus der Community, nie mit der Aussage des Tages; steht die als Gespräch davor, ist es eins weniger. */
  readonly community = computed(() => {
    const heute = this.spruch();
    return this.untenBereit()
      ? gespraeche((this.frisch() ?? []).slice(0, GESPRAECHE_AUS), heute ? [heute.spruch] : [], GESPRAECHE_HOECHSTENS - (this.heuteGespraech() ? 1 : 0))
      : [];
  });
  /**
   * „Frisch“ nur, wenn etwas Gezeigtes höchstens FRISCH_TAGE alt ist (wie recent-content); die
   * Aussage des Tages ist es immer. Steht sie allein da, heißt der Bereich wie sie.
   */
  readonly gespraecheTitel = computed(() => {
    const community = this.community();
    if (community.length === 0) {
      return this.heuteGespraech()?.titel ?? '';
    }
    return RECENT_CONTENT_TITEL[this.heuteGespraech() || community.some((g) => istFrisch(g.created)) ? 'frisch' : 'zuletzt'];
  });

  /**
   * Begrüßung in der großen Sprechblase (StartBlaseComponent): mit Konto der Vorname, sonst der
   * Slogan und wer dahintersteht. Am Handy gibt es die Blase ohne Konto, wo `slogan` es sagt, und mit
   * Konto, wenn sie eine Zeile trägt (`zeileInBlase`); sonst steht dort der Titel als Zeile unter dem Wegweiser. Bis
   * `obenWartet` vorbei ist, hält sie nur ihren Platz (`.wartet`), damit nicht erst der Slogan und dann der Name dasteht.
   */
  readonly gruss = computed(() => {
    const info = this.userInfo();
    const vorname = info?.isAuthenticated ? vornameFuerDanke(info.userName) : null;
    return vorname
      ? { titel: T.hallo(vorname), saetze: T.HALLO_SATZ, absender: false }
      : { titel: T.SLOGAN, saetze: T.SLOGAN_SATZ, absender: true };
  });

  /**
   * Beispielaussagen (nur ab 900 px, unter den Gesprächen): bei dünner Datenlage, also weniger als
   * zwei ganzen Gesprächen, damit unten keine Leerfläche bleibt und Neue einen Einstieg haben.
   */
  readonly zeigtBeispiele = computed(
    () =>
      this.untenBereit() &&
      this.bereit() &&
      this.beispiele().length > 0 &&
      this.community().filter(ganz).length + (this.heuteGespraech() ? 1 : 0) < GESPRAECHE_HOECHSTENS,
  );
  readonly beispiele = computed(() =>
    // Ohne die Aussagen aller geladenen Beiträge
    beispiele([this.spruch()?.spruch, ...(this.geladen() ?? []).map((b) => b.aussage?.text)]).map((b) => ({
      ...b,
      suche: { [SUCHTEXT_PARAM]: b.text },
    })),
  );

  /** Ob es Anregungen gibt; erst gefragt, wenn oben alles steht. undefined, solange das offen ist. */
  readonly anregungenDa = toSignal(this.anregungen());
  /**
   * Die Aussage für das Netz ganz unten, sobald alles darüber steht (auch der Link zu den
   * Anregungen): Vorher stünde es zu weit oben und lüde zu früh. Der erste Stand bleibt, damit unten
   * nichts umspringt.
   */
  readonly netz = linkedSignal<NetzAussage | null, NetzAussage | null>({
    source: () =>
      !this.begruessung() && this.untenBereit() && this.zielBereit() && this.woche() !== undefined && this.anregungenDa() !== undefined
        ? netzAussage(this.spruch()?.spruch, this.community(), this.geladen() ?? [])
        : null,
    computation: (neu, vorher) => vorher?.value ?? neu,
  });

  /** Ob die Blase Neues zeigt: Nur das ruft auf der Bühne, ein wartendes Fundstück allein nicht. */
  private readonly neuesOben = computed(() => this.zeileInBlase()?.art === 'neues');
  /**
   * Rang auf der Bühne: nur das Neue. Die Ziele der Richtungen, Suche und Fundstück rufen nicht, damit
   * nichts auf Dauer Einladungen und die Neu-Punkte an der Navigation zurückhält (wie der Neu-Punkt,
   * BuehneService.leise).
   */
  private readonly ring = stimme(
    'start-ziel',
    () => (this.neuesOben() ? 'eigenes' : null),
    // Roh: Die Stimme steht erst, wenn die Wahl gefallen ist
    () => this.ziel() !== null,
    { imInhalt: true },
  );

  private readonly ringMerker = inject(RingMerker);
  /** Der Ring ruft nur einmal je App-Start: einmal Puls, dann ruhiger Schein, nach RING_DAUER_MS oder erster Berührung weg. */
  readonly ringZeigen = computed(() => !this.ringMerker.vorbei());

  /** Bei der Rückkehr steht oben alles schon im ersten Bild: Dann blendet nichts ein (CSS `.zurueck`). */
  protected readonly sofort: boolean;

  constructor() {
    if (this.begruessung()) {
      inject(DestroyRef).onDestroy(() => this.erste.anstehend.set(false));
      // Anderes Konto oder abgemeldet, während die Seite offen ist: Die Begrüßung galt nicht ihm
      inject(AuthService)
        .userInfo$.pipe(
          filter((info) => typeof info?.isAuthenticated === 'boolean'),
          map((info) => (info?.isAuthenticated ? info.userId : null)),
          distinctUntilChanged(),
          skip(1),
          takeUntilDestroyed(),
        )
        .subscribe(() => this.begruessung.set(false));
    }
    effect((onCleanup) => {
      if (!this.ringZeigen()) return;
      const ende = () => this.ringMerker.beenden();
      const timer = setTimeout(ende, RING_DAUER_MS);
      const ereignisse = ['scroll', 'pointerdown', 'keydown'] as const;
      ereignisse.forEach((e) => window.addEventListener(e, ende, { passive: true, once: true }));
      onCleanup(() => {
        clearTimeout(timer);
        ereignisse.forEach((e) => window.removeEventListener(e, ende));
      });
    });
    this.sofort = this.bereit() && !this.sucheWartet();
    // Was in diesem App-Start gesehen ist, gilt je Konto (nach abgelaufener Sitzung ohne Neuladen)
    inject(AuthService)
      .userInfo$.pipe(
        map((info) => (info?.isAuthenticated ? info.userId : null)),
        filter((kennung): kennung is string => !!kennung),
        distinctUntilChanged(),
        takeUntilDestroyed(),
      )
      .subscribe((kennung) => this.neuesDienst.fuer(kennung));
    // Was oben gehalten wird, galt dem bisherigen Konto
    inject(AuthService)
      .userInfo$.pipe(
        map((info) => (info?.isAuthenticated ? info.userId : null)),
        distinctUntilChanged(),
        skip(1),
        takeUntilDestroyed(),
      )
      .subscribe(() => this.gehalten.set(null));
    // „Zur Suche“, „Antwort finden“: Wer das antippt, will suchen; den Fokus setzt SearchViewComponent
    inject(ActivatedRoute)
      .fragment.pipe(
        filter((fragment) => fragment === SUCHFELD_FOKUS_FRAGMENT),
        takeUntilDestroyed(),
      )
      .subscribe(() => this.schonGesucht.set(true));
  }

  /** Tipp oder Eingabe im Suchfeld, bevor alles steht: Danach schiebt sich nichts mehr darüber. */
  sucheBeruehrt(): void {
    if (!this.zielBereit()) {
      this.sucheHalten();
    }
  }

  /**
   * Eigene Daten für „Deins“. Kommen sie erst nach einem Ausfall, während die Suche das Ziel ist,
   * behält sie ihren Platz: Das Eigene steht dann darunter und schiebt niemandem das Feld weg.
   */
  private eigenes<V>(quelle: Observable<V[]>): Observable<V[]> {
    return mitNachladen(quelle, []).pipe(
      map((werte, i) => {
        if (i > 0) {
          this.spaet();
        }
        return werte;
      }),
    );
  }

  /**
   * Der erste Wert wie `still` (ein Fehler gilt als `leer`; mit `frist` nach so vielen ms auch die
   * fehlende Antwort), danach lädt die Quelle nach einem Fehler von selbst nach (mitNachladen). Eine
   * nachgeladene Antwort gilt dann auch; eine bloß langsame nach der Frist nicht, damit nichts umspringt.
   */
  private nachAusfall<V>(quelle: Observable<V>, leer: V, frist?: number, spaet = () => this.spaet()): Observable<V> {
    return new Observable<V>((abonnent) => {
      let offen = true;
      let nr = 0;
      const zeit = frist === undefined ? undefined : timer(frist).subscribe(() => {
        offen = false;
        abonnent.next(leer);
      });
      const abo = mitNachladen(quelle, leer).subscribe({
        next: (wert) => {
          if (offen) {
            offen = false;
            zeit?.unsubscribe();
            abonnent.next(wert);
          } else if (nr > 0) {
            spaet();
            abonnent.next(wert);
          }
          nr++;
        },
        complete: () => abonnent.complete(),
      });
      return () => {
        zeit?.unsubscribe();
        abo.unsubscribe();
      };
    });
  }

  /**
   * Kommt etwas erst nach einem Ausfall, bleibt für diesen Besuch, was oben schon steht: In eine
   * leere Blase kommt nichts mehr nach, eine Zeile wird weder getauscht noch entfernt, und die
   * Aussage-Karte über der Suche (`heute`) bleibt. Neues Eigenes steht dann unter der Suche. Muss
   * laufen, bevor der späte Wert ankommt.
   */
  private spaet(): void {
    const ziel = this.zielSichtbar();
    if (ziel !== 'suche' && ziel !== 'heute') {
      return;
    }
    const zeile = this.zeileInBlase();
    if (!zeile && ziel === 'suche') {
      this.sucheHalten();
    }
    this.gehalten.set({ zeile, heute: ziel === 'heute' });
  }

  private sucheHalten(): void {
    this.sucheSteht.set(true);
    this.schonGesucht.set(true);
  }

  /** Ob es Anregungen gibt (Schalter, Liste); Fehler oder zu späte Antwort heißen nein. */
  private anregungen(): Observable<boolean> {
    const funktionen = inject(FunktionenService);
    const dienst = inject(AnregungenService);
    // Ein Signal aus beidem: Nach der Begrüßung (Kontowechsel) ändert sich `untenBereit` nicht mehr
    return toObservable(computed(() => this.untenBereit() && !this.begruessung())).pipe(
      filter(Boolean),
      take(1),
      switchMap(() =>
        this.merker
          .mitStand(
            'anregungen',
            funktionen.stand$('anregungen').pipe(
              switchMap((an) => (an === false ? of(null) : dienst.liste(null, 1))),
              map((liste) => !!liste?.length),
              timeout({ first: START_WARTEZEIT_MS }),
              take(1),
            ),
          )
          .pipe(catchError(() => of(false))),
      ),
    );
  }

  private spruchLaden(): Observable<SaalSpruchHeute | null> {
    const tag = browserTag();
    const neu$ = inject(SaalSpruchService)
      .heute()
      .pipe(tap((spruch) => (this.neuesDienst.saalSpruchGemerkt = { tag, spruch })));
    const gemerkt = this.neuesDienst.saalSpruchGemerkt;
    return gemerkt?.tag === tag
      ? merge(of(gemerkt.spruch), still(neu$, null).pipe(ignoreElements()))
      : this.nachAusfall(neu$, null, START_WARTEZEIT_MS, () => {
          // Nachgeladen ist sie nie mehr das Ziel, sondern steht als Gespräch darunter
          this.spruchSpaet.set(true);
          this.spaet();
        });
  }

  /**
   * Tipp auf das Neue: Seine Zahlen gelten als gesehen. Nicht beim Öffnen in einem neuen Tab oder
   * Fenster (Strg, Cmd, Umschalt): Dann bleibt diese Seite, wie sie ist.
   */
  neuesGesehen(arten: NeuesArt[], klick: MouseEvent): void {
    if (klick.ctrlKey || klick.metaKey || klick.shiftKey) {
      return;
    }
    arten.forEach((a) => this.neuesDienst.erledigen(a));
  }

  /** „1 Fundstück“: Zahl und Wort brechen nicht auseinander (Anlass Startseite am Handy, 16.12.2026). */
  ohneUmbruch(text: string): string {
    return text.replace(/(\d+) /g, '$1 ');
  }
}
