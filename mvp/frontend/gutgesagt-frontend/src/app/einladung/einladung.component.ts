import { Component, DestroyRef, ElementRef, Injector, OnInit, ViewChild, afterNextRender, inject } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { CommonModule, Location } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { HttpClient, HttpErrorResponse } from '@angular/common/http';
import { ActivatedRoute, Router, RouterModule } from '@angular/router';
import { MatButtonModule } from '@angular/material/button';
import { MatCardModule } from '@angular/material/card';
import { MatCheckboxModule } from '@angular/material/checkbox';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatInputModule } from '@angular/material/input';
import { Subscription, forkJoin, of } from 'rxjs';
import { catchError, map, switchMap } from 'rxjs/operators';
import { HaeppchenGeraet } from '../haeppchen/haeppchen-geraet';
import { HaeppchenService } from '../services/haeppchen.service';
import { EINLADUNG_NAME_MAX, EinladungService, nameGueltig } from '../shared/einladung/einladung.service';
import {
  PruefenAntwort,
  TEAM_MOTIVE,
  TeamAntwort,
  TeamBeimPruefen,
} from '../shared/einladung/team-einladung';
import { OffeneEinladung, OffeneEinladungenService } from '../shared/einladung/offene-einladungen.service';
import { TeamMotivComponent } from '../shared/teams/team-motiv.component';
import { motivBild, motivEmoji } from '../shared/teams/teams';
import { ROUTES } from '../shared/constants/app.constants';
import { sitzungPruefen } from '../auth/sitzung';
import { FunktionenService } from '../services/funktionen.service';
import { TEAM_WORTLAUT_AUFKLAPPER, TEAM_WORTLAUT_AUFKLAPPER_TITEL, teamGruppeSatz } from '../shared/team-texte';
import { TeamMerker, teamMerkerAblegen, teamMerkerLesen, teamMerkerLoeschen } from './team-merker';
import { ERSTER_SPRUCH } from './erster-spruch';
import { MITEINANDER_TITEL, VERHALTENSREGELN } from '../shared/leitbild';
import { EinwilligungsBudgetService } from '../shared/einwilligungs-budget/einwilligungs-budget.service';
import { mitNeuversuch, voruebergehend } from '../shared/neuversuch';
import { stimme } from '../shared/buehne/buehne.service';
import { ZeichenComponent } from '../shared/zeichen/zeichen.component';

/**
 * Stände der Seite. Ohne Konto: eingeben … gesendet, bei einer Einladung mit Team mit dem
 * Team-Kopf über dem Formular. Angemeldet (Teams): team_frage → tritt_bei → beigetreten oder
 * beitritt_fehler; ohne_team nach „Nein“; schon_konto bei einer Einladung ohne Team;
 * kein_team nach dem Rücksprung (Merker oder offene Einladung), wenn die Einladung nicht mehr
 * gilt. Offene Einladungen am Konto fragt die Seite nacheinander.
 */
type Stand =
  | 'eingeben'
  | 'pruefe'
  | 'ungueltig'
  | 'formular'
  | 'sendet'
  | 'gesendet'
  | 'fehler'
  | 'team_frage'
  | 'tritt_bei'
  | 'beigetreten'
  | 'beitritt_fehler'
  | 'ohne_team'
  | 'schon_konto'
  | 'kein_team';
/** Warum Einloesen scheiterte, nach dem Status der Antwort (api/v1/einladungen.py). */
type Fehler = 'adresse' | 'name' | 'nicht_eingerichtet' | 'vielleicht_gesendet' | 'unbekannt';
/** Warum Beitreten scheiterte, nach dem Status der Antwort von /beitreten. */
type BeitrittFehler = 'zu_oft' | 'abgemeldet' | 'unbekannt';

/** Das Team, in dem die Person jetzt ist, für die Anzeige nach dem Beitreten. */
interface Beitritt {
  name: string;
  motiv: string | null;
  motiv_name?: string | null;
  nummer: number;
  neu: boolean;
}

/** Ziel nach dem Anmelden, wenn ein Team mitgetragen wird; der Code steht im Merker, nicht hier. */
export const EINLADUNG_PFAD = '/einladung';

/**
 * Schlüssel im Zustand des Verlaufseintrags (history.state), unter dem der Code liegt. Aus der
 * Adresse ist er genommen; so übersteht er Neuladen und „Zurück“ (etwa aus der Datenschutzerklärung).
 */
export const CODE_IM_VERLAUF = 'einladungCode';

/**
 * 503 mit dieser Begründung (api/v1/einladungen.py): Einlösen ist nicht eingerichtet. Ein 503
 * ohne sie kommt vom Gateway, etwa beim Deploy, und ist vorübergehend.
 */
function nichtEingerichtet(fehler: unknown): boolean {
  const e = fehler as HttpErrorResponse | null;
  return e?.status === 503 && e.error?.detail === 'Registration not configured';
}

/**
 * Fehler, nach denen offen ist, ob der Server schon gearbeitet hat (Einlösung gezählt, Konto
 * angelegt, Mail verschickt): kein Netz, 500, 502, 504. Nach 429 und 503 hat er nichts getan.
 */
