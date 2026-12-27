import { Component, OnDestroy, ViewChild, computed, inject, signal } from '@angular/core';
import { istRedaktion } from '../../../auth/redaktion.guard';
import { FunktionenService } from '../../../services/funktionen.service';
import { UEBUNG_EINREICHEN_SCHALTER } from '../../../services/uebung-einreichen.service';
import { DOCUMENT } from '@angular/common';
import { toSignal } from '@angular/core/rxjs-interop';
import { Router } from '@angular/router';
import { MatIconModule } from '@angular/material/icon';
import { MatMenu, MatMenuModule } from '@angular/material/menu';
import { MatBottomSheet, MatBottomSheetRef } from '@angular/material/bottom-sheet';
import { MatDialog } from '@angular/material/dialog';
import { MatSnackBar } from '@angular/material/snack-bar';

import { AuthService } from '../../../auth/auth.service';
import { EINWILLIGUNG_PFAD } from '../../../services/art9-einwilligung.service';
import { profilbildDialogOeffnen } from '../../profilbild/profilbild-dialog.component';
import { DATENSCHUTZ_EINSTELLUNGEN } from '../../fangkorb-texte';
import { kontoAngaben, kontoVerwaltenUrl } from '../../../auth/konto-angaben';
import { KontoZeileComponent } from '../konto-zeile/konto-zeile.component';
import { HaeppchenGeraet } from '../../../haeppchen/haeppchen-geraet';
import { NavigationService } from '../../../services/navigation.service';
import { FARBSCHEMA_WAHLEN, FarbschemaService } from '../../../services/farbschema.service';
import { FortschrittStandService } from '../../../fortschritt/fortschritt-navigation';
import {
  HILFE_RUNDGAENGE,
  hilfeOeffnen,
} from '../../../help-dialog/help-dialog.component';
import { feedbackDialogOeffnen } from '../../feedback/feedback-dialog.component';
import { KontoBlattComponent } from './konto-blatt.component';
import { OffeneMeldungenZahlComponent } from '../offene-meldungen-zahl/offene-meldungen-zahl.component';
import { UmfrageService } from '../../umfrage/umfrage.service';
import { UsageTrackingService } from '../../../services/usage-tracking.service';
import { ROUTES } from '../../constants/app.constants';
import {
  buildKennung,
  buildWerteAusSeite,
} from '../../../footer/footer.component';
// Default-Import: Der Karma-Builder (webpack) lehnt benannte Importe aus JSON ab.
import paket from '../../../../../package.json';

/** Die Merker "schon gesehen/weggeklickt" im Browser; Einstellungen (Farbschema, Profilbild, Entwürfe) bleiben. */
const GESEHEN_MERKER =
  /^gutgesagt-.*(gesehen|weggeklickt|ausgeblendet|angeboten|letzter-besuch|wegmarken)/;

export function gesehenMerkerLoeschen(speicher: Storage | undefined): void {
  if (!speicher) {
    return;
  }
  const schluessel: string[] = [];
  for (let i = 0; i < speicher.length; i++) {
    const name = speicher.key(i);
    if (name && GESEHEN_MERKER.test(name)) {
      schluessel.push(name);
    }
  }
  schluessel.forEach((name) => speicher.removeItem(name));
}

/**
 * Das eine Profilbild-Menü, Desktop und mobil (Navigation v1.9.0, 20.12.2026): oben, mit welchem
 * Konto man angemeldet ist, darunter „Level N · P Punkte“ (führt zu Fortschritt), der Abschnitt
 * „Gut gesagt“ (Hilfe, Rundgänge, Feedback, Admin), „Erscheinungsbild“ (Automatisch, Tag, Nacht), der
 * Abschnitt „Dein Konto“ und grau Version und Kennung. „Mehr“ gibt es nicht mehr.
 *
 * Am Handy (untere Leiste) öffnet `blattUmschalten()` stattdessen das kurze Blatt (konto-blatt.component.ts).
 *
 * Der Auslöser sitzt beim Aufrufer: `<app-konto-menue #konto>` und
 * `[matMenuTriggerFor]="konto.menue"`.
 */
