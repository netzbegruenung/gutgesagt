import { ChangeDetectionStrategy, Component, ElementRef, OnInit, computed, effect, inject, signal, viewChild } from '@angular/core';
import { Router } from '@angular/router';
import { MatSnackBar } from '@angular/material/snack-bar';
import { Observable } from 'rxjs';
import { map } from 'rxjs/operators';
import {
  Art9EinwilligungService,
  beitragenFrei,
  einwilligungFehlt,
  zurEinwilligungFuehren,
  zurEinwilligungUmleiten,
} from '../services/art9-einwilligung.service';
import { CommentaryService } from '../services/commentary.service';
import { EinwurfService } from '../services/einwurf.service';
import { Cc0HinweisComponent } from '../shared/cc0-hinweis/cc0-hinweis.component';
import { ZWECK_STANDARD } from '../shared/zweck-stil';
import { ProbeService } from './probe.service';
import { Probe } from './probe-speicher';
import { PROBE_TEXTE, uebernahmeWortlaut } from './probe-texte';
import { BEISPIEL_AUSSAGE } from './probe-beispiele';

/**
 * Nach dem Anmelden (Jura-Akte 09.12.2026, Bedingung 5): Erst kommen die Einwilligungen wie
 * heute, ohne Hinweis auf den Entwurf (die App leitet wie immer auf /einwilligung). Danach je
 * Entwurf der volle Text mit „Veröffentlichen“ und „Verwerfen“, gleich gewichtet; nichts
 * geschieht von selbst. Wer ohne Art.-9-Einwilligung weitergeht, veröffentlicht nichts: Die
 * Probe wird gelöscht.
 */
