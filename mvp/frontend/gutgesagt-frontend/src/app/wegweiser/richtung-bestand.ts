import { DestroyRef, computed, effect, inject, signal, untracked } from '@angular/core';
import { takeUntilDestroyed, toObservable } from '@angular/core/rxjs-interop';
import { Observable, combineLatest, forkJoin, of } from 'rxjs';
import { catchError, distinctUntilChanged, map, switchMap } from 'rxjs/operators';

import { AuthService } from '../auth/auth.service';
import { EinwurfService } from '../services/einwurf.service';
import { MeineBeitraegeService } from '../services/meine-beitraege.service';
import { BLOCKIEREN_SCHALTER, BlockierenService } from '../services/blockieren.service';
import { FunktionenService } from '../services/funktionen.service';
import { HAEPPCHEN_SCHALTER } from '../services/haeppchen.service';
import { MerklisteService } from '../services/merkliste.service';
import { SpickzettelKontoService } from '../services/spickzettel-konto.service';
import { HaeppchenGeraet } from '../haeppchen/haeppchen-geraet';
import { ZuletztGenutztService } from '../shared/zuletzt-genutzt.service';
import { RichtungService } from './richtung.service';

type Seite = { results?: unknown[] | null; total_records_count?: number };

/** Ob die erste Seite (Größe 1) etwas enthält. */
export function seiteHatEtwas(seite: Seite | null | undefined): boolean {
  return (seite?.total_records_count ?? 0) > 0 || (seite?.results?.length ?? 0) > 0;
}

/** Wie seiteHatEtwas; ein Fehler zählt als nichts. */
function hatEtwas(quelle: Observable<Seite>): Observable<boolean> {
  return quelle.pipe(
    map(seiteHatEtwas),
    catchError(() => of(false)),
  );
}

/**
 * Beim App-Start (AppComponent): Wer schon eigene Beiträge oder Fundstücke hat, hat Mitschreiben an,
 * auf jeder Seite, auch nach einem Deep-Link (Review #1088 Befund 2). Bisher setzte das nur die
 * Startseite. Nur mit dem Schalter `start_einfach` und mit Konto, je Konto neu (nach Abmelden oder
 * Kontowechsel ohne Neuladen wieder aus). Reine Anzeige im Arbeitsspeicher: Geschrieben wird
 * `gutgesagt-richtung` nur beim eigenen Tipp auf eine Perle (Jura 17.12.2026).
 */
export function richtungAusBestand(destroyRef: DestroyRef): void {
  const richtung = inject(RichtungService);
  const beitraege = inject(MeineBeitraegeService);
  const einwuerfe = inject(EinwurfService);
  const kennung$ = inject(AuthService).userInfo$.pipe(
    map((info) => (info?.isAuthenticated ? info.userId : null)),
    distinctUntilChanged(),
  );
  combineLatest([toObservable(richtung.einfach), kennung$])
    .pipe(
      switchMap(([einfach, kennung]) => {
        richtung.automatischSetzen('mitschreiben', false);
        return einfach && kennung
          ? forkJoin([hatEtwas(beitraege.meineBeitraege(1, 1)), hatEtwas(einwuerfe.eigeneLaden(1, 1))]).pipe(
              map(([b, e]) => b || e),
            )
          : of(false);
      }),
      takeUntilDestroyed(destroyRef),
    )
    .subscribe((an) => richtung.automatischSetzen('mitschreiben', an));
}

/**
 * Beim App-Start (AppComponent): „Meine“ steht auch ohne die Richtung Mitschreiben, sobald es dort
 * Einträge gibt, auf die die Datenschutzerklärung zum Löschen oder Aufheben verweist: Merkliste
 * („Gemerkt“), Spickzettel (im Browser oder im Konto), „Zuletzt von dir genutzt“ und Blockierungen
 * (Review #1088 Befund 6, Art. 12 DSGVO). Nur aus vorhandenen Daten und Abrufen, die es schon gibt;
 * Merkliste und Zuletzt genutzt als Signale, sodass „Meine“ nach dem ersten Merken sofort erscheint,
 * Blockierungen neu nach jedem Blockieren und Aufheben. Reine Anzeige wie richtungAusBestand.
 */
export function meineAusBestand(destroyRef: DestroyRef): void {
  const richtung = inject(RichtungService);
  const merkliste = inject(MerklisteService);
  const zuletzt = inject(ZuletztGenutztService);
  const geraet = inject(HaeppchenGeraet);
  const spickKonto = inject(SpickzettelKontoService);
  const blockieren = inject(BlockierenService);
  const funktionen = inject(FunktionenService);
  const blockierenAn = funktionen.an(BLOCKIEREN_SCHALTER);
  const spickzettelAn = funktionen.an(HAEPPCHEN_SCHALTER);
  const kennung$ = inject(AuthService).userInfo$.pipe(
    map((info) => (info?.isAuthenticated ? info.userId : null)),
    distinctUntilChanged(),
  );
  const kennung = signal<string | null>(null);
  const imKonto = signal(false);
  kennung$.pipe(takeUntilDestroyed(destroyRef)).subscribe((k) => kennung.set(k));

  // Aus dem Konto: Spickzettel im Konto und Blockierungen, je Konto und nach jedem Blockieren neu
  const kontoAn = computed(() => spickKonto.bereit());
  combineLatest([toObservable(richtung.einfach), kennung$, toObservable(kontoAn), toObservable(blockierenAn), toObservable(blockieren.geaendert)])
    .pipe(
      switchMap(([einfach, k, konto, block]) => {
        if (!einfach || !k) {
          return of(false);
        }
        const spick = konto ? spickKonto.laden().pipe(map((liste) => liste.length > 0)) : of(false);
        const blockiert = block ? blockieren.liste(true).pipe(map((a) => (a?.blockiert?.length ?? 0) > 0)) : of(false);
        return forkJoin([spick.pipe(catchError(() => of(false))), blockiert.pipe(catchError(() => of(false)))]).pipe(
          map(([a, b]) => a || b),
        );
      }),
      takeUntilDestroyed(destroyRef),
    )
    .subscribe((an) => imKonto.set(an));

  effect(() => {
    const dabei = richtung.einfach() && !!kennung();
    if (dabei && merkliste.bereit()) {
      untracked(() => merkliste.sicherstellen());
    }
    const an =
      dabei &&
      (imKonto() ||
        merkliste.eintraege().length > 0 ||
        zuletzt.eintraege().length > 0 ||
        (spickzettelAn() && untracked(() => geraet.regelnImSpickzettel()) > 0));
    richtung.meineAutomatischSetzen(an);
  });
}
