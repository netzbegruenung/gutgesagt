import { Component, DestroyRef, OnInit, inject } from '@angular/core';
import { CommonModule } from '@angular/common';
import { RouterLink } from '@angular/router';
import { MatButtonModule } from '@angular/material/button';
import { MatButtonToggleModule } from '@angular/material/button-toggle';
import { MatCardModule } from '@angular/material/card';
import { MatDialog, MatDialogModule } from '@angular/material/dialog';
import { MatIconModule } from '@angular/material/icon';
import { MatSnackBar, MatSnackBarModule } from '@angular/material/snack-bar';
import { filter } from 'rxjs';
import { selbstNachladen } from '../../shared/selbst-nachladen';
import { NachladeHinweisComponent } from '../../shared/components/nachlade-hinweis/nachlade-hinweis.component';
import {
  BestaetigungsDialogComponent,
  BestaetigungsDialogDaten,
} from '../../shared/components/bestaetigungs-dialog/bestaetigungs-dialog.component';
import {
  GezeigterTreffer,
  SuchRueckmeldungEintrag,
  SuchRueckmeldungListe,
  SuchRueckmeldungService,
} from '../../such-rueckmeldung/such-rueckmeldung.service';

const LOESCHEN_FRAGE: BestaetigungsDialogDaten = {
  titel: 'Rückmeldung löschen?',
  text: 'Die Rückmeldung zur Suche wird sofort gelöscht, nicht erst nach der Frist. Das lässt sich nicht rückgängig machen.',
  ja: 'Löschen',
  nein: 'Abbrechen',
};

/**
 * „Unpassende Treffer“: Suchrückmeldungen (GLOSSARY.md) aus „Passt nicht zu meiner Suche“
 * und „Nichts Passendes dabei?“, das Neueste zuerst. Ohne Bezug zu einem Konto. Admins
 * markieren als erledigt, nehmen das zurück und löschen einzeln; die Liste zeigt
 * entweder die offenen oder die erledigten.
 */
@Component({
  selector: 'app-unpassende-treffer',
  standalone: true,
  imports: [
    CommonModule,
    RouterLink,
    MatButtonModule,
    MatButtonToggleModule,
    MatCardModule,
    MatDialogModule,
    MatIconModule,
    MatSnackBarModule,
    NachladeHinweisComponent,
  ],
  templateUrl: './unpassende-treffer.component.html',
  styleUrls: ['./unpassende-treffer.component.css'],
})
export class UnpassendeTrefferComponent implements OnInit {
  daten: SuchRueckmeldungListe | null = null;
  fehler = false;
  /** false: offene, true: erledigte. */
  erledigt = false;
  /** Ids, für die gerade eine Anfrage läuft; ihre Knöpfe sind gesperrt. */
  laeuft = new Set<string>();

  private readonly service = inject(SuchRueckmeldungService);
  private readonly dialog = inject(MatDialog);
  private readonly snackBar = inject(MatSnackBar);
  private readonly destroyRef = inject(DestroyRef);

  ngOnInit() {
    this.laden();
    // Still, ohne die Liste zu leeren; eine Antwort für den anderen Filter zählt nicht.
    selbstNachladen(
      () => {
        const erledigt = this.erledigt;
        return this.service.liste(erledigt, true).pipe(filter(() => erledigt === this.erledigt));
      },
      this.destroyRef,
      {
        next: (daten) => {
          this.daten = daten;
          this.fehler = false;
        },
        error: () => (this.fehler = true),
      },
    );
  }

  filtern(erledigt: boolean) {
    if (erledigt !== this.erledigt) {
      this.erledigt = erledigt;
      this.laden();
    }
  }

  erledigtSetzen(e: SuchRueckmeldungEintrag, erledigt: boolean) {
    this.laeuft.add(e.id);
    this.service.erledigtSetzen(e.id, erledigt).subscribe({
      next: () => this.entfernen(e),
      error: () => this.fehlschlag(e, 'Die Rückmeldung konnte nicht geändert werden.'),
    });
  }

  loeschen(e: SuchRueckmeldungEintrag) {
    this.dialog
      .open(BestaetigungsDialogComponent, { data: LOESCHEN_FRAGE, autoFocus: 'dialog' })
      .afterClosed()
      .pipe(filter((ja) => ja === true))
      .subscribe(() => {
        this.laeuft.add(e.id);
        this.service.loeschen(e.id).subscribe({
          next: () => this.entfernen(e),
          error: () => this.fehlschlag(e, 'Die Rückmeldung konnte nicht gelöscht werden.'),
        });
      });
  }

  /** Der markierte Treffer mit Gruppe und Score, falls er unter den gezeigten steht. */
  markiert(e: SuchRueckmeldungEintrag): GezeigterTreffer | null {
    return e.gezeigte_treffer.find((t) => t.beitrag_id === e.markierter_treffer) ?? null;
  }

  /** Platz des markierten Treffers auf der Seite, ab 1; null, wenn nicht darunter. */
  platz(e: SuchRueckmeldungEintrag): number | null {
    const i = e.gezeigte_treffer.findIndex((t) => t.beitrag_id === e.markierter_treffer);
    return i >= 0 ? i + 1 : null;
  }

  score(wert: number | null | undefined): string {
    return typeof wert === 'number' ? wert.toFixed(3) : '–';
  }

  /** JJJJ-MM-TT als TT.MM.JJJJ, ohne Umweg über Date und Zeitzone. */
  tag(iso: string): string {
    const [jahr, monat, tag] = iso.split('-');
    return `${tag}.${monat}.${jahr}`;
  }

  private laden() {
    this.daten = null;
    this.fehler = false;
    const erledigt = this.erledigt;
    this.service.liste(erledigt).subscribe({
      next: (daten) => {
        if (erledigt !== this.erledigt) return;
        this.daten = daten;
        this.fehler = false;
      },
      error: () => {
        if (erledigt !== this.erledigt) return;
        this.fehler = true;
      },
    });
  }

  private fehlschlag(e: SuchRueckmeldungEintrag, meldung: string) {
    this.laeuft.delete(e.id);
    this.snackBar.open(meldung, 'OK', { duration: 5000 });
  }

  /** Nach Umschalten oder Löschen gehört der Eintrag nicht mehr in diese Liste. */
  private entfernen(e: SuchRueckmeldungEintrag) {
    this.laeuft.delete(e.id);
    if (this.daten) {
      this.daten = { ...this.daten, eintraege: this.daten.eintraege.filter((x) => x.id !== e.id) };
    }
  }
}
