import { NgTemplateOutlet } from '@angular/common';
import { reihenfolge } from './haeppchen-reihe';
import { SpickzettelComponent } from './spickzettel.component';
import { HaeppchenBelohnung } from './haeppchen-belohnung';
import { TeamPilleComponent } from '../shared/teams/team-pille.component';
import { wocheVorBeitritt } from '../shared/team-texte';
import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  ElementRef,
  Injector,
  OnInit,
  afterNextRender,
  computed,
  inject,
  signal,
  viewChild,
} from '@angular/core';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { MatButtonModule } from '@angular/material/button';
import { MatProgressSpinnerModule } from '@angular/material/progress-spinner';
import { MatSnackBar } from '@angular/material/snack-bar';
import { Subject, Subscription } from 'rxjs';

import { ROUTES } from '../shared/constants/app.constants';
import { LadeWiederholung } from '../shared/lade-wiederholung';
import {
  Buchstabe,
  Haeppchen,
  HaeppchenArt,
  HaeppchenService,
  HaeppchenWoche,
} from '../services/haeppchen.service';
import { HaeppchenGeraet, einstiegsArt, naechsteArt } from './haeppchen-geraet';
import * as T from './haeppchen-texte';

/** Die Bildschirme: wählen, verstehen, merken (Bild 1), danach „Noch eins?“ (Bild 2). */
export type Bildschirm = 'waehlen' | 'verstehen' | 'merken' | 'weiter';

/**
 * Kontern-Häppchen der Woche (Schalter „haeppchen“, Glossar „Kontern-Häppchen“, Klickdummy
 * v10): je Bildschirm genau ein Ziel und ein Hauptknopf. Wählen (drei Antworten), verstehen
 * (welche wirkt, Regel mit „Warum wirkt das?“), merken (die Regel kommt in den Spickzettel),
 * dann „Noch eins?“. Der Tipp wird nur hier ausgewertet und geht an keinen Server; der
 * Spickzettel, die geübten Arten und der Stand nach „Später“ bleiben im Browser
 * (HaeppchenGeraet). Mit Schalter haeppchen_punkte meldet das Ende Woche, Art und ob der
 * erste Tipp passte (HaeppchenBelohnung); keine Serie, kein Countdown, keine Erinnerung.
 */
@Component({
  selector: 'app-haeppchen',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [RouterLink, NgTemplateOutlet, MatButtonModule, MatProgressSpinnerModule, SpickzettelComponent, TeamPilleComponent],
  providers: [HaeppchenBelohnung],
  templateUrl: './haeppchen.component.html',
  styleUrls: ['./haeppchen.component.css'],
})
export class HaeppchenComponent implements OnInit {
  private readonly service = inject(HaeppchenService);
  private readonly geraet = inject(HaeppchenGeraet);
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  private readonly snackBar = inject(MatSnackBar);
  private readonly injector = inject(Injector);

  readonly T = T;
  readonly schritte = T.SCHRITTE;
  readonly buchstaben = T.BUCHSTABEN;
  readonly start = ROUTES.HOME;

  /** undefined: lädt; null: kein Häppchen (Schalter aus oder diese Woche keins). */
  readonly woche = signal<HaeppchenWoche | null | undefined>(undefined);
  readonly ladefehler = signal(false);
  readonly art = signal<HaeppchenArt | null>(null);
  readonly bildschirm = signal<Bildschirm>('waehlen');
  /** Der Tipp; null nach „Überspringen“. Nur hier, nie an den Server. */
  readonly tipp = signal<Buchstabe | null>(null);
  /** Merkkarte: neu im Spickzettel, und N von M */
  readonly spickNeu = signal(true);
  readonly spickN = signal(0);

