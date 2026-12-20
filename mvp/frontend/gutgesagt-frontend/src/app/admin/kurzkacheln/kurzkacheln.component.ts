import { Component, DestroyRef, OnInit, inject } from '@angular/core';
import { CommonModule } from '@angular/common';
import { RouterModule } from '@angular/router';
import { MatCardModule } from '@angular/material/card';
import { MatIconModule } from '@angular/material/icon';
import { ohneRechte, selbstNachladen } from '../../shared/selbst-nachladen';
import { EinladungListe, EinladungService } from '../../shared/einladung/einladung.service';
import { HerkunftPruefenService, HerkunftPruefenStand } from '../herkunft-pruefen/herkunft-pruefen.service';

/**
 * Kurzkacheln in der Übersicht für die eigenen Admin-Seiten „Einladungen“ und „Links“: je eine
 * Zahl und ein Link dorthin (Aufteilung 01.12.: Teamlinks und Links unter Herkunft machten die
 * Übersicht lang). Lädt selbst nach wie die Seiten; ohne Antwort steht „–“.
 */
@Component({
  selector: 'app-kurzkacheln',
  standalone: true,
  imports: [CommonModule, RouterModule, MatCardModule, MatIconModule],
  template: `
    <div class="kurzkacheln">
      <mat-card><a class="kachel hover-karte" routerLink="/admin/einladungen" data-testid="kachel-einladungen">
        <mat-icon aria-hidden="true">person_add</mat-icon>
        <span class="text">
          <span class="titel">Einladungen</span>
          <span class="zahl" data-testid="einladungen-zahl">{{ aktive ?? '–' }}</span>
          <span class="leise">{{ aktive === 1 ? 'aktiver Link' : 'aktive Links' }}</span>
        </span>
        <mat-icon class="pfeil" aria-hidden="true">chevron_right</mat-icon>
      </a></mat-card>
      <mat-card><a class="kachel hover-karte" routerLink="/admin/links" data-testid="kachel-links">
        <mat-icon aria-hidden="true">link_off</mat-icon>
        <span class="text">
          <span class="titel">Links unter „Herkunft“</span>
          <ng-container *ngIf="links?.aktiv !== false; else aus">
            <span class="zahl" data-testid="links-zahl">{{ echte ?? '–' }}</span>
            <span class="leise">{{ echte === 1 ? 'echter Fall' : 'echte Fälle' }}<ng-container *ngIf="uebrige">, {{ uebrige }} Fehlalarme oder harmlos</ng-container></span>
          </ng-container>
          <ng-template #aus><span class="leise">abgeschaltet</span></ng-template>
        </span>
        <mat-icon class="pfeil" aria-hidden="true">chevron_right</mat-icon>
      </a></mat-card>
    </div>
  `,
  styles: [`
    .kurzkacheln { display: grid; grid-template-columns: repeat(auto-fit, minmax(240px, 1fr)); gap: 16px; margin-top: 24px; }
    .kachel { display: flex; border-radius: inherit; align-items: center; gap: 12px; padding: 16px; min-height: 44px; color: inherit; text-decoration: none; }
    .kachel:focus-visible { background-color: var(--mulde); }
    .text { display: flex; flex-direction: column; flex: 1 1 auto; min-width: 0; }
    .titel { font-weight: 700; }
    .zahl { font-size: 1.75rem; font-weight: 700; line-height: 1.2; }
    .leise { color: var(--text-leise); font-size: 0.875rem; }
    .pfeil { color: var(--text-leise); flex-shrink: 0; }
  `],
})
export class KurzkachelnComponent implements OnInit {
  /** Einladungen im Zustand „aktiv“; null, solange keine Antwort da ist. */
  aktive: number | null = null;
  links: HerkunftPruefenStand | null = null;

  private readonly destroyRef = inject(DestroyRef);
  private readonly einladungen = inject(EinladungService);
  private readonly herkunft = inject(HerkunftPruefenService);

  ngOnInit(): void {
    const einladungenFolgen = { next: (l: EinladungListe) => (this.aktive = l.einladungen.filter((e) => e.zustand === 'aktiv').length) };
    this.einladungen.liste().subscribe({ ...einladungenFolgen, error: () => undefined });
    selbstNachladen(() => this.einladungen.liste(true), this.destroyRef, einladungenFolgen, { ms: 60_000, aufhoerenBei: ohneRechte });

    const linksFolgen = { next: (s: HerkunftPruefenStand) => (this.links = s) };
    this.herkunft.stand().subscribe({ ...linksFolgen, error: () => undefined });
    selbstNachladen(() => this.herkunft.stand(true), this.destroyRef, linksFolgen, { ms: 60_000, aufhoerenBei: ohneRechte });
  }

  /** Echte Fälle: nicht erreichbar, Fehler, echt umgezogen; ältere Server ohne Zahlen: alle auffälligen. */
  get echte(): number | null {
    const s = this.links;
    if (!s) return null;
    if (!s.gruppen) return s.auffaellig_gesamt;
    return (s.gruppen.kaputt ?? 0) + (s.gruppen.umgezogen ?? 0);
  }

  get uebrige(): number {
    const s = this.links;
    return s?.gruppen ? (s.gruppen.harmlos ?? 0) + (s.gruppen.nicht_pruefbar ?? 0) : 0;
  }
}
