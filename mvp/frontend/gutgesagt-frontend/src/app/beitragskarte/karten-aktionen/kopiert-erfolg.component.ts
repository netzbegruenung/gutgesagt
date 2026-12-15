import {
  AfterViewChecked,
  ChangeDetectionStrategy,
  ChangeDetectorRef,
  Component,
  ElementRef,
  EventEmitter,
  HostListener,
  Input,
  OnChanges,
  OnDestroy,
  Output,
  SimpleChanges,
  ViewChild,
  inject,
} from '@angular/core';
import { CommonModule } from '@angular/common';
import { Router, RouterLink } from '@angular/router';
import { MatButtonModule } from '@angular/material/button';
import { MatIconModule } from '@angular/material/icon';

import { KOPIERT_KURZ } from './kopiert-erfolg';
import {
  GEPOSTET_EINLADUNG,
  GEPOSTET_EINLADUNG_LINK,
  GEPOSTET_FRAGE,
  GEPOSTET_GEMELDET,
  GEPOSTET_NOCH_EINE,
  GEPOSTET_NOCH_EINE_LINK,
  JA_GEPOSTET,
} from './gepostet-texte';
import { KONTO_WEG } from '../../shared/einladung/einladung-weg';
import { ERSTER_SPRUCH } from '../../einladung/erster-spruch';
import { FeierKeimComponent } from '../../shared/feier/feier-keim.component';

/**
 * So lange nach dem Kopieren gilt das Zurückkommen erst als Rückkehr: Wer kurz nach dem
 * Kopieren in einen anderen Tab schaut und gleich zurückkommt, sieht kein Flackern. Gemessen
 * wird ab dem Kopieren, nicht die Dauer der Abwesenheit.
 */
export const RUECKKEHR_AB_MS = 3000;
/** So lange nach dem Kopieren holt die nachgereichte Frage „Gepostet?“ den Kasten noch ins Bild. */
export const FRAGE_INS_BILD_MS = 3000;

/** So lange leuchtet „Ja, gepostet“ bei der Rückkehr auf (die Animation dauert 1,6 s). */
export const RUECKKEHR_LEUCHTEN_MS = 2000;

/**
 * Wo die Frage „Gepostet?“ im Kasten steht: ``aus`` ohne Frage, ``frage`` mit Knopf,
 * ``sendet`` nach dem Tippen bis zur Antwort, ``gemeldet`` mit Dank.
 */
export type GepostetStand = 'aus' | 'frage' | 'sendet' | 'gemeldet';

/**
 * Der Erfolgstext unter der Aktionsleiste nach dem Kopieren (#785). Die Region steht in
 * jeder vollen Karte da (role="status"), auch mit Schalter aus, weil dann die Frage
 * „Gepostet?“ den Kasten braucht; so sagen Screenreader den Text an, sobald er erscheint;
 * er blockiert nichts und bleibt ohne Frist stehen, bis die Person ihn schliesst, damit
 * der Link nicht unter der Hand verschwindet.
 *
 * Hier steht auch „Ja, gepostet“ (#643, #799), statt als Snackbar für 8 s: Wer in die
 * andere App wechselt, postet und zurückkommt, findet den Knopf noch. Nach dem Tippen
 * bleibt der Knopf bis zur Antwort als ``aria-disabled`` stehen; danach steht an seiner Stelle
 * „✓ Gepostet“ als einfacher Text (Sebastian 15.12.2026: kein toter Knopf). Lag der Fokus auf
 * dem Knopf, geht er auf diesen Text, damit er nicht auf den Seitenanfang fällt (WCAG 2.4.3);
 * der Dank kommt in einer eigenen Status-Zeile und wird angesagt.
 *
 * Inhalt (Maintainer 14.12.2026, Befund M5 der Persona-Runde): nur „Kopiert.“ und die Frage
 * „Gepostet?“ mit dem Knopf, ein Ziel. Nutzung, Tonlagen-Hinweis, Danke-Knopf (steht jetzt
 * unter der Aktionsleiste) und „Antwort suchen“ nach dem Melden fallen weg. Ohne Konto steht
 * nach dem Dank seit 14.12.2026 wieder ein nächster Schritt (Sebastian: „⭐ Sackgasse +
 * Wirkung“): „Noch eine Aussage? Antwort finden“, darunter leiser der Weg ins Konto. Mit Konto
 * bleibt es beim Dank: Dort führen Startseite und Navigation weiter.
 *
 * Rückkehr-Moment (Entscheidung 25.11.): Wird die Seite frühestens 3 s nach dem Kopieren
 * wieder sichtbar oder bekommt den Fokus zurück und steht die Frage noch offen, leuchtet
 * der Knopf einmal kurz auf; einmal je Kopieren, ohne Speicher und ohne Popup. Mit
 * „Bewegung reduzieren“ leuchtet nichts, die Frage bleibt dieselbe.
 */
