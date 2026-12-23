import { ChangeDetectionStrategy, Component, ElementRef, EventEmitter, Input, Output, ViewChild } from '@angular/core';
import { CommonModule } from '@angular/common';
import { Thema } from '../../services/dtos/themenDtos';
import { HOECHSTENS_THEMEN_JE_AUSSAGE } from '../../services/themen.service';

/** Die Grenze in Worten fuer den Hinweis; nur die, die vorkommen. */
const ZAHLWORT: Record<number, string> = { 2: 'zwei', 3: 'drei' };

let naechsteKennung = 0;

/**
 * Themen waehlen hinter einem Knopf „Thema“, der ein Raster aufklappt (Maintainer 19.12. und
 * 23.12.2026); die Gewaehlten stehen auf dem Knopf, die Vorschlaege darueber. `immerOffen`: ohne
 * Knopf, wo das Waehlen die Aufgabe ist (Themen-Runde) oder schon ein eigener Knopf davor steht.
 * Optional: fuer eine Aussage bis zu drei, beim Einwerfen bis zu zwei
 * (`hoechstens`). Jedes Thema ist ein Umschalter; ist die Grenze erreicht, lassen sich
 * weitere erst nach dem Abwaehlen eines davon waehlen. Nach der Regel „Gefuellt = tun“
 * (Sebastian 16.12.): waehlbar ein Umriss mit „+“, gewaehlt zarte Toenung, Strich und Haken,
 * nie gefuellt wie ein Knopf (themen.css).
 *
 * Themenvorschlaege (#401, `vorschlaege`): eine eigene Zeile „Vorschlag:“ ueber der Liste,
 * je noch nicht gewaehltem Vorschlag ein gestrichelter Chip „+ Thema“, dazu „Übernehmen“.
 * Ein Tipp auf einen Vorschlag waehlt ihn (dann ist er aus der Zeile weg), „Übernehmen“
 * waehlt alle, soweit die Grenze reicht. In der Liste selbst ist nichts hervorgehoben: Ein
 * hervorgehobener Chip sah aus wie schon gewaehlt (Sebastian 23.11.). Gewaehlt wird nie von
 * selbst. Ist die Grenze erreicht oder alles gewaehlt, fehlt die Zeile.
 */
