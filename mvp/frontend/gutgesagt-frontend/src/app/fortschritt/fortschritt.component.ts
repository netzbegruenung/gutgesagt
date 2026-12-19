import { ChangeDetectionStrategy, ChangeDetectorRef, Component, DestroyRef, ElementRef, OnInit, ViewChild, inject } from '@angular/core';
import { DOCUMENT } from '@angular/common';
import { CommonModule } from '@angular/common';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';

import { SpielgefuehlComponent } from '../meine-beitraege/spielgefuehl.component';
import { MeilensteineComponent } from '../meine-beitraege/meilensteine.component';
import { PunkteComponent } from '../meine-beitraege/punkte.component';
import { RanglisteComponent } from '../meine-beitraege/rangliste.component';
import { SpielgefuehlService, SpielgefuehlStand, punkteWirksam } from '../services/spielgefuehl.service';
import { UsageTrackingService } from '../services/usage-tracking.service';
import { EINWILLIGUNG_PFAD } from '../services/art9-einwilligung.service';
import { tabMitTasteWaehlen } from '../shared/tab-tasten';
import { FORTSCHRITT_TAB_PARAM, FortschrittStandService, FortschrittTab, fortschrittTabAus } from './fortschritt-navigation';
import { MeineTeamsComponent } from '../meine-beitraege/meine-teams.component';
import { PunkteflugComponent } from '../shared/punkteflug/punkteflug.component';
import { SaisonZielComponent } from '../saison-ziel/saison-ziel.component';
import { TeamsService } from '../services/teams.service';
import { ROUTES } from '../shared/constants/app.constants';
import { MatIconModule } from '@angular/material/icon';

/** Höhe der klebenden Reiterleiste am <html>, für scroll-padding-top (styles.css, WCAG 2.4.11). */
export const REITER_HOEHE_VARIABLE = '--reiter-hoehe';

/** So lange wartet die Seite auf Spielgefühl, Saison und Level; was später antwortet, steht unten. */
export const SAISON_WARTEZEIT_MS = 1500;

/** Anker der Spielgefühl-Karte in den Datenschutz-Einstellungen. */
export const SPIELGEFUEHL_ANKER = 'spielgefuehl';

/** Drei Reiter (Sebastian 01.12., „3 Reiter mit Teams“). */
const TABS: ReadonlyArray<{ wert: FortschrittTab; name: string }> = [
  { wert: 'rangliste', name: 'Rangliste' },
  { wert: 'teams', name: 'Teams' },
  { wert: 'meilensteine', name: 'Meilensteine' },
];

/**
 * Der Satz unter der Pflanze: die Wirkung zuerst, nicht die Summe (Gefüllt = tun, Zahlen als
 * Satz, Sebastian 16.12.2026). Die Aufschlüsselung steht hinter ⓘ.
 */
export function punkteSatz(gesamt: number, wirkung: number | null): string {
  if (gesamt === 1) {
    return 'Du hast insgesamt 1 Punkt.';
  }
  if (!wirkung || wirkung < 1) {
    return `Du hast insgesamt ${gesamt} Punkte.`;
  }
  const anteil = wirkung >= gesamt ? `Alle deine ${gesamt} Punkte` : `${wirkung} deiner ${gesamt} Punkte`;
  return `${anteil} hast du, weil andere deine Beiträge nutzen oder ihnen zustimmen.`;
}

