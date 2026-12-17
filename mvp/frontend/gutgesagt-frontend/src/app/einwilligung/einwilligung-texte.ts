/**
 * Texte der Seite /einwilligung, wenn sie die Nutzungsbedingungen und die
 * Art.-9-Einwilligung zusammen fragt (Entscheidung Maintainer, 20.11.2026).
 *
 * Freigegeben vom Maintainer am 20.11.2026 (Teil A Abschnitt 1), nach der juristischen
 * Gegenlese. Änderungen am Wortlaut nur mit neuer Freigabe (17.12.2026: zwei Kästen mit Marke
 * „Pflicht“/„Freiwillig“, ohne Einleitung, Maintainer: „Komplexität rausnehmen“). Den
 * Wortlaut der Einwilligung selbst liefert weiter das Backend (domain/art9_einwilligung.py);
 * hier stehen nur die Sätze um die Häkchen. Das Häkchen der Nutzungsbedingungen heißt nie
 * „Einwilligung“ (es ist ein Vertrag), und es gibt keinen Knopf „Alle annehmen“.
 */
import { DATENSCHUTZ_EINSTELLUNGEN } from '../shared/fangkorb-texte';

export const EINE_SEITE_TEXTE = {
  titel: 'Nutzungsbedingungen und Einwilligung',
  /** Die Marken oben in den beiden Kästen; gleich gestaltet, kein Kasten wirkt wichtiger. */
  markePflicht: 'Pflicht',
  markeFreiwillig: 'Freiwillig',
  /** Label am Häkchen der Nutzungsbedingungen; der Link steht darunter, nicht im Label. */
  nbLabel: 'Ich stimme den Nutzungsbedingungen zu.',
  nbLink: 'Nutzungsbedingungen lesen',
  /** Unter dem Häkchen: was es bringt; „Pflicht“ steht schon als Marke darüber. */
  nbPflicht: 'Damit kannst du mit deinem Konto beitragen und bewerten.',
  nbFehler: 'Bitte stimm den Nutzungsbedingungen zu. Ohne sie kannst du mit deinem Konto nichts beitragen und nichts bewerten.',
  /**
   * Direkt unter dem Häkchen der Einwilligung, vor der Abgabe (Art. 7 Abs. 3 S. 3 DSGVO);
   * „Freiwillig“ steht als Marke darüber.
   */
  art9Freiwillig:
    `Ohne diese Einwilligung kannst du suchen und lesen, aber nicht mitmachen. Du kannst sie jederzeit unter „${DATENSCHUTZ_EINSTELLUNGEN}“ widerrufen.`,
  art9Besteht: 'Deine Einwilligung zur Mitwirkung besteht weiter.',
  weiter: 'Weiter',
} as const;
