import { Component, Input } from '@angular/core';
import { CommonModule } from '@angular/common';

import { FormularTyp } from '../../shared/formular-adresse';
import { HilfeUmschalterComponent } from '../../shared/components/hilfe-umschalter/hilfe-umschalter.component';
import { AntwortenOderLiegenLassenComponent } from '../../shared/components/antworten-oder-liegen-lassen/antworten-oder-liegen-lassen.component';
import { ImRundgangComponent } from '../../rundgang/im-rundgang.component';
import { FORMULAR_HILFE, FormularHilfe } from './formular-hilfe-texte';
import { typEmoji } from '../../shared/content-type-registry';
import {
  ERFUNDENES_MELDEN,
  ANTWORTEN_ODER_LIEGEN_LASSEN,
  SCHREIBHILFEN,
  SCHREIBREGELN,
  TITEL_BEISPIELE,
} from '../../shared/schreibregeln';
import { ZeichenComponent } from '../../shared/zeichen/zeichen.component';

/**
 * Kopf eines Beitragsformulars: eine Zeile, worauf es ankommt, und hinter dem
 * Info-Symbol die Regeln (Ist / Ist nicht / Beispiel), bei Kommentar und Post dazu die
 * Schreibregeln und Schreibhilfen. Anfangs zu, ohne Merker. Sperrt nichts.
 */
@Component({
  standalone: true,
  selector: 'app-formular-hilfe',
  imports: [ZeichenComponent, CommonModule, HilfeUmschalterComponent, AntwortenOderLiegenLassenComponent, ImRundgangComponent],
  templateUrl: './formular-hilfe.component.html',
  styleUrls: ['./formular-hilfe.component.css'],
})
export class FormularHilfeComponent {
  @Input({ required: true }) typ!: FormularTyp;

  offen = false;

  readonly schreibregeln = SCHREIBREGELN;
  readonly schreibhilfen = SCHREIBHILFEN;
  readonly titelBeispiele = TITEL_BEISPIELE;
  readonly antwortenOderLiegenLassen = ANTWORTEN_ODER_LIEGEN_LASSEN.frage;
  readonly erfundenesMelden = ERFUNDENES_MELDEN;

  get hilfe(): FormularHilfe | undefined {
    return FORMULAR_HILFE[this.typ];
  }

  /** Das Symbol des Typs wie im Kartenkopf - der Bezug zur Karte, die hier entsteht. */
  get emoji(): string {
    return typEmoji(this.typ);
  }

  get panelId(): string {
    return `formular-hilfe-${this.typ}`;
  }
}
