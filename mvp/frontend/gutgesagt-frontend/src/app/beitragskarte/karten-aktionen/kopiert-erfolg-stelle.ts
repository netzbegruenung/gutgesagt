import { Injectable, inject, signal } from '@angular/core';

import { BuehneService, stimme } from '../../shared/buehne/buehne.service';

/**
 * Welche Karte gerade ihren Erfolgstext nach dem Kopieren zeigt (#785). Es steht immer nur
 * der Text der zuletzt kopierten Karte da: Kopiert jemand Karte B, verschwindet er an
 * Karte A, damit höchstens ein Pflänzchen auf dem Bildschirm steht und der alte Hinweis
 * nicht wie die aktuelle Rückmeldung aussieht. Nichts davon wird gespeichert.
 */
@Injectable({ providedIn: 'root' })
export class KopiertErfolgStelle {
  private readonly buehne = inject(BuehneService);
  private readonly aktiveKarte = signal<object | null>(null);
  readonly aktiv = this.aktiveKarte.asReadonly();
  /** Seit dem Kopieren kam eine neue Handlung (eine Stimme): Der Kasten tritt zurück. */
  private readonly abgeloest = signal(false);
  /**
   * Der Kasten ist die Rückmeldung auf das Kopieren (Bühne, Rang „rueckmeldung“, fest): Er steht
   * immer, und solange er steht, kommt keine zweite Rückmeldung und keine Einladung dazu. Nach
   * einer neuen Handlung bleibt er mit seiner Frage stehen (Entscheidung 20.11.), tritt aber auf
   * „station“ zurück, damit deren Rückmeldung das Wort hat.
   */
  private readonly aufBuehne = stimme('kopiert', () => (this.abgeloest() ? 'station' : 'rueckmeldung'), () => this.aktiveKarte() !== null, {
    fest: true,
    imInhalt: true,
  });
  /** Die zuletzt kopierte Karte, auch wenn sie keinen Kasten zeigt (Snackbar-Weg). */
  private letzteKarte: object | null = null;

  zeigen(karte: object): void {
    this.letzteKarte = karte;
    this.abgeloest.set(false);
    this.aktiveKarte.set(karte);
  }

  /**
   * Diese Karte wurde kopiert und meldet es per Snackbar statt im Kasten: Ein offener
   * Kasten, auch an derselben Karte, geht zu, sonst stünde „Kopiert“ doppelt da.
   */
  ohneKasten(karte: object): void {
    this.letzteKarte = karte;
    this.aktiveKarte.set(null);
  }

  /** Ob seither keine andere Karte kopiert wurde; für späte Server-Antworten. */
  istZuletzt(karte: object): boolean {
    return this.letzteKarte === karte;
  }

  /**
   * Eine neue Handlung (eine Stimme an irgendeiner Karte): Der Kasten zum letzten Kopieren tritt
   * zurück, damit deren Rückmeldung das Wort hat (Bühne, Einführung A+). „Ja, gepostet“ im Kasten
   * zählt nicht dazu, dessen Dank steht im Kasten selbst. Synchron, nicht erst im Effekt: Die
   * Rückmeldung fragt gleich danach.
   */
  naechsteHandlung(): void {
    if (this.aktiveKarte() !== null && !this.abgeloest()) {
      this.abgeloest.set(true);
      this.buehne.melden('kopiert', 'station', { fest: true, imInhalt: true });
    }
  }

  /** Nur die Karte, die gerade dran ist, kann ihren Text schließen. */
  schliessen(karte: object): void {
    if (this.aktiveKarte() === karte) {
      this.aktiveKarte.set(null);
    }
  }
}
