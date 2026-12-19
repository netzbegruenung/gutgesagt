import {
  ChangeDetectionStrategy,
  ChangeDetectorRef,
  Component,
  DestroyRef,
  ElementRef,
  EventEmitter,
  Injectable,
  Injector,
  OnInit,
  Output,
  ViewChild,
  afterNextRender,
  inject,
} from '@angular/core';
import { CommonModule } from '@angular/common';
import { MatButtonModule } from '@angular/material/button';
import { MatDialog, MatDialogModule } from '@angular/material/dialog';
import { MatSlideToggleChange, MatSlideToggleModule } from '@angular/material/slide-toggle';
import { RouterLink } from '@angular/router';
import { Subject } from 'rxjs';
import { filter } from 'rxjs/operators';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';

import { Clipboard } from '@angular/cdk/clipboard';

import { MeinTeam, MeineTeams, TeamQuest, TeamlinkPlaetze, TeamsService } from '../services/teams.service';
import { einladungslink } from '../shared/einladung/einladung.service';
import { TeilenService } from '../shared/teilen.service';
import { AUS_NACHLADEN_MS, NACHLADEN_MS, nachladeStrom, ohneRechte } from '../shared/selbst-nachladen';
import { TeamPilleComponent } from '../shared/teams/team-pille.component';
import { TeamDuellComponent } from './team-duell.component';
import { DUELL_JA_GESPEICHERT, DUELL_OHNE, DUELL_ZURUECK } from '../shared/duell-texte';
import {
  MEINE_TEAMS_TITEL,
  TEAM_ALLE_UNTER_ZEHN,
  TEAM_HAEPPCHEN_ZIEL_NAME,
  TEAM_EINLADEN,
  TEAM_EINLADEN_KEIN_LINK,
  TEAM_ERSTE_WOCHE,
  TEAM_LIVE_HINWEIS,
  TEAM_LIVE_HINWEIS_MEHR,
  TEAM_LIVE_LAEUFT_NOCH,
  TEAM_LIVE_STUNDE_LAEUFT_NOCH,
  TEAM_VERLASSEN,
  TEAM_WAECHST_NOCH,
  TEAM_WOCHENZIEL_NAME,
  TEAM_ZUM_SAMMELN,
  teamEinladenSatz,
  teamEinladenTeilenText,
  teamHaeppchenZielWeg,
  teamLiveMitglieder,
  teamLiveTag,
  teamLiveVortag,
  teamQuestGeschafft,
  teamQuestStufe,
  teamUmbenennungHinweis,
  teamWocheTitel,
  teamWochenzielWeg,
  wocheVorBeitritt,
} from '../shared/team-texte';
import {
  BestaetigungsDialogComponent,
  BestaetigungsDialogDaten,
} from '../shared/components/bestaetigungs-dialog/bestaetigungs-dialog.component';

/**
 * Für welche Teams der Hinweis an Bestandsmitglieder (team_live) in dieser Sitzung der App
 * schon stand: nur im Arbeitsspeicher, nichts auf dem Gerät (ein Merker im Speicher des
 * Geräts bräuchte eine Prüfung nach § 25 TDDDG und einen Absatz in der Erklärung).
 */
@Injectable({ providedIn: 'root' })
export class TeamLiveHinweisMerker {
  private readonly gezeigt = new Set<string>();

  /** True beim ersten Mal je Team und Sitzung (und merkt es). */
  erstmals(teamId: string): boolean {
    if (this.gezeigt.has(teamId)) {
      return false;
    }
    this.gezeigt.add(teamId);
    return true;
  }
}

/**
 * Stand von „Leute einladen“ je Team: lädt, ein offener Teamlink (Adresse und Stufe der freien
 * Plätze, nie die Zahl), keiner offen oder ein Fehler beim Laden.
 */
export type EinladenStand =
  | { art: 'laedt' }
  | { art: 'link'; url: string; plaetze: TeamlinkPlaetze; kopiert: boolean; kopierenFehler?: boolean }
  | { art: 'keiner' }
  | { art: 'fehler' };

