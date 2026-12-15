import { ChangeDetectionStrategy, Component, computed, inject } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { Router } from '@angular/router';
import { NavigationEnd } from '@angular/router';
import { filter, map, startWith } from 'rxjs/operators';
import { AuthService } from '../auth/auth.service';
import { FunktionenService } from '../services/funktionen.service';
import { aufProbeSeite, ProbeService } from './probe.service';
import { PROBE_TEXTE } from './probe-texte';
import { stimme } from '../shared/buehne/buehne.service';

/**
 * Das Band des Probiermodus: klebt unter dem Kopf, solange eine Probe läuft, niemand
 * angemeldet ist, der Schalter wirkt und die Seite eine der Probe ist. Auf echten Seiten (Suche,
 * Häppchen …) steht es nicht: dort gilt, was immer gilt; zurück führt „Ausprobieren“ auf der Anmeldeseite. Sagt in einer Zeile, dass nur du das siehst und dass es nur in diesem Tab
 * bleibt (Jura Bedingung 1). „Fertig“ führt zur Karte oben in „Meine Probe“; ohne Proben
 * endet die Probe gleich. Beim Schließen des Tabs fragt nichts nach (Entscheidung 09.12.:
 * „Nichts zeigen“, kein beforeunload).
 */
@Component({
  selector: 'app-probe-band',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @if (sichtbar()) {
      <div class="band" role="region" aria-label="Probiermodus" data-testid="probe-band">
        <svg class="auge" width="26" height="26" viewBox="0 0 26 26" aria-hidden="true" focusable="false">
          <circle cx="13" cy="13" r="11.5" fill="none" stroke="currentColor" stroke-width="1.6" stroke-dasharray="3 3" />
          <path d="M5.5 13s3-4.8 7.5-4.8 7.5 4.8 7.5 4.8-3 4.8-7.5 4.8S5.5 13 5.5 13z" fill="none" stroke="currentColor" stroke-width="1.6" />
          <circle cx="13" cy="13" r="2.2" fill="currentColor" />
        </svg>
        <p>{{ texte.band }}<span class="visually-hidden">, </span><small>{{ texte.bandZusatz }}</small></p>
        <button type="button" data-testid="probe-fertig" (click)="fertig()">{{ texte.fertig }}</button>
      </div>
    }
  `,
  styles: [
    `
      :host {
        display: block;
        position: sticky;
        top: 0;
        /* Über dem Inhalt, unter Kopf (am Handy), Dialogen und Menüs */
        z-index: 90;
      }

      @media (max-width: 959px) {
        :host {
          top: var(--kopf-klebt, calc(57px + env(safe-area-inset-top)));
        }
      }

      .band {
        display: flex;
        align-items: center;
        gap: 10px;
        padding: 6px 8px 6px 16px;
        color: var(--probe-ink);
        border-block: 2px dashed var(--probe-rand);
        background: repeating-linear-gradient(135deg, var(--probe-schraffur) 0 6px, transparent 6px 14px), var(--probe-grund);
      }

      .auge {
        flex: none;
      }

      p {
        flex: 1;
        min-width: 0;
        margin: 0;
        font-weight: 700;
        line-height: 1.25;
      }

      small {
        display: block;
        font-weight: 400;
        font-size: 14px;
      }

      button {
        flex: none;
        min-height: 44px;
        min-width: 44px;
        padding: 6px 16px;
        border-radius: 22px;
        border: 2px solid var(--probe-rand);
        background: var(--flaeche);
        color: var(--probe-ink);
        font: inherit;
        font-weight: 700;
        cursor: pointer;
      }

      button:focus-visible {
        outline: 3px solid var(--akzent-tanne);
        outline-offset: 2px;
      }
    `,
  ],
})
export class ProbeBandComponent {
  private readonly probe = inject(ProbeService);
  private readonly router = inject(Router);
  private readonly angemeldet = toSignal(inject(AuthService).userInfo$.pipe(map((i) => !!i?.isAuthenticated)), {
    initialValue: false,
  });

  private readonly schalter = inject(FunktionenService).an('probiermodus');
  private readonly adresse = toSignal(
    this.router.events.pipe(
      filter((e): e is NavigationEnd => e instanceof NavigationEnd),
      map((e) => e.urlAfterRedirects),
      startWith(this.router.url),
    ),
    { initialValue: this.router.url },
  );

  protected readonly texte = PROBE_TEXTE;
  protected readonly sichtbar = computed(
    () => this.probe.aktiv() && !this.angemeldet() && this.schalter() && aufProbeSeite(this.adresse()),
  );
  /**
   * Auf der Bühne fest im Rang „tun“ (Einführung A+): Das Band steht immer (Jura-Rahmen), und
   * solange es steht, schweigen Willkommen, Einladungen und Neues; der Weg ruht beim Probieren.
   */
  private readonly aufBuehne = stimme('probe-band', 'tun', () => this.sichtbar(), { fest: true });

  fertig(): void {
    if (this.probe.proben().length === 0) {
      this.probe.verwerfen();
      this.router.navigateByUrl('/search');
      return;
    }
    this.probe.fertig();
    this.router.navigate(['/probieren', 'meine'], { queryParams: { fertig: 1 } });
  }
}