function mehrdeutig(fehler: unknown): boolean {
  const status = (fehler as { status?: unknown } | null)?.status;
  return status === 0 || status === 500 || status === 502 || status === 504;
}

/** Was der Screenreader beim Wechsel des Stands ansagt; die sichtbaren Texte stehen im Template. */
const ANSAGE: Record<Stand, string> = {
  eingeben: '',
  pruefe: 'Einladung wird geprüft …',
  ungueltig: 'Diese Einladung gilt nicht (mehr).',
  formular: '',
  sendet: 'Konto wird angelegt …',
  // Sichtbare Überschrift „Schau in dein Postfach.“, die den Fokus bekommt (wie die Ergebnisse unten).
  gesendet: '',
  // Die Fehlertexte stehen mit role="alert" im Template.
  fehler: '',
  team_frage: '',
  tritt_bei: 'Wird gespeichert …',
  // Die Ergebnisse haben eine Überschrift, die nach einer Handlung den Fokus bekommt.
  beigetreten: '',
  beitritt_fehler: '',
  ohne_team: '',
  schon_konto: '',
  kein_team: '',
};

/**
 * 422 wegen des Namens statt der Adresse (beim Beitreten: wegen eines inzwischen geänderten
 * Wortlauts): FastAPI nennt das Feld in detail[].loc.
 */
function felderBei422(e: HttpErrorResponse): unknown[] {
  const details: unknown = e.error?.detail;
  return Array.isArray(details) ? details.flatMap((d) => (Array.isArray(d?.loc) ? d.loc : [])) : [];
}

function fehlerBei422(e: HttpErrorResponse): Fehler {
  const felder = felderBei422(e);
  return felder.includes('vorname') || felder.includes('nachname') ? 'name' : 'adresse';
}

/** 422 beim Beitreten, weil die gezeigte Kennung nicht mehr gilt (neuer Wortlaut). */
function wortlautBeimBeitretenVeraltet(e: HttpErrorResponse): boolean {
  const felder = felderBei422(e);
  return e.status === 422 && (felder.includes('einwilligung_kennung') || felder.includes('oeffentlich_kennung'));
}

/** Hinweis, solange die Seite nach 429 oder Serverfehler selbst noch einmal fragt. */
export const VIEL_LOS = 'Gerade ist viel los – wir versuchen es gleich noch einmal …';
/** Derselbe Hinweis ohne Netz (Status 0): Dann liegt es nicht am Andrang. */
export const VERBINDUNG_HAKT = 'Die Verbindung hakt gerade – wir versuchen es gleich noch einmal …';
/** Ab so vielen Neuversuchen beim Prüfen sagt die Seite dazu, dass sie dranbleibt. */
export const PRUEFEN_LANGE_AB = 5;

/**
 * So oft sendet Einlösen nach Netz- oder Serverfehlern selbst noch einmal (etwa 30 s), bevor
 * die Seite den Fehler zeigt; nach 429 ohne Grenze, denn dann hat der Server nichts getan.
 */
export const EINLOESEN_NEUVERSUCHE = 4;

/**
 * Für ein Einlösen: ob nach diesem Fehler noch einmal gesendet wird. Nach 429 immer; nach
 * anderen vorübergehenden Fehlern höchstens EINLOESEN_NEUVERSUCHE-mal, eigens gezählt, damit
 * viele 429 im vollen Saal einem späteren 502 nicht die Neuversuche nehmen. Nie nach 503
 * „nicht eingerichtet“.
 */
export function einloesenNeuversuch(): (fehler: unknown) => boolean {
  let andere = 0;
  return (fehler) => {
    if ((fehler as { status?: unknown } | null)?.status === 429) {
      return true;
    }
    if (nichtEingerichtet(fehler) || !voruebergehend(fehler)) {
      return false;
    }
    andere += 1;
    return andere <= EINLOESEN_NEUVERSUCHE;
  };
}

/** Zeichen eines Codes: secrets.token_urlsafe im Backend, hoechstens CODE_MAX (api/v1/einladungen.py). */
const CODE_MUSTER = /^[A-Za-z0-9_-]{1,64}$/;

/**
 * Der Code aus dem, was jemand ins Feld einfuegt: der ganze Link (einladungslink) oder nur
 * das Stueck hinter #. Leerraum faellt weg, etwa ein Umbruch beim Kopieren aus einer Mail.
 * Was kein Code sein kann, gibt null; das Backend lehnte es sonst mit 422 ab, und das
 * Formular meldete eine falsche Mail-Adresse.
 */
export function codeAusEingabe(eingabe: string): string | null {
  const ohneLeerraum = eingabe.replace(/\s+/g, '');
  const raute = ohneLeerraum.lastIndexOf('#');
  const code = raute >= 0 ? ohneLeerraum.slice(raute + 1) : ohneLeerraum;
  return CODE_MUSTER.test(code) ? code : null;
}

