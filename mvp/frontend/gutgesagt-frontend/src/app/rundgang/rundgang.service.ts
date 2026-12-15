import { DestroyRef, Injectable, Injector, computed, effect, inject, signal, untracked } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { NavigationEnd, NavigationStart, Router } from '@angular/router';
import { filter } from 'rxjs/operators';
import { AuthService, UserInfo } from '../auth/auth.service';
import { Art9EinwilligungService } from '../services/art9-einwilligung.service';
import { HOME_HINWEIS_MERKER } from '../shared/geraetespeicher-schalter';
import { HOME_BILDSCHIRM_MOEGLICH } from './home-bildschirm';
import { AppInstallierenService } from './app-installieren.service';
import { MatDialog } from '@angular/material/dialog';
import { Angebot, APP_INSTALLIEREN_ANGEBOT, HOME_ANGEBOT, K_BEGRUESSUNG, RUNDGAENGE, Rundgang, RundgangId, RundgangStelle, WILLKOMMEN, WILLKOMMEN_ANGEMELDET, mitBegruessung, schritteFuer } from './rundgang-daten';
import { BuehneService, Rang, stimme } from '../shared/buehne/buehne.service';
import { RundgangAusgang } from './rundgang-ausgang';
import { StartLage, liegtAuf, mobilerKopf, rolleAus, startlinkAus, startlinkJetzt } from './rundgang-logik';
import { FunktionenService } from '../services/funktionen.service';
import { KampagnenwortService } from '../shared/kampagnenwort.service';
import { ANSICHT_PARAM, MIT_KONTO_PFAD, STANDARD_ZIEL, ZIEL_PARAM } from '../mit-konto/vorschau-schritte';
import { MITMACHEN_SCHLUESSEL, gesehen as imSpeicher, merken as speichern } from './rundgang-merker';
import { WegmarkenGeraetService } from '../shared/wegmarken-geraet/wegmarken-geraet.service';
import { UsageTrackingService } from '../services/usage-tracking.service';
import { KopiertErfolgStelle } from '../beitragskarte/karten-aktionen/kopiert-erfolg-stelle';

export interface RundgangStand {
  rundgang: Rundgang;
  index: number;
}

/**
 * Steuert Willkommen, Neu-Punkt und den laufenden Rundgang (#389). Die
 * Darstellung machen app-rundgang-band und app-rundgang; hier steht nur, welches
 * Angebot und welcher Schritt dran ist und auf welcher Seite er spielt.
 *
 * Gestaffelt, kein Fenster (#587): Das Willkommen steht als Band über
 * Startseite und Treffern. Nach der Anmeldung kommt nur die Art.-9-Einwilligung;
 * danach trägt „Beitragen“ im Kopf einen Neu-Punkt, bis die Person die Seite zum ersten Mal
 * öffnet (Sebastian 15.12.2026; vorher stand dort noch ein Band). Kein Rundgang
 * startet von selbst (Einführung A+, 12.12.2026): nur über Band, Hilfe, Menü oder Startlink.
 * Ein Band bleibt, bis die Person darauf reagiert; nach einem Rundgang ist es für
 * diesen Besuch weg. Das Willkommen geht auch, sobald die Person es nicht mehr braucht: nach
 * ihrer ersten Suche oder dem ersten Kopieren (dann mit demselben Vermerk wie „Ausblenden“).
 * Band und laufender Rundgang sind Stimmen der Bühne (BuehneService): das Band Rang „station“
 * (App-Hinweise „einladung“), der Rundgang „tun“. Kein Band auf Formularen, Einladung, Anmeldung, Einwilligung
 * oder Rechtstexten. Dasselbe Band trägt auf iPhone und iPad den Hinweis „Gut gesagt
 * als App“ (HOME_ANGEBOT), nachrangig zu Willkommen und Mitmachen; in Chrome und Edge
 * mit Knopf „Installieren“ (APP_INSTALLIEREN_ANGEBOT), wenn der Browser es anbietet.
 */
