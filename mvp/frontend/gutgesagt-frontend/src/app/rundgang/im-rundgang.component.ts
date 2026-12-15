import { Component, ElementRef, Injector, Input, ViewChild, inject } from '@angular/core';
import { IM_RUNDGANG } from './rundgang-daten';
import { RundgangService } from './rundgang.service';

/**
 * Letzte Zeile einer Erklärung hinter dem Info-Symbol (app-hilfe-umschalter): öffnet den
 * Rundgang beim passenden Schritt, danach steht die Seite wieder da wie vorher (Sebastian
 * 15.12.2026). Überall derselbe Text; den Schritt nennt er nur Screenreadern.
 */
@Component({
  standalone: true,
  selector: 'app-im-rundgang',
  template: `
    <button #knopf type="button" class="im-rundgang" (click)="zeigen()">Im Rundgang zeigen<span
      class="cdk-visually-hidden">: {{ schritt }}</span></button>
  `,
  styles: [`
    :host {
      display: block;
    }

    /* Sieht aus wie ein Link, trotzdem 44 px Tippflaeche */
    .im-rundgang {
      min-height: 44px;
      padding: 0;
      border: 0;
      background: none;
      box-shadow: none;
      color: var(--akzent-schrift, #005437);
      font: inherit;
      font-weight: 600;
      text-align: left;
      text-decoration: underline;
      cursor: pointer;
    }

    .im-rundgang:focus-visible {
      outline: 2px solid var(--akzent-schrift, #005437);
      outline-offset: 2px;
    }
  `],
})
export class ImRundgangComponent {
  /** Den Dienst erst beim Tippen: Die Erklärung selbst braucht ihn nicht. */
  private readonly injector = inject(Injector);
  @Input({ required: true }) stelle!: keyof typeof IM_RUNDGANG;
  @ViewChild('knopf') private knopf!: ElementRef<HTMLElement>;

  get schritt(): string {
    return IM_RUNDGANG[this.stelle].schritt;
  }

  zeigen(): void {
    void this.injector.get(RundgangService).zeigen(IM_RUNDGANG[this.stelle], this.knopf.nativeElement);
  }
}
