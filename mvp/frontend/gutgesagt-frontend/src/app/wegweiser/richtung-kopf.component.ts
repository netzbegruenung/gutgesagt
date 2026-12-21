import { ChangeDetectionStrategy, Component, computed, inject, input } from '@angular/core';
import { RouterLink } from '@angular/router';

import { ZUSTAND_LAUT, formZustand } from '../shared/stufen-bild/stufen-bild';
import { SCHRITTE, schrittVonUrl } from './richtung';
import { RichtungService } from './richtung.service';

/**
 * Die eine Schrittreihe von Mitschreiben (Navigationsumbau v1.9.0, v1.9.1): Fund → Satz → Antwort,
 * je Schritt ein Kreis (38 px) mit Zeichen und Wort darunter, dazwischen eine Linie. Sie steht mittig
 * direkt unter der Kopfzeile an festem Platz (AppComponent). Der aktuelle Schritt ist gefüllt mit Ring
 * und trägt aria-current="step"; alle anderen sind antippbar (durchgezogener grüner Rand, weiße Fläche;
 * gestrichelt wäre nur Gesperrtes, das es hier nicht gibt; Link zur Seite des Schritts). Den Zustand sagt auch ein versteckter
 * Text, nie nur Farbe oder Form. Nur mit dem Schalter `start_einfach`, auf Fund, Satz (Stapel und
 * Schreibseite) und Antwort (richtung.ts, schrittVonUrl). AppComponent setzt sie über Titel und
 * Inhalt; `teil` bleibt als Eingang, damit sie unverändert eingebunden werden kann, und wirkt nicht mehr.
 */
@Component({
  selector: 'app-richtung-kopf',
  standalone: true,
  imports: [RouterLink],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @if (hier() !== null) {
      <div class="kopf">
      <nav aria-label="So entsteht eine Antwort" data-testid="richtung-bildzeile">
        <ol class="reihe">
          @for (s of schritte; track s.stufe; let i = $index) {
            <li class="schritt" [class.hier]="i === hier()" [class.offen]="i > hier()!">
              <a class="kreis-link" [routerLink]="s.pfad" [attr.aria-current]="i === hier() ? 'step' : null">
                <span class="kreis" aria-hidden="true">{{ s.symbol }}</span>
                <span class="wort">{{ s.name }}</span><span class="visually-hidden">{{ laut(i) }}</span>
              </a>
            </li>
          }
        </ol>
      </nav>
      <!-- Am Desktop: Ablegen von Satz und Antwort aus, rechts neben der Reihe, nie in ihrer Mitte (Sebastian 20./21.12.2026); auf
           Fund reicht der Hauptknopf der Seite. Am Handy steht Ablegen in der unteren Leiste, hier nichts. -->
      @if (mitAblegen() && hier() !== 0 && !ablegenKnopfDa()) {
      <a class="ablegen" routerLink="/einwerfen" [queryParams]="hier() === 1 ? { von: 'fangkorb' } : null"
         data-testid="richtung-ablegen" data-rundgang="einwerfen" aria-label="Fundstück ablegen">
        <span aria-hidden="true">📥</span> Ablegen
      </a>
      }
      </div>
    }
  `,
  styleUrls: ['./richtung-kopf.component.css'],
  host: { '[class.da]': 'hier() !== null' },
})
export class RichtungKopfComponent {
  /** Pfad der offenen Seite. */
  readonly pfad = input('');
  /** Bleibt aus Gründen der Einbindung; die Reihe sieht überall gleich aus. */
  readonly teil = input<'marke' | 'bildzeile' | 'beides'>('beides');
  /** Der Knopf „Ablegen“ neben der Reihe (Desktop); am Handy übernimmt ihn die untere Leiste. */
  readonly mitAblegen = input(true);

  private readonly richtung = inject(RichtungService);
  private readonly einfach = this.richtung.einfach;
  protected readonly ablegenKnopfDa = this.richtung.ablegenKnopfDa;
  protected readonly schritte = SCHRITTE;

  protected readonly hier = computed(() => (this.einfach() ? schrittVonUrl(this.pfad()) : null));

  /** Versteckt nach dem Wort: „: erledigt“, „: jetzt“, „: noch offen“. */
  protected laut(i: number): string {
    return ZUSTAND_LAUT[formZustand(i, this.hier()!)];
  }
}
