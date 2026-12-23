import { SeitenTitelService } from '../shared/services/seiten-titel.service';
import {
  ChangeDetectionStrategy,
  ChangeDetectorRef,
  Component,
  DestroyRef,
  ElementRef,
  Injector,
  OnInit,
  afterNextRender,
  effect,
  inject,
  untracked,
} from '@angular/core';
import { CommonModule } from '@angular/common';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { HttpErrorResponse } from '@angular/common/http';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { MatButtonModule } from '@angular/material/button';
import { MatProgressSpinnerModule } from '@angular/material/progress-spinner';
import { Observable, Subject, Subscription, of } from 'rxjs';
import { catchError, map, startWith, switchMap, tap, timeout } from 'rxjs/operators';

import { BeitragskarteComponent } from '../beitragskarte/beitragskarte.component';
import { KartenDaten, KartenKennzahlen, ausEinzelansicht } from '../beitragskarte/karten-daten';
import { BlockierenService, BlockiertAusblenden } from '../services/blockieren.service';
import { AussageKurz, ContentService, WeitereAntwort } from '../services/content.service';
import { BeitragKontextComponent } from './beitrag-kontext.component';
import { BeitragKetteComponent } from './beitrag-kette.component';
import { LoggingService } from '../services/logging.service';
import { PAGE_TITLES, ROUTES } from '../shared/constants/app.constants';
import { LADE_TIMEOUT_MS, LadeWiederholung } from '../shared/lade-wiederholung';
import { WeitereKartenComponent } from './weitere-karten.component';
import { WeitereKarte, weitereKarten } from './weitere-karten';
import { BeitragAuswertungComponent } from './beitrag-auswertung.component';
import { Merkmal, beitragMerkmale } from '../netz/merkmale';
import { BeitragNetz, NachbarnService, NetzNachbar, NetzPaar, netzBeitraege, netzOhne } from '../netz/netz';
import type { NetzZentrum } from '../netz/netz.component';
import { NetzStandService } from '../netz/netz-stand';
import { VorabAblage } from '../netz/netz-vorab';
import { UebergangService } from '../netz/uebergang';
import { FunktionenService } from '../services/funktionen.service';

type Zustand = 'laedt' | 'da' | 'nichtDa' | 'stoerung';

/** Die Aussage und weitere Antworten unter der Karte (#603). */
interface Kontext {
  aussage: AussageKurz | null;
  weitere: WeitereAntwort[];
}

const OHNE_KONTEXT: Kontext = { aussage: null, weitere: [] };

/** Was die angetippte Karte von ihrer Aussage weiss; null, wenn die ID fehlt (dann kein Zuordnen von Themen). */
function aussageDerKarte(karte: KartenDaten): AussageKurz | null {
  const s = karte.statement;
  return s?.id ? { id: s.id, text: s.text, themen: s.themen ?? null } : null;
}

/**
 * Merkmale, die die Beitragsseite nicht zeigt: Typ und Länge sagt die Karte, die Herkünfte stehen
 * in der Auswertung als Liste statt als Zahl (17.12.2026).
 */
const OHNE_MERKMALE = new Set(['typ', 'laenge', 'herkunft']);

export const NICHT_VERFUEGBAR = 'Dieser Beitrag ist nicht verfügbar.';
export const NICHT_ANZEIGBAR = 'Der Beitrag lässt sich gerade nicht anzeigen.';

/**
 * Ein Beitrag unter seiner eigenen Adresse, /beitrag/:id (#300), fuer alle
 * Beitragstypen. Dorthin fuehren "Beitrag öffnen" im Menue der Karte (Suche, Album,
 * nach dem Speichern) und "Ansehen" an einem ausformulierten Einwurf.
 *
 * Mit Abstimmen wie in der Suche (Entscheidung @BanSe 03.11.): Der Endpunkt liefert
 * die eigene Stimme mit (user_vote), sonst zeigte die Karte eine falsche.
 * Gesperrte und geloeschte Beitraege gibt es hier fuer niemanden (404).
 *
 * "Teilen" an der Karte selbst (B7, vorher "Link kopieren" unter ihr): so teilt sie die
 * angezeigte Fassung, zaehlt sie mit und zeigt die neue Nutzung. Ueber der Karte die Aussage, auf die der
 * Beitrag antwortet (#603, app-beitrag-kontext), daneben weitere Antworten (app-weitere-karten); der
 * Endpunkt liefert Aussage und Antworten mit. Kommt der Beitrag aus dem Fangkorb, steht
 * fuer Angemeldete klein die Kette darunter (app-beitrag-kette): Der Titel ist dann oft
 * der Satz einer anderen Person als der Autorin.
 */
