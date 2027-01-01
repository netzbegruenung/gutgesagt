import { Component, DestroyRef, Injector, afterNextRender, computed, effect, inject, signal } from '@angular/core';
import { UEBUNG_EINREICHEN_URL } from '../services/uebung-einreichen.service';
import { takeUntilDestroyed, toObservable, toSignal } from '@angular/core/rxjs-interop';
import { CommonModule } from '@angular/common';
import { HttpClient } from '@angular/common/http';
import { of } from 'rxjs';
import { catchError, map, switchMap, take } from 'rxjs/operators';
import { environment } from '../../environments/environment';
import { UEBUNG_WUNSCH_STAND_URL } from '../services/uebung-wunsch.service';
import { dseMusterStimmen } from './dse-muster-stimmen';

/** Absatz „Neuigkeiten per Mail“: Schalter und ob Antworten gespeichert sind (ohne Anmeldung). */
export const UPDATE_MAIL_DATENSCHUTZ_URL = `${environment.baseUrl}/api/v1/update-mail/datenschutz`;
export const MERKLISTE_DATENSCHUTZ_URL = `${environment.baseUrl}/api/v1/merkliste/datenschutz`;
/** Absatz „Spickzettel im Konto“: Schalter und ob Einträge gespeichert sind (ohne Anmeldung). */
export const SPICKZETTEL_DATENSCHUTZ_URL = `${environment.baseUrl}/api/v1/spickzettel/datenschutz`;
export const UEBUNG_WUNSCH_DATENSCHUTZ_URL = UEBUNG_WUNSCH_STAND_URL;
export const UEBUNG_EINREICHEN_DATENSCHUTZ_URL = `${UEBUNG_EINREICHEN_URL}/stand`;
export const BLOCKIEREN_DATENSCHUTZ_URL = `${environment.baseUrl}/api/v1/blockieren/datenschutz`;
export const THEMEN_DATENSCHUTZ_URL = `${environment.baseUrl}/api/v1/statement/themen/datenschutz`;
import { MatCardModule } from '@angular/material/card';
import { MatDividerModule } from '@angular/material/divider';
import { ActivatedRoute, RouterModule } from '@angular/router';
import {
  DSE_SPIELGEFUEHL_AUS,
  DSE_SPIELGEFUEHL_EINLEITUNG,
  DSE_SPIELGEFUEHL_NUR_FUER_MICH,
  DSE_SPIELGEFUEHL_OHNE_RANGLISTE,
  DSE_SPIELGEFUEHL_RANGLISTE,
  DSE_SPIELGEFUEHL_RANGLISTE_FORTSCHRITT,
  DSE_SPIELGEFUEHL_SCHLUSS,
  DSE_SPIELGEFUEHL_SOCKEL,
  DSE_SPIELGEFUEHL_TITEL,
} from './dse-spielgefuehl';
import { LEGAL_ENTITY } from '../shared/legal-entity';
import { HOME_HINWEIS_MERKER, MEILENSTEIN_MERKER, NAV_HINWEISE_MERKER, RUNDGANG_ANGEBOT_MERKER, RICHTUNG_MERKER, WEGMARKEN_GERAET, ZULETZT_GENUTZT_MERKER } from '../shared/geraetespeicher-schalter';
import { FunktionenService } from '../services/funktionen.service';
import { UmfrageService } from '../shared/umfrage/umfrage.service';
import { SORTIERRUNDE_NAME } from '../sortierrunde/sortierrunde-texte';
import { AuthService } from '../auth/auth.service';
import { WiderrufbarComponent } from '../einwilligung/widerrufbar.component';
import { KURZFASSUNG, KURZFASSUNG_SCHLUSS, KurzfassungSatz, kurzfassungFertig } from './dse-kurzfassung';