@Component({
  selector: 'app-themen-auswahl',
  standalone: true,
  imports: [CommonModule],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <ng-container *ngIf="offeneVorschlaege as offen">
    <div *ngIf="offen.length" class="themen-vorschlag" role="group" aria-label="Vorgeschlagene Themen">
      <span class="vorschlag-titel" aria-hidden="true">Vorschlag:</span>
      <button *ngFor="let thema of offen" type="button" class="chip vorschlag-chip"
              [attr.aria-label]="thema.name + ' übernehmen'"
              (click)="uebernehmen([thema])"><span class="vorschlag-plus" aria-hidden="true">+</span><img *ngIf="thema.motiv" class="thema-motiv" [src]="thema.motiv" alt="" aria-hidden="true" width="18" height="18">{{ thema.name }}</button>
      <button type="button" class="vorschlag-alle" (click)="uebernehmen(offen)">{{ alleUebernehmenText(offen.length) }}</button>
    </div>
    </ng-container>
    <div class="themen-klappe" (keydown.escape)="schliessen($event)">
    <button #knopf *ngIf="!immerOffen" type="button" class="themen-auswahl-knopf" [class.an]="gewaehlt.length > 0"
            [attr.aria-expanded]="offen" [attr.aria-controls]="rasterId" (click)="offen = !offen">
      <img src="perlen/etikett.svg" alt="" width="20" height="20">
      <span class="knopf-text">Thema<ng-container *ngIf="gewaehlteNamen">: {{ gewaehlteNamen }}</ng-container></span>
      <span class="pfeil" aria-hidden="true">{{ offen ? '▴' : '▾' }}</span>
    </button>
    <div class="themen-auswahl" role="group" [id]="rasterId" [hidden]="!rasterOffen" [attr.aria-label]="beschriftung">
      <button *ngFor="let thema of themen" type="button" class="chip thema-chip"
              [class.gewaehlt]="istGewaehlt(thema)"
              [attr.aria-pressed]="istGewaehlt(thema)"
              [disabled]="!istGewaehlt(thema) && voll"
              (click)="umschalten(thema)"><span class="thema-zeichen" aria-hidden="true"></span><img *ngIf="thema.motiv" class="thema-motiv" [src]="thema.motiv" alt="" aria-hidden="true" width="18" height="18">{{ thema.name }}</button>
    </div>
    </div>
    <p class="themen-hinweis" [class.fehlt]="hinweisFehlt" [hidden]="!rasterOffen && !hinweisText">{{ hinweis }}</p>
  `,
  styleUrls: ['./themen.css'],
})
export class ThemenAuswahlComponent {
  @Input() themen: Thema[] = [];
  /** Die gewaehlten Schluessel. */
  @Input() gewaehlt: string[] = [];
  @Input() beschriftung = 'Themen';
  /** Wie viele hoechstens; ohne Angabe die Grenze der Aussage. */
  @Input() hoechstens = HOECHSTENS_THEMEN_JE_AUSSAGE;
  /** Vorgeschlagene Schluessel (#401), das naechste zuerst; leer ohne Vorschlag. */
  @Input() vorschlaege: string[] = [];
  /** Eigener Hinweis unter den Chips statt „Bis zu … Themen, optional.“, etwa wenn eins Pflicht ist. */
  @Input() hinweisText: string | null = null;
  /** Der Hinweis sagt, dass etwas fehlt (Gold, Regel 16.12.), etwa noch kein Thema vor dem naechsten Schritt. */
  @Input() hinweisFehlt = false;
  /** Das Raster steht gleich offen, ohne Knopf „Thema“. */
  @Input() immerOffen = false;
  @Output() gewaehltChange = new EventEmitter<string[]>();

  @ViewChild('knopf') private knopf?: ElementRef<HTMLButtonElement>;

  readonly rasterId = `themen-auswahl-${naechsteKennung++}`;
  offen = false;

  get rasterOffen(): boolean {
    return this.immerOffen || this.offen;
  }

  /** Die Namen der Gewaehlten fuer den Knopf, in der Reihenfolge der Wahl. */
  get gewaehlteNamen(): string {
    return this.gewaehlt
      .map((s) => this.themen.find((t) => t.schluessel === s)?.name)
      .filter((name) => !!name)
      .join(', ');
  }

  /** Escape schliesst das Raster; der Fokus geht auf den Knopf. Zu (oder ohne Knopf) gilt Escape dem Drumherum. */
  schliessen(ereignis: Event): void {
    if (!this.immerOffen && this.offen) {
      ereignis.stopPropagation();
      this.offen = false;
      this.knopf?.nativeElement.focus();
    }
  }

  get voll(): boolean {
    return this.gewaehlt.length >= this.hoechstens;
  }

  get hinweis(): string {
    if (this.hinweisText) {
      return this.hinweisText;
    }
    const zahl = ZAHLWORT[this.hoechstens] ?? String(this.hoechstens);
    const grenze = this.hoechstens === 1 ? 'ein Thema, optional.' : `bis zu ${zahl} Themen, optional.`;
    // Solange keins gewaehlt ist, sagt die Zeile, was zu tun ist (Sebastian 16.12.: sonst nicht ersichtlich).
    return this.gewaehlt.length ? grenze[0].toUpperCase() + grenze.slice(1) : `Tipp an, worum es geht: ${grenze}`;
  }

  /** Die Vorschlaege, die noch nicht gewaehlt sind und waehlbar waeren; leer: keine Zeile. */
  get offeneVorschlaege(): Thema[] {
    if (this.voll) {
      return [];
    }
    return this.vorschlaege
      .map((s) => this.themen.find((t) => t.schluessel === s))
      .filter((t): t is Thema => t !== undefined && !this.istGewaehlt(t));
  }

  /** „Übernehmen“, bei zweien „Beide übernehmen“, ab drei „Alle übernehmen“. */
  alleUebernehmenText(anzahl: number): string {
    return anzahl >= 3 ? 'Alle übernehmen' : anzahl === 2 ? 'Beide übernehmen' : 'Übernehmen';
  }

  /** Vorschlaege waehlen, der Reihe nach, soweit die Grenze reicht. */
  uebernehmen(vorschlaege: Thema[]): void {
    const frei = this.hoechstens - this.gewaehlt.length;
    const neu = vorschlaege
      .map((t) => t.schluessel)
      .filter((s) => !this.gewaehlt.includes(s))
      .slice(0, Math.max(0, frei));
    if (neu.length) {
      this.gewaehltChange.emit([...this.gewaehlt, ...neu]);
    }
  }

  istGewaehlt(thema: Thema): boolean {
    return this.gewaehlt.includes(thema.schluessel);
  }

  umschalten(thema: Thema): void {
    if (this.istGewaehlt(thema)) {
      this.gewaehltChange.emit(this.gewaehlt.filter((s) => s !== thema.schluessel));
    } else if (!this.voll) {
      this.gewaehltChange.emit([...this.gewaehlt, thema.schluessel]);
    }
  }
}
