import { ChangeDetectionStrategy, Component, DestroyRef, computed, effect, inject, input, linkedSignal, signal, viewChild } from '@angular/core';
import { takeUntilDestroyed, toObservable, toSignal } from '@angular/core/rxjs-interop';
import { NgTemplateOutlet } from '@angular/common';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { Observable, combineLatest, merge, of, race, timer } from 'rxjs';
import { catchError, distinctUntilChanged, filter, ignoreElements, map, shareReplay, skip, switchMap, take, takeUntil, tap } from 'rxjs/operators';

import { AuthService } from '../auth/auth.service';
import { RING_DAUER_MS, RingMerker } from './ring-merker';
import { HaeppchenGeraet, einstiegsArt } from '../haeppchen/haeppchen-geraet';
import { UEBEN_PFAD } from '../ueben/ueben.component';
import { SearchComponent } from '../search/search.component';
import { SUCHFELD_FOKUS_FRAGMENT } from '../naechster-schritt/naechster-schritt';
import { UebergangService } from '../netz/uebergang';
import { RasterDaten } from '../start-raster/raster';
import { RasterMerker } from '../start-raster/raster-merker';
import { StartRasterComponent } from '../start-raster/start-raster.component';
import { TeamZeileComponent } from '../search-view/team-zeile.component';
import { START_WARTEZEIT_MS, SeitLetztemBesuchService } from '../seit-letztem-besuch/seit-letztem-besuch.service';
import { RECENT_CONTENT_TITEL, istFrisch } from '../recent-content/recent-content.component';
import type { NeuesArt } from '../seit-letztem-besuch/neues-liste';
import { TITEL_WOCHE, browserTag, kartenTitel } from '../saal-spruch/saal-spruch.component';
import { ContentService } from '../services/content.service';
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
import { deinsBauen, neuesZeile } from './deins';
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

/** So viele eigene Beiträge und Einwürfe liest die Karte „Deins“ (eine Seite, Höchstwert des Endpunkts). */
export const DEINS_SEITE = 100;

/** So viele neue Beiträge, nach Themen gemischt, fragt die Seite ab, für Gespräche und Raster zusammen (Höchstwert des Endpunkts). */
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

/** Am eigenen Tag der Aktion („Heute im Netz“) und nur, wenn die Suche dazu sicher Antworten hat. */
function istAktionstag(spruch: SaalSpruchHeute | null | undefined): boolean {
  return !!spruch && spruch.antworten === true && kartenTitel(spruch) !== TITEL_WOCHE;
}

