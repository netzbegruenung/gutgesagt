import { Component, ElementRef, Inject, Optional, ViewChild } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule, NgModel } from '@angular/forms';
import { MAT_DIALOG_DATA, MatDialog, MatDialogModule, MatDialogRef } from '@angular/material/dialog';
import { MatIconModule } from '@angular/material/icon';
import { MatButtonModule } from '@angular/material/button';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatInputModule } from '@angular/material/input';
import {
  FEEDBACK_AUFBEWAHRUNG_TAGE,
  FEEDBACK_GESTOERT,
  FEEDBACK_GESTOERT_GELOESCHT_AM,
  FEEDBACK_KONTAKT_MAX,
  FEEDBACK_TEXT_MAX,
  FeedbackKategorie,
  FeedbackService,
} from './feedback.service';

/** Was das Formular beim Öffnen bekommt. */
export interface FeedbackDialogDaten {
  /** Belegt das Feld vor; mit `einladung` bleibt das Feld leer, und der Text geht beim Senden der Antwort voran. */
  text?: string;
  /** „gestoert“: Knopf „Was hat dich gestört?“, nur Freitext ohne Kontakt. */
  kategorie?: FeedbackKategorie;
  /** „Ich hätte gern eine Einladung“: dasselbe Formular, die Mail-Adresse ist Pflicht und hat den Fokus. */
  einladung?: boolean;
}

/** Grob genug für jede echte Adresse; ob sie stimmt, zeigt erst die Antwort. */
const MAIL_MUSTER = '[^\\s@]+@[^\\s@]+\\.[^\\s@]+';

/**
 * Das kurze Formular hinter dem Knopf "Feedback" im Kopf: Freitext, optional ein
 * Kontakt. Der Hauptweg fuer Fragen und Fehler von Nutzenden; die Kontaktadresse
 * (`ORGANISATION.gutgesagtMail`) ist der zweite (#343, #290).
 *
 * Mit der Kategorie „gestoert“ (Schalter feedback_gestoert, Jura 26.11. Punkt g)
 * dasselbe Formular mit eigener Frage, dem Hinweis „Bitte keine Namen oder Daten
 * anderer.“ und ohne Kontaktfeld; gelöscht wird es am FEEDBACK_GESTOERT_GELOESCHT_AM.
 */
@Component({
  selector: 'app-feedback-dialog',
  standalone: true,
  imports: [CommonModule, FormsModule, MatDialogModule, MatButtonModule, MatFormFieldModule, MatInputModule, MatIconModule],
  templateUrl: './feedback-dialog.component.html',
  styleUrls: ['./feedback-dialog.component.css'],
})
export class FeedbackDialogComponent {
  /** Was ins Feld passt; mit der Vorgabe davor bleibt auch der ganze Text unter der Grenze des Backends. */
  readonly textMax: number;
  readonly kontaktMax = FEEDBACK_KONTAKT_MAX;
  readonly aufbewahrungTage = FEEDBACK_AUFBEWAHRUNG_TAGE;
  readonly gestoertGeloeschtAm = FEEDBACK_GESTOERT_GELOESCHT_AM;
  readonly kategorie: FeedbackKategorie | undefined;
  readonly einladung: boolean;
  readonly mailMuster = MAIL_MUSTER;
  /** Steht im Textfeld schon da; beim Wunsch nach einer Einladung nicht, dort kennzeichnet sie ihn beim Senden für die Admins. */
  private readonly vorgabe: string;

  @ViewChild('mailFeld') private mailFeld?: ElementRef<HTMLInputElement>;
  @ViewChild('mailModell') private mailModell?: NgModel;

  text = '';
  kontakt = '';
  sendet = false;
  gesendet = false;
  fehler: string | null = null;

  constructor(
    public dialogRef: MatDialogRef<FeedbackDialogComponent>,
    private feedbackService: FeedbackService,
    @Optional() @Inject(MAT_DIALOG_DATA) daten: FeedbackDialogDaten | null
  ) {
    this.vorgabe = daten?.text ?? '';
    this.kategorie = daten?.kategorie;
    this.einladung = !!daten?.einladung;
    this.text = this.einladung ? '' : this.vorgabe;
    this.textMax = this.einladung ? FEEDBACK_TEXT_MAX - this.vorgabe.length - 1 : FEEDBACK_TEXT_MAX;
  }

  get gestoert(): boolean {
    return this.kategorie === FEEDBACK_GESTOERT;
  }

  get kannSenden(): boolean {
    // Beim Wunsch nach einer Einladung zählt die Adresse: Ohne sie könnte niemand eine schicken
    return !this.sendet && (this.einladung ? this.mailGueltig : this.text.trim().length > 0);
  }

  private get mailGueltig(): boolean {
    return new RegExp(`^${MAIL_MUSTER}$`).test(this.kontakt.trim());
  }

  senden(): void {
    if (!this.kannSenden) {
      if (this.einladung && !this.sendet) {
        // Der Knopf bleibt an und sagt, was fehlt
        this.mailModell?.control.markAsTouched();
        this.mailFeld?.nativeElement.focus();
      }
      return;
    }
    this.sendet = true;
    this.fehler = null;
    const kontakt = this.gestoert ? null : this.kontakt.trim() || null;
    const text = this.einladung ? `${this.vorgabe}\n${this.text.trim()}`.trim() : this.text.trim();
    this.feedbackService.senden(text, kontakt, this.kategorie).subscribe({
      next: () => {
        this.sendet = false;
        this.gesendet = true;
      },
      error: (error) => {
        this.sendet = false;
        this.fehler =
          error?.status === 429
            ? 'Gerade kam sehr viel Feedback an. Bitte versuch es in ein paar Minuten noch einmal.'
            : error?.status === 409 && this.gestoert
              ? 'Dieser Knopf ist gerade aus. Über „Feedback“ im Menü „Mehr“ erreichst du uns weiter.'
              : this.einladung
                ? 'Das wurde nicht gesendet. Bitte versuch es noch einmal.'
                : 'Dein Feedback wurde nicht gesendet. Bitte versuch es noch einmal.';
      },
    });
  }

  schliessen(): void {
    this.dialogRef.close();
  }
}

/** Öffnet das Feedback-Formular, aus dem Kopf wie von der Über-Seite gleich groß. */
export function feedbackDialogOeffnen(dialog: MatDialog): MatDialogRef<FeedbackDialogComponent> {
  return dialog.open(FeedbackDialogComponent, { width: '560px', maxWidth: '95vw' });
}

/** Öffnet dasselbe Formular als Wunsch nach einer Einladung, `text` geht beim Senden der Antwort voran. */
export function einladungDialogOeffnen(dialog: MatDialog, text: string): MatDialogRef<FeedbackDialogComponent> {
  return dialog.open(FeedbackDialogComponent, {
    width: '560px',
    maxWidth: '95vw',
    data: { text, einladung: true } satisfies FeedbackDialogDaten,
  });
}

/** Öffnet dasselbe Formular als „Was hat dich gestört?“ (Schalter feedback_gestoert). */
export function gestoertDialogOeffnen(dialog: MatDialog): MatDialogRef<FeedbackDialogComponent> {
  return dialog.open(FeedbackDialogComponent, {
    width: '560px',
    maxWidth: '95vw',
    data: { kategorie: FEEDBACK_GESTOERT } satisfies FeedbackDialogDaten,
  });
}
