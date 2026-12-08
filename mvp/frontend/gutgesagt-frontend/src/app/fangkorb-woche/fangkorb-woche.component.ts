import { ChangeDetectionStrategy, Component, DestroyRef, computed, inject, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { toSignal } from '@angular/core/rxjs-interop';
import { distinctUntilChanged, map } from 'rxjs/operators';

import { AuthService } from '../auth/auth.service';
import { ContentRefreshService } from '../services/content-refresh.service';
import { ContentService, FangkorbWoche, GrobeZahl } from '../services/content.service';
import { ROUTES } from '../shared/constants/app.constants';
import { KETTEN_ICONS } from '../shared/fangkorb-texte';
import { AUS_NACHLADEN_MS, nachladeStrom } from '../shared/selbst-nachladen';

/** Eine grobe Zahl als Text: „einige“, „3“, „rund 10“; ohne Wert (keine) null. */
export function grobeZahlText(zahl: GrobeZahl): string | null {
  switch (zahl.art) {
    case 'einige':
      return 'einige';
    case 'genau':
      return `${zahl.zahl}`;
    case 'rund':
      return `rund ${zahl.zahl}`;
    default:
      return null;
  }
}

/**
 * Der Satz des Kastens; ohne Einwuerfe in dieser Woche null (dann gibt es keinen Kasten).
 * „einige“ liest sich im Satz holprig (UX-Blick 08.12.2026): Sind beide Zahlen „einige“,
 * sagt er ohne Zahl „neue Einwürfe“, ist nur `warten` „einige“, heisst es „ein paar davon“.
 */
export function fangkorbSatz(woche: FangkorbWoche): string | null {
  const gefangen = grobeZahlText(woche.gefangen);
  if (gefangen === null) {
    return null;
  }
  const warten = woche.warten.art === 'einige' ? 'ein paar' : grobeZahlText(woche.warten);
  if (woche.gefangen.art === 'einige' && warten !== null) {
    return 'Diese Woche sind neue Einwürfe im Fangkorb, ein paar warten noch auf einen Beitrag.';
  }
  const rest = warten === null ? 'keiner wartet mehr auf einen Beitrag' : `${warten} davon warten noch auf einen Beitrag`;
  return `Diese Woche ${gefangen} Einwürfe im Fangkorb, ${rest}.`;
}

/**
 * Der Anstoss bei leerem Fangkorb (UX-Blick 08.12.2026), nur mit Konto: Besucher koennen nicht
 * einwerfen, fuer sie gibt es ohne Einwuerfe weiter keinen Kasten.
 */
export const LEER_SATZ = 'Gerade nichts drin. Was ist dir diese Woche begegnet?';

/**
 * „Fangkorb diese Woche“ oben auf der Startseite (Platz: search-view.component.html): ein
 * Lebenszeichen des Fangkorbs, auch ohne Konto. Nur grobe Zahlen und Themen ab drei
 * Einwuerfen, keine Saetze, Zitate, Links oder Namen aus Einwuerfen (Jura-Grenze
 * 07.12.2026). Mit Konto fuehrt der Kasten zum Fangkorb, ohne Konto sagt er nur, dass
 * man mit Konto mithilft. Ohne Einwuerfe in dieser Woche gibt es den Kasten nur mit Konto,
 * als kleinen Anstoss zum Einwerfen (LEER_SATZ), an derselben Stelle und mit nur einem Link.
 *
 * Laedt selbst nach (selten, die Zahlen sind grob) und nach eigenen Handlungen
 * (ContentRefreshService); ein Fehler laesst den Kasten weg, der naechste Takt versucht es neu.
 */
@Component({
  selector: 'app-fangkorb-woche',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [RouterLink],
  template: `
    @if (sichtbar(); as w) {
      <section class="fangkorb-woche" aria-labelledby="fangkorb-woche-titel" data-testid="fangkorb-woche">
        <h3 id="fangkorb-woche-titel" class="fangkorb-woche-titel">
          <span class="fangkorb-woche-icon" aria-hidden="true">{{ icon }}</span>
          Im Fangkorb diese Woche
        </h3>
        <p class="fangkorb-woche-satz" data-testid="fangkorb-woche-satz">{{ w.satz }}</p>
        @if (w.themen.length > 0) {
          <ul class="fangkorb-woche-themen" aria-label="Themen dieser Woche">
            @for (thema of w.themen; track thema.schluessel) {
              <li class="thema-marke" data-testid="fangkorb-woche-thema">
                @if (thema.motiv) {
                  <img class="thema-motiv" [src]="thema.motiv" alt="" aria-hidden="true" width="16" height="16">
                }
                <!-- Fuer Screenreader „Klima: rund 10 Einwürfe“ statt „Klimarund 10“ (WCAG 1.3.1).
                     Unter 10 kommt keine Zahl (Jura 08.12.2026): sichtbar nur das Thema,
                     vorgelesen „Klima: einige Einwürfe“ -->
                @if (thema.anzahl.art === 'einige') {
                  {{ thema.name }}<span class="visually-hidden">: einige Einwürfe</span>
                } @else {
                  {{ thema.name }}<span class="visually-hidden">: </span><span class="thema-anzahl">{{ thema.text }}</span><span class="visually-hidden"> Einwürfe</span>
                }
              </li>
            }
          </ul>
        }
        @if (anonym()) {
          <p class="fangkorb-woche-konto" data-testid="fangkorb-woche-konto">Mit Konto machst du Beiträge daraus.</p>
        } @else if (w.leer) {
          <a class="fangkorb-woche-link" [routerLink]="einwerfenPfad" data-testid="fangkorb-woche-einwerfen">Einwerfen</a>
        } @else {
          <a class="fangkorb-woche-link" [routerLink]="fangkorbPfad" data-testid="fangkorb-woche-link">Zum Fangkorb</a>
        }
      </section>
    }
  `,
  styles: [
    `
      :host {
        display: block;
      }

      /* Kanten wie „Seit deinem letzten Besuch“: 16 px Einzug, ab 752 px die 720er-Spalte */
      .fangkorb-woche {
        margin: var(--spacing-lg, 24px) max(var(--spacing-md, 16px), calc((100% - var(--lesespalte, 720px)) / 2)) 0;
        padding: var(--spacing-md, 16px) var(--spacing-lg, 24px);
        border: 2px solid var(--kachel-rand, var(--linie-tanne));
        border-radius: 12px;
        background: var(--karte-kommentar, var(--flaeche));
        color: var(--text);
      }

      .fangkorb-woche-titel {
        display: flex;
        align-items: center;
        gap: var(--spacing-sm, 8px);
        margin: 0 0 var(--spacing-sm, 8px);
        font-size: 18px;
      }

      .fangkorb-woche-satz {
        margin: 0 0 var(--spacing-sm, 8px);
        font-size: 16px;
      }

      .fangkorb-woche-themen {
        display: flex;
        flex-wrap: wrap;
        gap: 6px;
        margin: 0 0 var(--spacing-sm, 8px);
        padding: 0;
        list-style: none;
      }

      /* Wie die Themen an der Aussage: ruhig im Hellgruen, 8,2:1 hell, 11,8:1 dunkel */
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

      .thema-anzahl {
        margin-left: 4px;
        font-weight: 600;
      }

      .fangkorb-woche-konto {
        margin: 0;
        color: var(--text-leise);
        font-size: 14px;
      }

      .fangkorb-woche-link {
        display: inline-flex;
        align-items: center;
        min-height: 44px;
        color: var(--primaer-text);
        font-weight: 500;
        text-decoration: underline;
        text-underline-offset: 3px;
      }
    `,
  ],
})
export class FangkorbWocheComponent {
  private readonly service = inject(ContentService);
  private readonly woche = signal<FangkorbWoche | null>(null);

  protected readonly icon = KETTEN_ICONS.fangkorb;
  protected readonly fangkorbPfad = ROUTES.RAW_INPUT_LIST;
  protected readonly einwerfenPfad = ROUTES.RAW_INPUT;
  protected readonly anonym = toSignal(
    inject(AuthService).userInfo$.pipe(
      // Bis die Anmeldepruefung antwortet (userInfo$ startet mit null): wie ohne Konto,
      // damit Besucher nicht kurz „Zum Fangkorb“ sehen
      map((info) => info?.isAuthenticated !== true),
      distinctUntilChanged(),
    ),
    { initialValue: true },
  );

  /** Was der Kasten zeigt; ohne Einwuerfe mit Konto den Anstoss, ohne Konto null. */
  readonly sichtbar = computed(() => {
    const woche = this.woche();
    if (!woche) {
      return null;
    }
    const satz = fangkorbSatz(woche);
    if (satz === null) {
      return this.anonym() ? null : { leer: true, satz: LEER_SATZ, themen: [] };
    }
    return {
      leer: false,
      satz,
      themen: woche.themen.map((thema) => ({ ...thema, text: grobeZahlText(thema.anzahl) ?? '' })),
    };
  });

  constructor() {
    const abo = nachladeStrom(() => this.service.getFangkorbWoche(), {
      ms: AUS_NACHLADEN_MS,
      sofort: true,
      anstoss$: inject(ContentRefreshService).refresh$,
    }).subscribe((lauf) => {
      // Beiwerk der Startseite: nach einem Fehler kein Kasten, der naechste Takt versucht es neu
      this.woche.set(lauf.fehler === null ? lauf.daten : null);
    });
    inject(DestroyRef).onDestroy(() => abo.unsubscribe());
  }
}