@Component({
  selector: 'app-probe-uebernehmen',
  standalone: true,
  imports: [Cc0HinweisComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="spalte">
      @if (bereit() && aktuell(); as p) {
        @if (gesamt() > 1) {
          <p class="schritt-zahl">{{ gesamt() - probe.proben().length + 1 }} von {{ gesamt() }}</p>
        }
        <h2 class="titel" tabindex="-1" #titel>{{ wortlaut().frage }}</h2>
        <article class="karte probe" data-testid="probe-entwurf">
          @if (p.art === 'kommentar') {
            <div class="kk"><span class="typ" aria-hidden="true">💬</span>
              <div><span class="tag"><span aria-hidden="true">👁</span> Entwurf</span><h3>{{ p.titel }}</h3></div>
            </div>
            <span class="siegel-platz leer" role="img" aria-label="Noch kein Siegel"></span>
            <p class="satz"><span class="visually-hidden">Antwort auf: </span><em>„{{ aussage }}“</em></p>
            <p class="satz">{{ p.text }}</p>
          } @else {
            <div class="kk"><span class="typ" aria-hidden="true">🧺</span>
              <div><span class="tag"><span aria-hidden="true">👁</span> Entwurf</span><h3>{{ p.hinweis || p.link }}</h3></div>
            </div>
            <span class="siegel-platz leer" role="img" aria-label="Noch kein Siegel"></span>
            @if (p.hinweis && p.link) { <p class="satz">{{ p.link }}</p> }
          }
        </article>
        @if (vorhanden()) {
          <p class="h-satz" role="status">So einen Kommentar gibt es schon.</p>
        }
        @if (fehler()) {
          <p class="fehler" role="alert">Das hat nicht geklappt. Versuch es noch einmal.</p>
        }
        <p appCc0Hinweis class="cc0"></p>
        <div class="h-knoepfe">
          <button type="button" class="h-knopf" data-testid="probe-veroeffentlichen" [disabled]="laeuft()" (click)="veroeffentlichen(p)">
            {{ vorhanden() ? 'Trotzdem veröffentlichen' : wortlaut().tun }}
          </button>
          <button type="button" class="h-knopf" data-testid="probe-entwurf-verwerfen" [disabled]="laeuft()" (click)="verwerfen(p)">{{ texte.verwerfen }}</button>
        </div>
      }
    </div>
  `,
  styleUrl: './probe.css',
})
export class ProbeUebernehmenComponent implements OnInit {
  protected readonly probe = inject(ProbeService);
  private readonly einwilligung = inject(Art9EinwilligungService);
  private readonly commentary = inject(CommentaryService);
  private readonly einwurf = inject(EinwurfService);
  private readonly router = inject(Router);
  private readonly snackBar = inject(MatSnackBar);
  private readonly titel = viewChild<ElementRef<HTMLElement>>('titel');

  protected readonly texte = PROBE_TEXTE;
  protected readonly aussage = BEISPIEL_AUSSAGE;
  protected readonly bereit = signal(false);
  protected readonly laeuft = signal(false);
  protected readonly fehler = signal(false);
  /** ID eines sehr ähnlichen vorhandenen Kommentars; dann heißt der Knopf „Trotzdem veröffentlichen“. */
  protected readonly vorhanden = signal<string | null>(null);
  protected readonly gesamt = signal(0);
  private veroeffentlicht = 0;

  protected readonly aktuell = computed<Probe | null>(() => this.probe.proben()[0] ?? null);
  protected readonly wortlaut = computed(() => {
    const p = this.aktuell();
    return p ? uebernahmeWortlaut(p) : { frage: '', tun: '' };
  });

  constructor() {
    // Neuer Entwurf: Fokus auf seine Frage
    effect(() => {
      if (this.bereit() && this.aktuell()) {
        queueMicrotask(() => this.titel()?.nativeElement.focus({ preventScroll: true }));
      }
    });
  }

  ngOnInit(): void {
    if (this.probe.proben().length === 0) {
      this.probe.verwerfen();
      this.router.navigateByUrl('/search');
      return;
    }
    this.gesamt.set(this.probe.proben().length);
    this.einwilligung.stand().subscribe({
      next: (stand) => {
        if (beitragenFrei(stand)) {
          this.bereit.set(true);
        } else if (zurEinwilligungUmleiten(stand)) {
          // Erst die Einwilligungen wie heute; die Seite kommt danach über returnUrl wieder.
          zurEinwilligungFuehren(this.router);
        } else {
          this.ohneEinwilligungBeenden();
        }
      },
      // Stand nicht abrufbar: zeigen; ohne Einwilligung sperrt der Server und die App führt hin.
      error: () => this.bereit.set(true),
    });
  }

  veroeffentlichen(p: Probe): void {
    this.laeuft.set(true);
    this.fehler.set(false);
    this.anfrage(p).subscribe({
      next: (antwort) => {
        this.laeuft.set(false);
        if (antwort.vorhanden) {
          this.vorhanden.set(antwort.vorhanden);
          return;
        }
        this.veroeffentlicht += 1;
        this.erledigt(p);
      },
      error: (e: unknown) => {
        this.laeuft.set(false);
        if (einwilligungFehlt(e)) {
          zurEinwilligungFuehren(this.router);
          return;
        }
        this.fehler.set(true);
      },
    });
  }

  verwerfen(p: Probe): void {
    this.erledigt(p);
  }

  private anfrage(p: Probe): Observable<{ vorhanden: string | null }> {
    if (p.art === 'kommentar') {
      const trotz = this.vorhanden();
      return this.commentary
        .addCommentary({
          commentary: { title: p.titel, text: p.text, zweck: ZWECK_STANDARD, references: [] },
          references: [],
          statement_text: BEISPIEL_AUSSAGE,
          ...(trotz ? { trotz_dublette_von: trotz } : {}),
        })
        .pipe(map((a) => ({ vorhanden: a.vorhanden ? a.id : null })));
    }
    return this.einwurf
      .einwerfen({ ...(p.link ? { url: p.link } : {}), ...(p.hinweis ? { content: p.hinweis } : {}), source_channel: 'web' })
      .pipe(map(() => ({ vorhanden: null })));
  }

  private erledigt(p: Probe): void {
    this.vorhanden.set(null);
    this.probe.erledigt(p.art);
    if (this.probe.proben().length > 0) return;
    if (this.veroeffentlicht > 0) {
      this.router.navigateByUrl('/contributions');
      this.snackBar.open('Veröffentlicht.', undefined, { duration: 4000, politeness: 'polite' });
    } else {
      this.router.navigateByUrl('/search');
      this.snackBar.open(PROBE_TEXTE.geloescht, undefined, { duration: 4000, politeness: 'polite' });
    }
  }

  private ohneEinwilligungBeenden(): void {
    this.probe.verwerfen();
    this.router.navigateByUrl('/search');
    this.snackBar.open(PROBE_TEXTE.nichtsVeroeffentlicht, undefined, { duration: 5000, politeness: 'polite' });
  }
}
