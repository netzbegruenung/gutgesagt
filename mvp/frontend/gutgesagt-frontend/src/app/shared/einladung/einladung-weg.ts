/**
 * Der Weg zum Einlösen einer Einladung ohne Code in der Adresse (#429): /einladung fragt
 * dann nach dem Link oder dem Stück nach #. Ein Text und ein Pfad für alle Stellen, die
 * Besucher dorthin schicken (Hilfe „Mitmachen“). Der Dank nach „Gepostet“ führt seit dem
 * 14.12.2026 auf „Noch kein Konto?“ der Anmeldeseite (EINLADUNG_WEG).
 */
export const EINLADUNG_PFAD = '/einladung';
export const EINLADUNG_EINLOESEN = 'Einladung einlösen';

/**
 * Der Abschnitt „Noch kein Konto?“ der Anmeldeseite: alle Wege ohne Einladung (Einladung
 * einlösen, Mitglied werden, Warteliste über „Feedback“). Für „So bekommst du eine Einladung“ in
 * „Meine Probe“ und den Weg ins Konto nach „Ja, gepostet“ (14.12.2026).
 */
export const EINLADUNG_WEG = { pfad: '/login', abschnitt: 'noch-kein-konto' } as const;
