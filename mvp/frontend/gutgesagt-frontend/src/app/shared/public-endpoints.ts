/**
 * Pfade, bei denen der Auth-Interceptor einen 401 NICHT in einen Redirect auf /login
 * uebersetzt.
 *
 * Diese Liste beantwortet bewusst eine andere Frage als die serverseitige
 * EndpointPolicy (mvp/backend/BFF/Proxy/EndpointPolicy.cs) und ist deshalb nicht mit
 * ihr identisch -- sie ist keine Kopie, die auseinandergelaufen ist:
 *
 * - '/api/v1/voting/' steht hier, ist aber NICHT oeffentlich. Voting verlangt eine
 *   Anmeldung; die Komponenten behandeln den 401 selbst und zeigen einen Hinweis,
 *   statt die Seite zu verlassen.
 * - '/api/user-info' und '/api/check-session' sind Anmelde-Pruefungen. Sie antworten
 *   auch Besuchern mit 200 (isAuthenticated = false, sitzung.ts); stehen bleiben sie, damit
 *   eine 401 von einem aelteren BFF waehrend eines Rollouts nicht auf /login umleitet.
 * - '/api/auth/' ist die Anmeldung selbst. Ein 401 dort heisst "falsches Passwort";
 *   das Formular zeigt den Fehler, ein Redirect auf /login warf es leer zurueck (#512).
 * - '/api/metrics' existiert serverseitig nicht mehr (der Pfad antwortet 404) und
 *   steht hier nur noch, weil auth.interceptor.spec.ts ihn als Beispiel-URL nutzt.
 *
 * Wer einen Endpunkt wirklich oeffentlich machen will, traegt ihn in EndpointPolicy
 * ein -- nur dort entscheidet sich, ob das BFF ihn ohne Anmeldung durchlaesst.
 */
export class PublicEndpoints {
  /**
   * List of API endpoints that are accessible without authentication
   * or should handle authentication errors without redirecting
   */
  public static readonly endpoints: string[] = [
    '/api/v1/search/',
    '/api/v1/metrics/',
    '/api/metrics',
    '/api/user-info',      // Anmelde-Pruefung: 200 auch fuer Besucher, nie Redirect
    '/api/check-session',  // Anmelde-Pruefung: 200 auch fuer Besucher, nie Redirect
    '/api/auth/',          // Anmeldung selbst: 401 = falsche Angaben, kein Redirect (#512)
    '/api/v1/usage/content/',  // Allow anonymous usage tracking
    '/api/v1/usage/trending',   // Allow anonymous access to trending content
    '/api/v1/usage/punkte/status', // Schalter der Punkte, ohne Anmeldung lesbar (UX-Review B20)
    '/api/v1/funktionen',          // oeffentliche Schalter, ohne Anmeldung lesbar (#756)
    '/api/v1/saisons/aktuell',     // Saisonstand, ohne Anmeldung lesbar (#782)
    '/api/v1/konter-probe',        // Konter-Probe ohne Konto (#786)
    '/api/v1/anregungen',          // Anregungen ohne Konto, nur lesend (#804)
    '/api/v1/haeppchen/woche',     // Kontern-Häppchen der Woche, nur Übungstext
    '/api/v1/haeppchen/gezaehlt',  // Wochenzahl geübter Häppchen, ohne Kennung (#935)
    '/api/v1/ereignis',            // Meldungen und Danke ohne Konto, neutraler Sammelpfad (#799)
    '/api/v1/ankunft',             // Ankunft mit Kampagnenwort, ohne Kennung
    '/api/v1/erster-weg',          // erster Schritt nach einer Ankunft, ohne Kennung
    '/api/v1/update-mail/abbestellen', // Abmeldelink der Update-Mail, ohne Konto
    '/api/v1/update-mail/datenschutz', // Absatz der Datenschutzerklärung, auch für Besucher
    '/api/v1/merkliste/datenschutz', // Absatz der Datenschutzerklärung zur Merkliste, auch für Besucher
    '/api/v1/spickzettel/datenschutz', // Absatz der Datenschutzerklärung zum Spickzettel im Konto
    '/api/v1/blockieren/datenschutz', // Absatz der Datenschutzerklärung zum Blockieren, auch für Besucher
    '/api/v1/statement/themen/datenschutz', // ebenso zu den Themenwahlen
    '/api/v1/uebung-wunsch/stand', // „Das will ich“: Stand, auch für Besucher
    '/api/v1/uebung-einreichen/stand', // Übungen einreichen: Absatz der Datenschutzerklärung
    '/api/v1/content/recent',   // oeffentlich am BFF; fehlte hier, ein anonymer
                                // Besucher wurde deshalb auf /login umgeleitet
    '/api/v1/content/beitrag/', // eigene Adresse eines Beitrags (#300), oeffentlich am BFF
    '/api/v1/voting/',      // Voting endpoints - handle auth errors in components, don't redirect
    '/api/v1/moderation/report',  // Allow anonymous content reporting with session ID
    '/api/v1/feedback/senden',    // Feedback auch von Besuchern (#343)
    '/api/v1/suchrueckmeldung/senden', // "Passt nicht zu meiner Suche" auch von Besuchern
    '/api/v1/einladungen/pruefen',   // Einladung oeffnen, noch ohne Konto (#429)
    '/api/v1/einladungen/einloesen',
    '/api/v1/varianten/',            // "N Varianten" auch fuer Besucher (#356)
    '/api/v1/statement/aehnliche',   // "Nicht dabei?" auch fuer Besucher (#642)
    '/api/v1/nachbarn/'              // Netz auf Aussage- und Beitragsseite (detail_netz)
  ];

  /**
   * Checks if a given URL is a public endpoint
   */
  public static isPublicEndpoint(url: string): boolean {
    if (!url) {
      return false;
    }

    return this.endpoints.some(endpoint => url.includes(endpoint));
  }
}
