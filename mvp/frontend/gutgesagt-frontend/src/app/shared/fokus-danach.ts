const FOKUSSIERBAR = 'a[href], button:not([disabled]), input:not([disabled]), select, textarea, [tabindex]:not([tabindex="-1"])';

/**
 * Bevor ein Element verschwindet (Karte nach „Person blockieren“, Zeile nach „Aufheben“):
 * den Fokus auf das nächste fokussierbare Element danach setzen, sonst fiele er auf den
 * Seitenanfang (WCAG 2.4.3). Ohne Nachfolger das letzte davor.
 */
export function fokusDanach(element: HTMLElement): void {
  const alle = (Array.from(document.querySelectorAll(FOKUSSIERBAR)) as HTMLElement[]).filter(
    (e) => !element.contains(e) && e.offsetParent !== null,
  );
  const danach = alle.find((e) => element.compareDocumentPosition(e) & Node.DOCUMENT_POSITION_FOLLOWING);
  const davor = alle.filter((e) => element.compareDocumentPosition(e) & Node.DOCUMENT_POSITION_PRECEDING).pop();
  (danach ?? davor)?.focus();
}
