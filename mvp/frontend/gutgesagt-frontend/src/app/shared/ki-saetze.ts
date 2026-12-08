/**
 * Was Gut gesagt an KI nutzt, in einer Fassung für Über, Hilfe und Formulare (Persona-Test
 * Gerd, 13.11.2026): vorher hieß es an einer Stelle „KI schlägt höchstens etwas vor“, an
 * einer anderen „keine KI“.
 *
 * Stand im Code: Die Suche rechnet mit einem Einbettungsmodell (EMBEDDING_MODELL) und
 * zwei NLI-Modellen (NLI_MODELL und der zuschaltbare Bestätiger NLI_BESTAETIGER_MODELL,
 * core/config.py), alle lokal; sie liefern Zahlen, keinen
 * Text (ADR 0005). Gegenlesen, Kürzungsvorschlag und Spracherkennung arbeiten mit festen
 * Regeln und kleinen lokalen Sprachwerkzeugen. Einen Textgenerator gibt es nicht.
 *
 * Kommt ein KI-Vorschlag (GLOSSARY, ADR 0003), stimmen diese Sätze nicht mehr: dann hier
 * ändern, die Datenschutzerklärung über ihr eigenes Ticket. Gegenlesen und
 * Kürzungsvorschlag sagen dasselbe kurz: „ohne generative KI“.
 */

import { ORGANISATION } from './organisation';

/**
 * Der Kernsatz: Gut gesagt selbst nutzt keine generative KI. Über die Beiträge sagt er nur,
 * was gilt: Ein Mensch veröffentlicht und verantwortet sie. „Alle Beiträge schreiben
 * Menschen“ versprach mehr, als die Nutzungsbedingungen regeln (Persona-Test 2, P63); ob
 * und wie generierte Beiträge erlaubt sind, regeln die Nutzungsbedingungen (eigenes Ticket).
 */
const KERNSATZ =
  'Gut gesagt nutzt keine generative KI und schreibt keine Texte. Hinter jedem Beitrag steht ein Mensch, der ihn veröffentlicht.';

/**
 * Möglicher dritter Satz zum Startbestand, Wortlaut c) der Jura-Prüfung vom 08.12.2026 (für
 * Über und Hilfe, ohne „wir“). Ob er dazukommt, entscheidet der Maintainer; dann nur
 * {@link KERNSATZ_MIT_STARTBESTAND} auf true setzen.
 */
export const STARTBESTAND_KI_SCHREIBHILFE = `Die ersten Beiträge wurden mit KI-Schreibhilfe entworfen und vor dem Einstellen von Hand freigegeben; verantwortlich ist die ${ORGANISATION.name}.`;

/** Schalter im Code für den dritten Satz (keine Laufzeit-Einstellung): false bis zur Entscheidung. */
export const KERNSATZ_MIT_STARTBESTAND: boolean = false;

export const KEINE_GENERATIVE_KI = KERNSATZ_MIT_STARTBESTAND ? `${KERNSATZ} ${STARTBESTAND_KI_SCHREIBHILFE}` : KERNSATZ;

/** Was die Suche stattdessen nutzt, ohne Fachbegriffe. */
export const SUCHE_MIT_SPRACHMODELLEN =
  'Die Suche vergleicht Bedeutungen mit Sprachmodellen auf unseren eigenen Servern. ' +
  'Diese Modelle schreiben keine Texte, und deine Eingabe geht an keinen externen Dienst.';
