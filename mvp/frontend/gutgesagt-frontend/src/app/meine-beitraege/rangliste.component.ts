import { ChangeDetectionStrategy, ChangeDetectorRef, Component, DestroyRef, ElementRef, EventEmitter, Input, OnInit, Output, QueryList, ViewChild, ViewChildren, inject } from '@angular/core';
import { CommonModule } from '@angular/common';
import { MatButtonModule } from '@angular/material/button';
import { RouterLink } from '@angular/router';
import { Subject } from 'rxjs';
import { map } from 'rxjs/operators';

import { RanglisteFortschritt, RanglisteService, RanglisteStand, RanglistenPlatz } from '../services/rangliste.service';
import { FunktionenService } from '../services/funktionen.service';
import { MITEINANDER_SCHALTER, MiteinanderService } from '../services/miteinander.service';
import { EINWILLIGUNG_PFAD } from '../services/art9-einwilligung.service';
import { SpielgefuehlService } from '../services/spielgefuehl.service';
import { AUS_NACHLADEN_MS, NACHLADEN_MS, nachladeStrom, ohneRechte } from '../shared/selbst-nachladen';
import { HerausforderungComponent } from './herausforderung.component';
import { KleineRanglisteComponent } from './kleine-rangliste.component';

export const RANGLISTE_JA = 'Ja, zeigt mich in der Rangliste';
export const RANGLISTE_NEIN = 'Nein, ohne Rangliste';

/**
 * Rangliste der laufenden Saison auf der Seite „Fortschritt“ (#793), erster Reiter.
 *
 * - Gefragt wird einmal, sobald es eine laufende Saison gibt und beide Voraussetzungen
 *   gelten (Art.-9-Einwilligung, „Punkte und Meilensteine“): der volle Wortlaut und
 *   zwei gleichwertige Knöpfe, nichts vorbelegt. Die Frage steht unter den Punkten,
 *   nie davor: Punkte gibt es auch ohne Rangliste.
 * - Wer mitmacht, sieht die ersten zehn Plätze und den eigenen, erst ab zehn
 *   Teilnehmenden; darunter vergangene Saisons nur als eigene Summe. Der Name ist der
 *   zufällige Ranglistenname, außer die Person wählt hier aktiv ihren Anzeigenamen.
 * - „Aus der Rangliste nehmen“ wirkt sofort, ohne Rückfrage, so leicht wie das Ja.
 * - Schalter `rangliste_fortschritt` (Jura 08.12.2026): Unter zehn steht, wie viele schon
 *   mitmachen, ab sechs als „N von 10“ mit Leiste, ohne Namen. Wer im Spielgefühl-Modell nicht
 *   mitspielt, sieht nur das und eine Einladung mit Link zur Spielgefühl-Wahl, ohne eigene Frage.
 *
 * Ohne Schalter (`aktiv: false`, bei einem älteren Backend 404) oder ohne Anmeldung zeigt
 * die Komponente nichts. Sie lädt selbst nach, auch nach jeder Antwort; ohne Schalter nur
 * alle AUS_NACHLADEN_MS.
 */
