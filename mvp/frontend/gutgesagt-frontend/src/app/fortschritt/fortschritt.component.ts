import { ChangeDetectionStrategy, ChangeDetectorRef, Component, DestroyRef, OnInit, inject } from '@angular/core';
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
import { FORTSCHRITT_TAB_PARAM, FortschrittStandService, FortschrittTab } from './fortschritt-navigation';

/** Anker der Spielgefühl-Karte in den Datenschutz-Einstellungen. */
export const SPIELGEFUEHL_ANKER = 'spielgefuehl';

/** Reihenfolge laut Sebastian 01.12.: „Erst Rangliste, dann Punkte, dann Meilensteine.“ */
const TABS: ReadonlyArray<{ wert: FortschrittTab; name: string }> = [
  { wert: 'rangliste', name: 'Rangliste' },
  { wert: 'punkte', name: 'Punkte' },
  { wert: 'meilensteine', name: 'Meilensteine' },
];

/**
 * Die Seite „Fortschritt“ (Sebastian 01.12.; vorher „voll vergraben“ unten in „Meine
 * Beiträge“), ein Ziel der Hauptnavigation. Nur Platzierung, keine neue Einwilligung: Jede
 * Karte fragt und zeigt wie bisher selbst.
 *
 * - Spielgefühl aus oder noch offen: oben die Wahl (app-spielgefuehl, Frage ohne Budget,
 *   weil die Person die Seite selbst geöffnet hat). Wer hier wählt, behält die Karte für
 *   diesen Besuch, damit nichts springt und der Fokus bleibt.
 * - Spielgefühl an: die Reiter Rangliste · Punkte · Meilensteine; die Wahl liegt dann in den
 *   Datenschutz-Einstellungen, hier nur der Link „Spielgefühl ändern“.
 * - Bei „Nur für mich“ sagt der Reiter Rangliste, wie man mitspielt; Start ist dann Punkte.
 * - Ohne Schalter spielgefuehl_buehne (bisheriges Modell): die Reiter, solange die Punkte
 *   eingeschaltet sind; die Karten fragen dort selbst (Häkchen, Rangliste).
 * - Ein Reiter lädt erst beim ersten Öffnen. Das Öffnen von Meilensteine gilt wie bisher als
 *   „gesehen“; solange ein erreichter Meilenstein noch nicht angezeigt wurde, pulsiert der Reiter.
 */
@Component({
  selector: 'app-fortschritt',
  standalone: true,
  imports: [CommonModule, RouterLink, SpielgefuehlComponent, MeilensteineComponent, PunkteComponent, RanglisteComponent],
  templateUrl: './fortschritt.component.html',
  styleUrls: ['../shared/tabs.css', './fortschritt.component.css'],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class FortschrittComponent implements OnInit {
  private readonly spielgefuehl = inject(SpielgefuehlService);
  private readonly usageTracking = inject(UsageTrackingService);
  private readonly fortschritt = inject(FortschrittStandService);
  private readonly route = inject(ActivatedRoute);
  private readonly cdr = inject(ChangeDetectorRef);
  private readonly destroyRef = inject(DestroyRef);

  readonly einstellungenPfad = EINWILLIGUNG_PFAD;
  /** Punkte gesamt für den Kopf der Seite; null, wenn sie mit dem Spielgefühl nicht zählen. */
  readonly punkte$ = this.fortschritt.punkte$;
  readonly spielgefuehlAnker = SPIELGEFUEHL_ANKER;

  /** undefined: noch unbekannt; null: Schalter spielgefuehl_buehne aus. */
  stand: SpielgefuehlStand | null | undefined = undefined;
  /** Punkte eingeschaltet (GET /punkte/status), für das bisherige Modell. */
  punkteAn = false;
  private punkteBekannt = false;
  /** Die Wahl steht oben: beim ersten bekannten Stand aus oder offen, dann für diesen Besuch. */
  wahlOben = false;
  private wahlEntschieden = false;
  neuerMeilenstein = false;
  /** null: noch keiner gewählt, dann der Start je Stufe (startTab). */
  private tab: FortschrittTab | null = null;
  private readonly geoeffnet = new Set<FortschrittTab>();

  ngOnInit(): void {
    // Auch auf der Seite selbst (etwa „Ansehen“ in der Snackbar): der Reiter aus der Adresse
    this.route.queryParamMap.pipe(takeUntilDestroyed(this.destroyRef)).subscribe((params) => {
      const gewuenscht = TABS.find((t) => t.wert === params.get(FORTSCHRITT_TAB_PARAM));
      if (gewuenscht) {
        this.tabWaehlen(gewuenscht.wert);
        this.cdr.markForCheck();
      }
    });
    // Den Stand lädt die Spielgefühl-Karte selbst (oder schon die Navigation); hier nur zuhören.
    this.spielgefuehl.stand$.pipe(takeUntilDestroyed(this.destroyRef)).subscribe((stand) => {
      this.stand = stand;
      if (stand !== undefined && !this.wahlEntschieden) {
        this.wahlEntschieden = true;
        this.wahlOben = !!stand && !punkteWirksam(stand.stufe);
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
    this.fortschritt.neuerMeilenstein$.pipe(takeUntilDestroyed(this.destroyRef)).subscribe((neu) => {
      this.neuerMeilenstein = neu;
      this.gesehenPruefen();
      this.cdr.markForCheck();
    });
    this.fortschritt.aktualisieren(true);
  }

  /** Bis der Stand bekannt ist, steht nur die Karte (sie lädt ihn). */
  get wahlZeigen(): boolean {
    return this.stand === undefined || this.wahlOben;
  }

  /** Die Reiter stehen: Punkte sind mit der gewählten Stufe (bzw. im bisherigen Modell) möglich. */
  get reiterAn(): boolean {
    if (this.stand === undefined) {
      return false;
    }
    return this.stand === null ? this.punkteAn : punkteWirksam(this.stand.stufe);
  }

  /** Ohne Spielgefühl-Schalter und ohne Punkte: ein Satz statt einer leeren Seite. */
  get nichtsEingeschaltet(): boolean {
    return this.stand === null && this.punkteBekannt && !this.punkteAn;
  }

  /** Stufe „Nur für mich“: Der Reiter Rangliste sagt, wie man mitspielt. */
  get ohneRangliste(): boolean {
    return this.stand?.stufe === 'fuer_mich';
  }

  readonly tabs = TABS;

  /** Start: Rangliste, bei „Nur für mich“ Punkte. */
  private get startTab(): FortschrittTab {
    return this.ohneRangliste ? 'punkte' : 'rangliste';
  }

  get aktiverTab(): FortschrittTab {
    return this.tab ?? this.startTab;
  }

  offen(tab: FortschrittTab): boolean {
    return this.geoeffnet.has(tab);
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
    const jetzt = TABS.findIndex((t) => t.wert === this.aktiverTab);
    tabMitTasteWaehlen(event, jetzt, TABS.length, (ziel) => this.tabWaehlen(TABS[ziel].wert));
  }

  /** Die Meilensteine stehen sichtbar da: Die Karte merkt sie selbst, das Signal geht aus. */
  private gesehenPruefen(): void {
    if (this.reiterAn && this.aktiverTab === 'meilensteine' && this.neuerMeilenstein) {
      this.fortschritt.meilensteineGesehen();
    }
  }
}