@Component({
  selector: 'app-kopiert-erfolg',
  standalone: true,
  imports: [CommonModule, RouterLink, MatButtonModule, MatIconModule, FeierKeimComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div #rahmen class="kopiert-erfolg-rahmen" [class.sichtbar]="sichtbar" [class.gemeldet]="gepostet === 'gemeldet'">
      <div class="kopiert-erfolg-inhalt">
        <div class="kopiert-erfolg-region" role="status" aria-atomic="false">
          <!-- Nur „Kopiert.“ und „Gepostet?“ (Maintainer 14.12.2026, Befund M5): ein Ziel im Kasten -->
          <div class="kopiert-erfolg" [class.mit-kick]="kick" *ngIf="sichtbar">
            <!-- Kick im ersten Kopiert-Kasten des Besuchs: der Keim des Feier-Moments, ohne Text (14.12.2026) -->
            <app-feier-keim *ngIf="kick" class="erfolg-keim" data-testid="kopiert-kick"></app-feier-keim>
            <p class="erfolg-satz">{{ kopiert }}</p>
            <p class="erfolg-gepostet-frage" *ngIf="gepostet === 'frage' || gepostet === 'sendet'">{{ frage }}</p>
          </div>
        </div>
        <!-- Ausserhalb der Status-Region: der Knopf soll beim Erscheinen nicht mit angesagt werden -->
        <div class="erfolg-aktionen" *ngIf="sichtbar && gepostet !== 'aus'">
          <button #jaKnopf *ngIf="gepostet !== 'gemeldet'; else fertig" mat-flat-button type="button" class="ja-gepostet"
                  [attr.aria-disabled]="gepostet === 'frage' ? null : 'true'"
                  [class.ja-gepostet--rueckkehr]="leuchtet"
                  (click)="gepostetTippen()">
            <span>{{ jaGepostetWort }}</span>
          </button>
          <ng-template #fertig>
            <p #fertigText class="gepostet-fertig" tabindex="-1" data-testid="gepostet-fertig">
              <mat-icon aria-hidden="true">check</mat-icon><span>{{ gemeldet }}</span>
            </p>
          </ng-template>
        </div>
        <!-- Dank, oder nach einem Fehler der Hinweis, es noch einmal zu versuchen -->
        <p class="erfolg-gepostet-dank" *ngIf="sichtbar" role="status">{{ dankZeile }}</p>
        <!-- Ohne Konto nach dem Dank: erst „Noch eine?“, darunter leiser der Weg ins Konto
             (Sebastian 14.12.2026, „Sackgasse“; ersetzt Rundgang 2, V13) -->
        <ng-container *ngIf="sichtbar && gepostet === 'gemeldet' && ohneKonto">
          <p class="erfolg-weiter" data-testid="gepostet-noch-eine">
            {{ nochEine }}&ngsp;<a class="erfolg-weiter-link" [routerLink]="nochEineZiel"
               [fragment]="nochEineFragment">{{ nochEineLink }}</a>
          </p>
          <p class="erfolg-weiter erfolg-weiter--leise" data-testid="gepostet-einladung">
            {{ einladung }}&ngsp;<a class="erfolg-weiter-link erfolg-weiter-link--leise" [routerLink]="einladungWeg.pfad"
               [fragment]="einladungWeg.abschnitt" [queryParams]="{ returnUrl: hierUrl }">{{ einladungLink }}</a>
          </p>
        </ng-container>
      </div>
      <!-- Ausserhalb der Status-Region: Der Knopf soll nicht mit angesagt werden -->
      <button #schliessenKnopf *ngIf="sichtbar" mat-icon-button type="button" class="erfolg-schliessen" aria-label="Hinweis schließen"
              (click)="schliessen.emit()">
        <mat-icon aria-hidden="true">close</mat-icon>
      </button>
    </div>
  `,
  styles: [
    `
      :host {
        display: block;
      }
      .kopiert-erfolg-rahmen.sichtbar {
        display: flex;
        align-items: flex-start;
        gap: var(--spacing-sm);
        margin: 0 var(--spacing-md) var(--spacing-md);
        padding: var(--spacing-sm) var(--spacing-xs) var(--spacing-sm) var(--spacing-md);
        background: var(--primaer-tint);
        border-left: 4px solid var(--primaer-text);
        border-radius: var(--border-radius-small);
        color: var(--text);
      }
      /* Gemeldet: Der Dank faellt auf, ohne ein Wort mehr (Maintainer 15.12.2026) */
      .kopiert-erfolg-rahmen.sichtbar.gemeldet {
        background: var(--dank-grund);
        border-left-color: var(--akzent-tanne);
        border-radius: 12px;
      }
      .gemeldet .erfolg-weiter--leise {
        color: var(--kopf-leise);
      }
      .kopiert-erfolg-inhalt {
        flex: 1;
        min-width: 0;
      }
      .kopiert-erfolg-region {
        padding-top: var(--spacing-xs);
      }
      .kopiert-erfolg p {
        margin: 0;
        font-size: var(--schrift-text);
        line-height: 1.45;
        overflow-wrap: anywhere;
      }
      .erfolg-satz {
        font-weight: 600;
      }
      .kopiert-erfolg.mit-kick {
        display: grid;
        grid-template-columns: auto 1fr;
        column-gap: var(--spacing-sm);
        align-items: center;
      }
      .kopiert-erfolg.mit-kick > p {
        grid-column: 2;
      }
      .erfolg-keim {
        grid-row: 1 / span 2;
        width: 48px;
      }
      .erfolg-keim ::ng-deep svg {
        width: 48px;
        height: 38px;
      }
      .erfolg-gepostet-frage {
        margin-top: var(--spacing-sm) !important;
      }
      .erfolg-aktionen {
        display: flex;
        flex-wrap: wrap;
        align-items: center;
        gap: var(--spacing-sm);
        margin-top: var(--spacing-sm);
      }
      /* Am Handy untereinander, jede Aktion in voller Breite */
      @media (max-width: 599.98px) {
        .erfolg-aktionen {
          flex-direction: column;
          align-items: stretch;
        }
        .erfolg-aktionen .ja-gepostet {
          width: 100%;
        }
      }
      /* Voller Knopf in der Markenfarbe wie „Kopieren“, auch im Dunkelmodus nicht aufgehellt */
      .ja-gepostet {
        min-height: 40px;
        background-color: var(--primaer);
        color: #fff;
      }
      /* Gemeldet: Text mit Haken, kein Rahmen und keine Fläche, damit er nicht wie ein Knopf wirkt */
      .gepostet-fertig {
        display: flex;
        align-self: flex-start;
        align-items: center;
        gap: var(--spacing-xs);
        margin: 0;
        font-size: var(--schrift-text);
        font-weight: 600;
        line-height: 1.45;
        color: var(--primaer-text);
      }
      .gepostet-fertig mat-icon {
        flex: none;
        width: 20px;
        height: 20px;
        font-size: 20px;
      }
      .gepostet-fertig:focus-visible {
        outline: 2px solid var(--akzent-tanne);
        outline-offset: 2px;
        border-radius: 4px;
      }
      .ja-gepostet[aria-disabled='true'] {
        cursor: default;
      }
      /* Rückkehr-Moment: einmal sanft aufleuchten, ohne den Knopf zu verschieben */
      .ja-gepostet--rueckkehr {
        animation: ja-gepostet-leuchten 1.6s ease-in-out 1;
      }
      @keyframes ja-gepostet-leuchten {
        0%,
        100% {
          box-shadow: 0 0 0 0 transparent;
        }
        40% {
          box-shadow: 0 0 0 6px var(--primaer-tint), 0 0 0 8px var(--primaer);
        }
      }
      @media (prefers-reduced-motion: reduce) {
        .ja-gepostet--rueckkehr {
          animation: none;
        }
      }
      .erfolg-gepostet-dank {
        margin: var(--spacing-xs) 0 0;
        font-size: var(--schrift-text);
        line-height: 1.45;
        overflow-wrap: anywhere;
      }
      .erfolg-weiter {
        margin: var(--spacing-xs) 0 0;
        font-size: var(--schrift-text);
        line-height: 1.45;
        overflow-wrap: anywhere;
      }
      /* Der Weg ins Konto tritt hinter „Noch eine?“ zurück: eine Stimme im Kasten (Bühne) */
      .erfolg-weiter--leise {
        color: var(--text-leise);
      }
      .erfolg-weiter-link {
        display: inline-flex;
        align-items: center;
        min-height: 44px;
        color: var(--primaer-text);
        text-decoration: underline;
        text-underline-offset: 2px;
        font-weight: 600;
      }
      .erfolg-weiter-link--leise {
        font-weight: 400;
      }
      .erfolg-gepostet-dank:empty {
        display: none;
      }
      .erfolg-schliessen {
        flex: none;
        width: 40px;
        height: 40px;
        padding: 0;
        display: flex;
        align-items: center;
        justify-content: center;
        color: var(--text-leise);
      }
    `,
  ],
})
export class KopiertErfolgComponent implements OnChanges, AfterViewChecked, OnDestroy {
  @Input() sichtbar = false;
  /** Die Frage „Gepostet?“; ``aus`` ohne (Schalter aus, nicht angeboten, schon gemeldet). */
  @Input() gepostet: GepostetStand = 'aus';
  /** Der Dank nach „Ja, gepostet“, sobald der Server geantwortet hat. */
  @Input() gepostetDank: string | null = null;
  /** Zählt die Kopiervorgänge der Karte; jeder neue startet den Rückkehr-Moment neu. */
  @Input() kopierLauf = 0;
  /** Ohne Konto (#799): nach „Ja, gepostet“ „Noch eine?“ und der Weg ins Konto. */
  @Input() ohneKonto = false;
  /** Erster Kopiert-Kasten des Besuchs: Neben „Kopiert.“ steht einmal der Keim (Kick, 14.12.2026). */
  @Input() kick = false;
  @Output() schliessen = new EventEmitter<void>();
  /** „Ja, gepostet“ getippt; melden und danken macht die Aktionsleiste. */
  @Output() jaGepostet = new EventEmitter<void>();

  readonly kopiert = KOPIERT_KURZ;
  readonly frage = GEPOSTET_FRAGE;
  readonly jaGepostetWort = JA_GEPOSTET;
  readonly gemeldet = GEPOSTET_GEMELDET;
  readonly nochEine = GEPOSTET_NOCH_EINE;
  readonly nochEineLink = GEPOSTET_NOCH_EINE_LINK;
  readonly nochEineZiel = ERSTER_SPRUCH.ziel;
  readonly nochEineFragment = ERSTER_SPRUCH.fragment;
  readonly einladung = GEPOSTET_EINLADUNG;
  readonly einladungLink = GEPOSTET_EINLADUNG_LINK;
  readonly einladungWeg = KONTO_WEG;

  /** Seit wann der laufende Kopiervorgang steht (Date.now()). */
  private kopiertUm = 0;
  /** Der Rückkehr-Moment kam für diesen Kopiervorgang schon. */
  private rueckkehrGezeigt = false;
  /** Der Knopf leuchtet gerade auf. */
  leuchtet = false;
  private leuchtenFrist: ReturnType<typeof setTimeout> | null = null;
  private readonly cdr = inject(ChangeDetectorRef);
  private readonly router = inject(Router);

  /** Nach der Anmeldung zurück zur Karte (wie „Noch kein Konto?“ in mit-konto). */
  get hierUrl(): string {
    return this.router.url.split('#')[0];
  }

  @HostListener('document:visibilitychange')
  sichtbarGeworden(): void {
    if (document.visibilityState === 'visible') {
      this.zurueckgekommen();
    }
  }

  @HostListener('window:focus')
  fokusZurueck(): void {
    this.zurueckgekommen();
  }

  /**
   * Zurück auf der Seite: nur einmal je Kopieren, nur mit offener Frage im offenen Kasten
   * und frühestens nach RUECKKEHR_AB_MS. Zu früh zählt nicht als verbraucht. Nach einem
   * gescheiterten Melden (Dankzeile steht) nicht: Die Person hat schon getippt, die
   * Fehlerzeile lädt selbst zum zweiten Tippen ein.
   */
  private zurueckgekommen(): void {
    if (this.rueckkehrGezeigt || !this.sichtbar || this.gepostet !== 'frage' || !this.kopierLauf) {
      return;
    }
    if (this.gepostetDank !== null) {
      return;
    }
    if (Date.now() - this.kopiertUm < RUECKKEHR_AB_MS) {
      return;
    }
    this.rueckkehrGezeigt = true;
    if (!bewegungReduziert()) {
      this.leuchtet = true;
      this.leuchtenFrist = setTimeout(() => {
        this.leuchtenFrist = null;
        this.leuchtet = false;
        this.cdr.markForCheck();
      }, RUECKKEHR_LEUCHTEN_MS);
    }
    this.cdr.markForCheck();
  }

  private leuchtenBeenden(): void {
    if (this.leuchtenFrist !== null) {
      clearTimeout(this.leuchtenFrist);
      this.leuchtenFrist = null;
    }
    this.leuchtet = false;
  }

  @ViewChild('jaKnopf', { read: ElementRef }) private jaKnopf?: ElementRef<HTMLButtonElement>;
  @ViewChild('fertigText') private fertigText?: ElementRef<HTMLElement>;
  @ViewChild('schliessenKnopf', { read: ElementRef }) private schliessenKnopf?: ElementRef<HTMLButtonElement>;
  @ViewChild('rahmen') private rahmen?: ElementRef<HTMLElement>;
  /** Der Kasten ist gerade erschienen (oder neu kopiert): einmal ins Bild holen. */
  private insBild = false;
  /**
   * Der Fokus lag auf „Ja, gepostet“, als der Knopf verschwand: gemeldet geht er auf „✓ Gepostet“,
   * nicht mehr angeboten auf „Hinweis schließen“.
   */
  private fokusUmsetzen = false;

  /** Der Dank, nach einem Fehler (Knopf wieder bereit) der Hinweis darauf; leer beim Senden. */
  get dankZeile(): string {
    return this.gepostet === 'gemeldet' || this.gepostet === 'frage' ? (this.gepostetDank ?? '') : '';
  }

  ngOnChanges(changes: SimpleChanges): void {
    // Erscheint der Kasten am Handy unter der Bildschirmkante, sähe niemand „Ja, gepostet“
    // (UX-Review 26.11.2026, Befund 6): einmal je Kopieren ins Bild holen.
    if ((changes['sichtbar'] || changes['kopierLauf']) && this.sichtbar) {
      this.insBild = true;
    }
    // Nach „Ja, gepostet“ wächst der Kasten um Dank und, ohne Konto, „Noch eine?“ und den Weg ins Konto;
    // am Handy läge das sonst hinter der unteren Leiste (UX-Check 28.11.).
    if (changes['gepostet']?.currentValue === 'gemeldet' && this.sichtbar) {
      this.insBild = true;
    }
    // Ist beim Kopieren noch unbekannt, ob „Ja, gepostet“ angeboten wird, kommt der Knopf
    // erst mit der Antwort des Servers dazu, nachdem der Kasten schon ins Bild geholt war; am
    // Handy läge er dann hinter der unteren Leiste (Zwei-Konten-Rundgang 28.11., Fund 9). Nur
    // kurz nach dem Kopieren: Wer inzwischen weitergescrollt hat, wird nicht zurückgezogen.
    const angeboten = changes['gepostet'];
    if (
      angeboten &&
      (angeboten.previousValue ?? 'aus') === 'aus' &&
      angeboten.currentValue === 'frage' &&
      this.sichtbar &&
      Date.now() - this.kopiertUm < FRAGE_INS_BILD_MS
    ) {
      this.insBild = true;
    }
    if (changes['kopierLauf']) {
      this.kopiertUm = Date.now();
      this.rueckkehrGezeigt = false;
      this.leuchtenBeenden();
    }
    // Verschwindet der Knopf unter dem Fokus (gemeldet oder nicht mehr angeboten), fiele der
    // Fokus auf <body> (WCAG 2.4.3); wohin er geht, steht an fokusUmsetzen.
    const stand = changes['gepostet'];
    if (stand && !stand.firstChange && ['aus', 'gemeldet'].includes(stand.currentValue) && this.jaKnopf) {
      this.fokusUmsetzen = document.activeElement === this.jaKnopf.nativeElement;
    }
  }

  ngOnDestroy(): void {
    this.leuchtenBeenden();
  }

  ngAfterViewChecked(): void {
    if (this.insBild && this.rahmen) {
      this.insBild = false;
      const kasten = this.rahmen.nativeElement;
      // block 'nearest': Steht der Kasten schon ganz da, bewegt sich nichts. Den Rand über der
      // unteren Leiste hält scroll-padding-bottom (styles.css).
      if (typeof kasten.scrollIntoView === 'function') {
        kasten.scrollIntoView({ block: 'nearest', behavior: bewegungReduziert() ? 'auto' : 'smooth' });
      }
    }
    if (this.fokusUmsetzen) {
      this.fokusUmsetzen = false;
      // Ohne eigenes Scrollen: Ins Bild holt den Kasten schon scrollIntoView oben
      (this.fertigText ?? this.schliessenKnopf)?.nativeElement.focus({ preventScroll: true });
    }
  }

  gepostetTippen(): void {
    if (this.gepostet === 'frage') {
      this.jaGepostet.emit();
    }
  }
}

/** „Bewegung reduzieren“ im System: dann nur der Textwechsel, kein Aufleuchten. */
function bewegungReduziert(): boolean {
  return typeof window.matchMedia === 'function' && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
}
