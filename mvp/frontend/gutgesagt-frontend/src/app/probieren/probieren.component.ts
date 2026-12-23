import {
  AfterViewChecked,
  ChangeDetectionStrategy,
  Component,
  ElementRef,
  computed,
  inject,
  signal,
  viewChild,
} from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { FormControl, FormGroup, ReactiveFormsModule, Validators } from '@angular/forms';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { map } from 'rxjs/operators';
import { SiegelComponent } from '../shared/components/siegel/siegel.component';
import { KOMMENTAR_TEXT_MAX, TEXT_MIN, TITEL_MAX } from '../shared/beitrag-grenzen';
import { ProbeService } from './probe.service';
import { ProbeHinweisComponent } from './probe-hinweis.component';
import { PROBE_HINWEIS_MAX, PROBE_LINK_MAX } from './probe-speicher';
import { PROBE_TEXTE } from './probe-texte';
import {
  BEISPIEL_AUSSAGE,
  BEISPIEL_FANGKORB,
  BEISPIEL_HAEPPCHEN,
  BEISPIEL_KARTEN,
  GEGENLESEN_BEISPIEL,
  HAEPPCHEN_MERKMALE,
  HaeppchenWahl,
} from './probe-beispiele';
import { AussageBlaseComponent } from '../shared/aussage-blase/aussage-blase.component';
import { ZeichenComponent } from '../shared/zeichen/zeichen.component';

/** Die Ansichten unter /probieren/…; ohne Angabe die Kacheln. */
export const PROBE_ANSICHTEN = ['kommentar', 'einwerfen', 'fangkorb', 'abstimmen', 'haeppchen', 'meine'] as const;
export type ProbeAnsicht = (typeof PROBE_ANSICHTEN)[number] | 'start';

/**
 * Der Probiermodus „Ausprobieren“ (Schalter `probiermodus`, Jura-Akte 09.12.2026): ohne Konto
 * einen Kommentar schreiben, einwerfen, abstimmen und ein Häppchen üben. Alles auf erfundenen
 * Beispieldaten (probe-beispiele.ts) und nur im Browser: Diese Seite schickt keine einzige
 * Anfrage an den Server, auch nicht zum Gegenlesen (Bedingungen 2 und 3; Test
 * probieren.component.spec.ts). Kommentar und Einwurf liegen als Probe im sessionStorage des
 * Tabs (ProbeService), Abstimmen und Häppchen bleiben in der Seite und sind beim Verlassen weg.
 */
