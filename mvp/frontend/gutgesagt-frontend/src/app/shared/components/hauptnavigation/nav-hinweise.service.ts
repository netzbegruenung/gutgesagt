import { DOCUMENT } from '@angular/common';
import { DestroyRef, Injectable, computed, effect, inject, signal, untracked } from '@angular/core';
import { toSignal, takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { NavigationEnd, Router } from '@angular/router';
import { fromEvent } from 'rxjs';
import { filter } from 'rxjs/operators';

import { AuthService } from '../../../auth/auth.service';
import { HaeppchenGeraet } from '../../../haeppchen/haeppchen-geraet';
import { BuehneService } from '../../buehne/buehne.service';
import {
  KOPIERT_EREIGNIS,
  KOPIERT_SCHLUESSEL,
  PERLE_ANGETIPPT_SCHLUESSEL,
  PULS_ANZAHL,
  PULS_DAUER_MS,
  besuchZaehlen,
  istVermerkt,
  perlePulst,
  uebenPunkt,
  vermerken,
} from './nav-hinweise-logik';

/** Rang der leisen Zeichen auf der Bühne (kleiner = wichtiger); je Zeitpunkt zeigt nur eines. */
export const ZEICHEN_RANG = { meilenstein: 1, zaehler: 2, antworten: 3, mitschreibenPerle: 4, uebenPunkt: 5 } as const;

/**
 * Die zwei leisen Zeichen der Nutzerführung: die pulsierende Perle „Mitschreiben“ (nach dem ersten
 * Kopieren oder ab dem dritten Besuch, bis zum ersten Antippen, dreimal je Besuch) und der ruhige
 * Punkt an „Üben“, bis das Häppchen der Woche geübt ist. Beide sind leise Zeichen der Bühne: nie
 * zugleich mit einem anderen, nie bei Sprechern oder auf dem Kernweg.
 */
@Injectable({ providedIn: 'root' })
export class NavHinweiseService {
  private readonly seite = inject(DOCUMENT);
  private readonly router = inject(Router);
  private readonly auth = inject(AuthService);
  private readonly geraet = inject(HaeppchenGeraet);
  private readonly buehne = inject(BuehneService);

  private readonly dauer = this.seite.defaultView?.localStorage;
  private readonly sitzung = this.seite.defaultView?.sessionStorage;
  private readonly besuche = besuchZaehlen(this.dauer, this.sitzung);
  private readonly reduziert = !!this.seite.defaultView?.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

  private readonly kopiert = signal(istVermerkt(this.dauer, KOPIERT_SCHLUESSEL));
  private readonly angetippt = signal(istVermerkt(this.dauer, PERLE_ANGETIPPT_SCHLUESSEL));
  private readonly schonGepulst = signal(false);
  /** Zählt bei jedem Seitenwechsel hoch: der Häppchen-Stand im Browser ist kein Signal. */
  private readonly seitenwechsel = signal(0);
  private readonly person = toSignal(this.auth.userInfo$, { initialValue: null });

  private readonly perleWill = computed(() =>
    perlePulst({
      besuche: this.besuche,
      kopiert: this.kopiert(),
      angetippt: this.angetippt(),
      schonGepulst: this.schonGepulst(),
      reduziert: this.reduziert,
    }),
  );
  /** Die Perle „Mitschreiben“ pulst jetzt (dreimal, dann ruhig). */
  readonly perlePulstJetzt = this.buehne.leisesZeichen('perle-mitschreiben', ZEICHEN_RANG.mitschreibenPerle, this.perleWill);

  private readonly uebenWill = computed(() => {
    this.seitenwechsel();
    return uebenPunkt(this.geraet.dieseWocheGeuebt(), !!this.person()?.isAuthenticated);
  });
  /** Ruhiger Punkt an „Üben“ (kein Puls), bis das Häppchen der Woche geübt ist. */
  readonly uebenPunktJetzt = this.buehne.leisesZeichen('ueben-punkt', ZEICHEN_RANG.uebenPunkt, this.uebenWill);

  constructor() {
    const fenster = this.seite.defaultView;
    if (fenster) {
      fromEvent(fenster, KOPIERT_EREIGNIS)
        .pipe(takeUntilDestroyed(inject(DestroyRef)))
        .subscribe(() => this.kopiert.set(true));
    }
    this.router.events
      .pipe(
        filter((e): e is NavigationEnd => e instanceof NavigationEnd),
        takeUntilDestroyed(inject(DestroyRef)),
      )
      .subscribe((e) => {
        this.seitenwechsel.update((n) => n + 1);
        if (e.urlAfterRedirects.split(/[?#]/)[0].startsWith('/mitschreiben')) this.perleAngetippt();
      });
    // Dreimal gepulst, dann ruhig: Das Zeichen gibt den Platz wieder frei und kommt in diesem Besuch nicht zurück
    effect((onCleanup) => {
      if (!this.perlePulstJetzt()) return;
      const frist = setTimeout(() => untracked(() => this.schonGepulst.set(true)), PULS_ANZAHL * PULS_DAUER_MS);
      onCleanup(() => clearTimeout(frist));
    });
  }

  /** Die Perle „Mitschreiben“ wurde angetippt: nie wieder Puls. */
  perleAngetippt(): void {
    if (this.angetippt()) return;
    vermerken(this.dauer, PERLE_ANGETIPPT_SCHLUESSEL);
    this.angetippt.set(true);
  }
}
