import { ChangeDetectionStrategy, Component, ElementRef, Injector, afterNextRender, computed, inject, signal } from '@angular/core';
import { MAT_BOTTOM_SHEET_DATA, MatBottomSheetRef } from '@angular/material/bottom-sheet';
import { MatIconModule } from '@angular/material/icon';

import { ProfilbildService } from '../../../services/profilbild.service';
import { KontoZeileComponent } from '../konto-zeile/konto-zeile.component';
import { OffeneMeldungenZahlComponent } from '../offene-meldungen-zahl/offene-meldungen-zahl.component';
import type { KontoMenueComponent } from './konto-menue.component';

type Ebene = 'start' | 'hilfe' | 'einstellungen';

/**
 * Das Profilmenü am Handy (Maintainer 22.12.2026, Fassung B „kurze Liste“): ein Blatt über der unteren
 * Leiste mit Level, „Hilfe und Feedback“, „Einstellungen“ und für Admins „Admin“. Hilfe und
 * Einstellungen klappen im selben Blatt auf, „‹“ führt zurück. Was die Zeilen tun, steht allein in
 * KontoMenueComponent (Desktop-Menü), das sich hier als Daten übergibt.
 */
@Component({
  selector: 'app-konto-blatt',
  standalone: true,
  imports: [MatIconModule, KontoZeileComponent, OffeneMeldungenZahlComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="griff" aria-hidden="true"></div>
    @switch (ebene()) {
      @case ('start') {
        <a class="zeile zeile--level" data-testid="level-zeile" [class.level-neu]="konto.meilensteinNeu()"
           [href]="konto.fortschrittPfad" (click)="gehe($event, konto.fortschrittPfad)">
          <img class="bild" [src]="profilbild.bild()" alt="">
          <span class="wort">{{ konto.levelText() }} <span aria-hidden="true">›</span></span>
        </a>
        <button type="button" class="zeile" data-testid="blatt-hilfe" (click)="zu('hilfe')">
          <img class="zeichen" src="perlen/hilfe.svg" alt="" width="28" height="28"><span class="wort">Hilfe und Feedback</span><span class="weiter" aria-hidden="true">›</span>
        </button>
        <button type="button" class="zeile" data-testid="blatt-einstellungen" (click)="zu('einstellungen')">
          <img class="zeichen" src="perlen/einstellungen.svg" alt="" width="28" height="28"><span class="wort">Einstellungen</span><span class="weiter" aria-hidden="true">›</span>
        </button>
        @if (konto.redaktion()) {
          <a class="zeile" data-testid="redaktion-eintrag" href="/redaktion" (click)="gehe($event, '/redaktion')">
            <img class="zeichen" src="perlen/mitschreiben.svg" alt="" width="28" height="28"><span class="wort">Redaktion</span><span class="weiter" aria-hidden="true">›</span>
          </a>
        }
        @if (konto.admin()) {
          <a class="zeile" data-testid="admin-eintrag" href="/admin/dashboard" (click)="gehe($event, '/admin/dashboard')">
            <img class="zeichen" src="perlen/admin.svg" alt="" width="28" height="28"><span class="wort">Admin<app-offene-meldungen-zahl></app-offene-meldungen-zahl></span><span class="weiter" aria-hidden="true">›</span>
          </a>
        }
      }
      @case ('hilfe') {
        <button type="button" class="zeile zeile--zurueck" (click)="zu('start')">
          <span class="weiter" aria-hidden="true">‹</span><span class="wort">Hilfe und Feedback</span><span class="cdk-visually-hidden">, zurück</span>
        </button>
        <button type="button" class="zeile" (click)="tun(konto.hilfe)"><span class="wort">Hilfe</span></button>
        <button type="button" class="zeile" (click)="tun(konto.rundgaenge)"><span class="wort">Rundgänge</span></button>
        <button type="button" class="zeile" (click)="tun(konto.feedback)">
          <img class="zeichen" src="perlen/feedback.svg" alt="" width="28" height="28"><span class="wort">Feedback</span>
        </button>
        @if (konto.umfrageLink(); as link) {
          <a class="zeile" data-testid="umfrage-eintrag" [href]="link" target="_blank" rel="noopener noreferrer" (click)="umfrage()">
            <span class="wort">Deine Meinung</span><span class="dauer">2 Min.</span><span class="cdk-visually-hidden"> (öffnet in neuem Tab)</span>
          </a>
        }
        <a class="zeile" data-testid="ueber-eintrag" href="/about" (click)="gehe($event, '/about')"><span class="wort">Über Gut gesagt</span></a>
      }
      @case ('einstellungen') {
        <button type="button" class="zeile zeile--zurueck" (click)="zu('start')">
          <span class="weiter" aria-hidden="true">‹</span><span class="wort">Einstellungen</span><span class="cdk-visually-hidden">, zurück</span>
        </button>
        @if (konto.angaben(); as a) {
          <app-konto-zeile class="konto" [angaben]="a" [mitKennung]="false" data-testid="konto-kopf"></app-konto-zeile>
        }
        <fieldset class="zeile zeile--wahl" data-testid="farbschema-wahl">
          <legend class="cdk-visually-hidden">Erscheinungsbild</legend>
          <span class="wort" aria-hidden="true">Erscheinungsbild<span class="stand">{{ farbStand() }}</span></span>
          <span class="farbwahl">
            @for (w of konto.farbwahlen; track w.wert) {
              <label class="farbe"><input type="radio" name="farbschema" class="cdk-visually-hidden" [value]="w.wert"
                [checked]="konto.farbschema.wahl() === w.wert" (change)="konto.farbschema.waehlen(w.wert)"><span>{{ w.name }}</span></label>
            }
          </span>
        </fieldset>
        <button type="button" class="zeile" (click)="tun(konto.profilbild)"><span class="wort">Profilbild wählen<span class="stand">{{ profilbild.gewaehlt() ? 'Selbst gewählt' : 'Automatisch vergeben' }}</span></span><span class="weiter" aria-hidden="true">›</span></button>
        <button type="button" class="zeile" (click)="tun(konto.einwilligung)"><span class="wort">{{ konto.datenschutzEinstellungen }}<span class="stand">Einwilligung, Spielgefühl, Konto löschen</span></span><span class="weiter" aria-hidden="true">›</span></button>
        @if (konto.verwaltenUrl(); as url) {
          <a class="zeile" data-testid="konto-verwalten-eintrag" [href]="url" target="_blank" rel="noopener">
            <span class="wort">Konto verwalten<mat-icon class="neues-fenster" aria-hidden="true">open_in_new</mat-icon><span class="cdk-visually-hidden"> (öffnet ein neues Fenster)</span><span class="stand">Passwort und angemeldete Geräte</span></span>
          </a>
        }
        @if (konto.admin()) {
          <button type="button" class="zeile" data-testid="wie-neu-eintrag" (click)="tun(konto.wieNeuAnsehen)"><span class="wort">Mein Konto wie neu ansehen</span></button>
        }
        <button type="button" class="zeile zeile--abmelden" (click)="tun(konto.abmelden)"><span class="wort">Abmelden</span></button>
        <p class="version" data-testid="menue-version">Version {{ konto.version }}@if (konto.angaben(); as a) {<span [title]="'Deine Kennung: ' + a.kennung" data-testid="menue-kennung"> · Kennung {{ a.kennungKurz }}</span>}</p>
      }
    }
  `,
  styles: [
    `
      :host {
        display: block;
        padding-bottom: 8px;
      }

      .griff {
        width: 40px;
        height: 4px;
        margin: 4px auto 12px;
        border-radius: 2px;
        background: var(--feldrand);
      }

      .zeile {
        display: flex;
        align-items: center;
        gap: 14px;
        width: 100%;
        min-height: 52px;
        padding: 4px 0;
        box-sizing: border-box;
        border: 0;
        border-top: 1px solid var(--linie);
        background: none;
        color: var(--text);
        font: inherit;
        font-size: 17px;
        text-align: left;
        text-decoration: none;
        cursor: pointer;
      }

      .zeile--level,
      .zeile--zurueck {
        border-top: 0;
        color: var(--akzent-schrift);
        font-weight: 700;
      }

      .zeile--level {
        padding-bottom: 12px;
      }

      .level-neu {
        background: var(--primaer-tint);
      }

      .zeile:focus-visible {
        outline: 3px solid var(--akzent-tanne);
        outline-offset: -3px;
      }

      .stand {
        display: block;
        font-size: 14px;
        font-weight: 400;
        color: var(--text-leise);
      }

      .zeile--wahl {
        flex-wrap: wrap;
        gap: 8px;
        margin: 0;
        padding: 10px 0;
        cursor: default;
      }

      .zeile--wahl .wort {
        flex: 1 1 100%;
      }

      .farbwahl {
        display: flex;
        width: 100%;
        padding: 3px;
        border: 1px solid var(--feldrand);
        border-radius: 999px;
      }

      .farbe {
        flex: 1;
        display: flex;
        cursor: pointer;
      }

      .farbe span {
        flex: 1;
        display: grid;
        place-items: center;
        min-height: 44px;
        border-radius: 999px;
        font-size: 16px;
      }

      .farbe input:checked + span {
        background: var(--akzent-tanne);
        color: var(--flaeche);
        font-weight: 700;
      }

      .farbe input:focus-visible + span {
        outline: 3px solid var(--akzent-tanne);
        outline-offset: 2px;
      }

      @media (forced-colors: active) {
        .farbe input:checked + span {
          border: 3px solid Highlight;
        }
      }

      /* Abgesetzt: Abmelden ist keine Einstellung */
      .zeile--abmelden {
        margin-top: 20px;
      }

      .bild {
        width: 48px;
        height: 48px;
        border: 2px solid var(--akzent-tanne);
        border-radius: 50%;
      }

      .zeichen {
        flex: none;
        width: 28px;
        font-size: 24px;
        text-align: center;
      }

      .wort {
        flex: 1;
        min-width: 0;
      }

      .weiter {
        font-size: 20px;
        color: var(--text-leise);
      }

      .dauer {
        font-size: 14px;
        color: var(--text-leise);
      }

      .konto {
        padding: 0 0 12px;
      }

      .neues-fenster {
        width: 16px;
        height: 16px;
        margin-left: 6px;
        font-size: 16px;
        vertical-align: middle;
      }

      .version {
        margin: 0;
        padding: 8px 0 0;
        border-top: 1px solid var(--linie);
        font-size: var(--schrift-meta, 13px);
        color: var(--text-leise);
      }
    `,
  ],
})
export class KontoBlattComponent {
  protected readonly konto = inject<KontoMenueComponent>(MAT_BOTTOM_SHEET_DATA);
  protected readonly profilbild = inject(ProfilbildService);
  protected readonly ebene = signal<Ebene>('start');
  protected readonly farbStand = computed(() => {
    const wahl = this.konto.farbschema.wahl();
    if (wahl === 'auto') return `Wie dein Gerät, gerade ${this.konto.farbschema.dunkel() ? 'Nacht' : 'Tag'}`;
    return wahl === 'dark' ? 'Immer Nacht' : 'Immer Tag';
  });
  private readonly blatt = inject<MatBottomSheetRef<KontoBlattComponent>>(MatBottomSheetRef);
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
  private readonly injector = inject(Injector);

  /** Wechselt die Liste im Blatt; der Fokus geht auf ihre erste Zeile, sonst landete er im Leeren. */
  protected zu(ebene: Ebene): void {
    this.ebene.set(ebene);
    afterNextRender(() => this.host.nativeElement.querySelector<HTMLElement>('.zeile')?.focus(), { injector: this.injector });
  }

  /** Erst das Blatt zu, dann die Handlung: Dialoge bekommen so den Fokus. */
  protected tun(handlung: () => void): void {
    this.blatt.dismiss();
    handlung.call(this.konto);
  }

  /** Link im neuen Tab: merken und das Blatt zu. */
  protected umfrage(): void {
    this.konto.umfrageGeklickt();
    this.blatt.dismiss();
  }

  protected gehe(event: MouseEvent, pfad: string): void {
    this.konto.gehe(event, pfad);
    if (event.defaultPrevented) {
      this.blatt.dismiss();
    }
  }
}
