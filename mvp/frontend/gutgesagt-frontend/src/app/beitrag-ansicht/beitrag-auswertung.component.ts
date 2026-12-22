import { ChangeDetectionStrategy, ChangeDetectorRef, Component, DestroyRef, ElementRef, HostListener, Input, OnChanges, inject } from '@angular/core';
import { CommonModule } from '@angular/common';
import { RouterLink } from '@angular/router';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { Subject } from 'rxjs';
import { distinctUntilChanged, switchMap } from 'rxjs/operators';
import { MatDialog } from '@angular/material/dialog';

import { AuthService } from '../auth/auth.service';
import { KartenDaten } from '../beitragskarte/karten-daten';
import { herkunftDomain, tragtHerkunftsangaben } from '../beitragskarte/herkunft-text';
import { MerkmaleComponent } from '../netz/merkmale.component';
import { Merkmal } from '../netz/merkmale';
import { GepruefteHerkunft, HerkunftZustand, HerkunftZustandService } from '../services/herkunft-zustand.service';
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

/** Zeichen und Wort je Zustand (nächtliche Prüfung, #1094): nie nur Farbe oder nur Zeichen. */
const ZUSTAND: Record<HerkunftZustand, { zeichen: string; wort: string }> = {
  geht: { zeichen: '✓', wort: 'Link geht' },
  tot: { zeichen: '✕', wort: 'Link geht nicht mehr' },
  nicht_pruefbar: { zeichen: '–', wort: 'Link nicht automatisch prüfbar' },
};