@Component({
  selector: 'app-datenschutz',
  standalone: true,
  imports: [
    CommonModule,
    MatCardModule,
    MatDividerModule,
    RouterModule,
    WiderrufbarComponent
  ],
  templateUrl: './datenschutz.component.html',
  styleUrls: ['./datenschutz.component.scss']
})
export class DatenschutzComponent {
  readonly VEREIN = LEGAL_ENTITY;
  private readonly funktionen = inject(FunktionenService);
  /** Die Absätze zur Einladung zur Nutzerumfrage stehen nur mit Link in der Konfiguration. */
  readonly umfrageLink = inject(UmfrageService).link;
  /**
   * Angemeldet? null, solange die App es noch nicht weiß: dann steht im Kasten
   * „Einwilligung widerrufen“ weder Knopf noch Anmeldehinweis. Folgt dem Stand, ohne Neuladen.
   */
  readonly angemeldet = toSignal(
    inject(AuthService).userInfo$.pipe(map((info) => (info ? info.isAuthenticated : null))),
    { initialValue: null }
  );
  /**
   * Zurück vom Anmelden (returnUrl …#einwilligung-widerrufen): Sobald der Anmeldestand da ist,
   * einmal wie ein Sprunglink zum Kasten, mit scroll-padding und Fokus (WCAG 2.4.3); das
   * anchorScrolling des Routers kennt beides nicht.
   */
  private kastenAngesprungen = false;
  /** Zeilen „Ausschalten“ im Kasten; -1: noch nicht geladen. */
  readonly widerrufZeilen = signal(-1);
  private readonly zumKasten = effect(() => {
    if (this.angemeldet() === null || this.kastenAngesprungen || location.hash !== '#einwilligung-widerrufen') {
      return;
    }
    this.kastenAngesprungen = true;
    setTimeout(() => {
      const ziel = document.getElementById('einwilligung-widerrufen');
      ziel?.scrollIntoView({ block: 'start' });
      ziel?.focus({ preventScroll: true });
    });
  });
  /** Sätze des Kastens „Kurz gesagt“ (dse-kurzfassung.ts). */
  readonly kurzfassungSaetze: readonly KurzfassungSatz[] = inject(KURZFASSUNG);
  /** Schlusssatz unter den drei Sätzen des Kastens (Wortlaut Jura). */
  readonly kurzfassungSchluss = KURZFASSUNG_SCHLUSS;
  /**
   * Kasten „Kurz gesagt“ oben (Basisfunktion seit dem Schalter-Umbau 27.11.): nur, wenn alle
   * drei Sätze den Wortlaut von Jura tragen, nie mit Platzhalter (Schutzgrenze ohne Schalter).
   */
  readonly kurzfassungZeigen = computed(() => kurzfassungFertig(this.kurzfassungSaetze));

  /**
   * Sprunglink der Kurzfassung: scrollIntoView statt Router-Fragment, weil der
   * ViewportScroller scroll-padding (styles.css, klebender Kopf am Handy) nicht beachtet und
   * die Überschrift sonst unter dem Kopf läge. Die Adresse bekommt den Anker trotzdem.
   * Der Fokus geht auf den Absatz (tabindex="-1" im Template), damit Tab dort weitergeht
   * wie nach einem echten Fragment-Sprung (WCAG 2.4.3).
   */
  springen(ereignis: MouseEvent, anker: string): void {
    const ziel = document.getElementById(anker);
    if (!ziel || ereignis.button !== 0 || ereignis.ctrlKey || ereignis.metaKey || ereignis.shiftKey) {
      return;
    }
    ereignis.preventDefault();
    ziel.scrollIntoView({ block: 'start' });
    ziel.focus({ preventScroll: true });
    history.replaceState(history.state, '', `${location.pathname}${location.search}#${anker}`);
  }
  /**
   * Aufruf mit Fragment (etwa /datenschutz#antworten-ausserhalb): Der Router scrollt mit
   * window.scrollTo und kennt scroll-padding nicht; am Handy läge die Überschrift unter dem
   * klebenden Kopf. Steht das Ziel beim ersten Zeichnen, springt die Seite deshalb nach dem
   * Router (setTimeout: dessen Sprung wartet ebenfalls einen Takt) noch einmal wie springen().
   *
   * Anker hinter einem Schalter (etwa #spielgefuehl, #rangliste): Beim Aufruf mit Fragment
   * steht der Absatz oft noch nicht, weil GET /api/v1/funktionen erst antworten muss; der
   * Router scrollt dann ins Leere und die Person landet oben in der langen Erklärung.
   * Fehlt das Ziel beim ersten Zeichnen, springt die Seite einmal dorthin, sobald die
   * Schalter da sind.
   */
  private readonly injector = inject(Injector);
  private readonly destroyRef = inject(DestroyRef);

