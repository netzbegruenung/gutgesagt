import { ChangeDetectionStrategy, Component, computed, effect, inject, input, untracked } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { RouterLink } from '@angular/router';

import { AuthService } from '../auth/auth.service';
import { OHNE_ANTWORT_GRENZE } from '../garten/garten.service';
import { StatementService } from '../services/statement.service';
import { UsageTrackingService } from '../services/usage-tracking.service';
import { ZUSTAND_LAUT, formZustand } from '../shared/stufen-bild/stufen-bild';
import { GESUCHT, SCHRITTE, istGesucht, schrittVonUrl } from './richtung';
import { RichtungService } from './richtung.service';
import { ZeichenComponent } from '../shared/zeichen/zeichen.component';

/**
 * Die eine Schrittreihe von Mitschreiben (Navigationsumbau v1.9.0, v1.9.1): Fund → Satz → Antwort,
 * je Schritt eine Scheibe (48 px, wie die Perlen der Navigation) mit Zeichnung und Wort darunter, dazwischen eine Linie. Sie steht linksbündig
 * an der Inhaltskante direkt unter der Kopfzeile an festem Platz (AppComponent), rechts davon „Antwort fehlt“ mit
 * der Zahl der offenen Aussagen, ohne Linie, weil es kein Schritt der Kette ist (Maintainer 22.12.2026). Der aktuelle Schritt ist gefüllt mit Ring
 * und trägt aria-current="step"; alle anderen sind antippbar (helle Scheibe;
 * gestrichelt wäre nur Gesperrtes, das es hier nicht gibt; Link zur Seite des Schritts). Den Zustand sagt auch ein versteckter
 * Text, nie nur Farbe oder Form. Nur mit dem Schalter `start_einfach`, auf Fund, Satz (Stapel und
 * Schreibseite) und Antwort (richtung.ts, schrittVonUrl). AppComponent setzt sie direkt unter die Kopfzeile.
 */
@Component({
  selector: 'app-richtung-kopf',
  standalone: true,
  imports: [ZeichenComponent, RouterLink],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @if (da()) {
      <div class="kopf">
      <nav aria-label="So entsteht eine Antwort" data-testid="richtung-bildzeile">
        <ol class="reihe">
          @for (s of schritte; track s.stufe; let i = $index) {
            <li class="schritt" [class.hier]="i === hier()">
              <a class="kreis-link" [routerLink]="s.pfad" [attr.aria-current]="i === hier() ? 'step' : null">
                <span class="kreis" aria-hidden="true"><img [src]="s.bild" alt="" width="50" height="50"></span>
                <span class="wort">{{ s.name }}</span><span class="visually-hidden">{{ laut(i) }}</span>
              </a>
            </li>
          }
        </ol>
      </nav>
      <div class="rechts">
      <!-- Am Desktop: Ablegen links neben „Antwort fehlt“ (Entwurf v3-desk, Maintainer 22.12.2026); auf Fund reicht der
           Hauptknopf der Seite. Am Handy steht Ablegen in der unteren Leiste, hier nichts. -->
      @if (mitAblegen() && hier() !== 0 && !ablegenKnopfDa()) {
      <a class="ablegen" routerLink="/einwerfen" [queryParams]="hier() === 1 ? { von: 'fangkorb' } : null"
         data-testid="richtung-ablegen" data-rundgang="einwerfen" aria-label="Fundstück ablegen">
        <app-zeichen z="ablegen" /> Ablegen
      </a>
      }
      <a class="kreis-link gesucht" [class.hier]="aufGesucht()" [routerLink]="gesucht.pfad"
         [attr.aria-current]="aufGesucht() ? 'page' : null" data-testid="richtung-gesucht">
        <span class="kreis" aria-hidden="true"><img [src]="gesucht.bild" alt="" width="50" height="50">
          @if (offen(); as zahl) {
            <span class="zaehler">{{ zahl }}</span>
          }
        </span>
        <span class="wort">{{ gesucht.name }}</span>@if (offen(); as zahl) {<span class="visually-hidden">: {{ zahl }} offen</span>}
      </a>
      </div>
      </div>
    }
  `,
  styleUrls: ['./richtung-kopf.component.css'],
  host: { '[class.da]': 'da()' },
})
export class RichtungKopfComponent {
  /** Pfad der offenen Seite. */
  readonly pfad = input('');
  /** Der Knopf „Ablegen“ neben der Reihe (Desktop); am Handy übernimmt ihn die untere Leiste. */
  readonly mitAblegen = input(true);

  private readonly richtung = inject(RichtungService);
  private readonly einfach = this.richtung.einfach;
  protected readonly ablegenKnopfDa = this.richtung.ablegenKnopfDa;
  protected readonly schritte = SCHRITTE;

  protected readonly hier = computed(() => (this.einfach() ? schrittVonUrl(this.pfad()) : null));

  protected readonly gesucht = GESUCHT;
  protected readonly aufGesucht = computed(() => this.einfach() && istGesucht(this.pfad()));
  protected readonly da = computed(() => this.hier() !== null || this.aufGesucht());

  private readonly besuch = toSignal(inject(UsageTrackingService).besuchStand$, { initialValue: null });
  private readonly aussagen = inject(StatementService);
  private readonly geladen = toSignal(this.aussagen.offeneAussagen$, { initialValue: null });
  private readonly konto = toSignal(inject(AuthService).userInfo$);
  private gefragt = false;
  /** Offene Aussagen („12“, „50+“): zuletzt geladene Liste, sonst der Besuch vom App-Start; leer ohne offene. */
  protected readonly offen = computed(() => {
    const zahl = this.geladen() ?? this.besuch()?.unbeantwortete_aussagen ?? 0;
    return zahl > 0 ? `${zahl}${zahl >= OHNE_ANTWORT_GRENZE ? '+' : ''}` : '';
  });

  constructor() {
    // Satz zählt nicht als Besuch (RueckmeldungService): Wer die App dort öffnet, hätte sonst keine Zahl.
    // Die Liste selbst fragen, nicht den Besuch, der schriebe den gesehenen Stand fort.
    effect(() => {
      if (this.hier() !== 1 || !this.konto()?.isAuthenticated || this.besuch() || this.geladen() !== null || this.gefragt) return;
      this.gefragt = true;
      untracked(() => this.aussagen.unbeantworteteAussagen().subscribe({ error: () => (this.gefragt = false) }));
    });
  }

  /** Versteckt nach dem Wort: „: erledigt“, „: jetzt“, „: noch offen“. */
  protected laut(i: number): string {
    const hier = this.hier();
    // Auf „Antwort fehlt“ ist keiner der drei Schritte dran
    return hier === null ? '' : ZUSTAND_LAUT[formZustand(i, hier)];
  }
}