/**
 * Eine Einladung einloesen (#429): Name und Mail-Adresse eingeben, Gut gesagt legt das
 * Konto an, Keycloak schickt die Mail zum Festlegen des Passworts. Der Name geht gleich
 * ans Konto, sonst fragte Keycloak beim ersten Anmelden danach; der Link in der Mail
 * bestaetigt die Adresse und fuehrt danach in die Anmeldung (einladung-anmelden). Der Code steht hinter #
 * im Link (einladungslink), damit er in keinem Server-Log landet. Ohne Code, etwa ueber
 * „Einladung einlösen“ auf der Login-Seite, fragt die Seite nach dem Link. Nach dem Lesen steht
 * der Code nicht mehr in der Adresse, sondern im Verlaufseintrag (CODE_IM_VERLAUF).
 *
 * Teams: Liefert /pruefen ein Team, steht über dem Formular ein Kopf mit Team und Nummer und
 * unter den Feldern der Hinweis, dass nach der ersten Anmeldung gefragt wird. Beim Einlösen
 * geht nichts zum Team mit. Gefragt wird nur angemeldet („Ja, speichert, dass ich im Team X
 * bin“ / „Nein, ohne Team weiter“, gleichwertig, nichts vorausgewählt), und erst dieser Klick
 * speichert (/beitreten). Offene Team-Einladungen am Konto (angelegt beim Einlösen eines
 * Teamlinks) gehen dem Merker vor und werden nacheinander gefragt. Angemeldet gibt es kein
 * Formular. Ohne wirksamen Schalter teams liefert /pruefen kein Team, und die Seite bleibt
 * wie vorher.
 */
@Component({
  selector: 'app-einladung',
  standalone: true,
  imports: [
    ZeichenComponent,
    CommonModule,
    FormsModule,
    RouterModule,
    MatButtonModule,
    MatCardModule,
    MatCheckboxModule,
    MatFormFieldModule,
    MatInputModule,
    TeamMotivComponent,
  ],
  templateUrl: './einladung.component.html',
  styleUrls: ['./einladung.component.css'],
})
export class EinladungComponent implements OnInit {
  stand: Stand = 'pruefe';
  /**
   * Die Seite führt ohne Ablenkung zum Konto bzw. nach dem Beitritt zu „Antwort suchen“: Sie
   * meldet sich auf der Bühne als Station, solange sie offen ist. Daneben schweigen der Neu-Punkt
   * und die leisen Zeichen der Navigation (Bühnenregel #1047, Reise-Review 14.12.2026, Befund 7).
   */
  private readonly aufBuehne = stimme('einladung', 'station', () => true, { imInhalt: true });
  fehler: Fehler = 'unbekannt';
  email = '';
  vorname = '';
  nachname = '';
  readonly nameMax = EINLADUNG_NAME_MAX;
  readonly routen = ROUTES;
  /** „Zu meinen Teams“: der Reiter Teams auf „Fortschritt“ (seit 01.12.). */
  readonly teamsReiter = { tab: 'teams' };
  /** Nach dem Teamergebnis: Satz und Hauptknopf zur ersten Suche. */
  readonly ersterSpruch = ERSTER_SPRUCH;
  /** Neu im Team: dritter Knopf zum Üben, nur wenn es diese Woche ein Häppchen gibt. */
  ersteUebungDa = false;
  /** Neu im Team: die Verhaltensregeln kurz unter den Knöpfen, ohne Bestätigungsklick (14.12.2026). */
  readonly miteinanderTitel = MITEINANDER_TITEL;
  readonly verhaltensregeln = VERHALTENSREGELN;

  /**
   * Was im Aufklapper unter den Knöpfen steht (juristische Prüfung 28.11.2026, Kurzwortlaut):
   * Wortlaut aus shared/team-texte (Rechtstext). Der Kurzwortlaut selbst kommt vom Server.
   */
  readonly wortlautAufklapper = TEAM_WORTLAUT_AUFKLAPPER;
  readonly wortlautAufklapperTitel = TEAM_WORTLAUT_AUFKLAPPER_TITEL;

  /** Nur bei einem Team nach Gruppe: der Satz direkt über der Frage, sonst null. */
  gruppeSatz(team: TeamBeimPruefen): string | null {
    return team.art === 'gruppe' ? teamGruppeSatz(team.name) : null;
  }

  /** Aria-Beschreibung der beiden Knöpfe: die Sätze, die gerade über ihnen stehen. */
  knoepfeBeschreibung(team: TeamBeimPruefen): string {
    return [this.gruppeSatz(team) ? 'team-gruppe' : null, 'team-erklaerung']
      .filter(Boolean)
      .join(' ');
  }
  /** Der eingefuegte Link, solange die Seite ohne Code aufgerufen wurde. */
  link = '';
  linkFalsch = false;
  private code = '';
  /** Nach „Anderen Link einfügen“: Fokus ins Feld, sobald es wieder da ist; beim ersten Aufruf nicht. */
  private feldFokussieren = false;
  private readonly injector = inject(Injector);
  private readonly http = inject(HttpClient);
  private readonly router = inject(Router);
  private readonly location = inject(Location);
  private readonly funktionen = inject(FunktionenService);
  private readonly destroyRef = inject(DestroyRef);
  private readonly haeppchen = inject(HaeppchenService);
  private readonly haeppchenGeraet = inject(HaeppchenGeraet);
  private readonly offene = inject(OffeneEinladungenService);
  /** Der Code kam aus der Adresse oder dem Feld: Diese Einladung zuerst, offene danach. */
  private ausLink = false;
  /** Die gezeigte Frage gehört zu einer offenen Einladung am Konto. */
  private ausOffen = false;
  /** Gerade läuft „Nein“ (dann steht nicht „Wird gespeichert“ da). */
  lehntAb = false;
  /** „Nein“ kam nicht an: Die Frage bleibt stehen, noch ein Klick versucht es wieder. */
  neinFehler: 'abgemeldet' | 'unbekannt' | null = null;
  /** Wo die Person war, als die App sie hierher führte; sonst null. */
  private ziel: string | null = null;

