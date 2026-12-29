import { HttpErrorResponse } from '@angular/common/http';
import { ChangeDetectionStrategy, Component, OnInit, inject, signal } from '@angular/core';
import { MatButtonModule } from '@angular/material/button';
import { Router, RouterLink } from '@angular/router';

import { UebungWunschService, UebungWunschStand } from '../services/uebung-wunsch.service';
import { ROUTES } from '../shared/constants/app.constants';
import * as T from './haeppchen-texte';

/**
 * Was unter dem Satz der leeren Übungs-Seite steht (Maintainer 22.12.2026): der Knopf
 * „Das will ich“, die Zahl erst ab fünf und der leise Weg zum Mitschreiben. Lässt sich der
 * Stand nicht lesen, steht stattdessen der Knopf „Mitschreiben“ da. Ohne Konto führt
 * „Das will ich“ zur Anmeldung und zurück auf diese Seite.
 */
@Component({
  selector: 'app-das-will-ich',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [MatButtonModule, RouterLink],
  template: `
    @if (stand(); as s) {
      <button type="button" class="will hover-knopf" data-testid="das-will-ich"
              [attr.aria-pressed]="s.angemeldet ? s.meine : null" [attr.aria-disabled]="laeuft() || null"
              (click)="tippen(s)">
        @if (s.meine) {<span aria-hidden="true">✓ </span>}{{ T.DAS_WILL_ICH }}
      </button>
      <p class="speichern" data-testid="wunsch-speichern">{{ T.WUNSCH_SPEICHERN }} <a routerLink="/datenschutz" fragment="das-will-ich">Datenschutz</a></p>
      <p class="zahl" role="status" data-testid="wunsch-zahl">{{ zeile(s) }}</p>
      @if (fehler()) {
        <p class="fehler" role="alert">{{ T.WUNSCH_FEHLER }}</p>
      }
      <a class="bis-dahin" data-testid="zum-mitschreiben" [routerLink]="mitschreiben">{{ T.BIS_DAHIN }}</a>
    } @else {
      <!-- Solange der Stand lädt oder nicht zu lesen ist -->
      <a mat-flat-button color="primary" class="gross" data-testid="zum-mitschreiben" [routerLink]="mitschreiben">{{ T.ZUM_MITSCHREIBEN }}</a>
    }
  `,
  styles: [
    `
      :host { display: flex; flex-direction: column; align-items: flex-start; gap: 12px; }
      .gross { min-height: 52px; font-size: 18px; border-radius: 12px; }
      .will { min-height: 52px; padding: 0 16px; border: 2px solid var(--primaer); border-radius: 8px;
        background: var(--primaer); color: #fff; font: 700 18px PTSans, sans-serif; cursor: pointer; }
      /* Gewählt: nur noch Rand (im Dunkeln Neongelb), kein zweiter voller Knopf */
      .will[aria-pressed='true'] { background: transparent; border-color: var(--akzent-tanne); color: var(--text); }
      .will:focus-visible { outline: 2px solid var(--akzent-tanne); outline-offset: 2px; }
      .zahl { margin: 0; color: var(--text-leise); font-size: var(--schrift-text); }
      .speichern { margin: 0; color: var(--text-leise); font-size: var(--schrift-text); }
      .speichern a { color: var(--akzent-schrift); text-decoration: underline; }
      .fehler { margin: 0; color: var(--text); }
      .bis-dahin { display: inline-flex; align-items: center; min-height: 44px; margin-top: 12px;
        color: var(--akzent-schrift); text-decoration: underline; }
    `,
  ],
})
export class DasWillIchComponent implements OnInit {
  private readonly service = inject(UebungWunschService);
  private readonly router = inject(Router);

  readonly T = T;
  readonly mitschreiben = ROUTES.MITSCHREIBEN;
  /** undefined: noch nicht bekannt; null: nicht zu lesen oder keine Stimmen mehr. Beides zeigt „Mitschreiben“. */
  readonly stand = signal<UebungWunschStand | null | undefined>(undefined);
  readonly laeuft = signal(false);
  readonly fehler = signal(false);

  ngOnInit(): void {
    this.service.stand().subscribe((stand) => this.stand.set(stand));
  }

  /** Die Zahl (erst ab fünf, sonst schickt der Server keine) und der Hinweis zur Rücknahme. */
  zeile(stand: UebungWunschStand): string {
    return [stand.anzahl === null ? '' : T.wollenDas(stand.anzahl), stand.meine ? T.NOCH_MAL_TIPPEN : ''].filter(Boolean).join(' ');
  }

  tippen(stand: UebungWunschStand): void {
    if (!stand.angemeldet) {
      void this.router.navigate([ROUTES.LOGIN], { queryParams: { returnUrl: this.router.url } });
      return;
    }
    if (this.laeuft()) {
      return;
    }
    this.laeuft.set(true);
    this.fehler.set(false);
    this.service.setzen(!stand.meine).subscribe({
      next: (neu) => {
        this.stand.set(neu);
        this.laeuft.set(false);
      },
      error: (e: HttpErrorResponse) => {
        // 404: Inzwischen wirkt das Einreichen, der Server nimmt keine Stimme mehr an
        if (e.status === 404) {
          this.stand.set(null);
        } else {
          this.fehler.set(true);
        }
        this.laeuft.set(false);
      },
    });
  }
}
