import {
  ChangeDetectionStrategy,
  Component,
  ElementRef,
  Injector,
  afterNextRender,
  computed,
  inject,
  output,
  signal,
  viewChild,
} from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { RouterLink } from '@angular/router';
import { Clipboard } from '@angular/cdk/clipboard';

import { HaeppchenGeraet, regelSchluessel } from '../haeppchen/haeppchen-geraet';
import { MASCHE_MOTIV, SO_KLINGT_DAS, SPIEL_ZEICHEN } from '../haeppchen/haeppchen-texte';
import { HaeppchenService, SpickzettelRegel } from '../services/haeppchen.service';
import { MerklisteService } from '../services/merkliste.service';
import { ROUTES } from '../shared/constants/app.constants';

/** So viele Karten zeigt eine Runde „Wiederholen“ höchstens. */
export const WIEDERHOLEN_KARTEN = 5;

/** Eine Karte im Reiter: die Regel aus dem Browser, dazu Antwort und Masche vom Server, wenn bekannt. */
export interface SpickzettelKarte {
  regel: string;
  antwort: string | null;
  masche: string | null;
  motiv: string;
}

export const SPICKZETTEL_TEXTE = {
  leer: 'Noch leer. Jedes geschaffte Häppchen legt hier eine Regel ab.',
  ueben: `${SPIEL_ZEICHEN} Häppchen üben`,
  kopieren: 'Kopieren',
  kopiert: 'Kopiert ✓',
  wiederholen: '🔁 Wiederholen',
  wieKonterst: 'Wie konterst du?',
  aufdecken: 'Aufdecken',
  beenden: 'Beenden',
  karteVon: (n: number, m: number) => `Karte ${n} von ${m}`,
  weiter: 'Weiter',
  fertig: 'Fertig',
  gemerkt: '🔖 Gemerkte Antworten anderer',
  nurHier: '📱 Nur auf diesem Gerät',
} as const;

/**
 * Die Regeln aus dem Browser (älteste zuerst) mit den Angaben des Servers verbunden, neueste
 * zuerst. Eine Regel, die der Server nicht mehr kennt (Häppchen entfernt), bleibt ohne
 * Antwort und Masche stehen.
 */
export function spickzettelKarten(regeln: readonly string[], server: readonly SpickzettelRegel[]): SpickzettelKarte[] {
  const jeRegel = new Map(server.map((r) => [regelSchluessel(r.regel), r]));
  return [...regeln].reverse().map((regel) => {
    const r = jeRegel.get(regelSchluessel(regel));
    return {
      regel,
      antwort: r?.antwort?.trim() || null,
      masche: r?.masche?.trim() || null,
      motiv: r?.masche_motiv || MASCHE_MOTIV,
    };
  });
}

/** Eine Runde „Wiederholen“: bis zu WIEDERHOLEN_KARTEN Karten mit Masche und Antwort, gemischt. */
export function wiederholenRunde(karten: readonly SpickzettelKarte[], zufall: () => number = Math.random): SpickzettelKarte[] {
  const reihe = karten.filter((k) => k.masche && k.antwort);
  for (let i = reihe.length - 1; i > 0; i--) {
    const j = Math.floor(zufall() * (i + 1));
    [reihe[i], reihe[j]] = [reihe[j], reihe[i]];
  }
  return reihe.slice(0, WIEDERHOLEN_KARTEN);
}

/**
 * Der Reiter „Spickzettel“ in „Meine Beiträge“ (Entscheidung Maintainer 09.12.2026, ADR 0007):
 * die Regeln aus den geschafften Häppchen als Karten mit Masche, Antwort und „Kopieren“,
 * dazu „Wiederholen“ wie Karteikarten. Welche Regeln drinstehen, weiß nur der Browser
 * (`gutgesagt-haeppchen`); vom Server kommt nur der öffentliche Übungstext aller Häppchen.
 * Wiederholen speichert nichts und bringt keine Punkte. Gemerkte Antworten anderer bleiben
 * im eigenen Reiter „Gemerkt“; hierher führt nur ein Link.
 */
