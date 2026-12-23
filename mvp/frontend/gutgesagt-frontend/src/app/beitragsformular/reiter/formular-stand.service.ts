import { Injectable } from '@angular/core';
import type { FormGroup } from '@angular/forms';

import type { Vorbefuellung } from '../../destillieren/destillier-uebergabe.service';
import type { FormularTyp } from '../../shared/formular-adresse';
import type { AntwortAuf } from '../antwort-auf/antwort-auf.component';

/** Was in einem Beitragsformular steht: die gemeinsamen Angaben und alle Felder, wie sie sind. */
export interface FormularInhalt {
  title: string;
  /** Der Text; beim Bild die Bildunterschrift. */
  text: string;
  /** null: Die Aussage aus der Adresse war beim Wechsel noch nicht da; das nächste Formular lädt sie. */
  aussage: AntwortAuf | null;
  themen: string[];
  /** Die Herkunft, nur bei Typen, die eine haben (Antwort, Hintergrundinfo). */
  references?: unknown[];
  felder: Record<string, unknown>;
}

/** Was beim Wechsel des Reiters ins andere Formular mitgeht. */
export interface FormularStand {
  /** Das Formular, für das er gedacht ist. */
  fuer: FormularTyp;
  /** Der Fund in der Adresse; zu einem anderen gehört der Stand nicht. */
  einwurfId: string | null;
  inhalt: FormularInhalt;
  /** Die Felder jedes schon besuchten Reiters, damit etwa eine Kurzfassung beim Zurückwechseln wieder dasteht. */
  jeTyp: Partial<Record<FormularTyp, Record<string, unknown>>>;
  /** Der Fund, schon geladen: Das andere Formular fragt nicht noch einmal. */
  vorbefuellung: Vorbefuellung | null;
  /** Die Aussage aus der Adresse, schon geladen; null, wenn noch niemand danach fragte. */
  adressAussage: { statement_id: string; statement_text: string } | null;
}

/**
 * Trägt das Geschriebene beim Wechsel des Reiters von einem Beitragsformular ins nächste
 * (Schalter formular_reiter) und merkt sich, welchen Reiter die Person zu einem Fund selbst
 * gewählt hat. Nur im Arbeitsspeicher: Ein Neuladen verliert beides, gespeichert wird nichts.
 */
@Injectable({ providedIn: 'root' })
export class FormularStandService {
  private stand: FormularStand | null = null;
  private readonly wahl = new Map<string, FormularTyp>();

  uebergeben(stand: FormularStand): void {
    this.stand = stand;
  }

  /** Einmal: Der Stand gehört dem Formular, das gleich nach dem Wechsel aufgeht. */
  abholen(typ: FormularTyp, einwurfId: string | null): FormularStand | null {
    const stand = this.stand;
    this.stand = null;
    return stand?.fuer === typ && stand.einwurfId === einwurfId ? stand : null;
  }

  /** Der Wechsel mit diesem Stand kam nicht zustande; einen neueren lässt das stehen. */
  verwerfen(stand: FormularStand): void {
    if (this.stand === stand) {
      this.stand = null;
    }
  }

  waehlen(einwurfId: string, typ: FormularTyp): void {
    this.wahl.set(einwurfId, typ);
  }

  /** Der selbst gewählte Reiter zu diesem Fund; er geht vor den Typ-Vorschlag. */
  eigeneWahl(einwurfId: string): FormularTyp | null {
    return this.wahl.get(einwurfId) ?? null;
  }
}

/** Den Inhalt eines Formulars lesen; ``textFeld`` heißt beim Bild ``caption``. */
export function inhaltLesen(form: FormGroup, aussage: AntwortAuf, textFeld = 'text'): FormularInhalt {
  const felder = form.getRawValue() as Record<string, unknown>;
  return {
    title: String(felder['title'] ?? ''),
    text: String(felder[textFeld] ?? ''),
    aussage,
    themen: (felder['themen'] as string[] | null) ?? [],
    ...(felder['references'] ? { references: felder['references'] as unknown[] } : {}),
    felder,
  };
}

/**
 * Den Inhalt des vorigen Reiters einsetzen: erst, was in diesem schon einmal stand, dann die
 * gemeinsamen Angaben. Ist etwas für diesen Typ zu lang (der Titel eines Bilds darf länger sein
 * als der einer Antwort), steht die Meldung gleich da, statt dass nur das Speichern gesperrt ist.
 */
export function inhaltEinsetzen(form: FormGroup, typ: FormularTyp, stand: FormularStand, textFeld = 'text'): void {
  const { title, text, themen, references } = stand.inhalt;
  form.patchValue({
    ...stand.jeTyp[typ],
    title,
    [textFeld]: text,
    themen,
    ...(references ? { references } : {}),
  });
  for (const feld of Object.values(form.controls)) {
    if (feld.hasError('maxlength')) {
      feld.markAsTouched();
    }
  }
}
