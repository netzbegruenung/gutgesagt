import { typLabel } from '../content-type-registry';
import { EINWERFEN_TITEL } from '../fangkorb-texte';
import { SORTIERRUNDE_NAME } from '../../sortierrunde/sortierrunde-texte';
import { HAEPPCHEN_NAME } from '../../haeppchen/haeppchen-texte';
import { EINLADUNG_PFAD } from '../einladung/einladung-weg';

export const APP_CONSTANTS = {
  // Breakpoints (should align with CDK breakpoints)
  BREAKPOINTS: {
    MOBILE: 768,
    TABLET: 1024,
    DESKTOP: 1280
  },

  // Touch target sizes (Material Design guidelines)
  TOUCH_TARGETS: {
    MIN_SIZE: 48, // Minimum touch target size in pixels
    RECOMMENDED_SIZE: 56
  },

  // Z-index values
  Z_INDEX: {
    DROPDOWN: 1000,
    STICKY: 1020,
    FIXED: 1030,
    MODAL_BACKDROP: 1040,
    MODAL: 1050,
    POPOVER: 1060,
    TOOLTIP: 1070,
    MOBILE_MENU: 1080,
    TOAST: 1090
  },

  // Animation durations
  ANIMATION: {
    FAST: '0.2s',
    NORMAL: '0.3s',
    SLOW: '0.5s'
  }
};

export const CONTENT_ICONS = {
  COMMENTARY: '💬',
  GENERIC_TEXT: '📄',
  REFERENCE: '🔗',
  SEARCH: '🔍',
  EDIT: '✏️',
  DELETE: '🗑️',
  SUCCESS: '✅',
  ERROR: '❌',
  WARNING: '⚠️',
  INFO: 'ℹ️'
};

export const PAGE_TITLES = {
  HOME: 'Gut gesagt',
  MITSCHREIBEN: 'Mitschreiben',
  UEBEN: 'Üben',
  SEARCH_RESULTS: 'Suchergebnisse',
  CONTRIBUTE: 'Beitragen', // wie der Knopf im Kopf (GLOSSARY: Beitragen ist die Seite, Verfassen ein Weg darauf)
  MEINE_BEITRAEGE: 'Meine Antworten',
  // Eigene Seite fuer Spielgefuehl, Meilensteine, Punkte und Rangliste (Sebastian 01.12.)
  FORTSCHRITT: 'Fortschritt',
  RAW_INPUT: EINWERFEN_TITEL,
  RAW_INPUT_LIST: 'Fundstücke',
  DESTILLIEREN: 'In einem Satz sagen',
  AUSFORMULIEREN: 'Antwort schreiben',
  HIER_FEHLT_EINE_ANTWORT: 'Hier fehlt eine Antwort',
  // Gartenansicht (#783): je Thema Antworten und Aussagen ohne Antwort
  GARTEN: 'Themen im Überblick',
  THEMA: 'Thema',
  // Themen-Runde (Code-Name sortierrunde): Name steht nur in sortierrunde-texte.ts
  SORTIERRUNDE: SORTIERRUNDE_NAME,
  VARIANTEN: 'Varianten',
  KONTER_PROBE: 'Konter-Probe',
  HAEPPCHEN: HAEPPCHEN_NAME,
  ANREGUNGEN: 'Anregungen',
  // Probiermodus (Schalter probiermodus): ohne Konto, alles nur im Tab
  PROBIEREN: 'Ausprobieren',
  MEINE_PROBE: 'Meine Probe',
  BEITRAG: 'Beitrag',
  /** Die Seite eines Kommentars (Maintainer 22.12.2026, vorher „Beitrag“). */
  ANTWORT: 'Antwort',
  AUSSAGE: 'Aussage',
  SHARE_TARGET: 'Geteilter Inhalt',
  // Typnamen aus der Registry
  COMMENTARY: typLabel('commentary'),
  GENERIC_TEXT: typLabel('generic_text'),
  // Die Formularseiten unter /workflow/add-*
  COMMENTARY_FORM: `${typLabel('commentary')} verfassen`,
  GENERIC_TEXT_FORM: `${typLabel('generic_text')} verfassen`,
  IMAGE_FORM: `${typLabel('image')} hinzufügen`,
  POST_FORM: `${typLabel('post')} verfassen`,
  GESPEICHERT: 'Gespeichert',
  LOGIN: 'Anmelden',
  // Vorschau fuer Besucher (/mit-konto): Uebersicht bzw. Rundgang ohne Konto
  MIT_KONTO_RUNDGANG: 'Mitschreiben',
  MIT_KONTO_MODERATION: 'Moderation',
  HELP: 'Hilfe',
  IMPRESSUM: 'Impressum',
  DATENSCHUTZ: 'Datenschutz',
  NUTZUNGSBEDINGUNGEN: 'Nutzungsbedingungen',
  // Wie der Menuepunkt (DATENSCHUTZ_EINSTELLUNGEN in fangkorb-texte.ts, #644)
  EINWILLIGUNG: 'Datenschutz-Einstellungen',
  // Wenn die App nach der Einwilligung fragt (mit Rueckweg), nicht aus dem Profilmenue (UX-Review B18)
  EINWILLIGUNG_FRAGE: 'Einwilligung',
  UEBER: 'Über Gut gesagt',
  EINLADUNG: 'Einladung',
  WILLKOMMEN: 'Willkommen',
  ADMIN: 'Admin'
};