  /**
   * Prüfen oder Einlösen scheiterte vorübergehend (429 im Saal-WLAN, Netz, 5xx), und die Seite
   * fragt gleich selbst noch einmal. Code, Team und Eingaben bleiben dabei stehen.
   */
  vielLos = false;
  /** Status des Fehlers, nach dem gerade gewartet wird; 0 heißt: kein Netz. */
  private vielLosStatus: number | null = null;
  /** Neuversuche der laufenden Prüfung, für „wir bleiben dran“. */
  private pruefenVersuche = 0;
  /** Die laufende Prüfung; eine neue (anderer Link, neuer Wortlaut) ersetzt sie samt Neuversuchen. */
  private pruefung: Subscription | null = null;

  /** Das Team der Einladung aus /pruefen; null ohne Team oder bei Schalter aus. */
  team: TeamBeimPruefen | null = null;
  angemeldet = false;
  /** Zweite Frage „Team öffentlich am Namen zeigen“, Standard nein. */
  teamOeffentlich = false;
  beitritt: Beitritt | null = null;
  /** Hat die Person beim Beitritt „Team öffentlich am Namen zeigen“ gewählt (teams_oeffentlich)? */
  amNamenGewaehlt = false;
  beitrittFehler: BeitrittFehler = 'unbekannt';
  /**
   * Der gezeigte Wortlaut galt beim Absenden nicht mehr (inzwischen neu): Die Seite hat den
   * neuen selbst geholt und fragt noch einmal, gespeichert ist nichts.
   */
  wortlautNeu = false;
  /** Nach einer Handlung: Fokus auf die Überschrift des neuen Stands. */
  private ueberschriftFokussieren = false;

  @ViewChild('linkFeld')
  set linkFeld(feld: ElementRef<HTMLInputElement> | undefined) {
    if (feld && this.feldFokussieren) {
      this.feldFokussieren = false;
      // Erst nach dem Rendern: Fokus mitten in der Change Detection aendert das Formularfeld
      afterNextRender(() => feld.nativeElement.focus(), { injector: this.injector });
    }
  }

  /** Die Felder des Formulars in ihrer Reihenfolge; bei Fehlendem gebraucht. */
  @ViewChild('vornameFeld') private vornameFeld?: ElementRef<HTMLInputElement>;
  @ViewChild('nachnameFeld') private nachnameFeld?: ElementRef<HTMLInputElement>;
  @ViewChild('emailFeld') private emailFeld?: ElementRef<HTMLInputElement>;
  @ViewChild('kontoKnopf', { read: ElementRef }) private kontoKnopf?: ElementRef<HTMLButtonElement>;
  /**
   * Was beim Klick auf „Konto anlegen“ noch fehlte, als Namen der Felder (WCAG 3.3.1):
   * Der Knopf ist nicht mehr nur grau, er sagt, was fehlt (Rundgang 2, V8a).
   */
  fehlendeFelder: string[] = [];

  @ViewChild('ueberschrift')
  set ueberschrift(el: ElementRef<HTMLElement> | undefined) {
    if (el && this.ueberschriftFokussieren) {
      this.ueberschriftFokussieren = false;
      afterNextRender(() => el.nativeElement.focus(), { injector: this.injector });
    }
  }

  constructor(
    private route: ActivatedRoute,
    private einladungService: EinladungService,
  ) {}

  ngOnInit() {
    const fragment = (this.route.snapshot.fragment ?? '').trim();
    this.ausLink = !!fragment;
    this.ziel = this.offene.zielNehmen();
    if (!fragment && this.offene.anstehend().length) {
      this.angemeldet = true;
      this.offeneFragen();
      return;
    }
    // Aus dem Link, sonst nach Neuladen oder „Zurück“ aus dem Verlaufseintrag, sonst beim
    // Rücksprung nach Mail und Anmeldung (einladung-anmelden) aus dem Merker
    const code = fragment || this.codeAusVerlauf() || teamMerkerLesen()?.code;
    if (code) {
      this.pruefen(code);
      return;
    }
    this.stand = 'eingeben';
  }

  private verlaufZustand(): Record<string, unknown> {
    const zustand = this.location.getState();
    return zustand && typeof zustand === 'object' ? (zustand as Record<string, unknown>) : {};
  }

  private codeAusVerlauf(): string | null {
    const code = this.verlaufZustand()[CODE_IM_VERLAUF];
    return typeof code === 'string' && code ? code : null;
  }

