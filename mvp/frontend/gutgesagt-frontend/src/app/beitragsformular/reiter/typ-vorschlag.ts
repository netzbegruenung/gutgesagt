import { fundstueckAnzeige } from '../../fangkorb/fundstueck-link';
import type { Einwurf } from '../../services/einwurf.service';
import type { FormularTyp } from '../../shared/formular-adresse';
import { plattformAusUrl } from '../../shared/plattform';

type FundAngaben = Pick<Einwurf, 'content' | 'url' | 'image_url'>;

/** Ein Link direkt auf eine Bilddatei, erkannt an der Endung im Pfad; abgerufen wird nichts. */
const BILDDATEI = /\.(?:jpe?g|png|gif|webp|avif|svg)$/i;

function istBilddatei(adresse: string): boolean {
  try {
    return BILDDATEI.test(new URL(adresse).pathname);
  } catch {
    return false;
  }
}

/** Der Link eines Funds, wenn er ein Bild ist: das abgelegte Bild oder eine Bilddatei; sonst null. */
export function bildAdresse(einwurf: FundAngaben): string | null {
  const link = fundstueckAnzeige(einwurf).link;
  return link && (link.bild || istBilddatei(link.href)) ? link.href : null;
}

/**
 * Welcher Reiter zu einem Fund vorgewählt ist (Typ-Vorschlag, GLOSSARY.md), nach festen Regeln
 * (Entscheidung Maintainer 23.12.2026, „Erst nur Regeln“): Bilddatei → Bild, Link auf ein
 * soziales Netzwerk → Post, anderer Link → Hintergrundinfo, nur Text → Antwort.
 *
 * Gerechnet wird beim Öffnen des Formulars aus dem, was der Fund schon hat: kein Modell, kein
 * Abruf des Links, nichts gespeichert. Es ist nur eine Vorwahl; wer selbst einen Reiter wählt,
 * bekommt zu diesem Fund keinen Vorschlag mehr (FormularStandService.eigeneWahl).
 */
export function typVorschlag(einwurf: FundAngaben): FormularTyp {
  if (bildAdresse(einwurf)) {
    return 'image';
  }
  const plattform = plattformAusUrl(fundstueckAnzeige(einwurf).link?.href);
  if (!plattform) {
    return 'commentary';
  }
  return plattform === 'web' ? 'generictext' : 'post';
}
