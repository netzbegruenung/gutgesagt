import { ChangeDetectionStrategy, Component, ElementRef, computed, inject, input, viewChild } from '@angular/core';
import { Router, RouterLink } from '@angular/router';
import { MatSnackBar } from '@angular/material/snack-bar';
import { nutzerMeldung } from '../shared/buehne/nutzer-meldung';
import { BuehneService } from '../shared/buehne/buehne.service';
import { AuthService } from '../auth/auth.service';
import { ProbeService } from './probe.service';
import { PROBE_TEXTE, hinweisWortlaut } from './probe-texte';
import { Probe } from './probe-speicher';
import { KONTO_WEG } from '../shared/einladung/einladung-weg';
import { ZeichenComponent } from '../shared/zeichen/zeichen.component';

/**
 * Die Karte „noch nicht veröffentlicht“ oben in „Meine Probe“ (Entscheidung Sebastian 09.12.:
 * „B Karte im Fluss“, unterbricht nicht). Jura Bedingung 4: „Anmelden und behalten“ und
 * „Verwerfen“ gleich groß und gleich auffällig, Verwerfen ohne Nachfrage und löscht sofort.
 * Darunter der Weg zur Einladung (Entscheidung „Hinweis plus Weg zur Einladung“), Ziel aus dem
 * Bestand: der Abschnitt „Noch kein Konto?“ auf der Anmeldeseite.
 */
@Component({
  selector: 'app-probe-hinweis',
  standalone: true,
  imports: [ZeichenComponent, RouterLink],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <section class="h-karte" aria-labelledby="probe-hinweis-titel" data-testid="probe-hinweis">
      <div class="h-stapel" aria-hidden="true">
        @for (p of stapel(); track p.art; let i = $index) {
          <div class="blatt" [class]="'blatt b' + (i + 1)">
            <app-zeichen class="em" [z]="p.art === 'einwurf' ? 'fund' : 'antwort'" />
            <span class="blatt-text">{{ p.art === 'einwurf' ? p.hinweis || p.link : p.titel }}</span>
          </div>
        }
        @if (proben().length > 1) {
          <span class="mehr">{{ proben().length }}</span>
        }
      </div>
      <h2 class="h-titel" id="probe-hinweis-titel" tabindex="-1" #titel>{{ wortlaut().titel }}</h2>
      <p class="h-satz">{{ wortlaut().satz }}</p>
      <div class="h-knoepfe">
        <button type="button" class="h-knopf" data-testid="probe-anmelden" (click)="anmelden()">{{ texte.anmelden }}</button>
        <button type="button" class="h-knopf" data-testid="probe-verwerfen" (click)="verwerfen()">{{ texte.verwerfen }}</button>
      </div>
      <p class="h-einladung">
        {{ texte.ohneKonto }}
        <a [routerLink]="weg.pfad" [fragment]="weg.abschnitt" data-testid="probe-einladung">{{ texte.einladung }}</a>
      </p>
    </section>
  `,
  styleUrl: './probe.css',
})
export class ProbeHinweisComponent {
  readonly proben = input.required<readonly Probe[]>();

  private readonly probe = inject(ProbeService);
  private readonly auth = inject(AuthService);
  private readonly router = inject(Router);
  private readonly snackBar = inject(MatSnackBar);
  private readonly buehne = inject(BuehneService);
  private readonly titel = viewChild<ElementRef<HTMLElement>>('titel');

  protected readonly texte = PROBE_TEXTE;
  protected readonly weg = KONTO_WEG;
  protected readonly wortlaut = computed(() => hinweisWortlaut(this.proben()));
  /** Höchstens drei Blätter im Stapel, die neueste oben. */
  protected readonly stapel = computed(() => [...this.proben()].reverse().slice(0, 3));

  /** Den Fokus auf die Überschrift (nach „Fertig“). */
  fokussieren(): void {
    this.titel()?.nativeElement.focus();
  }

  anmelden(): void {
    // Rückkehr nach der Anmeldung im selben Tab; der Stand liegt im sessionStorage.
    this.auth.login();
  }

  verwerfen(): void {
    this.probe.verwerfen();
    this.router.navigateByUrl('/search');
    nutzerMeldung(this.buehne, this.snackBar, PROBE_TEXTE.geloescht, undefined, { duration: 4000, politeness: 'polite' });
  }
}
