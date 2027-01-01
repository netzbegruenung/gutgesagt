import { Component, ElementRef, HostListener, OnInit, ViewChild, inject } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, Router, RouterModule } from '@angular/router';
import { MatButtonModule } from '@angular/material/button';
import { MatCardModule } from '@angular/material/card';
import { MatCheckbox, MatCheckboxModule } from '@angular/material/checkbox';
import { MatDialog, MatDialogModule } from '@angular/material/dialog';
import { takeUntilDestroyed, toSignal } from '@angular/core/rxjs-interop';
import {
  Art9EinwilligungService,
  Art9EinwilligungStand,
  EINWILLIGUNG_PFAD,
  beitragenFrei,
  nutzungsbedingungenFehlen,
  wortlautDatum,
  wortlautErsterSatz,
} from '../services/art9-einwilligung.service';
import { ROUTES } from '../shared/constants/app.constants';
import { ErsteBegruessung, NACH_UND_NACH_SCHALTER } from '../shared/nach-und-nach';
import { FunktionenService } from '../services/funktionen.service';
import { EINE_SEITE_TEXTE } from './einwilligung-texte';
import { LEGAL_ENTITY } from '../shared/legal-entity';
import { PunkteEinwilligungComponent } from '../shared/punkte-einwilligung/punkte-einwilligung.component';
import { PunkteEinwilligungService } from '../shared/punkte-einwilligung/punkte-einwilligung.service';
import { WiderrufbarComponent } from './widerrufbar.component';
import { KontoLoeschenComponent } from './konto-loeschen.component';
import { KontoAnzeigeComponent } from './konto-anzeige.component';
import { UpdateMailEinwilligungComponent } from '../shared/update-mail-einwilligung/update-mail-einwilligung.component';
import { UpdateMailEinwilligungService } from '../shared/update-mail-einwilligung/update-mail-einwilligung.service';
import { EinwilligungsBudgetService } from '../shared/einwilligungs-budget/einwilligungs-budget.service';
import { SpielgefuehlComponent } from '../meine-beitraege/spielgefuehl.component';
import { SpielgefuehlService } from '../services/spielgefuehl.service';
import { map } from 'rxjs/operators';
import { HILFE_PARAM } from '../help-dialog/help-dialog.component';
import { ProbeService } from '../probieren/probe.service';
import {
  BestaetigungsDialogComponent,
  BestaetigungsDialogDaten,
} from '../shared/components/bestaetigungs-dialog/bestaetigungs-dialog.component';

/**
 * Rueckfrage vor dem Widerruf (UX-Review B3): Er loescht die Bewertungen sofort und
 * legt den Loeschauftrag an (#661), beides laesst sich nicht zuruecknehmen.
 */
export const WIDERRUF_FRAGE: BestaetigungsDialogDaten = {
  titel: 'Einwilligung widerrufen?',
  text:
    'Deine Bewertungen werden sofort gelöscht. Innerhalb von sieben Tagen werden deine Beiträge, ' +
    'Einwürfe und Sätze von dir gelöst. Danach kannst du nichts mehr beitragen und nichts bewerten, ' +
    'bis du neu einwilligst. Danach zeigen wir dir deine Texte, und du wählst, was ganz gelöscht wird.',
  ja: 'Widerrufen',
  nein: 'Abbrechen',
};

type Zustand = 'laedt' | 'frage' | 'sendet' | 'eingewilligt' | 'widerruft' | 'fehler';

/**
 * Die Art.-9-Einwilligung (#489): ein eigenes Haekchen, getrennt von den
 * Nutzungsbedingungen und nichts vorbelegt. Nach dem ersten Anmelden fuehrt die App
 * hierher (Art9EinwilligungService.starten), spaeter das Profilmenue; wer
 * eingewilligt hat, sieht hier den Stand und kann widerrufen.
 *
 * Fehlt die Zustimmung zu den Nutzungsbedingungen (neue Konten, Bestandskonten einmal),
 * fragt die Seite beides zusammen: zwei getrennte, nicht vorbelegte Haekchen, die
 * Nutzungsbedingungen als Pflicht, die Einwilligung freiwillig; "Weiter" geht mit den
 * Nutzungsbedingungen allein (Entscheidung Maintainer, 20.11.2026). Wer schon
 * eingewilligt hat, sieht nur das Haekchen der Nutzungsbedingungen.
 *
 * Den Wortlaut liefert das Backend (domain/art9_einwilligung.py), damit er an einer
 * Stelle steht; mitgeschickt wird seine Kennung, gespeichert werden sie und der
 * Zeitpunkt.
 */