  readonly haeppchen = computed<Haeppchen | null>(() => {
    const art = this.art();
    return this.woche()?.haeppchen.find((h) => h.art === art) ?? null;
  });
  readonly texte = computed(() => T.ART_TEXTE[this.art() ?? 'antworten']);
  readonly beste = computed(() => this.haeppchen()?.inhalt.beste ?? 'b');
  readonly richtig = computed(() => this.tipp() !== null && this.tipp() === this.beste());
  readonly daneben = computed(() => this.tipp() !== null && this.tipp() !== this.beste());
  /** Anzeige-Reihe der Antworten, fest je Woche und Art gemischt (haeppchen-reihe.ts). */
  readonly reihe = computed(() => reihenfolge(this.woche()?.woche ?? '', this.art() ?? 'antworten'));
  readonly ergebnisKopf = computed(() => {
    const b = this.zeichen(this.beste());
    if (this.tipp() === null) {
      return { em: '💡', text: this.texte().beste(b) };
    }
    return this.richtig() ? { em: '✅', text: this.texte().genau(b) } : { em: '🤔', text: this.texte().daneben(b) };
  });
  readonly besteAntwort = computed(() => {
    const h = this.haeppchen();
    return h ? h.inhalt.antworten[T.BUCHSTABEN.indexOf(h.inhalt.beste)] : null;
  });
  readonly warumAbsaetze = computed(() => (this.haeppchen()?.inhalt.warum ?? '').split(/\n\s*\n/));
  /** 1 bis 3: wie weit die Leiste gefüllt ist */
  readonly schrittNr = computed(() => ({ waehlen: 1, verstehen: 2, merken: 3, weiter: 3 })[this.bildschirm()]);
  readonly regelnGesamt = computed(() => Math.max(this.woche()?.regeln_gesamt ?? 0, this.spickN()));
  /** „Noch eins?“: nächste Art dieser Woche, die noch nicht geübt ist */
  readonly nochEins = signal<HaeppchenArt | null>(null);
  /**
   * Bild 2 („Wie geht's weiter?“) nur, wenn es dort mehr gibt als „Noch eins?“ (Team,
   * Meilenstein: Schalter haeppchen_punkte); sonst steht „Noch eins?“ unter der Merke-Karte.
   */
  readonly zweiterBildschirm = computed(
    () => this.belohnung.laedt() || !!this.belohnung.team() || this.belohnung.sammelt(),
  );
  /** Punkte, Team, Meilenstein, Mini-Rangliste (Schalter haeppchen_punkte, #931, #936) */
  readonly belohnung = inject(HaeppchenBelohnung);
  /** „X Häppchen geübt“, nur aus dem Browser (8 Wochen). */
  readonly geuebt = signal(0);

  private readonly kopf = viewChild<ElementRef<HTMLElement>>('kopf');
  private readonly ende$ = new Subject<void>();
  private readonly wiederholung = new LadeWiederholung(this.ende$);
  private anfrage: Subscription | null = null;

  constructor() {
    inject(DestroyRef).onDestroy(() => {
      this.ende$.next();
      this.ende$.complete();
      this.anfrage?.unsubscribe();
    });
  }

  ngOnInit(): void {
    this.laden();
  }

  laden(): void {
    this.wiederholung.abbrechen();
    this.anfrage?.unsubscribe();
    this.anfrage = this.service.woche().subscribe({
      next: (woche) => {
        this.wiederholung.erfolg();
        this.ladefehler.set(false);
        this.woche.set(woche && woche.haeppchen.length > 0 ? woche : null);
        this.beginnen();
      },
      error: (fehler) => {
        this.ladefehler.set(true);
        this.wiederholung.fehlgeschlagen(fehler, () => this.laden());
      },
    });
  }

  /** Art aus der Adresse, sonst wie der Einstieg; ein gemerkter Stand gilt für seine Art. */
  private beginnen(): void {
    const woche = this.woche();
    if (!woche) {
      return;
    }
    const verfuegbar = woche.haeppchen.map((h) => h.art);
    const gewuenscht = this.route.snapshot.queryParamMap.get('art') as HaeppchenArt | null;
    const spaeter = this.geraet.spaeter(woche.woche);
    const art =
      gewuenscht && verfuegbar.includes(gewuenscht)
        ? gewuenscht
        : einstiegsArt(verfuegbar, this.geraet.erledigt(woche.woche), spaeter);
    this.art.set(art);
    if (spaeter && spaeter.art === art) {
      this.tipp.set(spaeter.tipp);
      this.bildschirm.set(spaeter.schritt);
    } else {
      this.tipp.set(null);
      this.bildschirm.set('waehlen');
    }
  }

