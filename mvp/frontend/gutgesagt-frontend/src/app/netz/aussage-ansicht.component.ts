import { NUTZUNG_AB } from '../shared/nutzung';
import { ChangeDetectionStrategy, ChangeDetectorRef, Component, DestroyRef, ElementRef, OnInit, ViewChild, effect, inject, untracked } from '@angular/core';
import { CommonModule } from '@angular/common';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { HttpErrorResponse } from '@angular/common/http';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { MatButtonModule } from '@angular/material/button';
import { MatProgressSpinnerModule } from '@angular/material/progress-spinner';
import { Observable, Subject, of } from 'rxjs';
import { catchError, map, startWith, switchMap, tap } from 'rxjs/operators';

import { BeitragskarteComponent } from '../beitragskarte/beitragskarte.component';
import { KartenDaten, ausEinzelansicht } from '../beitragskarte/karten-daten';
import { BlockierenService, BlockiertAusblenden } from '../services/blockieren.service';
import { ContentService } from '../services/content.service';
import { LoggingService } from '../services/logging.service';
import { typEmoji, typLabel } from '../shared/content-type-registry';
import { ROUTES } from '../shared/constants/app.constants';
import { MerkmaleComponent } from './merkmale.component';
import { Merkmal, aussageMerkmale, beitragMerkmale } from './merkmale';
import { AussageNetz, NachbarnService, NetzAntwort, aussageNetzOhne, netzBeitraege } from './netz';
import type { NetzZentrum } from './netz.component';
import { NetzStandService } from './netz-stand';
import { VorabAblage } from './netz-vorab';
import { AussageBlaseComponent } from '../shared/aussage-blase/aussage-blase.component';
import { ZeichenComponent } from '../shared/zeichen/zeichen.component';

type Zustand = 'laedt' | 'da' | 'nichtDa' | 'stoerung';

export const AUSSAGE_NICHT_VERFUEGBAR = 'Diese Aussage ist nicht verfügbar.';
export const AUSSAGE_NICHT_ANZEIGBAR = 'Die Aussage lässt sich gerade nicht anzeigen.';

interface Stand {
  zustand: Zustand;
  netz: AussageNetz | null;
}

/**
 * Die Aussageseite /aussage/:id (Schalter detail_netz, GLOSSARY.md "Aussageseite"): die
 * Aussage mit ihren Merkmalen, darunter die beste Antwort zum Verwenden, die weiteren
 * Antworten und das Netz. Bei Schalter aus, fuer eine Aussage ohne eigene Seite
 * (unbeantwortete Suchanfrage, gesperrt) und fuer eine unbekannte ID: "nicht verfuegbar".
 *
 * Die beste Antwort laedt die Seite wie /beitrag/:id (GET /beitrag/{id}), damit die Karte
 * dieselbe ist wie ueberall; ist sie nicht ladbar, bleibt die Seite ohne Karte.
 */
