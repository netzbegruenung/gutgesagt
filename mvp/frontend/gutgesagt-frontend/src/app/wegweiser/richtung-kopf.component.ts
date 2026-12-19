import { ChangeDetectionStrategy, Component, computed, inject, input } from '@angular/core';

import { FormZustand, ZUSTAND_LAUT, formZustand } from '../shared/stufen-bild/stufen-bild';
import { StufenFormComponent } from '../shared/stufen-bild/stufen-form.component';
import { BILDZEILE, RICHTUNG_NAME, RICHTUNG_SYMBOL, seitenRichtung } from './richtung';
import { RichtungService } from './richtung.service';
import { StapelStufeService } from './stapel-stufe.service';

/**
 * Seitenkopf mit Orientierung (Entwurf Wegweiser 17.12.2026, „Seitenkopf 1“): über dem Titel die
 * Richtungsmarke (GLOSSARY.md „Richtungsmarke“), zu der die Seite gehört („✍️ Mitschreiben“), darunter die Bildzeile, was
 * hier passiert (Mitschreiben: die Formen Fund → Satz → Antwort des Stufen-Bilds, der aktuelle
 * groß, Erledigtes mit Haken, Offenes gestrichelt; auf den Fundstücken folgt er der obersten
 * Karte im Stapel, StapelStufeService), der aktuelle Schritt hervorgehoben. Beides ist
 * Auskunft, flach, ohne Schatten und nicht antippbar: keine neuen Tippziele, keine zweite
 * Menüebene. Nur mit dem Schalter `start_einfach`, auf Fundstücke, Meine Antworten, Üben und
 * Fortschritt (richtung.ts, seitenRichtung). AppComponent setzt ihn zweimal: `teil="marke"` vor
 * den Titel, `teil="bildzeile"` vor den Inhalt.
 */
@Component({
  selector: 'app-richtung-kopf',
  standalone: true,
  imports: [StufenFormComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @if (kopf(); as k) {
      @if (teil() === 'marke' || teil() === 'beides') {
        @if (teil() === 'beides') {
          <div class="kompakt">
            <p class="marke" data-testid="richtung-marke"><span aria-hidden="true">{{ k.symbol }}</span> {{ k.name }}</p>
            <ol class="bildzeile" [attr.aria-label]="k.laut" data-testid="richtung-bildzeile">
              @for (s of k.schritte; track s.name; let i = $index) {
                <li class="schritt" [class.hier]="i === k.hier" [class.mit-form]="!!s.form" [class.offen]="i > k.hier" [attr.aria-current]="i === k.hier ? 'step' : null">
                  @if (s.form; as form) {
                    <app-stufen-form class="form-bild" [stufe]="form" [zustand]="zustand(i, k.hier)" [groesse]="i === k.hier ? 40 : 28"></app-stufen-form>
                  } @else {
                    <span class="bild" aria-hidden="true">{{ s.symbol }}</span>
                  }
                  <span class="wort">{{ s.name }}</span><span class="visually-hidden">{{ laut(i, k.hier) }}</span>
                </li>
              }
            </ol>
          </div>
        } @else {
          <p class="marke" data-testid="richtung-marke"><span aria-hidden="true">{{ k.symbol }}</span> {{ k.name }}</p>
        }
      } @else {
        <ol class="bildzeile" [attr.aria-label]="k.laut" data-testid="richtung-bildzeile">
          @for (s of k.schritte; track s.name; let i = $index) {
            <li class="schritt" [class.hier]="i === k.hier" [class.mit-form]="!!s.form" [class.offen]="i > k.hier" [attr.aria-current]="i === k.hier ? 'step' : null">
              @if (s.form; as form) {
                <app-stufen-form class="form-bild" [stufe]="form" [zustand]="zustand(i, k.hier)" [groesse]="i === k.hier ? 40 : 28"></app-stufen-form>
              } @else {
                <span class="bild" aria-hidden="true">{{ s.symbol }}</span>
              }
              <span class="wort">{{ s.name }}</span><span class="visually-hidden">{{ laut(i, k.hier) }}</span>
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
  /** `beides`: Marke und Bildzeile in einer niedrigen Zeile (Handy und Tablet, Sebastian 19.12.2026) */
  readonly teil = input<'marke' | 'bildzeile' | 'beides'>('marke');

  private readonly richtung = inject(RichtungService);
  private readonly einfach = this.richtung.einfach;
  private readonly stapelHier = inject(StapelStufeService).hier;

  readonly kopf = computed(() => {
    const seite = this.einfach() ? seitenRichtung(this.pfad(), this.stapelHier()) : null;
    // Fortschritt trägt „🎯 Üben“ nur, wenn Üben an ist, nicht schon über das Spielgefühl
    const s = seite?.nurWennAn && !this.richtung.an().has(seite.richtung) ? null : seite;
    return s
      ? { ...s, name: RICHTUNG_NAME[s.richtung], symbol: RICHTUNG_SYMBOL[s.richtung], schritte: BILDZEILE[s.richtung] }
      : null;
  });

  protected zustand(i: number, hier: number): FormZustand {
    return formZustand(i, hier);
  }

  /** Versteckt nach dem Wort: „: erledigt“, „: jetzt“, „: noch offen“ (nie nur Form oder Farbe). */
  protected laut(i: number, hier: number): string {
    return ZUSTAND_LAUT[formZustand(i, hier)];
  }
}
