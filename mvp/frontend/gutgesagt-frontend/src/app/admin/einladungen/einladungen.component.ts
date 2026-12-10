import { Component, DestroyRef, Injector, OnInit, ViewChild, afterNextRender, inject } from '@angular/core';
import { CommonModule } from '@angular/common';
import { selbstNachladen } from '../../shared/selbst-nachladen';
import { NachladeHinweisComponent } from '../../shared/components/nachlade-hinweis/nachlade-hinweis.component';
import { FormsModule, NgForm } from '@angular/forms';
import { MatButtonModule } from '@angular/material/button';
import { MatCardModule } from '@angular/material/card';
import { MatCheckboxModule } from '@angular/material/checkbox';
import { MatDialog, MatDialogModule } from '@angular/material/dialog';
import { filter } from 'rxjs';
import {
  BestaetigungsDialogComponent,
  BestaetigungsDialogDaten,
} from '../../shared/components/bestaetigungs-dialog/bestaetigungs-dialog.component';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatIconModule } from '@angular/material/icon';
import { MatInputModule } from '@angular/material/input';
import { MatRadioModule } from '@angular/material/radio';
import {
  EINLADUNG_EINLOESUNGEN_MAX,
  EINLADUNG_GUELTIG_TAGE_MAX,
  EINLADUNG_NOTIZ_MAX,
  Einladung,
  EinladungGrenzen,
  EinladungListe,
  EinladungService,
  EinladungTeamFelder,
  TeamDuellEinstellen,
  TeamUmbenennen,
  einladungslink,
} from '../../shared/einladung/einladung.service';
import { Antwortfehler, einladungFehlerGrund } from '../../shared/einladung/einladung-fehler';
import { MotivAuswahlComponent } from '../../shared/teams/motiv-auswahl.component';
import { TeamPilleComponent } from '../../shared/teams/team-pille.component';
import {
  TEAMNAME_HINWEIS,
  TEAM_ARTEN,
  TEAM_GRUPPENNAME_HINWEIS,
  TEAM_GRUPPENNAME_LABEL,
  TEAM_ZUSTIMMUNG_LABEL,
  TeamArt,
  TEAM_NAME_MAX,
  TEAM_SAISON_MAX,
  TeamMotivEintrag,
  TeamMotivKategorie,
  motivName,
  gruppeImNamen,
  teamSaisonGueltig,
  teamSchreibkorrektur,
  teamTextGueltig,
} from '../../shared/teams/teams';

/** Vorauswahl des Motivs: grün, ohne Bedeutung über das Team hinaus. */
const MOTIV_VORSCHLAG = '🌱';