@Component({
  selector: 'app-rangliste',
  standalone: true,
  imports: [CommonModule, MatButtonModule, RouterLink, HerausforderungComponent, KleineRanglisteComponent],
  templateUrl: './rangliste.component.html',
  styleUrls: ['./rangliste.component.css'],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class RanglisteComponent implements OnInit {
  stand: RanglisteStand | null = null;
  /** Nach einem Nein erneut gefragt („Doch mitmachen“): Zustimmen nur mit dem Wortlaut vor Augen. */
  frageOffen = false;
  speichert = false;
  fehler = false;
  ansage = '';
  /** Schalter rangliste_klein und herausforderung: ohne sie fragt und zeigt ihr Teil nichts. */
  readonly kleineAn = inject(FunktionenService).an(MITEINANDER_SCHALTER.klein);
  readonly herausforderungAn = inject(FunktionenService).an(MITEINANDER_SCHALTER.herausforderung);
  /** Die kleine Rangliste steht; der Satz „erscheint, sobald …“ entfällt dann. */
  readonly kleineDa$ = inject(MiteinanderService).stand$.pipe(
    map((stand) => !!stand?.klein?.moeglich && stand.klein.plaetze.length > 0),
  );
  readonly ja = RANGLISTE_JA;
  readonly nein = RANGLISTE_NEIN;
  /** Nach einer Antwort verschwinden die Knöpfe; der Fokus geht auf die Überschrift. */
  @ViewChild('titel') titel?: ElementRef<HTMLElement>;
  /** Die beiden Knöpfe für den Namen; nach einem Fehler zurück auf die gespeicherte Wahl. */
  @ViewChildren('nameWahl') nameWahl?: QueryList<ElementRef<HTMLInputElement>>;
  /** Wohin die Einladung führt: die Spielgefühl-Wahl (Standard: Datenschutz-Einstellungen). */
  @Input() wahlPfad = EINWILLIGUNG_PFAD;
  @Input() wahlAnker = 'spielgefuehl';
  /** Ob gerade die Einladung steht; die Seite „Fortschritt“ spart sich dann ihren Hinweis. */
  @Output() readonly einladungSichtbar = new EventEmitter<boolean>();
  private einladungGemeldet: boolean | null = null;

  private readonly service = inject(RanglisteService);
  private readonly spielgefuehl = inject(SpielgefuehlService);
  private readonly cdr = inject(ChangeDetectorRef);
  private readonly destroyRef = inject(DestroyRef);
  private readonly anstoss$ = new Subject<void>();
  private erstes = true;
  /** Der Server meldet den Schalter aus (`aktiv: false`): seltener nachladen. */
  private aus = false;

  ngOnInit(): void {
    const abo = nachladeStrom(() => this.service.laden(!this.erstes), {
      sofort: true,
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
        // Schalter aus oder abgemeldet: nichts zeigen. Sonst bleibt der letzte Stand stehen.
        if (status === 404 || status === 401 || status === 403) {
          this.stand = null;
        }
      }
      this.einladungMelden();
      this.cdr.markForCheck();
    });
    // Spielgefühl-Modell: Eine neue Stufe zeigt die Liste sofort oder nimmt sie weg.
    let stufeBekannt = false;
    const stufeAbo = this.spielgefuehl.stufe$.subscribe((stufe) => {
      if (stufe === undefined) {
        return;
      }
      if (stufeBekannt) {
        this.anstoss$.next();
      }
      stufeBekannt = true;
    });
    this.destroyRef.onDestroy(() => {
      abo.unsubscribe();
      stufeAbo.unsubscribe();
    });
  }

  /** Nimmt teil und erfüllt die Voraussetzungen. */
  get dabei(): boolean {
    return !!this.stand && this.stand.teilnehmen === true && this.stand.voraussetzungen;
  }

  /** Spielgefühl-Modell: Teilnahme und Name wählt die Person dort, hier nur die Liste. */
  get buehne(): boolean {
    return this.stand?.buehne === true;
  }

  /** Wie weit es bis zur Rangliste ist (Schalter rangliste_fortschritt, nur unter zehn). */
  get fortschritt(): RanglisteFortschritt | null {
    return this.stand?.saison ? (this.stand.fortschritt ?? null) : null;
  }

  /** „N von 10“ nur ab sechs (die Zahl liefert der Server erst dann). */
  get fortschrittZahl(): number | null {
    return this.fortschritt?.teilnehmende ?? null;
  }

  /** Breite der Leiste in Prozent. */
  get fortschrittProzent(): number {
    const min = this.stand?.min_teilnehmende || 10;
    return Math.min(100, Math.round(((this.fortschrittZahl ?? 0) / min) * 100));
  }

  /** Spielgefühl-Modell, spielt nicht mit: nur Fortschritt und Einladung zur Wahl. */
  get einladung(): boolean {
    return this.buehne && !this.dabei && !this.ruhend && this.fortschritt !== null;
  }

  /** Einmal fragen: laufende Saison, Voraussetzungen erfüllt, noch nie geantwortet. */
  get fragen(): boolean {
    const stand = this.stand;
    if (!stand || !stand.voraussetzungen || !stand.saison || this.buehne) {
      return false;
    }
    return this.frageOffen || !stand.gefragt;
  }

  /** Etwas zu zeigen: die Frage, die eigene Teilnahme oder ein früheres Nein zum Ändern. */
  get sichtbar(): boolean {
    const stand = this.stand;
    if (!stand) {
      return false;
    }
    if (this.buehne) {
      return this.dabei || this.ruhend || this.einladung;
    }
    return this.fragen || this.dabei || this.ruhend || (stand.gefragt && stand.voraussetzungen && !!stand.saison);
  }

  /**
   * Ja gegeben, aber eine Voraussetzung fehlt gerade: nicht in der Rangliste, der
   * Widerruf bleibt trotzdem hier erreichbar.
   */
  get ruhend(): boolean {
    return !!this.stand && this.stand.teilnehmen === true && !this.stand.voraussetzungen;
  }

  /** Gespeichert ist der Anzeigename als Name in der Rangliste (und es gibt einen). */
  get mitAnzeigename(): boolean {
    return !!this.stand && this.stand.mit_anzeigename && !!this.stand.anzeigename;
  }

  /** Der eigene Platz unter den ersten zehn oder darunter. */
  get eigener(): RanglistenPlatz | null {
    const liste = this.stand?.rangliste;
    return liste ? (liste.oben.find((p) => p.ich) ?? liste.eigener) : null;
  }

  doch(): void {
    this.frageOffen = true;
    this.cdr.markForCheck();
  }

  antworten(teilnehmen: boolean): void {
    this.speichern(teilnehmen, false, teilnehmen ? 'Du bist in der Rangliste.' : 'Du bist nicht in der Rangliste.');
  }

  /** Ranglistenname oder Anzeigename; nur auf aktive Wahl der Anzeigename. */
  nameWaehlen(mitAnzeigename: boolean): void {
    if (!this.stand || this.stand.mit_anzeigename === mitAnzeigename) {
      return;
    }
    this.speichern(
      true,
      mitAnzeigename,
      mitAnzeigename ? 'In der Rangliste steht jetzt dein Anzeigename.' : 'In der Rangliste steht jetzt dein Ranglistenname.',
    );
  }

  private speichern(teilnehmen: boolean, mitAnzeigename: boolean, ansage: string): void {
    const stand = this.stand;
    if (!stand || this.speichert) {
      return;
    }
    this.speichert = true;
    this.fehler = false;
    this.ansage = '';
    this.service.antworten(teilnehmen, mitAnzeigename, stand.aktueller_wortlaut.kennung).subscribe({
      next: () => {
        this.speichert = false;
        this.frageOffen = false;
        this.stand = { ...stand, gefragt: true, teilnehmen, mit_anzeigename: teilnehmen && mitAnzeigename };
        this.ansage = ansage;
        this.cdr.detectChanges();
        this.titel?.nativeElement.focus();
        this.anstoss$.next();
      },
      error: () => {
        this.speichert = false;
        this.fehler = true;
        // Die Bindung [checked] hat sich nicht geändert, also setzt Angular den angeklickten
        // Knopf nicht zurück: Sonst sähe die Person eine Wahl, die nicht gespeichert ist.
        this.nameWahlZuruecksetzen();
        this.cdr.markForCheck();
      },
    });
  }

  private einladungMelden(): void {
    const jetzt = this.einladung;
    if (jetzt !== this.einladungGemeldet) {
      this.einladungGemeldet = jetzt;
      this.einladungSichtbar.emit(jetzt);
    }
  }

  private nameWahlZuruecksetzen(): void {
    const gespeichert = this.mitAnzeigename ? 'anzeigename' : 'zufall';
    this.nameWahl?.forEach((ref) => (ref.nativeElement.checked = ref.nativeElement.value === gespeichert));
  }
}
