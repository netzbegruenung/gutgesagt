import { ChangeDetectionStrategy, Component, computed, inject, input } from '@angular/core';

import { BILDZEILE, RICHTUNG_NAME, RICHTUNG_SYMBOL, seitenRichtung } from './richtung';
import { RichtungService } from './richtung.service';

/**
 * Seitenkopf mit Orientierung (Entwurf Wegweiser 17.12.2026, „Seitenkopf 1“): über dem Titel die
 * Richtungsmarke (GLOSSARY.md „Richtungsmarke“), zu der die Seite gehört („✍️ Mitschreiben“), darunter die Bildzeile, was
 * hier passiert (Ablegen → In einem Satz → Antwort), der aktuelle Schritt gefüllt. Beides ist
 * Auskunft, flach, ohne Schatten und nicht antippbar: keine neuen Tippziele, keine zweite
 * Menüebene. Nur mit dem Schalter `start_einfach`, auf Fundstücke, Meine Antworten, Üben und
 * Fortschritt (richtung.ts, seitenRichtung). AppComponent setzt ihn zweimal: `teil="marke"` vor
 * den Titel, `teil="bildzeile"` vor den Inhalt.
 */
@Component({
  selector: 'app-richtung-kopf',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @if (kopf(); as k) {
      @if (teil() === 'marke') {
        <p class="marke" data-testid="richtung-marke"><span aria-hidden="true">{{ k.symbol }}</span> {{ k.name }}</p>
      } @else {
        <ol class="bildzeile" [attr.aria-label]="k.laut" data-testid="richtung-bildzeile">
          @for (s of k.schritte; track s.name; let i = $index) {
            <li class="schritt" [class.hier]="i === k.hier" [attr.aria-current]="i === k.hier ? 'step' : null">
              <span class="bild" aria-hidden="true">{{ s.symbol }}</span>
              <span class="wort">{{ s.name }}</span>
            </li>
          }
        </ol>
      }
    }
  `,
  styleUrls: ['./richtung-kopf.component.css'],
  host: { '[class.da]': '!!kopf()' },
})
export class RichtungKopfComponent {
  /** Pfad der offenen Seite. */
  readonly pfad = input('');
  readonly teil = input<'marke' | 'bildzeile'>('marke');

  private readonly einfach = inject(RichtungService).einfach;

  readonly kopf = computed(() => {
    const s = this.einfach() ? seitenRichtung(this.pfad()) : null;
    return s
      ? { ...s, name: RICHTUNG_NAME[s.richtung], symbol: RICHTUNG_SYMBOL[s.richtung], schritte: BILDZEILE[s.richtung] }
      : null;
  });
}