@Component({
  selector: 'app-spickzettel-reiter',
  standalone: true,
  imports: [RouterLink],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @if (runde(); as r) {
      @let k = r[schritt()];
      <section class="karteikarte" data-testid="wiederholen">
        <p class="punkte">
          @for (x of r; track $index) {
            <i aria-hidden="true" [class.ja]="$index < schritt()" [class.jetzt]="$index === schritt()"></i>
          }
          <span class="visually-hidden">{{ T.karteVon(schritt() + 1, r.length) }}</span>
        </p>
        <span class="masche"><span aria-hidden="true">{{ k.motiv }}</span> {{ k.masche }}</span>
        <p class="frage" tabindex="-1" #frage>{{ T.wieKonterst }}</p>
        @if (aufgedeckt()) {
          <div class="hinten" tabindex="-1" #hinten data-testid="wiederholen-antwort">
            <p class="regel">📌 {{ k.regel }}</p>
            <p class="antwort">„{{ k.antwort }}“</p>
          </div>
          <button type="button" class="knopf" (click)="weiter()">{{ schritt() + 1 < r.length ? T.weiter : T.fertig }}</button>
        } @else {
          <button type="button" class="knopf" (click)="aufdecken()" data-testid="aufdecken">{{ T.aufdecken }}</button>
        }
        <button type="button" class="beenden" (click)="beenden()" data-testid="beenden">{{ T.beenden }}</button>
      </section>
    } @else {
      @if (karten().length) {
        <div class="kopf">
          <span class="geraet">{{ T.nurHier }}</span>
          @if (wiederholbar()) {
            <button type="button" class="knopf zwei" (click)="wiederholen()" #wiederholenKnopf data-testid="wiederholen-knopf">{{ T.wiederholen }}</button>
          }
        </div>
        <ul class="karten" aria-label="Spickzettel">
          @for (k of karten(); track k.regel) {
            <li class="karte" data-testid="spickzettel-karte">
              @if (k.masche) {
                <span class="masche"><span aria-hidden="true">{{ k.motiv }}</span> {{ k.masche }}</span>
              }
              <p class="regel">{{ k.regel }}</p>
              @if (k.antwort) {
                <p class="antwort"><span class="leise">{{ soKlingtDas }}</span> „{{ k.antwort }}“</p>
                <button type="button" class="kopier" (click)="kopieren(k)" [attr.aria-label]="(kopiert() === k.regel ? T.kopiert : T.kopieren) + ': ' + k.regel">
                  {{ kopiert() === k.regel ? T.kopiert : '📋 ' + T.kopieren }}
                </button>
              }
            </li>
          }
        </ul>
        <p class="visually-hidden" aria-live="polite">{{ kopiert() ? T.kopiert : '' }}</p>
      } @else {
        <p class="leer" data-testid="spickzettel-leer">{{ T.leer }}</p>
        <a class="knopf" [routerLink]="haeppchenPfad">{{ T.ueben }}</a>
      }
      @if (merkliste.an()) {
        <button type="button" class="zu-gemerkt" (click)="zuGemerkt.emit()" data-testid="zu-gemerkt">{{ T.gemerkt }}</button>
      }
    }
  `,
  styles: [
    `
      :host { display: block; }
      .kopf { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: var(--spacing-sm); margin-bottom: var(--spacing-md); }
      .geraet { font-size: 14px; color: var(--text-leise); }
      .karten { list-style: none; margin: 0; padding: 0; display: grid; gap: var(--spacing-md); }
      @media (min-width: 900px) { .karten { grid-template-columns: 1fr 1fr; } }
      .karte { display: flex; flex-direction: column; align-items: flex-start; gap: var(--spacing-xs); padding: var(--spacing-md);
        border: 1px solid var(--linie); border-radius: var(--border-radius-medium); background: var(--flaeche); }
      .masche { display: inline-flex; gap: 6px; align-items: center; padding: 2px 10px; border-radius: 999px;
        background: var(--primaer-tint); color: var(--akzent-schrift); font-weight: 700; font-size: 14px; }
      .regel { margin: 0; font-size: 18px; font-weight: 700; color: var(--akzent-schrift); }
      .antwort { margin: 0; }
      .leise { color: var(--text-leise); }
      .kopier { min-height: 44px; padding: 0 16px; border: 2px solid var(--akzent-tanne); border-radius: 999px;
        background: var(--flaeche); color: var(--akzent-schrift); font: inherit; font-weight: 700; cursor: pointer; }
      .knopf { display: inline-flex; align-items: center; justify-content: center; min-height: 48px; padding: 0 20px;
        border: 0; border-radius: 999px; background: var(--akzent-tanne); color: #fff; font: inherit; font-weight: 700;
        text-decoration: none; cursor: pointer; }
      .knopf.zwei { background: var(--flaeche); color: var(--akzent-schrift); border: 2px solid var(--akzent-tanne); }
      .leer { color: var(--text-leise); }
      .zu-gemerkt { display: block; min-height: 44px; margin-top: var(--spacing-md); padding: 0; border: 0; background: none;
        color: var(--akzent-schrift); font: inherit; font-weight: 600; text-decoration: underline; cursor: pointer; }
      .karteikarte { display: flex; flex-direction: column; align-items: flex-start; gap: var(--spacing-sm); max-width: 560px;
        padding: var(--spacing-lg, 24px); border: 2px solid var(--linie); border-radius: var(--border-radius-medium); background: var(--flaeche); }
      .punkte { display: flex; gap: 6px; margin: 0; }
      .punkte i { width: 12px; height: 12px; border-radius: 50%; background: var(--linie); }
      .punkte i.ja { background: var(--akzent-tanne); }
      .punkte i.jetzt { background: var(--akzent-schrift); outline: 2px solid var(--primaer-tint); }
      .frage { margin: 0; font-size: 20px; font-weight: 700; }
      .hinten { border-top: 2px dashed var(--linie); padding-top: var(--spacing-sm); width: 100%; }
      .hinten p { margin: 0 0 var(--spacing-xs); }
      .beenden { min-height: 44px; padding: 0; border: 0; background: none; color: var(--text-leise); font: inherit;
        text-decoration: underline; cursor: pointer; }
      .frage:focus, .hinten:focus { outline: none; }
    `,
  ],
})
export class SpickzettelReiterComponent {
  private readonly geraet = inject(HaeppchenGeraet);
  private readonly clipboard = inject(Clipboard);
  readonly merkliste = inject(MerklisteService);
  private readonly server = toSignal(inject(HaeppchenService).regeln(), { initialValue: [] as SpickzettelRegel[] });

  /** Wechsel zum Reiter „Gemerkt“ (die Seite wählt ihn). */
  readonly zuGemerkt = output<void>();

  readonly T = SPICKZETTEL_TEXTE;
  readonly soKlingtDas = SO_KLINGT_DAS;
  readonly haeppchenPfad = ROUTES.HAEPPCHEN;
  readonly karten = computed(() => spickzettelKarten(this.geraet.regeln(), this.server()));
  readonly wiederholbar = computed(() => this.karten().some((k) => k.masche && k.antwort));
  readonly kopiert = signal<string | null>(null);
  readonly runde = signal<SpickzettelKarte[] | null>(null);
  readonly schritt = signal(0);
  readonly aufgedeckt = signal(false);
  private readonly injector = inject(Injector);
  private readonly frage = viewChild<ElementRef<HTMLElement>>('frage');
  private readonly hinten = viewChild<ElementRef<HTMLElement>>('hinten');
  private readonly wiederholenKnopf = viewChild<ElementRef<HTMLElement>>('wiederholenKnopf');

  kopieren(k: SpickzettelKarte): void {
    if (k.antwort && this.clipboard.copy(k.antwort)) {
      this.kopiert.set(k.regel);
    }
  }

  wiederholen(): void {
    const r = wiederholenRunde(this.karten());
    this.schritt.set(0);
    this.aufgedeckt.set(false);
    this.runde.set(r.length ? r : null);
    this.fokus(() => this.frage());
  }

  /** Der Fokus folgt der Karte (WCAG 2.4.3): Der Knopf, der ihn hatte, ist danach weg. */
  aufdecken(): void {
    this.aufgedeckt.set(true);
    this.fokus(() => this.hinten());
  }

  weiter(): void {
    const r = this.runde();
    if (!r || this.schritt() + 1 >= r.length) {
      this.beenden();
      return;
    }
    this.schritt.update((n) => n + 1);
    this.aufgedeckt.set(false);
    this.fokus(() => this.frage());
  }

  /** Zurück zur Liste, der Fokus auf „Wiederholen“. */
  beenden(): void {
    this.runde.set(null);
    this.fokus(() => this.wiederholenKnopf());
  }

  private fokus(ziel: () => ElementRef<HTMLElement> | undefined): void {
    afterNextRender(() => ziel()?.nativeElement.focus(), { injector: this.injector });
  }
}