/**
 * Die Seite „Fortschritt“ (Sebastian 01.12.; vorher „voll vergraben“ unten in „Meine
 * Beiträge“), ein Ziel der Hauptnavigation. Nur Platzierung, keine neue Einwilligung: Jede
 * Karte fragt und zeigt wie bisher selbst.
 *
 * - Zuoberst für alle, was alle zusammen in der Saison geschafft haben (Sebastian 15.12.2026).
 * - Spielgefühl aus, noch offen oder neu gefragt (`neu_fragen`: die bisherige Stufe wirkt weiter,
 *   die Reiter bleiben): darunter die Wahl (app-spielgefuehl, Frage ohne Budget,
 *   weil die Person die Seite selbst geöffnet hat). Wer hier wählt, behält die Karte für
 *   diesen Besuch, damit nichts springt und der Fokus bleibt.
 * - Spielgefühl an: oben unter der Pflanze der Satz zur Wirkung, die eigene Aufschlüsselung
 *   hinter ⓘ (16.12.2026), darunter die Reiter Rangliste · Teams · Meilensteine; die Wahl liegt
 *   dann in den Datenschutz-Einstellungen, hier nur der Link „Spielgefühl ändern“. Bei „Nur für mich“ sagt die Rangliste, wie man mitspielt.
 * - Teams („Meine Teams“, seit 01.12. hier statt in „Meine Beiträge“) hängen nicht am
 *   Spielgefühl: Ohne wirksames Spielgefühl steht unter der Wahl nur der Bereich Teams. Den Reiter
 *   gibt es, solange die Karte etwas zeigt (Paket Teams an oder eigene Teams zum Verlassen), und
 *   immer über ?tab=teams (Link „Meine Teams“ auf „Meine Beiträge“, Jura 01.12.).
 * - Ohne Schalter spielgefuehl_buehne (bisheriges Modell): die Reiter, solange die Punkte
 *   eingeschaltet sind; die Karten fragen dort selbst (Häkchen, Rangliste).
 * - Ein Reiter lädt erst beim ersten Öffnen. Das Öffnen von Meilensteine gilt wie bisher als
 *   „gesehen“; solange ein erreichter Meilenstein noch nicht angezeigt wurde, pulsiert der Reiter.
 */
