import { Component, ElementRef, computed, effect, inject, signal, untracked, viewChild } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { NgTemplateOutlet } from '@angular/common';
import { MatIconModule } from '@angular/material/icon';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { FarbschemaService } from '../services/farbschema.service';
import { ANSICHT_PARAM, BEISPIEL_ETIKETT, MODERATION_ANSICHT, MODERATION_SCHRITTE, MODERATION_TITEL, VORSCHAU_SCHRITTE, ZIEL_PARAM, seitenVorschau, vorschauZiel } from './vorschau-schritte';

/**
 * Beschriftung des Hauptknopfs. Er führt zur Login-Auswahl mit dem Ziel, wie der Knopf im
 * Kopf; dort stehen beide Wege, „Mit Netzbegrünung anmelden“ und der für Einladungskonten
 * (Entscheidung 20.11.).
 */
export const ANMELDEN_KNOPF = 'Anmelden';
export const WEITER_SUCHEN = 'Erst mal weiter suchen';
/** Etikett auf jedem Vorschaurahmen; steht auch vor dem Alternativtext. */
export const VORSCHAU_ETIKETT = 'Vorschau';
/** Über den Bildern: Es sind Bilder der angemeldeten Oberfläche, nicht die Seite selbst. */
export const VORSCHAU_SATZ = 'Eine Vorschau: So sieht Gut gesagt aus, wenn du angemeldet bist.';
export const SEITE_TITEL = 'Mit Konto kannst du hier mitmachen';

/**
 * Besucher sehen, was ein Konto bringt, bevor sie sich anmelden (Entscheidung Maintainer 17.11.):
 *
 * - Vorschau der Seite (22.12.2026): Ziel des AuthGuard an Ablegen und Mitschreiben; ein Bild der
 *   Seite, drei Sätze, „Anmelden“.
 * - Rundgang (`?ansicht=rundgang`): „Selbst beitragen“ ohne Konto aus Hilfe und Menü, die drei
 *   VORSCHAU_SCHRITTE Bild für Bild.
 *
 * Beide enden mit der Anmeldung; danach geht es auf `?ziel=`. Angemeldete sehen die Seite
 * nie (mitKontoVorschauGuard).
 *
 * Dritte Ansicht (`?ansicht=moderation`, 07.12.2026): die Vorschau „So moderieren wir“ Bild für
 * Bild, aus erfundenen Beispielen (MODERATION_SCHRITTE); sie endet mit „Erst mal weiter suchen“
 * und „Über Gut gesagt“ statt mit der Anmeldung und ist auch angemeldet erreichbar.
 */
@Component({
  selector: 'app-mit-konto',
  standalone: true,
  imports: [RouterLink, MatIconModule, NgTemplateOutlet],
  templateUrl: './mit-konto.component.html',
  styleUrls: ['./mit-konto.component.css'],
})
export class MitKontoComponent {
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);

  readonly weiterSuchen = WEITER_SUCHEN;
  readonly moderationTitel = MODERATION_TITEL;
  readonly vorschauSatz = VORSCHAU_SATZ;
  readonly seiteTitel = SEITE_TITEL;
  readonly vorschauEtikett = VORSCHAU_ETIKETT;
  private readonly farbschema = inject(FarbschemaService);

  private readonly params = toSignal(this.route.queryParamMap, { initialValue: this.route.snapshot.queryParamMap });
  readonly ziel = computed(() => vorschauZiel(this.params().get(ZIEL_PARAM)));
  /** Die Seite, die hinter der Anmeldung liegt, mit Bild im Schema der App. */
  readonly seite = computed(() => seitenVorschau(this.ziel()));
  readonly seitenBild = computed(() => `vorschau/${this.seite().name}-${this.farbschema.schema() === 'dark' ? 'dunkel' : 'hell'}-v1.webp`);
  /** Moderation: die Vorschau „So moderieren wir“ Bild für Bild. */
  readonly moderation = computed(() => this.params().get(ANSICHT_PARAM) === MODERATION_ANSICHT);
  /** Bild für Bild statt der Vorschau einer Seite (Selbst beitragen oder Moderation). */
  readonly rundgang = computed(() => this.params().get(ANSICHT_PARAM) === 'rundgang' || this.moderation());
  readonly schritte = computed(() => (this.moderation() ? MODERATION_SCHRITTE : VORSCHAU_SCHRITTE));
  /** Etikett auf dem Rahmen: erfundene Moderationsbilder heißen „Beispiel“. */
  readonly etikett = computed(() => (this.moderation() ? BEISPIEL_ETIKETT : VORSCHAU_ETIKETT));

  /** Im Rundgang: das Bild, das gerade dran ist. */
  readonly index = signal(0);
  readonly schritt = computed(() => this.schritte()[Math.min(this.index(), this.schritte().length - 1)]);
  readonly letzter = computed(() => this.index() >= this.schritte().length - 1);

  readonly anmeldenText = ANMELDEN_KNOPF;

  private readonly schrittTitel = viewChild<ElementRef<HTMLElement>>('schrittTitel');

  constructor() {
    // Andere Bildfolge (etwa aus der Hilfe von Selbst beitragen zu Moderation): wieder bei Bild 1
    effect(() => {
      this.moderation();
      untracked(() => this.index.set(0));
    });
  }

  /** Zur Login-Auswahl mit beiden Wegen; nach der Anmeldung geht es auf das Ziel. */
  anmelden(): void {
    void this.router.navigate(['/login'], { queryParams: { returnUrl: this.ziel() } });
  }

  weiter(): void {
    if (!this.letzter()) this.zuSchritt(this.index() + 1);
  }

  zurueck(): void {
    if (this.index() > 0) this.zuSchritt(this.index() - 1);
  }

  /** Der Fokus geht auf den neuen Titel: Screenreader lesen das neue Bild vor, der Knopf verschwindet evtl. */
  private zuSchritt(index: number): void {
    this.index.set(index);
    queueMicrotask(() => this.schrittTitel()?.nativeElement.focus());
  }
}