@Component({
  selector: 'app-einwilligung',
  standalone: true,
  imports: [
    SpielgefuehlComponent,
    CommonModule,
    FormsModule,
    RouterModule,
    MatButtonModule,
    MatCardModule,
    MatCheckboxModule,
    MatDialogModule,
    PunkteEinwilligungComponent,
    UpdateMailEinwilligungComponent,
    WiderrufbarComponent,
    KontoLoeschenComponent,
    KontoAnzeigeComponent,
  ],
  templateUrl: './einwilligung.component.html',
  styleUrls: ['./einwilligung.component.css'],
})
export class EinwilligungComponent implements OnInit {
  zustand: Zustand = 'laedt';
  /** Der Verantwortliche, am Häkchen genannt (ErwG 42 DSGVO). */
  readonly verein = LEGAL_ENTITY.NAME;
  stand?: Art9EinwilligungStand;
  angehakt = false;
  /** Häkchen der Nutzungsbedingungen (nur wenn sie fehlen). */
  nbAngehakt = false;
  /** „Weiter“ ohne das Häkchen der Nutzungsbedingungen: Fehlermeldung daran. */
  nbFehler = false;
  readonly texte = EINE_SEITE_TEXTE;
  @ViewChild('nbHaekchen') private nbHaekchen?: MatCheckbox;
  /** Die Widerrufszeilen: Ein Art.-9-Widerruf ändert gespeicherte Stufen (Rangliste -> Nur für mich). */
  @ViewChild(WiderrufbarComponent) private widerrufbar?: WiderrufbarComponent;
  private readonly budget = inject(EinwilligungsBudgetService);
  private readonly probe = inject(ProbeService);
  private readonly punkteDienst = inject(PunkteEinwilligungService);
  /**
   * Eine Stufe des Spielgefühls ist gespeichert: Dann steht die Karte hier (Sebastian 01.12.:
   * „Wenn aktiviert, wandert der in die weiteren Einstellungen.“). Kein eigener Abruf; den Stand
   * lädt die Navigation für das Abzeichen an „Fortschritt“ oder die Seite „Fortschritt“.
   */
  readonly spielgefuehlGewaehlt = toSignal(
    inject(SpielgefuehlService).stand$.pipe(map((stand) => !!stand && stand.stufe !== null)),
    { initialValue: false },
  );
  /**
   * Paket Spielgefühl an, aber noch keine Stufe gewählt: Der Link „Spielgefühl und Einwilligungen ändern oder
   * ausschalten“ aus „Meine Beiträge“ landet trotzdem auf einem Anker, mit dem Weg zur Frage.
   */
  readonly spielgefuehlOffen = toSignal(
    inject(SpielgefuehlService).stand$.pipe(map((stand) => !!stand && stand.stufe === null)),
    { initialValue: false },
  );
  readonly fortschrittPfad = ROUTES.FORTSCHRITT;
  private punkteEingewilligt = false;
  /** Ein Ja zur Update-Mail ist gespeichert: Das Häkchen steht dann immer, zum Abbestellen. */
  private updateMailEingewilligt = false;
  private readonly updateMailDienst = inject(UpdateMailEinwilligungService);
  private readonly nachUndNach = inject(FunktionenService).an(NACH_UND_NACH_SCHALTER);
  private readonly begruessung = inject(ErsteBegruessung);

  constructor(
    private einwilligung: Art9EinwilligungService,
    private route: ActivatedRoute,
    private router: Router,
    private dialog: MatDialog,
  ) {
    this.punkteDienst.stand$
      .pipe(takeUntilDestroyed())
      .subscribe((stand) => (this.punkteEingewilligt = !!stand?.eingewilligt));
    this.updateMailDienst.stand$
      .pipe(takeUntilDestroyed())
      .subscribe((stand) => (this.updateMailEingewilligt = !!stand?.eingewilligt));
  }

  /** Label am Haekchen: der erste Satz des aktuellen Wortlauts, unveraendert (#620). */
  get labelSatz(): string {
    return this.stand ? wortlautErsterSatz(this.stand.aktueller_wortlaut.text) : '';
  }

