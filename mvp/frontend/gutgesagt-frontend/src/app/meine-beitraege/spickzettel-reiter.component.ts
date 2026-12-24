import {
  ChangeDetectionStrategy,
  Component,
  ElementRef,
  Injector,
  afterNextRender,
  computed,
  effect,
  inject,
  output,
  signal,
  untracked,
  viewChild,
} from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { RouterLink } from '@angular/router';
import { Clipboard } from '@angular/cdk/clipboard';

import { HaeppchenGeraet, regelSchluessel } from '../haeppchen/haeppchen-geraet';
import { MASCHE_MOTIV, SO_KLINGT_DAS } from '../haeppchen/haeppchen-texte';
import { HaeppchenService, SpickzettelRegel } from '../services/haeppchen.service';
import { MerklisteService } from '../services/merkliste.service';
import { HaeppchenVerweis, KontoEintrag, SpickzettelKontoService } from '../services/spickzettel-konto.service';
import { ROUTES } from '../shared/constants/app.constants';
import { ZeichenComponent } from '../shared/zeichen/zeichen.component';

/** So viele Karten zeigt eine Runde „Wiederholen“ höchstens. */
export const WIEDERHOLEN_KARTEN = 5;

/** Eine Karte im Reiter: die Regel aus Konto oder Browser, dazu Antwort und Masche vom Server, wenn bekannt. */
export interface SpickzettelKarte {
  regel: string;
  antwort: string | null;
  masche: string | null;
  motiv: string;
  /** Die Einträge im Konto mit dieser Regel (leer: nur im Browser) */
  konto: HaeppchenVerweis[];
  /** Ob die Regel (auch) im Browser steht */
  geraet: boolean;
  /** Das Häppchen, aus dem die Regel stammt, für die Übernahme ins Konto; null: unbekannt */
  herkunft: HaeppchenVerweis | null;
}

export const SPICKZETTEL_TEXTE = {
  leer: 'Noch leer. Jede geschaffte Übung legt hier eine Regel ab.',
  ueben: 'Zur Übung',
  kopieren: 'Kopieren',
  kopiert: 'Kopiert ✓',
  wiederholen: '🔁 Wiederholen',
  wieKonterst: 'Wie konterst du?',
  aufdecken: 'Aufdecken',
  beenden: 'Beenden',
  karteVon: (n: number, m: number) => `Karte ${n} von ${m}`,
  weiter: 'Weiter',
  fertig: 'Fertig',
  gemerkt: 'Gemerkte Antworten anderer',
  nurHier: '📱 Nur auf diesem Gerät',
  entfernen: 'Entfernen',
  uebernehmenFrage: (n: number) => (n === 1 ? '📱 1 Regel ist nur auf diesem Gerät. Ins Konto?' : `📱 ${n} Regeln sind nur auf diesem Gerät. Ins Konto?`),
  uebernehmen: 'Übernehmen',
  nein: 'Nein',
} as const;

/**
 * Zuerst die Einträge im Konto (neueste zuerst, je Regel eine Karte), dann die Regeln, die nur
 * im Browser stehen (älteste zuerst gespeichert, neueste zuerst gezeigt), mit den Angaben des
 * Servers verbunden. Eine Regel, die der Server nicht mehr kennt (Häppchen entfernt), bleibt
 * ohne Antwort und Masche stehen.
 */
