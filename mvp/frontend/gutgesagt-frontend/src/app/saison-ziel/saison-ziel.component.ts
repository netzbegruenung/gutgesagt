import { ChangeDetectionStrategy, ChangeDetectorRef, Component, DestroyRef, EventEmitter, Input, OnInit, Output, inject } from '@angular/core';

import { SaisonBalken, SaisonService } from '../services/saison.service';
import { selbstNachladen } from '../shared/selbst-nachladen';

/** So oft lädt der Balken nach: Die Zahl ändert sich nur einmal je Woche, der Schalter selten. */
export const SAISON_NACHLADEN_MS = 5 * 60 * 1000;

const zahl = (wert: number): string => wert.toLocaleString('de-DE');

/**
 * Was alle zusammen in der laufenden Saison geschafft haben (#782, Schalter „saison_ziel“), auf
 * der Seite Fortschritt (bis 13.12.2026 auf der Startseite, mit Ziel und Balken).
 *
 * Für alle mit Konto, aber erst ab der Schwelle (das entscheidet der Server). Gezählt werden
 * Widerspruchs-Wochen: je Woche jede Person einmal, die nach dem Kopieren „Ja, gepostet“
 * meldet. Darum heißt es „N-mal widersprochen“, nie „N Menschen“ (R26 #14). Nur das Erreichte:
 * kein Ziel, kein Balken, kein „von“ (Erfolge zeigen, keine Aufgaben, Maintainer 13.12.2026);
 * das Ziel aus der Antwort bleibt ungenutzt. Steht die Zahl noch bei 0 (Saisonstart) oder kommt
 * nichts, gibt es den Bereich nicht.
 */
@Component({
  selector: 'app-saison-ziel',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @if (balken; as b) {
      @if (b.erreicht > 0) {
        <section class="saison-ziel" aria-labelledby="saison-ziel-titel" data-testid="saison-ziel">
          <h2 id="saison-ziel-titel">Gemeinsam gut gesagt</h2>
          <p class="satz" data-testid="saison-ziel-satz">
            Saison {{ b.name }}: zusammen schon <strong>{{ zahl(b.erreicht) }}-mal</strong> öffentlich
            widersprochen.
          </p>
          <p class="erklaerung">
            Jede Woche zählt jede Person einmal, die nach dem Kopieren mit Konto „Ja, gepostet“ meldet. Wer mehrere
            Wochen dabei ist, zählt mehrmals.
          </p>
        </section>
      }
    }
  `,
  styles: [
    `
      .saison-ziel {
        /* Den Abstand zuoberst setzt fortschritt.component.css */
        margin: var(--saison-abstand, 24px 0 0);
        padding: 16px;
        background: var(--kopf);
        border: 1px solid var(--karten-kante, var(--linie));
        border-radius: 16px;
        box-shadow: var(--karten-schatten);
      }
      h2 {
        margin: 0 0 8px;
      }
      p {
        margin: 0 0 8px;
      }
      .satz {
        font-size: 1.0625rem;
      }
      .satz strong {
        font-family: GrueneType, Roboto, sans-serif;
        font-weight: 400;
        font-size: 2.125rem;
        line-height: 1;
        color: var(--akzent-schrift);
      }
      .erklaerung {
        margin: 0;
        font-size: 0.875rem;
        color: var(--kopf-leise);
      }
    `,
  ],
})
export class SaisonZielComponent implements OnInit {
  balken: SaisonBalken | null = null;
  /** Über der Einwilligung: Was einmal dasteht, bleibt für diesen Besuch, sonst rutschten deren Knöpfe. */
  @Input() behalten = false;
  /** Nach jeder Antwort, auch leer oder Fehler: ob die Karte gerade etwas zeigt. */
  @Output() readonly geklaert = new EventEmitter<boolean>();

  protected readonly zahl = zahl;

  private readonly saisons = inject(SaisonService);
  private readonly cdr = inject(ChangeDetectorRef);
  private readonly destroyRef = inject(DestroyRef);

  private get zeigtEtwas(): boolean {
    return (this.balken?.erreicht ?? 0) > 0;
  }

  ngOnInit(): void {
    const folgen = {
      next: (balken: SaisonBalken | null) => {
        if (!(this.behalten && this.zeigtEtwas && !(balken && balken.erreicht > 0))) {
          this.balken = balken;
        }
        this.cdr.markForCheck();
        this.geklaert.emit(this.zeigtEtwas);
      },
      // Nach einem Fehler bleibt der letzte Stand; ohne Stand gibt es den Bereich nicht.
      error: () => this.geklaert.emit(this.zeigtEtwas),
    };
    this.saisons.aktuell().subscribe(folgen);
    selbstNachladen(() => this.saisons.aktuell(), this.destroyRef, folgen, SAISON_NACHLADEN_MS);
  }
}
