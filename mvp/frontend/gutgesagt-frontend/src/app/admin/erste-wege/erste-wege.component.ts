import { Component, DestroyRef, Injectable, OnInit, inject } from '@angular/core';
import { CommonModule } from '@angular/common';
import { HttpClient } from '@angular/common/http';
import { Observable } from 'rxjs';
import { MatCardModule } from '@angular/material/card';
import { MatIconModule } from '@angular/material/icon';
import { environment } from '../../../environments/environment';
import { ohneRechte, selbstNachladen, stillerKontext } from '../../shared/selbst-nachladen';
import { ErsterSchritt } from '../../shared/kampagnenwort.service';
import { ANKUENFTE_NACHLADEN_MS } from '../ankuenfte/ankuenfte.component';

export interface ErsterWegZeile {
  k: string;
  schritt: ErsterSchritt;
  /** Summe der letzten Tage; null heißt: unter der Mindestzahl. */
  anzahl: number | null;
}

export interface ErsteWegeStand {
  /** Schalter `k_erster_weg` wirksam; sonst ist `zeilen` leer. */
  aktiv: boolean;
  tage?: number;
  mindestzahl?: number;
  zeilen: ErsterWegZeile[];
}

/** Erster Weg je Kampagnenwort, summiert über die letzten Tage, nur für Admins. */
@Injectable({ providedIn: 'root' })
export class ErsteWegeService {
  private readonly http = inject(HttpClient);

  stand(still = false): Observable<ErsteWegeStand> {
    return this.http.get<ErsteWegeStand>(`${environment.baseUrl}/api/v1/erste-wege`, {
      context: still ? stillerKontext() : undefined,
    });
  }
}

/** Spalten in der Reihenfolge des Servers (services/erster_weg_service.py SCHRITTE). */
export const SPALTEN: readonly { schritt: ErsterSchritt; titel: string }[] = [
  { schritt: 'perle_finden', titel: 'Finden' },
  { schritt: 'perle_ueben', titel: 'Üben' },
  { schritt: 'perle_mitschreiben', titel: 'Mitschreiben' },
  { schritt: 'gesucht', titel: 'Gesucht' },
  { schritt: 'kopiert', titel: 'Kopiert/geteilt' },
  { schritt: 'gepostet', titel: 'Gepostet' },
];

/** Wie eine Zelle steht: Zahl, „unter 5“ oder „–“ (kein erster Schritt dieser Art). */
export function zelle(zeilen: readonly ErsterWegZeile[], k: string, schritt: ErsterSchritt, mindestzahl = 5): string {
  const z = zeilen.find((x) => x.k === k && x.schritt === schritt);
  if (!z) return '–';
  return z.anzahl === null ? `unter ${mindestzahl}` : String(z.anzahl);
}

/**
 * Erster Weg je Kampagnenwort (GLOSSARY.md „Erster Weg“) in der Übersicht, unter den Ankünften:
 * je Wort eine Zeile, je erstem Schritt eine Spalte, Summen der letzten 30 Tage. Zahlen unter 5
 * stehen als „unter 5“ (Sebastian 19.12.2026). Ist der Schalter `k_erster_weg` aus, steht hier
 * nichts. Lädt selbst nach.
 */
@Component({
  selector: 'app-erste-wege',
  standalone: true,
  imports: [CommonModule, MatCardModule, MatIconModule],
  template: `
    <mat-card *ngIf="stand?.aktiv" class="erste-wege" data-testid="erste-wege">
      <mat-card-header>
        <mat-card-title id="erste-wege-titel">
          <mat-icon aria-hidden="true">alt_route</mat-icon>
          Erster Weg je Kampagnenwort
        </mat-card-title>
        <mat-card-subtitle>
          Womit Seiten nach dem Öffnen mit ?k=… beginnen, je Wort, letzte {{ stand!.tage ?? 30 }} Tage. Je geöffneter Seite zählt nur der erste Schritt; „Gepostet“ kommt erst nach dem Kopieren und ist darum selten der erste. Nur Zahlen, ohne Kennung oder Konto; kleinere Zahlen als {{ mindestzahl }} stehen als „unter {{ mindestzahl }}“.
        </mat-card-subtitle>
      </mat-card-header>
      <mat-card-content>
        <table *ngIf="woerter.length; else leer" class="tabelle" aria-labelledby="erste-wege-titel">
          <thead>
            <tr>
              <th scope="col">Wort</th>
              <th *ngFor="let s of SPALTEN" scope="col" class="zahl">{{ s.titel }}</th>
            </tr>
          </thead>
          <tbody>
            <tr *ngFor="let k of woerter" data-testid="erster-weg-zeile">
              <th scope="row"><code>{{ k }}</code></th>
              <td *ngFor="let s of SPALTEN" class="zahl">{{ zelle(k, s.schritt) }}</td>
            </tr>
          </tbody>
        </table>
        <ng-template #leer>
          <p class="hinweis" data-testid="erste-wege-leer">Noch keine ersten Schritte nach einem Kampagnenwort.</p>
        </ng-template>
      </mat-card-content>
    </mat-card>
  `,
  styles: [`
    .erste-wege { margin-top: 24px; }
    .tabelle { border-collapse: collapse; width: 100%; max-width: 720px; }
    .tabelle th, .tabelle td { padding: 6px 8px; text-align: left; border-bottom: 1px solid var(--linie); }
    .tabelle thead th { font-weight: 700; }
    .tabelle tbody th { font-weight: 400; }
    .zahl { text-align: right !important; font-variant-numeric: tabular-nums; white-space: nowrap; }
    .hinweis { margin: 0; color: var(--text-leise); }
  `],
})
export class ErsteWegeComponent implements OnInit {
  readonly SPALTEN = SPALTEN;
  stand: ErsteWegeStand | null = null;
  woerter: string[] = [];

  private readonly destroyRef = inject(DestroyRef);
  private readonly dienst = inject(ErsteWegeService);

  get mindestzahl(): number {
    return this.stand?.mindestzahl ?? 5;
  }

  ngOnInit(): void {
    const folgen = {
      next: (daten: ErsteWegeStand) => {
        this.stand = daten;
        this.woerter = [...new Set(daten.zeilen.map((z) => z.k))];
      },
    };
    this.dienst.stand().subscribe({ ...folgen, error: () => undefined });
    selbstNachladen(() => this.dienst.stand(true), this.destroyRef, folgen, {
      ms: ANKUENFTE_NACHLADEN_MS,
      aufhoerenBei: ohneRechte,
    });
  }

  zelle(k: string, schritt: ErsterSchritt): string {
    return zelle(this.stand?.zeilen ?? [], k, schritt, this.mindestzahl);
  }
}