/**
 * Die einfache Startseite (Schalter `start_einfach`, Startseiten-Check 13.12.2026,
 * Entscheidung Maintainer 13.12.: „Ja, hinter Schalter“). Regeln: drei Schriftstufen (Titel,
 * Text, Klein), eine Kartenebene, genau ein gefüllter Knopf mit Ring (zielWaehlen in weg.ts),
 * alles andere leise. Die Ziel-Karte ist weiß, angehoben (Stufe 2); Gelb ist keine eigene
 * Bedeutung mehr, nur die Knopffarbe auf dunklem Grund (Gefüllt = tun, Sebastian 16.12.2026). Oben der Wegweiser (Finden ·
 * Üben · Mitschreiben, Entwurf 17.12.2026; das Ziel folgt der gewählten Richtung) statt Willkommen und „Dein nächster Schritt“; mit Konto die
 * Karte „Deins“ (Wirkungs-Echo zuerst; nach „Ansehen“ bis zum nächsten App-Start unter der Suche) und „Seit deinem letzten Besuch“ als eine Zeile nur mit
 * Eigenem; unter der Suche die stille Team-Zeile; darunter ein Gespräch (Aussage und Antwort als
 * Sprechblasen) aus der Community, davor die „Aussage der Woche“. Am Aktionstag ist die Aussage des
 * Tages („Heute im Netz“) das Ziel; „Deins“ und „Seit deinem letzten Besuch“ stehen dann unter der Suche.
 * Ab 900 px (Designrunde 15.12.2026, „BC3: Helle Öffnung“): oben eine Öffnung im zarten Grün über
 * die ganze Fensterbreite mit Begrüßung und Wegweiser, auf ihrer Unterkante die Ziel-Karte, darunter
 * alles in voller Inhaltsbreite: die Suche (wenn nicht das Ziel) als Streifen, zwei Gespräche
 * nebeneinander, das Raster (start-raster/, am Handy einspaltig) und bei dünner Datenlage Beispielaussagen. Was nur dort steht, trägt `.nur-breit`, was nur am Handy
 * steht, `.nur-schmal`; so ist die Reihenfolge im DOM überall die sichtbare.
 * Serie, Spickzettel-Zahl, Saisonziel, Punkte und Level stehen hier nicht, nur unter
 * „Fortschritt“.
 *
 * Die Richtung merkt sich RichtungService (erst beim Tipp auf eine Perle). Der Wegweiser steht
 * immer da, ein „×“ gibt es seit 19.12.2026 nicht mehr (Entscheidung Maintainer: die Perlen sind die zentrale
 * Einstellung, wohin man sich bewegt). Nur „Deins“ mit Neuem meldet sich auf der Bühne (Rang `eigenes`);
 * spricht eine andere Stimme, bleibt der Knopf gefüllt, nur der Ring fällt weg.
 *
 * Gleich nach der ersten Einwilligung (Schalter nach_und_nach, ErsteBegruessung) steht für diesen
 * einen Besuch ein Begrüßungssatz in der Such-Karte, und unter der Themen-Reihe kommt nichts. Die
 * Blase trägt dann keinen Satz, immer ist die Suche das Ziel (zielSichtbar), und Aussage des Tages,
 * „Deins“, „Seit deinem letzten Besuch“ und die Team-Zeile fehlen. Wechselt das Konto, endet das.
 */
