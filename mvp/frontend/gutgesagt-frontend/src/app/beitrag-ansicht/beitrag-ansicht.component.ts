import {
  ChangeDetectionStrategy,
  ChangeDetectorRef,
  Component,
  DestroyRef,
  ElementRef,
  Injector,
  OnInit,
  afterNextRender,
  inject,
} from '@angular/core';
import { CommonModule } from '@angular/common';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { HttpErrorResponse } from '@angular/common/http';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { MatButtonModule } from '@angular/material/button';
import { MatProgressSpinnerModule } from '@angular/material/progress-spinner';
import { Observable, of } from 'rxjs';
import { catchError, map, switchMap, tap } from 'rxjs/operators';

import { BeitragskarteComponent } from '../beitragskarte/beitragskarte.component';
import { KartenDaten, ausEinzelansicht } from '../beitragskarte/karten-daten';
import { AussageKurz, ContentService, WeitereAntwort } from '../services/content.service';
import { BeitragKontextComponent } from './beitrag-kontext.component';
import { BeitragKetteComponent } from './beitrag-kette.component';
import { LoggingService } from '../services/logging.service';
import { ROUTES } from '../shared/constants/app.constants';
import { MerkmaleComponent } from '../netz/merkmale.component';
import { Merkmal, beitragMerkmale } from '../netz/merkmale';
import { NachbarnService, NetzNachbar, NetzPaar } from '../netz/netz';
import { NetzComponent, NetzZentrum } from '../netz/netz.component';
import { NetzStandService } from '../netz/netz-stand';
import { UebergangService } from '../netz/uebergang';

type Zustand = 'laedt' | 'da' | 'nichtDa' | 'stoerung';

/** Die Aussage und weitere Antworten unter der Karte (#603). */
interface Kontext {
  aussage: AussageKurz | null;
  weitere: WeitereAntwort[];
}