export function spickzettelKarten(
  regeln: readonly string[],
  server: readonly SpickzettelRegel[],
  konto: readonly KontoEintrag[] = [],
): SpickzettelKarte[] {
  const jeRegel = new Map(server.map((r) => [regelSchluessel(r.regel), r]));
  const imGeraet = new Set(regeln.map(regelSchluessel));
  const karten = new Map<string, SpickzettelKarte>();
  for (const e of konto) {
    const s = regelSchluessel(e.regel);
    const da = karten.get(s);
    if (da) {
      da.konto.push({ woche: e.woche, art: e.art });
      continue;
    }
    karten.set(s, {
      regel: e.regel,
      antwort: e.antwort?.trim() || null,
      masche: e.masche?.trim() || null,
      motiv: e.masche_motiv || MASCHE_MOTIV,
      konto: [{ woche: e.woche, art: e.art }],
      geraet: imGeraet.has(s),
      herkunft: { woche: e.woche, art: e.art },
    });
  }
  for (const regel of [...regeln].reverse()) {
    const s = regelSchluessel(regel);
    if (karten.has(s)) {
      continue;
    }
    const r = jeRegel.get(s);
    karten.set(s, {
      regel,
      antwort: r?.antwort?.trim() || null,
      masche: r?.masche?.trim() || null,
      motiv: r?.masche_motiv || MASCHE_MOTIV,
      konto: [],
      geraet: true,
      herkunft: r?.woche && r?.art ? { woche: r.woche, art: r.art } : null,
    });
  }
  return [...karten.values()];
}