  /** Der Text, dem die Person zugestimmt hat. */
  get eigenerWortlaut(): string | null {
    const s = this.stand;
    if (!s) return null;
    return s.wortlaut === s.aktueller_wortlaut.kennung ? s.aktueller_wortlaut.text : (s.wortlaut_text ?? null);
  }

  /** Stand-Datum des Wortlauts, dem die Person zugestimmt hat (Kennung ggf. mit Suffix). */
  get wortlautVom(): string | null {
    return wortlautDatum(this.stand?.wortlaut);
  }

  /**
   * Eingewilligt zu einem frueheren Wortlaut und nicht widerrufen: Das Backend meldet
   * dann nicht eingewilligt (nur GELTENDE_WORTLAUTE zaehlen, seit 2026-11-13), die
   * Einwilligung bleibt aber widerrufbar.
   */
  get fruehereEinwilligung(): boolean {
    const s = this.stand;
    return !!s && !s.eingewilligt && !!s.wortlaut && !s.widerrufen_am;
  }

  /** Die Seite fragt die Nutzungsbedingungen mit (sie fehlen in der App). */
  get nbNoetig(): boolean {
    return nutzungsbedingungenFehlen(this.stand);
  }

  /** Die Seite „Nutzungsbedingungen und Einwilligung“: die zwei Kästen, ohne „Angemeldet als“. */
  get nbFrage(): boolean {
    return this.nbNoetig && (this.zustand === 'frage' || this.zustand === 'sendet');
  }

  /**
   * Die App hat hierher umgeleitet (returnUrl, etwa nach dem Teamlink) und fragt die
   * Nutzungsbedingungen zum ersten Mal (nicht bei neuem Stand): Danach geht es gleich weiter (UX-Check 28.11.).
   */
  get letzterSchritt(): boolean {
    return this.nbNoetig && !this.stand?.nutzungsbedingungen?.zugestimmt_am && !!this.sicheresZiel();
  }

  /**
   * Erster Besuch nach dem Anmelden: Die Nutzungsbedingungen werden zum ersten Mal gefragt
   * (nicht bei neuem Stand). Solange der Stand lädt, gilt das auch.
   */
  get ersterBesuch(): boolean {
    return !this.stand || (this.nbNoetig && !this.stand.nutzungsbedingungen?.zugestimmt_am);
  }

  /**
   * Der Kasten „Spielgefühl hast du noch nicht gewählt“: nicht beim ersten Besuch, dort lenkt
   * er vom Pflichtschritt ab (Rangliste-Befund 10.12.2026); ab dem zweiten Besuch bleibt er.
   */
  get spielgefuehlKastenZeigen(): boolean {
    return this.spielgefuehlOffen() && !this.ersterBesuch;
  }

  /** Beim Einwilligen kam 400: Der Wortlaut hat sich seit dem Laden geaendert. */
  wortlautGeaendert = false;

  ngOnInit(): void {
    this.laden();
    // Der eigene Stand der Punkte-Einwilligung: Wer eingewilligt hat, sieht das Häkchen
    // zum Widerrufen immer, auch wenn diese Seite die erste im Besuch ist.
    this.punkteDienst.laden().subscribe();
    // Ebenso die Update-Mail: Wer Ja gesagt hat, sieht das Häkchen zum Abbestellen immer.
    this.updateMailDienst.laden().subscribe();
  }

  /**
   * Das Häkchen „Punkte und Meilensteine“. Seit Einwilligung im passenden Moment (#788,
   * Basisfunktion seit dem Schalter-Umbau 27.11.) steht es nicht neben der Frage nach der
   * Art.-9-Einwilligung, sondern nur in der Übersicht (Datenschutz-Einstellungen): keine
   * zweite Frage im selben Besuch. Wer schon eingewilligt hat, sieht es immer, um zu widerrufen.
   */
  get punkteHaekchenZeigen(): boolean {
    return this.punkteEingewilligt || this.zustand === 'eingewilligt' || this.zustand === 'widerruft';
  }

  /**
   * Das Häkchen „Neuigkeiten per Mail“ wie das der Punkte: nur in der Übersicht
   * (Datenschutz-Einstellungen), nicht neben der ersten Frage nach Nutzungsbedingungen und
   * Art.-9-Einwilligung, damit es nicht wie ein Teil davon aussieht. Mit gespeichertem Ja immer.
   */
  get updateMailZeigen(): boolean {
    return this.updateMailEingewilligt || this.zustand === 'eingewilligt' || this.zustand === 'widerruft';
  }