@Injectable({ providedIn: 'root' })
export class RundgangService {
  private readonly router = inject(Router);
  private readonly auth = inject(AuthService);
  private readonly einwilligung = inject(Art9EinwilligungService);
  private readonly homeMerkerAktiv = inject(HOME_HINWEIS_MERKER);
  private readonly homeMoeglich = inject(HOME_BILDSCHIRM_MOEGLICH);
  private readonly app = inject(AppInstallierenService);
  /** Antwort auf den Besuch (RueckmeldungService): `erster_besuch` erlaubt Selbst beitragen von selbst. */
  private readonly besuch = inject(UsageTrackingService).besuchStand$;
  /** Offene Dialoge (Hilfe, Melden …): Darüber startet kein Rundgang von selbst. */
  private readonly dialog = inject(MatDialog, { optional: true });
  /** Für die Wegmarke „Neugier befriedigt“, erst beim letzten Schritt geholt (wegmarken-geraet.service.ts). */
  private readonly injector = inject(Injector);
  private readonly buehne = inject(BuehneService);

  private readonly stand = signal<RundgangStand | null>(null);
  /** Der laufende Rundgang mit dem aktuellen Schritt, sonst null. */
  readonly aktiv = this.stand.asReadonly();

  private readonly angebot = signal<Angebot | null>(null);
  private readonly funktionen = inject(FunktionenService);
  /** Schalter `start_einfach`: Die Weg-Zeile ersetzt Willkommen und Neu-Punkt (Startseiten-Check 13.12.2026). */
  private readonly startEinfach = this.funktionen.an('start_einfach');
  /** Schalter `fangkorb_stapel`: Im Stapel fehlt dem Rundgang Fundstücke der Schritt „Deine Funde“. */
  private readonly stapel = this.funktionen.an('fangkorb_stapel');
  /**
   * Ab dem Start, nicht erst ab dem ersten Schritt (#585): Solange dessen Seite lädt,
   * ist `aktiv()` noch leer. Nach einem Rundgang bleibt das Band für diesen Besuch weg.
   */
  private readonly rundgangGestartet = signal(false);
  /** Kampagnenwort aus der Adresse (?k=), nur im Arbeitsspeicher. */
  private readonly kampagnenwort = inject(KampagnenwortService).wort;
  /**
   * Schalter `k_begruessung`, nur gefragt, wenn es zum Wort eine Begrüßung gibt; als Signal,
   * damit ein Umschalten ohne Neuladen ankommt (FunktionenService).
   */
  private readonly kBegruessungAn =
    this.kampagnenwort && Object.hasOwn(K_BEGRUESSUNG, this.kampagnenwort)
      ? inject(FunktionenService).an('k_begruessung')
      : signal(false).asReadonly();
  /**
   * Das Angebot, das das Band gerade zeigt; ab dem ersten Rundgang des Besuchs keines. Mit
   * Schalter `k_begruessung` begrüßt das Willkommen nach dem Kampagnenwort.
   */
  readonly band = computed(() => {
    const angebot = this.rundgangGestartet() ? null : this.angebot();
    // Einfache Startseite (Schalter start_einfach): Die Weg-Zeile ersetzt Willkommen und die
    // Hinweise im Inhalt der Startseite; Bänder anderer Seiten bleiben.
    if (angebot?.imInhalt && angebot.seiten?.includes('/search') && this.startEinfach()) {
      return null;
    }
    return angebot && this.kBegruessungAn() ? mitBegruessung(angebot, this.kampagnenwort) : angebot;
  });
  /** Ob das Band gerade das Wort hat (Bühne); ohne Band nein. */
  readonly bandWort = stimme('rundgang-band', () => bandRang(this.band()), () => !!this.band(), { imInhalt: true });
  private readonly mitmachenOffen = signal(false);
  /** Ob gerade die Startseite offen ist; dort ersetzt die Weg-Zeile (start_einfach) den Neu-Punkt. */
  private readonly aufStart = signal(false);
  /**
   * Neu-Punkt an „Beitragen“: angemeldet, eingewilligt, Beitragen
   * noch nie geöffnet. Auf der Bühne leise: zu sehen nur, solange sonst niemand spricht,
   * und er hält niemanden auf (Einführung A+).
   */
  readonly beitragenNeu = this.buehne.leise(() => this.mitmachenOffen() && !(this.startEinfach() && this.aufStart()));
  private readonly ausgang = inject(RundgangAusgang);
  /** Wohin es nach einem Rundgang aus einer Erklärung zurückgeht; null bei jedem anderen Start. */
  private rueckweg: string | null = null;
  /**
   * Der Rückweg läuft. Bis die Seite wieder steht, bleibt die Sprechblase offen; ein zweiter Druck
   * auf „Beenden“ oder „Fertig“ verwürfe sonst die abgestellte Seite samt Text.
   */
  private kehrtZurueck: Promise<void> | null = null;
  /** Der Link, der den Rundgang startete; er bekommt danach den Fokus zurück (RundgangComponent leert es). */
  ausloeser: HTMLElement | null = null;
  /** Zaehlt Schrittwechsel; ein ueberholter Wechsel setzt nach dem Laden nichts mehr. */
  private wechsel = 0;
  /** Die letzten Anmeldedaten; null, solange /api/user-info nicht geantwortet hat. */
  private info: UserInfo | null = null;
  /** Kennung der letzten bekannten Anmeldung; null ohne Konto. */
  private kennung: string | null = null;
  /** Vor der ersten Seite steht nicht fest, wo die Person landet. */
  private ersteSeiteDa = false;
  /**
   * In diesem Besuch beantwortete Angebote, auch ohne Speicher im Browser (privates
   * Fenster): „Ausblenden“ wirkt dann wenigstens bis zum nächsten Besuch.
   */
  private readonly beantworteteAngebote = new Set<string>();
  /** Hinweis „Gut gesagt als App“: Schalter an (Merker darf gelesen werden). */
  private homeHier = false;
  /** iPhone oder iPad in Safari: Anleitung statt Knopf. */
  private homeIos = false;
  /** Willkommen stand da oder Beitragen ging zum ersten Mal auf: dann in diesem Besuch kein (zweites) Band danach. */
  private anderesBandGezeigt = false;
  /** Ein Willkommen (gleich welcher Fassung) stand in diesem Besuch: Suche oder Kopieren beantworten es. */
  private willkommenGezeigt = false;
  /**
   * Ein Startlink (`?rundgang=<id>`), der noch wartet: auf die Anmeldedaten, die Einwilligung,
   * eine Einladung oder einen offenen Dialog. Danach startet er.
   */
  private startlink: RundgangId | null = null;
  /** Ob der Schalter `fangkorb_stapel` für den Startlink schon gefragt ist und feststeht. */
  private stapelStand: 'offen' | 'gefragt' | 'da' = 'offen';

