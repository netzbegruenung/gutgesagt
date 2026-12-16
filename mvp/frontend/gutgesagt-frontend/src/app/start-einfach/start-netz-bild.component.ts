import { ChangeDetectionStrategy, Component, DestroyRef, OnInit, inject, input, output, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { RouterLink } from '@angular/router';
import { of } from 'rxjs';
import { catchError, timeout } from 'rxjs/operators';

import { AussageNetz, NachbarnService, wegZu } from '../netz/netz';
import { NetzComponent } from '../netz/netz.component';
import { NetzAussage } from './community';
import { NETZ_ANSEHEN } from './start-einfach-texte';

/** Kommt das Netz bis dahin nicht, fällt der Abschnitt weg. */
export const NETZ_WARTEZEIT_MS = 8000;

/**
 * Das Netz einer Aussage als ruhiges Bild mit einem Knopf zur Aussageseite (StartNetzComponent).
 * Ein Abruf, ohne Konto; Schalter `detail_netz` aus, Fehler oder keine Antwort melden `leer`. Für
 * Tastatur und Screenreader gibt es nur den Knopf, das Bild ist ihnen verborgen.
 */
@Component({
  selector: 'app-start-netz-bild',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [NetzComponent, RouterLink],
  template: `
    @if (netz(); as n) {
      <div class="abschluss">
        <a class="bild" [routerLink]="ziel(n)" tabindex="-1" aria-hidden="true" draggable="false">
          <app-netz [ruhig]="true" [zentrum]="{ id: n.aussage.id, art: 'aussage', text: n.aussage.text }"
                    [nachbarn]="n.nachbarn" [paare]="n.paare"/>
        </a>
        <a class="knopf" [routerLink]="ziel(n)" data-testid="start-netz-knopf">{{ text }}<span class="cdk-visually-hidden">: „{{ n.aussage.text }}“</span>
          <span aria-hidden="true">›</span></a>
      </div>
    }
  `,
  styles: `
    .abschluss {
      display: grid;
      justify-items: center;
      animation: start-netz-einblenden 0.6s ease-out;
    }
    .bild {
      display: block;
      width: 100%;
      color: inherit;
      text-decoration: none;
      cursor: pointer;
    }
    /* Bis an die Fensterkanten, wo main schmaler ist als das Fenster (wie .buehne in netz.component.css) */
    @media (min-width: 1400px) {
      .bild { width: 100vw; margin-inline: calc(50% - 50vw); }
    }
    .knopf {
      box-sizing: border-box;
      min-height: 44px;
      display: inline-flex;
      align-items: center;
      gap: 6px;
      padding: 8px 18px;
      border: 2px solid currentColor;
      border-radius: 12px;
      color: var(--primaer-text);
      font-size: var(--start-stufe-2, 17px);
      font-weight: 700;
      line-height: 1.3;
      text-decoration: none;
    }
    .knopf:hover { background: var(--mulde); }
    .knopf:focus-visible {
      outline: 3px solid var(--akzent-tanne);
      outline-offset: 4px;
    }
    @keyframes start-netz-einblenden {
      from { opacity: 0; }
    }
    @media (prefers-reduced-motion: reduce) {
      .abschluss { animation: none; }
    }
  `,
})
export class StartNetzBildComponent implements OnInit {
  readonly aussage = input.required<NetzAussage>();
  readonly leer = output<void>();

  readonly text = NETZ_ANSEHEN;
  readonly netz = signal<AussageNetz | null>(null);

  private readonly nachbarn = inject(NachbarnService);
  private readonly destroyRef = inject(DestroyRef);

  ngOnInit(): void {
    // vorab: ohne Sprung zur Anmeldung, und die Aussageseite nimmt die Antwort gleich danach ohne neuen Abruf
    this.nachbarn
      .vorab({ id: this.aussage().id, art: 'aussage' })
      .pipe(
        timeout(NETZ_WARTEZEIT_MS),
        catchError(() => of(null)),
        takeUntilDestroyed(this.destroyRef),
      )
      .subscribe((antwort) => {
        const netz = antwort as AussageNetz | null;
        if (netz?.nachbarn.some((n) => n.kante === 'antwort')) {
          this.netz.set(netz);
        } else {
          this.leer.emit();
        }
      });
  }

  ziel(netz: AussageNetz): string[] {
    return wegZu({ id: netz.aussage.id, art: 'aussage' });
  }
}
