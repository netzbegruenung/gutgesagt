import { ChangeDetectionStrategy, Component, Input, computed, inject, signal } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { MatButtonModule } from '@angular/material/button';
import { MatDialog } from '@angular/material/dialog';
import { MatIconModule } from '@angular/material/icon';

import { AuthService } from '../auth/auth.service';
import { KartenAktionenComponent } from '../beitragskarte/karten-aktionen/karten-aktionen.component';
import type { Anregung } from '../services/anregungen.service';
import { Kniff, kniffeVon } from '../shared/kniffe';
import { MerkenKnopfComponent } from '../shared/merkliste/merken-knopf.component';
import { QUELLEN_SYMBOLE, plattformAusName, plattformName } from '../shared/plattform';
import { meldeDialogOeffnen } from '../shared/components/report-dialog/report-dialog.component';
import { vornameFuerDanke } from '../shared/vorname';

/** Laufende Nummer fuer aria-controls; eindeutig, auch wenn ein Post zweimal dasteht. */
let naechsteKachel = 0;

/** Was „Mach ich auch“ kopiert: die Kopiervorlage, sonst „Darum wirkt’s“ (Feld `lernpunkte`), sonst den Text. */
export function machIchAuchText(anregung: Anregung): string {
  if (anregung.kopiervorlage?.trim()) {
    return anregung.kopiervorlage.trim();
  }
  if (anregung.lernpunkte?.length) {
    return anregung.lernpunkte.map((punkt) => `• ${punkt}`).join('\n');
  }
  return (anregung.text ?? '').trim();
}

/** Nur http(s)-Links werden zum Knopf; alles andere bleibt ohne Link. */
export function sichererLink(url: string | null | undefined): string | null {
  const adresse = (url ?? '').trim();
  return /^https?:\/\/\S+$/i.test(adresse) ? adresse : null;
}

/**
 * Eine Anregung als Kachel (#804, Stufe 1): oben eine gestaltete Vorschau aus Titel,
 * Kniff-Farbe und Motiv, ohne Bild oder Zitat des Originals; der Knopf darauf öffnet erst
 * auf Klick das Original in neuem Tab. Darunter Plattform als Wort mit `quellenSymbol`,
 * „Gepostet von“, der Kniff mit einem Satz, für Angemeldete wer den Post vorgeschlagen hat,
 * aufklappbar „✨ Darum wirkt’s“ und die Kopiervorlage.
 *
 * „Mach ich auch“ ist der vorhandene Kopierweg (`app-karten-aktionen`): danach „Ja,
 * gepostet“ und „Danke an <Name>“, <Name> ist, wer den Post eingestellt hat, nie
 * „Gepostet von“, und nur für Angemeldete. „Melden“ steht immer sichtbar an der Kachel
 * (DSA Art. 16), unabhängig von jedem Schalter. Gezählt wird nichts Neues: kein Ansehen,
 * kein Aufklappen, kein Klick auf das Original (Jura-Ampel 09.12.2026).
 */
@Component({
  selector: 'app-anregung-kachel',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [MatButtonModule, MatIconModule, KartenAktionenComponent, MerkenKnopfComponent],
  templateUrl: './anregung-kachel.component.html',
  styleUrls: ['../shared/kniff-farben.css', './anregung-kachel.component.scss'],
})
export class AnregungKachelComponent {
  private readonly dialog = inject(MatDialog);
  private readonly auth = inject(AuthService);
  private readonly nutzer = toSignal(this.auth.userInfo$, { initialValue: this.auth.getUserInfo() });

  private readonly daten = signal<Anregung | null>(null);
  @Input({ required: true }) set anregung(wert: Anregung) {
    this.daten.set(wert);
  }
  get anregung(): Anregung {
    return this.daten()!;
  }

  /** Im Post-Formular: dieselbe Kachel ohne Wirkung (kein Kopieren, Melden, Merken). */
  @Input() vorschau = false;

  readonly koerperId = `anregung-lernen-${naechsteKachel++}`;
  readonly offen = signal(false);

  readonly kniffe = computed<Kniff[]>(() => kniffeVon(this.daten()?.kniffe));
  /** Der erste Kniff gibt Farbe und Motiv der Vorschau. */
  readonly hauptKniff = computed<Kniff | null>(() => this.kniffe()[0] ?? null);
  readonly plattform = computed(() => plattformAusName(this.daten()?.platform));
  /** Plattform als Wort (Bedingung 6): der gespeicherte Name, sonst „Web“. */
  readonly plattformWort = computed(() => {
    const plattform = this.plattform();
    return plattform ? plattformName(plattform) : (this.daten()?.platform?.trim() || 'Web');
  });
  readonly quellenSymbol = computed(() => QUELLEN_SYMBOLE[this.plattform() ?? 'web']);
  readonly link = computed(() => sichererLink(this.daten()?.url));
  readonly gepostetVon = computed(() => this.daten()?.author?.trim() || null);
  readonly angemeldet = computed(() => !!this.nutzer()?.isAuthenticated);
  /** Wer den Post eingestellt hat; nur Angemeldete, nie am eigenen (dort „dir“). */
  readonly vorgeschlagenVon = computed(() => {
    const daten = this.daten();
    if (!this.angemeldet() || !daten) {
      return null;
    }
    return daten.ist_eigener_beitrag ? 'dir' : daten.autor_name || null;
  });
  readonly eigen = computed(() => this.angemeldet() && this.daten()?.ist_eigener_beitrag === true);
  /** „Danke an Anna“: der Vorname aus dem Anzeigenamen dessen, der eingestellt hat. */
  readonly dankeVorname = computed(() => {
    const daten = this.daten();
    return this.angemeldet() && daten && !daten.ist_eigener_beitrag ? vornameFuerDanke(daten.autor_name) : null;
  });
  readonly kopierText = computed(() => {
    const daten = this.daten();
    return daten ? machIchAuchText(daten) : '';
  });
  readonly kopierHinweis = computed(() => {
    const daten = this.daten();
    if (daten?.kopiervorlage?.trim()) {
      return 'Kopiert die Vorlage';
    }
    return daten?.lernpunkte?.length ? 'Kopiert „Darum wirkt’s“' : 'Kopiert die Beschreibung';
  });
  readonly hatLernteil = computed(() => {
    const daten = this.daten();
    return !!daten && (!!daten.lernpunkte?.length || !!daten.kopiervorlage?.trim() || !!daten.text?.trim());
  });

  umschalten(): void {
    this.offen.update((offen) => !offen);
  }

  melden(): void {
    if (this.vorschau) {
      return;
    }
    meldeDialogOeffnen(this.dialog, { contentId: this.anregung.id, contentType: 'post' });
  }
}
