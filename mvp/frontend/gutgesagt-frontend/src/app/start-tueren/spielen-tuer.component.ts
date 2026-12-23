import { ChangeDetectionStrategy, Component, computed, inject } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { RouterLink } from '@angular/router';
import { Observable, of } from 'rxjs';
import { distinctUntilChanged, map, switchMap } from 'rxjs/operators';

import { AuthService } from '../auth/auth.service';
import { HaeppchenGeraet, einstiegsArt } from '../haeppchen/haeppchen-geraet';
import { MASCHE_MOTIV, weiterKnopf as weiterUebenKnopf } from '../haeppchen/haeppchen-texte';
import { SpickzettelComponent } from '../haeppchen/spickzettel.component';
import { KonterProbeService } from '../konter-probe/konter-probe';
import { HaeppchenArt, HaeppchenService, HaeppchenWoche } from '../services/haeppchen.service';
import { ROUTES } from '../shared/constants/app.constants';
import { AUS_NACHLADEN_MS, nachladeStrom } from '../shared/selbst-nachladen';
import * as T from './tueren-texte';
import { ZeichenComponent } from '../shared/zeichen/zeichen.component';

/** So oft fragt die Tür nach Häppchen, Konter-Probe und Serie; so lange hält der Server seinen Vorrat. */
export const TUER_NACHLADEN_MS = AUS_NACHLADEN_MS;

type Inhalt =
  | { art: 'haeppchen'; masche: { motiv: string; etikett: string; name: string }; ziel: HaeppchenArt; knopf: string }
  | { art: 'geschafft'; probe: boolean }
  | { art: 'probe' };

/**
 * Tür „Üben“ oben auf der Startseite (Zwei Türen, V4, Entscheidung Maintainer 09.12.2026).
 * Der Reihe nach: das offene Kontern-Häppchen der Woche mit seiner Masche (erst warnen, die
 * Aussage selbst steht erst im Häppchen), ist alles geschafft „✅ Diese Woche geschafft“ mit
 * dem Knopf zur Konter-Probe, ohne Häppchen die Konter-Probe; ohne beides gibt es die Tür
 * nicht, dann geht „Antwort finden“ über die ganze Breite.
 *
 * Die Häkchen der Woche kommen aus dem Browser (`gutgesagt-haeppchen`), für Angemeldete
 * immer, ohne Konto nur mit Stand auf diesem Gerät. Die Wochen-Serie rechnet der Server
 * (Schalter `wochen_serie`, nur Angemeldete ab Spielgefühl „Nur für mich“); die Tür zeigt davon
 * nur „Diese Woche geschafft“, sobald diese Woche geübt ist: keine Zahl, kein Rekord, keine
 * offenen Wochen (Erfolge zeigen, keine Aufgaben, Maintainer 13.12.2026). Alles lädt selbst nach.
 */
@Component({
  selector: 'app-spielen-tuer',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [ZeichenComponent, RouterLink, SpickzettelComponent],
  template: `
    @if (inhalt(); as i) {
      <section class="tuer spielen" aria-labelledby="tuer-spielen-titel" data-testid="tuer-spielen">
        <div class="tuer-kopf">
          <app-zeichen class="tuer-symbol" z="ueben" />
          <div>
            <h2 id="tuer-spielen-titel">{{ T.SPIELEN }}</h2>
            <p class="tuer-unter">{{ angemeldet() ? T.SPIELEN_UNTER : T.SPIELEN_UNTER_ANONYM }}</p>
          </div>
        </div>

        @switch (i.art) {
          @case ('haeppchen') {
            @if (i.art === 'haeppchen') {
              <p class="masche" data-testid="masche">
                <app-zeichen class="motiv" [z]="i.masche.motiv" />&ngsp;
                <span><small>{{ i.masche.etikett }}</small>&ngsp;<strong>{{ i.masche.name }}</strong></span>
              </p>
            }
          }
          @case ('geschafft') {
            <p class="geschafft" data-testid="geschafft"><span aria-hidden="true">✅</span> {{ T.GESCHAFFT }}</p>
          }
          @case ('probe') {
            <p class="masche" data-testid="konter-probe">
              <span class="motiv" aria-hidden="true">🗳️</span>&ngsp;
              <span><small>{{ T.KONTER_PROBE }}</small>&ngsp;<strong>{{ T.KONTER_PROBE_FRAGE }}</strong></span>
            </p>
          }
        }

        @if (haken(); as h) {
          <div class="fortschritt">
            <span class="pips" role="img" data-testid="woche-haken" [attr.aria-label]="h.laut">
              @for (p of h.pips; track p.art) {
                <span class="pip" [class.voll]="p.fertig" [class.offen]="!p.fertig" aria-hidden="true">
                  <app-zeichen [z]="p.symbol" />@if (p.fertig) {<span class="haken">✓</span>}
                </span>
              }
            </span>
            @if (spickzettel(); as z) {
              <app-spickzettel class="spick" [zeile]="z"></app-spickzettel>
            }
          </div>
        }

        <!-- Wochen-Serie als Erfolg: nur „geschafft“, sobald diese Woche geübt ist; keine Zahl,
             kein Rekord, keine offenen Wochen (Erfolge zeigen, keine Aufgaben, Maintainer 13.12.2026) -->
        @if (serieGeschafft()) {
          <p class="geschafft" data-testid="serie"><span aria-hidden="true">✓</span> {{ T.DABEI }}</p>
        }

        <span class="luft"></span>
        @switch (i.art) {
          @case ('haeppchen') {
            @if (i.art === 'haeppchen') {
              <a class="knopf hover-knopf" data-testid="spielen-knopf" [routerLink]="haeppchenZiel" [queryParams]="{ art: i.ziel }"><app-zeichen z="ueben" /> {{ i.knopf }}</a>
            }
          }
          @case ('geschafft') {
            @if (i.art === 'geschafft' && i.probe) {
              <a class="knopf hover-knopf" data-testid="spielen-knopf" [routerLink]="probeZiel"><app-zeichen z="ueben" /> {{ T.KONTER_PROBE_KNOPF }}</a>
            } @else {
              <p class="naechste"><span aria-hidden="true">📅</span> {{ T.NEUES_AB_MONTAG }}</p>
            }
          }
          @case ('probe') {
            <a class="knopf hover-knopf" data-testid="spielen-knopf" [routerLink]="probeZiel"><app-zeichen z="ueben" /> {{ T.KONTER_PROBE_KNOPF }}</a>
          }
        }
      </section>
    }
  `,
  styleUrls: ['./tueren.css'],
})
export class SpielenTuerComponent {
  private readonly haeppchen = inject(HaeppchenService);
  private readonly proben = inject(KonterProbeService);
  private readonly geraet = inject(HaeppchenGeraet);