  constructor() {
    // Das erste Kopieren beantwortet das Willkommen in jeder Fassung (Einführung A+, 12.12.2026):
    // Wer kopiert hat, hat gefunden, wofür der Rundgang „Antwort finden“ da ist; das Angebot steht
    // weiter in der Hilfe. Damit kommt „Neu hier?“ nicht bei jedem Besuch wieder (vorher 7 von 7
    // Startseiten ohne Konto). Kopieren mit offenem Platzhalter meldet sich per Snackbar ohne
    // Erfolgskasten: Dann bleibt es.
    // Gezeigt heißt: mit dem Wort auf der Bühne, nicht nur angeboten (Probier-Band oder eigenes
    // Neues können es den ganzen Besuch still halten)
    effect(() => {
      if (this.bandWort() && this.band()?.schluessel === WILLKOMMEN.schluessel) this.willkommenGezeigt = true;
    });
    const kopiert = inject(KopiertErfolgStelle).aktiv;
    effect(() => {
      if (!kopiert()) return;
      untracked(() => this.willkommenErledigt());
    });
    // Solange ein Rundgang steht, hat er das Wort (Rang „tun“); während sein erster Schritt lädt,
    // meldet starten() ihn schon an
    effect(() => {
      const laeuft = this.stand() !== null;
      untracked(() => (laeuft ? this.buehne.melden('rundgang', 'tun') : this.startetGerade || this.buehne.abmelden('rundgang')));
    });
  }

