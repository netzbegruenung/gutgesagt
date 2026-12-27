import { ChangeDetectionStrategy, Component, ElementRef, OnDestroy, ViewChild, inject } from '@angular/core';

import { UMFRAGE_FRAGE, UmfrageService } from './umfrage.service';

/**
 * Die schmale Zeile zur Nutzerumfrage nach einer erledigten Aufgabe: kein Dialog, kein
 * Fokusraub, kein Verschwinden von selbst. Der Behälter mit role="status" steht von Anfang
 * an in der Seite, damit Screenreader die Zeile ansagen. Platz unter der Seite und für
 * andere feste Elemente: styles.css.
 */
@Component({
  selector: 'app-umfrage-zeile',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div role="status">
      @if (umfrage.zeileSichtbar()) {
        <div #zeile class="umfrage-zeile" data-testid="umfrage-zeile" (focusin)="herkunftMerken($event)">
          <span class="frage">{{ frage }}</span>
          <a class="ziel" data-testid="umfrage-zeile-link" [href]="umfrage.link()" target="_blank"
             rel="noopener noreferrer" (click)="wegklicken()">2 Min.<span class="cdk-visually-hidden"> Umfrage, öffnet in neuem Tab</span></a>
          <button type="button" class="schliessen" aria-label="Hinweis schließen" (click)="wegklicken()">
            <span aria-hidden="true">✕</span>
          </button>
        </div>
      }
    </div>
  `,
  styles: [
    `
      /* Über dem Inhalt, unter der unteren Leiste und unter Dialogen und Menüs */
      .umfrage-zeile {
        position: fixed;
        z-index: 890;
        right: 16px;
        bottom: calc(max(var(--unterleiste-sichtbar, 0px), env(safe-area-inset-bottom, 0px)) + 16px);
        box-sizing: border-box;
        width: 400px;
        min-height: 52px;
        padding: 3px 6px 3px 14px;
        display: flex;
        align-items: center;
        gap: 12px;
        border: 1px solid var(--linie);
        border-radius: var(--border-radius-medium);
        background: var(--flaeche);
        color: var(--text);
      }
      .frage {
        flex: 1;
        min-width: 0;
      }
      .ziel,
      .schliessen {
        flex: none;
        display: inline-flex;
        align-items: center;
        justify-content: center;
        min-width: 44px;
        min-height: 44px;
        border-radius: var(--border-radius-small);
      }
      .ziel {
        padding: 0 4px;
        color: var(--primaer-text);
        font-weight: 700;
        text-decoration: var(--link-unterstrich);
        white-space: nowrap;
      }
      .schliessen {
        padding: 0;
        border: 0;
        background: none;
        color: var(--text-leise);
        font: inherit;
        cursor: pointer;
      }
      .ziel:focus-visible,
      .schliessen:focus-visible {
        outline: 3px solid var(--akzent-tanne);
        outline-offset: -3px;
      }
      @media (max-width: 639px) {
        .umfrage-zeile {
          left: 12px;
          right: 12px;
          width: auto;
          bottom: calc(max(var(--unterleiste-sichtbar, 0px), env(safe-area-inset-bottom, 0px)) + 14px);
        }
      }
    `,
  ],
})
export class UmfrageZeileComponent implements OnDestroy {
  protected readonly umfrage = inject(UmfrageService);
  protected readonly frage = UMFRAGE_FRAGE;
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
  /** Wo der Fokus vor der Zeile war: Dorthin geht er beim Wegklicken, sonst fiele er auf <body> (WCAG 2.4.3). */
  private vorher: HTMLElement | null = null;
  private beobachter: ResizeObserver | null = null;

  /** Meldet, wie viel Platz die Zeile braucht (--umfrage-platz, styles.css), auch bei großer Schrift. */
  @ViewChild('zeile') set zeile(element: ElementRef<HTMLElement> | undefined) {
    this.platzVergessen();
    if (element && typeof ResizeObserver !== 'undefined') {
      const zeile = element.nativeElement;
      this.beobachter = new ResizeObserver(() =>
        document.documentElement.style.setProperty('--umfrage-platz', `${zeile.offsetHeight + 20}px`),
      );
      this.beobachter.observe(zeile);
    }
  }

  ngOnDestroy(): void {
    this.platzVergessen();
  }

  protected herkunftMerken(ereignis: FocusEvent): void {
    const von = ereignis.relatedTarget;
    if (von instanceof HTMLElement && !this.host.nativeElement.contains(von)) {
      this.vorher = von;
    }
  }

  /** „✕“ und der Link: merken, Zeile weg, Fokus zurück. */
  protected wegklicken(): void {
    const fokusInZeile = this.host.nativeElement.contains(document.activeElement);
    this.umfrage.weggeklickt();
    if (fokusInZeile && this.vorher?.isConnected) {
      this.vorher.focus({ preventScroll: true });
    }
  }

  private platzVergessen(): void {
    this.beobachter?.disconnect();
    this.beobachter = null;
    document.documentElement.style.removeProperty('--umfrage-platz');
  }
}
