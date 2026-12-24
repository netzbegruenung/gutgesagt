/**
 * Das Zeitfenster der Schnee-Ebene, jedes Jahr gleich, nach der Uhr des Geräts: von Heiligabend
 * bis einschließlich Neujahr. Monate ab 1. Das Fenster liegt über dem Jahreswechsel.
 */
export const WINTER_BEGINN = { monat: 12, tag: 24 } as const;
export const WINTER_ENDE = { monat: 1, tag: 1 } as const;

/** Ob `datum` (in Ortszeit) im Zeitfenster liegt. */
export function istWinterzeit(datum: Date): boolean {
  // Monat und Tag als eine Zahl: 24.12. = 1224, 1.1. = 101
  const tag = (datum.getMonth() + 1) * 100 + datum.getDate();
  return (
    tag >= WINTER_BEGINN.monat * 100 + WINTER_BEGINN.tag || tag <= WINTER_ENDE.monat * 100 + WINTER_ENDE.tag
  );
}
