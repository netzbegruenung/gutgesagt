import { ChangeDetectionStrategy, Component, Input } from '@angular/core';

import { KETTEN_ICONS } from '../shared/fangkorb-texte';

/**
 * Die Statuszeile des Destillier-Moments (V2, Entscheidung 28.11.2026): der eben
 * destillierte Satz und die Kette Fund - Satz - Beitrag. Steht ueber dem naechsten
 * Einwurf (Destillier-Ansicht) oder, wenn es keinen mehr gibt, auf der Seite, auf der man
 * landet: im Fangkorb oder bei "Leer gefischt" (Zwei-Konten-Rundgang 28.11.2026, Fund 10).
 * Die Live-Region (role="status") stellt die Seite, die sie zeigt, damit sie vorher steht.
 */
@Component({
  selector: 'app-destillier-moment',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="destillier-moment">
      <p class="destillier-moment-titel">
        <span class="destillier-moment-icon" aria-hidden="true">{{ kettenIcons.destillieren }}</span>
        <strong>Destilliert.</strong> „{{ satz }}“
      </p>
      <p class="destillier-moment-satz">Der Kern steht. Jetzt kann jemand daraus einen Beitrag machen, auch du.</p>
      <ol class="destillier-moment-kette" aria-label="Fund und Satz sind fertig, der Beitrag fehlt noch">
        <li class="kette-stufe fertig"><span aria-hidden="true">{{ kettenIcons.einwerfen }}</span> Fund</li>
        <li class="kette-stufe fertig"><span aria-hidden="true">{{ kettenIcons.destillieren }}</span> Satz</li>
        <li class="kette-stufe offen"><span aria-hidden="true">{{ kettenIcons.verfassen }}</span> Beitrag</li>
      </ol>
    </div>
  `,
  styleUrls: ['./destillier-moment.component.css'],
})
export class DestillierMomentComponent {
  @Input({ required: true }) satz = '';
  readonly kettenIcons = KETTEN_ICONS;
}