@Component({
  selector: 'app-konto-menue',
  standalone: true,
  imports: [
    MatIconModule,
    MatMenuModule,
    KontoZeileComponent,
    OffeneMeldungenZahlComponent,
  ],
  template: `
    <mat-menu
      #menue="matMenu"
      xPosition="before"
      yPosition="below"
      class="konto-menue"
      [aria-describedby]="angaben() ? kopfId : ''"
    >
      <!-- Wer angemeldet ist: Text, kein Eintrag; ein Klick darauf schließt das Menü nicht. Pfeiltasten
           springen nur zwischen Einträgen, deshalb beschreibt der Kopf das Menü (aria-describedby). -->
      @if (angaben(); as a) {
        <div
          class="konto-kopf"
          role="none"
          [id]="kopfId"
          data-testid="konto-kopf"
          (click)="$event.stopPropagation()"
        >
          <app-konto-zeile [angaben]="a" [mitKennung]="false"></app-konto-zeile>
        </div>
      }
      <a
        mat-menu-item
        class="profilmenue-eintrag level-zeile"
        data-testid="level-zeile"
        [class.level-neu]="meilensteinNeu()"
        [href]="fortschrittPfad"
        (click)="gehe($event, fortschrittPfad)"
      >
        <span>{{ levelText() }}</span>
        <mat-icon class="level-pfeil" aria-hidden="true"
          >chevron_right</mat-icon
        >
      </a>

      <div
        class="abschnitt"
        role="presentation"
        data-testid="abschnitt-gutgesagt"
      >
        Gut gesagt
      </div>
      <button
        mat-menu-item
        type="button"
        class="profilmenue-eintrag"
        (click)="hilfe()"
      >
        <span>Hilfe</span>
      </button>
      <button
        mat-menu-item
        type="button"
        class="profilmenue-eintrag"
        (click)="rundgaenge()"
      >
        <span>Rundgänge</span>
      </button>
      <button
        mat-menu-item
        type="button"
        class="profilmenue-eintrag"
        (click)="feedback()"
      >
        <span>Feedback</span>
      </button>
      @if (umfrageLink(); as link) {
        <a
          mat-menu-item
          class="profilmenue-eintrag"
          data-testid="umfrage-eintrag"
          [href]="link"
          target="_blank"
          rel="noopener noreferrer"
          (click)="umfrageGeklickt()"
        >
          <span class="umfrage-wort"
            >Deine Meinung<span class="umfrage-dauer">2 Min.</span
            ><span class="cdk-visually-hidden">
              (öffnet in neuem Tab)</span
            ></span
          >
        </a>
      }
      <a
        mat-menu-item
        class="profilmenue-eintrag"
        data-testid="ueber-eintrag"
        href="/about"
        (click)="gehe($event, '/about')"
      >
        <span>Über Gut gesagt</span>
      </a>
      @if (redaktion()) {
        <a
          mat-menu-item
          class="profilmenue-eintrag"
          data-testid="redaktion-eintrag"
          href="/redaktion"
          (click)="gehe($event, '/redaktion')"
        >
          <span>Redaktion</span>
        </a>
      }
      @if (admin()) {
        <a
          mat-menu-item
          class="profilmenue-eintrag"
          data-testid="admin-eintrag"
          href="/admin/dashboard"
          (click)="gehe($event, '/admin/dashboard')"
        >
          <span
            >Admin<app-offene-meldungen-zahl></app-offene-meldungen-zahl
          ></span>
        </a>
        <button
          mat-menu-item
          type="button"
          class="profilmenue-eintrag"
          data-testid="wie-neu-eintrag"
          (click)="wieNeuAnsehen()"
        >
          <span>Mein Konto wie neu ansehen</span>
        </button>
      }

      <div class="abschnitt" role="presentation">Erscheinungsbild</div>
      @for (w of farbwahlen; track w.wert) {
        <button
          mat-menu-item
          type="button"
          role="menuitemradio"
          class="profilmenue-eintrag"
          data-testid="farbschema-eintrag"
          [attr.aria-checked]="farbschema.wahl() === w.wert"
          (click)="farbschema.waehlen(w.wert)"
        >
          <span>{{ w.name }}</span>
          @if (farbschema.wahl() === w.wert) {
            <mat-icon class="level-pfeil" aria-hidden="true">check</mat-icon>
          }
        </button>
      }

      <div class="abschnitt" role="presentation" data-testid="abschnitt-konto">
        Dein Konto
      </div>
      @if (verwaltenUrl(); as url) {
        <a
          mat-menu-item
          class="profilmenue-eintrag"
          data-testid="konto-verwalten-eintrag"
          [href]="url"
          target="_blank"
          rel="noopener"
        >
          <span
            >Konto verwalten<mat-icon class="neues-fenster" aria-hidden="true"
              >open_in_new</mat-icon
            ><span class="cdk-visually-hidden">
              (öffnet ein neues Fenster)</span
            ></span
          >
        </a>
      }
      <button
        mat-menu-item
        type="button"
        class="profilmenue-eintrag"
        (click)="profilbild()"
      >
        <span>Profilbild wählen</span>
      </button>
      <button
        mat-menu-item
        type="button"
        class="profilmenue-eintrag"
        (click)="einwilligung()"
      >
        <span>{{ datenschutzEinstellungen }}</span>
      </button>
      <!-- „Konto löschen“ steht nicht mehr im Menü (20.12.2026): Es bleibt auf den Datenschutz-Einstellungen (/einwilligung#konto-loeschen) -->
      <button
        mat-menu-item
        type="button"
        class="profilmenue-eintrag abmelden"
        (click)="abmelden()"
      >
        <span>Abmelden</span>
      </button>
      <!-- Die Version steht nur noch hier, grau und klein (nicht mehr in der Fußzeile) -->
      <div
        class="version"
        role="presentation"
        data-testid="menue-version"
        (click)="$event.stopPropagation()"
      >
        Version {{ version }}
        @if (angaben(); as a) {
          <span [title]="'Deine Kennung: ' + a.kennung" data-testid="menue-kennung"> · Kennung {{ a.kennungKurz }}</span>
        }
      </div>
    </mat-menu>
  `,
  styles: [
    `
      :host {
        display: contents;
      }
      .konto-kopf {
        max-width: 280px;
        padding: 12px 16px 10px;
        border-bottom: 1px solid var(--feldrand);
        margin-bottom: 4px;
        cursor: default;
      }
      .level-zeile {
        font-weight: 600;
        color: var(--akzent-schrift);
      }
      .level-neu {
        font-weight: 700;
        background: var(--primaer-tint);
      }
      .level-pfeil {
        order: 2;
        margin: 0 0 0 auto;
      }
      .abschnitt {
        padding: 12px 16px 2px;
        font-size: var(--schrift-meta, 13px);
        font-weight: 700;
        color: var(--akzent-schrift);
        cursor: default;
      }
      .abmelden {
        margin-top: 8px;
        border-top: 1px solid var(--linie);
      }
      .version {
        padding: 8px 16px 6px;
        font-size: var(--schrift-meta, 13px);
        color: var(--text-leise);
        cursor: default;
      }
      .umfrage-wort {
        display: flex;
        align-items: baseline;
        justify-content: space-between;
        gap: 16px;
      }
      .umfrage-dauer {
        font-size: var(--schrift-meta, 13px);
        color: var(--text-leise);
      }
      .neues-fenster {
        width: 16px;
        height: 16px;
        font-size: 16px;
        margin: 0 0 0 6px;
        vertical-align: middle;
      }
    `,
  ],
})
export class KontoMenueComponent implements OnDestroy {
  @ViewChild('menue', { static: true }) menue!: MatMenu;
  /** Ob das Blatt am Handy offen ist (blattUmschalten). */
  readonly blattOffen = signal(false);
  private blatt: MatBottomSheetRef<KontoBlattComponent> | null = null;