  /**
   * Der Code soll nicht in der Adresszeile stehen bleiben (Verlauf, Teilen der Adresse): ohne
   * Neuladen und ohne neuen Verlaufseintrag aus der Adresse nehmen und in den Zustand des
   * Eintrags legen; was dort schon steht (Router), bleibt. ``null`` nimmt ihn wieder heraus.
   */
  private codeInVerlauf(code: string | null): void {
    const { [CODE_IM_VERLAUF]: _alt, ...zustand } = this.verlaufZustand();
    this.location.replaceState(
      this.location.path(false),
      '',
      code ? { ...zustand, [CODE_IM_VERLAUF]: code } : zustand,
    );
  }

  /** Der Merker, nur wenn er zu diesem Code gehört. */
  private merkerFuer(code: string): TeamMerker | null {
    const merker = teamMerkerLesen();
    return merker?.code === code ? merker : null;
  }

  /** Den eingefuegten Link uebernehmen und weiter wie beim Aufruf ueber den Link. */
  linkUebernehmen() {
    const code = codeAusEingabe(this.link);
    this.linkFalsch = !code;
    if (code) {
      this.ausLink = true;
      this.pruefen(code);
    }
  }

  /** Nach einer Einladung, die nicht gilt: einen anderen Link einfuegen. */
  andererLink() {
    this.link = '';
    this.linkFalsch = false;
    this.feldFokussieren = true;
    // Sonst käme nach dem Neuladen wieder die alte Einladung
    this.codeInVerlauf(null);
    this.stand = 'eingeben';
  }

  private pruefen(code: string) {
    this.code = code;
    this.ausOffen = false;
    this.neinFehler = null;
    this.codeInVerlauf(code);
    this.stand = 'pruefe';
    this.team = null;
    this.teamOeffentlich = false;
    this.amNamenGewaehlt = false;
    this.wortlautNeu = false;
    this.vielLos = false;
    this.pruefenVersuche = 0;
    this.pruefung?.unsubscribe();
    this.pruefung = forkJoin({
      antwort: this.einladungService.pruefen(code).pipe(
        // Im vollen Saal reisst das Limit je Anschluss: nicht still ohne Team weiter, sondern
        // mit Hinweis warten und selbst noch einmal fragen, bis die Antwort da ist.
        mitNeuversuch({
          beimWarten: (fehler, versuch) => {
            this.warten(fehler);
            this.pruefenVersuche = versuch;
          },
        }),
        // Andere Fehler (etwa 422 bei einem kaputten Code): das Formular, Einloesen prueft erneut.
        catchError(() => of<PruefenAntwort | null>(null)),
      ),
      sitzung: sitzungPruefen(this.http).pipe(
        switchMap((angemeldet) =>
          (angemeldet ? this.offene.neuLaden() : of<OffeneEinladung[]>([])).pipe(
            map((offen) => ({ angemeldet, offen })),
          ),
        ),
      ),
    })
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe(({ antwort, sitzung }) => this.geprueft(code, antwort, sitzung.angemeldet, sitzung.offen));
  }

  /** Die Antwort von /pruefen ist da (nach Neuversuchen erst jetzt): weiter nach Stand. */
  private geprueft(code: string, antwort: PruefenAntwort | null, angemeldet: boolean, offen: OffeneEinladung[]) {
    this.vielLos = false;
    this.angemeldet = angemeldet;
    // Offene Einladungen am Konto: Zu diesem Code gewinnt die Zeile; ohne eigenen Link gehen
    // sie auch dem Merker und dem Verlaufseintrag vor.
    const passend = offen.find((o) => o.code === code);
    const zuerst = passend ?? (this.ausLink ? undefined : offen[0]);
    if (zuerst) {
      this.offeneZeigen(zuerst);
      return;
    }
    if (!antwort) {
      this.stand = 'formular';
      return;
    }
    if (!antwort.einloesbar) {
      const team = angemeldet ? antwort.team : null;
      if (team && team.eigene_nummer != null) {
        // Auch nach Ablauf: Ein Mitglied sieht seine Nummer.
        this.team = team;
        this.angemeldetMitTeam(team);
        return;
      }
      // Zurück über den Merker, aber hier geht kein Beitritt mehr.
      if (angemeldet && this.merkerFuer(code)) {
        this.keinTeam();
      } else {
        this.stand = 'ungueltig';
      }
      return;
    }
    this.team = antwort.team;
    if (!angemeldet) {
      this.stand = 'formular';
    } else if (this.team) {
      this.angemeldetMitTeam(this.team);
    } else {
      this.angemeldetOhneTeam();
    }
  }

  /** Die Frage zu einer offenen Einladung am Konto. */
  private offeneZeigen(offen: OffeneEinladung): void {
    this.offene.gezeigt();
    this.ausOffen = true;
    this.ausLink = false;
    this.code = offen.code;
    this.codeInVerlauf(offen.code);
    // Die Zeile am Konto übernimmt: Der Merker zu einem dieser Codes hat ausgedient.
    const merker = teamMerkerLesen();
    if (merker && this.offene.anstehend().some((o) => o.code === merker.code)) {
      teamMerkerLoeschen();
    }
    this.team = offen.team;
    this.neinFehler = null;
    this.teamOeffentlich = false;
    this.amNamenGewaehlt = false;
    this.wortlautNeu = false;
    this.beitritt = null;
    this.ersteUebungDa = false;
    this.angemeldetMitTeam(offen.team);
  }

