/**
 * „Zuletzt von dir genutzt“ (Rundgang 28.11.): welche Antworten diese Person in diesem
 * Browser zuletzt kopiert oder geteilt hat, damit sie sie unter „Meine Beiträge“
 * wiederfindet. Im localStorage unter einem festen Schlüssel, je Eintrag nur die Nummer
 * des Beitrags und der Tag (keine Uhrzeit), höchstens ZULETZT_HOECHSTENS, neueste zuerst.
 * Keine Kennung, kein Prüfwert; nichts davon geht an den Server.
 *
 * Gelöscht beim Abmelden und beim nächsten Anmelden (AuthService, keycloakAnmelden), beim
 * Widerruf der Art.-9-Einwilligung und mit „Liste leeren“; Einträge über ZULETZT_TAGE
 * verwirft das Lesen. Alles nur angemeldet und mit dem Not-Aus ZULETZT_GENUTZT_MERKER
 * (ZuletztGenutztService). Diese Datei ohne Angular, damit AuthService sie ohne
 * Importkreis nutzt.
 */
export const ZULETZT_GENUTZT_SCHLUESSEL = 'gutgesagt-zuletzt-genutzt';
export const ZULETZT_HOECHSTENS = 10;
export const ZULETZT_TAGE = 14;

export interface ZuletztGenutzt {
  id: string;
  /** Der Tag des Kopierens oder Teilens, YYYY-MM-DD in der Zeit des Geräts. */
  tag: string;
}

const TAG = /^\d{4}-\d{2}-\d{2}$/;

/** Der Tag eines Zeitpunkts als YYYY-MM-DD in der Zeit des Geräts. */
export function tagVon(zeit: Date): string {
  const zwei = (n: number) => `${n}`.padStart(2, '0');
  return `${zeit.getFullYear()}-${zwei(zeit.getMonth() + 1)}-${zwei(zeit.getDate())}`;
}

/** Ganze Tage zwischen zwei YYYY-MM-DD, unabhängig von Uhrzeit und Sommerzeit. */
export function tageZwischen(von: string, bis: string): number {
  const utc = (tag: string) => {
    const [j, m, t] = tag.split('-').map(Number);
    return Date.UTC(j, m - 1, t);
  };
  return Math.round((utc(bis) - utc(von)) / 86_400_000);
}

/** Nur gültige Einträge, nicht älter als ZULETZT_TAGE, jede Nummer einmal, höchstens zehn. */
export function bereinigt(roh: unknown, heute: string): ZuletztGenutzt[] {
  if (!Array.isArray(roh)) {
    return [];
  }
  const gesehen = new Set<string>();
  const liste: ZuletztGenutzt[] = [];
  for (const eintrag of roh) {
    const id = eintrag?.id;
    const tag = eintrag?.tag;
    if (typeof id !== 'string' || !id || typeof tag !== 'string' || !TAG.test(tag) || gesehen.has(id)) {
      continue;
    }
    const alter = tageZwischen(tag, heute);
    if (alter < 0 || alter >= ZULETZT_TAGE) {
      continue;
    }
    gesehen.add(id);
    liste.push({ id, tag });
  }
  return liste.slice(0, ZULETZT_HOECHSTENS);
}

/** Den Eintrag entfernen; ohne Speicher gibt es nichts zu entfernen. */
export function zuletztGenutztEntfernen(): void {
  try {
    localStorage.removeItem(ZULETZT_GENUTZT_SCHLUESSEL);
  } catch {
    // Ohne Speicher gibt es nichts zu entfernen.
  }
}
