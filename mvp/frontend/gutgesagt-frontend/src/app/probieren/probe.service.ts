import { Injectable, computed, signal } from '@angular/core';
import { Probe, ProbeArt, ProbeStand, probeLesen, probeLoeschen, probeSchreiben } from './probe-speicher';

/** Die Seite nach dem Anmelden mit Proben im Tab (ProbeUebernehmenComponent). */
export const UEBERNEHMEN_PFAD = '/probieren/uebernehmen';

/** Seiten der Probe selbst (ohne die Übernahme nach der Anmeldung): nur hier steht das Band. */
export function aufProbeSeite(adresse: string): boolean {
  const pfad = adresse.split(/[?#]/)[0];
  return (pfad === '/probieren' || pfad.startsWith('/probieren/')) && pfad !== UEBERNEHMEN_PFAD;
}

/**
 * Der Probiermodus im Tab (Glossar „Probiermodus“): ob er läuft, welche Proben liegen und ob die
 * Karte „Noch nicht veröffentlicht“ steht. Spricht nie mit dem Server; der Stand liegt nur im
 * sessionStorage (probe-speicher.ts) und wird beim Start der App von dort gelesen, auch nach der
 * Rückkehr von der Anmeldung im selben Tab.
 */
@Injectable({ providedIn: 'root' })
export class ProbeService {
  private readonly stand = signal<ProbeStand | null>(probeLesen());

  readonly aktiv = computed(() => this.stand() !== null);
  readonly proben = computed(() => this.stand()?.proben ?? []);
  /** Die Karte oben in „Meine Probe“: nach der ersten Probe oder nach „Fertig“. */
  readonly hinweis = computed(() => !!this.stand()?.hinweis && this.proben().length > 0);

  /** „Ausprobieren“: den Probiermodus beginnen (ein laufender bleibt, wie er ist). */
  starten(): void {
    if (!this.stand()) this.setzen({ proben: [], hinweis: false });
  }

  /**
   * Eine Probe ablegen; eine ältere derselben Art ersetzt sie. Die erste Probe schaltet die
   * Karte ein, das ist die eine automatische Einblendung (Jura Bedingung 4); danach ändert
   * Ablegen an der Karte nichts mehr.
   */
  ablegen(probe: Probe): void {
    const alt = this.stand() ?? { proben: [], hinweis: false };
    const proben = [...alt.proben.filter((p) => p.art !== probe.art), probe];
    this.setzen({ proben, hinweis: alt.hinweis || alt.proben.length === 0 });
  }

  /** „Fertig“ im Band: die Karte zeigen. */
  fertig(): void {
    const alt = this.stand();
    if (alt) this.setzen({ ...alt, hinweis: true });
  }

  /** Eine Probe ist erledigt (veröffentlicht oder einzeln verworfen); die letzte beendet alles. */
  erledigt(art: ProbeArt): void {
    const alt = this.stand();
    if (!alt) return;
    const proben = alt.proben.filter((p) => p.art !== art);
    if (proben.length === 0) {
      this.verwerfen();
    } else {
      this.setzen({ ...alt, proben });
    }
  }

  /** „Verwerfen“ (ohne Nachfrage) und jedes Ende: der Schlüssel geht sofort. */
  verwerfen(): void {
    probeLoeschen();
    this.stand.set(null);
  }

  private setzen(stand: ProbeStand): void {
    probeSchreiben(stand);
    this.stand.set(stand);
  }
}
