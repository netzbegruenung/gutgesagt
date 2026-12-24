import { ChangeDetectionStrategy, Component, Input } from '@angular/core';

import { KETTEN_ICONS } from '../shared/fangkorb-texte';
import { KettenBandComponent } from '../shared/ketten-band/ketten-band.component';
import { ZeichenComponent } from '../shared/zeichen/zeichen.component';

/**
 * Die Statuszeile des Destillier-Moments (V2, Entscheidung 28.11.2026): der eben
 * destillierte Satz und die Kette Fund - Satz - Beitrag. Steht ueber dem naechsten
 * Einwurf (Destillier-Ansicht) oder, wenn es keinen mehr gibt, auf der Seite, auf der man
 * landet: im Fangkorb oder bei "Hier wartet gerade nichts" (Zwei-Konten-Rundgang 28.11.2026, Fund 10).
 * Die Live-Region (role="status") stellt die Seite, die sie zeigt, damit sie vorher steht.
 */
@Component({
  selector: 'app-destillier-moment',
  standalone: true,
  imports: [ZeichenComponent, KettenBandComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="destillier-moment">
      <p class="destillier-moment-titel">
        <app-zeichen class="destillier-moment-icon" [z]="kettenIcons.destillieren" />
        <strong>In einem Satz.</strong> „{{ satz }}“
      </p>
      <p class="destillier-moment-satz">Der Kern steht. Jetzt kann jemand daraus einen Beitrag machen, auch du.</p>
      <app-ketten-band class="destillier-moment-kette" [erreicht]="2"></app-ketten-band>
    </div>
  `,
  styleUrls: ['./destillier-moment.component.css'],
})
export class DestillierMomentComponent {
  @Input({ required: true }) satz = '';
  readonly kettenIcons = KETTEN_ICONS;
}
