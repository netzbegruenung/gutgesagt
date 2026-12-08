import { ChangeDetectionStrategy, Component, DestroyRef, inject, signal } from '@angular/core';
import { of } from 'rxjs';
import { switchMap } from 'rxjs/operators';

import { ContentRefreshService } from '../services/content-refresh.service';
import { ContentService, FeedSatz } from '../services/content.service';
import { FunktionenService } from '../services/funktionen.service';
import { ReportButtonComponent } from '../shared/components/report-button/report-button.component';
import { SATZ_MELDE_TYP, alterText } from '../shared/satz-feed-texte';
import { AUS_NACHLADEN_MS, nachladeStrom } from '../shared/selbst-nachladen';

/**
 * Satz-Feed (Glossar „Satz-Feed“) im Kasten „Im Fangkorb diese Woche“: Sätze, die ihre
 * Autorin mit „Ja, ohne Namen auf die Startseite“ freigegeben hat. Zeigt nur, was der
 * Dienst schickt: Satz, Themen, Netzwerk als Wort und grobes Alter, dazu „Melden“; keine
 * Namen, Links, Bilder oder Einwurf-Texte (Jura-Akte 08.12.2026).
 *
 * Hinter dem Schalter satz_feed: Ist er sicher aus, fragt die Karte den Endpunkt nicht und
 * zeigt nichts; der Kasten bleibt dann wie bisher bei den Zahlen. Lädt selbst nach.
 */
@Component({
  selector: 'app-satz-feed',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [ReportButtonComponent],
  template: `
    @if (saetze().length > 0) {
      <div class="satz-feed" data-testid="satz-feed">
        <h4 class="satz-feed-titel" id="satz-feed-titel">Gerade auf den Punkt gebracht</h4>
        <ul class="satz-feed-liste" aria-labelledby="satz-feed-titel">
          @for (s of saetze(); track s.id) {
            <li class="feed-satz" data-testid="feed-satz">
              <p class="feed-satz-text">{{ s.satz }}</p>
              <div class="feed-satz-zeile">
                @for (thema of s.themen; track thema.schluessel) {
                  <span class="thema-marke">
                    @if (thema.motiv) {
                      <img class="thema-motiv" [src]="thema.motiv" alt="" aria-hidden="true" width="16" height="16">
                    }
                    {{ thema.name }}
                  </span>
                }
                <span class="feed-satz-meta">
                  @if (s.netzwerk) {
                    {{ s.netzwerk }} ·
                  }
                  {{ alter(s.alter_tage) }}
                </span>
                <app-report-button class="feed-satz-melden" [contentId]="s.id" [contentType]="meldeTyp"></app-report-button>
              </div>
            </li>
          }
        </ul>
      </div>
    }
  `,
  styles: [
    `
      :host {
        display: block;
      }

      .satz-feed {
        margin: var(--spacing-sm, 8px) 0;
      }

      .satz-feed-titel {
        margin: 0 0 var(--spacing-sm, 8px);
        font-size: 15px;
        color: var(--text-leise);
        font-weight: 600;
      }

      .satz-feed-liste {
        display: flex;
        flex-direction: column;
        gap: var(--spacing-sm, 8px);
        margin: 0;
        padding: 0;
        list-style: none;
      }

      .feed-satz {
        padding: 8px 12px;
        border-left: 3px solid var(--akzent);
        border-radius: 4px;
        background: var(--mulde);
      }

      .feed-satz-text {
        margin: 0 0 4px;
        font-size: 16px;
        line-height: 1.4;
        font-weight: 500;
      }

      .feed-satz-zeile {
        display: flex;
        flex-wrap: wrap;
        align-items: center;
        gap: 6px;
      }

      /* Wie die Themen-Marken im Kasten darüber */
      .thema-marke {
        display: inline-flex;
        align-items: center;
        gap: 4px;
        font-size: 13px;
        line-height: 1.3;
        padding: 3px 10px;
        border-radius: 999px;
        background: var(--primaer-tint);
        color: var(--akzent-schrift);
      }

      .feed-satz-meta {
        font-size: 13px;
        color: var(--text-leise);
      }

      .feed-satz-melden {
        margin-left: auto;
      }
    `,
  ],
})
export class SatzFeedComponent {
  private readonly service = inject(ContentService);
  private readonly funktionen = inject(FunktionenService);
  readonly saetze = signal<FeedSatz[]>([]);
  protected readonly meldeTyp = SATZ_MELDE_TYP;
  protected readonly alter = alterText;

  constructor() {
    const abo = nachladeStrom(
      () =>
        this.funktionen
          .stand$('satz_feed')
          // Sicher aus: kein Abruf (Gateway-fail2ban, CODING_STANDARDS „Endpoints“)
          .pipe(switchMap((an) => (an === false ? of({ aktiv: false, saetze: [] }) : this.service.getSatzFeed()))),
      { ms: AUS_NACHLADEN_MS, sofort: true, anstoss$: inject(ContentRefreshService).refresh$ },
    ).subscribe((lauf) => {
      // Beiwerk: nach einem Fehler nichts zeigen, der nächste Takt versucht es neu
      this.saetze.set(lauf.fehler === null && lauf.daten?.aktiv ? lauf.daten.saetze : []);
    });
    inject(DestroyRef).onDestroy(() => abo.unsubscribe());
  }
}