const OHNE_KONTEXT: Kontext = { aussage: null, weitere: [] };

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
 * Beitrag antwortet, darunter weitere Antworten zu ihr (#603, app-beitrag-kontext); der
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
    MerkmaleComponent,
    NetzComponent,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <!-- Mit Merkmalen (Schalter detail_netz) am Desktop zweispaltig (Sebastian 08.12.): links die
         Karte, rechts Analyse und Metainfos, darunter das Netz vollbreit; ohne Schalter unveraendert -->
    <!-- Ueber den Einstieg an einer Karte (detail_netz) gleitet die Karte per View Transition
         herein; ohne die API spielt die Seite das Hereingleiten selbst (eintritt) -->
    <div class="beitrag-ansicht inhalt-spalte" [class.zweispaltig]="karte && nachbarn" [class.eintritt]="eintritt"
         [class.wechselt]="wechselt" [attr.aria-busy]="wechselt || null">
      <div *ngIf="zustand === 'laedt'" class="laedt">
        <mat-spinner diameter="32"></mat-spinner>
      </div>

      <!-- Links Aussage, Karte und Kette, rechts Merkmale und weitere Antworten: am Desktop mit
           Schalter zwei Spalten, sonst ohne eigene Box (display: contents), also wie bisher -->
      <div class="links">
      <!-- Die Aussage ueber der Karte, als Link zur Suche; die Karte nennt sie darum nicht noch einmal -->
      <app-beitrag-kontext *ngIf="karte" nur="aussage" [aussage]="kontext.aussage"></app-beitrag-kontext>
      <app-beitragskarte *ngIf="karte as karte" [daten]="karte" variante="voll" [antwortAufZeigen]="false"
                         [ansichtVerlinkt]="false" [teilbar]="true" [titelFokussierbar]="true"></app-beitragskarte>
      <!-- Aus dem Fangkorb: wer gefunden, auf den Punkt gebracht und ausformuliert hat (nur angemeldet) -->
      <app-beitrag-kette *ngIf="karte as karte" [beitragId]="karte.id"
                         [autorEigen]="karte.eigen" [autorName]="karte.autorName"
                         (ausFangkorb)="fangkorbGemeldet($event)"></app-beitrag-kette>
      </div>
      <div class="rechts">
      <!-- Schalter detail_netz: Merkmale und Netz; ohne Antwort des Endpunkts nichts davon -->
      <app-merkmale *ngIf="karte && nachbarn" class="merkmale" [merkmale]="merkmale" titel="Was diesen Beitrag ausmacht"
                    [legende]="true"></app-merkmale>
      <app-beitrag-kontext *ngIf="karte" nur="weitere" [aussage]="kontext.aussage"
                           [weitere]="kontext.weitere"></app-beitrag-kontext>
      </div>
      <app-netz *ngIf="karte && nachbarn?.length && zentrum" class="netz" [zentrum]="zentrum" [nachbarn]="nachbarn ?? []" [paare]="paare"
                [ranken]="ranken" (zumKopf)="zumAnfang()"></app-netz>

      <ng-container *ngIf="zustand === 'nichtDa' || zustand === 'stoerung'">
        <p class="hinweis" role="status">{{ zustand === 'nichtDa' ? nichtVerfuegbar : nichtAnzeigbar }}</p>
        <a mat-stroked-button class="zur-suche" [routerLink]="suche">Zur Suche</a>
      </ng-container>
    </div>
  `,
  styles: [
    `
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

      @media (min-width: 1024px) {
        .beitrag-ansicht.zweispaltig {
          --inhalt-breite: 1040px;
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
        .zweispaltig > .netz { grid-column: 1 / -1; width: 100%; }
      }

      /* Das Netz braucht Platz: breiter als die Spalte der Karte, soweit der Bildschirm reicht */
      .netz {
        width: min(720px, calc(100vw - 2 * var(--page-margin-mobile, 16px)));
        align-self: center;
      }

      .laedt {
        padding: 24px 0;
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
  karte: KartenDaten | null = null;
  kontext: Kontext = OHNE_KONTEXT;
  /** Schalter detail_netz: die Nachbarn; null = aus oder (noch) nicht da. */
  nachbarn: NetzNachbar[] | null = null;
  paare: NetzPaar[] = [];
  zentrum: NetzZentrum | null = null;
  merkmale: Merkmal[] = [];
  private ausFangkorb = false;
  /** Fuer welchen Beitrag die Nachbarn schon angefragt sind (vorab und nach dem Laden nur einmal). */
  private nachbarnFuer: string | null = null;
  /** Ueber den Einstieg an einer Karte gekommen: Fokus auf die Ueberschrift, sobald sie dasteht. */
  private fokusOffen = false;
  /** Das Netz rankt herein (Variante A); nur nach dem Einstieg und nicht bei weniger Bewegung. */
  ranken = false;
  /** Ohne View Transitions spielt die Seite das Hereingleiten der Karte selbst. */
  eintritt = false;

  private readonly uebergang = inject(UebergangService);
  private readonly netzStand = inject(NetzStandService);
  /** Ein Wechsel im Netz laeuft: alter Inhalt steht noch (aria-busy). */
  wechselt = false;
  /** Der Fokus stand beim Wechsel im Netz: Hat der neue Beitrag keins, geht er auf den Titel. */
  private fokusAusNetz = false;
  private readonly host = inject(ElementRef<HTMLElement>);
  private readonly injector = inject(Injector);

  readonly nichtVerfuegbar = NICHT_VERFUEGBAR;
  readonly nichtAnzeigbar = NICHT_ANZEIGBAR;
  readonly suche = ROUTES.SEARCH;

  constructor(
    private route: ActivatedRoute,
    private contentService: ContentService,
    private nachbarnService: NachbarnService,
    private logger: LoggingService,
    private cdr: ChangeDetectorRef,
    private destroyRef: DestroyRef,
  ) {}

  ngOnInit(): void {
    this.route.paramMap
      .pipe(
        map((params) => params.get('id') ?? ''),
        tap((id) => {
          // Ueber den Einstieg steht die Karte aus der Trefferliste schon beim ersten Bild da:
          // So kann sie an ihren Platz gleiten, und die Seite wartet nicht leer auf den Abruf.
          const vorab = this.uebergang.vorlaeufig(id);
          const einstieg = this.uebergang.kamUeberEinstieg(id);
          this.fokusOffen = einstieg;
          this.ranken = einstieg && !this.uebergang.weniger;
          this.eintritt = einstieg && !this.uebergang.mitViewTransitions;
          // Beim Wechsel im Netz bleibt der alte Beitrag mit seinem Netz stehen, bis der neue da
          // ist: kein Neuladen, das Netz gleitet weiter. Sonst (Einstieg, Zurueck, Links) wie bisher.
          const imNetz = this.netzStand.sprungNehmen();
          this.wechselt = !vorab && !!this.karte && this.zustand === 'da' && imNetz;
          this.fokusAusNetz =
            this.wechselt && typeof document !== 'undefined' && !!document.activeElement?.closest('app-netz');
          if (!this.wechselt) {
            this.zustand = vorab ? 'da' : 'laedt';
            this.karte = vorab;
            if (vorab) {
              this.kontext = OHNE_KONTEXT;
            }
            this.nachbarn = null;
            this.nachbarnFuer = null;
            this.ausFangkorb = false;
            this.merkmaleSetzen();
            this.cdr.markForCheck();
            this.nachbarnLaden(vorab);
          }
          this.cdr.markForCheck();
          this.fokusSetzen();
        }),
        switchMap((id) => this.laden(id)),
        takeUntilDestroyed(this.destroyRef),
      )
      .subscribe(({ zustand, karte, kontext }) => {
        this.wechselt = false;
        if (karte?.id !== this.karte?.id) {
          this.ausFangkorb = false;
        }
        if (!karte) {
          this.nachbarn = null;
        }
        this.zustand = zustand;
        this.karte = karte;
        this.kontext = kontext;
        this.merkmaleSetzen();
        this.cdr.markForCheck();
        this.nachbarnLaden(karte);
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

  private merkmaleSetzen(): void {
    this.merkmale = this.karte ? beitragMerkmale(this.karte, this.ausFangkorb) : [];
  }

  private nachbarnLaden(karte: KartenDaten | null): void {
    if (!karte || this.nachbarnFuer === karte.id) {
      return;
    }
    this.nachbarnFuer = karte.id;
    this.nachbarnService
      .beitrag(karte.id)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe((netz) => {
        const nachbarn = netz?.nachbarn ?? null;
        // Die Seite hat inzwischen einen anderen Beitrag geladen
        if (this.karte?.id !== karte.id) {
          return;
        }
        this.nachbarn = nachbarn;
        this.paare = netz?.paare ?? [];
        this.zentrum = nachbarn ? { id: karte.id, art: karte.typ ?? 'commentary', text: karte.titel ?? karte.text ?? '' } : null;
        this.cdr.markForCheck();
        if (this.fokusAusNetz && !nachbarn?.length) {
          // Das Netz faellt weg und mit ihm der fokussierte Knoten: Fokus auf den Titel
          this.fokusAusNetz = false;
          this.fokusOffen = true;
          this.fokusSetzen();
        }
      });
  }

  private laden(id: string): Observable<{ zustand: Zustand; karte: KartenDaten | null; kontext: Kontext }> {
    return this.contentService.beitragLaden(id).pipe(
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
        return of({ zustand: 'stoerung' as Zustand, karte: null, kontext: OHNE_KONTEXT });
      }),
    );
  }
}
