import { ChangeDetectionStrategy, ChangeDetectorRef, Component, DestroyRef, ElementRef, HostListener, Input, OnChanges, inject } from '@angular/core';
import { CommonModule } from '@angular/common';
import { RouterLink } from '@angular/router';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { MatDialog } from '@angular/material/dialog';

import { AuthService } from '../auth/auth.service';
import { KartenDaten } from '../beitragskarte/karten-daten';
import { herkunftDomain, tragtHerkunftsangaben } from '../beitragskarte/herkunft-text';
import { MerkmaleComponent } from '../netz/merkmale.component';
import { Merkmal } from '../netz/merkmale';
import { hinweisDialogOeffnen } from '../shared/hinweis/hinweis-dialog.component';
import { STIL_ERKLAERUNG, STIL_LABEL } from '../shared/zweck-stil';

let laufendeNummer = 0;

/**
 * Was „Gemessen“ zeigt: Güte und Nutzung (17.12.2026), dazu „mit einer Frage“, das eine Regel erkennt
 * und nicht beim Schreiben gewählt wird (das Etikett zeigt nur den Stil, 17.12.2026). Herkünfte stehen
 * als Liste, die Länge zeigt die Karte.
 */
const GEMESSEN = new Set(['guete', 'nutzung', 'frage']);

/** Eine Zeile unter „Herkünfte“. */
export interface HerkunftZeile {
  id: string;
  /** Die Adresse; ohne steht die Zeile ohne Link und ohne „Link kaputt?“. */
  url: string | null;
  /** „destatis.de“; ohne Adresse leer. */
  domain: string;
  /** Die Beschreibung der Herkunft, von Menschen eingetragen; fehlt sie, steht nur die Domain. */
  titel: string;
  /** Ein Buchstabe auf der Scheibe statt eines Favicons (kein Abruf bei Dritten). */
  buchstabe: string;
}

/** Der Text, mit dem „Link kaputt?“ den Dialog „Hinweis geben“ vorbelegt. */
export function linkKaputtText(zeile: Pick<HerkunftZeile, 'domain' | 'titel'>): string {
  return zeile.titel ? `Link geht nicht: ${zeile.domain} – ${zeile.titel}` : `Link geht nicht: ${zeile.domain}`;
}

/** Die Herkünfte eines Beitrags als Zeilen; gleiche Adressen nur einmal, wie auf der Karte. */
export function herkunftZeilen(karte: KartenDaten): HerkunftZeile[] {
  if (!tragtHerkunftsangaben(karte.typ)) {
    return [];
  }
  const gesehen = new Set<string>();
  const zeilen: HerkunftZeile[] = [];
  karte.quellen.forEach((quelle, i) => {
    const url = quelle.url?.trim() || null;
    if (url) {
      if (gesehen.has(url)) {
        return;
      }
      gesehen.add(url);
    }
    const domain = url ? herkunftDomain(url) : '';
    const titel = quelle.beschreibung?.trim() || (url ? '' : `Herkunft ${i + 1}`);
    zeilen.push({ id: quelle.id, url, domain, titel, buchstabe: (domain || titel).charAt(0).toLowerCase() });
  });
  return zeilen;
}

/**
 * „Auswertung dieser Antwort“ rechts neben der Karte auf der Beitragsseite (Schalter detail_netz,
 * Entwurf A „Auswertung mit Lasche“, Sebastian 17.12.2026): ein flacher Zettel, dessen Lasche zur
 * Karte zeigt (Desktop nach links, Handy nach oben). Drei Formen für drei Arten von Angaben:
 * Herkünfte als Liste mit Domain und Titel, „Gemessen“ als Kacheln (nur Güte und Nutzung, mit der
 * Erklärung der Merkmale), gestrichelt abgetrennt das Etikett (Stil), das gewählt und nicht gemessen
 * ist und darum eine eigene, kurze Erklärung hat. „Link kaputt?“ öffnet „Hinweis geben“ mit
 * vorbelegtem Text; geprüft wird dabei nichts.
 */