  /** Ob nach dieser Antwort noch eine Frage oder das frühere Ziel wartet. */
  get weiterDa(): boolean {
    if (!this.angemeldet) {
      return false;
    }
    const merker = teamMerkerLesen();
    return this.offene.anstehend().length > 0 || !!this.ziel || (!!merker && merker.code !== this.code);
  }

  /** Nächste offene Einladung, sonst die aus dem Merker, sonst dorthin, wo die Person hinwollte. */
  weiter(): void {
    this.ueberschriftFokussieren = true;
    if (this.offene.anstehend().length) {
      this.offeneFragen();
    } else {
      this.weiterOhneOffene();
    }
  }

  /** Die nächste offene Einladung, frisch vom Server: Nach altem Stand wird nicht gefragt. */
  private offeneFragen(): void {
    this.stand = 'pruefe';
    this.team = null;
    this.offene
      .neuLaden()
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe(([offen]) => (offen ? this.offeneZeigen(offen) : this.weiterOhneOffene()));
  }

  private weiterOhneOffene(): void {
    const merker = teamMerkerLesen();
    if (merker && merker.code !== this.code) {
      this.ausLink = false;
      this.pruefen(merker.code);
      return;
    }
    this.codeInVerlauf(null);
    void this.router.navigateByUrl(this.ziel ?? ROUTES.SEARCH).then(() => this.hauptinhaltFokussieren());
  }

  /** Nach dem Wechsel der Seite: Fokus auf <main> (app.component.html), wie beim Rundgang. */
  private hauptinhaltFokussieren(): void {
    const haupt = document.getElementById('hauptinhalt');
    if (haupt && !haupt.hasAttribute('tabindex')) {
      haupt.setAttribute('tabindex', '-1');
    }
    haupt?.focus();
  }

  /** Die Einladung gilt nicht mehr: Mit dieser Auskunft hat der Merker ausgedient. */
  private keinTeam(): void {
    this.merkerVerbrauchen();
    this.stand = 'kein_team';
  }

  private schonImTeam(team: TeamBeimPruefen) {
    this.merkerVerbrauchen();
    this.beitritt = { name: team.name, motiv: team.motiv, motiv_name: team.motiv_name, nummer: team.eigene_nummer ?? 0, neu: false };
    this.stand = 'beigetreten';
    this.ersteUebungSuchen();
  }

  /** Erst wenn die Frage beantwortet ist (oder sich erübrigt): den Merker dieses Codes löschen. */
  private merkerVerbrauchen(): void {
    if (this.merkerFuer(this.code)) {
      teamMerkerLoeschen();
    }
  }

  /**
   * Nur neu im Team und solange dieses Gerät noch nichts geübt hat (sonst wäre es nicht die
   * erste). Dieselbe Quelle wie Üben und der Punkt in der Leiste; bei Schalter aus, ohne
   * Häppchen oder bei Fehlern bleibt der Knopf weg.
   */
  private ersteUebungSuchen(): void {
    this.ersteUebungDa = false;
    if (!this.beitritt?.neu || this.haeppchenGeraet.geuebt() > 0) {
      return;
    }
    this.haeppchen
      .woche()
      .pipe(
        catchError(() => of(null)),
        takeUntilDestroyed(this.destroyRef),
      )
      .subscribe((woche) => (this.ersteUebungDa = !!woche?.haeppchen.length));
  }

  private angemeldetMitTeam(team: TeamBeimPruefen) {
    if (team.eigene_nummer !== null && team.eigene_nummer !== undefined) {
      this.schonImTeam(team);
      return;
    }
    this.stand = 'team_frage';
    // Gehört zum Beitreten und kommt immer, verbraucht aber den Besuch (#788).
    this.injector.get(EinwilligungsBudgetService).gezeigt('team');
  }

  /** Angemeldet und eine Einladung ohne Team: Hinweis statt Formular, nur bei wirksamem Schalter teams. */
  private angemeldetOhneTeam() {
    this.funktionen.frisch('teams').subscribe((teamsAn) => (this.stand = teamsAn ? 'schon_konto' : 'formular'));
  }

  /** Einer der beiden gleichwertigen Knöpfe im Kasten (nur angemeldet). */
  wahl(antwort: 'ja' | 'nein') {
    if (antwort === 'nein') {
      this.ablehnen();
    } else if (this.team) {
      this.neinFehler = null;
      this.beitretenSenden(this.teamAntwort(this.team));
    }
  }

