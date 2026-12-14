import {
  ChangeDetectionStrategy,
  ChangeDetectorRef,
  Component,
  DestroyRef,
  ElementRef,
  EventEmitter,
  Injector,
  Input,
  Output,
  ViewChild,
  afterNextRender,
  inject,
} from '@angular/core';
import { CommonModule } from '@angular/common';
import { MatButtonModule } from '@angular/material/button';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';

import { DuellErgebnis, TeamDuell, TeamsService } from '../services/teams.service';
import { TeamMotivComponent } from '../shared/teams/team-motiv.component';
import {
  BESTMARKE_SAMMELN,
  BESTMARKE_STUFEN,
  BESTMARKE_WEG,
  DUELL_DOCH,
  DUELL_ERGEBNIS_KOMMT,
  DUELL_ERKLAERUNG,
  DUELL_LETZTE_WOCHE,
  DUELL_NEU,
  DUELL_OHNE,
  DUELL_TITEL,
  DUELL_WARTET,
  DUELL_ZURUECK,
  bestmarkeNeu,
  bestmarkeStand,
  duellDoppelsieg,
  duellVorn,
  duellWimpel,
  duellZusammen,
} from '../shared/duell-texte';

/**
 * Duell der Woche unter einem eigenen Team der aktuellen Saison (Schalter `team_duelle`,
 * ADR 0004, Ergänzung 10.12.2026). Zeigt nur, was der Server für Mitglieder liefert:
 *
 * - nie gefragt: die Frage mit dem Wortlaut vom Server und zwei gleich gewichteten Knöpfen;
 * - während der Woche nichts von der laufenden Woche (seit 13.12.2026: Erfolge zeigen, keine
 *   Aufgaben; keine Paarung, kein gemeinsamer Balken, kein „Jetzt antworten“), nur einen Satz,
 *   wann das Ergebnis kommt;
 * - nach Wochenende zuerst, was beide zusammen geschafft haben (oder den Doppelsieg), dann die
 *   Werte je Mitglied als zwei Balken und wer „lag vorn“, knapp oder deutlich (beim Doppelsieg
 *   nicht: dann haben beide gewonnen);
 * - Wimpel der Saison und die Bestmarke als Stufen 1 bis 5: erreichte farbig, eine neue
 *   hervorgehoben; offene dahinter grau als leere Plätze mit einem Satz, wie man sie bekommt
 *   (14.12.2026, wie offene Meilensteine), ohne Stand und ohne Zahl.
 *
 * Kein Rot, kein Countdown, keine Tabelle. Eine Antwort (auch das Zurücknehmen) geht sofort an
 * den Server; danach meldet die Komponente ``geaendert``, die Karte lädt neu.
 */
@Component({
  selector: 'app-team-duell',
  standalone: true,
  imports: [CommonModule, MatButtonModule, TeamMotivComponent],
  templateUrl: './team-duell.component.html',
  styleUrls: ['./team-duell.component.css'],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class TeamDuellComponent {
  @Input({ required: true }) duell!: TeamDuell;
  /** Mitgliedschaft (für die Antwort) und das eigene Team zur Anzeige. */
  @Input({ required: true }) mitgliedschaftId!: string;
  @Input({ required: true }) teamName!: string;
  @Input() motiv: string | null = null;
  @Input() motivName: string | null = null;
  /** Nach einer gespeicherten Antwort: die Karte lädt den Stand neu; Text für die Ansage. */
  @Output() readonly geaendert = new EventEmitter<string>();
  /** Eine Antwort ließ sich nicht speichern. */
  @Output() readonly fehlgeschlagen = new EventEmitter<void>();

  laeuft = false;
  /** Nach „Nein“: die Frage auf Wunsch noch einmal zeigen. */
  frageOffen = false;

  readonly titel = DUELL_TITEL;
  readonly neu = DUELL_NEU;
  readonly erklaerung = DUELL_ERKLAERUNG;
  readonly wartet = DUELL_WARTET;
  readonly ohne = DUELL_OHNE;
  readonly doch = DUELL_DOCH;
  readonly zurueck = DUELL_ZURUECK;
  readonly ergebnisKommt = DUELL_ERGEBNIS_KOMMT;
  readonly letzteWoche = DUELL_LETZTE_WOCHE;
  readonly stufen = BESTMARKE_STUFEN;
  readonly bestmarkeSammeln = BESTMARKE_SAMMELN;
  readonly bestmarkeWeg = BESTMARKE_WEG;
  readonly zusammen = duellZusammen;
  readonly doppelsieg = duellDoppelsieg;
  readonly wimpelText = duellWimpel;
  readonly bestmarkeNeu = bestmarkeNeu;
  readonly bestmarkeStand = bestmarkeStand;

  private readonly teamsService = inject(TeamsService);
  private readonly cdr = inject(ChangeDetectorRef);
  private readonly destroyRef = inject(DestroyRef);
  private readonly injector = inject(Injector);
  /** Ziel des Fokus, wenn der geklickte Knopf nach einer Antwort verschwindet (WCAG 2.4.3). */
  @ViewChild('bereich') private bereich?: ElementRef<HTMLElement>;

  /** Die Frage steht, solange nie geantwortet wurde, oder nach „Doch mitmachen“. */
  get frage(): boolean {
    return this.duell.eingewilligt === null || (this.duell.eingewilligt === false && this.frageOffen);
  }

  /** Anteil 0 bis 100 für einen Balken, nie über voll. */
  anteil(teil: number, ganz: number): number {
    return ganz > 0 ? Math.min(100, Math.round((teil / ganz) * 100)) : 0;
  }

  /** Breite der beiden Balken je Mitglied: der höhere Wert füllt den Balken. */
  breite(wert: number | null, e: DuellErgebnis): number {
    const hoechster = Math.max(e.eigener_wert, e.partner_wert ?? 0);
    return this.anteil(wert ?? 0, hoechster);
  }

  /** „0,5“ statt „0.5“, für Screenreader am Balken. */
  wert(zahl: number | null): string {
    return (zahl ?? 0).toLocaleString('de-DE', { maximumFractionDigits: 1 });
  }

  vornText(e: DuellErgebnis): string | null {
    return duellVorn(e.vorn, e.abstand, e.partner?.name ?? '');
  }

  antworten(teilnehmen: boolean): void {
    if (this.laeuft) {
      return;
    }
    this.laeuft = true;
    this.teamsService
      .duell(this.mitgliedschaftId, teilnehmen, this.duell.kennung)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: () => {
          this.laeuft = false;
          this.frageOffen = false;
          this.duell = { ...this.duell, eingewilligt: teilnehmen };
          this.cdr.markForCheck();
          this.fokusHalten();
          this.geaendert.emit(
            teilnehmen
              ? `Du machst im Duell der Woche von Team ${this.teamName} mit.`
              : `Du bist in Team ${this.teamName} ohne Duell dabei.`,
          );
        },
        error: () => {
          this.laeuft = false;
          this.cdr.markForCheck();
          this.fehlgeschlagen.emit();
        },
      });
  }

  dochMitmachen(): void {
    this.frageOffen = true;
    this.cdr.markForCheck();
    this.fokusHalten();
  }

  /** Nach dem Neuzeichnen: Fokus auf den Bereich, falls der geklickte Knopf weg ist. */
  private fokusHalten(): void {
    afterNextRender(
      () => {
        if (!document.activeElement || document.activeElement === document.body) {
          this.bereich?.nativeElement.focus();
        }
      },
      { injector: this.injector },
    );
  }
}
