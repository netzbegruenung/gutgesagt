/**
 * „Selbst beitragen“ ohne Konto (Entscheidung Maintainer 17.11., Variante B): drei
 * Bilder aus der angemeldeten Oberfläche mit je einem Satz. Für die Bildfolge aus
 * der Hilfe (/mit-konto?ansicht=rundgang).
 *
 * Die Bilder liegen unter public/vorschau/ und tragen eine Version im Namen: Ein neues
 * Bild bekommt einen neuen Namen, damit kein Browser das alte aus dem Cache zeigt.
 */
export interface VorschauSchritt {
  /** Begriff aus GLOSSARY.md. */
  titel: string;
  satz: string;
  bild: string;
  /** Was auf dem Bild zu sehen ist, für Screenreader. */
  alt: string;
  breite: number;
  hoehe: number;
}

export const VORSCHAU_SCHRITTE: readonly VorschauSchritt[] = [
  {
    titel: 'Fundstück ablegen',
    satz: 'Leg ein Fundstück ab: einen Link, einen Hinweis oder beides.',
    bild: 'vorschau/einwerfen-v1.webp',
    alt:
      'Formular „Schnell einwerfen“ mit einem Link und einem Hinweis für andere, ' +  // woerter-ok: beschreibt das Bild der alten Oberfläche
      'darunter der Knopf „Einwerfen“.',  // woerter-ok: beschreibt das Bild der alten Oberfläche
    breite: 800,
    hoehe: 670,
  },
  {
    titel: 'Antwort schreiben',
    satz: 'Mach aus einem Satz eine Antwort, die alle finden. Das Gegenlesen hilft dir dabei.',
    bild: 'vorschau/ausformulieren-v1.webp',
    alt:
      'Formular für einen Kommentar: Antwort auf „Windräder töten die Vögel!“, der Kommentartext, ' +  // woerter-ok: beschreibt das Bild der alten Oberfläche
      'das Gegenlesen mit zwei Anmerkungen und der Titel.',
    breite: 800,
    hoehe: 909,
  },
  {
    titel: 'Bewerten',
    satz: 'Gib Beiträgen deine Stimme. Die Bewertung auf der Karte zeigt die Güte, deine Stimme zählt mit.',
    bild: 'vorschau/bewerten-v1.webp',
    alt:
      'Karte eines Kommentars mit dem Siegel oben rechts, den Fassungen Kurz, Mittel und Lang ' +  // woerter-ok: beschreibt das Bild der alten Oberfläche
      'und den Stimm-Knöpfen Daumen hoch und Daumen runter.',
    breite: 800,
    hoehe: 613,
  },
];

/**
 * Ohne Konto an Mitschreiben und Ablegen (Maintainer 22.12.2026, vorher „Das erwartet dich mit Konto“ mit
 * drei Schritten): ein Bild der Seite, hell oder dunkel, und drei Sätze, was das Konto dort bringt.
 */
export interface SeitenVorschau {
  /** Name des Bilds: vorschau/<name>-hell-v1.webp und -dunkel-v1.webp. */
  name: string;
  /** Was auf dem Bild zu sehen ist, für Screenreader. */
  alt: string;
  saetze: readonly string[];
}

export const MITSCHREIBEN_VORSCHAU: SeitenVorschau = {
  name: 'mitschreiben',
  alt: 'Mitschreiben mit den Schritten Fund, Satz und Antwort, darunter ein Fund auf dem Stapel.',
  saetze: [
    'Mach aus einem Fund einen Satz, aus dem eine Antwort wird.',
    'Schreib Antworten, die alle finden und kopieren können.',
    'Sieh, welche Fragen noch offen sind.',
  ],
};

export const ABLEGEN_VORSCHAU: SeitenVorschau = {
  name: 'ablegen',
  alt: 'Ablegen mit der Wahl zwischen Gold und Mist, darunter das Feld für den Link.',
  saetze: [
    'Leg einen Link oder Gedanken ab, in Sekunden.',
    'Du oder andere machen daraus eine Antwort.',
    'Sieh später, was aus deinem Fund geworden ist.',
  ],
};

