import { DOCUMENT } from '@angular/common';
import { DestroyRef, Injectable, computed, effect, inject, signal, untracked } from '@angular/core';
import { toSignal, takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { NavigationEnd, Router } from '@angular/router';
import { fromEvent, of } from 'rxjs';
import { catchError, distinctUntilChanged, filter, map, switchMap } from 'rxjs/operators';

import { AuthService } from '../../../auth/auth.service';
import { Haeppchen, HaeppchenService } from '../../../services/haeppchen.service';
import { HaeppchenGeraet } from '../../../haeppchen/haeppchen-geraet';
import { NAV_HINWEISE_MERKER } from '../../geraetespeicher-schalter';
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
 * Punkt an „Üben“, solange dort eine ungemachte Übung wartet. Beide sind leise Zeichen der Bühne: nie
 * zugleich mit einem anderen, nie bei Sprechern oder auf dem Kernweg.
 */
@Injectable({ providedIn: 'root' })
export class NavHinweiseService {
  private readonly seite = inject(DOCUMENT);
  private readonly router = inject(Router);
  private readonly auth = inject(AuthService);
  private readonly geraet = inject(HaeppchenGeraet);
  private readonly haeppchen = inject(HaeppchenService);
  private readonly buehne = inject(BuehneService);

  /** Schalter (§ 25 TDDDG, Entscheidung Betreiber 21.12.2026): aus = kein Speicherzugriff, kein Puls. */
  private readonly merkerAktiv = inject(NAV_HINWEISE_MERKER);
  private readonly dauer = this.merkerAktiv ? this.seite.defaultView?.localStorage : undefined;
  private readonly sitzung = this.merkerAktiv ? this.seite.defaultView?.sessionStorage : undefined;
  private readonly besuche = this.merkerAktiv ? besuchZaehlen(this.dauer, this.sitzung) : 0;
  /** prefers-reduced-motion: Statt des Pulses steht ein ruhiger Punkt an der Perle. */
  readonly reduziert = !!this.seite.defaultView?.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

  private readonly kopiert = signal(this.merkerAktiv && istVermerkt(this.dauer, KOPIERT_SCHLUESSEL));
  private readonly angetippt = signal(this.merkerAktiv && istVermerkt(this.dauer, PERLE_ANGETIPPT_SCHLUESSEL));
  private readonly schonGepulst = signal(false);
  /** Zählt bei jedem Seitenwechsel hoch: der Häppchen-Stand im Browser ist kein Signal. */
  private readonly seitenwechsel = signal(0);

  private readonly perleWill = computed(() =>
    perlePulst({
      besuche: this.besuche,
      kopiert: this.kopiert(),
      angetippt: this.angetippt(),
      schonGepulst: this.schonGepulst(),
    }),
  );
  /** Die Perle „Mitschreiben“ zeigt jetzt ihr Zeichen: pulst dreimal, dann ruhig; bei reduzierter Bewegung ein ruhiger Punkt. */
  readonly perlePulstJetzt = this.buehne.leisesZeichen('perle-mitschreiben', ZEICHEN_RANG.mitschreibenPerle, this.perleWill);

  /** Die freigegebenen Übungen, einmal je Anmeldung geladen; ohne Konto, ohne Speicher oder bei Fehlern keine. */
  private readonly uebungen = toSignal(
    this.auth.userInfo$.pipe(
      map((p) => !!p?.isAuthenticated),
      distinctUntilChanged(),
      switchMap((an) => (an && this.geraet.dieseWocheGeuebt() !== null ? this.haeppchen.woche().pipe(catchError(() => of(null))) : of(null))),
      map((w) => w?.haeppchen ?? []),
    ),
    { initialValue: [] as Haeppchen[] },
  );
  private readonly uebenWill = computed(() => {
    this.seitenwechsel();
    return uebenPunkt(this.uebungen(), (u) => this.geraet.erledigt(u.woche).includes(u.art));
  });
  /** Ruhiger Punkt an „Üben“ (kein Puls), solange eine Übung da ist, die noch nicht gemacht ist. */
  readonly uebenPunktJetzt = this.buehne.leisesZeichen('ueben-punkt', ZEICHEN_RANG.uebenPunkt, this.uebenWill);

  /**
   * Gerade wurde ein Fund abgelegt (Maintainer 22.12.2026): Die Perle „Mitschreiben“ rechts neben „Ablegen“
   * zeigt den nächsten Schritt. Eine Antwort auf das eigene Tun, kein Hinweis der Bühne; nur im
   * Arbeitsspeicher, bis die Erfolgskarte geht.
   */
  readonly fundAbgelegt = signal(false);

  constructor() {
    const fenster = this.seite.defaultView;
    if (fenster && this.merkerAktiv) {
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
      // Bei reduzierter Bewegung steht der ruhige Punkt bis zum ersten Antippen
      if (!this.perlePulstJetzt() || this.reduziert) return;
      const frist = setTimeout(() => untracked(() => this.schonGepulst.set(true)), PULS_ANZAHL * PULS_DAUER_MS);
      onCleanup(() => clearTimeout(frist));
    });
  }

  /** Die Perle „Mitschreiben“ wurde angetippt: nie wieder Puls. */
  perleAngetippt(): void {
    if (this.angetippt() || !this.merkerAktiv) return;
    vermerken(this.dauer, PERLE_ANGETIPPT_SCHLUESSEL);
    this.angetippt.set(true);
  }
}