@Component({
  selector: 'app-beitrag-auswertung',
  standalone: true,
  imports: [CommonModule, RouterLink, MerkmaleComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <section class="zettel" [attr.aria-labelledby]="titelId">
      <div class="z-kopf">
        <span class="lupe" aria-hidden="true">🔍</span>
        <h2 class="z-titel" [id]="titelId">Auswertung dieser Antwort</h2>
      </div>

      <div class="abschnitt" *ngIf="herkuenfte.length || entstanden" data-testid="auswertung-herkuenfte">
        <h3><span aria-hidden="true">📚</span> Herkünfte <span class="anzahl" *ngIf="herkuenfte.length">{{ herkuenfte.length }}</span></h3>
        <!-- Erste Zeile: woraus die Antwort entstand, mit Link zum Fund, solange es ihn gibt (17.12.2026) -->
        <p class="entstanden" *ngIf="entstanden" data-testid="auswertung-entstanden">
          <span class="entstanden-zeichen" aria-hidden="true">{{ entstanden.zeichen + ' ' }}</span>
          <span>{{ entstanden.art }}
            <a *ngIf="fundId; else ohneFund" class="entstanden-link" [routerLink]="['/destillieren', fundId]"
               data-testid="auswertung-fund-link">{{ entstanden.wert }}</a>
            <ng-template #ohneFund>{{ entstanden.wert }}</ng-template></span>
        </p>
        <ul class="herkuenfte" *ngIf="herkuenfte.length">
          <li class="herkunft" *ngFor="let h of herkuenfte; trackBy: nachId" [class.ohne-link]="!h.url">
            <span class="scheibe" aria-hidden="true">{{ h.buchstabe }}</span>
            <span class="h-text">
              <a *ngIf="h.url as url; else ohneLink" class="domain" [href]="url" target="_blank" rel="noopener noreferrer"
                 [attr.title]="url">{{ h.domain }}<span class="cdk-visually-hidden"> (öffnet in neuem Tab)</span></a>
              <ng-template #ohneLink></ng-template>
              <span class="h-titel" *ngIf="h.titel">{{ h.titel }}</span>
              <button *ngIf="h.url" type="button" class="kaputt" data-testid="link-kaputt"
                      (click)="linkKaputt(h)">Link kaputt?<span class="cdk-visually-hidden"> {{ h.domain }}</span></button>
            </span>
            <span *ngIf="h.url" class="pfeil" aria-hidden="true">↗</span>
          </li>
        </ul>
      </div>

      <div class="abschnitt" *ngIf="gemessen.length" data-testid="auswertung-gemessen">
        <h3><span aria-hidden="true">📏</span> Gemessen</h3>
        <app-merkmale [merkmale]="gemessen" [legende]="true"></app-merkmale>
      </div>

      <ng-container *ngIf="stil">
        <hr class="trenn">
        <div class="abschnitt" data-testid="auswertung-etikett">
          <h3><span aria-hidden="true">🏷️</span> Etikett</h3>
          <div class="etikett-reihe" *ngIf="stil">
            <button type="button" class="etikett" data-testid="etikett" [attr.aria-expanded]="etikettOffen"
                    [attr.aria-controls]="etikettOffen ? erklaerungId : null" (click)="etikettUmschalten()">
              <span aria-hidden="true">🎙️</span> <span class="cdk-visually-hidden">Stil: </span>{{ stil }}
            </button>
            <span class="wer"><span aria-hidden="true">✋</span> {{ werGewaehlt }}</span>
          </div>
          <div *ngIf="etikettOffen && stil" class="etikett-erklaerung" [id]="erklaerungId" role="region"
               [attr.aria-label]="'Etikett: ' + stil" data-testid="etikett-erklaerung">
            <p><strong>{{ stil }}</strong>: {{ stilErklaerung }}. Beim Schreiben gewählt, nicht gemessen.</p>
            <button type="button" class="e-zu" aria-label="Erklärung schließen" (click)="etikettSchliessen()">×</button>
          </div>
        </div>
      </ng-container>
    </section>
  `,
  styles: [
    `
      :host { display: block; }
      .zettel {
        position: relative;
        /* Abstands-Review 20.12.2026 (Befund 10): einheitlich 24 zwischen den Abschnitten, die
           Trennlinie mittig (.trenn nimmt je 12 zurück) */
        display: flex; flex-direction: column; gap: 24px;
        padding: 16px; border-radius: 20px; background: var(--mulde); color: var(--text);
      }
      /* Die Lasche zeigt zur Karte: am Handy nach oben, am Desktop nach links. Rein dekorativ. */
      .zettel::before {
        content: ''; position: absolute; top: -9px; left: 40px; width: 18px; height: 18px;
        background: inherit; transform: rotate(45deg); border-radius: 3px;
      }
      @media (min-width: 1024px) {
        .zettel::before { top: 56px; left: -9px; }
      }
      .z-kopf { position: relative; display: flex; align-items: center; gap: 10px; }
      .lupe {
        display: inline-flex; flex: none; width: 40px; height: 40px; align-items: center; justify-content: center;
        border-radius: 50%; background: var(--flaeche); font-size: 20px;
      }
      .z-titel { margin: 0; font-family: inherit; font-style: normal; font-size: 1.25rem; font-weight: 700; line-height: 1.25; color: var(--text); }
      .abschnitt { display: flex; flex-direction: column; gap: 8px; }
      h3 { margin: 0; font-family: inherit; font-style: normal; font-size: 1rem; font-weight: 700; color: var(--text); }
      .anzahl { font-weight: 400; color: var(--text-leise); }

      ul { margin: 0; padding: 0; list-style: none; }
      .herkuenfte { display: flex; flex-direction: column; gap: 8px; }
      .herkunft {
        position: relative;
        display: grid; grid-template-columns: 32px minmax(0, 1fr) auto; align-items: center; column-gap: 12px;
        padding: 10px 12px; border: 1px solid var(--linie); border-radius: 12px; background: var(--flaeche);
      }
      .herkunft:not(.ohne-link):hover { border-color: var(--feldrand); }
      .scheibe {
        display: inline-flex; width: 32px; height: 32px; align-items: center; justify-content: center;
        border: 1px solid var(--linie); border-radius: 8px; background: var(--mulde);
        color: var(--text-leise); font-weight: 700; text-transform: uppercase;
      }
      .h-text { display: flex; flex-direction: column; align-items: flex-start; gap: 2px; min-width: 0; }
      .domain {
        color: var(--primaer-text); font-weight: 700; text-decoration: underline; text-underline-offset: 3px;
        overflow-wrap: anywhere;
      }
      /* Die ganze Zeile ist Tippfläche des Links; „Link kaputt?“ liegt darüber */
      .domain::after { content: ''; position: absolute; inset: 0; border-radius: 12px; }
      .domain:focus-visible { outline: none; }
      .herkunft:has(.domain:focus-visible) { outline: 3px solid var(--text); outline-offset: 2px; }
      .h-titel { line-height: 1.35; overflow-wrap: anywhere; }
      .kaputt {
        position: relative; z-index: 1;
        min-height: 32px; padding: 0; border: 0; background: none; cursor: pointer;
        color: var(--text-leise); font: inherit; font-size: var(--schrift-meta, 0.875rem);
        text-decoration: underline; text-underline-offset: 3px;
      }
      .kaputt:hover { color: var(--text); }
      .kaputt:focus-visible { outline: 3px solid var(--text); outline-offset: 2px; border-radius: 4px; }
      .pfeil { color: var(--text-leise); font-size: 1.125rem; }

      .entstanden {
        display: flex; align-items: center; gap: 10px; margin: 0; min-height: 44px;
        padding: 6px 12px; border: 1px solid var(--linie); border-radius: 12px; background: var(--flaeche);
        line-height: 1.35;
      }
      .entstanden-zeichen { flex: none; font-size: 1.125rem; }
      .entstanden-link {
        display: inline-block; min-height: 24px;
        color: var(--primaer-text); font-weight: 700; text-decoration: underline; text-underline-offset: 3px;
      }
      .entstanden-link:focus-visible { outline: 3px solid var(--text); outline-offset: 2px; border-radius: 4px; }
      .trenn { width: 100%; margin: -12px 0; border: 0; border-top: 2px dashed var(--feldrand); }
      .etikett-reihe { display: flex; flex-wrap: wrap; align-items: center; gap: 12px; }
      /* Anhängerform per Pseudo-Element, nicht per clip-path: der schnitte sonst den Fokusring ab */
      .etikett {
        position: relative;
        display: inline-flex; align-items: center; gap: 6px; min-height: 44px; margin-left: 14px; padding: 4px 16px 4px 10px;
        border: 1.5px solid transparent; border-radius: 0 12px 12px 0; background: var(--karte-bild); color: var(--text);
        font: inherit; font-weight: 700; font-size: 1rem; cursor: pointer;
      }
      .etikett::before {
        content: ''; position: absolute; top: 50%; left: -14px; width: 0; height: 0;
        border-style: solid; border-width: 22px 14px 22px 0; border-color: transparent var(--karte-bild) transparent transparent;
        transform: translateY(-50%);
      }
      .etikett::after {
        content: ''; position: absolute; top: 50%; left: -4px; width: 6px; height: 6px; border-radius: 50%;
        background: var(--mulde); transform: translateY(-50%);
      }
      .etikett:hover { border-color: var(--feldrand); }
      .etikett[aria-expanded='true'] { border-color: var(--akzent-tanne); }
      .etikett:focus-visible { outline: 3px solid var(--text); outline-offset: 3px; }
      .wer { color: var(--text-leise); }
      .etikett-erklaerung {
        display: flex; gap: 8px; align-items: flex-start; padding: 10px 12px; border-radius: 12px;
        border: 1.5px dashed var(--feldrand); background: var(--flaeche);
      }
      .etikett-erklaerung p { margin: 0; line-height: 1.4; }
      .e-zu {
        margin-left: auto; min-width: 44px; min-height: 44px; border: 0; background: none; color: var(--text);
        font-size: 22px; cursor: pointer; border-radius: 8px;
      }
      .e-zu:focus-visible { outline: 3px solid var(--text); }
    `,
  ],
})
export class BeitragAuswertungComponent implements OnChanges {
  @Input({ required: true }) karte!: KartenDaten;
  /** Die Merkmale der Seite; „Gemessen“ nimmt Güte, Nutzung und „mit einer Frage“, das Etikett den Stil. */
  @Input() merkmale: Merkmal[] = [];
  /** Der Fund, aus dem die Antwort entstand, solange es ihn gibt: „aus einem Fundstück“ wird dann ein Link. */
  @Input() fundId: string | null = null;

  herkuenfte: HerkunftZeile[] = [];
  gemessen: Merkmal[] = [];
  /** „Entstanden aus einem Fundstück“: die erste Zeile unter „Herkünfte“, nicht mehr im Etikett. */
  entstanden: Merkmal | null = null;
  etikettOffen = false;

  readonly titelId = `auswertung-${++laufendeNummer}`;
  readonly erklaerungId = `${this.titelId}-etikett`;
  private readonly dialog = inject(MatDialog);
  private readonly auth = inject(AuthService);
  private readonly host = inject(ElementRef<HTMLElement>);
  private readonly cdr = inject(ChangeDetectorRef);

  constructor() {
    // Der Name am Etikett hängt an der Anmeldung, wie an der Karte
    this.auth.userInfo$.pipe(takeUntilDestroyed(inject(DestroyRef))).subscribe(() => this.cdr.markForCheck());
  }

  ngOnChanges(): void {
    this.herkuenfte = this.karte ? herkunftZeilen(this.karte) : [];
    this.gemessen = this.merkmale.filter((m) => GEMESSEN.has(m.schluessel));
    this.entstanden = this.merkmale.find((m) => m.schluessel === 'fangkorb') ?? null;
    if (!this.stil) {
      this.etikettOffen = false;
    }
  }

  get stil(): string | null {
    const stil = this.karte?.extra?.stil;
    return stil ? STIL_LABEL[stil] : null;
  }

  get stilErklaerung(): string {
    const stil = this.karte?.extra?.stil;
    return stil ? STIL_ERKLAERUNG[stil] : '';
  }

  /** „von Lena gewählt“: den Namen sieht wie an der Karte nur, wer angemeldet ist. */
  get werGewaehlt(): string {
    const angemeldet = !!this.auth.getUserInfo()?.isAuthenticated;
    if (angemeldet && this.karte.eigen === true) {
      return 'von dir gewählt';
    }
    const name = this.karte.autorName?.trim();
    return angemeldet && name ? `von ${name} gewählt` : 'beim Schreiben gewählt';
  }

  nachId(_: number, zeile: HerkunftZeile): string {
    return zeile.id;
  }

  /** „Link kaputt?“: „Hinweis geben“ mit „Fehler oder Idee“ und dem Text vorbelegt; kein Abruf, keine Prüfung. */
  linkKaputt(zeile: HerkunftZeile): void {
    hinweisDialogOeffnen(this.dialog, {
      inhaltId: this.karte.id,
      inhaltTyp: this.karte.typ ?? '',
      vorbelegt: linkKaputtText(zeile),
    });
  }

  etikettUmschalten(): void {
    this.etikettOffen = !this.etikettOffen;
  }

  etikettSchliessen(): void {
    this.etikettOffen = false;
    this.cdr.markForCheck();
    (this.host.nativeElement as HTMLElement).querySelector<HTMLButtonElement>('.etikett')?.focus();
  }

  @HostListener('keydown.escape')
  escape(): void {
    if (this.etikettOffen) {
      this.etikettSchliessen();
    }
  }
}