  readonly datenschutzEinstellungen = DATENSCHUTZ_EINSTELLUNGEN;
  readonly kopfId = 'konto-kopf';
  readonly fortschrittPfad = ROUTES.FORTSCHRITT;
  private readonly dialog = inject(MatDialog);
  private readonly blaetter = inject(MatBottomSheet);
  private readonly router = inject(Router);
  private readonly auth = inject(AuthService);
  private readonly seite = inject(DOCUMENT);
  private readonly navigation = inject(NavigationService);
  private readonly fortschritt = inject(FortschrittStandService);
  private readonly usage = inject(UsageTrackingService);
  private readonly snackBar = inject(MatSnackBar);
  private readonly haeppchen = inject(HaeppchenGeraet);
  readonly farbschema = inject(FarbschemaService);
  readonly farbwahlen = FARBSCHEMA_WAHLEN;
  private readonly userInfo = toSignal(this.auth.userInfo$, {
    initialValue: null,
  });
  private readonly level = toSignal(this.fortschritt.level$, {
    initialValue: null,
  });
  private readonly punkte = toSignal(this.fortschritt.punkte$, {
    initialValue: null,
  });
  private readonly umfrage = inject(UmfrageService);
  /** „Deine Meinung“: nur mit Link in der Konfiguration. */
  readonly umfrageLink = this.umfrage.link;
  /** Ein Meilenstein, den die Person noch nicht gesehen hat: Die Level-Zeile ist hervorgehoben. */
  readonly meilensteinNeu = toSignal(this.fortschritt.neuerMeilenstein$, {
    initialValue: false,
  });
  readonly angaben = computed(() => kontoAngaben(this.userInfo()));
  readonly verwaltenUrl = computed(() =>
    kontoVerwaltenUrl(this.seite, this.angaben()),
  );
  readonly admin = computed(() => !!this.userInfo()?.isAdmin);
  private readonly einreichenAn = inject(FunktionenService).an(UEBUNG_EINREICHEN_SCHALTER);
  /** Die Seite „Redaktion“: Rolle oder Admin, solange Übungen eingereicht werden. */
  readonly redaktion = computed(() => this.einreichenAn() && istRedaktion(this.userInfo()));
  /** „Level 4 · 163 Punkte“; ohne Level oder Punkte (Spielgefühl aus) schlicht „Fortschritt“. */
  readonly levelText = computed(() => {
    const level = this.level();
    const punkte = this.punkte();
    if (level && punkte !== null) {
      return `Level ${level.level} · ${punkte} ${punkte === 1 ? 'Punkt' : 'Punkte'}`;
    }
    return 'Fortschritt';
  });
  readonly version = (() => {
    const werte = buildWerteAusSeite(this.seite);
    return buildKennung(paket.version, werte.gitSha, werte.appVersion);
  })();

