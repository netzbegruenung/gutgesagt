import { ChangeDetectionStrategy, Component, computed, inject } from '@angular/core';
import { toObservable, toSignal } from '@angular/core/rxjs-interop';
import { RouterLink } from '@angular/router';
import { of } from 'rxjs';
import { catchError, filter, map, switchMap, take } from 'rxjs/operators';

import { AuthService } from '../auth/auth.service';
import { FunktionenService } from '../services/funktionen.service';
import { SpielgefuehlService } from '../services/spielgefuehl.service';
import { ROUTES } from '../shared/constants/app.constants';
import { NACH_UND_NACH_SCHALTER } from '../shared/nach-und-nach';
import * as T from './haeppchen-texte';

export const FORTSCHRITT_ZEILE_SCHALTER = 'fortschritt_zeile';

/**
 * Stille Zeile nach der ersten geschafften Übung (Schalter `fortschritt_zeile` oder
 * `nach_und_nach`, Maintainer 23.12.2026): „Punkte sammeln, nur für dich?“. Nur ein Link zur Spielgefühl-Frage auf
 * „Fortschritt“; eingewilligt wird erst dort, mit dem vorhandenen Wortlaut und ohne Vorauswahl.
 *
 * Nur für Angemeldete, die noch keine Stufe gewählt haben: Auch „Aus“ ist eine Antwort, danach
 * kommt die Zeile nicht wieder. Ob es die erste Übung ist, weiß die Übungsseite aus dem
 * vorhandenen Eintrag `gutgesagt-haeppchen`; hier wird nichts gespeichert. Bei einem Fehler
 * steht nichts da.
 */
@Component({
  selector: 'app-fortschritt-zeile',
  standalone: true,
  imports: [RouterLink],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @if (sichtbar()) {
      <p class="fortschritt-zeile" data-testid="fortschritt-zeile">
        <a [routerLink]="fortschritt">{{ T.PUNKTE_SAMMELN }}</a>
        <span>{{ T.PUNKTE_FREIWILLIG }}</span>
      </p>
    }
  `,
  styles: `
    .fortschritt-zeile {
      display: flex;
      flex-direction: column;
      align-items: center;
      margin: 0;
      color: var(--text-leise);
      font-size: var(--schrift-text);
      text-align: center;
    }

    .fortschritt-zeile a {
      display: inline-flex;
      align-items: center;
      min-height: 44px;
      color: var(--text);
    }

    /* Rückt in die Tippfläche des Links, damit beides bei 360 × 740 über der Leiste steht */
    .fortschritt-zeile span {
      margin-top: -12px;
      pointer-events: none;
    }
  `,
})
export class FortschrittZeileComponent {
  readonly T = T;
  readonly fortschritt = ROUTES.FORTSCHRITT;

  private readonly spielgefuehl = inject(SpielgefuehlService);
  private readonly funktionen = inject(FunktionenService);
  private readonly zeileAn = this.funktionen.an(FORTSCHRITT_ZEILE_SCHALTER);
  private readonly nachUndNach = this.funktionen.an(NACH_UND_NACH_SCHALTER);
  private readonly angemeldet = toSignal(inject(AuthService).userInfo$.pipe(map((info) => !!info?.isAuthenticated)), {
    initialValue: false,
  });
  private readonly darf = computed(() => (this.zeileAn() || this.nachUndNach()) && this.angemeldet());
  /** Noch nie geantwortet; gefragt erst mit Schalter und Anmeldung. Ohne Stand (Fehler, nicht angeboten) false. */
  private readonly offen = toSignal(
    toObservable(this.darf).pipe(
      filter((darf) => darf),
      take(1),
      // Immer frisch: Eine Wahl auf einem anderen Gerät gilt auch hier
      switchMap(() => this.spielgefuehl.laden(true)),
      map((stand) => !!stand && stand.stufe === null),
      catchError(() => of(false)),
    ),
    { initialValue: false },
  );

  readonly sichtbar = computed(() => this.darf() && this.offen());
}