/**
 * Seitentitel je Reiter von „Meine Beiträge“ (?tab=), sichtbar kurz ohne „Meine“ (Sebastian
 * 01.12.); der Kopf nennt den vollen Namen des gewählten Reiters.
 */
export const MEINE_REITER_TITEL = {
  beitraege: PAGE_TITLES.MEINE_BEITRAEGE,
  einwuerfe: 'Meine Fundstücke',
  aussagen: 'Meine Aussagen',
  gemerkt: 'Gemerkt',
  spickzettel: 'Spickzettel',
} as const;

/** Reiter der Seite „Fortschritt“ in der Adresse: /fortschritt?tab=meilensteine. */
export const FORTSCHRITT_TAB_PARAM = 'tab';

export const ROUTES = {
  HOME: '/',
  SEARCH: '/search',
  RESULT: '/result',
  CONTRIBUTE: '/contribute',
  MEINE_BEITRAEGE: '/contributions',
  FORTSCHRITT: '/fortschritt',
  // Ziele der Perlen (v1.9.0); Mitschreiben und Üben leiten vorläufig auf Fangkorb bzw. Häppchen
  MITSCHREIBEN: '/mitschreiben',
  UEBEN: '/ueben',
  RAW_INPUT: '/einwerfen',
  RAW_INPUT_LIST: '/fangkorb',
  DESTILLIEREN: '/destillieren',
  HIER_FEHLT_EINE_ANTWORT: '/hier-fehlt-eine-antwort',
  GARTEN: '/garten',
  THEMA: '/thema',
  SORTIERRUNDE: '/sortieren',
  VARIANTEN: '/varianten',
  KONTER_PROBE: '/konter-probe',
  HAEPPCHEN: '/haeppchen',
  ANREGUNGEN: '/anregungen',
  PROBIEREN: '/probieren',
  BEITRAG: '/beitrag',
  AUSSAGE: '/aussage',
  SHARE_TARGET: '/teilen',
  LOGIN: '/login',
  HELP: '/help',
  // Nach dem ersten Anmelden über eine Einladung ohne Team (einladung-anmelden)
  WILLKOMMEN: '/willkommen'
};

/**
 * Ohne Kopfknopf "Anmelden" für Anonyme: auf /login* ist man schon da (#645), unter /einladung*
 * führte er Neue in die Anmeldung statt in die Registrierung über die Einladung (BDK 05.12.).
 */
export function ohneAnmeldeKnopf(url: string): boolean {
  return [ROUTES.LOGIN, EINLADUNG_PFAD].some(p => unterPfad(url, p));
}

/**
 * Auf /einladung und darunter (nicht /einladungen, die Verwaltung): Anonyme sehen dort keine
 * Navigation, nur das Logo. Die Seite führt ohne Ablenkung zum Konto (07.12.2026).
 */
export function aufEinladung(url: string): boolean {
  return unterPfad(url, EINLADUNG_PFAD);
}

function unterPfad(url: string, pfad: string): boolean {
  const ohneZusatz = url.split(/[?#]/)[0];
  return ohneZusatz === pfad || ohneZusatz.startsWith(pfad + '/');
}

export const STORAGE_KEYS = {
  USER_INFO: 'userInfo',
  AUTH_TOKEN: 'authToken',
  SEARCH_HISTORY: 'searchHistory',
  PREFERENCES: 'userPreferences'
};
