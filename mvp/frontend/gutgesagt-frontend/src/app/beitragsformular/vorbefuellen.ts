import type { FormGroup } from '@angular/forms';

/**
 * Füllt ein Beitragsformular aus dem Fund, ohne Eigenes zu überschreiben: Der Fund lädt, während
 * die Person schon schreiben kann. Ein Feld wird nur gefüllt, wenn es leer ist und niemand darin
 * war (wer es geleert hat, will es leer), oder wenn noch steht, was hier zuletzt eingesetzt wurde
 * (ein anderer Fund in derselben Seite).
 *
 * ``dirty`` allein genügt nicht: Entwurf, Reiterwechsel und der Weg über die Einwilligung setzen
 * Eigenes per ``patchValue`` ein, das bleibt ``pristine``.
 */
export class Vorbefuellen {
  private readonly zuletzt = new Map<string, unknown>();

  constructor(private readonly form: FormGroup) {}

  /** ``automatisch``: Was das Formular selbst eingetragen hat und der Fund ersetzen darf, je Feld. */
  einsetzen(werte: Record<string, unknown>, automatisch: Record<string, unknown> = {}): void {
    for (const [name, wert] of Object.entries(werte)) {
      const feld = this.form.get(name)!;
      const frei = leer(feld.value)
        ? !feld.dirty
        : gleich(feld.value, this.zuletzt.get(name)) || gleich(feld.value, automatisch[name]);
      if (!frei) {
        continue;
      }
      this.zuletzt.set(name, wert);
      if (!gleich(feld.value, wert)) {
        feld.setValue(wert);
      }
    }
  }
}

function leer(wert: unknown): boolean {
  return Array.isArray(wert) ? wert.length === 0 : !String(wert ?? '').trim();
}

function gleich(a: unknown, b: unknown): boolean {
  return JSON.stringify(a) === JSON.stringify(b);
}