/** Die Rückfrage vor „Team verlassen“: endgültig, die Nummer wird nicht neu vergeben. */
export function verlassenFrage(team: MeinTeam): BestaetigungsDialogDaten {
  return {
    titel: `Team ${team.team_name} verlassen?`,
    text:
      `Wir löschen sofort, dass du im Team ${team.team_name} (Saison ${team.saison}) bist, samt deiner Nr. ${team.nummer}. ` +
      'Die Nummer vergeben wir nicht neu. Damit widerrufst du deine Einwilligung für dieses Team.',
    ja: TEAM_VERLASSEN,
    nein: 'Abbrechen',
    warnung: true,
  };
}

/**
 * „Meine Teams“ im Reiter Teams der Seite „Fortschritt“ (bis 01.12.2026 in „Meine Beiträge“; Glossar „Team“): die
 * eigenen Teams als Medaillon-Pillen mit Motiv, Name, „Nr. N“ und Saison; die der
 * aktuellen Saison oben, vergangene Saisons darunter als Abzeichen. Sichtbar nur für die
 * Person selbst; je Team „Team verlassen“ (mit Rückfrage, löscht sofort).
 *
 * Wirkt der Schalter teams_oeffentlich, steht darunter der Umschalter „Öffentlich am Namen
 * zeigen“ mit dem Wortlaut der Einwilligung davor; sonst fehlt er. Ist der Schalter teams
 * aus, stehen die eigenen Teams weiter da, mit „Team verlassen“ (Widerruf so leicht wie die
 * Einwilligung); ohne eigene Teams (`teams: []`, `teams_aktiv: false`) fehlt die Karte. Die
 * Karte lädt selbst nach, auch nach jeder Handlung; ohne Schalter und ohne eigene Teams nur
 * alle AUS_NACHLADEN_MS.
 *
 * Unter einem Team der aktuellen Saison steht, was der Server dazu liefert: der
 * Team-Fortschritt der letzten abgeschlossenen Woche (nur gerundet, unter 5 Mitgliedern
 * „Euer Team wächst noch …“) und die Team-Quest (nach Wochenende nur „geschafft“). Was das
 * Team in der laufenden Woche erreichen kann (Wochenziel, Häppchen-Ziel), steht hinten in der
 * Karte unter „Zum Sammeln“ grau wie offene Meilensteine: Name und Weg, kein Stand, kein
 * Balken (Maintainer 13./14.12.2026). Ohne die Schalter fehlt alles davon.
 *
 * Mit Team live (Basisfunktion seit v1.8.0, Jura 19.12.2026 Weg A) steht in Teams ab 20
 * Mitgliedern daneben der Stand des Vortags („Gestern: rund 80“), an Veranstaltungstagen der
 * des laufenden Tags („Heute bis 14 Uhr: rund 80“), die Zahl der Mitglieder und die Quest in
 * Dritteln, alles vom Server vorberechnet. Wer vor dem Auslösen eingewilligt hat, sieht dazu
 * einmal je Sitzung den Hinweis.
 *
 * Mit dem Schalter team_duelle steht unter einem Team der aktuellen Saison das Duell der Woche
 * (TeamDuellComponent): Frage, gemeinsamer Balken, nach Wochenende das Ergebnis, Wimpel und
 * Bestmarke.
 *
 * Je Team der aktuellen Saison (und nur mit Schalter teams) steht „Leute einladen“: Es lädt
 * einen offenen Teamlink genau dieses Teams mit „Noch Plätze frei“ oder „Nur noch wenige Plätze“,
 * nie der genauen Zahl (GLOSSARY.md „Teamlink“)
 * zum Kopieren oder Teilen; ohne offenen Link nur der Hinweis, kein Knopf zum Teilen. Die
 * Mitgliedschaft sagt nicht, über welchen Link sie entstand; der Server nimmt den Link mit
 * den meisten Restplätzen.
 */