  constructor() {
    const anker = inject(ActivatedRoute).snapshot.fragment;
    if (!anker) {
      return;
    }
    afterNextRender(
      () => {
        if (document.getElementById(anker)) {
          const takt = setTimeout(() => this.zumAnker(anker));
          this.destroyRef.onDestroy(() => clearTimeout(takt));
          return;
        }
        this.funktionen
          .stand$('spielgefuehl_buehne')
          .pipe(take(1), takeUntilDestroyed(this.destroyRef))
          .subscribe(() =>
            afterNextRender(
              () => this.zumAnker(anker),
              { injector: this.injector },
            ),
          );
      },
      { injector: this.injector },
    );
  }

  /** Wie springen(): scrollIntoView beachtet scroll-padding, Fokus mit, damit Tab dort weitergeht (WCAG 2.4.3). */
  private zumAnker(anker: string): void {
    const ziel = document.getElementById(anker);
    if (!ziel) {
      return;
    }
    ziel.scrollIntoView({ block: 'start' });
    if (!ziel.hasAttribute('tabindex')) {
      ziel.setAttribute('tabindex', '-1');
    }
    ziel.focus({ preventScroll: true });
  }

  /** Merker der Meilensteine im Browser; der Absatz dazu steht erst, wenn er an ist (§ 25 TDDDG). */
  readonly meilensteinMerker = inject(MEILENSTEIN_MERKER);
  readonly zuletztGenutztMerker = inject(ZULETZT_GENUTZT_MERKER);
  /** Merker „Richtung des Wegweisers“ (gutgesagt-richtung); der Satz dazu steht nur, wenn er an ist. */
  readonly richtungMerker = inject(RICHTUNG_MERKER);
  /** Leise Zeichen der Navigation und Angebote „Kurzer Rundgang?“ (20.12.2026; Rundgang-Angebote Jura 21.12.2026, Navigations-Merker Entscheidung Betreiber 21.12.2026): Sätze nur bei an. */
  readonly navHinweiseMerker = inject(NAV_HINWEISE_MERKER);
  readonly rundgangAngebotMerker = inject(RUNDGANG_ANGEBOT_MERKER);
  /**
   * Wegmarken auf dem Gerät (28.11.2026): der Absatz unter „Speicherung auf deinem Gerät“ und
   * die beiden Namen bei den Wegmarken stehen nur, solange der Not-Aus an ist.
   */
  readonly wegmarkenGeraet = inject(WEGMARKEN_GERAET);
  /**
   * Paket Spielgefühl (spielgefuehl_buehne: Punkte, Spielgefühl als eine Frage, Rangliste;
   * Schalter-Umbau 27.11.): der Absatz „Spielgefühl“ ersetzt unter „Punkte“ die
   * Einwilligungsteile zu Punkten, Abzeichen und Rangliste. Die früheren Schalter punkte und
   * rangliste fragt die Seite nicht mehr, ihre Absätze hängen am Paket.
   */
  readonly spielgefuehlBuehne = this.funktionen.laeuft('spielgefuehl_buehne');
  /** Kontern-Häppchen (Schalter haeppchen): der Absatz zum Browser-Speicher steht nur, wenn es an ist. */
  readonly haeppchen = this.funktionen.laeuft('haeppchen');
  /** Einfache Startseite mit Wegweiser (Schalter start_einfach): seine Vermerke im Browser. */
  readonly startEinfach = this.funktionen.laeuft('start_einfach');
  /** Probiermodus (Schalter probiermodus, Jura-Akte 09.12.2026): „Ausprobieren ohne Konto“ und der Probe-Schlüssel. */
  readonly probiermodus = this.funktionen.laeuft('probiermodus');
  /**
   * Merkmal „rund N-mal ohne Antwort gesucht“ auf der Aussageseite (Paket detail_netz, bis
   * 14.12.2026 Schalter detail_netz_gesucht, Jura 08.12.2026): der Halbsatz „und auf der Seite
   * der Aussage“ und der Satz zur gerundeten Zahl stehen nur, wenn es an ist.
   */
  readonly detailNetzGesucht = this.funktionen.laeuft('detail_netz');
  /** Stille Zeile nach der ersten Übung (Schalter fortschritt_zeile oder nach_und_nach, Jura 23.12.2026). */
  private readonly zeileAllein = this.funktionen.laeuft('fortschritt_zeile');
  /** Auch für den Satz zu „Meine Antworten“, den nur dieser Schalter braucht (Jura 27.12.2026) */
  readonly zeileNachUndNach = this.funktionen.laeuft('nach_und_nach');
  readonly fortschrittZeile = computed(() => this.zeileAllein() || this.zeileNachUndNach());
  /** Spickzettel im Konto (Schalter spickzettel_konto, Jura 10.12.2026): Häppchen und Tag je Person. */
  readonly spickzettelKonto = this.funktionen.laeuft('spickzettel_konto');
  /** Häppchen-Punkte (Schalter haeppchen_punkte, #931): Woche, Art, Punkte je Person. */
  readonly haeppchenPunkte = this.funktionen.laeuft('haeppchen_punkte');
  /** Wochen-Serie (Schalter wochen_serie, Jura 09.12.2026): ein Satz im Punkte-Absatz. */
  readonly wochenSerie = this.funktionen.laeuft('wochen_serie');
  /** Punkteflug und Level (Schalter punkteflug, #564): ein Satz im Punkte-Absatz, Wortlaut Jura 10.12.2026. */
  readonly punkteflug = this.funktionen.laeuft('punkteflug');
  /** Fundstück-Feature: Goldnugget als Herkunft an eine Antwort hängen (aus bis Jura). */
  readonly fundAlsHerkunft = this.funktionen.laeuft('fund_als_herkunft');
  readonly spielgefuehlTitel = DSE_SPIELGEFUEHL_TITEL;
  readonly spielgefuehlEinleitung = DSE_SPIELGEFUEHL_EINLEITUNG;
  readonly spielgefuehlAus = DSE_SPIELGEFUEHL_AUS;
  readonly spielgefuehlNurFuerMich = DSE_SPIELGEFUEHL_NUR_FUER_MICH;
  readonly spielgefuehlRangliste = DSE_SPIELGEFUEHL_RANGLISTE;
  readonly spielgefuehlRanglisteFortschritt = DSE_SPIELGEFUEHL_RANGLISTE_FORTSCHRITT;
  readonly spielgefuehlOhneRangliste = DSE_SPIELGEFUEHL_OHNE_RANGLISTE;
  readonly spielgefuehlSchluss = DSE_SPIELGEFUEHL_SCHLUSS;
  readonly spielgefuehlSockel = DSE_SPIELGEFUEHL_SOCKEL;
  /** Merker „Hinweis Home-Bildschirm ausgeblendet“; der Absatz dazu steht nur, wenn er an ist. */
  readonly homeHinweisMerker = inject(HOME_HINWEIS_MERKER);

