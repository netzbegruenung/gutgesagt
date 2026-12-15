import { FormularTyp } from '../../shared/formular-adresse';

/** Die Qualitaetsregeln eines Beitragstyps, oben im Formular. */
export interface FormularHilfe {
  /** Immer sichtbar, neben dem Info-Symbol. */
  zeile: string;
  frage: string;
  antwort: string;
  ist: string[];
  istNicht: string[];
  beispiel?: { aussage: string; antwort: string };
  /** Schwach und besser auf dieselbe Aussage, etwa: die Aussage nicht bestaetigen. */
  vorherNachher?: { regel: string; aussage: string; schwach: string; warum: string; besser: string };
  /** Zeigt die Schreibregeln und Schreibhilfen (shared/schreibregeln.ts). */
  schreibregeln?: true;
  /** Zeigt gute und schwache Titel; nur wo der Titel eine Behauptung ist. */
  titelbeispiele?: true;
}

/**
 * Hier gepflegt, damit Formular und spaetere Stellen nicht auseinanderlaufen.
 */
export const FORMULAR_HILFE: Partial<Record<FormularTyp, FormularHilfe>> = {
  commentary: {
    zeile: 'Schreib so, dass auch eine unentschiedene Nachbarin mitgeht.',
    frage: 'Was ist eine Antwort?',
    antwort: 'Ein kurzer Text zu einer Aussage, den man so posten kann.',
    ist: ['Nimmt die Sorge hinter der Aussage ernst', 'Ein Punkt, konkret und alltagsnah'],
    istNicht: [
      'Fremde Texte übernehmen – du gibst deinen Text frei (CC0), das geht nur mit eigenen Worten',
      'Unterstellungen, Lager-Etiketten, Häme',
    ],
    beispiel: {
      aussage: 'Die Grünen wollen uns das Autofahren verbieten',
      antwort:
        'Wer aufs Auto angewiesen ist, soll es auch bleiben dürfen. Es geht um die anderen Wege: dass der Bus öfter fährt und das Kind sicher mit dem Rad zur Schule kommt. Dann ist auf der Straße auch mehr Platz für alle, die fahren müssen.',
    },
    vorherNachher: {
      regel: 'Bestätige die Aussage nicht',
      aussage: 'Die Energiewende macht den Strom teurer.',
      schwach: 'Die Förderung zahlt seit 2022 der Bund, nicht deine Stromrechnung.',
      warum: 'bestätigt: Wir zahlen dafür',
      besser:
        '2022 hat sich der Börsenpreis für Strom mehr als verdoppelt. Der Grund: Gas wurde nach Russlands Angriff knapp und teuer. Sonne und Wind brauchen kein Gas.',
    },
    schreibregeln: true,
    titelbeispiele: true,
  },
  generictext: {
    zeile: 'Knapp und überprüfbar – am besten mit Beleg.',
    frage: 'Was ist eine Hintergrundinfo?',
    antwort: 'Fakten, Zahlen oder Kontext, die eine Antwort stützen.',
    ist: ['Mit Herkunft, damit andere es nachsehen können', 'Ein Punkt: eine Zahl, ein Zusammenhang'],
    istNicht: ['Meinung ohne Beleg (→ Antwort)', 'Fremde Texte übernehmen – in eigenen Worten zusammenfassen (CC0)'],
  },
  post: {
    zeile: 'Ein Post, den man sich zum Vorbild nehmen und teilen kann.',
    frage: 'Was ist ein Post?',
    antwort: 'Ein gelungener Beitrag aus einem sozialen Netzwerk, festgehalten mit Link.',
    ist: ['Fertig und so teilbar, wie er ist', 'Mit Link, damit andere ihn finden'],
    istNicht: [
      'Material, aus dem erst ein Beitrag werden soll (→ Fundstück ablegen)',
      'Den Post abschreiben – beschreib in eigenen Worten, worum es geht (CC0)',
    ],
    schreibregeln: true,
  },
  image: {
    zeile: 'Ein Bild mit Unterschrift, das für sich spricht.',
    frage: 'Was ist ein Bild?',
    antwort: 'Ein Bild, das man so teilen kann, mit einer Unterschrift in eigenen Worten.',
    ist: ['Spricht für sich, auch ohne langen Text', 'Mit einer öffentlich erreichbaren Bild-URL'],
    istNicht: [
      'Bilder, an denen du keine Rechte hast oder auf denen Privatpersonen ohne ihr Einverständnis erkennbar sind',
      'Eine Unterschrift von woanders übernehmen – schreib sie in eigenen Worten (CC0)',
    ],
    schreibregeln: true,
  },
};