@Component({
  selector: 'app-meine-teams',
  standalone: true,
  imports: [CommonModule, MatButtonModule, MatDialogModule, MatSlideToggleModule, RouterLink, TeamPilleComponent, TeamDuellComponent],
  templateUrl: './meine-teams.component.html',
  styleUrls: ['./meine-teams.component.css'],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class MeineTeamsComponent implements OnInit {
  /** null: (noch) nichts zu zeigen, etwa Schalter aus oder nicht angemeldet. */
  stand: MeineTeams | null = null;
  /**
   * Nach jedem bekannten Stand: ob die Karte etwas zeigt. Der Reiter Teams auf „Fortschritt“
   * zeigt sonst einen Satz statt einer leeren Fläche (etwa nach dem letzten „Team verlassen“
   * bei ausgeschaltetem Paket).
   */
  @Output() readonly sichtbarGemeldet = new EventEmitter<boolean>();
  /** Eine Handlung läuft (verlassen oder umschalten). */
  laeuft = false;
  fehler: string | null = null;
  /** Ansage nach einer Handlung, für Screenreader (role="status"). */
  ansage = '';
  readonly titel = MEINE_TEAMS_TITEL;
  readonly verlassenText = TEAM_VERLASSEN;
  readonly einladenText = TEAM_EINLADEN;
  readonly einladenKeinLink = TEAM_EINLADEN_KEIN_LINK;
  readonly einladenSatz = teamEinladenSatz;
  /** „Leute einladen“ je Team (Mitgliedschafts-ID); fehlt: zugeklappt. */
  readonly einladen = new Map<string, EinladenStand>();
  readonly kopierenFehler = 'Kopieren hat nicht geklappt. Markier den Link oben und kopier ihn selbst.';
  /** trackBy der Listen: Einträge bleiben beim Nachladen stehen, samt Fokus. */
  readonly teamId = (_: number, team: MeinTeam): string => team.id;
  readonly waechstNoch = TEAM_WAECHST_NOCH;
  readonly questGeschafft = teamQuestGeschafft;
  /** Offene Plätze hinten in der Karte (14.12.2026): Name und Weg, ohne Stand. */
  readonly zumSammeln = TEAM_ZUM_SAMMELN;
  readonly wochenzielName = TEAM_WOCHENZIEL_NAME;
  readonly wochenzielWeg = teamWochenzielWeg;
  readonly haeppchenZielName = TEAM_HAEPPCHEN_ZIEL_NAME;
  readonly haeppchenZielWeg = teamHaeppchenZielWeg;
  readonly wocheTitel = teamWocheTitel;
  readonly ersteWoche = TEAM_ERSTE_WOCHE;
  readonly liveTag = teamLiveTag;
  readonly liveVortag = teamLiveVortag;
  readonly liveLaeuftNoch = TEAM_LIVE_LAEUFT_NOCH;
  readonly liveStundeLaeuftNoch = TEAM_LIVE_STUNDE_LAEUFT_NOCH;
  readonly liveMitglieder = teamLiveMitglieder;
  readonly questStufe = teamQuestStufe;
  readonly liveHinweis = TEAM_LIVE_HINWEIS;
  readonly liveHinweisMehr = TEAM_LIVE_HINWEIS_MEHR;
  /** Team-Stand (Schalter team_stand): Satz für kleine Teams. */
  readonly alleUnterZehn = TEAM_ALLE_UNTER_ZEHN;
  /** Teams, unter denen in dieser Karte der Hinweis an Bestandsmitglieder steht. */
  readonly hinweisFuer = new Set<string>();
  readonly umbenennungHinweis = teamUmbenennungHinweis;
  /**
   * Teams, unter denen in dieser Karte der Hinweis nach einer Umbenennung in ein Team nach Gruppe
   * steht. Der Server zeigt ihn nur einmal: Sobald er hier steht, meldet die Karte ihn als gesehen,
   * er bleibt aber stehen, bis die Karte geschlossen wird.
   */
  readonly umbenennungFuer = new Set<string>();
  /** Widerruf jederzeit (Jura 10.12.2026): Satz und Knopf für ein gespeichertes Ja ohne sichtbares Duell. */
  readonly duellJaRest = DUELL_JA_GESPEICHERT;
  readonly duellZurueck = DUELL_ZURUECK;
  /** Mitgliedschaft, deren Duell-Ja gerade zurückgenommen wird, sonst null. */
  duellRestLaeuft: string | null = null;

  private readonly teamsService = inject(TeamsService);
  private readonly dialog = inject(MatDialog);
  private readonly cdr = inject(ChangeDetectorRef);
  private readonly destroyRef = inject(DestroyRef);
  private readonly injector = inject(Injector);
  private readonly hinweisMerker = inject(TeamLiveHinweisMerker);
  private readonly clipboard = inject(Clipboard);
  private readonly teilenService = inject(TeilenService);
  /** Ziel des Fokus, nachdem ein Team verlassen ist: Knopf und Eintrag sind dann weg (WCAG 2.4.3). */
  @ViewChild('titelElement') private titelElement?: ElementRef<HTMLElement>;
  private readonly anstoss$ = new Subject<void>();
  private erstes = true;

  ngOnInit(): void {
    const abo = nachladeStrom(() => this.teamsService.meine(!this.erstes), {
      sofort: true,
      ms: () => (this.stand?.teams_aktiv === false && this.stand.teams.length === 0 ? AUS_NACHLADEN_MS : NACHLADEN_MS),
      aufhoerenBei: ohneRechte,
      anstoss$: this.anstoss$,
    }).subscribe((lauf) => {
      this.erstes = false;
      if (lauf.fehler === null) {
        this.stand = lauf.daten;
        this.hinweiseMerken(lauf.daten);
      } else {
        const status = (lauf.fehler as { status?: number } | null)?.status;
        // Schalter aus (älteres Backend: 404) oder abgemeldet: keine Karte. Sonst bleibt der letzte Stand stehen.
        if (status === 404 || status === 401 || status === 403) {
          this.stand = null;
        }
      }
      if (lauf.fehler === null || this.stand === null) {
        this.sichtbarGemeldet.emit(this.sichtbar);
      }
      this.cdr.markForCheck();
    });
    this.destroyRef.onDestroy(() => abo.unsubscribe());
  }

  /**
   * Der Hinweis an Bestandsmitglieder steht unter einem Live-Team, sobald der Server ihn
   * meldet, einmal je Sitzung; in dieser Karte bleibt er stehen, bis sie geschlossen wird.
   */
  private hinweiseMerken(stand: MeineTeams | null): void {
    for (const team of stand?.teams ?? []) {
      if (team.umbenennung_hinweis && !this.umbenennungFuer.has(team.id)) {
        this.umbenennungFuer.add(team.id);
        // Scheitert die Meldung, kommt der Hinweis beim nächsten Besuch noch einmal: lieber zweimal als nie.
        this.teamsService.umbenennungGesehen(team.id).pipe(takeUntilDestroyed(this.destroyRef)).subscribe({ error: () => undefined });
      }
      if (team.aktuelle_saison && team.live?.hinweis_neu && this.hinweisMerker.erstmals(team.id)) {
        this.hinweisFuer.add(team.id);
      }
    }
  }

  /** Die Woche ab ``montag`` endete vor dem eigenen Beitritt: dann „Eure erste gemeinsame Woche läuft.“ */
  vorBeitritt(montag: string, team: MeinTeam): boolean {
    return wocheVorBeitritt(montag, team.eingetreten_am);
  }

  /**
   * Die Team-Quest der laufenden Woche als grauer Platz (14.12.2026), nur mit Ziel. Steht mit
   * team_live schon eine Drittel-Zeile da (Stufe 1 bis 3), fehlt der Platz; bei Stufe 0 oder
   * ohne Stufe zeigt der Live-Stand nichts zum Ziel, dann bleibt der Platz.
   */
  wochenzielPlatz(team: MeinTeam): TeamQuest | null {
    return team.quest?.ziel && !teamQuestStufe(team.live?.quest_stufe ?? null) ? team.quest : null;
  }

  /**
   * Die Woche vor der Quest-Woche ``montag`` endete vor dem eigenen Beitritt: dann kein
   * „Euer Wochenziel letzte Woche ist geschafft“ aus der Zeit vor einem selbst.
   */
  vorigeVorBeitritt(montag: string | null, team: MeinTeam): boolean {
    const teile = /^(\d{4})-(\d{2})-(\d{2})$/.exec(montag ?? '');
    if (!teile) {
      return false;
    }
    const vorige = new Date(Date.UTC(+teile[1], +teile[2] - 1, +teile[3] - 7)).toISOString().slice(0, 10);
    return wocheVorBeitritt(vorige, team.eingetreten_am);
  }

  /** Bei Schalter teams aus nur mit eigenen Teams, etwa nachdem das letzte verlassen wurde. */
  get sichtbar(): boolean {
    return !!this.stand && (this.stand.teams_aktiv !== false || this.stand.teams.length > 0);
  }

  get aktuelle(): MeinTeam[] {
    return this.stand?.teams.filter((t) => t.aktuelle_saison) ?? [];
  }

  get vergangene(): MeinTeam[] {
    return this.stand?.teams.filter((t) => !t.aktuelle_saison) ?? [];
  }

  /** Andere Angemeldete sehen die Teams der aktuellen Saison am Namen. */
  get oeffentlich(): boolean {
    return this.stand?.oeffentlich_verfuegbar === true && this.stand.oeffentlich_zeigen === true;
  }

  /** „Leute einladen“ nur für Teams der aktuellen Saison und solange neue Beitritte gehen. */
  kannEinladen(team: MeinTeam): boolean {
    return team.aktuelle_saison && this.stand?.teams_aktiv !== false;
  }

  /** Ob „Teilen“ das Teilen-Menü des Geräts öffnet (nur Touch-Geräte); sonst steht nur „Link kopieren“ da. */
  get kannTeilen(): boolean {
    return this.teilenService.mitMenue;
  }

  /** Klappt „Leute einladen“ auf (lädt den Teamlink frisch) oder wieder zu. */
  einladenUmschalten(team: MeinTeam): void {
    if (this.einladen.has(team.id)) {
      this.einladen.delete(team.id);
      this.cdr.markForCheck();
      return;
    }
    this.einladen.set(team.id, { art: 'laedt' });
    this.cdr.markForCheck();
    this.teamsService.teamlink(team.id).pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: (antwort) => {
        if (!this.einladen.has(team.id)) {
          return;
        }
        this.einladen.set(
          team.id,
          antwort.code && antwort.plaetze
            ? { art: 'link', url: einladungslink(antwort.code), plaetze: antwort.plaetze, kopiert: false }
            : { art: 'keiner' },
        );
        this.cdr.markForCheck();
      },
      error: (fehler: { status?: number }) => {
        if (!this.einladen.has(team.id)) {
          return;
        }
        // 404: nicht (mehr) im Team, etwa in einem anderen Fenster verlassen; der Stand lädt nach.
        this.einladen.set(team.id, fehler?.status === 404 ? { art: 'keiner' } : { art: 'fehler' });
        this.cdr.markForCheck();
        if (fehler?.status === 404) {
          this.anstoss$.next();
        }
      },
    });
  }

  einladenKopieren(team: MeinTeam): void {
    const stand = this.einladen.get(team.id);
    if (stand?.art !== 'link') {
      return;
    }
    const kopiert = this.clipboard.copy(stand.url);
    // Scheitert das Kopieren (etwa ohne Rechte), steht ein Hinweis da; der Link im Feld lässt sich markieren.
    this.einladen.set(team.id, { ...stand, kopiert, kopierenFehler: !kopiert });
    this.ansage = kopiert ? 'Link kopiert.' : '';
    this.cdr.markForCheck();
  }

  einladenTeilen(team: MeinTeam): void {
    const stand = this.einladen.get(team.id);
    if (stand?.art !== 'link') {
      return;
    }
    void this.teilenService.teilen({
      url: stand.url,
      text: teamEinladenTeilenText(team.team_name),
      titel: `Team ${team.team_name}`,
    });
  }

  verlassen(team: MeinTeam): void {
    if (this.laeuft) {
      return;
    }
    this.dialog
      .open(BestaetigungsDialogComponent, { data: verlassenFrage(team), autoFocus: 'dialog' })
      .afterClosed()
      .pipe(filter((ja) => ja === true))
      .subscribe(() => {
        this.laeuft = true;
        this.fehler = null;
        this.cdr.markForCheck();
        this.teamsService.verlassen(team.id).pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
          next: () => {
            this.laeuft = false;
            if (this.stand) {
              this.stand = { ...this.stand, teams: this.stand.teams.filter((t) => t.id !== team.id) };
            }
            this.ansage = `Team ${team.team_name} verlassen. Der Eintrag ist gelöscht.`;
            this.sichtbarGemeldet.emit(this.sichtbar);
            this.cdr.markForCheck();
            // Der Knopf, der den Fokus hatte, ist mit dem Eintrag verschwunden; sonst fiele
            // der Fokus auf <body>. Fehlt die ganze Karte (letztes Team, Schalter aus), bleibt er.
            // Nur wenn der Fokus verloren ist: Hat die Person ihn inzwischen woanders hin gesetzt, bleibt er dort.
            afterNextRender(
              () => {
                if (!document.activeElement || document.activeElement === document.body) {
                  this.titelElement?.nativeElement.focus();
                }
              },
              { injector: this.injector },
            );
            this.anstoss$.next();
          },
          error: (fehler: { status?: number }) => {
            this.laeuft = false;
            // 404: schon weg (etwa in einem anderen Fenster verlassen); der Stand lädt nach.
            this.fehler = fehler?.status === 404 ? null : 'Das Team ließ sich gerade nicht verlassen. Bitte versuch es noch einmal.';
            this.cdr.markForCheck();
            this.anstoss$.next();
          },
        });
      });
  }

  /** Duell der Woche: Antwort gespeichert, Ansage und frischer Stand (Partner, Balken). */
  duellGeaendert(ansage: string): void {
    this.fehler = null;
    this.ansage = ansage;
    this.cdr.markForCheck();
    this.anstoss$.next();
  }

  /** „Ohne Duell weiter“ ohne sichtbares Duell: nimmt das gespeicherte Ja zurück (geht immer). */
  duellZuruecknehmen(team: MeinTeam): void {
    if (this.duellRestLaeuft !== null) return;
    this.duellRestLaeuft = team.id;
    this.fehler = null;
    this.teamsService
      .duell(team.id, false, '')
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: () => {
          this.duellRestLaeuft = null;
          if (this.stand) {
            this.stand = {
              ...this.stand,
              teams: this.stand.teams.map((t) => (t.id === team.id ? { ...t, duell_ja_gespeichert: false } : t)),
            };
          }
          this.duellGeaendert(DUELL_OHNE);
        },
        error: () => {
          this.duellRestLaeuft = null;
          this.duellFehler();
        },
      });
  }

  duellFehler(): void {
    this.fehler = 'Das hat nicht geklappt. Bitte versuch es noch einmal.';
    this.cdr.markForCheck();
  }

  oeffentlichSchalten(ereignis: MatSlideToggleChange): void {
    const stand = this.stand;
    if (!stand?.oeffentlich_kennung || this.laeuft) {
      ereignis.source.checked = this.oeffentlich;
      return;
    }
    const zeigen = ereignis.checked;
    this.laeuft = true;
    this.fehler = null;
    this.teamsService.oeffentlich(zeigen, stand.oeffentlich_kennung).subscribe({
      next: () => {
        this.laeuft = false;
        this.stand = { ...stand, oeffentlich_zeigen: zeigen };
        this.ansage = zeigen
          ? 'Deine Teams der aktuellen Saison stehen jetzt an deinem Namen.'
          : 'Deine Teams stehen nicht mehr an deinem Namen.';
        this.cdr.markForCheck();
        this.anstoss$.next();
      },
      error: () => {
        this.laeuft = false;
        ereignis.source.checked = this.oeffentlich;
        this.fehler = 'Das hat nicht geklappt. Bitte versuch es noch einmal.';
        this.cdr.markForCheck();
        this.anstoss$.next();
      },
    });
  }

  /** JJJJ-MM-TT als TT.MM.JJJJ, ohne Umweg über Date und Zeitzone. */
  tag(iso: string): string {
    const [jahr, monat, tag] = iso.split('-');
    return `${tag}.${monat}.${jahr}`;
  }
}