  /**
   * Suche oder Kopieren nach einem Willkommen: Es ist beantwortet, mit demselben Vermerk wie
   * „Ausblenden“ (kein neuer Eintrag im Browser). Ohne gezeigtes Willkommen wird nichts gemerkt,
   * es kommt aber in diesem Besuch nicht mehr: Wer auf einer Antwort ankam und kopiert hat, bekommt
   * danach kein „Neu hier?“ auf der Startseite (Pacing 14.12.2026: erst finden, dann Einladung).
   */
  private willkommenErledigt(): void {
    if (this.gesehen(WILLKOMMEN)) return;
    if (!this.willkommenGezeigt) {
      this.beantworteteAngebote.add(WILLKOMMEN.schluessel);
      this.angebotPruefen();
      return;
    }
    this.vermerken(WILLKOMMEN.schluessel);
  }

  /** Einmal beim Start der App. */
  beobachten(destroyRef: DestroyRef): void {
    // Schalter zuerst: Ist er aus, greift der Hinweis nie auf den Speicher zu
    this.homeHier = this.homeMerkerAktiv;
    this.homeIos = this.homeHier && this.homeMoeglich();
    // Chrome und Edge melden das Installieren-Angebot irgendwann nach dem Laden
    this.app.geaendert$.pipe(takeUntilDestroyed(destroyRef)).subscribe(() => this.angebotPruefen());

    // Zurück (oder Vor) im Browser beendet den Rundgang: Sonst stuende der Schritt auf
    // der Seite, zu der die Person gerade zurückgeht, etwa „Passende Treffer“ über den
    // neuesten Inhalten der Startseite. Starten lässt er sich jederzeit über die Hilfe neu.
    this.router.events
      .pipe(
        filter((e): e is NavigationStart => e instanceof NavigationStart),
        takeUntilDestroyed(destroyRef),
      )
      .subscribe((e) => {
        if (e.navigationTrigger === 'popstate') {
          // Die Person geht selbst zurück; eine abgestellte Ausgangsseite liegt noch auf dem Weg
          this.ausgang.nichtsMehrAbstellen();
          this.schliessen(); // ohne laufenden Rundgang ändert das nichts
        } else if (!this.laeuft()) {
          this.ausgang.loslassen();
        }
      });

    this.router.events
      .pipe(
        filter((e): e is NavigationEnd => e instanceof NavigationEnd),
        takeUntilDestroyed(destroyRef),
      )
      .subscribe(() => {
        this.aufStart.set(liegtAuf(this.router.url, '/search'));
        // Treffer nach der ersten Seite: Die Person hat selbst gesucht, das Willkommen ist beantwortet
        if (this.ersteSeiteDa && liegtAuf(this.router.url, '/result') && !this.lage().laeuft) this.willkommenErledigt();
        this.ersteSeiteDa = true;
        // Mit Startlink erst nach dem Wechsel auf die Adresse ohne ihn, sonst liefen zwei Navigationen
        if (this.startlinkLesen()) return;
        this.angebotPruefen();
        this.vonSelbstPruefen();
      });

    this.auth.userInfo$.pipe(takeUntilDestroyed(destroyRef)).subscribe((info) => {
      this.kontoPruefen(info);
      this.info = info;
      this.angebotPruefen();
      this.vonSelbstPruefen();
    });
    this.einwilligung.geklaert$.pipe(takeUntilDestroyed(destroyRef)).subscribe(() => {
      this.angebotPruefen();
      this.vonSelbstPruefen();
    });
    // Die Antwort auf den Besuch kommt nach den Anmeldedaten: erst dann steht fest, ob erster Besuch
    this.besuch.pipe(takeUntilDestroyed(destroyRef)).subscribe(() => {
      this.angebotPruefen();
      this.vonSelbstPruefen();
    });
    // Ein Dialog war offen: Was wartete (Startlink oder erster Besuch), kommt danach
    // (Attrappen in Tests kennen afterAllClosed nicht immer)
    // Erst nach den afterClosed-Handlern: Startet die Hilfe beim Schließen einen Rundgang, geht der vor
    this.dialog?.afterAllClosed?.pipe(takeUntilDestroyed(destroyRef)).subscribe(() => setTimeout(() => this.vonSelbstPruefen()));
  }