  /*
   * Absätze und Sätze, die an einem Schalter hängen (Grundsatz: kein Schalter ohne seinen
   * Absatz, vorläufige juristische Einschätzung 26.11.2026). Jeder Schalter hier muss in
   * services/schalter_service.py öffentlich sein, sonst meldet GET /api/v1/funktionen ihn
   * nicht und der Absatz bliebe auch bei eingeschaltetem Schalter weg. Absätze der
   * Basisfunktionen (Schalter-Umbau 27.11.) stehen ohne Bedingung, auch die mit Not-Aus
   * (gepostet_ohne_konto, null_treffer_anzahl, feedback_gestoert).
   */
  /**
   * Zustimmungen in den Muster-Hinweisen (Schalter muster_stimmen): ein Satz unter
   * „Muster-Hinweise“ mit dem Einschalttag, den die Seite erst fragt, wenn der Schalter an ist.
   */
  readonly musterStimmen = this.funktionen.laeuft('muster_stimmen');
  private readonly http = inject(HttpClient, { optional: true });
  private readonly musterStimmenSeit = toSignal(
    toObservable(this.musterStimmen).pipe(
      switchMap((an) =>
        an && this.http
          ? this.http
              .get<{ seit: string | null }>(`${environment.baseUrl}/api/v1/funktionen/muster_stimmen/seit`)
              .pipe(
                map((antwort) => antwort?.seit ?? null),
                catchError(() => of(null)),
              )
          : of(null),
      ),
    ),
    { initialValue: null },
  );
  readonly musterStimmenSatz = computed(() => dseMusterStimmen(this.musterStimmenSeit()));
  /** Paket Teams (#784): mit ihm entfällt der Satz „Die Team-Summe ist noch nicht eingeschaltet“. */
  readonly teams = this.funktionen.laeuft('teams');
  /** Merkliste (#758, Jura 09.12.2026): ein Absatz unter „Bewertungen“. */
  readonly merkliste = this.funktionen.laeuft('merkliste');
  /** Blockieren (Jura 10.12.2026): ein Absatz unter „Meldungen von Beiträgen“, solange an oder gespeichert. */
  readonly blockieren = this.funktionen.laeuft('blockieren');
  /** Teams am Namen (Schalter teams_oeffentlich, Jura 09.12.2026): eigener Absatz unter „Teams“. */
  readonly teamsOeffentlich = this.funktionen.laeuft('teams_oeffentlich');
  /** Themen-Runde (Schalter sortierrunde): ein Satz unter „Beiträge, die du einstellst“. */
  readonly sortierrunde = this.funktionen.laeuft('sortierrunde');
  readonly sortierrundeSatz = dseSortierrunde();
  /** Themen gemeinsam zuordnen (Schalter themen_gemeinsam), Wortlaut Jura 23.12.2026. */
  readonly themenGemeinsam = this.funktionen.laeuft('themen_gemeinsam');
  readonly sortierrundeGemeinsamSatz = dseSortierrundeGemeinsam();
  readonly themenGemeinsamSatz = DSE_THEMEN_GEMEINSAM;
  readonly themenPunkteSatz = DSE_THEMEN_PUNKTE;
  readonly themenAusSatz = DSE_THEMEN_AUS;
  /**
   * Satz-Feed (Schalter satz_feed): Sätze ohne Namen auf der Startseite; Wortlaut der
   * Jura-Akte 08.12.2026 unter „Einwürfe in den Fangkorb“ und Halbsatz unter „Startseite“.
   */
  readonly satzFeed = this.funktionen.laeuft('satz_feed');
  /** Team-Quests (#792): Absatz unter „Teams“; wirkt nur mit dem Paket teams. */
  readonly teamQuests = this.funktionen.laeuft('team_quests');
  /**
   * Team-Fortschritt quasi-live (team_live, wirkt nur mit dem Paket teams): ersetzt den Satz
   * „Diese Summe sehen …“ durch den Wortlaut der Jura-Akte vom 28.11.2026, samt Satz zur
   * Mitgliederzahl und Quest-Satz.
   */
  readonly teamLive = this.funktionen.laeuft('team_live');
  /** Duell der Woche (Jura 10.12.2026): Absatz und Zusatz zur Team-Summe nur hinter dem Schalter. */
  readonly teamDuelle = this.funktionen.laeuft('team_duelle');
  /**
   * Fortschritt bis zur Rangliste (Paket spielgefuehl_buehne, bis 14.12.2026 Schalter
   * rangliste_fortschritt, Jura 08.12.2026): ein Satz an der Stufe Rangliste.
   */
  readonly ranglisteFortschritt = this.funktionen.laeuft('spielgefuehl_buehne');
  /**
   * Paket Wirkungs-Echo (#790, #791): dritte gespeicherte Zahl, der Zählerstand des Echos und
   * die Sätze zum Danke und zum Tages-Prüfwert.
   */
  readonly wirkungsEcho = this.funktionen.laeuft('wirkungs_echo');
  /**
   * Danke ohne Konto (Variante B, Jura 09.12.2026): +1 am Beitrag ohne Prüfwert. Der Server
   * meldet ihn nur zusammen mit wirkungs_echo als an (abhängige Schalter).
   */
  readonly dankeOhneKonto = this.funktionen.laeuft('danke_ohne_konto');
  /** Paket BDK-Begrüßung: Begrüßung nach dem Kampagnenwort ?k=, seit 14.12.2026 mit dem Gruß zur Sticker-Aktion. */
  readonly kBegruessung = this.funktionen.laeuft('k_begruessung');
  /** Ankünfte je Kampagnenwort und Tag: der Satz aus der Jura-Akte 08.12.2026 (J4). */
  readonly kAnkuenfte = this.funktionen.laeuft('k_ankuenfte');
  /** Erster Weg: fest eingebaut mit Not-Aus am Server; aus, dann ohne seinen Satz. */
  readonly kErsterWeg = this.funktionen.laeuft('k_erster_weg');
  readonly mehrAuswertung = this.funktionen.laeuft('mehr_auswertung');
  /** Anregungen (#804): Absatz und erweiterter Zweck der Herkunftsangabe (Jura-Ampel 09.12.2026). */
  readonly anregungen = this.funktionen.laeuft('anregungen');
  /** Aufrufe je Seite und Tag am Server, ohne Besucher (#761, Jura 09.12.2026). */
  readonly aufrufeZaehlen = this.funktionen.laeuft('aufrufe_zaehlen');
  /** Update-Mail: Absatz „Neuigkeiten per Mail“ (Jura-Akte 09.12.2026, Bedingung 8). */
  readonly updateMail = this.funktionen.laeuft('update_mail');
  /**
   * Ist der Schalter aus, fragt die Seite, ob Antworten gespeichert sind (Jura F3): Dann
   * bleibt der Absatz mit einem Zusatz stehen. Antwortet der Server nicht, bleibt er auch.
   */
  private readonly updateMailGespeichert = toSignal(
    toObservable(this.updateMail).pipe(
      switchMap((an) =>
        !an && this.http
          ? this.http
              .get<{ gespeichert: boolean }>(UPDATE_MAIL_DATENSCHUTZ_URL)
              .pipe(
                map((antwort) => antwort?.gespeichert !== false),
                catchError(() => of(true)),
              )
          : of(false),
      ),
    ),
    { initialValue: false },
  );
  readonly updateMailZeigen = computed(() => this.updateMail() === true || this.updateMailGespeichert());
  /**
   * Merkliste: Ist der Schalter aus, fragt die Seite, ob Einträge gespeichert sind (Jura
   * 09.12.2026, wie die Update-Mail); dann bleibt der Absatz mit einem Zusatz stehen.
   * Antwortet der Server nicht, bleibt er auch.
   */
  private readonly merklisteGespeichert = toSignal(
    toObservable(this.merkliste).pipe(
      switchMap((an) =>
        !an && this.http
          ? this.http
              .get<{ gespeichert: boolean }>(MERKLISTE_DATENSCHUTZ_URL)
              .pipe(
                map((antwort) => antwort?.gespeichert !== false),
                catchError(() => of(true)),
              )
          : of(false),
      ),
    ),
    { initialValue: false },
  );
  readonly merklisteZeigen = computed(() => this.merkliste() === true || this.merklisteGespeichert());
  /** Spickzettel im Konto: wie die Merkliste, bei Schalter aus steht der Absatz, solange Einträge da sind. */
  private readonly spickzettelGespeichert = toSignal(
    toObservable(this.spickzettelKonto).pipe(
      switchMap((an) =>
        !an && this.http
          ? this.http
              .get<{ gespeichert: boolean }>(SPICKZETTEL_DATENSCHUTZ_URL)
              .pipe(
                map((antwort) => antwort?.gespeichert !== false),
                catchError(() => of(true)),
              )
          : of(false),
      ),
    ),
    { initialValue: false },
  );
  /**
   * Blockieren: wie die Merkliste. Ist der Schalter aus, fragt die Seite, ob Einträge
   * gespeichert sind; bis zum Leeren nach drei Monaten bleibt der Absatz stehen, ohne
   * Zusatz (der Wortlaut nennt das Leeren schon). Antwortet der Server nicht, bleibt er auch.
   */
  private readonly blockierenGespeichert = toSignal(
    toObservable(this.blockieren).pipe(
      switchMap((an) =>
        !an && this.http
          ? this.http
              .get<{ gespeichert: boolean }>(BLOCKIEREN_DATENSCHUTZ_URL)
              .pipe(
                map((antwort) => antwort?.gespeichert !== false),
                catchError(() => of(true)),
              )
          : of(false),
      ),
    ),
    { initialValue: false },
  );
  /** „Das will ich“ (Schalter uebung_wunsch): wie Blockieren, solange an oder Stimmen gespeichert. */
  readonly uebungWunsch = this.funktionen.laeuft('uebung_wunsch');
  private readonly uebungWunschGespeichert = toSignal(
    toObservable(this.uebungWunsch).pipe(
      switchMap((an) =>
        !an && this.http
          ? this.http
              .get<{ gespeichert: boolean }>(UEBUNG_WUNSCH_DATENSCHUTZ_URL)
              .pipe(
                map((antwort) => antwort?.gespeichert !== false),
                catchError(() => of(true)),
              )
          : of(false),
      ),
    ),
    { initialValue: false },
  );
  readonly uebungWunschZeigen = computed(() => this.uebungWunsch() === true || this.uebungWunschGespeichert());
  /** Übungen einreichen (Schalter uebung_einreichen): solange an oder Einreichungen gespeichert. */
  readonly uebungEinreichen = this.funktionen.laeuft('uebung_einreichen');
  private readonly uebungEinreichenGespeichert = toSignal(
    toObservable(this.uebungEinreichen).pipe(
      switchMap((an) =>
        !an && this.http
          ? this.http
              .get<{ gespeichert: boolean }>(UEBUNG_EINREICHEN_DATENSCHUTZ_URL)
              .pipe(
                map((antwort) => antwort?.gespeichert !== false),
                catchError(() => of(true)),
              )
          : of(false),
      ),
    ),
    { initialValue: false },
  );
  readonly uebungEinreichenZeigen = computed(() => this.uebungEinreichen() === true || this.uebungEinreichenGespeichert());
  /** Themen zu Aussagen: wie Blockieren, solange an oder Wahlen gespeichert. */
  private readonly themenStimmenGespeichert = toSignal(
    toObservable(this.themenGemeinsam).pipe(
      switchMap((an) =>
        !an && this.http
          ? this.http
              .get<{ gespeichert: boolean }>(THEMEN_DATENSCHUTZ_URL)
              .pipe(
                map((antwort) => antwort?.gespeichert !== false),
                catchError(() => of(true)),
              )
          : of(false),
      ),
    ),
    { initialValue: false },
  );
  readonly themenStimmenZeigen = computed(() => this.themenGemeinsam() === true || this.themenStimmenGespeichert());
  readonly spickzettelZeigen = computed(() => this.spickzettelKonto() === true || this.spickzettelGespeichert());
  readonly blockierenZeigen = computed(() => this.blockieren() === true || this.blockierenGespeichert());
  readonly KONTAKT_MAIL = LEGAL_ENTITY.KONTAKT_MAIL;

