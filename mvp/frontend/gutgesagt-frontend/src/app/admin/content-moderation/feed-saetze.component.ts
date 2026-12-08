import { Component, DestroyRef, Input, OnChanges, SimpleChanges, inject } from '@angular/core';
import { CommonModule } from '@angular/common';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { RouterLink } from '@angular/router';
import { MatButtonModule } from '@angular/material/button';
import { MatDialog, MatDialogModule } from '@angular/material/dialog';
import { MatIconModule } from '@angular/material/icon';
import { MatProgressSpinnerModule } from '@angular/material/progress-spinner';
import { MatSnackBar, MatSnackBarModule } from '@angular/material/snack-bar';
import { Subject, Subscription } from 'rxjs';
import { filter, switchMap } from 'rxjs/operators';
import { FreigegebenerFeedSatz, ModerationService } from '../../services/moderation.service';
import { SITZUNG_ABGELAUFEN, nachladeStrom, ohneRechte } from '../../shared/selbst-nachladen';
import {
  BestaetigungsDialogComponent,
  BestaetigungsDialogDaten,
} from '../../shared/components/bestaetigungs-dialog/bestaetigungs-dialog.component';

/** Rückfrage vor „Aus dem Feed nehmen“: Die Sperre gilt dauerhaft, auch für einen neu geschriebenen Satz. */
export const AUS_DEM_FEED_FRAGE: BestaetigungsDialogDaten = {
  titel: 'Aus dem Feed nehmen?',
  text: 'Der Satz erscheint dann nie mehr auf der Startseite, auch nicht nach einer neuen Freigabe. Im Fangkorb bleibt er.',
  ja: 'Aus dem Feed nehmen',
  nein: 'Abbrechen',
};

/**
 * „Startseite“ in der Moderation (Satz-Feed): alle Sätze, die ihre Autorin für die Startseite
 * freigegeben hat und die gerade warten oder dort stehen, neueste zuerst, ohne Namen. So prüfen
 * Admins sie in der Wartezeit und nehmen sie heraus, auch ohne Meldung.
 *
 * Lädt nur, solange der Umschalter gewählt ist, danach selbst nach (nachladeStrom).
 */
@Component({
  selector: 'app-feed-saetze',
  standalone: true,
  imports: [CommonModule, MatButtonModule, MatDialogModule, MatIconModule, MatProgressSpinnerModule, MatSnackBarModule, RouterLink],
  template: `
    <ng-container *ngIf="aktiv">
      <p class="hinweis">
        Sätze, die ihre Autorin mit „Ja, ohne Namen auf die Startseite“ freigegeben hat. Nach der Wartezeit
        stehen sie ohne Namen auf der Startseite. Herausnehmen, wenn ein Satz Namen, Adressen oder andere
        Angaben über Personen enthält.
      </p>

      <p *ngIf="sitzungAbgelaufen" class="abgelaufen" role="status" data-testid="feed-saetze-abgelaufen">
        <a routerLink="/login" [queryParams]="{ returnUrl: adresse() }">{{ sitzungAbgelaufenText }}</a>
      </p>

      <div *ngIf="saetze === null && !ladefehler && !sitzungAbgelaufen" class="loading">
        <mat-spinner diameter="40"></mat-spinner>
        <p>Sätze werden geladen …</p>
      </div>

      <div *ngIf="ladefehler && !sitzungAbgelaufen" class="error">
        <mat-icon>error</mat-icon>
        <p>Die Sätze konnten nicht geladen werden. Es wird gleich noch einmal versucht.</p>
      </div>

      <div *ngIf="saetze?.length === 0 && !ladefehler" class="empty-state">
        <mat-icon class="large-icon">check_circle</mat-icon>
        <h2>Gerade kein Satz für die Startseite freigegeben</h2>
      </div>

      <ul *ngIf="saetze?.length" class="feed-saetze">
        <li *ngFor="let s of saetze; trackBy: nachId" class="feed-satz mat-elevation-z2" data-testid="feed-satz-admin">
          <div class="feed-satz-text">
            <strong>„{{ s.satz }}“</strong>
            <span class="zeit">{{ zeitText(s) }}</span>
          </div>
          <button mat-button color="warn" [disabled]="nimmt.has(s.satz_id)" (click)="ausDemFeed(s)">
            <mat-icon>visibility_off</mat-icon>
            Aus dem Feed nehmen
          </button>
        </li>
      </ul>
    </ng-container>
  `,
  styles: [
    `
      .hinweis { margin: 0 0 16px; }
      .abgelaufen { margin: 0 0 16px; font-weight: 700; }
      .loading, .error, .empty-state { display: flex; flex-direction: column; align-items: center; gap: 8px; padding: 24px 0; }
      .feed-saetze { list-style: none; margin: 0; padding: 0; display: flex; flex-direction: column; gap: 12px; }
      .feed-satz { display: flex; flex-wrap: wrap; justify-content: space-between; align-items: center; gap: 8px; padding: 12px 16px; border-radius: var(--border-radius-large); background: var(--flaeche); }
      .feed-satz-text { display: flex; flex-direction: column; gap: 4px; min-width: 0; overflow-wrap: anywhere; }
      .zeit { opacity: 0.8; }
    `,
  ],
})
export class FeedSaetzeComponent implements OnChanges {
  /** Ob der Umschalter „Startseite“ gewählt ist; nur dann lädt und zeigt sie die Liste. */
  @Input() aktiv = false;