  /**
   * Wechselt das Konto, etwa in einem anderen Tab, gehört die abgestellte Seite einer anderen
   * Person: weg damit, „Beenden“ öffnet sie dann leer. `null` heißt nur „gerade unbekannt“.
   */
  private kontoPruefen(info: UserInfo | null): void {
    if (!info) return;
    const kennung = info.isAuthenticated ? info.userId : null;
    if (this.kennung !== null && kennung !== this.kennung) {
      this.ausgang.loslassen();
      this.ausloeser = null; // am Link hinge die Seite samt Text
    }
    this.kennung = kennung;
  }

  /**
   * Nimmt den Startlink aus der Adresse, damit Neuladen oder Teilen ihn nicht wiederholt, und
   * merkt sich einen bekannten Rundgang vor. Unbekannte ids fallen still weg.
   */
  private startlinkLesen(): boolean {
    const link = startlinkAus(this.router.url);
    if (!link) return false;
    // Während eines Rundgangs verfällt er, statt später überraschend zu starten
    if (link.id && !this.lage().laeuft) this.startlink = link.id;
    void this.router.navigateByUrl(link.ohne, { replaceUrl: true }).catch(() => false);
    return true;
  }

  private lage(): StartLage {
    const info = this.info;
    const rolle = info ? rolleAus(info) : null;
    return {
      url: this.router.url,
      rolle,
      eingewilligt: rolle === 'besucher' || (!!info && this.eingewilligt(info.userId)),
      dialogOffen: (this.dialog?.openDialogs?.length ?? 0) > 0,
      laeuft: this.laeuft(),
    };
  }

  private laeuft(): boolean {
    return this.stand() !== null || this.startetGerade > 0;
  }

  /**
   * Startet einen wartenden Startlink, sobald nichts mehr davorsteht. Von selbst startet sonst
   * kein Rundgang mehr, auch nicht nach der Einwilligung (Einführung A+, 12.12.2026).
   */
  private vonSelbstPruefen(): void {
    if (!this.ersteSeiteDa || !this.startlink) return;
    const was = startlinkJetzt(this.startlink, this.lage());
    if (was === 'warten') return;
    const id = this.startlink;
    if (id === 'fangkorb' && was === 'starten' && this.stapelStand !== 'da') {
      // Beim Laden der App steht der Schalter oft noch nicht fest, die Schritte hängen aber daran.
      // Danach neu prüfen: Inzwischen kann ein Dialog offen sein
      if (this.stapelStand === 'gefragt') return;
      this.stapelStand = 'gefragt';
      this.funktionen.stand$('fangkorb_stapel').subscribe(() => {
        this.stapelStand = 'da';
        this.vonSelbstPruefen();
      });
      return;
    }
    this.startlink = null;
    if (was === 'starten') void this.starten(id);
  }

  /**
   * „Im Rundgang zeigen“ in einer Erklärung: beginnt beim passenden Schritt und kehrt mit „Fertig“
   * oder „Beenden“ hierher zurück. Die Seite bleibt solange abgestellt (RundgangAusgang), damit
   * kein angefangener Text verloren geht.
   */
  zeigen(stelle: RundgangStelle, ausloeser: HTMLElement): Promise<void> {
    this.ausgang.merken(this.router.routerState.snapshot.root);
    const gestartet = this.starten(stelle.rundgang, stelle.schritt);
    this.rueckweg = this.router.url;
    this.ausloeser = ausloeser;
    return gestartet;
  }

