import { ChangeDetectionStrategy, Component } from '@angular/core';

/**
 * Die eine Sprechblase für eine Aussage (GLOSSARY.md „Aussage-Blase“), in Mistbraun
 * (--blase-aussage, Maintainer 23.12.2026: Aussagen mistbraun, unsere Antworten grün). Als
 * Attribut am passenden Element (p, h2, blockquote, a), damit Überschrift und Link bleiben, was sie
 * sind. Die Seite stellt nur Abstände, Schriftgröße und Zeilengrenze dazu. Leise Schrift und Links
 * darin sind dunkler als auf Weiß, damit sie auf dem Ton 4,5:1 halten (theme/blasen.spec.ts).
 */
@Component({
  // Attribut statt Element: die Semantik des Trägers bleibt
  selector: '[appAussageBlase]',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: '<ng-content />',
  host: { class: 'aussage-blase' },
  styles: `
    :host {
      --text-leise: var(--blase-aussage-leise);
      --primaer-text: var(--akzent-schrift);
      display: block;
      width: fit-content;
      max-width: 100%;
      box-sizing: border-box;
      padding: 10px 16px;
      border: 1px solid transparent; /* zeigt im Kontrastmodus den Umriss */
      border-radius: 18px 18px 18px 4px;
      background: var(--blase-aussage);
      color: var(--text);
      line-height: 1.4;
      text-decoration: none;
      overflow-wrap: anywhere;
    }
  `,
})
export class AussageBlaseComponent {}
