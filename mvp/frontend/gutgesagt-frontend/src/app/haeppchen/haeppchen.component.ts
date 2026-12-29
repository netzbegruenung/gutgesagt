import { NgTemplateOutlet } from '@angular/common';
import { reihenfolge } from './haeppchen-reihe';
import { SpickzettelComponent } from './spickzettel.component';
import { FortschrittZeileComponent } from './fortschritt-zeile.component';
import { LeistenHoeheDirective } from './leisten-hoehe.directive';
import { DasWillIchComponent } from './das-will-ich.component';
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
import { nutzerMeldung } from '../shared/buehne/nutzer-meldung';
import { BuehneService } from '../shared/buehne/buehne.service';
import { Subject, Subscription } from 'rxjs';

import { SUCHFELD_FOKUS_FRAGMENT } from '../naechster-schritt/naechster-schritt';
import { ROUTES } from '../shared/constants/app.constants';
import { LEGAL_ENTITY } from '../shared/legal-entity';
import { LadeWiederholung } from '../shared/lade-wiederholung';
import {
  AuffrischenFrage,
  Buchstabe,
  Haeppchen,
  HaeppchenArt,
  HaeppchenService,
  HaeppchenWoche,
} from '../services/haeppchen.service';
import { HaeppchenGeraet, einstiegsArt, naechsteArt, vorwoche } from './haeppchen-geraet';
import { FunktionenService } from '../services/funktionen.service';
import { UEBUNG_EINREICHEN_SCHALTER } from '../services/uebung-einreichen.service';
import { SpickzettelKontoService } from '../services/spickzettel-konto.service';
import * as T from './haeppchen-texte';
import { AussageBlaseComponent } from '../shared/aussage-blase/aussage-blase.component';
import { ZeichenComponent } from '../shared/zeichen/zeichen.component';

/**
 * Die Bildschirme: davor auf Wunsch auffrischen (eine Frage aus der Vorwoche), dann wählen,
 * verstehen, merken (Bild 1), danach „Noch eins?“ (Bild 2).
 */
export type Bildschirm = 'auffrischen' | 'waehlen' | 'verstehen' | 'merken' | 'weiter';

/**
 * Kontern-Häppchen der Woche (Schalter „haeppchen“, Glossar „Kontern-Häppchen“, Klickdummy
 * v10): je Bildschirm genau ein Ziel und ein Hauptknopf. Wählen (drei Antworten), verstehen
 * (welche wirkt, Regel mit „Warum wirkt das?“), merken (die Regel kommt in den Spickzettel),
 * dann „Noch eins?“. Der Tipp wird nur hier ausgewertet und geht an keinen Server; der
 * Spickzettel, die geübten Arten und der Stand nach „Später“ bleiben im Browser
 * (HaeppchenGeraet). Mit Schalter haeppchen_punkte meldet das Ende Woche, Art und ob der
 * erste Tipp passte (HaeppchenBelohnung); keine Serie, kein Countdown, keine Erinnerung.
 *
 * Daneben getippt gibt es erst eine Hilfe ohne Urteil und einen zweiten Versuch; „Knapp
 * daneben“ kommt erst danach (UX-Recherche Nr. 6). Als erster Treffer (``richtig``) zählt nur
 * der erste Tipp. Über den Antworten steht die Masche der Aussage (Nr. 2). Wer in der Vorwoche
 * auf diesem Gerät geübt hat, beginnt die Woche mit einer Frage zur Masche von damals, ohne
 * Punkte und überspringbar (Nr. 4); das kommt nur aus dem Browser-Stand und den Häppchen.
 */
