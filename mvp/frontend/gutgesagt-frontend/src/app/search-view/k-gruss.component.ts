import { DOCUMENT } from '@angular/common';
import { ChangeDetectionStrategy, Component, OnDestroy, computed, inject, signal } from '@angular/core';
import { FunktionenService } from '../services/funktionen.service';
import { KampagnenwortService } from '../shared/kampagnenwort.service';

/**
 * Was der Gruß zur Sticker-Aktion sagt, an einer Stelle (CODING_STANDARDS „Organisation-neutral“).
 * Für welche Wörter er gilt, steht nur in der Konfiguration (`SEMANTIC_SEARCH_K_GRUSS_WOERTER`).
 * Wortlaut entschieden vom Maintainer am 08.12.2026 (PR #955), „die Aussage“ statt „den Spruch“ am
 * 12.12.2026.
 */
export const K_GRUSS = {
  satz: 'Servus! Schön, dass du da bist. Tipp ins Suchfeld die Aussage, die dich zuletzt geärgert hat.',
} as const;

/**
 * Ob das Kampagnenwort zu den Wörtern des Grußes gehört: genau gleich, oder ein Eintrag mit
 * „*“ am Ende ist sein Anfang („m1-*“ passt zu „m1-maxvorstadt“).
 */
export function kGrussPasst(wort: string | null, woerter: readonly string[]): boolean {
  if (!wort) return false;
  return woerter.some((eintrag) =>
    eintrag.endsWith('*') ? eintrag.length > 1 && wort.startsWith(eintrag.slice(0, -1)) : wort === eintrag,
  );
}

/**
 * Gruß zur Sticker-Aktion (Paket `k_begruessung`, bis 14.12.2026 Schalter `k_gruss`, GLOSSARY.md „Kampagnenwort“): Wer mit einem
 * Wort der Aktion kommt, liest auf der Startseite unter dem Suchfeld einmal eine Zeile. Nur
 * Anzeige: Die Wörter kommen mit dem Schalterstand (`/api/v1/funktionen`, `listen.k_gruss`),
 * verglichen wird im Browser; das Wort geht dafür nicht an den Server, nichts kommt in den
 * Browser-Speicher. „Einmal“ heißt
 * je geöffneter Seite: Nach dem Schließen oder dem Verlassen der Startseite kommt er erst mit
 * dem nächsten Öffnen über den Link wieder. Steht neben dem Willkommen und vor den Karten
 * und verdrängt keine davon.
 */
@Component({
  selector: 'app-k-gruss',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @if (sichtbar()) {
      <aside class="zeile" aria-label="Gruß" data-testid="k-gruss">
        <span class="zeile-bild" aria-hidden="true">👋</span>
        <p>{{ satz }}</p>
        <button type="button" class="zeile-zu" aria-label="Gruß schließen" title="Schließen" (click)="schliessen()">
          <svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true" focusable="false">
            <path d="M6 6l12 12M18 6 6 18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" />
          </svg>
        </button>
      </aside>
    }
  `,
  styles: [
    `
      /* Wie die schlanke Zeile des Willkommens (rundgang-band.component.css), in der Spalte von
         Suchfeld und Karten; Fläche Klee-zart, kein Rot */
      .zeile {
        display: flex;
        align-items: center;
        gap: 10px;
        margin: 12px max(var(--spacing-md), calc((100% - var(--lesespalte)) / 2)) 0;
        padding: 6px 0 6px 14px;
        border-radius: var(--border-radius-large);
        background: var(--karte-kommentar, var(--kopf));
      }

      .zeile-bild {
        flex: none;
        font-size: 22px;
        line-height: 1;
      }

      p {
        flex: 1;
        min-width: 0;
        margin: 0;
        font-size: 14px;
        line-height: 1.3;
        color: var(--text);
      }

      .zeile-zu {
        display: inline-flex;
        flex: none;
        align-items: center;
        justify-content: center;
        width: 44px;
        height: 44px;
        border: 0;
        border-radius: 50%;
        background: none;
        color: var(--text);
        cursor: pointer;
      }

      .zeile-zu:hover {
        background: color-mix(in srgb, currentColor 10%, transparent);
      }

      .zeile-zu:focus-visible {
        outline: 3px solid var(--willkommen-fokus, var(--rundgang-fokus));
        outline-offset: -3px;
      }
    `,
  ],
})
export class KGrussComponent implements OnDestroy {
  private readonly kampagnenwort = inject(KampagnenwortService);
  private readonly dokument = inject(DOCUMENT);
  protected readonly satz = K_GRUSS.satz;
  /** Nur mit einem Wort (und noch nicht dagewesenem Gruß) wird der Schalter überhaupt gefragt. */
  private readonly moeglich = !this.kampagnenwort.grussVorbei && !!this.kampagnenwort.wort;
  private readonly funktionen = this.moeglich ? inject(FunktionenService) : null;
  private readonly an = this.funktionen ? this.funktionen.an('k_begruessung') : signal(false).asReadonly();
  private readonly woerter = this.funktionen ? this.funktionen.liste('k_gruss') : signal<readonly string[]>([]).asReadonly();
  private readonly offen = signal(true);
  protected readonly sichtbar = computed(
    () => this.moeglich && this.offen() && this.an() && kGrussPasst(this.kampagnenwort.wort, this.woerter()),
  );

  ngOnDestroy(): void {
    // Startseite verlassen, während er dastand: für diese Seite vorbei
    if (this.sichtbar()) this.kampagnenwort.grussVorbei = true;
  }

  /** Mit der Zeile verschwindet der Knopf: Der Fokus geht an den Hauptinhalt wie beim Willkommen. */
  protected schliessen(): void {
    this.offen.set(false);
    this.kampagnenwort.grussVorbei = true;
    const haupt = this.dokument.getElementById('hauptinhalt');
    if (!haupt) return;
    if (!haupt.hasAttribute('tabindex')) haupt.setAttribute('tabindex', '-1');
    haupt.focus({ preventScroll: true });
  }
}
