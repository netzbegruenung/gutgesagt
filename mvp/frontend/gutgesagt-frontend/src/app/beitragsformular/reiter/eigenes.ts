import { plattformAusUrl } from '../../shared/plattform';
import { ZWECK_STANDARD } from '../../shared/zweck-stil';
import type { FormularStand } from './formular-stand.service';

/** Diese Felder gelten für alle Reiter; was davon in ``jeTyp`` liegt, ist überholt. */
const GEMEINSAM = ['title', 'text', 'caption', 'themen', 'references'];

/**
 * Steht in einem der Reiter etwas, das nicht aus dem Fund, der Adresse oder der Grundeinstellung
 * kommt? Dann ginge es ohne Rückfrage still verloren.
 */
export function hatEigenes({ inhalt, jeTyp, vorbefuellung: fund, adressAussage }: FormularStand): boolean {
  const { title, text, aussage, themen, references = [] } = inhalt;
  if (text.trim() || (title.trim() && title !== fund?.titel)) {
    return true;
  }
  if (aussage?.text && aussage.text !== adressAussage?.statement_text) {
    return true;
  }
  if (themen.some((thema) => !fund?.themen?.includes(thema)) || !nurHerkunftDesFunds(references, fund?.url)) {
    return true;
  }
  const vorbelegt: Record<string, unknown> = {
    url: fund?.url,
    image_url: fund?.bildUrl,
    zweck: ZWECK_STANDARD,
  };
  return Object.values(jeTyp).some((felder) =>
    Object.entries(felder ?? {}).some(([name, wert]) => {
      if (GEMEINSAM.includes(name) || leer(wert)) {
        return false;
      }
      return wert !== (name === 'platform' ? plattformAusUrl(String(felder?.['url'] ?? '')) : vorbelegt[name]);
    }),
  );
}

/** Höchstens der Link des Funds, ohne eigene Notiz daran. */
function nurHerkunftDesFunds(references: unknown[], url: string | null | undefined): boolean {
  return references.every((eintrag) => {
    const { reference_string, description } = eintrag as { reference_string?: string; description?: string | null };
    return reference_string === url && !description?.trim();
  });
}

function leer(wert: unknown): boolean {
  return Array.isArray(wert) ? wert.length === 0 : !String(wert ?? '').trim();
}
