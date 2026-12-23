/**
 * Namen und Links der Organisation, die diese Instanz betreibt (CODING_STANDARDS.md,
 * „Organisation-neutral where it costs nothing“). Neue Texte nehmen sie von hier;
 * Bestehendes zieht nach, wenn es aus anderem Grund angefasst wird.
 *
 * Die Angaben für die Rechtstexte (voller Vereinsname, Anschrift, Vorstand) stehen in
 * `legal-entity.ts` und ändern sich nur mit den Rechtstexten; hier steht, wie die
 * Organisation im übrigen Text heißt und wo man sie erreicht.
 */
/** Der Mitgliedsantrag der Organisation; Anmeldeseite und „Mitglied werden“ nutzen dieselbe Adresse. */
const MITGLIEDSANTRAG_URL = 'https://netzbegruenung.de/verein/mitgliedsantrag/';

export const ORGANISATION = {
  name: 'Netzbegrünung',
  vereinsname: 'Netzbegrünung e.V.',
  /** Was der Verein ist, in seinen eigenen Worten: der Zusatz im eingetragenen Namen (`legal-entity.ts`). */
  beschreibung: 'Verein für grüne Netzkultur',
  url: 'https://netzbegruenung.de/',
  /** Die Adresse ohne Protokoll, als sichtbarer Linktext. */
  urlText: 'netzbegruenung.de',
  /** Mitglied werden: der Weg zum Konto über den Netzbegrünung-Login (Anmeldeseite, Designrunde 17.11.). */
  mitgliedsantragUrl: MITGLIEDSANTRAG_URL,
  /**
   * „Mitglied werden“ im Fuß und auf der Über-Seite: derselbe Mitgliedsantrag wie `mitgliedsantragUrl`
   * (Sebastian 12.12.). Eigenes Feld, damit eine andere Organisation hier etwas anderes oder nichts
   * eintragen kann; leer: weder Link noch Knopf. Den Link baut `beitrittLink()`; er hängt nur
   * `quelle=gutgesagt` an. Gut gesagt speichert und zählt dabei nichts.
   */
  beitrittUrl: MITGLIEDSANTRAG_URL as string,
  /**
   * Fragen und Hinweise zu Gut gesagt, neben dem Knopf „Feedback“ (Kontaktwege, #290).
   * Dieselbe Adresse gilt für Sicherheitslücken (SECURITY.md, security.txt; #430); die Warteliste für Einladungen läuft über „Einladung erbitten“ auf der Anmeldeseite.
   */
  gutgesagtMail: 'gutgesagt@netzbegruenung.de',
  /** Der Kanal zum Mitmachen. Kein Kontaktweg für Nutzende: Fragen und Fehler gehen über Feedback oder Mail (#290). */
  chat: {
    name: 'Chatbegrünung',
    url: 'https://chatbegruenung.de/channel/GutGesagt',
  },
} as const;

/** Merkmal, an dem die Organisation sieht, dass jemand über Gut gesagt kam. */
export const BEITRITT_QUELLE = 'gutgesagt';

/**
 * Der Link „Mitglied werden“: die Beitrittsadresse mit `quelle=gutgesagt`, an einen vorhandenen
 * Query-String mit `&` angehängt. Ohne gültige Adresse `null`: dann zeigt die Seite nichts davon.
 * `URL` schreibt den Query-String neu (etwa `%20` als `+`); für Beitrittsformulare gleichwertig.
 */
export function beitrittLink(adresse: string | null | undefined): string | null {
  const basis = adresse?.trim();
  if (!basis) {
    return null;
  }
  let url: URL;
  try {
    url = new URL(basis);
  } catch {
    return null;
  }
  if (url.protocol !== 'https:' && url.protocol !== 'http:') {
    return null;
  }
  url.searchParams.set('quelle', BEITRITT_QUELLE);
  return url.toString();
}
