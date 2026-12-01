/**
 * Texte zum Moment, in dem eine unbeantwortete Aussage aus „Hier fehlt eine Antwort“ ihre
 * erste Antwort bekommt (Nutzerfuehrung 13.11.; GLOSSARY „Lücke“). In der Oberfläche heißt
 * die unbeantwortete Aussage sonst „Aussage ohne Antwort“ (GLOSSARY „Unbeantwortete
 * Aussage“, 01.12.2026). Nur der Ausruf „Lücke zu!“ bleibt bis nach der BDK: Die
 * Datenschutzerklärung nennt ihn als Beispiel („Ton bei Erfolgen“), Rechtstexte sind bis
 * dahin eingefroren. Die Stelle „[Hier …]“ im Text heisst seit 13.11. „Platzhalter“.
 */
export const LUECKE = { einzahl: 'Lücke', mehrzahl: 'Lücken' } as const;

/** „Lücke zu.“ auf der Ergebnisseite. */
export const LUECKE_ZU = `${LUECKE.einzahl} zu.`;

/** „Lücke zu!“ als großer Moment (Schalter luecke_zu_gross, #787). */
export const LUECKE_ZU_AUSRUF = `${LUECKE.einzahl} zu!`;

/** Der Hauptknopf danach: ohne Substantiv, damit kein viertes Wort für dasselbe Ding entsteht. */
export const NAECHSTE_LUECKE = 'Noch eine beantworten';
