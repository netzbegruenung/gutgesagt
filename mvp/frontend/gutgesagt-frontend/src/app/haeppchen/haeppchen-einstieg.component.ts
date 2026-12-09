import { ChangeDetectionStrategy, Component, DestroyRef, booleanAttribute, computed, inject, input, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { MatButtonModule } from '@angular/material/button';
import { Subject, Subscription, timer } from 'rxjs';
import { takeUntil } from 'rxjs/operators';

import { ROUTES } from '../shared/constants/app.constants';
import { LadeWiederholung } from '../shared/lade-wiederholung';
import { AUS_NACHLADEN_MS } from '../shared/selbst-nachladen';
import { HaeppchenService, HaeppchenWoche } from '../services/haeppchen.service';
import { HaeppchenGeraet, einstiegsArt } from './haeppchen-geraet';
import { ART_TEXTE, DIESE_WOCHE_GESCHAFFT, EINSTIEG_FRAGE, EINSTIEG_KNOPF, MASCHE, MASCHE_MOTIV, NEUES_AB_MONTAG, weiterKnopf } from './haeppchen-texte';
import { SpickzettelComponent } from './spickzettel.component';

/**
 * Einstieg ins Kontern-Häppchen auf der Startseite (Schalter „haeppchen“): erst warnen, dann
 * zeigen (Prebunking, Review 09.12.2026): oben die Masche als Etikett, darunter die Aussage
 * der Woche als Zitat in normaler Schrift, dann genau ein Knopf. Ohne gepflegte Masche steht
 * oben das Etikett der Art. Ohne Häppchen für die Woche gibt es die Karte nicht,
 * auch keinen Platzhalter. Nach „Später“ führt derselbe Knopf an die gemerkte Stelle
 * („Weiter: noch N Schritte“). Als Trichter (`trichter`, #934) steht sie für Angemeldete,
 * die wiederkommen, ganz oben. Fragt alle AUS_NACHLADEN_MS neu, damit ein Einschalten
 * oder das Häppchen ab Montag ohne Neuladen ankommt.
 */
@Component({
  selector: 'app-haeppchen-einstieg',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [RouterLink, MatButtonModule, SpickzettelComponent],
  template: `
    @if (geschafft()) {
      <!-- Alles geübt: keine Wiederholung von vorn (UX-Rundgang 08.12.2026) -->
      <section class="diese-woche" [class.trichter]="trichter()" aria-labelledby="haeppchen-geschafft" data-testid="haeppchen-geschafft">
        <h2 id="haeppchen-geschafft" class="geschafft-titel"><span aria-hidden="true">✅</span> {{ T.DIESE_WOCHE_GESCHAFFT }}</h2>
        <app-spickzettel></app-spickzettel>
        <p class="naechste"><span aria-hidden="true">📅</span> {{ T.NEUES_AB_MONTAG }}</p>
      </section>
    } @else {
      @if (karte(); as k) {
      <section class="diese-woche" [class.trichter]="trichter()" aria-labelledby="haeppchen-einstieg-etikett" aria-describedby="haeppchen-einstieg-aussage" data-testid="haeppchen-einstieg">
        <h2 id="haeppchen-einstieg-etikett" class="etikett" [class.masche]="k.masche">
          @if (k.masche; as m) {
            <span aria-hidden="true">{{ m.motiv }}</span> {{ T.MASCHE }} {{ m.name }}
          } @else {
            {{ k.etikett }}
          }
        </h2>
        <blockquote id="haeppchen-einstieg-aussage" class="aussage" data-testid="haeppchen-aussage">„{{ k.aussage }}“</blockquote>
        <p class="nachfrage">{{ frage }}</p>
        <a mat-flat-button color="primary" class="knopf-breit" data-testid="haeppchen-knopf"
           [routerLink]="ziel" [queryParams]="{ art: k.art }">{{ k.knopf }}</a>
      </section>
      }
    }
  `,
  styles: [
    `
      /* Kanten wie die anderen Karten: 16 px Einzug, ab 752 px die mittige 720er-Spalte */
      .diese-woche {
        box-sizing: border-box;
        margin: var(--spacing-xl, 32px) max(var(--spacing-md, 16px), calc((100% - var(--lesespalte, 720px)) / 2)) 0;
        padding: 20px 24px 24px;
        border: 2px solid var(--kachel-rand, var(--linie-tanne));
        border-radius: 16px;
        background: var(--flaeche);
        color: var(--text);
        box-shadow: var(--elevation-1, 0 1px 3px rgba(0, 0, 0, 0.12));
      }

      /* Lesbarkeit (Sebastian 09.12.2026): Metatext nicht unter 14 px, Fließtext nicht unter 16 px */
      .etikett {
        margin: 0;
        font-size: 14px;
        font-weight: normal;
        letter-spacing: 0.06em;
        text-transform: uppercase;
        color: var(--text-leise);
      }

      /* Die Masche ist die Warnung: zuerst gelesen, darum kräftiger als das Etikett der Art */
      .etikett.masche {
        font-family: PTSans-bold, sans-serif;
        font-size: clamp(22px, 3.4vw, 26px);
        line-height: 1.25;
        letter-spacing: normal;
        text-transform: none;
        color: var(--text);
      }

      /* Die Aussage der Gegenseite als Zitat in normaler Schrift, nicht fett und nicht größer als
         die Masche darüber (Debunking Handbook); gut lesbar wie die Nachfrage darunter */
      .aussage {
        margin: 8px 0 10px;
        padding-left: 12px;
        border-left: 3px solid var(--akzent-tanne);
        font-size: clamp(20px, 3vw, 22px);
        line-height: 1.4;
        color: var(--text);
        overflow-wrap: anywhere;
      }

      .geschafft-titel {
        margin: 0 0 4px;
        font-family: PTSans-bold, sans-serif;
        font-size: 22px;
      }

      .naechste {
        margin: 4px 0 0;
        color: var(--text-leise);
      }

      .nachfrage {
        margin: 0 0 18px;
        font-size: 18px;
      }

      .knopf-breit {
        display: flex;
        width: 100%;
        min-height: 56px;
        border-radius: 12px;
        font-size: 19px;
        /* Zweizeilig mittig wie im Dummy */
        text-align: center;
      }

      @media (max-width: 599px) {
        .diese-woche {
          margin-top: var(--spacing-lg, 24px);
          padding: 18px 16px;
        }
      }

      /* Trichter für Rückkehrende (#934): die Karte steht als Erstes, kompakt mit normalem
         Abstand zum Kopf; „Nie wieder sprachlos“ und die Suche folgen direkt darunter. Keine
         Mindesthöhe und kein Zentrieren: sonst blieb am Handy rund ein halber Bildschirm leer
         (Sebastian 08.12.2026). Bei 360 x 740 beginnt das Suchfeld noch im ersten Bildschirm. */
      .diese-woche.trichter {
        margin-top: var(--spacing-md, 16px);
      }
    `,
  ],
})
export class HaeppchenEinstiegComponent {
  private readonly service = inject(HaeppchenService);
  private readonly geraet = inject(HaeppchenGeraet);

  /** Trichter für Rückkehrende (#934): erster Bildschirm der Startseite, die Suche darunter. */
  readonly trichter = input(false, { transform: booleanAttribute });
  readonly frage = EINSTIEG_FRAGE;
  readonly T = { DIESE_WOCHE_GESCHAFFT, NEUES_AB_MONTAG, MASCHE };

  /** Alle Häppchen dieser Woche geübt und nichts für später gemerkt. */
  readonly geschafft = computed(() => {
    const woche = this.woche();
    if (!woche || woche.haeppchen.length === 0 || this.geraet.spaeter(woche.woche)) {
      return false;
    }
    const erledigt = this.geraet.erledigt(woche.woche);
    return woche.haeppchen.every((h) => erledigt.includes(h.art));
  });
  readonly ziel = ROUTES.HAEPPCHEN;
  readonly woche = signal<HaeppchenWoche | null>(null);

  /**
   * Die Aussage des Häppchens, zu dem der Knopf führt (Review PR #929: Karte und Ziel
   * zeigen dieselbe Aussage); ohne Stand ist das die erste Art der Woche.
   */
  readonly karte = computed(() => {
    const woche = this.woche();
    if (!woche || woche.haeppchen.length === 0) {
      return null;
    }
    const verfuegbar = woche.haeppchen.map((h) => h.art);
    const spaeter = this.geraet.spaeter(woche.woche);
    const art = einstiegsArt(verfuegbar, this.geraet.erledigt(woche.woche), spaeter) ?? verfuegbar[0];
    const erste = woche.haeppchen.find((h) => h.art === art) ?? woche.haeppchen[0];
    const noch = spaeter && spaeter.art === art ? (spaeter.schritt === 'waehlen' ? 3 : 2) : 0;
    return {
      etikett: ART_TEXTE[erste.art].einstiegEtikett,
      masche: erste.inhalt.masche ? { name: erste.inhalt.masche, motiv: erste.inhalt.masche_motiv || MASCHE_MOTIV } : null,
      aussage: erste.inhalt.aussage,
      art,
      knopf: noch > 0 ? weiterKnopf(noch) : EINSTIEG_KNOPF,
    };
  });

  private readonly ende$ = new Subject<void>();
  private readonly wiederholung = new LadeWiederholung(this.ende$);
  private anfrage: Subscription | null = null;
  private nachfrage: Subscription | null = null;

  constructor() {
    this.laden();
    inject(DestroyRef).onDestroy(() => {
      this.ende$.next();
      this.ende$.complete();
      this.wiederholung.abbrechen();
      this.nachfrage?.unsubscribe();
      this.anfrage?.unsubscribe();
    });
  }

  private laden(): void {
    this.wiederholung.abbrechen();
    this.nachfrage?.unsubscribe();
    this.anfrage?.unsubscribe();
    this.anfrage = this.service.woche().subscribe({
      next: (woche) => {
        this.wiederholung.erfolg();
        this.woche.set(woche);
        this.spaeterNachfragen();
      },
      // Beiwerk der Startseite: ohne Antwort keine Karte, bis ein neuer Versuch klappt
      error: (fehler) => {
        this.woche.set(null);
        this.wiederholung.fehlgeschlagen(fehler, () => this.laden());
      },
    });
  }

  private spaeterNachfragen(): void {
    this.nachfrage = timer(AUS_NACHLADEN_MS)
      .pipe(takeUntil(this.ende$))
      .subscribe(() => this.laden());
  }
}