@Component({
  selector: 'app-aussage-ansicht',
  standalone: true,
  imports: [ZeichenComponent, AussageBlaseComponent, CommonModule, RouterLink, MatButtonModule, MatProgressSpinnerModule, BeitragskarteComponent, MerkmaleComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="aussage-ansicht inhalt-spalte" [class.wechselt]="wechselt" [attr.aria-busy]="wechselt || null">
      <div *ngIf="zustand === 'laedt'" class="laedt"><mat-spinner diameter="32"></mat-spinner></div>

      <ng-container *ngIf="netz as n">
        <!-- Am Desktop (Sebastian 08.12.): oben die Aussage, darunter zweispaltig links die
             Karte, rechts Analyse und Metainfos (Merkmale, weitere Antworten), dann das Netz
             über die volle Breite. Die Reihenfolge im DOM ist die am Handy und die
             Lesereihenfolge: Aussage, beste Antwort, Merkmale der Aussage, der Antwort, weitere. -->
        <div class="oben">
        <header class="kopf">
          <p class="kopf-art">
            Aussage
            <a class="kopf-suche" [routerLink]="ergebnisse" [queryParams]="{ searchQuery: n.aussage.text }">in der Suche öffnen</a>
          </p>
          <h1 #kopf appAussageBlase class="kopf-titel" tabindex="-1">„{{ n.aussage.text }}“</h1>
        </header>

        <section class="beste" aria-labelledby="beste-titel">
          <h2 id="beste-titel" class="abschnitt">{{ n.antworten.length ? 'Die beste Antwort' : 'Noch keine Antwort' }}</h2>
          <ng-container *ngIf="karte as k">
            <app-beitragskarte [daten]="k" variante="voll" [antwortAufZeigen]="false" [teilbar]="true"></app-beitragskarte>
          </ng-container>
          <p *ngIf="!n.antworten.length" class="hinweis-links">
            Antwort fehlt. In der Suche kannst du die erste schreiben.
            <a mat-stroked-button [routerLink]="ergebnisse" [queryParams]="{ searchQuery: n.aussage.text }">Zur Suche</a>
          </p>
        </section>
        <app-merkmale class="merkmale-aussage" [merkmale]="aussageMerkmale"></app-merkmale>
        <app-merkmale *ngIf="karte" class="merkmale-beste" [merkmale]="besteMerkmale"
                      titel="Was diese Antwort ausmacht"></app-merkmale>

        <!-- Zeiger oder Fokus auf einer Zeile hebt den Punkt im Netz darunter hervor (NetzStandService.markiert) -->
        <section *ngIf="n.antworten.length > 1" class="weitere" aria-labelledby="weitere-titel">
          <h2 id="weitere-titel" class="abschnitt">Weitere Antworten</h2>
          <ul>
            <li *ngFor="let a of n.antworten.slice(1); trackBy: nachId">
              <a class="weitere-zeile hover-karte" [routerLink]="[beitragPfad, a.id]"
                 (mouseenter)="markieren(a.id)" (mouseleave)="markieren(null)" (focus)="markieren(a.id)" (blur)="markieren(null)">
                <app-zeichen [z]="emoji(a.content_type)" />
                <span class="w-titel"><span class="cdk-visually-hidden">{{ label(a.content_type) }}: </span>{{ a.titel }}</span>
                <span *ngIf="a.nutzung >= nutzungAb" class="w-meta">{{ a.nutzung }}× genutzt</span>
              </a>
            </li>
          </ul>
        </section>
        </div>
        <!-- Das Netz darunter zeichnet der Rahmen (netz-rahmen.component.ts), es bleibt beim Wechsel stehen -->
      </ng-container>

      <ng-container *ngIf="zustand === 'nichtDa' || zustand === 'stoerung'">
        <p class="hinweis" role="status">{{ zustand === 'nichtDa' ? nichtVerfuegbar : nichtAnzeigbar }}</p>
        <a mat-stroked-button class="zur-suche" [routerLink]="suche">Zur Suche</a>
      </ng-container>
    </div>
  `,
  styles: [
    `
      /* Wechsel im Netz: Der alte Inhalt bleibt, leicht zurueckgenommen, bis der neue da ist */
      .aussage-ansicht.wechselt .oben {
        opacity: 0.55;
        transition: opacity 0.2s ease 0.15s;
      }

      .aussage-ansicht {
        display: flex;
        flex-direction: column;
        gap: 20px;
        --inhalt-breite: 720px;
        padding-top: 16px;
        padding-bottom: 32px;
      }
      .laedt, .zur-suche { align-self: center; }
      .laedt { padding: 24px 0; }
      .oben { display: flex; flex-direction: column; gap: 12px; }
      /* Abstands-Review 20.12.2026 (Befund 8): Zitat 8 unter der Meta-Zeile, 32 vor dem Inhalt */
      .kopf { display: flex; flex-direction: column; gap: 8px; margin-bottom: 20px; }
      .kopf-art { margin: 0; color: var(--text-leise); display: flex; gap: 8px; flex-wrap: wrap; align-items: baseline; }
      .kopf-suche { font-size: 0.875rem; }
      .kopf-titel { margin: 0; font-size: 1.5rem; line-height: 1.3; }
      .kopf-titel:focus-visible { outline: 3px solid var(--text); outline-offset: 4px; }
      .abschnitt { margin: 0 0 8px; font-family: inherit; font-style: normal; font-size: 1.125rem; font-weight: 600; }
      .beste { display: flex; flex-direction: column; gap: 12px; }
      app-beitragskarte { display: block; width: 100%; max-width: 560px; }
      .weitere ul { margin: 0; padding: 0; list-style: none; }
      .weitere-zeile {
        display: flex; gap: 10px; align-items: center; min-height: 44px; padding: 6px 8px;
        border-radius: 10px; color: var(--text); text-decoration: none;
      }
      .weitere-zeile:focus-visible { outline: 3px solid var(--text); }
      .w-titel { flex: 1; }
      .w-meta { color: var(--text-leise); font-size: 0.875rem; white-space: nowrap; }
      .hinweis-links { margin: 0; display: flex; flex-direction: column; gap: 8px; align-items: flex-start; }
      .hinweis { margin: 0; color: var(--text-leise); text-align: center; }
      @media (max-width: 599px) {
        .kopf-titel { font-size: 1.25rem; }
      }
      /* Desktop: links die Karte, rechts Analyse und Metainfos, das Netz darunter vollbreit */
      @media (min-width: 1024px) {
        /* Abnahme Runde 2 (20.12.2026): über 120–1320 wie Ergebnis und Meine Antworten */
        .aussage-ansicht { --inhalt-breite: 1200px; }
        /* Befund 6 und 7: zwei gleiche Spalten mit 48 Abstand, die Karte füllt ihre Spalte; rechts
           innen 16, vor „Weitere Antworten“ 32 */
        .oben {
          display: grid;
          grid-template-columns: minmax(0, 1fr) minmax(0, 1fr);
          grid-template-rows: auto auto auto auto 1fr;
          grid-template-areas:
            'kopf kopf'
            'beste merkmale-aussage'
            'beste merkmale-beste'
            'beste weitere'
            'beste .';
          column-gap: var(--abstand-abschnitt);
          row-gap: 16px;
          align-items: start;
        }
        .kopf { grid-area: kopf; margin-bottom: 16px; }
        app-beitragskarte { max-width: none; }
        /* Die volle Karte ist sonst 450 breit (beitragskarte .karte--voll) */
        app-beitragskarte ::ng-deep .karte--voll { width: 100%; }
        .weitere { margin-top: 16px; }
        .merkmale-aussage { grid-area: merkmale-aussage; }
        .beste { grid-area: beste; }
        .merkmale-beste { grid-area: merkmale-beste; }
        .weitere { grid-area: weitere; }
      }
    `,
  ],
})
export class AussageAnsichtComponent implements OnInit {
  zustand: Zustand = 'laedt';
  netz: AussageNetz | null = null;
  karte: KartenDaten | null = null;
  zentrum: NetzZentrum | null = null;
  aussageMerkmale: Merkmal[] = [];
  besteMerkmale: Merkmal[] = [];

  @ViewChild('kopf', { read: ElementRef }) kopf?: ElementRef<HTMLElement>;

  readonly nichtVerfuegbar = AUSSAGE_NICHT_VERFUEGBAR;
  readonly nichtAnzeigbar = AUSSAGE_NICHT_ANZEIGBAR;
  readonly suche = ROUTES.SEARCH;
  readonly ergebnisse = ROUTES.RESULT;
  readonly nutzungAb = NUTZUNG_AB;
  readonly beitragPfad = ROUTES.BEITRAG;

  constructor(
    private route: ActivatedRoute,
    private nachbarn: NachbarnService,
    private contentService: ContentService,
    private logger: LoggingService,
    private cdr: ChangeDetectorRef,
    private destroyRef: DestroyRef,
  ) {
    destroyRef.onDestroy(() => this.blockiert.seiteMelden(this, []));
    const blockieren = inject(BlockierenService);
    let stand = blockieren.geaendert();
    effect(() => {
      const neu = blockieren.geaendert();
      if (neu !== stand) {
        stand = neu;
        untracked(() => {
          this.nachbarn.leeren();
          if (this.netz) {
            // Zeilen, Knoten und Karte der Person gehen gleich, nicht erst mit der Antwort
            const weg = this.blockiert.ausgeblendet();
            this.uebernehmen(aussageNetzOhne(this.netz, weg), this.karte && weg.has(this.karte.id) ? null : this.karte);
          }
          if (this.netz || this.zustand === 'laedt') {
            // Beim ersten Laden und während eines Wechsels gilt das neue Holen ihnen: nicht still, sonst
            // blieben sie bei einem Fehler hängen
            this.nochmal$.next(!!this.netz && !this.wechselt);
          }
        });
      }
    });
  }

  /** Nach dem Blockieren oder Aufheben: dieselbe Aussage still neu holen. */
  private readonly nochmal$ = new Subject<boolean>();

  private readonly netzStand = inject(NetzStandService);
  private readonly ablage = inject(VorabAblage);
  private readonly blockiert = inject(BlockiertAusblenden);
  /** Ein Wechsel im Netz laeuft: alter Inhalt steht noch (aria-busy). */
  wechselt = false;

  ngOnInit(): void {
    let erstes = true;
    this.route.paramMap
      .pipe(
        map((params) => params.get('id') ?? ''),
        tap(() => {
          // Beim Wechsel zu einer anderen Aussage (im Netz, ueber Liste, Weg oder Zurueck/Vor)
          // bleibt die alte stehen, bis die neue da ist: kein Neuladen, das Netz gleitet weiter.
          // Meist ist sie schon da (netz-vorab.ts); ohne Inhalt zuvor mit Ladekreis.
          if (this.netz) {
            this.wechselt = true;
          } else {
            this.zustand = 'laedt';
            this.netz = null;
            this.karte = null;
          }
          this.cdr.markForCheck();
        }),
        switchMap((id) =>
          this.nochmal$.pipe(
            startWith(false),
            switchMap((still) =>
              this.laden(id).pipe(
                // Scheitert das stille Neuholen, bleibt die Seite, wie sie ist; war die beste Antwort
                // blockiert, lädt sie die Karte der nächsten
                map((stand): Stand => (still && stand.zustand !== 'da' ? { zustand: 'da', netz: this.netz } : stand)),
                switchMap((stand) => this.besteLaden(stand)),
                map((stand) => ({ ...stand, still })),
              ),
            ),
          ),
        ),
        takeUntilDestroyed(this.destroyRef),
      )
      .subscribe(({ zustand, netz, karte: geholt, still }) => {
        // Scheitert beim stillen Neuholen nur die beste Antwort und ist sie noch dieselbe, bleibt ihre Karte
        const karte = geholt ?? (still && this.karte?.id === netz?.antworten[0]?.id ? this.karte : null);
        this.wechselt = false;
        this.zustand = zustand;
        this.uebernehmen(netz, karte);
        // Nach einem Sprung geht der Fokus auf den neuen Kopf, nicht beim ersten Laden und nicht,
        // wenn er im Netz steht (dort bleibt er auf dem Knoten, der in die Mitte gerueckt ist)
        // Erst nach dem Zeichnen pruefen: Hat die neue Aussage kein Netz, ist der Knoten weg.
        // Ohne zu rollen: Das Netz bleibt im Blick, Zurueck/Vor behaelt die Rollposition.
        if (!erstes && !still && netz) {
          setTimeout(() => {
            if (!this.fokusImNetz()) {
              this.kopf?.nativeElement.focus({ preventScroll: true });
            }
          });
        }
        erstes = false;
      });
  }

  /** Was die Seite zeigt: Aussage, Karte, Merkmale und Netz. */
  private uebernehmen(netz: AussageNetz | null, karte: KartenDaten | null): void {
    this.netz = netz;
    this.karte = karte;
    this.zentrum = netz
      ? { id: netz.aussage.id, art: 'aussage', text: netz.aussage.text, motiv: netz.aussage.themen[0]?.motiv ?? null }
      : null;
    this.aussageMerkmale = netz
      ? aussageMerkmale(netz.aussage.text, netz.aussage.themen, netz.antworten.length, netz.gesucht, netz.mehr_antworten)
      : [];
    this.besteMerkmale = karte ? beitragMerkmale(karte) : [];
    this.netzZeigen(netz);
    // Damit „Person blockieren“ auch Zeilen und Knoten ohne Karte mitnimmt
    this.blockiert.seiteMelden(this, netz ? netzBeitraege(netz.nachbarn, netz.antworten) : []);
    this.cdr.markForCheck();
  }

  private fokusImNetz(): boolean {
    return typeof document !== 'undefined' && !!document.activeElement?.closest('app-netz');
  }

  fokusKopf(): void {
    this.kopf?.nativeElement.focus({ preventScroll: false });
  }

  /** Das Netz zeichnet der Rahmen; die Seite sagt ihm, was es zeigt (oder dass es keins gibt). */
  private netzZeigen(netz: AussageNetz | null): void {
    if (!netz?.nachbarn.length || !this.zentrum) {
      this.netzStand.leeren();
      return;
    }
    this.netzStand.zeigen({
      zentrum: this.zentrum,
      nachbarn: netz.nachbarn,
      paare: netz.paare,
      antworten: netz.antworten,
      ranken: false,
      zumKopf: () => this.fokusKopf(),
    });
  }

  /** Zeile der Liste unter Zeiger oder Fokus: denselben Punkt im Netz hervorheben. */
  markieren(id: string | null): void {
    this.netzStand.markiert.set(id);
  }

  nachId(_: number, a: NetzAntwort): string {
    return a.id;
  }

  emoji(typ: string): string {
    return typEmoji(typ);
  }

  label(typ: string): string {
    return typLabel(typ);
  }

  private laden(id: string): Observable<Stand> {
    return this.nachbarn.aussage(id).pipe(
      map((netz) => ({ zustand: (netz ? 'da' : 'nichtDa') as Zustand, netz })),
      catchError((fehler: HttpErrorResponse) => {
        if (fehler?.status === 404 || fehler?.status === 422) {
          return of({ zustand: 'nichtDa' as Zustand, netz: null });
        }
        this.logger.warn('Aussage zur Adresse nicht ladbar', fehler);
        return of({ zustand: 'stoerung' as Zustand, netz: null });
      }),
    );
  }

  private besteLaden(stand: Stand): Observable<Stand & { karte: KartenDaten | null }> {
    const beste = stand.netz?.antworten[0];
    if (!beste) {
      return of({ ...stand, karte: null });
    }
    return (this.ablage.nehmen(beste.id) ?? this.contentService.beitragLaden(beste.id)).pipe(
      map((beitrag) => ({ ...stand, karte: ausEinzelansicht(beitrag) })),
      catchError(() => of({ ...stand, karte: null })),
    );
  }
}