  /** Am Handy: das kurze Blatt über der Leiste auf; noch ein Tipp aufs Profilbild schließt es. */
  blattUmschalten(): void {
    if (this.blatt) {
      this.blatt.dismiss();
      return;
    }
    const blatt = this.blaetter.open(KontoBlattComponent, {
      data: this,
      ariaLabel: 'Profilmenü',
      panelClass: 'konto-blatt-flaeche',
      backdropClass: 'konto-blatt-schleier',
    });
    this.blatt = blatt;
    this.blattOffen.set(true);
    blatt.afterDismissed().subscribe(() => {
      this.blatt = null;
      this.blattOffen.set(false);
    });
  }

  ngOnDestroy(): void {
    this.blatt?.dismiss();
  }

  /** Normaler Klick über den NavigationService (offene Sätze speichern); mit Strg usw. wie ein Link. */
  gehe(event: MouseEvent, pfad: string): void {
    if (
      event.button !== 0 ||
      event.ctrlKey ||
      event.metaKey ||
      event.shiftKey ||
      event.altKey
    ) {
      return;
    }
    event.preventDefault();
    void this.navigation.navigiereZu(pfad);
  }

  /**
   * Nur Admins: vergisst, was dem eigenen Konto schon gezeigt wurde, auf dem Server
   * (gesehene Nutzung) und in diesem Browser (die "gesehen"-Merker), und lädt neu.
   * Beiträge, Punkte, Teams und Einwilligung bleiben. Scheitert der Server, bleibt der
   * Browser unverändert, damit beide Seiten nicht auseinanderlaufen.
   */
  wieNeuAnsehen(): void {
    this.usage.gesehenZuruecksetzen().subscribe({
      next: () => {
        gesehenMerkerLoeschen(this.seite.defaultView?.localStorage);
        gesehenMerkerLoeschen(this.seite.defaultView?.sessionStorage);
        // Der Punkt an „Üben“ liest, was diese Woche geübt ist: das mit zurücksetzen (Spickzettel bleibt)
        this.haeppchen.erledigtVergessen();
        this.seite.defaultView?.location.assign('/');
      },
      error: () =>
        this.snackBar.open(
          'Hat nicht geklappt. Bitte versuche es noch einmal.',
          'OK',
          { duration: 5000 },
        ),
    });
  }

  hilfe(): void {
    hilfeOeffnen(this.dialog);
  }

  rundgaenge(): void {
    hilfeOeffnen(this.dialog, HILFE_RUNDGAENGE);
  }

  feedback(): void {
    feedbackDialogOeffnen(this.dialog);
  }

  umfrageGeklickt(): void {
    this.umfrage.weggeklickt();
  }

  profilbild(): void {
    profilbildDialogOeffnen(this.dialog);
  }

  einwilligung(): void {
    this.router.navigate([EINWILLIGUNG_PFAD]);
  }

  abmelden(): void {
    this.auth.logout();
  }
}