@Component({
  selector: 'app-start-einfach',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [ZeichenComponent, AussageBlaseComponent, NgTemplateOutlet, RouterLink, HauptnavigationComponent, SearchComponent, StartBlaseComponent, StartGemerktComponent, StartNetzComponent, StartRasterComponent, TeamZeileComponent],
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
  readonly meineBeitraege = ROUTES.MEINE_BEITRAEGE;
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
  /**
   * Am Handy steht „Deins“ in der Sprechblase statt als eigene Karte unter einer Gruß-Zeile, solange
   * es das Ziel ist (Entscheidung Maintainer 16.12.2026, Variante A). Ab 900 px bleibt die Karte.
   */
  readonly deinsInBlase = computed(() => this.angemeldet() === true && this.zielSichtbar() === 'deins' && !!this.deins());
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
  private readonly besuch = toSignal(this.besuchStand$, { initialValue: null });
  /**
   * Ob die Antwort auf den Besuch da ist (oder START_WARTEZEIT_MS um sind): Erst dann stehen
   * „Deins“ (Danke), die Zeile „Seit…“ und damit das Ziel fest; nichts springt unter dem Finger.
   */
  private readonly besuchGeklaert = toSignal(
    race(
      this.besuchStand$.pipe(filter((b) => b !== null), take(1)),
      timer(this.neuesDienst.besuchAbgewartet ? 0 : START_WARTEZEIT_MS).pipe(tap(() => (this.besuchUeberfaellig = true))),
    ).pipe(map(() => true)),
    { initialValue: false },
  );
  /** Die Antwort auf den Besuch kam nicht rechtzeitig (etwa nach einem Ausfall, RueckmeldungService fragt nach). */
  private besuchUeberfaellig = false;
  private readonly besuchSpaet = this.besuchStand$
    .pipe(filter((b) => b !== null && this.besuchUeberfaellig), take(1), takeUntilDestroyed())
    .subscribe(() => this.spaet());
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
  /** Auf dem direkten Rückweg von einer umgedrehten Kachel sofort der Stand von vorher (RasterMerker). */
  protected readonly gemerkt = inject(RasterMerker).fuer(inject(UebergangService).rueckwegVon);
  private readonly recent$ = this.gemerkt ? of(this.gemerkt.beitraege) : mitNachladen(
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

  /** Dieselbe Antwort für das Raster, auch wenn sie für die Gespräche zu spät kam: Darunter springt nichts um. */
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
   * Mit Konto hängt der Üben-Knopf der Blase am Häppchen der Woche; sonst blitzte er erst nach dem Aufbau
   * auf und schöbe die Suche nach unten. Höchstens START_WARTEZEIT_MS (nachAusfall).
   */
  private readonly wartetAufWoche = computed(
    () => this.angemeldet() === true && this.woche() === undefined && (this.begruessung() || (!this.aktionstag() && !this.deins())),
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
   * sie erst oben und rutschte unter „Deins“. Ohne Konto nur, solange das Ziel offen ist (etwa „Üben“
   * nach dem Kopieren), und höchstens AKTION_WARTEZEIT_MS auf die Aussage des Tages. Sie bleibt fokussierbar; wer schon tippt, sieht sie sofort.
   */
  readonly sucheWartet = computed(
    // Roh (ziel() === null): ob die Wahl schon gefallen ist, auch beim Begrüßungs-Besuch
    () => !this.zielBereit() && !this.sucheSteht() && (this.angemeldet() !== false || this.ziel() === null || this.wartetAufAktion()),
  );

  /**
   * Bis dahin hält auch die Sprechblase nur ihren Platz: Mit Konto hängt er daran, ob „Deins“ in der Blase steht oder der
   * Wegweiser kommt. Sie erscheint dann mit dem Ziel und der Suche zusammen, nicht vor ihnen.
   */
  readonly obenWartet = computed(() => !this.bereit() || this.sucheWartet());

  readonly deins = computed(() => {
    if (this.angemeldet() !== true || !this.bereit()) {
      return null;
    }
    const besuch = this.besuch();
    return deinsBauen(
      this.beitraege() ?? [],
      this.einwuerfe() ?? [],
      { gepostet: besuch?.neu_oeffentlich_gepostet, danke: besuch?.neu_danke },
    );
  });

  readonly neues = computed(() =>
    this.angemeldet() === true && this.bereit() && !this.begruessung()
      ? neuesZeile(this.besuch(), this.erledigt(), new Set<NeuesArt>(this.deins()?.zeigt ?? []))
      : null,
  );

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
    // Nach „Ansehen“ steht „Deins“ unter der Suche; das Ziel ist dann die Aussage des Tages oder die Suche
    const ziel = zielWaehlen({
      aktion: this.aktionstag(),
      deins: !!this.deins() && !this.deinsUnten(),
      heute: this.angemeldet() === true && !!this.spruch() && this.spruch()?.antworten !== false && !this.spruchSpaet(),
      neues: !!this.neues(),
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
   * Üben als Primärknopf der Gruß-Blase, wenn es die nächste Aktion ist (Navigation v1.9.0): mit Konto, das
   * Häppchen der Woche ist noch nicht geschafft, und weder der Aktionstag noch „Deins“ tragen die Blase. Der
   * Knopf ist hell (kein zweites Neongelb neben dem Band der Suche am Handy).
   */
  readonly uebenInBlase = computed(() => {
    const u = this.ueben();
    const z = this.zielSichtbar();
    return this.angemeldet() === true && !!u && !u.geschafft && z !== null && z !== 'aktion' && z !== 'deins' && !this.schonGesucht() ? u : null;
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
  /** „Deins“ wurde in diesem App-Start schon angesehen und rückt unter die Suche (Entscheidung Maintainer 15.12.2026). */
  private readonly deinsUnten = computed(() => this.deinsSchonGesehen() && !!this.deins());
  /** Stand beim Öffnen der Seite: Der Tipp auf „Ansehen“ ordnet sie nicht um, bevor sie verlassen ist. */
  private readonly deinsSchonGesehen = signal(false);
  /** Eigenes steht unter der Suche: am Aktionstag, wenn jemand schon sucht und nach „Ansehen“. */
  readonly eigenesUnten = computed(() => !this.begruessung() && (this.ziel() === 'aktion' || this.schonGesucht() || this.deinsUnten()));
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
   * der Suche: Sonst rutschten sie unter „Deins“ weg.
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
   * Konto, wenn „Deins“ das Ziel ist (`deinsInBlase`); sonst steht dort der Titel als Zeile unter dem Wegweiser. Bis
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
   * Beispielaussagen (nur ab 900 px, ganz unten): für alle, deren Ziel die Suche ist, und wenn es
   * weniger als zwei ganze Gespräche gibt, damit unten keine Leerfläche bleibt.
   */
  readonly zeigtBeispiele = computed(
    () =>
      this.untenBereit() &&
      this.bereit() &&
      this.beispiele().length > 0 &&
      // Roh: Beispiele gibt es bei der Begrüßung nicht
      (this.ziel() === 'suche' ||
        this.community().filter(ganz).length + (this.heuteGespraech() ? 1 : 0) < GESPRAECHE_HOECHSTENS),
  );
  readonly beispiele = computed(() =>
    // Auch ohne die Aussagen des Rasters: Sind Beispiele da, zeigt es alle geladenen (es ist dünn)
    beispiele([this.spruch()?.spruch, ...(this.geladen() ?? []).map((b) => b.aussage?.text)]).map((b) => ({
      ...b,
      suche: { [SUCHTEXT_PARAM]: b.text },
    })),
  );

  /**
   * Was das Raster darunter braucht, sobald oben alles steht; undefined bis dahin. „Üben“ lädt nur
   * ein, wenn es oben weder Ziel noch Zeile ist und seine Aussage nicht schon mit Antwort dasteht.
   */
  readonly raster = computed<RasterDaten | undefined>(() => {
    const beitraege = this.geladen();
    if (!beitraege || !this.untenBereit() || !this.zielBereit() || this.woche() === undefined) {
      return undefined;
    }
    const schonGezeigt = this.community().map((g) => g.pfad[1]);
    // Die ganzen Aussagen, nicht die gekürzten der Gespräche: Sonst gälte eine lange als neu
    const schonDa = [
      this.spruch()?.spruch,
      ...beitraege.filter((b) => b.id && schonGezeigt.includes(b.id)).map((b) => b.aussage?.text),
    ].filter((a): a is string => !!a);
    return { beitraege, schonDa, schonGezeigt };
  });

  private readonly rasterTeil = viewChild(StartRasterComponent);
  /**
   * Die Aussage für das Netz ganz unten, sobald alles darüber steht (auch das Raster): Vorher stünde
   * es zu weit oben und lüde zu früh. Der erste Stand bleibt, damit unten nichts umspringt.
   */
  readonly netz = linkedSignal<NetzAussage | null, NetzAussage | null>({
    source: () => (this.raster() && this.rasterTeil()?.stand() ? netzAussage(this.spruch()?.spruch, this.community(), this.geladen() ?? []) : null),
    computation: (neu, vorher) => vorher?.value ?? neu,
  });

  /** Ob „Deins“ Neues zeigt (Lohn); ein wartender Einwurf allein ruft nicht auf der Bühne. */
  private readonly deinsNeu = computed(() => (this.deins()?.lohn.length ?? 0) > 0);
  /**
   * Rang des Ziels auf der Bühne: nur Eigenes mit Lohn ruft. Die Ziele der Richtungen, Suche, Neues
   * und ein wartender Einwurf allein rufen nicht, damit nichts auf Dauer Einladungen und die
   * Neu-Punkte an der Navigation zurückhält (wie der Neu-Punkt, BuehneService.leise).
   */
  private readonly ring = stimme(
    'start-ziel',
    () => (this.zielSichtbar() === 'deins' && this.deinsNeu() ? 'eigenes' : null),
    // Roh: Die Stimme steht erst, wenn die Wahl gefallen ist
    () => this.ziel() !== null,
    { imInhalt: true },
  );
  /** Ring am Knopf des Ziels, wenn das Ziel auf der Bühne das Wort hat (oder gar nicht rufen muss). */
  readonly ringAn = computed(() => this.ring() || this.zielSichtbar() !== 'deins' || !this.deinsNeu());

  private readonly ringMerker = inject(RingMerker);
  /** Der Ring ruft nur einmal je App-Start: einmal Puls, dann ruhiger Schein, nach RING_DAUER_MS oder erster Berührung weg. */
  readonly ringZeigen = computed(() => this.ringAn() && !this.ringMerker.vorbei());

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
    this.sofort = !!this.gemerkt || (this.bereit() && !this.sucheWartet());
    // Was in diesem App-Start gesehen ist, gilt je Konto (nach abgelaufener Sitzung ohne Neuladen)
    inject(AuthService)
      .userInfo$.pipe(
        map((info) => (info?.isAuthenticated ? info.userId : null)),
        filter((kennung): kennung is string => !!kennung),
        distinctUntilChanged(),
        takeUntilDestroyed(),
      )
      .subscribe((kennung) => {
        this.neuesDienst.fuer(kennung);
        this.deinsSchonGesehen.set(this.neuesDienst.deinsGesehen);
      });
    // „Zur Suche“, „Antwort finden“: Wer das antippt, will suchen; den Fokus setzt SearchViewComponent
    inject(ActivatedRoute)
      .fragment.pipe(
        filter((fragment) => fragment === SUCHFELD_FOKUS_FRAGMENT),
        takeUntilDestroyed(),
      )
      .subscribe(() => this.schonGesucht.set(true));
  }

  /** Tipp oder Eingabe im Suchfeld: Solange nichts über der Suche steht, schiebt sich danach auch keine Karte mehr darüber. */
  sucheBeruehrt(): void {
    if (!this.zielBereit() || (this.zielSichtbar() === 'suche' && !this.neues())) {
      this.sucheHalten();
    }
  }

  /**
   * Eigene Daten für „Deins“. Kommen sie erst nach einem Ausfall, während die Suche das Ziel ist,
   * behält sie ihren Platz: „Deins“ steht dann darunter und schiebt niemandem das Feld weg.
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

  /** Kommt etwas erst nach einem Ausfall und ist die Suche schon das Ziel, behält sie ihren Platz; das Neue steht darunter. */
  private spaet(): void {
    if (this.zielSichtbar() === 'suche') {
      this.sucheHalten();
    }
  }

  private sucheHalten(): void {
    this.sucheSteht.set(true);
    this.schonGesucht.set(true);
  }

  /** „Ansehen“ auf „Deins“: Danach steht die Karte bis zum nächsten Öffnen der App unter der Suche. */
  deinsAngesehen(): void {
    this.neuesDienst.deinsGesehen = true;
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

  /** Tipp auf die Zeile „Seit deinem letzten Besuch“: Ihre Zahlen gelten als gesehen. */
  neuesGesehen(arten: NeuesArt[]): void {
    arten.forEach((a) => this.neuesDienst.erledigen(a));
  }

  /** Die losen Blätter hinter dem Fundstück (stapelKanten), als Liste zum Zeichnen. */
  /** „1 Fundstück“: Zahl und Wort brechen nicht auseinander (Anlass Startseite am Handy, 16.12.2026). */
  ohneUmbruch(text: string): string {
    return text.replace(/(\d+) /g, '$1 ');
  }
}