@Component({
  selector: 'app-haeppchen',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [ZeichenComponent, AussageBlaseComponent, RouterLink, NgTemplateOutlet, MatButtonModule, MatProgressSpinnerModule, SpickzettelComponent, FortschrittZeileComponent, TeamPilleComponent, LeistenHoeheDirective, DasWillIchComponent],
  providers: [HaeppchenBelohnung],
  templateUrl: './haeppchen.component.html',
  styleUrls: ['./haeppchen.component.css'],
})
export class HaeppchenComponent implements OnInit {
  private readonly service = inject(HaeppchenService);
  private readonly geraet = inject(HaeppchenGeraet);
  private readonly konto = inject(SpickzettelKontoService);
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  private readonly snackBar = inject(MatSnackBar);
  private readonly buehne = inject(BuehneService);
  private readonly injector = inject(Injector);

  readonly T = T;
  readonly buchstaben = T.BUCHSTABEN;
  readonly start = ROUTES.HOME;
  /** Direkt, nicht über „/“: Die Weiterleitung verlöre `#suchen` und damit den Fokus im Suchfeld. */
  readonly suche = ROUTES.SEARCH;
  readonly sucheFragment = SUCHFELD_FOKUS_FRAGMENT;
  readonly meldenLink = (h: Haeppchen) => T.meldenLink(LEGAL_ENTITY.KONTAKT_MAIL, h.ersatz_aus ?? h.woche, h.art);
  readonly funktionen = inject(FunktionenService);
  readonly einreichenAn = this.funktionen.an(UEBUNG_EINREICHEN_SCHALTER);
  readonly mitschreiben = ROUTES.MITSCHREIBEN;

  /** undefined: lädt; null: kein Häppchen (Schalter aus oder diese Woche keins). */
  readonly woche = signal<HaeppchenWoche | null | undefined>(undefined);
  readonly ladefehler = signal(false);
  readonly art = signal<HaeppchenArt | null>(null);
  readonly bildschirm = signal<Bildschirm>('waehlen');
  /** Der Tipp; null nach „Überspringen“. Nur hier, nie an den Server. */
  readonly tipp = signal<Buchstabe | null>(null);
  /** Der erste Tipp; daneben: Hilfe und zweiter Versuch. Nur hier, nie an den Server. */
  readonly ersterTipp = signal<Buchstabe | null>(null);
  /** Auffrischen: die Frage aus der Vorwoche und die gewählte Masche (null: noch offen) */
  readonly auffrischen = signal<AuffrischenFrage | null>(null);
  readonly auffrischenWahl = signal<string | null>(null);
  /** Merkkarte: neu im Spickzettel, und N von M */
  readonly spickNeu = signal(true);
  readonly spickN = signal(0);