  tippen(b: Buchstabe): void {
    this.tipp.set(b);
    this.zeigen('verstehen');
  }

  ueberspringen(): void {
    this.tipp.set(null);
    this.zeigen('verstehen');
  }

  /** Verstehen → merken: Regel in den Spickzettel, Art als geübt merken. */
  merken(): void {
    const woche = this.woche();
    const h = this.haeppchen();
    if (!woche || !h) {
      return;
    }
    this.spickNeu.set(this.geraet.regelMerken(h.inhalt.regel));
    this.spickN.set(this.geraet.regelnImSpickzettel());
    // Messung (#935): nur beim ersten Mal je Woche und Art auf diesem Gerät, nur +1
    if (!this.geraet.erledigt(woche.woche).includes(h.art)) {
      this.service.gezaehlt(woche.woche, h.art).subscribe();
    }
    // Punkte und Team: der Server zählt je Woche und Art einmal; nur ob der erste Tipp passte
    this.belohnung.melden(woche.woche, h.art, this.richtig());
    this.geraet.geschafft(woche.woche, h.art);
    this.geuebt.set(this.geraet.geuebt());
    this.nochEins.set(naechsteArt(woche.haeppchen.map((x) => x.art), this.geraet.erledigt(woche.woche), h.art));
    this.zeigen('merken');
  }

  weiter(): void {
    this.zeigen('weiter');
  }

  /** „Noch eins?“: dieselbe Seite mit der nächsten Art, von vorn. */
  nochEinsUeben(art: HaeppchenArt): void {
    this.art.set(art);
    this.tipp.set(null);
    this.router.navigate([], { relativeTo: this.route, queryParams: { art }, replaceUrl: true });
    this.zeigen('waehlen');
  }

  /** „Später“: Stand merken, zur Startseite; der Einstieg führt dorthin zurück. */
  spaeter(): void {
    const woche = this.woche();
    const art = this.art();
    const schritt = this.bildschirm();
    if (woche && art && (schritt === 'waehlen' || schritt === 'verstehen')) {
      this.geraet.spaeterMerken({ woche: woche.woche, art, schritt, tipp: schritt === 'waehlen' ? null : this.tipp() });
      this.snackBar.open(T.SPAETER_GEMERKT, 'OK', { duration: 6000 });
    }
    this.router.navigateByUrl(ROUTES.HOME);
  }

  /** Die gezeigte Vorwoche gilt nur, wenn die Person vor ihrem Ende beigetreten ist (wie „Meine Teams“). */
  vorigeGilt(t: { eingetreten_am: string; wirkung?: { woche: string } | null }): boolean {
    return !!t.wirkung && !wocheVorBeitritt(t.wirkung.woche, t.eingetreten_am);
  }

  /** Füllung des Meilenstein-Balkens in Prozent */
  balken(s: { haeppchen_gesamt: number; meilenstein_schwelle: number }): number {
    return Math.min(100, Math.round((100 * s.haeppchen_gesamt) / Math.max(1, s.meilenstein_schwelle)));
  }

  /** Der angezeigte Buchstabe (A bis C) nach der Stelle in der Reihe. */
  zeichen(b: Buchstabe): string {
    return T.grossBuchstabe(T.BUCHSTABEN[Math.max(0, this.reihe().indexOf(b))]);
  }

  antwort(h: Haeppchen, b: Buchstabe) {
    return h.inhalt.antworten[T.BUCHSTABEN.indexOf(b)];
  }

  istBeste(b: Buchstabe): boolean {
    return b === this.beste();
  }

  private zeigen(b: Bildschirm): void {
    this.bildschirm.set(b);
    // Neuer Bildschirm: Fokus auf die Überschrift, damit Tastatur und Screenreader folgen
    afterNextRender(
      () => {
        window.scrollTo?.(0, 0);
        this.kopf()?.nativeElement.focus();
      },
      { injector: this.injector },
    );
  }
}
