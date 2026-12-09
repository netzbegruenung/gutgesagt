import { ChangeDetectionStrategy, Component, computed, inject, input } from '@angular/core';
import { NavigationEnd, Router, RouterLink } from '@angular/router';
import { toSignal } from '@angular/core/rxjs-interop';
import { filter, map, startWith } from 'rxjs/operators';
import { FunktionenService } from '../services/funktionen.service';
import { PROBE_TEXTE } from './probe-texte';
import { aufProbeSeite, ProbeService } from './probe.service';

/**
 * „Ausprobieren“ neben „Anmelden“ im Kopf, nur ohne Anmeldung und mit wirksamem Schalter
 * `probiermodus`. Gestrichelt in Bernstein wie alles, was nur bei dir liegt. Auf den Seiten der
 * Probe tritt das Band an seine Stelle (Klickdummy 09.12.); anderswo führt er in die laufende
 * Probe zurück. Am Handy (`nurLaufend`) nur, solange eine Probe läuft: neu angefangen wird dort
 * auf der Anmeldeseite (Sebastian 09.12.: „Ausprobieren nicht so prominent mobil“).
 */
@Component({
  selector: 'app-probe-knopf',
  standalone: true,
  imports: [RouterLink],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @if (zeigen()) {
      <a class="probe-knopf" routerLink="/probieren" data-testid="probe-knopf"><span aria-hidden="true">✏️</span>{{ texte.knopf }}</a>
    }
  `,
  styles: [
    `
      :host {
        display: contents;
      }

      .probe-knopf {
        display: inline-flex;
        align-items: center;
        gap: 6px;
        min-height: 44px;
        padding: 0 14px;
        border-radius: 22px;
        border: 2px dashed var(--probe-rand);
        background: var(--probe-grund);
        color: var(--probe-ink);
        font-weight: 700;
        text-decoration: none;
        white-space: nowrap;
      }

      .probe-knopf:focus-visible {
        outline: 3px solid var(--akzent-tanne);
        outline-offset: 2px;
      }

      /* Am Handy knapp: neben „Anmelden“ nur so breit wie nötig */
      @media (max-width: 599px) {
        .probe-knopf {
          padding: 0 10px;
          gap: 4px;
          font-size: 14px;
        }
      }
    `,
  ],
})
export class ProbeKnopfComponent {
  /** Nur als Weg zurück in eine laufende Probe zeigen, nicht zum Anfangen (Handy-Kopf). */
  readonly nurLaufend = input(false);
  protected readonly an = inject(FunktionenService).an('probiermodus');
  private readonly probe = inject(ProbeService);
  private readonly router = inject(Router);
  private readonly adresse = toSignal(
    this.router.events.pipe(
      filter((e): e is NavigationEnd => e instanceof NavigationEnd),
      map((e) => e.urlAfterRedirects),
      startWith(this.router.url),
    ),
    { initialValue: this.router.url },
  );
  protected readonly zeigen = computed(
    () => this.an() && !aufProbeSeite(this.adresse()) && (!this.nurLaufend() || this.probe.aktiv()),
  );
  protected readonly texte = PROBE_TEXTE;
}