  readonly haeppchen = computed<Haeppchen | null>(() => {
    const art = this.art();
    return this.woche()?.haeppchen.find((h) => h.art === art) ?? null;
  });
  readonly texte = computed(() => T.ART_TEXTE[this.art() ?? 'antworten']);
  readonly beste = computed(() => this.haeppchen()?.inhalt.beste ?? 'b');
  /** Erster Treffer: nur der erste Tipp zählt (Punkte in Teil 2). */
  readonly richtig = computed(() => this.tipp() !== null && this.ersterTipp() === this.beste());
  /** Daneben im ersten Versuch, zweiter Versuch offen: die Hilfe steht über den Antworten */
  readonly zweiterVersuch = computed(
    () => this.bildschirm() === 'waehlen' && this.ersterTipp() !== null && this.ersterTipp() !== this.beste(),
  );
  readonly hilfe = computed(() => this.haeppchen()?.inhalt.hilfe || this.texte().hilfe);
  readonly maschenMotiv = computed(() => this.haeppchen()?.inhalt.masche_motiv || T.MASCHE_MOTIV);
  /** Die zwei Masken-Chips beim Auffrischen, fest je Woche gemischt */
  readonly auffrischenChips = computed(() => {
    const f = this.auffrischen();
    if (!f) {
      return [];
    }
    const chips = [
      { masche: f.masche, motiv: f.masche_motiv || T.MASCHE_MOTIV, richtig: true },
      { masche: f.andere_masche, motiv: f.andere_motiv || T.MASCHE_MOTIV, richtig: false },
    ];
    const r = reihenfolge(this.woche()?.woche ?? '', f.art);
    return r.indexOf('a') < r.indexOf('b') ? chips : chips.reverse();
  });
  readonly daneben = computed(() => this.tipp() !== null && this.tipp() !== this.beste());
  /** Anzeige-Reihe der Antworten, fest je Woche und Art gemischt (haeppchen-reihe.ts). */
  readonly reihe = computed(() => reihenfolge(this.woche()?.woche ?? '', this.art() ?? 'antworten'));
  readonly ergebnisKopf = computed(() => {
    const b = this.zeichen(this.beste());
    if (this.tipp() === null) {
      return { em: '💡', text: this.texte().beste(b) };
    }
    // Auch im zweiten Versuch „Genau“; „Knapp daneben“ erst nach zwei Tipps daneben
    return this.tipp() === this.beste()
      ? { em: '✅', text: this.texte().genau(b) }
      : { em: '🤔', text: this.texte().daneben(b) };
  });
  readonly besteAntwort = computed(() => {
    const h = this.haeppchen();
    return h ? h.inhalt.antworten[T.BUCHSTABEN.indexOf(h.inhalt.beste)] : null;
  });
  readonly warumAbsaetze = computed(() => (this.haeppchen()?.inhalt.warum ?? '').split(/\n\s*\n/));
  readonly regelnGesamt = computed(() => Math.max(this.woche()?.regeln_gesamt ?? 0, this.spickN()));
  /** „Noch eins?“: nächste Art dieser Woche, die noch nicht geübt ist */
  readonly nochEins = signal<HaeppchenArt | null>(null);
  /**
   * Bild 2 nur mit Team-Karte (Schalter haeppchen_punkte). Meilenstein und Mini-Rangliste stehen
   * auf Bild 1 unter der Merke-Karte, ohne Team dort auch „Noch eins?“.
   */
  readonly zweiterBildschirm = computed(() => this.belohnung.laedt() || !!this.belohnung.team());
  /** „Weiter“ kam, bevor die Antwort da war: Dann stehen Meilenstein und Rangliste auf Bild 2. */
  readonly belohnungAufBild2 = signal(false);
  /** Punkte, Team, Meilenstein, Mini-Rangliste (Schalter haeppchen_punkte, #931, #936) */
  readonly belohnung = inject(HaeppchenBelohnung);
  /** „X Häppchen geübt“, nur aus dem Browser (8 Wochen). */
  readonly geuebt = signal(0);
  /** Eben die erste Übung auf diesem Gerät geschafft (aus demselben Eintrag): Platz für die stille Zeile. */
  readonly ersteUebung = signal(false);