const DATUM = new Intl.DateTimeFormat('de-DE', { day: 'numeric', month: 'numeric', year: 'numeric' });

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
 * „Auswertung dieser Antwort“ unter der Karte auf der Beitragsseite (Schalter detail_netz): ein
 * schlichtes Feld, dessen kleiner Zipfel mittig nach oben zur Karte zeigt; am Handy zuerst nur eine Zeile Vorschau
 * (Maintainer 22.12.2026, vorher Zettel mit Lasche daneben). Drei Formen für drei Arten von Angaben:
 * Herkünfte als Liste mit Domain und Titel, „Gemessen“ als Kacheln (nur Güte und Nutzung, mit der
 * Erklärung der Merkmale), gestrichelt abgetrennt das Etikett (Stil), das gewählt und nicht gemessen
 * ist und darum eine eigene, kurze Erklärung hat. „Link kaputt?“ öffnet „Hinweis geben“ mit
 * vorbelegtem Text; geprüft wird dabei nichts. Mit dem Schalter herkunft_zustand steht je Link, was
 * die nächtliche Prüfung ergab (#1094).
 */
@Component({
  selector: 'app-beitrag-auswertung',
  standalone: true,
  imports: [CommonModule, RouterLink, MerkmaleComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <section class="zettel" [attr.aria-labelledby]="titelId">
      <!-- Am Handy nur die Vorschau, ausklappbar; am Desktop steht alles offen (Maintainer 22.12.2026) -->
      <h2 class="z-titel" [id]="titelId">
        <span class="nur-breit">Auswertung dieser Antwort</span>
        <button type="button" class="vorschau" data-testid="auswertung-vorschau" [attr.aria-expanded]="offen"
                [attr.aria-controls]="titelId + '-inhalt'" (click)="offen = !offen">
          <span class="v-text"><span class="v-titel">{{ offen ? 'Auswertung dieser Antwort' : 'Auswertung' }}</span>&ngsp;
            <span *ngIf="!offen && vorschau" class="v-werte">{{ vorschau }}</span></span>
          <span class="v-pfeil" aria-hidden="true">›</span>
        </button>
      </h2>

      <div class="z-inhalt" [class.zu]="!offen" [id]="titelId + '-inhalt'">

      <div class="abschnitt" *ngIf="herkuenfte.length || entstanden" data-testid="auswertung-herkuenfte">
        <h3>Herkünfte <span class="anzahl" *ngIf="herkuenfte.length">{{ herkuenfte.length }}</span></h3>
        <!-- Erste Zeile: woraus die Antwort entstand, mit Link zum Fund, solange es ihn gibt (17.12.2026) -->
        <p class="entstanden" *ngIf="entstanden" data-testid="auswertung-entstanden">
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
              <span *ngIf="geprueft.get(h.id) as g" class="zustand" [class.tot]="g.zustand === 'tot'" data-testid="herkunft-zustand">
                <span aria-hidden="true">{{ ZUSTAND[g.zustand].zeichen }}</span>
                {{ ZUSTAND[g.zustand].wort }} · geprüft am {{ datum(g.geprueft_am) }}</span>
              <button *ngIf="h.url" type="button" class="kaputt" data-testid="link-kaputt"
                      (click)="linkKaputt(h)">Link kaputt?<span class="cdk-visually-hidden"> {{ h.domain }}</span></button>
            </span>
            <span *ngIf="h.url" class="pfeil" aria-hidden="true">↗</span>
          </li>
        </ul>
      </div>

      <div class="abschnitt" *ngIf="gemessen.length" data-testid="auswertung-gemessen">
        <h3>Gemessen</h3>
        <app-merkmale [merkmale]="gemessen" [legende]="true" [ohneZeichen]="true"></app-merkmale>
      </div>

      <ng-container *ngIf="stil">
        <hr class="trenn">
        <div class="abschnitt" data-testid="auswertung-etikett">
          <h3>Etikett</h3>
          <div class="etikett-reihe" *ngIf="stil">
            <button type="button" class="etikett" data-testid="etikett" [attr.aria-expanded]="etikettOffen"
                    [attr.aria-controls]="etikettOffen ? erklaerungId : null" (click)="etikettUmschalten()">
              <span class="cdk-visually-hidden">Stil: </span>{{ stil }}
            </button>
            <span class="wer">{{ werGewaehlt }}</span>
          </div>
          <div *ngIf="etikettOffen && stil" class="etikett-erklaerung" [id]="erklaerungId" role="region"
               [attr.aria-label]="'Etikett: ' + stil" data-testid="etikett-erklaerung">
            <p><strong>{{ stil }}</strong>: {{ stilErklaerung }}. Beim Schreiben gewählt, nicht gemessen.</p>
            <button type="button" class="e-zu" aria-label="Erklärung schließen" (click)="etikettSchliessen()">×</button>
          </div>
        </div>
      </ng-container>
      </div>
    </section>
  `,
  styles: [
    `
      :host { display: block; }
      .zettel {
        position: relative;
        margin: 14px 16px 0; padding: 14px 16px;
        border: 1px solid transparent; border-radius: 16px; background: var(--flaeche); color: var(--text);
      }
      /* Abstands-Review 20.12.2026 (Befund 10): einheitlich 24 zwischen den Abschnitten, die
         Trennlinie mittig (.trenn nimmt je 12 zurück) */
      .z-inhalt { display: flex; flex-direction: column; gap: 24px; margin-top: 16px; }
      /* Der Zipfel zeigt mittig nach oben zur Karte. Rein dekorativ. */
      .zettel::before {
        content: ''; position: absolute; top: -9px; left: calc(50% - 10px); width: 20px; height: 20px;
        background: inherit; transform: rotate(45deg);
      }
      .z-titel { position: relative; margin: 0; font-size: 1.25rem; line-height: 1.25; }
      .nur-breit { display: none; }
      .vorschau {
        display: flex; align-items: center; gap: 12px; width: 100%; min-height: 44px; padding: 0; border: 0;
        background: none; color: var(--text); font: 700 1rem/1.35 PTSans, sans-serif; text-align: left; cursor: pointer;
      }
      .vorschau:focus-visible { outline: 3px solid var(--text); outline-offset: 4px; border-radius: 8px; }
      .v-text { flex: 1; min-width: 0; }
      .v-werte { display: block; font-size: 0.875rem; font-weight: 400; color: var(--text-leise); }
      .v-pfeil { flex: none; font-size: 1.5rem; line-height: 1; color: var(--akzent-schrift); transform: rotate(90deg); }
      .vorschau[aria-expanded='true'] .v-pfeil { transform: rotate(-90deg); }
      @media (max-width: 1023px) {
        .z-inhalt.zu { display: none; }
      }
      @media (min-width: 1024px) {
        :host { max-width: 450px; } /* so breit wie die Karte */
        .zettel { margin-inline: 0; padding: 20px; }
        .nur-breit { display: inline; }
        .vorschau { display: none; }
      }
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
      .zustand { font-size: 0.875rem; line-height: 1.35; color: var(--text-leise); }
      .zustand.tot { color: var(--fehler); font-weight: 700; }
      .kaputt {
        position: relative; z-index: 1;
        min-height: 44px; margin-block: -6px; padding: 0 8px 0 0; border: 0; background: none; cursor: pointer;
        color: var(--text-leise); font: inherit; font-size: var(--schrift-link);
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
        background: var(--flaeche); transform: translateY(-50%);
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
  /** Nur am Handy von Belang: ob mehr als die Vorschau dasteht. */
  offen = false;
  /** „2 Herkünfte · 12× genutzt“; die Güte steht am Daumen der Karte (Maintainer 22.12.2026) */
  vorschau = '';
  /** Je Kennung der Herkunft, was die nächtliche Prüfung ergab; leer ohne Schalter. */
  geprueft: ReadonlyMap<string, GepruefteHerkunft> = new Map();
  readonly ZUSTAND = ZUSTAND;
  private readonly linkIds$ = new Subject<string>();
  private zuletzt: string | null = null;

  readonly titelId = `auswertung-${++laufendeNummer}`;
  readonly erklaerungId = `${this.titelId}-etikett`;
  private readonly dialog = inject(MatDialog);
  private readonly auth = inject(AuthService);
  private readonly host = inject(ElementRef<HTMLElement>);
  private readonly cdr = inject(ChangeDetectorRef);

  constructor() {
    // Der Name am Etikett hängt an der Anmeldung, wie an der Karte
    this.auth.userInfo$.pipe(takeUntilDestroyed(inject(DestroyRef))).subscribe(() => this.cdr.markForCheck());
    const zustand = inject(HerkunftZustandService);
    this.linkIds$
      .pipe(
        distinctUntilChanged(),
        switchMap((ids) => zustand.zustaende(ids ? ids.split(',') : [])),
        takeUntilDestroyed(),
      )
      .subscribe((geprueft) => {
        this.geprueft = geprueft;
        this.vorschauSetzen();
        this.cdr.markForCheck();
      });
  }

  ngOnChanges(): void {
    this.herkuenfte = this.karte ? herkunftZeilen(this.karte) : [];
    this.gemessen = this.merkmale.filter((m) => GEMESSEN.has(m.schluessel));
    this.entstanden = this.merkmale.find((m) => m.schluessel === 'fangkorb') ?? null;
    this.vorschauSetzen();
    this.linkIds$.next(this.herkuenfte.filter((h) => h.url).map((h) => h.id).join(','));
    if (this.zuletzt !== this.karte?.id) {
      this.zuletzt = this.karte?.id ?? null;
      this.offen = false;
    }
    if (!this.stil) {
      this.etikettOffen = false;
    }
  }

  private vorschauSetzen(): void {
    const zahl = this.herkuenfte.length;
    const tot = this.herkuenfte.filter((h) => this.geprueft.get(h.id)?.zustand === 'tot').length;
    this.vorschau = [
      zahl ? `${zahl} ${zahl === 1 ? 'Herkunft' : 'Herkünfte'}` : null,
      tot ? (tot === 1 ? '1 Link geht nicht mehr' : `${tot} Links gehen nicht mehr`) : null,
      this.merkmale.find((m) => m.schluessel === 'nutzung')?.wert,
    ].filter(Boolean).join(' · ');
  }

  datum(wert: string): string {
    return DATUM.format(new Date(wert));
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