  /** Startet einen Rundgang, mit `ab` beim Schritt mit diesem Titel. */
  starten(id: RundgangId, ab?: string): Promise<void> {
    this.rueckweg = null;
    this.ausloeser = null;
    // Wartet der Startlink nur noch auf den Schalter, käme er sonst hinterher
    if (this.stapelStand === 'gefragt') this.startlink = null;
    // Ohne Konto zeigt Selbst beitragen keine echte Oberflaeche (die Seiten sind geschuetzt),
    // sondern die Bildergeschichte auf /mit-konto; danach geht es nach Beitragen (17.11.)
    if (id === 'mitmachen' && !this.info?.isAuthenticated) {
      return this.router
        .navigate([MIT_KONTO_PFAD], { queryParams: { [ANSICHT_PARAM]: 'rundgang', [ZIEL_PARAM]: STANDARD_ZIEL } })
        .then(() => undefined, () => undefined);
    }
    // Auch über Hilfe oder Menü gestartet ist das Band beantwortet. Der Neu-Punkt nicht: Er
    // erlischt erst, wenn Beitragen aufgeht, auch im Rundgang (Datenschutzerklärung)
    const angebot = this.angebot();
    if (angebot?.rundgang === id) this.beantwortet(angebot);
    this.rundgangGestartet.set(true);
    // Die Schritte für Rolle, Gerät und Fangkorb-Ansicht, einmal beim Start: Die Schrittzahl bleibt dann fest
    const rundgang = { ...RUNDGAENGE[id], schritte: schritteFuer(RUNDGAENGE[id], { rolle: rolleAus(this.info), mobil: mobilerKopf(), stapel: this.stapel() }) };
    this.startetGerade++;
    this.buehne.melden('rundgang', 'tun');
    const index = Math.max(0, rundgang.schritte.findIndex((s) => s.titel === ab));
    return this.zuSchritt(rundgang, index).finally(() => {
      this.startetGerade--;
      if (!this.startetGerade && this.stand() === null) this.buehne.abmelden('rundgang');
    });
  }

  /** Solange ein erster Schritt lädt, gilt ein Rundgang schon als laufend (Zähler: auch zwei Starts nacheinander). */
  private startetGerade = 0;

  /**
   * Ein Knopf im Band: Rundgang starten, installieren oder ausblenden. Nach „Ausblenden“
   * kommt das Angebot nicht wieder. Nach dem Installieren-Dialog ist das Band für diesen
   * Besuch weg, ohne Vermerk: Installiert meldet der Browser nichts mehr, abgelehnt
   * meldet er es frühestens beim nächsten Besuch wieder.
   */
  async bandBeantworten(starten: boolean): Promise<void> {
    const angebot = this.band();
    if (!angebot) return;
    if (starten && angebot.rundgang) {
      await this.starten(angebot.rundgang);
    } else if (starten && angebot.installieren) {
      await this.app.installieren();
      this.beantworteteAngebote.add(angebot.schluessel);
      this.angebotPruefen();
    } else {
      this.beantwortet(angebot);
    }
  }

  async weiter(): Promise<void> {
    const s = this.stand();
    if (!s || this.kehrtZurueck) return;
    if (s.index < s.rundgang.schritte.length - 1) {
      await this.zuSchritt(s.rundgang, s.index + 1);
    } else {
      await this.beenden();
      // Nur „Fertig“ am letzten Schritt, nicht Beenden oder Zurück im Browser (Jura 28.11.)
      this.injector.get(WegmarkenGeraetService).rundgangFertig();
    }
  }

  async zurueck(): Promise<void> {
    const s = this.stand();
    if (s && s.index > 0 && !this.kehrtZurueck) {
      await this.zuSchritt(s.rundgang, s.index - 1);
    }
  }

  /** Schließt den Rundgang; kam er aus einer Erklärung, geht es erst dorthin zurück. */
  beenden(): Promise<void> | void {
    if (this.kehrtZurueck) return this.kehrtZurueck;
    const rueckweg = this.rueckweg;
    this.rueckweg = null;
    if (!rueckweg || rueckweg === this.router.url) {
      this.ausgang.loslassen();
      this.schliessen();
      return;
    }
    this.wechsel++;
    this.kehrtZurueck = this.router.navigateByUrl(rueckweg).then(
      // Erst nach dem Sprung an den Seitenanfang (scrollPositionRestoration), dann holt der Fokus
      // den Link wieder ins Bild
      () => new Promise<void>((weiter) => setTimeout(() => { this.schliessen(); weiter(); })),
      () => this.schliessen(),
    ).finally(() => (this.kehrtZurueck = null));
    return this.kehrtZurueck;
  }