@Component({
  selector: 'app-fortschritt',
  standalone: true,
  imports: [CommonModule, RouterLink, MatIconModule, SpielgefuehlComponent, MeilensteineComponent, PunkteComponent, RanglisteComponent, MeineTeamsComponent, PunkteflugComponent, SaisonZielComponent],
  templateUrl: './fortschritt.component.html',
  styleUrls: ['../shared/tabs.css', './fortschritt.component.css'],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class FortschrittComponent implements OnInit {
  private readonly spielgefuehl = inject(SpielgefuehlService);
  private readonly usageTracking = inject(UsageTrackingService);
  private readonly fortschritt = inject(FortschrittStandService);
  private readonly teamsService = inject(TeamsService);
  private readonly route = inject(ActivatedRoute);
  private readonly cdr = inject(ChangeDetectorRef);
  private readonly destroyRef = inject(DestroyRef);
  private readonly document = inject(DOCUMENT);
  private beobachter?: ResizeObserver;

  /**
   * Die Reiterleiste klebt am Handy unter dem Kopf (styles.css). Ihre Höhe steht als
   * --reiter-hoehe am <html>, damit Fokus darunter nicht verdeckt wird, auch wenn die
   * Reiter bei großer Schrift umbrechen. Kommt und geht mit der Leiste.
   */
  @ViewChild('reiterleiste')
  set reiterleiste(ref: ElementRef<HTMLElement> | undefined) {
    this.beobachter?.disconnect();
    this.beobachter = undefined;
    const wurzel = this.document.documentElement;
    if (!ref || typeof ResizeObserver === 'undefined') {
      wurzel.style.removeProperty(REITER_HOEHE_VARIABLE);
      return;
    }
    this.beobachter = new ResizeObserver(() => {
      wurzel.style.setProperty(REITER_HOEHE_VARIABLE, `${Math.ceil(ref.nativeElement.getBoundingClientRect().height)}px`);
    });
    this.beobachter.observe(ref.nativeElement);
  }

  readonly einstellungenPfad = EINWILLIGUNG_PFAD;
  readonly fortschrittPfad = ROUTES.FORTSCHRITT;
  /** Die Rangliste zeigt ihre Einladung (Schalter rangliste_fortschritt): kein eigener Hinweis. */
  ranglisteLaedtEin = false;
  /** Punkte gesamt für den Kopf der Seite; null, wenn sie mit dem Spielgefühl nicht zählen. */
  readonly punkte$ = this.fortschritt.punkte$;
  /** Der Anteil für Wirkung bei anderen, für den Satz unter der Pflanze. */
  readonly wirkung$ = this.fortschritt.wirkung$;
  /** Die Aufschlüsselung der Punkte hinter ⓘ ist aufgeklappt (Gefüllt = tun, 16.12.2026). */
  aufschluesselungOffen = false;
  readonly punkteSatz = punkteSatz;
  readonly spielgefuehlAnker = SPIELGEFUEHL_ANKER;

  /** undefined: noch unbekannt; null: Schalter spielgefuehl_buehne aus. */
  stand: SpielgefuehlStand | null | undefined = undefined;
  /** Punkte eingeschaltet (GET /punkte/status), für das bisherige Modell. */
  punkteAn = false;
  private punkteBekannt = false;
  /** Die Wahl steht oben: beim ersten bekannten Stand aus oder offen, dann für diesen Besuch. */
  wahlOben = false;
  private wahlEntschieden = false;
  /** Der Erfolg der Saison steht zuoberst, für diesen Besuch (nichts springt). */
  saisonOben = true;
  /** Die Saison hat geantwortet. */
  private saisonGeklaert = false;
  /** Der Setzling steht über Punkten und Reitern, für diesen Besuch; kam sein Level zu spät, unten. */
  pflanzeOben = true;
  /** Punkte und Level haben geantwortet (oder bei diesem Spielgefühl gibt es keine). */
  private punkteGeklaert = false;
  private wartezeitUm = false;
  private wartezeit?: ReturnType<typeof setTimeout>;
  neuerMeilenstein = false;
  /** Die Karte „Meine Teams“ zeigt etwas: Paket Teams an oder eigene Teams (zum Verlassen). */
  teamsDa = false;
  /**
   * Über die Adresse gewünscht (?tab=teams, etwa der Link „Meine Teams“ auf „Meine Beiträge“):
   * Dann steht der Bereich auch ohne Teams da, mit einem Satz statt einer leeren Seite.
   */
  private teamsGewuenscht = false;
  /** Die Teams-Abfrage hat sicher geantwortet (Stand oder 404/401/403); vorher kein Satz. */
  teamsBekannt = false;
  /** Die Karte „Meine Teams“ meldet, dass sie nichts zeigt (etwa nach dem letzten Verlassen). */
  teamsKarteLeer = false;
  /** null: noch keiner gewählt, dann der Start je Stufe (startTab). */
  private tab: FortschrittTab | null = null;
  private readonly geoeffnet = new Set<FortschrittTab>();

  ngOnInit(): void {
    this.wartezeit = setTimeout(() => {
      this.wartezeitUm = true;
      if (!this.saisonGeklaert) {
        this.saisonOben = false;
      }
      if (this.reiterAn && !this.punkteGeklaert) {
        this.pflanzeOben = false;
      }
      this.cdr.markForCheck();
    }, SAISON_WARTEZEIT_MS);
    this.destroyRef.onDestroy(() => {
      clearTimeout(this.wartezeit);
      this.beobachter?.disconnect();
      this.document.documentElement.style.removeProperty(REITER_HOEHE_VARIABLE);
    });
    // Auch auf der Seite selbst (etwa „Ansehen“ in der Snackbar): der Reiter aus der Adresse
    this.route.queryParamMap.pipe(takeUntilDestroyed(this.destroyRef)).subscribe((params) => {
      const gewuenscht = fortschrittTabAus(params.get(FORTSCHRITT_TAB_PARAM));
      if (gewuenscht === 'teams') {
        this.teamsGewuenscht = true;
      }
      if (gewuenscht) {
        this.tabWaehlen(gewuenscht);
        this.cdr.markForCheck();
      }
    });
    // Den Stand lädt die Spielgefühl-Karte selbst (oder schon die Navigation); hier nur zuhören.
    this.spielgefuehl.stand$.pipe(takeUntilDestroyed(this.destroyRef)).subscribe((stand) => {
      this.stand = stand;
      if (stand !== undefined && !this.wahlEntschieden) {
        this.wahlEntschieden = true;
        // Auch bei wirksamer Stufe, die neu gefragt wird (Jura 17.12.2026, b1): Frage oben, Punkte darunter
        this.wahlOben = !!stand && (!punkteWirksam(stand.stufe) || !!stand.neu_fragen);
      }
      this.geoeffnet.add(this.aktiverTab);
      this.gesehenPruefen();
      this.cdr.markForCheck();
    });
    this.usageTracking
      .punkteStatus()
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe((status) => {
        this.punkteAn = !!status?.aktiv;
        this.punkteBekannt = true;
        this.cdr.markForCheck();
      });
    this.fortschritt.punkteGeklaert$.pipe(takeUntilDestroyed(this.destroyRef)).subscribe((geklaert) => {
      this.punkteGeklaert = geklaert;
      this.cdr.markForCheck();
    });
    this.fortschritt.neuerMeilenstein$.pipe(takeUntilDestroyed(this.destroyRef)).subscribe((neu) => {
      this.neuerMeilenstein = neu;
      this.gesehenPruefen();
      this.cdr.markForCheck();
    });
    // Teams unabhängig vom Spielgefühl; ohne Paket und ohne eigene Teams kein Reiter
    this.teamsService
      .meine(true)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (stand) => {
          this.teamsDa = stand.teams_aktiv !== false || stand.teams.length > 0;
          this.teamsBekannt = true;
          this.cdr.markForCheck();
        },
        // Nur ein sicheres „gibt es nicht“ heißt keine Teams; bei 5xx oder Netzfehler kein Satz
        error: (fehler: { status?: number } | null) => {
          if (fehler?.status === 404 || fehler?.status === 401 || fehler?.status === 403) {
            this.teamsBekannt = true;
            this.cdr.markForCheck();
          }
        },
      });
    this.fortschritt.aktualisieren(true);
  }

  /**
   * Antwort der Karte zuoberst. Zeigt sie beim ersten Mal nichts, zieht sie nach unten:
   * Kommt beim Nachladen doch ein Stand, schiebt er nichts weg, auch nicht die Knöpfe der Einwilligung.
   */
  saisonAntwort(zeigtEtwas: boolean): void {
    if (!this.saisonGeklaert && !zeigtEtwas) {
      this.saisonOben = false;
    }
    this.saisonGeklaert = true;
  }

  /** Bis der Stand bekannt ist, steht nur die Karte (sie lädt ihn). */
  get wahlZeigen(): boolean {
    return this.stand === undefined || this.wahlOben;
  }

  /**
   * Unsichtbar, bis Spielgefühl, Saison und (mit Wahl) das Level des Setzlings feststehen: Sonst rutschte
   * schon Sichtbares weg. Höchstens die Frist lang, und nie noch einmal nach einer Wahl auf der Seite.
   */
  get wartet(): boolean {
    return (
      !this.wartezeitUm &&
      (this.stand === undefined || !this.saisonGeklaert || (!this.wahlOben && this.reiterAn && !this.punkteGeklaert))
    );
  }

  /** Die Reiter stehen: Punkte sind mit der gewählten Stufe (bzw. im bisherigen Modell) möglich. */
  get reiterAn(): boolean {
    if (this.stand === undefined) {
      return false;
    }
    return this.stand === null ? this.punkteAn : punkteWirksam(this.stand.stufe);
  }

  /** Ohne Spielgefühl-Schalter, ohne Punkte und ohne Teams: ein Satz statt einer leeren Seite. */
  get nichtsEingeschaltet(): boolean {
    return this.stand === null && this.punkteBekannt && !this.punkteAn && !this.teamsDa;
  }

  /**
   * Spielgefühl „Aus“ mit der Wahl oben: darunter die Rangliste, die dann nur Fortschritt und
   * Einladung zeigt. Nicht bei noch offener Wahl (keine Einladung neben der Frage) und nicht,
   * sobald die Reiter stehen (dort ist die Rangliste schon).
   */
  get einladungUnterWahl(): boolean {
    return this.wahlOben && this.stand?.stufe === 'aus' && !this.reiterAn;
  }

  einladungGemeldet(sichtbar: boolean): void {
    this.ranglisteLaedtEin = sichtbar;
    this.cdr.markForCheck();
  }

  /** Stufe „Nur für mich“: Statt der Rangliste steht, wie man mitspielt. */
  get ohneRangliste(): boolean {
    return this.stand?.stufe === 'fuer_mich';
  }

  /** Die Reiter dieses Stands: mit wirksamem Spielgefühl alle (Teams nur mit Karte), sonst nur Teams. */
  get tabs(): ReadonlyArray<{ wert: FortschrittTab; name: string }> {
    return TABS.filter((t) => (t.wert === 'teams' ? this.teamsDa || this.teamsGewuenscht : this.reiterAn));
  }

  /** Mehr als ein Reiter: dann als Reiterleiste, sonst steht der eine Bereich ohne Leiste da. */
  get mitReiterleiste(): boolean {
    return this.tabs.length > 1;
  }

  /** Start: Rangliste, ohne wirksames Spielgefühl Teams. */
  private get startTab(): FortschrittTab {
    return this.reiterAn ? 'rangliste' : 'teams';
  }

  /** Der gewählte Reiter, solange es ihn in diesem Stand gibt; sonst der Start. */
  get aktiverTab(): FortschrittTab {
    const tab = this.tab;
    return tab !== null && this.tabs.some((t) => t.wert === tab) ? tab : this.startTab;
  }

  /** Im Reiter Teams statt der Karte ein Satz: sicher keine Teams oder die Karte meldet leer. */
  get teamsLeer(): boolean {
    return this.teamsBekannt && (!this.teamsDa || this.teamsKarteLeer);
  }

  /** Meldung der Karte „Meine Teams“, ob sie etwas zeigt. */
  teamsKarteGemeldet(sichtbar: boolean): void {
    this.teamsKarteLeer = !sichtbar;
    this.cdr.markForCheck();
  }

  /** Der Bereich steht in diesem Stand zur Verfügung. */
  da(tab: FortschrittTab): boolean {
    return this.tabs.some((t) => t.wert === tab);
  }

  /** Einmal gezeigt (oder gerade aktiv): Der Bereich ist geladen und bleibt es. */
  offen(tab: FortschrittTab): boolean {
    return this.geoeffnet.has(tab) || this.aktiverTab === tab;
  }

  /** Der Reiter pulsiert: ein erreichter, noch nicht angezeigter Meilenstein. */
  pulsiert(tab: FortschrittTab): boolean {
    return tab === 'meilensteine' && this.neuerMeilenstein && this.aktiverTab !== 'meilensteine';
  }

  tabWaehlen(tab: FortschrittTab): void {
    this.tab = tab;
    this.geoeffnet.add(tab);
    this.gesehenPruefen();
  }

  tabTaste(event: KeyboardEvent): void {
    const tabs = this.tabs;
    const jetzt = tabs.findIndex((t) => t.wert === this.aktiverTab);
    tabMitTasteWaehlen(event, jetzt, tabs.length, (ziel) => this.tabWaehlen(tabs[ziel].wert));
  }

  /** Die Meilensteine stehen sichtbar da: Die Karte merkt sie selbst, das Signal geht aus. */
  private gesehenPruefen(): void {
    if (this.reiterAn && this.aktiverTab === 'meilensteine' && this.neuerMeilenstein) {
      this.fortschritt.meilensteineGesehen();
    }
  }
}