  // Der Datenschutzbeauftragte ist ueber die Vereinsadresse erreichbar, nicht privat.
  readonly DSB_KONTAKT = `Sven Seeberg, erreichbar über ${LEGAL_ENTITY.KONTAKT_MAIL}`;

  // Zustaendig ist die Aufsichtsbehoerde am Sitz des Verantwortlichen: der Verein sitzt in
  // Donauwoerth, das Vereinsregister liegt beim Amtsgericht Augsburg -- beides Bayern, und
  // fuer nichtoeffentliche Stellen ist dort das BayLDA zustaendig.
  readonly BEHOERDE_NAME = 'Bayerisches Landesamt für Datenschutzaufsicht (BayLDA)';
  readonly BEHOERDE_ANSCHRIFT = 'Promenade 18, 91522 Ansbach';
  readonly BEHOERDE_TELEFON = '+49 981 180093-0';
  readonly BEHOERDE_URL = 'https://www.lda.bayern.de';
}

/**
 * Der Satz zur Themen-Runde, Wortlaut der Jura-Kurzprüfung vom 01.12.2026; nur der Name
 * kommt aus sortierrunde-texte.ts, damit Umbenennen eine Zeile bleibt.
 */
export function dseSortierrunde(name: string = SORTIERRUNDE_NAME): string {
  return `Ordnest du in der ${name} Aussagen Themen zu, speichern wir nur die Zuordnung, nicht, wer sie gewählt hat.`;
}