  private schliessen(): void {
    this.rueckweg = null;
    this.wechsel++; // ein Schritt, dessen Seite noch laedt, erscheint nicht mehr
    this.stand.set(null);
    // Gleich von der Bühne, nicht erst im Effekt: Der Moment nach „Fertig“ fragt sofort danach
    if (!this.startetGerade) this.buehne.abmelden('rundgang');
  }

  /**
   * Der aktuelle Schritt fand statt seines Ziels die Seite ohne Treffer (RundgangSchritt.
   * ohneTreffer): Für den Rest dieses Rundgangs gilt sein Ersatzschritt, die Schritte mit
   * `nurMitTreffern` fallen weg. So zählt „Schritt x von y“ nur, was es zu zeigen gibt, und
   * „Weiter“ hängt nicht auf Schritten ohne Ziel (Rundgang 2, 28.11.2026).
   */
  ohneTreffer(): void {
    const s = this.stand();
    const ersatz = s?.rundgang.schritte[s.index].ohneTreffer;
    if (!s || !ersatz || this.kehrtZurueck) return;
    const vorher = s.rundgang.schritte.slice(0, s.index).filter((x) => !x.nurMitTreffern);
    const nachher = s.rundgang.schritte.slice(s.index + 1).filter((x) => !x.nurMitTreffern);
    this.wechsel++;
    this.stand.set({ rundgang: { ...s.rundgang, schritte: [...vorher, ersatz, ...nachher] }, index: vorher.length });
  }

  /**
   * Erst die Seite, dann der Schritt: Sonst faende der Schritt sein Ziel noch auf der
   * alten Seite (eine Karte unter „Neueste Inhalte“ statt eines Treffers).
   */
  private async zuSchritt(rundgang: Rundgang, index: number): Promise<void> {
    const wechsel = ++this.wechsel;
    const seite = rundgang.schritte[index].seite;
    // Schon auf der Seite und der Schritt verlangt keine eigene Query: bleiben, sonst gingen
    // Parameter wie ?tab=teams verloren (Review PR 920)
    const schonDa = !!seite && !seite.query && liegtAuf(this.router.url, seite.pfad);
    if (seite && !schonDa) {
      const ziel = this.router.createUrlTree([seite.pfad], { queryParams: seite.query ?? {} });
      if (this.router.serializeUrl(ziel) !== this.router.url) {
        await this.router.navigateByUrl(ziel).catch(() => false);
      }
    }
    if (wechsel !== this.wechsel) return; // inzwischen beendet oder weitergeklickt
    this.stand.set({ rundgang, index });
  }

  /** Welches Angebot jetzt dran ist, falls überhaupt eines. */
  private faelligesAngebot(): Angebot | null {
    if (!this.ersteSeiteDa) return null;
    const url = this.router.url;
    const hier = (a: Angebot): boolean => a.seiten.some((s) => url.startsWith(s));
    const info = this.info;
    // Bis /api/user-info antwortet, ist offen, ob jemand angemeldet ist: Ein Willkommen
    // blitzte sonst vor der Umleitung auf die Einwilligung auf (#587).
    if (!info) return null;
    if (info.isAuthenticated) {
      // Nicht vor der Einwilligung; ohne sie kein Angebot
      if (!this.eingewilligt(info.userId)) return null;
    }
    // Wer Beitragen schon geöffnet hat, braucht kein Willkommen mehr
    // Angemeldet ohne den Satz „Ein Konto brauchst du nicht“ (Review Spielgefühl 25.11.), und nur
    // beim ersten Besuch des Kontos: Wer zurückkehrt, ist nicht „neu hier“ (08.12.2026)
    const willkommenPasst = !info.isAuthenticated || this.besuch.value?.erster_besuch === true;
    if (willkommenPasst && !this.gesehen(WILLKOMMEN) && !this.schonDa(MITMACHEN_SCHLUESSEL)) {
      // Nur auf der Startseite: Wer auf einer Antwort ankommt (geteilter Link, Direktlink), hat
      // eine Aufgabe, kopieren; dort spricht kein Willkommen (Bühnenregel, Pacing 14.12.2026)
      if (hier(WILLKOMMEN)) return info.isAuthenticated ? WILLKOMMEN_ANGEMELDET : WILLKOMMEN;
    }
    // Zuletzt und nie zugleich mit einem anderen: Es gibt nur ein Band
    // iPhone und iPad: Anleitung. Sonst nur mit Angebot des Browsers (nicht in Firefox,
    // nicht schon installiert); ohne es wird auch kein Vermerk gelesen.
    const app = this.homeIos ? HOME_ANGEBOT : this.app.installierbar() ? APP_INSTALLIEREN_ANGEBOT : null;
    if (app && hier(app) && this.homeFaellig()) return app;
    return null;
  }