@Component({
  selector: 'app-probieren',
  standalone: true,
  imports: [ZeichenComponent, AussageBlaseComponent, ReactiveFormsModule, RouterLink, SiegelComponent, ProbeHinweisComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './probieren.component.html',
  styleUrl: './probe.css',
})
export class ProbierenComponent implements AfterViewChecked {
  protected readonly probe = inject(ProbeService);
  private readonly router = inject(Router);
  private readonly route = inject(ActivatedRoute);

  protected readonly texte = PROBE_TEXTE;
  protected readonly aussage = BEISPIEL_AUSSAGE;
  protected readonly karten = BEISPIEL_KARTEN;
  protected readonly fangkorb = BEISPIEL_FANGKORB;
  protected readonly haeppchen = BEISPIEL_HAEPPCHEN;
  protected readonly merkmale = HAEPPCHEN_MERKMALE;
  protected readonly gegenlesen = GEGENLESEN_BEISPIEL;
  protected readonly titelMax = TITEL_MAX;
  protected readonly textMax = KOMMENTAR_TEXT_MAX;

  protected readonly ansicht = toSignal(
    this.route.paramMap.pipe(map((p) => ansichtAus(p.get('ansicht')))),
    { initialValue: ansichtAus(this.route.snapshot.paramMap.get('ansicht')) },
  );

  protected readonly kommentarProbe = computed(() => this.probe.proben().find((p) => p.art === 'kommentar') ?? null);
  protected readonly einwurfProbe = computed(() => this.probe.proben().find((p) => p.art === 'einwurf') ?? null);

  protected readonly kommentar = new FormGroup({
    titel: new FormControl('', { nonNullable: true, validators: [Validators.required, Validators.minLength(3), Validators.maxLength(TITEL_MAX)] }),
    text: new FormControl('', { nonNullable: true, validators: [Validators.required, Validators.minLength(TEXT_MIN), Validators.maxLength(KOMMENTAR_TEXT_MAX)] }),
  });
  protected readonly einwurf = new FormGroup({
    link: new FormControl('', { nonNullable: true, validators: [Validators.maxLength(PROBE_LINK_MAX), Validators.pattern(/^\s*(https?:\/\/\S+)?\s*$/)] }),
    hinweis: new FormControl('', { nonNullable: true, validators: [Validators.maxLength(PROBE_HINWEIS_MAX)] }),
  });
  protected readonly einwurfLeer = signal(false);

  /** Abstimmen auf Beispielkarten: nur in dieser Seite, nirgends gespeichert. */
  protected readonly stimmen = signal<Record<string, 'hoch' | 'runter'>>({});
  /** Häppchen: die gewählte Antwort, nur in dieser Seite. */
  protected readonly wahl = signal<HaeppchenWahl | null>(null);
  protected readonly beste = BEISPIEL_HAEPPCHEN.find((h) => h.wirkt)!;

  private readonly titel = viewChild<ElementRef<HTMLElement>>('titel');
  private readonly hinweisKarte = viewChild(ProbeHinweisComponent);
  private fokusFuer: string | null = null;

  constructor() {
    // Wer die Seite erreicht, hat „Ausprobieren“ gewählt (Guard: Schalter an, nicht angemeldet).
    this.probe.starten();
    const k = this.kommentarProbe();
    if (k?.art === 'kommentar') this.kommentar.setValue({ titel: k.titel, text: k.text });
    const e = this.einwurfProbe();
    if (e?.art === 'einwurf') this.einwurf.setValue({ link: e.link, hinweis: e.hinweis });
  }

  /** Nach jedem Wechsel der Ansicht den Fokus auf ihre Überschrift (bzw. die Karte nach „Fertig“). */
  ngAfterViewChecked(): void {
    const schluessel = `${this.ansicht()}|${this.route.snapshot.queryParamMap.get('fertig') ?? ''}|${this.wahl()?.buchstabe ?? ''}`;
    if (this.fokusFuer === schluessel) return;
    this.fokusFuer = schluessel;
    const karte = this.hinweisKarte();
    if (this.ansicht() === 'meine' && karte && this.route.snapshot.queryParamMap.has('fertig')) {
      karte.fokussieren();
    } else {
      this.titel()?.nativeElement.focus({ preventScroll: true });
    }
  }

  kommentarAblegen(): void {
    if (this.kommentar.invalid) {
      this.kommentar.markAllAsTouched();
      return;
    }
    const { titel, text } = this.kommentar.getRawValue();
    this.probe.ablegen({ art: 'kommentar', titel: titel.trim(), text: text.trim() });
    this.router.navigate(['/probieren', 'meine']);
  }

  einwerfen(): void {
    const { link, hinweis } = this.einwurf.getRawValue();
    this.einwurfLeer.set(!link.trim() && !hinweis.trim());
    if (this.einwurf.invalid || this.einwurfLeer()) {
      this.einwurf.markAllAsTouched();
      return;
    }
    this.probe.ablegen({ art: 'einwurf', link: link.trim(), hinweis: hinweis.trim() });
    this.router.navigate(['/probieren', 'fangkorb']);
  }

  abstimmen(id: string, richtung: 'hoch' | 'runter'): void {
    this.stimmen.update((alt) => {
      const neu = { ...alt };
      if (neu[id] === richtung) delete neu[id];
      else neu[id] = richtung;
      return neu;
    });
  }

  waehlen(w: HaeppchenWahl): void {
    this.wahl.set(w);
  }

  nochmal(): void {
    this.wahl.set(null);
  }

  protected fehlerAn(gruppe: FormGroup, feld: string): boolean {
    const c = gruppe.get(feld);
    return !!c && c.invalid && c.touched;
  }
}

function ansichtAus(wert: string | null): ProbeAnsicht {
  return (PROBE_ANSICHTEN as readonly string[]).includes(wert ?? '') ? (wert as ProbeAnsicht) : 'start';
}