/** Welche Seite die Vorschau zeigt: Ablegen, sonst Mitschreiben. */
export function seitenVorschau(ziel: string): SeitenVorschau {
  return /^\/einwerfen(?:[/?#]|$)/.test(ziel) ? ABLEGEN_VORSCHAU : MITSCHREIBEN_VORSCHAU;
}

/**
 * „So moderieren wir“ (07.12.2026): die zweite Vorschau auf /mit-konto (`?ansicht=moderation`),
 * für alle, die sehen wollen, was mit einer Meldung passiert, ohne Admin zu sein. Nur zeigen,
 * nicht klicken: Bilder aus dem lokalen Entwicklungsstand mit erfundenen Beiträgen, Meldungen
 * und Namen, kein Material aus Test oder Produktion (Vorgabe Jura). Jedes Bild trägt sichtbar das
 * Etikett „Beispiel“ (BEISPIEL_ETIKETT).
 */
export const MODERATION_ANSICHT = 'moderation';
export const MODERATION_TITEL = 'So moderieren wir';
export const BEISPIEL_ETIKETT = 'Beispiel';

export const MODERATION_SCHRITTE: readonly VorschauSchritt[] = [
  {
    titel: 'Melden',
    satz: 'Siehst du etwas, das nicht hierher gehört, meldest du es. Das geht auch ohne Konto.',
    bild: 'vorschau/moderation-melden-v1.webp',
    alt: 'Fenster „Inhalt melden“ an einer erfundenen Antwort: Auswahl des Grunds und ein Feld für eine kurze Beschreibung.',
    breite: 800,
    hoehe: 600,
  },
  {
    titel: 'Prüfen',
    satz: 'Die Moderation liest den gemeldeten Beitrag ganz, bevor sie entscheidet.',
    bild: 'vorschau/moderation-pruefen-v1.webp',
    alt: 'Liste „Offen“ der Moderation mit einer erfundenen Meldung, aufgeklappt mit dem ganzen Text des Beitrags.',
    breite: 800,
    hoehe: 600,
  },
  {
    titel: 'Abweisen oder sperren',
    satz: 'Passt alles, bleibt der Beitrag stehen. Verstößt er gegen die Regeln, wird er gesperrt, mit Grund und Begründung.',
    bild: 'vorschau/moderation-sperren-v1.webp',
    alt: 'Fenster „Beitrag sperren“ mit einem ausgewählten Grund und einer kurzen Begründung.',
    breite: 800,
    hoehe: 600,
  },
  {
    titel: 'Wieder freigeben',
    satz: 'Klärt sich etwas, lässt sich ein gesperrter Beitrag wieder freigeben.',
    bild: 'vorschau/moderation-gesperrt-v1.webp',
    alt: 'Liste „Gesperrt“ der Moderation mit einem erfundenen Beitrag, Grund, Begründung und dem Knopf „Entsperren“.',
    breite: 800,
    hoehe: 600,
  },
];

export const MIT_KONTO_PFAD = '/mit-konto';
/** Wohin es nach der Anmeldung geht; Angemeldete landen sofort dort. */
export const ZIEL_PARAM = 'ziel';
/**
 * `ansicht=rundgang`: die Vorschau „Selbst beitragen“ Bild für Bild statt der Vorschau einer Seite. Der Wert
 * bleibt „rundgang“, weil Links ihn tragen; ein Rundgang (GLOSSARY.md) ist sie seit 07.12.2026
 * nicht mehr, sondern eine Vorschau. `ansicht=moderation`: die Vorschau „So moderieren wir“.
 */
export const ANSICHT_PARAM = 'ansicht';
/** Ziel ohne Angabe: die Beitragen-Seite, dort beginnt auch der echte Rundgang. */
export const STANDARD_ZIEL = '/contribute';

/**
 * Nur Pfade dieser App: mit einem Schrägstrich vorn, nicht zwei (sonst ein fremder Host),
 * keine Steuerzeichen, nicht die Anmeldung und nicht die Vorschau selbst. Alles andere wird STANDARD_ZIEL.
 */
export function vorschauZiel(wert: string | null | undefined): string {
  if (!wert || !wert.startsWith('/') || wert.startsWith('//') || wert.startsWith('/\\')) return STANDARD_ZIEL;
  // Steuerzeichen wie das BFF ablehnen (AuthController): Browser entfernen etwa Tabs aus Adressen
  if (/[\u0000-\u001f\u007f]/.test(wert)) return STANDARD_ZIEL;
  if (wert.startsWith('/login') || wert.startsWith(MIT_KONTO_PFAD)) return STANDARD_ZIEL;
  return wert;
}