  /**
   * „Nein“ geht immer an den Server, auch wenn die Frage aus dem Merker kam: Am Konto kann
   * trotzdem ein Vermerk liegen. Erledigt ist sie erst, wenn der Server geantwortet hat.
   */
  private ablehnen(): void {
    if (this.stand === 'tritt_bei') {
      return;
    }
    this.stand = 'tritt_bei';
    this.lehntAb = true;
    this.neinFehler = null;
    this.offene
      .ablehnen(this.code)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: () => {
          this.lehntAb = false;
          this.merkerVerbrauchen();
          // Sonst fragte die Seite nach Neuladen oder „Zurück“ noch einmal
          this.codeInVerlauf(null);
          this.ueberschriftFokussieren = true;
          if (this.ausOffen) {
            this.weiter();
          } else {
            this.stand = 'ohne_team';
          }
        },
        error: (e: HttpErrorResponse) => {
          this.lehntAb = false;
          this.neinFehler = e.status === 401 ? 'abgemeldet' : 'unbekannt';
          this.stand = 'team_frage';
        },
      });
  }

  /** Nach einem Fehler beim Beitreten wieder zur Frage. */
  nochmalFragen() {
    this.stand = this.team ? 'team_frage' : 'schon_konto';
  }

  /** Antwort mit den Kennungen der gezeigten Wortlaute; die zweite Frage nur, wenn sie gestellt wurde. */
  private teamAntwort(team: TeamBeimPruefen): TeamAntwort {
    return {
      einwilligung: true,
      einwilligungKennung: team.einwilligung_kennung,
      oeffentlich: this.teamOeffentlich && !!team.oeffentlich_kennung,
      oeffentlichKennung: team.oeffentlich_kennung,
    };
  }

  private beitretenSenden(antwort: TeamAntwort) {
    if (this.stand === 'tritt_bei') {
      return;
    }
    this.stand = 'tritt_bei';
    this.amNamenGewaehlt = antwort.oeffentlich;
    this.einladungService.beitreten(this.code, antwort).subscribe({
      next: (antwort) => {
        this.merkerVerbrauchen();
        this.offene.erledigt(this.code);
        this.beitritt = {
          name: antwort.team.name,
          motiv: antwort.team.motiv,
          motiv_name: antwort.team.motiv_name,
          nummer: antwort.nummer,
          neu: antwort.neu,
        };
        this.ueberschriftFokussieren = true;
        this.stand = 'beigetreten';
        this.ersteUebungSuchen();
      },
      error: (e: HttpErrorResponse) => {
        this.ueberschriftFokussieren = true;
        if (e.status === 410) {
          if (this.ausOffen) {
            this.offene.erledigt(this.code);
            this.keinTeam();
          } else if (this.merkerFuer(this.code)) {
            this.keinTeam();
          } else {
            this.stand = 'ungueltig';
          }
        } else if (wortlautBeimBeitretenVeraltet(e)) {
          this.wortlautNeuHolen();
        } else if (e.status === 404 || e.status === 409) {
          // Schalter inzwischen aus oder das Team an der Einladung entfernt
          this.offene.erledigt(this.code);
          this.team = null;
          this.stand = 'schon_konto';
        } else {
          this.beitrittFehler = e.status === 429 ? 'zu_oft' : e.status === 401 ? 'abgemeldet' : 'unbekannt';
          this.stand = 'beitritt_fehler';
        }
      },
    });
  }

  /** „Erst anmelden“ im Formular: nur den Code merken, gefragt wird danach. */
  anmeldenUmBeizutreten(): false {
    teamMerkerAblegen({ code: this.code });
    void this.router.navigate([ROUTES.LOGIN], { queryParams: { returnUrl: EINLADUNG_PFAD } });
    return false;
  }

  /**
   * „Melde dich an“ nach dem Senden: Bei einem Team zurück auf diese Seite, wo die Frage
   * für das angemeldete Konto kommt. Sonst wie bisher.
   */
  anmeldenNachSenden(): false {
    const mitTeam = !!this.team && !!this.merkerFuer(this.code);
    void this.router.navigate([ROUTES.LOGIN], mitTeam ? { queryParams: { returnUrl: EINLADUNG_PFAD } } : {});
    return false;
  }

  /** Gespeicherter Schlüssel des Motivs: Emoji der festen Liste oder einer der sechs früheren. */
  get motiv(): string | null {
    return this.beitritt?.motiv ?? this.team?.motiv ?? null;
  }

  /** Ob es etwas zu zeichnen gibt (Emoji oder Bild); unbekannte Motive zeigen nur den Namen. */
  get hatMotiv(): boolean {
    return motivBild(this.motiv) !== null || motivEmoji(this.motiv) !== null;
  }

  get istEmoji(): boolean {
    return motivEmoji(this.motiv) !== null;
  }

  /** Name des Motivs: vom Server (motiv_name), für die früheren Schlüssel auch ohne. */
  get motivName(): string {
    const motiv = this.motiv;
    const vomServer = this.beitritt?.motiv_name ?? this.team?.motiv_name;
    return vomServer || (motiv && TEAM_MOTIVE[motiv]) || '';
  }

  /** Der Team-Kopf: ohne Konto über dem Formular, angemeldet mit der Frage statt des Formulars. */
  get kastenZeigen(): boolean {
    if (!this.team) {
      return false;
    }
    return this.angemeldet
      ? this.stand === 'team_frage' || this.stand === 'tritt_bei'
      : this.stand === 'formular' || this.stand === 'sendet' || this.stand === 'fehler';
  }

  get vollstaendig(): boolean {
    return !!(this.email.trim() && this.vorname.trim() && this.nachname.trim());
  }

  /** Die leeren Pflichtfelder in der Reihenfolge des Formulars, mit Namen und Feld. */
  private leereFelder(): { name: string; feld?: ElementRef<HTMLInputElement> }[] {
    return [
      { name: 'Vorname', wert: this.vorname, feld: this.vornameFeld },
      { name: 'Nachname', wert: this.nachname, feld: this.nachnameFeld },
      { name: 'Mail-Adresse', wert: this.email, feld: this.emailFeld },
    ].filter((f) => !f.wert.trim());
  }

  /** Scrollt zum ersten leeren Feld (alle gefüllt: zu „Konto anlegen“) und fokussiert es. */
  private zumErstenLeerenFeld(): void {
    this.zuFokussieren((this.leereFelder()[0]?.feld ?? this.kontoKnopf)?.nativeElement);
  }

  /** Scrollt ein Element in die Mitte (ohne Bewegung, wenn so eingestellt) und fokussiert es. */
  private zuFokussieren(feld: HTMLElement | undefined): void {
    if (!feld) {
      return;
    }
    const ruhig = typeof window.matchMedia === 'function' && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    feld.scrollIntoView?.({ block: 'center', behavior: ruhig ? 'auto' : 'smooth' });
    feld.focus({ preventScroll: true });
  }

  /** Feld geändert: Was fehlt, steht nur noch, solange es wirklich fehlt. */
  feldGeaendert(): void {
    if (this.fehlendeFelder.length) {
      this.fehlendeFelder = this.leereFelder().map((f) => f.name);
    }
  }

  einloesen() {
    const email = this.email.trim();
    if (this.stand === 'sendet') {
      return;
    }
    if (!this.vollstaendig) {
      this.fehlendeFelder = this.leereFelder().map((f) => f.name);
      this.zumErstenLeerenFeld();
      return;
    }
    this.fehlendeFelder = [];
    if (!nameGueltig(this.vorname) || !nameGueltig(this.nachname)) {
      this.fehler = 'name';
      this.stand = 'fehler';
      return;
    }
    this.stand = 'sendet';
    this.vielLos = false;
    // Ein früherer Versuch kam vielleicht doch an: Dann zählt ein Neuversuch die Einlösung noch
    // einmal und bekommt bei der letzten erlaubten 410, obwohl das Konto angelegt ist.
    let unsicher = false;
    this.einladungService
      .einloesen(this.code, email, this.vorname.trim(), this.nachname.trim())
      .pipe(
        mitNeuversuch({
          nochmal: einloesenNeuversuch(),
          beimWarten: (fehler) => {
            unsicher ||= mehrdeutig(fehler);
            this.warten(fehler);
          },
        }),
        takeUntilDestroyed(this.destroyRef),
      )
      .subscribe({
        next: () => {
          this.vielLos = false;
          // Für den Rücksprung nach der Mail: nur bei einem Team, nur der Code. Ob das Konto neu
          // war, weiß der Browser nicht.
          if (this.team) {
            teamMerkerAblegen({ code: this.code });
          } else {
            teamMerkerLoeschen();
          }
          this.ueberschriftFokussieren = true;
          this.stand = 'gesendet';
        },
        error: (e: HttpErrorResponse) => {
          this.vielLos = false;
          if (e.status === 410 && unsicher) {
            this.fehler = 'vielleicht_gesendet';
            this.stand = 'fehler';
            return;
          }
          if (e.status === 410) {
            this.stand = 'ungueltig';
            return;
          }
          this.fehler =
            e.status === 422 ? fehlerBei422(e) : nichtEingerichtet(e) ? 'nicht_eingerichtet' : 'unbekannt';
          this.stand = 'fehler';
        },
      });
  }

  /** Vor einem Neuversuch: den Hinweis zeigen, je nach Fehler. */
  private warten(fehler: unknown) {
    const status = (fehler as { status?: unknown } | null)?.status;
    this.vielLosStatus = typeof status === 'number' ? status : null;
    this.vielLos = true;
  }

  get vielLosText(): string {
    return this.vielLosStatus === 0 ? VERBINDUNG_HAKT : VIEL_LOS;
  }

  /** Die Prüfung hängt schon länger: dazusagen, dass die Seite dranbleibt. */
  get pruefenLange(): boolean {
    return this.pruefenVersuche >= PRUEFEN_LANGE_AB;
  }

  /** Neuen Wortlaut holen und noch einmal fragen, ohne dass jemand die Seite neu laden muss. */
  private wortlautNeuHolen() {
    if (!this.ausOffen) {
      this.pruefen(this.code);
      this.wortlautNeu = true;
      return;
    }
    const code = this.code;
    this.stand = 'pruefe';
    this.offene
      .neuLaden()
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe((liste) => {
        const offen = liste.find((o) => o.code === code);
        if (offen) {
          this.offeneZeigen(offen);
          this.wortlautNeu = true;
        } else {
          this.pruefen(code);
        }
      });
  }

  get ansage(): string {
    if (this.vielLos && (this.stand === 'pruefe' || this.stand === 'sendet')) {
      return this.vielLosText;
    }
    if (this.stand === 'formular' && this.team && !this.angemeldet) {
      return `Einladung ins Team ${this.team.name} gefunden.`;
    }
    return this.lehntAb ? '' : ANSAGE[this.stand];
  }
}