  /**
   * Zurueck im Tab: den Stand neu holen, damit eine Einwilligung oder ein Widerruf aus
   * einem anderen Tab hier ankommt (Review zu #670). Nicht mitten im Senden und nicht,
   * wenn das Haekchen schon gesetzt ist.
   */
  @HostListener('document:visibilitychange')
  beiSichtbarkeit(): void {
    if (document.visibilityState !== 'visible') return;
    if (this.zustand === 'eingewilligt' || (this.zustand === 'frage' && !this.angehakt && !this.nbAngehakt)) {
      this.laden();
    }
  }

  private laden(): void {
    this.zustand = 'laedt';
    this.einwilligung.stand().subscribe({
      next: (stand) => {
        this.stand = stand;
        this.angehakt = false;
        this.nbAngehakt = false;
        this.nbFehler = false;
        this.zustand = beitragenFrei(stand) ? 'eingewilligt' : 'frage';
        // Gehört zum Beitreten und kommt immer, verbraucht aber den Besuch (#788).
        if (this.zustand === 'frage') this.budget.gezeigt('art9');
      },
      error: () => (this.zustand = 'fehler'),
    });
  }

  /** Absenden des Formulars: mit Nutzungsbedingungen „Weiter“, sonst „Einwilligen und weiter“. */
  absenden(): void {
    if (this.nbNoetig) {
      this.weiterMitNutzungsbedingungen();
    } else {
      this.einwilligen();
    }
  }

  /** Das Häkchen der Nutzungsbedingungen wurde gesetzt oder entfernt. */
  nbGeaendert(): void {
    if (this.nbAngehakt) this.nbFehler = false;
  }

  /**
   * „Weiter“ auf der gemeinsamen Seite: erst die Nutzungsbedingungen, dann, wenn angehakt,
   * die Einwilligung. Ohne das Häkchen der Nutzungsbedingungen eine Fehlermeldung daran,
   * und der Fokus geht auf das Häkchen (WCAG 3.3.1). Ohne Häkchen der Einwilligung merkt
   * sich das Konto „ohne Einwilligung weiter“ wie bisher (B2).
   */
  private weiterMitNutzungsbedingungen(): void {
    const stand = this.stand;
    if (!stand?.nutzungsbedingungen || this.zustand === 'sendet') {
      return;
    }
    if (!this.nbAngehakt) {
      this.nbFehler = true;
      this.nbHaekchen?.focus();
      return;
    }
    const schonEingewilligt = stand.eingewilligt;
    const einwilligen = !schonEingewilligt && this.angehakt;
    this.zustand = 'sendet';
    this.einwilligung
      .nutzungsbedingungenZustimmen(stand.nutzungsbedingungen.aktueller_stand.kennung, schonEingewilligt)
      .subscribe({
        next: () => {
          if (einwilligen) {
            this.einwilligen(true);
          } else if (schonEingewilligt) {
            this.weiter();
          } else {
            this.ohneEinwilligung();
          }
        },
        error: (fehler) => {
          if (fehler?.status === 400) {
            // Der gezeigte Stand gilt nicht mehr (etwa ein Tab von gestern): neu laden.
            this.wortlautGeaendert = true;
            this.laden();
            return;
          }
          this.zustand = 'fehler';
        },
      });
  }

  einwilligen(nachNutzungsbedingungen = false): void {
    if (!this.stand || !this.angehakt || (this.zustand === 'sendet' && !nachNutzungsbedingungen)) {
      return;
    }
    this.zustand = 'sendet';
    // Noch nie eingewilligt (auch nicht zu einem früheren Wortlaut oder vor einem Widerruf)
    // und noch nie ohne Einwilligung weitergegangen: Das Konto kennt die App noch nicht.
    const erstmals = !this.stand.wortlaut && !this.stand.ohne_wortlaut;
    this.einwilligung.einwilligen(this.stand.aktueller_wortlaut.kennung).subscribe({
      next: () => this.weiter(false, erstmals && this.nachUndNach()),
      error: (fehler) => {
        if (fehler?.status === 400) {
          // Der gezeigte Wortlaut gilt nicht mehr (etwa ein Tab von gestern): den aktuellen
          // selbst laden und darueber sagen, dass er neu zu lesen ist.
          this.wortlautGeaendert = true;
          this.laden();
          return;
        }
        this.zustand = 'fehler';
      },
    });
  }

