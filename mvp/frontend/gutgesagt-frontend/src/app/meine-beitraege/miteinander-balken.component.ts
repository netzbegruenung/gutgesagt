import { ChangeDetectionStrategy, Component, Input } from '@angular/core';

/** Ein Balken „N von M“; die Zahl steht immer auch im Text daneben (WCAG 1.4.1). */
@Component({
  selector: 'app-miteinander-balken',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="balken" role="progressbar" [attr.aria-label]="name" aria-valuemin="0" [attr.aria-valuemax]="von"
         [attr.aria-valuenow]="wert" [attr.aria-valuetext]="wert + ' von ' + von">
      <span [style.width.%]="prozent"></span>
    </div>
  `,
  styles: [
    `
      .balken { display: block; height: 12px; margin: 6px 0 8px; border-radius: 6px; background: var(--linie); overflow: hidden; }
      :host-context(html[data-theme='dark']) .balken { background: var(--primaer-tint); }
      span { display: block; height: 100%; background: var(--akzent-tanne); }
    `,
  ],
})
export class MiteinanderBalkenComponent {
  @Input({ required: true }) name!: string;
  @Input({ required: true }) wert!: number;
  @Input({ required: true }) von!: number;

  get prozent(): number {
    return this.von > 0 ? Math.min(100, Math.round((this.wert / this.von) * 100)) : 0;
  }
}