/** Ersetzt ``dseSortierrunde`` mit dem Schalter themen_gemeinsam (Jura 23.12.2026). */
export function dseSortierrundeGemeinsam(name: string = SORTIERRUNDE_NAME): string {
  return `Ordnest du in der ${name} Aussagen Themen zu, gilt, was unter „Themen zu Aussagen“ steht.`;
}

/** Absatz „Themen zu Aussagen“, Wortlaut der Jura-Durchsicht vom 23.12.2026 (KI-Entwurf). */
export const DSE_THEMEN_GEMEINSAM =
  'Gibst du einer Aussage Themen, speichern wir zu deinem Konto die Aussage, die gewählten Themen, den Tag, ' +
  'deine erste Wahl und ob die Aussage da noch kein Thema hatte, damit ein Thema erst gilt, wenn mehrere ' +
  'dasselbe wählen, und Punkte nur für eine Wahl entstehen, bei der du die der anderen noch nicht gesehen ' +
  'hast. Welche Themen gelten, sehen alle. Deine Wahl sieht niemand mit deinem Namen; wie oft was gewählt ' +
  'wurde, sehen andere erst nach ihrer eigenen Wahl (Art. 6 Abs. 1 lit. b DSGVO). Du kannst deine Wahl ' +
  'ändern oder zurücknehmen; die erste bleibt dabei gespeichert. Wir löschen die Einträge nach 400 Tagen, ' +
  'gerechnet ab deiner ersten Wahl, beim Widerruf deiner Einwilligung zu besonderen Daten und mit deinem ' +
  'Konto; bei Missbrauch löschen wir die Wahlen eines Kontos früher. Ein Thema, das dann schon gilt, kann ' +
  'ohne Bezug zu dir stehen bleiben. Zu einer Aussage, die du selbst angelegt hast, speichern wir keine ' +
  'Wahl; legst du sie mit Themen an, gelten diese sofort.';