  /**
   * Ohne Einwilligung weiter: lesen und suchen geht, beitragen und bewerten nicht. Kam
   * die Anmeldung aus der Hilfe (HILFE_PARAM), öffnet sie sich danach nicht wieder: Sie
   * böte nur Selbst beitragen an, und das geht ohne Einwilligung nicht. Die App merkt
   * sich die Entscheidung und fuehrt nicht bei jedem Start wieder her (B2).
   */
  ohneEinwilligung(): void {
    if (this.stand) {
      // Am Konto (B2); scheitert es, fragt die App beim naechsten Start eben noch einmal.
      this.einwilligung.ohneMerken(this.stand.aktueller_wortlaut.kennung).subscribe({ error: () => undefined });
    }
    // Probiermodus (Jura-Akte 09.12.2026, Bedingung 5): ohne Einwilligung wird nichts
    // veröffentlicht, die Probe im Tab geht sofort; die Seite selbst nennt sie nicht.
    this.probe.verwerfen();
    this.weiter(true);
  }

  widerrufenKlick(): void {
    const erlaubt = this.zustand === 'eingewilligt' || (this.zustand === 'frage' && this.fruehereEinwilligung);
    if (!erlaubt || this.rueckfrageOffen) {
      return;
    }
    // Ein Doppelklick oeffnete sonst zwei Rueckfragen.
    this.rueckfrageOffen = true;
    this.dialog
      .open(BestaetigungsDialogComponent, { data: WIDERRUF_FRAGE, autoFocus: 'dialog' })
      .afterClosed()
      .subscribe((ja) => {
        this.rueckfrageOffen = false;
        if (ja === true) this.widerrufen();
      });
  }

  /** Die Rueckfrage vor dem Widerruf ist offen. */
  private rueckfrageOffen = false;

  private widerrufen(): void {
    const erlaubt = this.zustand === 'eingewilligt' || (this.zustand === 'frage' && this.fruehereEinwilligung);
    if (!erlaubt) {
      return;
    }
    // Aus der Frage heraus bleibt die Frage stehen (gesperrt), statt kurz den Block fuer
    // Eingewilligte zu zeigen.
    this.zustand = this.zustand === 'frage' ? 'sendet' : 'widerruft';
    this.einwilligung.widerrufen().subscribe({
      // Der Widerruf gilt sofort; die Wahl der Texte kommt danach und darf abgebrochen werden
      next: () => {
        this.laden();
        this.widerrufbar?.neuLaden();
        this.router.navigate(['/einwilligung/texte'], { queryParams: { anlass: 'widerruf' } });
      },
      error: () => (this.zustand = 'fehler'),
    });
  }

  nochmal(): void {
    this.laden();
  }

  /**
   * Zurueck, woher die Person kam; nur Pfade innerhalb der App. Mit `begruessen` (erste
   * Einwilligung, Schalter nach_und_nach) begrüßt die Startseite, wenn sie das Ziel ist; bei
   * einem anderen Ziel (Teamlink, Seite zum Mitmachen) entfällt die Begrüßung.
   */
  private weiter(ohneHilfe = false, begruessen = false): void {
    let url = this.sicheresZiel() ?? ROUTES.SEARCH;
    if (begruessen && (url === '/' || url === ROUTES.SEARCH)) {
      this.begruessung.anstehend.set(true);
    }
    const baum = this.router.parseUrl(url);
    if (ohneHilfe && HILFE_PARAM in baum.queryParams) {
      const { [HILFE_PARAM]: _weg, ...rest } = baum.queryParams;
      baum.queryParams = rest;
      url = this.router.serializeUrl(baum);
    }
    this.router.navigateByUrl(url);
  }

  /** Das Ziel aus returnUrl, nur ein Pfad innerhalb der App und nicht diese Seite selbst. */
  private sicheresZiel(): string | null {
    const ziel = this.route.snapshot.queryParamMap.get('returnUrl');
    return ziel && ziel.startsWith('/') && !ziel.startsWith('//') && !ziel.startsWith(EINWILLIGUNG_PFAD) ? ziel : null;
  }
}