  readonly T = T;
  readonly haeppchenZiel = ROUTES.HAEPPCHEN;
  readonly probeZiel = ROUTES.KONTER_PROBE;

  private readonly angemeldet$ = inject(AuthService).userInfo$.pipe(
    map((info) => info?.isAuthenticated === true),
    distinctUntilChanged(),
  );
  readonly angemeldet = toSignal(this.angemeldet$, { initialValue: false });

  /** Häppchen dieser Woche; null ohne, bei Schalter aus oder nach einem Fehler. */
  private readonly woche = toSignal(laden(() => this.haeppchen.woche()), { initialValue: null });

  /** Ob es eine passende Aussage für die Konter-Probe gibt. */
  private readonly probe = toSignal(
    laden(() => this.proben.proben().pipe(map((liste) => liste.length > 0))),
    { initialValue: false },
  );

  /** Nur angemeldet; der Server sagt, ob sie sichtbar ist. */
  private readonly serie = toSignal(
    this.angemeldet$.pipe(switchMap((an) => (an ? laden(() => this.haeppchen.serie()) : of(null)))),
    { initialValue: null },
  );

  readonly inhalt = computed<Inhalt | null>(() => {
    const woche = this.woche();
    if (woche && woche.haeppchen.length > 0) {
      const verfuegbar = woche.haeppchen.map((h) => h.art);
      const erledigt = this.geraet.erledigt(woche.woche);
      const spaeter = this.geraet.spaeter(woche.woche);
      if (!spaeter && verfuegbar.every((a) => erledigt.includes(a))) {
        return { art: 'geschafft', probe: this.probe() === true };
      }
      const ziel = einstiegsArt(verfuegbar, erledigt, spaeter) ?? verfuegbar[0];
      const h = woche.haeppchen.find((x) => x.art === ziel) ?? woche.haeppchen[0];
      const masche = h.inhalt.masche
        ? { motiv: h.inhalt.masche_motiv || MASCHE_MOTIV, etikett: T.MASCHE_DER_WOCHE, name: h.inhalt.masche }
        : { motiv: T.ART_KURZ[h.art].symbol, etikett: 'Diese Woche', name: T.ART_KURZ[h.art].name };
      const noch = spaeter && spaeter.art === ziel ? (spaeter.schritt === 'waehlen' ? 3 : 2) : 0;
      const knopf = noch > 0 ? weiterUebenKnopf(noch) : erledigt.length > 0 ? T.weiterKnopf(ziel) : T.LOS;
      return { art: 'haeppchen', masche, ziel, knopf };
    }
    return this.probe() === true ? { art: 'probe' } : null;
  });

  /** Die Häkchen der Arten dieser Woche: angemeldet immer, ohne Konto nur mit Stand hier. */
  readonly haken = computed(() => {
    const woche = this.woche();
    if (!woche || woche.haeppchen.length === 0) {
      return null;
    }
    const erledigt = this.geraet.erledigt(woche.woche);
    if (!this.angemeldet() && erledigt.length === 0) {
      return null;
    }
    const pips = woche.haeppchen.map((h) => ({ art: h.art, symbol: T.ART_KURZ[h.art].symbol, fertig: erledigt.includes(h.art) }));
    return { pips, laut: T.wocheLaut(pips.filter((p) => p.fertig).length, pips.length) };
  });

  readonly spickzettel = computed(() => {
    this.woche();
    const n = this.geraet.regelnImSpickzettel();
    return n > 0 ? T.spickzettelZahl(n) : '';
  });

  /**
   * Erst nach dem Üben: Die laufende Woche (die letzte der Serie) ist gespielt. Steht schon
   * „geschafft“ als Inhalt da (alle Arten), nicht noch einmal.
   */
  readonly serieGeschafft = computed(() => {
    const wochen = this.serie()?.wochen ?? [];
    return wochen[wochen.length - 1] === 'ja' && this.inhalt()?.art !== 'geschafft';
  });
}

/** Gleich laden, dann im Takt der Tür nach; ein Fehler gilt als „nichts“ (Beiwerk der Startseite). */
function laden<V>(holen: () => Observable<V>): Observable<V | null> {
  return nachladeStrom(holen, { ms: TUER_NACHLADEN_MS, sofort: true }).pipe(map((lauf) => (lauf.fehler === null ? lauf.daten : null)));
}