/** Heute plus n Tage als JJJJ-MM-TT, im Kalender des Browsers. */
function inTagen(tage: number, heute = new Date()): string {
  const d = new Date(heute.getFullYear(), heute.getMonth(), heute.getDate() + tage);
  const zwei = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${zwei(d.getMonth() + 1)}-${zwei(d.getDate())}`;
}

/** JJJJ-MM-TT plus n Tage, ohne Zeitzone (Rechnen in UTC). */
function isoPlusTage(iso: string, tage: number): string {
  const [jahr, monat, tag] = iso.split('-').map(Number);
  return new Date(Date.UTC(jahr, monat - 1, tag + tage)).toISOString().slice(0, 10);
}

/**
 * Einladungen verwalten (#429): anlegen, abschalten, nachträglich erlaubte Einlösungen und
 * letzten Tag ändern, Zaehler sehen. Gruppenlink und
 * persoenlicher Link sind dieselbe Einladung, nur mit anderen Zahlen; der Standard ist
 * der persoenliche (eine Einloesung, zwei Wochen).
 */
@Component({
  selector: 'app-einladungen',
  standalone: true,
  imports: [
    CommonModule,
    FormsModule,
    MatButtonModule,
    MatCardModule,
    MatCheckboxModule,
    MatDialogModule,
    MatFormFieldModule,
    MatIconModule,
    MatInputModule,
    MatRadioModule,
    MotivAuswahlComponent,
    NachladeHinweisComponent,
    TeamPilleComponent,
  ],
  templateUrl: './einladungen.component.html',
  styleUrls: ['./einladungen.component.css'],
})
export class EinladungenComponent implements OnInit {
  readonly NOTIZ_MAX = EINLADUNG_NOTIZ_MAX;
  readonly EINLOESUNGEN_MAX = EINLADUNG_EINLOESUNGEN_MAX;
  readonly TEAM_NAME_MAX = TEAM_NAME_MAX;
  readonly TEAM_SAISON_MAX = TEAM_SAISON_MAX;

  einladungen: Einladung[] | null = null;
  einloesenEingerichtet = true;
  fehler = false;
  schaltenFehler = false;
  /** Text des Servers bei 422, etwa: ein Team nach Gruppe ohne Tag der Zustimmung. */
  schaltenFehlerText: string | null = null;
  loeschenFehler: string | null = null;
  /** Ansage nach dem Löschen, für Screenreader (role="status"). */
  loeschAnsage = '';
  kopierenFehler = false;
  anlegenFehler = false;
  /** Text des Servers bei 422 (etwa: diese Saison gibt es nicht), sonst null. */
  anlegenFehlerText: string | null = null;
  speichert = false;
  kopiert: string | null = null;

  /** Einladung, deren Grenzen gerade geändert werden (id), sonst null; übersteht das Nachladen. */
  inAenderung: string | null = null;
  neueErlaubte = 1;
  neuerTag = '';
  aendernLaeuft = false;
  /** Text des Servers bei 422 (etwa: schon so oft eingelöst), sonst allgemein. */
  aendernFehler: string | null = null;
  /** Tag der Zustimmung zum Nachtragen an einem vorbereiteten Team nach Gruppe (JJJJ-MM-TT), sonst leer. */
  neueZustimmung = '';

  /**
   * „Team umbenennen“ (ein Ziel je Dialog): die Zeile, unter der es offen ist (id), sonst null.
   * Gilt für das ganze Team (Name und Saison), nicht nur für diesen Link.
   */
  inUmbenennung: string | null = null;
  umbenennenName = '';
  umbenennenArt: TeamArt = 'anlass';
  umbenennenZustimmungAm = '';
  /** Gruppe → Gruppe: Pflicht-Häkchen „gleiche Gruppe, nur Schreibweise“. */
  umbenennenNurSchreibweise = false;
  umbenennenLaeuft = false;
  /** Text des Servers bei 409/422 (etwa: den Namen gibt es schon), sonst allgemein. */
  umbenennenFehler: string | null = null;
  /** Ansage nach dem Umbenennen, für Screenreader (role="status"). */
  umbenanntAnsage = '';

  /**
   * Duell der Woche (Jura 10.12.2026): der Satz für die Zustimmungsmail einer Gruppe und die einmalige
   * Info an bestehende Teams nach Gruppe, vom Server. Verschickt wird er von hier aus nicht: Die App kennt
   * keine Adresse einer Gruppenleitung.
   */
  duellGruppenSatz: string | null = null;
  duellSatzKopiert = false;
  duellSatzKopierFehler = false;
  /** Team, dessen Duell-Einstellung gerade gespeichert wird („Name|Saison“), sonst null. */
  duellLaeuft: string | null = null;
  duellFehler: string | null = null;
  duellAnsage = '';

  notiz = '';
  erlaubteEinloesungen = 1;
  gueltigBis = inTagen(14);
  /** Vorbereiten: abgeschaltet anlegen und später einschalten, etwa bevor eine Gruppe zugestimmt hat. */
  abgeschaltetAnlegen = false;

  /** Schalter teams wirkt (Server): nur dann Teamblock und Spalten Team und Mitglieder. */
  teamsAktiv = false;
  /** Die feste Emoji-Liste vom Server (domain/team_emoji.py); ohne sie kein Teamlink. */
  motive: readonly TeamMotivEintrag[] = [];
  motivKategorien: readonly TeamMotivKategorie[] = [];
  teamnameHinweis = TEAMNAME_HINWEIS;
  teamName = '';
  /** Vorauswahl, bis die Admin etwas anderes wählt: der Spross, sonst das erste Emoji. */
  teamMotiv = '';
  /** Teamart; Standard „Team nach Anlass, Ort oder Saison“. */
  readonly teamArten = TEAM_ARTEN;
  readonly zustimmungLabel = TEAM_ZUSTIMMUNG_LABEL;
  readonly gruppennameLabel = TEAM_GRUPPENNAME_LABEL;
  readonly gruppennameHinweis = TEAM_GRUPPENNAME_HINWEIS;
  teamArt: TeamArt = 'anlass';
  /** Bei „Team nach Gruppe“ Pflicht: Tag der schriftlichen Zustimmung (JJJJ-MM-TT), nicht in der Zukunft. */
  teamZustimmungAm = '';
  /** Höchstes erlaubtes Datum der Zustimmung: heute nach UTC, wie der Server prüft (heute_utc). */
  get heute(): string {
    return new Date().toISOString().slice(0, 10);
  }
  /**
   * Vorschlag vom Server, bis jemand selbst etwas einträgt: die laufende oder nächste angelegte
   * Saison (Schalter → Saisons), ohne angelegte Saison die Einstellung „Rückfall-Saisonname“.
   */
  teamSaison = '';
  private saisonVorschlag = '';

  private readonly destroyRef = inject(DestroyRef);
  private readonly dialog = inject(MatDialog);
  private readonly injector = inject(Injector);

  /** Das Formular „Einladung anlegen“: nach dem Anlegen ohne Fehleranzeige zurueckgesetzt. */
  @ViewChild('formular') private formular?: NgForm;

  constructor(private einladungService: EinladungService) {}

  /** Die Liste laedt selbst nach, solange der Reiter sichtbar ist; das Formular bleibt unberuehrt. */
  ngOnInit() {
    this.laden();
    selbstNachladen(() => this.einladungService.liste(true), this.destroyRef, {
      next: (liste) => this.uebernehmen(liste),
      error: () => (this.fehler = true),
    });
  }

  private laden() {
    this.einladungService.liste().subscribe({
      next: (liste) => this.uebernehmen(liste),
      error: () => (this.fehler = true),
    });
  }

  private uebernehmen(liste: EinladungListe) {
    this.einladungen = liste.einladungen;
    this.einloesenEingerichtet = liste.einloesen_eingerichtet;
    this.teamsAktiv = liste.teams_aktiv === true;
    if (liste.motive?.length) {
      this.motive = liste.motive;
      this.motivKategorien = liste.motiv_kategorien ?? [];
      // Eine Wahl bleibt beim Nachladen stehen, solange es sie in der Liste gibt
      if (!this.motive.some((m) => m.schluessel === this.teamMotiv)) {
        this.teamMotiv = this.motivVorschlag;
      }
    }
    this.teamnameHinweis = liste.teamname_hinweis || TEAMNAME_HINWEIS;
    this.duellGruppenSatz = liste.duell_gruppen_satz || null;
    const vorschlag = liste.saison_vorschlag ?? liste.aktuelle_saison ?? '';
    // Das Formular bleibt unberuehrt: nur ein unveraenderter Vorschlag folgt dem Server
    if (this.teamSaison === this.saisonVorschlag) {
      this.teamSaison = vorschlag;
    }
    this.saisonVorschlag = vorschlag;
    this.fehler = false;
  }

  /** Ein Teamname ist eingetragen: dann sind Saison und Motiv Pflicht. */
  get mitTeam(): boolean {
    return this.teamsAktiv && this.teamName.trim().length > 0;
  }

  get teamNameUngueltig(): boolean {
    return this.mitTeam && !teamTextGueltig(this.teamName, TEAM_NAME_MAX);
  }

  get teamSaisonUngueltig(): boolean {
    return this.mitTeam && !teamSaisonGueltig(this.teamSaison, TEAM_SAISON_MAX);
  }

  /**
   * Team nach Gruppe mit einem Datum in der Zukunft oder ohne Datum, ohne dass die Einladung
   * abgeschaltet angelegt wird. Ohne Zustimmung geht nur Vorbereiten (abgeschaltet).
   */
  get teamZustimmungFehlt(): boolean {
    if (!this.mitTeam || this.teamArt !== 'gruppe') {
      return false;
    }
    const tag = this.teamZustimmungAm ?? '';
    if (!tag) {
      return !this.abgeschaltetAnlegen;
    }
    return !/^\d{4}-\d{2}-\d{2}$/.test(tag) || tag > this.heute;
  }

  /** Frühester und spätester „Gültig bis“ beim Anlegen: heute bis ein Jahr voraus, nach UTC wie der Server. */
  get fruehesterTag(): string {
    return this.heute;
  }

  get spaetesterNeuerTag(): string {
    return isoPlusTage(this.heute, EINLADUNG_GUELTIG_TAGE_MAX);
  }

  /** Saison im Hinweis am Saisonfeld: der Vorschlag des Servers, sonst keiner. */
  get saisonBeispiel(): string {
    return this.saisonVorschlag;
  }

  /**
   * Warum „Erlaubte Einlösungen“ oder „Gültig bis“ so nicht gehen, oder null. Dieselben Grenzen
   * wie der Server (api/v1/einladungen.py); sonst kam nur „konnte nicht angelegt werden“ zurück.
   */
  get anlegenProblem(): string | null {
    return this.erlaubteProblem ?? this.gueltigBisProblem;
  }

  get erlaubteProblem(): string | null {
    const zahl = Number(this.erlaubteEinloesungen);
    if (!Number.isInteger(zahl) || zahl < 1 || zahl > this.EINLOESUNGEN_MAX) {
      return `Erlaubte Einlösungen: 1 bis ${this.EINLOESUNGEN_MAX}.`;
    }
    return null;
  }

  get gueltigBisProblem(): string | null {
    const tag = this.gueltigBis ?? '';
    if (!/^\d{4}-\d{2}-\d{2}$/.test(tag)) {
      return 'Bitte „Gültig bis“ wählen.';
    }
    if (tag < this.fruehesterTag) {
      return '„Gültig bis“ darf nicht in der Vergangenheit liegen.';
    }
    if (tag > this.spaetesterNeuerTag) {
      return `„Gültig bis“ höchstens bis ${this.tag(this.spaetesterNeuerTag)}, ein Jahr ab heute.`;
    }
    return null;
  }

  get kannAnlegen(): boolean {
    if (!this.notiz.trim() || this.speichert || this.anlegenProblem) {
      return false;
    }
    return (
      !this.mitTeam ||
      (!this.teamNameUngueltig &&
        !this.teamSaisonUngueltig &&
        this.motive.some((m) => m.schluessel === this.teamMotiv) &&
        !this.teamZustimmungFehlt)
    );
  }

  /** Vorauswahl im Formular: der Spross, wenn es ihn gibt, sonst das erste Emoji. */
  get motivVorschlag(): string {
    return (this.motive.find((m) => m.schluessel === MOTIV_VORSCHLAG) ?? this.motive[0])?.schluessel ?? '';
  }

  /** Name des Motivs einer Einladung in der Liste: vom Server, sonst aus der Liste. */
  motivNameZu(motiv: string | null, name?: string | null): string | null {
    return name ?? this.motive.find((m) => m.schluessel === motiv)?.name ?? motivName(motiv);
  }

  anlegen() {
    if (!this.kannAnlegen) {
      return;
    }
    const team: EinladungTeamFelder | undefined = this.mitTeam
      ? {
          team_name: this.teamName.trim(),
          team_motiv: this.teamMotiv,
          team_saison: this.teamSaison.trim(),
          team_art: this.teamArt,
          ...(this.teamArt === 'gruppe' && this.teamZustimmungAm ? { team_zustimmung_am: this.teamZustimmungAm } : {}),
        }
      : undefined;
    this.speichert = true;
    this.anlegenFehler = false;
    this.anlegenFehlerText = null;
    this.einladungService
      .anlegen(this.notiz.trim(), this.erlaubteEinloesungen, this.gueltigBis, team, this.abgeschaltetAnlegen)
      .subscribe({
        next: (neu) => {
          this.einladungen = [neu, ...(this.einladungen ?? [])];
          this.speichert = false;
          this.zuruecksetzen();
        },
        error: (fehler: Antwortfehler) => {
          this.anlegenFehler = true;
          // 422 mit Text: etwa eine Saison, die es nicht gibt (Befund 6); der Server sagt, was zu tun ist.
          // Sonst ein Hinweis mit Status (403, nicht erreichbar), damit sich die Fälle unterscheiden.
          this.anlegenFehlerText = einladungFehlerGrund(fehler);
          this.speichert = false;
        },
      });
  }

  /**
   * Alles wieder auf Standard (persoenlicher Link, zwei Wochen, Saison-Vorschlag, erstes Motiv).
   * resetForm nimmt auch "abgeschickt" und "beruehrt" zurueck: Sonst stand die geleerte
   * Pflicht-Notiz sofort rot im Fehlerzustand. Felder ohne Steuerelement (Teamblock aus)
   * bekommen den Wert direkt. Ein neues Formularfeld gehoert hier mit hinein: Fehlt es, setzt
   * resetForm es auf null, und kannAnlegen scheitert an null.trim().
   */
  private zuruecksetzen() {
    const standard = {
      notiz: '',
      erlaubteEinloesungen: 1,
      gueltigBis: inTagen(14),
      teamName: '',
      teamArt: 'anlass' as TeamArt,
      teamZustimmungAm: '',
      abgeschaltetAnlegen: false,
      teamSaison: this.saisonVorschlag,
      teamMotiv: this.motivVorschlag,
    };
    this.formular?.resetForm(standard);
    Object.assign(this, standard);
  }

  /** Team nach Gruppe ohne Tag der Zustimmung: vorbereitet, lässt sich erst mit dem Tag einschalten. */
  zustimmungFehlt(einladung: Einladung): boolean {
    return einladung.team?.art === 'gruppe' && !einladung.team.zustimmung_am;
  }

  schalten(einladung: Einladung) {
    this.schaltenFehler = false;
    this.schaltenFehlerText = null;
    if (einladung.abgeschaltet && this.zustimmungFehlt(einladung)) {
      // Nicht schicken (der Server lehnt ab), sondern gleich dorthin, wo der Tag hingehört
      if (this.inAenderung === einladung.id) {
        this.fokussieren('neue-zustimmung-' + einladung.id);
      } else {
        this.aendernOeffnen(einladung, 'neue-zustimmung-');
      }
      this.aendernFehler = 'Erst den Tag der Zustimmung eintragen und speichern, dann einschalten.';
      return;
    }
    this.einladungService.schalten(einladung.id, !einladung.abgeschaltet).subscribe({
      next: (neu) => {
        this.einladungen = (this.einladungen ?? []).map((e) => (e.id === neu.id ? neu : e));
      },
      error: (fehler: Antwortfehler) => {
        this.schaltenFehler = true;
        this.schaltenFehlerText = einladungFehlerGrund(fehler);
      },
    });
  }

  /**
   * Löscht eine nie eingelöste Einladung nach Bestätigung, etwa einen vorbereiteten Teamlink,
   * wenn die Gruppe ablehnt oder bis zur Frist nicht antwortet (Jura 08.12.).
   */
  loeschen(einladung: Einladung) {
    this.loeschenFehler = null;
    const frage: BestaetigungsDialogDaten = {
      titel: 'Einladung löschen?',
      text: `„${einladung.notiz}“ wird sofort gelöscht, mit Notiz und Team. Das lässt sich nicht rückgängig machen.`,
      ja: 'Löschen',
      nein: 'Abbrechen',
      warnung: true,
    };
    this.dialog
      .open(BestaetigungsDialogComponent, { data: frage, autoFocus: 'dialog' })
      .afterClosed()
      .pipe(filter((ja) => ja === true))
      .subscribe(() => {
        this.einladungService.loeschen(einladung.id).subscribe({
          next: () => this.entfernt(einladung),
          error: (fehler: { status?: number; error?: { detail?: unknown } }) => {
            // Schon weg (ein anderer Admin war schneller): wie gelöscht
            if (fehler?.status === 404) {
              this.entfernt(einladung);
              return;
            }
            const detail = fehler?.error?.detail;
            this.loeschenFehler =
              fehler?.status === 409 && typeof detail === 'string' ? detail : 'Die Einladung konnte nicht gelöscht werden.';
            // 409: inzwischen eingelöst; Zähler und Knöpfe frisch vom Server
            if (fehler?.status === 409) this.laden();
          },
        });
      });
  }

  /** Nimmt die Zeile aus der Liste, sagt es an und setzt den Fokus auf die nächste Zeile. */
  private entfernt(einladung: Einladung) {
    const liste = this.einladungen ?? [];
    const stelle = liste.findIndex((e) => e.id === einladung.id);
    this.einladungen = liste.filter((e) => e.id !== einladung.id);
    this.loeschAnsage = `Einladung „${einladung.notiz}“ gelöscht.`;
    const naechste = this.einladungen[Math.min(stelle, this.einladungen.length - 1)];
    this.fokussieren(naechste ? 'aendern-knopf-' + naechste.id : 'neue-notiz');
  }

  /** Ein vorbereiteter Teamlink ohne Tag lässt sich noch nicht einschalten: Der Knopf führt zum Tag. */
  tagEintragen(einladung: Einladung): boolean {
    return einladung.abgeschaltet && this.zustimmungFehlt(einladung);
  }

  /** Öffnet das Ändern unter der Zeile mit den heutigen Werten; ein zweiter Klick schließt es. */
  aendernOeffnen(einladung: Einladung, fokusFeld = 'neue-erlaubte-') {
    this.aendernFehler = null;
    if (this.inAenderung === einladung.id) {
      this.inAenderung = null;
      return;
    }
    this.inUmbenennung = null;
    this.inAenderung = einladung.id;
    this.neueErlaubte = einladung.erlaubte_einloesungen;
    this.neuerTag = einladung.gueltig_bis;
    this.neueZustimmung = '';
    // Fokus ins erste Feld, damit Tastatur und Screenreader beim Ändern weitermachen (WCAG 2.4.3)
    this.fokussieren(fokusFeld + einladung.id);
  }

  /** Schließt das Ändern; der Fokus geht zurück auf „Ändern“ dieser Zeile, nicht an den Seitenanfang. */
  aendernAbbrechen() {
    const id = this.inAenderung;
    this.inAenderung = null;
    this.aendernFehler = null;
    if (id) {
      this.fokussieren('aendern-knopf-' + id);
    }
  }

  /** Fokus erst nach dem Rendern: Die Zeile entsteht oder verschwindet erst mit der Change Detection. */
  private fokussieren(elementId: string) {
    afterNextRender(() => document.getElementById(elementId)?.focus(), { injector: this.injector });
  }

  /** Spätester letzter Tag: ein Jahr ab dem Anlegen, wie der Server prüft. */
  spaetesterTag(einladung: Einladung): string {
    return isoPlusTage(einladung.angelegt_am, EINLADUNG_GUELTIG_TAGE_MAX);
  }

  /** Warum Speichern nicht geht, oder null. Dieselben Grenzen wie der Server. */
  aendernProblem(einladung: Einladung): string | null {
    const zahl = Number(this.neueErlaubte);
    if (!Number.isInteger(zahl) || zahl < 1 || zahl > this.EINLOESUNGEN_MAX) {
      return `Erlaubte Einlösungen: 1 bis ${this.EINLOESUNGEN_MAX}.`;
    }
    if (zahl < einladung.einloesungen) {
      return `Schon ${einladung.einloesungen}-mal eingelöst: so viele Einlösungen sind mindestens nötig.`;
    }
    if (!/^\d{4}-\d{2}-\d{2}$/.test(this.neuerTag ?? '')) {
      return 'Bitte einen letzten Tag wählen.';
    }
    if (this.neuerTag !== einladung.gueltig_bis && this.neuerTag < this.heute) {
      return 'Der letzte Tag darf nicht in der Vergangenheit liegen. Zum Beenden: Jetzt beenden.';
    }
    if (this.neuerTag > this.spaetesterTag(einladung)) {
      return `Höchstens bis ${this.tag(this.spaetesterTag(einladung))}, ein Jahr ab dem Anlegen. Für länger bitte eine neue anlegen.`;
    }
    if (this.zustimmungFehlt(einladung) && this.neueZustimmung && this.neueZustimmung > this.heute) {
      return 'Das Datum der Zustimmung darf nicht in der Zukunft liegen.';
    }
    return null;
  }

  /** Schickt nur, was sich geändert hat; ohne Änderung schließt es nur. */
  aendernSpeichern(einladung: Einladung) {
    if (this.aendernLaeuft || this.aendernProblem(einladung)) {
      return;
    }
    const aenderung: EinladungGrenzen = {};
    if (Number(this.neueErlaubte) !== einladung.erlaubte_einloesungen) {
      aenderung.erlaubte_einloesungen = Number(this.neueErlaubte);
    }
    if (this.neuerTag !== einladung.gueltig_bis) {
      aenderung.gueltig_bis = this.neuerTag;
    }
    if (this.zustimmungFehlt(einladung) && this.neueZustimmung) {
      aenderung.team_zustimmung_nachtragen = this.neueZustimmung;
    }
    if (Object.keys(aenderung).length === 0) {
      this.aendernAbbrechen();
      return;
    }
    this.senden(einladung, aenderung);
  }

  /**
   * Letzter Tag gestern: Die Einladung ist sofort abgelaufen, der Zähler bleibt. Gestern
   * rechnet der Server nach seiner Uhr, nicht der Browser (Mitternacht, falsch gehende Uhr).
   */
  beenden(einladung: Einladung) {
    if (!this.aendernLaeuft) {
      this.senden(einladung, { beenden: true });
    }
  }

  private senden(einladung: Einladung, aenderung: EinladungGrenzen) {
    this.aendernLaeuft = true;
    this.aendernFehler = null;
    this.einladungService.aendern(einladung.id, aenderung).subscribe({
      next: (neu) => {
        this.einladungen = (this.einladungen ?? []).map((e) => (e.id === neu.id ? neu : e));
        this.aendernLaeuft = false;
        this.aendernAbbrechen();
      },
      error: (fehler: Antwortfehler) => {
        const grund = einladungFehlerGrund(fehler);
        this.aendernFehler =
          fehler?.status === 422 && grund
            ? grund
            : `Die Einladung konnte nicht geändert werden.${grund ? ' ' + grund : ''}`;
        this.aendernLaeuft = false;
      },
    });
  }

  /** Öffnet „Team umbenennen“ unter der Zeile mit dem heutigen Team; ein zweiter Klick schließt es. */
  umbenennenOeffnen(einladung: Einladung) {
    this.umbenennenFehler = null;
    if (this.inUmbenennung === einladung.id || !einladung.team) {
      this.inUmbenennung = null;
      return;
    }
    this.inAenderung = null;
    this.inUmbenennung = einladung.id;
    this.umbenennenName = einladung.team.name;
    this.umbenennenArt = einladung.team.art ?? 'anlass';
    this.umbenennenZustimmungAm = einladung.team.zustimmung_am ?? '';
    this.umbenennenNurSchreibweise = false;
    this.fokussieren('umbenennen-name-' + einladung.id);
  }

  umbenennenAbbrechen() {
    const id = this.inUmbenennung;
    this.inUmbenennung = null;
    this.umbenennenFehler = null;
    if (id) {
      this.fokussieren('umbenennen-knopf-' + id);
    }
  }

  /** Warum Umbenennen nicht geht, oder null. Dieselben Regeln wie beim Anlegen. */
  umbenennenProblem(einladung: Einladung): string | null {
    const team = einladung.team;
    if (!team) {
      return null;
    }
    if (!teamTextGueltig(this.umbenennenName, TEAM_NAME_MAX)) {
      return 'Der Teamname darf nicht leer sein und keines der Zeichen < > & " \\ / enthalten.';
    }
    if (
      this.umbenennenArt === 'gruppe' &&
      (!/^\d{4}-\d{2}-\d{2}$/.test(this.umbenennenZustimmungAm ?? '') || this.umbenennenZustimmungAm > this.heute)
    ) {
      return 'Erst umbenennen, wenn die schriftliche Zustimmung da ist: Datum eintragen, höchstens heute.';
    }
    const name = this.umbenennenName.trim().replace(/\s+/g, ' ');
    if (team.art === 'gruppe' && this.umbenennenArt === 'anlass' && name === team.name) {
      return 'Nach einem Widerruf braucht das Team einen neuen, neutralen Namen nach Anlass, Ort oder Saison.';
    }
    if (team.art !== 'gruppe' && this.umbenennenArt === 'gruppe' && !gruppeImNamen(name, team.name)) {
      return 'Für eine andere Gruppe einen neuen Teamlink anlegen: Der Gruppenname muss schon im bisherigen Teamnamen stehen, denn nur diesem Namen haben die Mitglieder zugestimmt.';
    }
    if (this.umbenennenSchreibkorrektur(einladung)) {
      if (!teamSchreibkorrektur(team.name, name)) {
        return 'Für eine andere Gruppe einen neuen Teamlink anlegen: Erlaubt ist nur eine Schreibkorrektur (höchstens 2 Zeichen).';
      }
      if (!this.umbenennenNurSchreibweise) {
        return 'Bitte bestätigen: gleiche Gruppe, nur die Schreibweise ändert sich.';
      }
    }
    const gleich =
      name === team.name &&
      this.umbenennenArt === (team.art ?? 'anlass') &&
      (this.umbenennenArt === 'anlass' || this.umbenennenZustimmungAm === (team.zustimmung_am ?? ''));
    return gleich ? 'Noch nichts geändert.' : null;
  }

  /** Gruppe bleibt Gruppe, nur der Name ändert sich: höchstens eine Schreibkorrektur. */
  umbenennenSchreibkorrektur(einladung: Einladung): boolean {
    const team = einladung.team;
    return (
      !!team &&
      team.art === 'gruppe' &&
      this.umbenennenArt === 'gruppe' &&
      this.umbenennenName.trim().replace(/\s+/g, ' ') !== team.name
    );
  }

  /** Wird das Team neu ein Team nach Gruppe, sehen die Mitglieder einmal einen Hinweis (nicht bei einer Schreibkorrektur). */
  umbenennenMitHinweis(einladung: Einladung): boolean {
    const team = einladung.team;
    return !!team && this.umbenennenArt === 'gruppe' && team.art !== 'gruppe';
  }

  umbenennenSpeichern(einladung: Einladung) {
    const team = einladung.team;
    if (!team || this.umbenennenLaeuft || this.umbenennenProblem(einladung)) {
      return;
    }
    const anfrage: TeamUmbenennen = {
      saison: team.saison,
      alter_name: team.name,
      neuer_name: this.umbenennenName.trim(),
      art: this.umbenennenArt,
      ...(this.umbenennenArt === 'gruppe' ? { zustimmung_am: this.umbenennenZustimmungAm } : {}),
      ...(this.umbenennenSchreibkorrektur(einladung) ? { nur_schreibweise: this.umbenennenNurSchreibweise } : {}),
    };
    this.umbenennenLaeuft = true;
    this.umbenennenFehler = null;
    this.einladungService.teamUmbenennen(anfrage).subscribe({
      next: (ergebnis) => {
        this.umbenennenLaeuft = false;
        this.umbenanntAnsage = `Team umbenannt in ${ergebnis.name}; ${ergebnis.mitglieder} Mitglieder gehen mit.`;
        this.umbenennenAbbrechen();
        // Alle Links des Teams haben jetzt den neuen Namen: die Liste frisch vom Server
        this.laden();
      },
      error: (fehler: { status?: number; error?: { detail?: unknown } }) => {
        const detail = fehler?.error?.detail;
        this.umbenennenFehler =
          (fehler?.status === 409 || fehler?.status === 422) && typeof detail === 'string'
            ? detail
            : 'Das Team konnte nicht umbenannt werden.';
        this.umbenennenLaeuft = false;
      },
    });
  }

  /** Gibt es ein Team nach Gruppe in der Liste? Dann steht der Satz für die Info über der Tabelle. */
  get gruppenTeamDa(): boolean {
    return (this.einladungen ?? []).some((e) => e.team?.art === 'gruppe');
  }

  private duellSchluessel(einladung: Einladung): string {
    return `${einladung.team?.name}|${einladung.team?.saison}`;
  }

  duellSpeichert(einladung: Einladung): boolean {
    return this.duellLaeuft === this.duellSchluessel(einladung);
  }

  /** Wie viele Teams nach Gruppe haben noch keine Duell-Info vermerkt (je Team einmal gezählt)? */
  get gruppenOhneDuellInfo(): number {
    const offen = new Set(
      (this.einladungen ?? [])
        .filter((e) => e.team?.art === 'gruppe' && !e.team.duell_info_am)
        .map((e) => this.duellSchluessel(e)),
    );
    return offen.size;
  }

  /**
   * „Nicht ins Duell“ setzen oder zurücknehmen (Widerspruch der Gruppenleitung); gilt fürs ganze Team.
   * ``kasten``: die angeklickte Checkbox; sie springt zurück, wenn nicht gespeichert wird oder es scheitert.
   */
  duellSetzen(einladung: Einladung, nichtImDuell: boolean, kasten?: { checked: boolean }) {
    const zuruecksetzen = () => {
      if (kasten) {
        kasten.checked = !nichtImDuell;
      }
    };
    if (!this.duellSpeichern(einladung, { nicht_im_duell: nichtImDuell }, zuruecksetzen)) {
      zuruecksetzen();
    }
  }

  /** Vermerken, dass die Info zum Duell heute an die Gruppenleitung gegangen ist. */
  duellInfoVermerken(einladung: Einladung) {
    this.duellSpeichern(einladung, { info_am: this.heute });
  }

  /** Speichert die Einstellung; false, wenn gerade schon etwas gespeichert wird (Klick ignoriert). */
  private duellSpeichern(
    einladung: Einladung,
    felder: Partial<TeamDuellEinstellen>,
    beiFehler: () => void = () => {},
  ): boolean {
    const team = einladung.team;
    if (!team || this.duellLaeuft) {
      return false;
    }
    this.duellLaeuft = this.duellSchluessel(einladung);
    this.duellFehler = null;
    this.einladungService.teamDuellEinstellen({ saison: team.saison, name: team.name, ...felder }).subscribe({
      next: (ergebnis) => {
        this.duellLaeuft = null;
        // Alle Links desselben Teams zeigen den neuen Stand
        this.einladungen = (this.einladungen ?? []).map((e) =>
          e.team && e.team.name === ergebnis.name && e.team.saison === ergebnis.saison
            ? {
                ...e,
                team: { ...e.team, nicht_im_duell: ergebnis.nicht_im_duell, duell_info_am: ergebnis.duell_info_am },
              }
            : e,
        );
        this.duellAnsage =
          'nicht_im_duell' in felder
            ? ergebnis.nicht_im_duell
              ? `${ergebnis.name} ist nicht im Duell der Woche.`
              : `${ergebnis.name} kann wieder ins Duell der Woche.`
            : `Info an ${ergebnis.name} als verschickt vermerkt.`;
      },
      error: (fehler: { status?: number; error?: { detail?: unknown } }) => {
        this.duellLaeuft = null;
        beiFehler();
        const detail = fehler?.error?.detail;
        this.duellFehler =
          fehler?.status === 422 && typeof detail === 'string'
            ? detail
            : 'Die Einstellung zum Duell konnte nicht gespeichert werden.';
      },
    });
    return true;
  }

  duellSatzKopieren() {
    this.duellSatzKopiert = false;
    this.duellSatzKopierFehler = false;
    const kopieren = navigator.clipboard?.writeText(this.duellGruppenSatz ?? '') ?? Promise.reject();
    kopieren.then(
      () => (this.duellSatzKopiert = true),
      () => (this.duellSatzKopierFehler = true),
    );
  }

  link(einladung: Einladung): string {
    return einladungslink(einladung.code);
  }

  /** Der Link in zwei Teilen: Ursprung (gleich in jeder Zeile, wird zuerst gekuerzt) und Pfad mit Code. */
  ursprung(einladung: Einladung): string {
    const link = this.link(einladung);
    return link.slice(0, link.lastIndexOf('/einladung#'));
  }

  pfad(einladung: Einladung): string {
    const link = this.link(einladung);
    return link.slice(link.lastIndexOf('/einladung#'));
  }

  kopieren(einladung: Einladung) {
    this.kopierenFehler = false;
    const kopieren = navigator.clipboard?.writeText(this.link(einladung)) ?? Promise.reject();
    kopieren.then(
      () => (this.kopiert = einladung.id),
      () => (this.kopierenFehler = true),
    );
  }

  /** JJJJ-MM-TT als TT.MM.JJJJ, ohne Umweg ueber Date und Zeitzone. */
  tag(iso: string): string {
    const [jahr, monat, tag] = iso.split('-');
    return `${tag}.${monat}.${jahr}`;
  }
}