  private readonly kopf = viewChild<ElementRef<HTMLElement>>('kopf');
  private readonly hilfeBox = viewChild<ElementRef<HTMLElement>>('hilfeBox');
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
      this.ersterTipp.set(spaeter.erster ?? spaeter.tipp);
      this.bildschirm.set(spaeter.schritt);
    } else {
      this.tipp.set(null);
      this.ersterTipp.set(null);
      // Auch mit Art aus der Adresse: der Einstieg der Startseite setzt sie immer
      const frage = spaeter ? null : this.auffrischenFrage(woche);
      this.auffrischen.set(frage);
      this.auffrischenWahl.set(null);
      this.bildschirm.set(frage ? 'auffrischen' : 'waehlen');
    }
  }

  /**
   * Auffrischen nur zu Beginn der Woche (noch nichts geübt, kein „Später“) und nur zu einer
   * Art, die dieses Gerät in der Vorwoche geübt hat; sonst entfällt der Schritt.
   */
  private auffrischenFrage(woche: HaeppchenWoche): AuffrischenFrage | null {
    if (this.geraet.erledigt(woche.woche).length > 0) {
      return null;
    }
    const geuebt = this.geraet.erledigt(vorwoche(woche.woche));
    return (woche.auffrischen ?? []).find((f) => geuebt.includes(f.art)) ?? null;
  }

  /** Auffrischen: sofort auflösen, ohne Punkte und ohne Server. */
  maskeWaehlen(masche: string): void {
    this.auffrischenWahl.set(masche);
    this.fokusAufKopf();
  }

  /** Auffrischen beendet oder übersprungen: weiter zum Häppchen dieser Woche. */
  auffrischenFertig(): void {
    this.auffrischen.set(null);
    this.zeigen('waehlen');
  }

  /**
   * Erster Tipp daneben: noch keine Auflösung, sondern die Hilfe und ein zweiter Versuch.
   * Sonst (Treffer oder zweiter Versuch) weiter zum Verstehen.
   */
  tippen(b: Buchstabe): void {
    if (this.ersterTipp() === null) {
      this.ersterTipp.set(b);
      if (b !== this.beste()) {
        afterNextRender(() => this.hilfeBox()?.nativeElement.focus(), { injector: this.injector });
        return;
      }
    }
    this.tipp.set(b);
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
    // Mit Art.-9-Einwilligung auch ins Konto (Jura 10.12.2026); ohne bleibt sie nur hier
    this.konto.merken(woche.woche, h.art);
    this.spickN.set(this.geraet.regelnImSpickzettel());
    // Messung (#935): nur beim ersten Mal je Woche und Art auf diesem Gerät, nur +1
    if (!this.geraet.erledigt(woche.woche).includes(h.art)) {
      this.service.gezaehlt(woche.woche, h.art).subscribe();
    }
    // Punkte und Team: der Server zählt je Woche und Art einmal; nur ob der erste Tipp passte
    this.belohnung.melden(woche.woche, h.art, this.richtig());
    const vorher = this.geraet.geuebt();
    this.geraet.geschafft(woche.woche, h.art);
    this.geuebt.set(this.geraet.geuebt());
    // Ohne Speicher bleibt die Zahl 0: Dann ist „erste“ nicht belegbar, und die Zeile käme jedes Mal
    this.ersteUebung.set(vorher === 0 && this.geuebt() === 1);
    this.nochEins.set(naechsteArt(woche.haeppchen.map((x) => x.art), this.geraet.erledigt(woche.woche), h.art));
    this.zeigen('merken');
  }

  weiter(): void {
    this.belohnungAufBild2.set(this.belohnung.laedt());
    this.zeigen('weiter');
  }

  /** „Noch eins?“: dieselbe Seite mit der nächsten Art, von vorn. */
  nochEinsUeben(art: HaeppchenArt): void {
    this.art.set(art);
    this.tipp.set(null);
    this.ersterTipp.set(null);
    this.router.navigate([], { relativeTo: this.route, queryParams: { art }, replaceUrl: true });
    this.zeigen('waehlen');
  }

  /** „Später“: Stand merken, zur Startseite; der Einstieg führt dorthin zurück. */
  spaeter(): void {
    const woche = this.woche();
    const art = this.art();
    const schritt = this.bildschirm();
    if (woche && art && (schritt === 'waehlen' || schritt === 'verstehen')) {
      // Der erste Tipp daneben bleibt gemerkt: kein neuer erster Versuch, kein erster Treffer
      const erster = this.ersterTipp() !== null && this.ersterTipp() !== this.beste() ? this.ersterTipp() : null;
      this.geraet.spaeterMerken({ woche: woche.woche, art, schritt, tipp: schritt === 'waehlen' ? null : this.tipp(), erster });
      nutzerMeldung(this.buehne, this.snackBar, T.SPAETER_GEMERKT, 'OK', { duration: 6000 });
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
    this.fokusAufKopf();
  }

  /** Neuer Bildschirm: Fokus auf die Überschrift, damit Tastatur und Screenreader folgen */
  private fokusAufKopf(): void {
    afterNextRender(
      () => {
        window.scrollTo?.(0, 0);
        this.kopf()?.nativeElement.focus();
      },
      { injector: this.injector },
    );
  }
}
