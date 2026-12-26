/**
 * Trägt eine Einladung mit Team über den Umweg Mail → Passwort → Anmeldung zurück auf
 * /einladung (einladung-anmelden), damit die Person dort gefragt wird, ob sie ins Team will.
 * Der Code steht nur im Browser (hier und im Verlaufseintrag der Einladungsseite), nie in einer
 * Adresse, die BFF oder Keycloak protokollieren.
 *
 * Abgelegt werden nur der Code, nach dem Anlegen eines Kontos die Beitrittsmarke (GLOSSARY
 * „Beitrittsmarke“: Damit zählt der Beitritt nicht als zweite Einlösung) und bis wann der
 * Eintrag gilt: keine Antwort zum Team, kein Teamname, keine Nummer. Der Merker löst nie
 * selbst einen Beitritt aus, denn angemeldet kann auf einem geteilten Gerät jemand anderes sein.
 * Er bleibt, bis die Frage beantwortet ist oder die Seite gesagt hat, dass die Einladung nicht
 * mehr gilt (auch über Neuladen), und gilt so lange wie der
 * Link in der Mail (MAIL_GUELTIG_SEKUNDEN in keycloak_konten.py).
 *
 * Ältere Einträge (mit „kennung“ und „oeffentlich“) gelten weiter, aber nur mit ihrem Code.
 *
 * localStorage statt sessionStorage: Der Link in der Mail öffnet meist einen neuen Tab.
 * Ein gesperrter Speicher wirft nicht; dann bleibt es beim Stand auf dem Server.
 */
export const TEAM_MERKER_SCHLUESSEL = 'gutgesagt-einladung-team';
export const TEAM_MERKER_DAUER_MS = 3 * 24 * 60 * 60 * 1000;

export interface TeamMerker {
  code: string;
  /** Beitrittsmarke aus der Antwort von /einloesen; fehlt ohne Kontoanlage. */
  marke?: string;
}

interface Abgelegt extends TeamMerker {
  bis: number;
}

export function teamMerkerAblegen(merker: TeamMerker, jetzt = Date.now()): void {
  const abgelegt: Abgelegt = {
    code: merker.code,
    ...(merker.marke ? { marke: merker.marke } : {}),
    bis: jetzt + TEAM_MERKER_DAUER_MS,
  };
  try {
    localStorage.setItem(TEAM_MERKER_SCHLUESSEL, JSON.stringify(abgelegt));
  } catch {
    // Ohne Speicher kein Rücksprung; den Link der Einladung noch einmal öffnen.
  }
}

export function teamMerkerLoeschen(): void {
  try {
    localStorage.removeItem(TEAM_MERKER_SCHLUESSEL);
  } catch {
    // Ohne Zugriff liegt dort auch nichts.
  }
}

/** Der gültige Eintrag, ohne ihn zu entfernen; abgelaufene oder kaputte werden verworfen. */
export function teamMerkerLesen(jetzt = Date.now()): TeamMerker | null {
  let roh: string | null;
  try {
    roh = localStorage.getItem(TEAM_MERKER_SCHLUESSEL);
  } catch {
    return null;
  }
  if (!roh) {
    return null;
  }
  try {
    const m = JSON.parse(roh) as Partial<Abgelegt>;
    const gueltig =
      typeof m.code === 'string' && m.code.length > 0 && typeof m.bis === 'number' && m.bis > jetzt;
    if (gueltig) {
      return { code: m.code!, ...(typeof m.marke === 'string' && m.marke ? { marke: m.marke } : {}) };
    }
  } catch {
    // kaputt: wie abgelaufen
  }
  teamMerkerLoeschen();
  return null;
}