/** Angehängt, wenn der Schalter aus ist und noch Wahlen gespeichert sind; die Adresse folgt als Link. */
export const DSE_THEMEN_AUS =
  'Zurzeit kann niemand Themen wählen, auch nicht ändern oder zurücknehmen, und es gibt dafür keine Punkte. ' +
  'Was gespeichert ist, löschen wir wie hier beschrieben; willst du es früher gelöscht haben, schreib an';

/** Beim Spielgefühl, Wortlaut der Jura-Durchsicht vom 23.12.2026 (KI-Entwurf). */
export const DSE_THEMEN_PUNKTE =
  'Hast du Punkte eingeschaltet und dem Wortlaut zugestimmt, der die Themen nennt, bekommst du Punkte, wenn ' +
  'andere bei einer Aussage dasselbe wählen wie du (Art. 9 Abs. 2 lit. a DSGVO). Dafür zählt nur deine erste ' +
  'Wahl, auch wenn du sie später änderst oder zurücknimmst, und nur, wenn du sie am Tag deiner Zustimmung ' +
  'oder danach abgegeben hast und die Aussage da noch kein Thema zeigte. Die Punkte sind je Woche begrenzt. ' +
  'Für eine abweichende Wahl gibt es keinen Abzug; gilt ein Thema später nicht mehr, fällt der Punkt wieder weg.';
