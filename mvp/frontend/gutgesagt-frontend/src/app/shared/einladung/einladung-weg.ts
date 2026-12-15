/**
 * Die Wege zu einem Konto. EINLADUNG_PFAD: Einlösen einer Einladung ohne Code in der Adresse (#429): /einladung fragt
 * dann nach dem Link oder dem Stück nach #. Ein Text und ein Pfad für alle Stellen, die
 * Besucher dorthin schicken (Hilfe „Mitmachen“). Der Dank nach „Gepostet“ führt seit dem
 * 14.12.2026 auf „Noch kein Konto?“ der Anmeldeseite (KONTO_WEG).
 */
export const EINLADUNG_PFAD = '/einladung';
export const EINLADUNG_EINLOESEN = 'Einladung einlösen';

/**
 * Der Abschnitt „Noch kein Konto?“ der Anmeldeseite: alle Wege zu einem Konto für Personen ohne
 * Einladungslink in der Hand (Einladung einlösen, Einladung über „Feedback“ wünschen, klein
 * darunter mit Schalter `probiermodus` Ausprobieren und Mitglied werden). Für „So bekommst du eine Einladung“ in
 * „Meine Probe“ und den Weg ins Konto nach „Ja, gepostet“ (14.12.2026).
 */
export const KONTO_WEG = { pfad: '/login', abschnitt: 'noch-kein-konto' } as const;
