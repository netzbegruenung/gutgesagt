import { DestroyRef, Injectable, computed, effect, inject, signal, untracked } from '@angular/core';
import { takeUntilDestroyed, toSignal } from '@angular/core/rxjs-interop';
import { NavigationEnd, Router } from '@angular/router';
import { MatDialog } from '@angular/material/dialog';
import { filter } from 'rxjs/operators';
import { AuthService } from '../auth/auth.service';
import { FortschrittStandService } from '../fortschritt/fortschritt-navigation';
import { stimme } from '../shared/buehne/buehne.service';
import { RUNDGANG_ANGEBOT_MERKER } from '../shared/geraetespeicher-schalter';
import {
  ANGEBOTE,
  AngebotAusloeser,
  ERSTES_LEVEL,
  angebotJetzt,
  ausloeserFuerRundgang,
  ausloeserFuerUrl,
} from './rundgang-angebot-logik';
import { RundgangService } from './rundgang.service';
import { gesehen, merken } from './rundgang-merker';

/**
 * Die kleinen Angebote „Kurzer Rundgang?“ (Navigation v1.9.0, 20.12.2026): Nichts startet von
 * selbst. Nach der ersten Suche, dem ersten Öffnen von Mitschreiben und der Fundstücke und dem
 * ersten Level steht einmal ein kleines, wegklickbares Angebot. Annehmen startet den Rundgang,
 * Wegklicken merkt es (localStorage, Name mit „angeboten“); ein Start über die Hilfe beantwortet es
 * ebenso. Eins zur Zeit: Auf der Bühne ist es die schwächste Stimme (Rang „einladung“) und
 * schweigt neben Blase, nächstem Schritt, Rückmeldungen (auch den Snackbars) und einem laufenden
 * Rundgang. Die Karte steht fest am unteren Rand, nicht im Seitenfluss (kein `imInhalt`).
 * Merker nur mit dem Schalter RUNDGANG_ANGEBOT_MERKER (§ 25 TDDDG, Jura 21.12.2026, Kurzprüfung):
 * Aus heißt kein Speicherzugriff und kein Angebot.
 */
@Injectable({ providedIn: 'root' })
export class RundgangAngebotService {
  private readonly router = inject(Router);
  private readonly rundgang = inject(RundgangService);
  private readonly dialog = inject(MatDialog, { optional: true });
  private readonly merkerAktiv = inject(RUNDGANG_ANGEBOT_MERKER);
  /** Ob ein Dialog offen ist, als Signal geführt (afterOpened / afterAllClosed), damit `dran` neu rechnet. */
  private readonly dialogOffen = signal((this.dialog?.openDialogs?.length ?? 0) > 0);
  private readonly info = toSignal(inject(AuthService).userInfo$, { initialValue: null });
  private readonly url = signal(this.router.url ?? '');
  /** Ausgelöst und noch nicht beantwortet, in der Reihenfolge des Auslösens. */
  private readonly wartend = signal<readonly AngebotAusloeser[]>([]);
  /** Auch ohne Speicher im Browser (privates Fenster) beantwortet bis zum Ende dieses Besuchs. */
  private readonly beantwortet = new Set<AngebotAusloeser>();

  /** Das Angebot, das die Lage jetzt zulässt (ohne die Bühne). */
  readonly dran = computed(() =>
    angebotJetzt(this.wartend(), {
      url: this.url(),
      angemeldet: !!this.info()?.isAuthenticated,
      rundgangLaeuft: this.rundgang.aktiv() !== null,
      dialogOffen: this.dialogOffen(),
    }),
  );
  /** Ob es zu sehen ist: dran und auf der Bühne an der Reihe. */
  readonly sichtbar = stimme('rundgang-angebot', 'einladung', () => this.dran() !== null, {});
  /** Das Angebot, das gerade zu sehen ist. */
  readonly aktuell = computed(() => {
    const a = this.dran();
    return a && this.sichtbar() ? { ausloeser: a, ...ANGEBOTE[a] } : null;
  });

  constructor() {
    const aufraeumen = inject(DestroyRef);
    this.dialog?.afterOpened?.pipe(takeUntilDestroyed(aufraeumen)).subscribe(() => this.dialogOffen.set(true));
    this.dialog?.afterAllClosed?.pipe(takeUntilDestroyed(aufraeumen)).subscribe(() => this.dialogOffen.set(false));
    const fortschritt = inject(FortschrittStandService);
    const level = toSignal(fortschritt.level$, { initialValue: null });
    this.router.events
      .pipe(
        filter((e): e is NavigationEnd => e instanceof NavigationEnd),
        takeUntilDestroyed(inject(DestroyRef)),
      )
      .subscribe((e) => {
        this.url.set(e.urlAfterRedirects);
        const ausloeser = ausloeserFuerUrl(e.urlAfterRedirects);
        if (ausloeser) this.auslosen(ausloeser);
      });
    effect(() => {
      if ((level()?.level ?? 0) >= ERSTES_LEVEL) untracked(() => this.auslosen('level'));
    });
    // Wer einen Rundgang selbst startet (Hilfe, Menü), braucht das Angebot dazu nicht mehr
    effect(() => {
      const id = this.rundgang.aktiv()?.rundgang.id;
      const a = id ? ausloeserFuerRundgang(id) : null;
      if (a) untracked(() => this.beantworten(a));
    });
  }

  /** Meldet einen Auslöser; schon Beantwortetes und schon Wartendes zählt nicht. */
  auslosen(ausloeser: AngebotAusloeser): void {
    if (!this.merkerAktiv || this.istBeantwortet(ausloeser) || this.wartend().includes(ausloeser)) return;
    this.wartend.update((liste) => [...liste, ausloeser]);
  }

  /** „Ja“: der Rundgang startet, das Angebot ist beantwortet. */
  async annehmen(): Promise<void> {
    const a = this.dran();
    if (!a) return;
    this.beantworten(a);
    await this.rundgang.starten(ANGEBOTE[a].rundgang);
  }

  /** „Nein danke“: kommt nicht wieder. */
  wegklicken(): void {
    const a = this.dran();
    if (a) this.beantworten(a);
  }

  private beantworten(a: AngebotAusloeser): void {
    this.beantwortet.add(a);
    if (this.merkerAktiv) merken(ANGEBOTE[a].schluessel);
    this.wartend.update((liste) => liste.filter((x) => x !== a));
  }

  private istBeantwortet(a: AngebotAusloeser): boolean {
    return this.beantwortet.has(a) || (this.merkerAktiv && gesehen(ANGEBOTE[a].schluessel));
  }
}