/** Eine Runde „Wiederholen“: bis zu WIEDERHOLEN_KARTEN Karten mit Masche und Antwort, gemischt. */
export function wiederholenRunde<K extends Pick<SpickzettelKarte, 'masche' | 'antwort'>>(
  karten: readonly K[],
  zufall: () => number = Math.random,
): K[] {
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
 * dazu „Wiederholen“ wie Karteikarten. Welche Regeln drinstehen, weiß der Browser
 * (`gutgesagt-haeppchen`) und, mit Schalter `spickzettel_konto` und Art.-9-Einwilligung, auch
 * das Konto (Jura 10.12.2026); dann bietet der Reiter an, Regeln nur aus dem Browser mit einem
 * Klick zu übernehmen, „Nein“ lässt sie im Browser. Jede Karte lässt sich entfernen.
 * Wiederholen speichert nichts und bringt keine Punkte. Gemerkte Antworten anderer bleiben
 * im eigenen Reiter „Gemerkt“; hierher führt nur ein Link.
 */
@Component({
  selector: 'app-spickzettel-reiter',
  standalone: true,
  imports: [ZeichenComponent, RouterLink],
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
        @if (uebernahmeAngebot().length; as n) {
          <div class="uebernahme" role="group" data-testid="uebernahme">
            <p>{{ T.uebernehmenFrage(n) }}</p>
            <button type="button" class="knopf zwei" (click)="uebernehmen()" [disabled]="unterwegs()" data-testid="uebernehmen">{{ T.uebernehmen }}</button>
            <button type="button" class="knopf zwei" (click)="nein()" data-testid="nein">{{ T.nein }}</button>
          </div>
        }
        <div class="kopf">
          @if (!imKonto()) {
            <span class="geraet">{{ T.nurHier }}</span>
          }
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
              @if (entfernbar()) {
                <button type="button" class="entfernen" (click)="entfernen(k)" [attr.aria-label]="T.entfernen + ': ' + k.regel" data-testid="entfernen">
                  {{ T.entfernen }}
                </button>
              }
            </li>
          }
        </ul>
        <p class="visually-hidden" aria-live="polite">{{ kopiert() ? T.kopiert : '' }}</p>
      } @else {
        <p class="leer" data-testid="spickzettel-leer">{{ T.leer }}</p>
        <a class="knopf" [routerLink]="haeppchenPfad"><app-zeichen z="ueben" /> {{ T.ueben }}</a>
      }
      @if (merkliste.an()) {
        <button type="button" class="zu-gemerkt" (click)="zuGemerkt.emit()" data-testid="zu-gemerkt"><app-zeichen z="lesezeichen" /> {{ T.gemerkt }}</button>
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
        border: 1px solid transparent; border-radius: var(--border-radius-medium); background: var(--ebene-1-grund);
        box-shadow: var(--ebene-1-schatten); }
      .masche { display: inline-flex; gap: 6px; align-items: center; padding: 2px 10px; border-radius: 999px;
        background: var(--primaer-tint); color: var(--akzent-schrift); font-weight: 700; font-size: 14px; }
      .regel { margin: 0; font-size: 18px; font-weight: 700; color: var(--akzent-schrift); }
      .antwort { margin: 0; }
      .leise { color: var(--text-leise); }
      .kopier { min-height: 44px; padding: 0 16px; border: 2px solid var(--akzent-tanne); border-radius: 999px;
        background: var(--flaeche); color: var(--akzent-schrift); font: inherit; font-weight: 700; cursor: pointer; }
      .knopf { display: inline-flex; align-items: center; justify-content: center; min-height: 48px; padding: 0 20px;
        border: 0; border-radius: 999px; background: var(--primaer); color: #fff; font: inherit; font-weight: 700;
        text-decoration: none; cursor: pointer; }
      .knopf.zwei { background: var(--flaeche); color: var(--akzent-schrift); border: 2px solid var(--akzent-tanne); }
      .leer { color: var(--text-leise); }
      .entfernen { min-height: 44px; padding: 0; border: 0; background: none; color: var(--text-leise); font: inherit;
        text-decoration: underline; cursor: pointer; }
      .uebernahme { display: flex; flex-wrap: wrap; align-items: center; gap: var(--spacing-sm); margin-bottom: var(--spacing-md);
        padding: var(--spacing-md); border: 1px solid var(--linie); border-radius: var(--border-radius-medium); background: var(--primaer-tint); }
      .uebernahme p { flex-basis: 100%; margin: 0; font-weight: 700; }
      .zu-gemerkt { display: block; min-height: 44px; margin-top: var(--spacing-md); padding: 0; border: 0; background: none;
        color: var(--akzent-schrift); font: inherit; font-weight: 600; text-decoration: underline; cursor: pointer; }
      .karteikarte { display: flex; flex-direction: column; align-items: flex-start; gap: var(--spacing-sm); max-width: 560px;
        padding: var(--spacing-lg, 24px); border: 2px solid var(--linie); border-radius: var(--border-radius-medium); background: var(--flaeche); }
      .punkte { display: flex; gap: 6px; margin: 0; }
      .punkte i { width: 12px; height: 12px; border-radius: 50%; background: var(--linie); }
      .punkte i.ja { background: var(--akzent-tanne); }
      .punkte i.jetzt { background: var(--akzent-schrift); outline: 2px solid var(--primaer-tint); }
      .frage { margin: 0; font-size: 20px; font-weight: 700; }
      .hinten { border-top: 2px solid var(--linie); padding-top: var(--spacing-sm); width: 100%; }
      .hinten p { margin: 0 0 var(--spacing-xs); }
      .beenden { min-height: 44px; padding: 0; border: 0; background: none; color: var(--text-leise); font: inherit;
        text-decoration: underline; cursor: pointer; }
      .frage:focus, .hinten:focus { outline: none; }
    `,
  ],
})
export class SpickzettelReiterComponent {
  private readonly geraet = inject(HaeppchenGeraet);
  private readonly konto = inject(SpickzettelKontoService);
  private readonly clipboard = inject(Clipboard);
  readonly merkliste = inject(MerklisteService);
  private readonly server = toSignal(inject(HaeppchenService).regeln(), { initialValue: [] as SpickzettelRegel[] });

  /** Wechsel zum Reiter „Gemerkt“ (die Seite wählt ihn). */
  readonly zuGemerkt = output<void>();

  readonly T = SPICKZETTEL_TEXTE;
  readonly soKlingtDas = SO_KLINGT_DAS;
  readonly haeppchenPfad = ROUTES.HAEPPCHEN;
  /** Die Regeln aus dem Browser; nach „Entfernen“ neu gelesen. */
  private readonly geraetRegeln = signal(this.geraet.regeln());
  /** Die Einträge im Konto (Schalter spickzettel_konto und Art.-9-Einwilligung); sonst leer. */
  private readonly kontoEintraege = signal<KontoEintrag[]>([]);
  private readonly kontoGeladen = signal(false);
  readonly unterwegs = signal(false);
  /** „Entfernen“ gibt es mit dem Schalter spickzettel_konto (auch ohne Einwilligung, dann nur im Browser). */
  readonly entfernbar = computed(() => this.konto.schalterAn());
  /** Ob der Spickzettel (auch) im Konto steht; sonst „Nur auf diesem Gerät“. */
  readonly imKonto = computed(() => this.konto.bereit() && this.kontoGeladen());
  readonly karten = computed(() => spickzettelKarten(this.geraetRegeln(), this.server(), this.kontoEintraege()));
  /**
   * Was sich mit einem Klick ins Konto übernehmen lässt: Regeln nur im Browser, deren Häppchen
   * bekannt ist. Nicht nach „Nein“ in dieser Sitzung; ohne Einwilligung wird nicht gefragt.
   */
  readonly uebernahmeAngebot = computed(() =>
    this.imKonto() && !this.konto.uebernahmeAbgelehnt()
      ? this.karten()
          .filter((k) => !k.konto.length && k.herkunft)
          .map((k) => k.herkunft as HaeppchenVerweis)
      : [],
  );
  readonly wiederholbar = computed(() => this.karten().some((k) => k.masche && k.antwort));
  readonly kopiert = signal<string | null>(null);
  readonly runde = signal<SpickzettelKarte[] | null>(null);
  readonly schritt = signal(0);
  readonly aufgedeckt = signal(false);
  private readonly injector = inject(Injector);
  private readonly frage = viewChild<ElementRef<HTMLElement>>('frage');
  private readonly hinten = viewChild<ElementRef<HTMLElement>>('hinten');
  private readonly wiederholenKnopf = viewChild<ElementRef<HTMLElement>>('wiederholenKnopf');

  constructor() {
    // Erst wenn Schalter und Einwilligung feststehen (beide laden nach), einmal das Konto lesen
    effect(() => {
      const bereit = this.konto.bereit();
      if (bereit && !untracked(() => this.kontoGeladen())) {
        untracked(() => this.kontoLaden());
      } else if (!bereit && untracked(() => this.kontoGeladen())) {
        // Widerruf oder Schalter aus in dieser Sitzung: keine Karten aus dem Konto mehr zeigen
        untracked(() => {
          this.kontoEintraege.set([]);
          this.kontoGeladen.set(false);
        });
      }
    });
  }

  private kontoLaden(): void {
    this.konto.laden().subscribe((eintraege) => {
      this.kontoEintraege.set(eintraege);
      this.kontoGeladen.set(true);
    });
  }

  /** „Übernehmen“: die Regeln aus dem Browser ins Konto; der Browser behält sie bis zum Abmelden. */
  uebernehmen(): void {
    this.unterwegs.set(true);
    this.konto.uebernehmen(this.uebernahmeAngebot()).subscribe({
      next: () => {
        this.unterwegs.set(false);
        this.kontoLaden();
      },
      error: () => this.unterwegs.set(false),
    });
  }

  /** „Nein“: nichts geht ins Konto, die Regeln bleiben auf diesem Gerät. */
  nein(): void {
    this.konto.ablehnen();
  }

  /** „Entfernen“: aus dem Browser und aus dem Konto. */
  entfernen(k: SpickzettelKarte): void {
    if (k.geraet) {
      this.geraet.regelEntfernen(k.regel);
      this.geraetRegeln.set(this.geraet.regeln());
    }
    if (k.konto.length) {
      const weg = new Set(k.konto.map((h) => `${h.woche}/${h.art}`));
      this.kontoEintraege.update((liste) => liste.filter((e) => !weg.has(`${e.woche}/${e.art}`)));
      for (const h of k.konto) {
        // Scheitert es, zeigt der Stand vom Server wieder, was noch drin ist
        this.konto.entfernen(h).subscribe({ error: () => this.kontoLaden() });
      }
    }
  }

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
