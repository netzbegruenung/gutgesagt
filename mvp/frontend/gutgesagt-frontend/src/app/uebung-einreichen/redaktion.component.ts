import { ChangeDetectionStrategy, Component, OnInit, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { MatButtonModule } from '@angular/material/button';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatSelectModule } from '@angular/material/select';

import { wocheUndArt } from '../haeppchen/haeppchen-texte';
import { RedaktionListe, RedaktionListen, RedaktionSchritt, UebungEinreichenService } from '../services/uebung-einreichen.service';
import { fehlertext } from './uebung-einreichen.component';
import { UebungInhaltComponent } from './uebung-inhalt.component';

/**
 * Seite „Redaktion“: eingereichte Übungen freigeben oder mit Grund ablehnen, in der
 * Warteschlange vorziehen und Erschienenes zurückziehen. Über die eigene entscheidet
 * jemand anderes.
 */
@Component({
  selector: 'app-redaktion',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [FormsModule, MatButtonModule, MatFormFieldModule, MatSelectModule, UebungInhaltComponent],
  styleUrl: './uebung-einreichen.css',
  template: `
    <div class="seite">
      <p class="meldung" role="status">{{ meldung() }}</p>
      @if (listen(); as l) {
        @for (a of abschnitte; track a.schluessel) {
          <h2>{{ a.titel }} ({{ l.gesamt[a.schluessel] }})</h2>
          <ul class="liste">
            @for (e of l[a.schluessel]; track e.id) {
              <li class="karte" [attr.data-testid]="'redaktion-' + a.schluessel">
                <p class="leise" data-testid="woche-art">{{ wocheUndArt(e.woche, e.art) }}</p>
                @if (e.vorgezogen && a.schluessel === 'schlange') {
                  <p><strong>Vorgezogen</strong></p>
                }
                <app-uebung-inhalt [inhalt]="e.inhalt" />
                <div class="knoepfe">
                  @if (e.eigene && a.schluessel !== 'erschienen') {
                    <span class="leise">Deine eigene: Das entscheidet jemand anderes.</span>
                  } @else if (a.schluessel === 'offen') {
                    <button mat-flat-button color="primary" type="button" [attr.aria-label]="'Freigeben: ' + e.inhalt.aussage" (click)="tun(e.id, 'freigabe')" [disabled]="laeuft()">Freigeben</button>
                  } @else if (a.schluessel === 'schlange' && !e.vorgezogen) {
                    <button mat-stroked-button type="button" [attr.aria-label]="'Vorziehen: ' + e.inhalt.aussage" (click)="tun(e.id, 'vorziehen')" [disabled]="laeuft()">Vorziehen</button>
                  }
                  @if (!e.eigene || a.schluessel !== 'offen') {
                    <mat-form-field appearance="outline" subscriptSizing="dynamic">
                      <mat-select [(ngModel)]="grund[e.id]" placeholder="Grund …" [aria-label]="'Grund für „' + e.inhalt.aussage + '“'" data-testid="grund">
                        @for (g of gruende(l); track g[0]) {
                          <mat-option [value]="g[0]">{{ g[1] }}</mat-option>
                        }
                      </mat-select>
                    </mat-form-field>
                    <button mat-button type="button" [disabled]="!grund[e.id] || laeuft()"
                            [attr.aria-label]="(a.schluessel === 'offen' ? 'Ablehnen: ' : 'Zurückziehen: ') + e.inhalt.aussage"
                            (click)="tun(e.id, a.schluessel === 'offen' ? 'ablehnung' : 'zurueckziehen', grund[e.id])">
                      {{ a.schluessel === 'offen' ? 'Ablehnen' : 'Zurückziehen' }}
                    </button>
                  }
                </div>
              </li>
            }
          </ul>
          @if (l[a.schluessel].length < l.gesamt[a.schluessel]) {
            <button mat-stroked-button type="button" [attr.data-testid]="'weitere-' + a.schluessel" [attr.aria-label]="'Weitere zeigen: ' + a.titel"
                    (click)="weitere(a.schluessel)" [disabled]="laeuft()">Weitere zeigen</button>
          }
        }
      }
    </div>
  `,
})
export class RedaktionComponent implements OnInit {
  private readonly service = inject(UebungEinreichenService);

  readonly abschnitte = [
    { schluessel: 'offen', titel: 'Offen' },
    { schluessel: 'schlange', titel: 'Warteschlange' },
    { schluessel: 'erschienen', titel: 'Erschienen' },
  ] as const;
  readonly wocheUndArt = wocheUndArt;
  readonly listen = signal<RedaktionListen | null>(null);
  readonly laeuft = signal(false);
  readonly meldung = signal('');
  grund: Record<string, string | undefined> = {};

  ngOnInit(): void {
    this.laden();
  }

  private laden(): void {
    this.service.listen().subscribe({
      next: (listen) => this.listen.set(listen),
      error: (fehler) => this.meldung.set(fehlertext(fehler)),
    });
  }

  weitere(liste: RedaktionListe): void {
    const bisher = this.listen();
    if (!bisher || this.laeuft()) {
      return;
    }
    this.laeuft.set(true);
    this.meldung.set('');
    this.service.weitere(liste, bisher[liste].length).subscribe({
      next: (neue) => {
        // Inzwischen verschoben: nichts doppelt zeigen
        const da = new Set(bisher[liste].map((e) => e.id));
        this.listen.set({ ...bisher, [liste]: [...bisher[liste], ...neue.filter((e) => !da.has(e.id))] });
        this.laeuft.set(false);
      },
      error: (fehler) => {
        this.laeuft.set(false);
        this.meldung.set(fehlertext(fehler));
      },
    });
  }

  gruende(listen: RedaktionListen): [string, string][] {
    return Object.entries(listen.gruende);
  }

  tun(id: string, schritt: RedaktionSchritt, grund?: string): void {
    this.laeuft.set(true);
    this.meldung.set('');
    this.service.entscheiden(id, schritt, grund).subscribe({
      next: (listen) => {
        this.listen.set(listen);
        this.laeuft.set(false);
      },
      error: (fehler) => {
        this.laeuft.set(false);
        this.meldung.set(fehlertext(fehler));
        // Inzwischen anders entschieden: Die Liste zeigt den neuen Stand, die Meldung bleibt
        if (fehler?.status === 409 || fehler?.status === 404) {
          this.laden();
        }
      },
    });
  }
}