@Component({
  selector: 'app-beitrag-ansicht',
  standalone: true,
  imports: [
    CommonModule,
    RouterLink,
    MatButtonModule,
    MatProgressSpinnerModule,
    BeitragskarteComponent,
    BeitragKontextComponent,
    BeitragKetteComponent,
    BeitragAuswertungComponent,
    WeitereKartenComponent,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { '[class.netz-offen]': 'netzOffen' },
  template: `
    <!-- Mit Merkmalen (Schalter detail_netz) am Desktop zweispaltig (Sebastian 08.12.): links die
         Karte und ihre Auswertung, rechts weitere Antworten und aehnliche Fragen (22.12.2026), darunter das Netz vollbreit -->
    <!-- Ueber den Einstieg an einer Karte (detail_netz) gleitet die Karte per View Transition
         herein; ohne die API spielt die Seite das Hereingleiten selbst (eintritt) -->
    <div class="beitrag-ansicht inhalt-spalte" [class.zweispaltig]="karte && mitNetz" [class.eintritt]="eintritt"
         [class.gedreht]="gedreht" [class.sandgrund]="karte"
         [class.wechselt]="wechselt" [attr.aria-busy]="wechselt || null">
      <div *ngIf="zustand === 'laedt'" class="laedt">
        <mat-spinner diameter="32"></mat-spinner>
      </div>

      <!-- Links Aussage, Karte, Kette und Auswertung, rechts die weiteren Karten: am Desktop mit
           Schalter zwei Spalten, sonst ohne eigene Box (display: contents), also wie bisher -->
      <div class="links">
      <!-- Die Aussage ueber der Karte, als Link zur Suche; die Karte nennt sie darum nicht noch einmal -->
      <app-beitrag-kontext *ngIf="karte" [aussage]="kontext.aussage"></app-beitrag-kontext>
      <app-beitragskarte *ngIf="karte as karte" [daten]="karte" variante="voll" [antwortAufZeigen]="false"
                         [ansichtVerlinkt]="false" [teilbar]="true" [teilenAlsKnopf]="true" [titelFokussierbar]="true"
                         [nutzungZeigen]="!mitNetz" [angabenRechts]="mitNetz" namenStil="voll" (kennzahlen)="kennzahlenNeu($event)"></app-beitragskarte>
      <!-- Aus dem Fangkorb: wer gefunden, auf den Punkt gebracht und ausformuliert hat (nur angemeldet) -->
      <app-beitrag-kette *ngIf="karte as karte" [beitragId]="karte.id"
                         [autorEigen]="karte.eigen" [autorName]="karte.autorName"
                         (ausFangkorb)="fangkorbGemeldet($event)" (fund)="fundGemeldet($event)"></app-beitrag-kette>
      <!-- Schalter detail_netz: die Auswertung gleich mit der Karte, sonst schoebe sie beim Nachkommen alles darunter weg.
           Herkünfte und Stil stehen dann nur hier, nicht mehr auf der Karte (jede Angabe einmal, 17.12.2026) -->
      <app-beitrag-auswertung *ngIf="karte && mitNetz" [karte]="karte" [merkmale]="merkmale" [fundId]="fundId"></app-beitrag-auswertung>
      </div>
      <div class="rechts">
      <app-weitere-karten *ngIf="karte" [karten]="weitere" [beitragId]="karte.id"></app-weitere-karten>
      </div>
      <!-- Das Netz darunter zeichnet der Rahmen (netz/netz-rahmen.component.ts), es bleibt beim Wechsel stehen -->

      <ng-container *ngIf="zustand === 'nichtDa' || zustand === 'stoerung'">
        <p class="hinweis" role="status">{{ zustand === 'nichtDa' ? nichtVerfuegbar : nichtAnzeigbar }}<ng-container *ngIf="versuchtWeiter"> Die Seite versucht es weiter.</ng-container></p>
        <a mat-stroked-button class="zur-suche" [routerLink]="suche">Zur Suche</a>
      </ng-container>
    </div>
  `,
  styles: [
    `
      /* Immer block, nicht erst mit netz-offen: Wechselt display mitten in der Drehung, baut Firefox
         die Karte neu und malt sie zusaetzlich fest unter die drehende (Bug in Firefox, 17.12.2026) */
      :host {
        display: block;
      }

      /* Bis das Netz da ist, bildschirmhoch: Sonst blitzt die Fusszeile auf und springt weg */
      :host(.netz-offen) {
        min-height: 100vh;
      }

      .links,
      .rechts {
        display: contents;
      }

      .beitrag-ansicht {
        display: flex;
        flex-direction: column;
        gap: 16px;
        /* Rahmen und mittige Spalte aus .inhalt-spalte (styles.css), so breit wie die
           Karte: eine einzelne Karte steht mittig, Kontext darunter linksbuendig */
        --inhalt-breite: 450px;
        padding-top: 16px;
        padding-bottom: 16px;
      }

      .laedt,
      .zur-suche {
        align-self: center;
      }

      /* Wechsel im Netz: Der alte Beitrag bleibt, leicht zurueckgenommen, bis der neue da ist */
      .wechselt app-beitragskarte {
        opacity: 0.55;
        transition: opacity 0.2s ease 0.15s;
      }

      app-beitragskarte {
        display: block;
        width: 100%;
      }

      /* Tablet: so breit wie auf der Ergebnisseite und das Netz darunter */
      @media (min-width: 600px) and (max-width: 1023px) {
        .beitrag-ansicht {
          --inhalt-breite: var(--lesespalte);
        }
      }

      @media (min-width: 1024px) {
        .beitrag-ansicht.zweispaltig {
          /* Wie die Ergebnisseite: Die Karte beginnt auf beiden an derselben Kante */
          --inhalt-breite: 1160px;
          display: grid;
          grid-template-columns: minmax(0, 480px) minmax(0, 1fr);
          column-gap: 40px;
          row-gap: 24px;
          align-items: start;
        }
        .zweispaltig > .links,
        .zweispaltig > .rechts {
          display: flex;
          flex-direction: column;
          gap: 16px;
          min-width: 0;
        }
        /* Abstands-Review 20.12.2026 (Befund 9): Karte und rechte Spalte oben bündig. Ohne Aussage
           bleibt der Kontext leer, sein Platz samt Abstand fällt weg */
        .zweispaltig > .links > app-beitrag-kontext:empty {
          display: none;
        }
      }

      .laedt {
        padding: 24px 0;
      }

      /* Nach dem Umdrehen einer Kachel: Was neben und unter der Karte steht, blendet danach ein
         (waehrend der Drehung haelt es styles.css zurueck), auch was erst spaeter geladen ist */
      .gedreht app-beitrag-kontext,
      .gedreht app-beitrag-kette,
      .gedreht app-beitrag-auswertung {
        transition: opacity 0.2s ease-out;
      }
      .gedreht > .rechts {
        transition: opacity 0.2s ease-out, background-color 0.2s ease-out, box-shadow 0.2s ease-out;
      }

      @starting-style {
        .gedreht app-beitrag-kontext,
        .gedreht app-beitrag-kette,
        .gedreht app-beitrag-auswertung {
          opacity: 0;
        }
      }

      /* Ohne View Transitions: Die Karte gleitet wenigstens von links herein */
      .eintritt .links app-beitragskarte {
        animation: karte-rein 0.35s cubic-bezier(0.2, 0.8, 0.2, 1) both;
      }

      @keyframes karte-rein {
        from {
          opacity: 0;
          transform: translateX(-24px);
        }
      }

      @media (prefers-reduced-motion: reduce) {
        .eintritt .links app-beitragskarte {
          animation: none;
        }
        .gedreht app-beitrag-kontext,
        .gedreht app-beitrag-kette,
        .gedreht app-beitrag-auswertung,
        .gedreht > .rechts {
          transition: none;
        }
      }

      .hinweis {
        margin: 0;
        color: var(--text-leise);
        text-align: center;
      }
    `,
  ],
})
export class BeitragAnsichtComponent implements OnInit {
  zustand: Zustand = 'laedt';
  /** Nach einer Stoerung laedt die Seite von selbst weiter nach; der Hinweis bleibt so lange stehen. */
  versuchtWeiter = false;
  private readonly nochmal$ = new Subject<void>();
  private readonly ende$ = new Subject<void>();
  /** Gestreut, weil nach einem Ausfall viele Seiten zugleich wiederkommen. */
  private readonly wiederholung = new LadeWiederholung(this.ende$, { streuung: 0.3 });
  karte: KartenDaten | null = null;
  kontext: Kontext = OHNE_KONTEXT;
  /** Weitere Antworten, gemischt mit ähnlichen Fragen; erst mit den Nachbarn, damit keine Karte verrutscht. */
  weitere: WeitereKarte[] = [];
  /** Schalter detail_netz: die Nachbarn; null = aus oder (noch) nicht da. */
  nachbarn: NetzNachbar[] | null = null;
  paare: NetzPaar[] = [];
  zentrum: NetzZentrum | null = null;
  merkmale: Merkmal[] = [];
  /** Güte und Nutzung, nachdem jemand an der Karte gestimmt oder kopiert hat. */
  private kennzahlenStand: KartenKennzahlen | null = null;
  private ausFangkorb = false;
  /** Der Fund, aus dem der Beitrag entstand, solange es ihn gibt (aus der Kette); sonst null. */
  fundId: string | null = null;
  /** Fuer welchen Beitrag die Nachbarn angefragt sind (je ID nur einmal). */
  private nachbarnFuer: string | null = null;
  private nachbarnAbruf: Subscription | null = null;
  /** Die Antwort dazu, bis der Beitrag derselben ID da ist. */
  private nachbarnDa: { id: string; netz: BeitragNetz | null } | null = null;
  /** Ueber den Einstieg an einer Karte gekommen: Fokus auf die Ueberschrift, sobald sie dasteht. */
  private fokusOffen = false;
  /** Das Netz rankt herein (Variante A); nur nach dem Einstieg und nicht bei weniger Bewegung. */
  ranken = false;
  /** Ohne View Transitions spielt die Seite das Hereingleiten der Karte selbst. */
  eintritt = false;
  /** Eine Kachel der Startseite hat sich zu dieser Karte umgedreht. */
  gedreht = false;

  private readonly netzAn = inject(FunktionenService).an('detail_netz');
  /** Gleich zwei Spalten und die Merkmale, auch wenn die Nachbarn spaet oder gar nicht kommen: Sonst spraenge die Karte. */
  get mitNetz(): boolean {
    return this.netzAn() || !!this.nachbarn;
  }
  /** Die Karte steht, die Antwort fuer das Netz darunter fehlt noch. */
  get netzOffen(): boolean {
    return !!this.karte && this.netzAn() && this.nachbarnDa?.id !== this.karte.id;
  }

  private readonly uebergang = inject(UebergangService);
  private readonly netzStand = inject(NetzStandService);
  private readonly ablage = inject(VorabAblage);
  private readonly blockiert = inject(BlockiertAusblenden);
  /** Ein Wechsel im Netz laeuft: alter Inhalt steht noch (aria-busy). */
  wechselt = false;
  /** Der Fokus stand beim Wechsel im Netz: Hat der neue Beitrag keins, geht er auf den Titel. */
  private fokusAusNetz = false;
  /** Eine der weiteren Karten wurde angetippt: Der Fokus geht auf den Titel des neuen Beitrags. */
  private fokusAusKarte = false;
  private readonly host = inject(ElementRef<HTMLElement>);
  private readonly injector = inject(Injector);

  readonly nichtVerfuegbar = NICHT_VERFUEGBAR;
  readonly nichtAnzeigbar = NICHT_ANZEIGBAR;
  readonly suche = ROUTES.SEARCH;

  private readonly seitenTitel = inject(SeitenTitelService).titel;

  constructor(
    private route: ActivatedRoute,
    private contentService: ContentService,
    private nachbarnService: NachbarnService,
    private logger: LoggingService,
    private cdr: ChangeDetectorRef,
    private destroyRef: DestroyRef,
  ) {
    destroyRef.onDestroy(() => this.seitenTitel.set(null));
    this.destroyRef.onDestroy(() => this.ende$.next());
    this.destroyRef.onDestroy(() => this.blockiert.seiteMelden(this, []));
    const blockieren = inject(BlockierenService);
    let stand = blockieren.geaendert();
    effect(() => {
      const neu = blockieren.geaendert();
      if (neu !== stand) {
        stand = neu;
        untracked(() => this.netzNeuHolen());
      }
    });
  }

  /** Nach dem Blockieren oder Aufheben: Netz und ähnliche Fragen ohne Neuladen der Seite. */
  private netzNeuHolen(): void {
    this.nachbarnService.leeren();
    const id = this.nachbarnFuer;
    if (id) {
      // Scheitert das Neuholen, bleibt der alte Stand ohne die blockierten Karten; der offene Beitrag bleibt immer
      const alt = this.nachbarnDa?.id === id ? this.nachbarnDa.netz : null;
      const weg = new Set(this.blockiert.ausgeblendet());
      weg.delete(id);
      this.nachbarnFuer = null;
      this.nachbarnLaden(id, alt && netzOhne(alt, weg));
      if (alt) {
        // Die blockierten Knoten gehen gleich, nicht erst mit der Antwort
        this.netzSetzen();
        this.weitereSetzen();
      }
    }
  }

  ngOnInit(): void {
    this.route.paramMap
      .pipe(
        map((params) => params.get('id') ?? ''),
        tap((id) => {
          this.wiederholung.erfolg();
          this.versuchtWeiter = false;
          // Ueber den Einstieg steht die Karte aus der Trefferliste schon beim ersten Bild da:
          // So kann sie an ihren Platz gleiten, und die Seite wartet nicht leer auf den Abruf.
          const vorab = this.uebergang.vorlaeufig(id);
          const einstieg = this.uebergang.kamUeberEinstieg(id);
          this.fokusOffen = einstieg;
          const drehung = this.uebergang.drehungZu(id);
          // Eine weitere Karte dieser Seite dreht sich zum neuen Beitrag um
          const ausKarte = !!this.karte && this.uebergang.wechselZu(id);
          this.fokusAusKarte = ausKarte;
          this.gedreht = !!drehung || ausKarte;
          if (this.gedreht) {
            this.obenBeginnen();
          }
          this.ranken = einstieg && !this.uebergang.weniger;
          this.eintritt = einstieg && !drehung && !this.uebergang.mitViewTransitions;
          // Beim Wechsel zu einem anderen Beitrag (im Netz, ueber Liste, Weg oder Zurueck/Vor)
          // bleibt der alte stehen, bis der neue da ist: kein Neuladen, das Netz gleitet weiter.
          // Meist ist er schon da (netz-vorab.ts). Sonst (Einstieg) wie bisher.
          this.wechselt = !vorab && !!this.karte && this.zustand === 'da';
          this.fokusAusNetz =
            this.wechselt && typeof document !== 'undefined' && !!document.activeElement?.closest('app-netz');
          if (!this.wechselt) {
            this.zustand = vorab ? 'da' : 'laedt';
            this.karte = vorab;
            if (vorab) {
              // Steht die Aussage gleich da, rutscht die Karte beim Nachladen nicht
              const aussage = drehung?.aussage ?? aussageDerKarte(vorab);
              this.kontext = aussage ? { aussage, weitere: [] } : OHNE_KONTEXT;
            }
            this.nachbarn = null;
            this.ausFangkorb = false;
            this.fundId = null;
            this.weitere = [];
            this.merkmaleSetzen();
          }
          // Kommt die ID aus dem Netz oder von einer Karte, gibt es den Beitrag: die Nachbarn
          // gleichzeitig holen. Sonst (fremder Link) erst nach dem Beitrag, damit eine tote
          // Adresse nur eine 404 erzeugt (Gateway-fail2ban, docs/ARCHITECTURE.md).
          if (this.wechselt || vorab) {
            this.nachbarnLaden(id);
          }
          this.cdr.markForCheck();
          this.fokusSetzen();
        }),
        switchMap((id) => this.nochmal$.pipe(startWith(undefined), switchMap(() => this.laden(id)))),
        takeUntilDestroyed(this.destroyRef),
      )
      .subscribe(({ zustand, karte, kontext, fehler }) => {
        this.wechselt = false;
        if (zustand === 'stoerung') {
          // Auch die Nachbarn kamen dann kaum an: mit dem Beitrag neu holen
          this.nachbarnFuer = null;
          this.versuchtWeiter = this.wiederholung.fehlgeschlagen(fehler, () => this.nochmal$.next());
        } else {
          this.versuchtWeiter = false;
          this.wiederholung.erfolg();
        }
        if (karte?.id !== this.karte?.id) {
          this.ausFangkorb = false;
          this.fundId = null;
        }
        if (!karte) {
          this.nachbarn = null;
          this.netzStand.leeren();
          this.blockiert.seiteMelden(this, []);
        }
        this.zustand = zustand;
        this.karte = karte;
        this.kontext = kontext;
        this.merkmaleSetzen();
        // Hintergrundinfos und Bilder sind keine Antworten
        this.seitenTitel.set(karte?.typ && karte.typ !== 'commentary' ? PAGE_TITLES.BEITRAG : null);
        this.cdr.markForCheck();
        if (karte) {
          this.nachbarnLaden(karte.id);
          this.netzSetzen();
        }
        this.weitereSetzen();
        this.fokusOffen ||= this.fokusAusKarte;
        this.fokusAusKarte = false;
        this.fokusSetzen();
      });
  }

  /** Nach dem Einstieg: Fokus auf die Ueberschrift der Karte, ohne zu springen. */
  private fokusSetzen(): void {
    if (!this.fokusOffen || !this.karte) {
      return;
    }
    this.fokusOffen = false;
    afterNextRender(
      () => (this.host.nativeElement as HTMLElement).querySelector<HTMLElement>('.karte-titel')?.focus({ preventScroll: true }),
      { injector: this.injector },
    );
  }

  /** Vor dem ersten Bild der Drehung: Der Router springt erst danach nach oben, die Karte zielte sonst daneben. */
  private obenBeginnen(): void {
    afterNextRender(() => window.scrollTo({ top: 0, behavior: 'instant' }), { injector: this.injector });
  }

  fundGemeldet(id: string | null): void {
    this.fundId = id;
    this.cdr.markForCheck();
  }

  fangkorbGemeldet(ja: boolean): void {
    this.ausFangkorb = ja;
    this.merkmaleSetzen();
    this.cdr.markForCheck();
  }

  zumAnfang(): void {
    if (typeof window !== 'undefined') {
      window.scrollTo({ top: 0 });
    }
  }

  /** Stimme oder Kopieren an der Karte: Güte und Nutzung der Merkmale ziehen nach (die Karte selbst nennt die Nutzung hier nicht). */
  kennzahlenNeu(neu: KartenKennzahlen): void {
    if (!this.karte || neu.id !== this.karte.id) {
      return;
    }
    this.kennzahlenStand = neu;
    this.merkmaleSetzen();
    this.cdr.markForCheck();
  }

  /**
   * Jede Angabe einmal (Gefüllt = tun, Sebastian 16.12.2026): ohne die Pille „Typ“ (das
   * Zeichen im Kartenkopf sagt ihn schon) und ohne die Kachel „Länge“ (die Umschalter auf der
   * Karte sagen es); die übrigen Werte stehen so in einer Reihe.
   */
  private merkmaleSetzen(): void {
    if (!this.karte) {
      this.merkmale = [];
      return;
    }
    const stand = this.kennzahlenStand?.id === this.karte.id ? this.kennzahlenStand : null;
    const karte = stand ? { ...this.karte, guete: stand.guete, nutzung: stand.nutzung } : this.karte;
    this.merkmale = beitragMerkmale(karte, this.ausFangkorb).filter((m) => !OHNE_MERKMALE.has(m.schluessel));
  }

  /**
   * Die Nachbarn zu dieser ID holen (je ID einmal); sie gelten, sobald der Beitrag dazu da ist.
   * `alt` gilt, bis die neuen da sind, und weiter, wenn keine kommen.
   */
  private nachbarnLaden(id: string, alt: BeitragNetz | null = null): void {
    if (!id || this.nachbarnFuer === id) {
      return;
    }
    this.nachbarnFuer = id;
    this.nachbarnDa = alt && { id, netz: alt };
    // Ein noch laufender älterer Abruf darf den neuen nicht überschreiben
    this.nachbarnAbruf?.unsubscribe();
    this.nachbarnAbruf = this.nachbarnService
      .beitrag(id)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe((netz) => {
        // Die Seite fragt inzwischen nach einem anderen Beitrag
        if (this.nachbarnFuer !== id) {
          return;
        }
        this.nachbarnDa = { id, netz: netz ?? alt };
        this.netzSetzen();
        this.weitereSetzen();
      });
  }

  private weitereSetzen(): void {
    if (this.wechselt) {
      return;
    }
    const da = this.nachbarnDa?.id === this.karte?.id ? this.nachbarnDa : null;
    this.weitere =
      this.karte && !this.netzOffen
        ? weitereKarten(this.karte.id, this.kontext.aussage, this.kontext.weitere, da?.netz?.sternbild ?? null)
        : [];
    this.cdr.markForCheck();
  }

  /** Beitrag und Nachbarn zur selben ID sind da: Merkmale, zwei Spalten und das Netz im Rahmen. */
  private netzSetzen(): void {
    const karte = this.karte;
    const da = this.nachbarnDa;
    if (!karte || !da || da.id !== karte.id) {
      return;
    }
    const nachbarn = da.netz?.nachbarn ?? null;
    this.nachbarn = nachbarn;
    this.paare = da.netz?.paare ?? [];
    this.zentrum = nachbarn ? { id: karte.id, art: karte.typ ?? 'commentary', text: karte.titel ?? karte.text ?? '' } : null;
    const stern = da.netz?.sternbild;
    // Damit „Person blockieren“ auch Knoten ohne Karte mitnimmt; der offene Beitrag bleibt
    const gezeigt = netzBeitraege([...(stern?.nachbarn ?? []), ...(nachbarn ?? [])], stern?.antworten);
    this.blockiert.seiteMelden(this, gezeigt.filter((id) => id !== karte.id));
    // Antwortet er auf mehrere Aussagen, steht er selbst in der Mitte, die Aussagen um ihn (19.12.2026:
    // der Brueckenmodus mit einem Sternbild je Aussage entfaellt)
    const mehrere = (nachbarn ?? []).filter((n) => n.kante === 'antwort' && n.art === 'aussage').length >= 2;
    if (stern && !mehrere) {
      // Das Sternbild seiner Aussage, der Beitrag darin hervorgehoben (Entscheidung 16.12.); seine
      // Varianten haengen an ihm (zweite Ebene, beim Herauszoomen)
      const varianten = (nachbarn ?? []).filter((n) => n.kante === 'variante').map((n) => ({ ...n, weiter: [] }));
      const mitIhm = stern.nachbarn.some((n) => n.id === karte.id)
        ? stern.nachbarn
        : [{ id: karte.id, art: this.zentrum!.art, text: this.zentrum!.text, kante: 'antwort' as const, weiter: [] }, ...stern.nachbarn];
      this.netzStand.zeigen({
        zentrum: { id: stern.aussage.id, art: 'aussage', text: stern.aussage.text },
        nachbarn: mitIhm.map((n) => (n.id === karte.id ? { ...n, weiter: varianten } : n)),
        paare: stern.paare,
        antworten: stern.antworten,
        hier: karte.id,
        ranken: this.ranken,
        zumKopf: () => this.zumAnfang(),
      });
    } else if (nachbarn?.length && this.zentrum) {
      this.netzStand.zeigen({
        zentrum: this.zentrum,
        nachbarn,
        paare: this.paare,
        ranken: this.ranken,
        zumKopf: () => this.zumAnfang(),
      });
    } else {
      this.netzStand.leeren();
    }
    this.cdr.markForCheck();
    if (this.fokusAusNetz && !nachbarn?.length) {
      // Das Netz faellt weg und mit ihm der fokussierte Knoten: Fokus auf den Titel
      this.fokusAusNetz = false;
      this.fokusOffen = true;
      this.fokusSetzen();
    }
  }

  private laden(id: string): Observable<{ zustand: Zustand; karte: KartenDaten | null; kontext: Kontext; fehler?: unknown }> {
    // Nach einem Wechsel im Netz hat der Resolver schon gefragt (auch eine 404 zaehlt nur einmal)
    // Eine haengende Anfrage endet als Stoerung (ohne Status) und wird wiederholt, statt ewig zu drehen
    return (this.ablage.nehmen(id) ?? this.contentService.beitragLaden(id)).pipe(
      timeout({ first: LADE_TIMEOUT_MS }),
      map((beitrag) => ({
        zustand: 'da' as Zustand,
        karte: ausEinzelansicht(beitrag),
        kontext: { aussage: beitrag.aussage ?? null, weitere: beitrag.weitere_antworten ?? [] },
      })),
      catchError((fehler: HttpErrorResponse) => {
        // 404 ist erwartbar (alter Link, gesperrt, geloescht), 422 eine ID, die keine ist.
        if (fehler?.status === 404 || fehler?.status === 422) {
          return of({ zustand: 'nichtDa' as Zustand, karte: null, kontext: OHNE_KONTEXT });
        }
        this.logger.warn('Beitrag zur Adresse nicht ladbar', fehler);
        return of({ zustand: 'stoerung' as Zustand, karte: null, kontext: OHNE_KONTEXT, fehler });
      }),
    );
  }
}
