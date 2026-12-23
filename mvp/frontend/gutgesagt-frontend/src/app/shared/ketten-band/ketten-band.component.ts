import { ChangeDetectionStrategy, Component, Input } from '@angular/core';

import { KETTEN_ICONS } from '../fangkorb-texte';
import { ZeichenComponent } from '../zeichen/zeichen.component';

/** Wie weit ein Fund in der Kette ist: 1 Fund, 2 Fund und Satz, 3 dazu der Beitrag. */
export type KettenStand = 1 | 2 | 3;

const STUFEN = [
  { icon: KETTEN_ICONS.fund, wort: 'Fund' },
  { icon: KETTEN_ICONS.destillieren, wort: 'Satz' },
  { icon: KETTEN_ICONS.verfassen, wort: 'Beitrag' },
] as const;

const BESCHRIFTUNG: Record<KettenStand, string> = {
  1: 'Der Fund ist da, Satz und Beitrag fehlen noch',
  2: 'Fund und Satz sind fertig, der Beitrag fehlt noch',
  3: 'Fund, Satz und Beitrag sind fertig',
};

/**
 * Das Band 📥 Fund · ⚗️ Satz · 🖋️ Beitrag als Pillen mit Strich dazwischen: erreichte
 * Stufen mit Rand in Tanne, offene leise. Eine Stelle fuer den Destillier-Moment (#880)
 * und die Einwurf-Karte im Fangkorb und in „Meine Einwürfe“ (Zusammen-Review C1).
 * Vorgelesen wird die Beschriftung der Liste; die Zeichen sind nur Zierde.
 */
@Component({
  imports: [ZeichenComponent],
  selector: 'app-ketten-band',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <ol class="ketten-band" [class.ketten-band--klein]="klein" [attr.aria-label]="beschriftung">
      @for (stufe of stufen; track stufe.wort; let i = $index) {
        <li class="kette-stufe" [class.fertig]="i < erreicht" [class.offen]="i >= erreicht">
          <app-zeichen [z]="stufe.icon" /> {{ stufe.wort }}
        </li>
      }
    </ol>
  `,
  styles: [
    `
      :host {
        display: block;
      }

      .ketten-band {
        display: flex;
        flex-wrap: wrap;
        align-items: center;
        gap: 4px 16px;
        margin: 0;
        padding: 0;
        list-style: none;
      }

      .kette-stufe {
        position: relative;
        display: inline-flex;
        align-items: center;
        gap: 4px;
        padding: 2px 10px;
        border: 1px solid var(--akzent-tanne);
        border-radius: 999px;
        font-size: 14px;
        line-height: 1.6;
      }

      /* Die Verbindung zwischen den Pillen: ein kurzer Strich in der Luecke */
      .kette-stufe + .kette-stufe::before {
        content: '';
        position: absolute;
        top: 50%;
        left: -13px;
        width: 10px;
        height: 2px;
        background: var(--akzent-tanne);
      }

      .kette-stufe.offen {
        border-color: var(--linie);
        background: var(--flaeche);
        color: var(--text-leise);
      }

      /* Auf der Karte kleiner und enger, damit das Band eine Zeile bleibt (390 px) */
      .ketten-band--klein {
        gap: 4px 12px;
      }

      .ketten-band--klein .kette-stufe {
        padding: 0 8px;
        font-size: var(--schrift-meta);
        line-height: 1.7;
      }

      .ketten-band--klein .kette-stufe + .kette-stufe::before {
        left: -10px;
        width: 8px;
      }
    `,
  ],
})
export class KettenBandComponent {
  /** Wie viele Stufen erreicht sind (1 bis 3). */
  @Input({ required: true }) erreicht!: KettenStand;
  /** Kleinere Pillen fuer die Einwurf-Karte. */
  @Input() klein = false;

  readonly stufen = STUFEN;

  get beschriftung(): string {
    return BESCHRIFTUNG[this.erreicht];
  }
}