  /** null, solange noch nichts geladen ist. */
  saetze: FreigegebenerFeedSatz[] | null = null;
  ladefehler = false;
  sitzungAbgelaufen = false;
  readonly sitzungAbgelaufenText = SITZUNG_ABGELAUFEN;
  nimmt = new Set<string>();
  /** In dieser Sitzung herausgenommen: bleibt weg, auch wenn eine ältere Antwort ihn noch enthält. */
  private erledigt = new Set<string>();
  private nachladen?: Subscription;
  private readonly anstoss$ = new Subject<void>();

  private readonly service = inject(ModerationService);
  private readonly snackBar = inject(MatSnackBar);
  private readonly dialog = inject(MatDialog);
  private readonly destroyRef = inject(DestroyRef);

  constructor() {
    this.destroyRef.onDestroy(() => this.nachladen?.unsubscribe());
  }

  ngOnChanges(changes: SimpleChanges): void {
    if (!changes['aktiv']) return;
    if (this.aktiv) {
      this.starten();
    } else {
      this.nachladen?.unsubscribe();
      this.nachladen = undefined;
    }
  }

  readonly nachId = (_index: number, satz: FreigegebenerFeedSatz) => satz.satz_id;

  adresse(): string {
    return window.location.pathname + window.location.search;
  }

  /** „wartet bis 9.12., 10:00“ oder „auf der Startseite seit …“. */
  zeitText(satz: FreigegebenerFeedSatz): string {
    const erscheint = new Date(satz.erscheint_am);
    const wann = erscheint.toLocaleString('de-DE', { day: 'numeric', month: 'numeric', hour: '2-digit', minute: '2-digit' });
    return erscheint.getTime() > Date.now() ? `wartet, erscheint ab ${wann}` : `auf der Startseite seit ${wann}`;
  }

  private starten(): void {
    if (this.nachladen) return;
    this.sitzungAbgelaufen = false;
    this.nachladen = nachladeStrom(() => this.service.feedSaetze(), {
      sofort: true,
      aufhoerenBei: ohneRechte,
      anstoss$: this.anstoss$,
    }).subscribe((lauf) => {
      if (lauf.fehler === null) {
        this.saetze = (lauf.daten ?? []).filter((s) => !this.erledigt.has(s.satz_id));
        this.ladefehler = false;
        this.sitzungAbgelaufen = false;
      } else {
        this.ladefehler = true;
        this.sitzungAbgelaufen = ohneRechte(lauf.fehler);
      }
    });
  }

  ausDemFeed(satz: FreigegebenerFeedSatz): void {
    const id = satz.satz_id;
    this.nimmt.add(id);
    this.dialog
      .open(BestaetigungsDialogComponent, { data: AUS_DEM_FEED_FRAGE, autoFocus: 'dialog' })
      .afterClosed()
      .pipe(
        filter((ja) => {
          if (ja !== true) this.nimmt.delete(id);
          return ja === true;
        }),
        switchMap(() => this.service.satzAusDemFeed(id)),
        takeUntilDestroyed(this.destroyRef),
      )
      .subscribe({
        next: () => {
          this.erledigt.add(id);
          this.saetze = (this.saetze ?? []).filter((s) => s.satz_id !== id);
          this.nimmt.delete(id);
          this.snackBar.open('Aus dem Feed genommen', 'OK', { duration: 3000 });
        },
        error: () => {
          this.nimmt.delete(id);
          this.snackBar.open('Das hat nicht geklappt; die Liste wird aktualisiert', 'OK', { duration: 4000 });
          this.anstoss$.next();
        },
      });
  }
}