  /**
   * Erst wenn der Vermerk für Willkommen oder Beitragen im Speicher steht; kein eigener
   * Merker für Besuche (§ 25 TDDDG). Ohne Speicher steht dort nie einer, dann gibt es
   * auch keinen Hinweis, der nach dem Ausblenden wiederkäme. Nie nach „Ausblenden“ und
   * nicht nach Willkommen oder dem ersten Öffnen von Beitragen im selben Besuch.
   */
  private homeFaellig(): boolean {
    return (
      this.homeHier &&
      !this.anderesBandGezeigt &&
      (imSpeicher(WILLKOMMEN.schluessel) || imSpeicher(MITMACHEN_SCHLUESSEL)) &&
      !this.gesehen(HOME_ANGEBOT)
    );
  }

  /** Ohne Kennung ist nichts geklärt, auch wenn `geklaert()` ebenfalls null ist. */
  private eingewilligt(kennung: string | null): boolean {
    return kennung !== null && this.einwilligung.geklaert() === kennung;
  }

  /** Angemeldet, eingewilligt und Beitragen noch nie geöffnet. */
  private mitmachenFaellig(info: UserInfo | null): boolean {
    return !!info?.isAuthenticated && this.eingewilligt(info.userId) && !this.schonDa(MITMACHEN_SCHLUESSEL);
  }

  private angebotPruefen(): void {
    // Mit dem ersten Öffnen von Beitragen ist der Neu-Punkt erledigt, auch wenn Anmeldedaten oder
    // Einwilligung erst danach feststehen (Sebastian 15.12.2026)
    if (this.ersteSeiteDa && liegtAuf(this.router.url, '/contribute') && this.mitmachenFaellig(this.info)) {
      this.anderesBandGezeigt = true;
      this.vermerken(MITMACHEN_SCHLUESSEL); // prüft danach selbst noch einmal
      return;
    }
    const angebot = this.faelligesAngebot();
    if (angebot && angebot.schluessel !== HOME_ANGEBOT.schluessel) this.anderesBandGezeigt = true;
    this.angebot.set(angebot);
    this.mitmachenOffen.set(this.mitmachenFaellig(this.info));
  }

  private gesehen(angebot: Angebot): boolean {
    return this.schonDa(angebot.schluessel);
  }

  private schonDa(schluessel: string): boolean {
    return this.beantworteteAngebote.has(schluessel) || imSpeicher(schluessel);
  }

  private beantwortet(angebot: Angebot): void {
    this.vermerken(angebot.schluessel);
  }

  private vermerken(schluessel: string): void {
    this.beantworteteAngebote.add(schluessel);
    speichern(schluessel);
    this.angebotPruefen();
  }
}

/** Rang des Bands auf der Bühne: App-Hinweise sind Einladungen, alles andere die nächste Station. */
function bandRang(angebot: Angebot | null): Rang | null {
  if (!angebot) return null;
  return angebot.installieren || angebot.schluessel === HOME_ANGEBOT.schluessel ? 'einladung' : 'station';
}
