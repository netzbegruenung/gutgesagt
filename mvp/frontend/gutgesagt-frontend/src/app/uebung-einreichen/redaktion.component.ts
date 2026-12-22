import { ChangeDetectionStrategy, Component, OnInit, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { MatButtonModule } from '@angular/material/button';

import { RedaktionListen, RedaktionSchritt, UebungEinreichenService } from '../services/uebung-einreichen.service';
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
  imports: [FormsModule, MatButtonModule, UebungInhaltComponent],
  styleUrl: './uebung-einreichen.css',
  template: `
    <div class="seite">
      <p role="status">{{ meldung() }}</p>
      @if (listen(); as l) {
        @for (a of abschnitte; track a.schluessel) {
          <h2>{{ a.titel }} ({{ l[a.schluessel].length }})</h2>
          <ul class="liste">
            @for (e of l[a.schluessel]; track e.id) {
              <li class="karte" [attr.data-testid]="'redaktion-' + a.schluessel">
                @if (e.vorgezogen && a.schluessel === 'schlange') {
                  <p><strong>Vorgezogen</strong></p>
                }
                <app-uebung-inhalt [inhalt]="e.inhalt" />
                <div class="knoepfe">
                  @if (e.eigene && a.schluessel !== 'erschienen') {
                    <span class="leise">Deine eigene: Das entscheidet jemand anderes.</span>
                  } @else if (a.schluessel === 'offen') {
                    <button mat-flat-button color="primary" type="button" (click)="tun(e.id, 'freigabe')" [disabled]="laeuft()">Freigeben</button>
                  } @else if (a.schluessel === 'schlange' && !e.vorgezogen) {
                    <button mat-stroked-button type="button" (click)="tun(e.id, 'vorziehen')" [disabled]="laeuft()">Vorziehen</button>
                  }
                  @if (!e.eigene || a.schluessel !== 'offen') {
                    <select [(ngModel)]="grund[e.id]" [attr.aria-label]="'Grund'">
                      <option [ngValue]="undefined">Grund …</option>
                      @for (g of gruende(l); track g[0]) {
                        <option [ngValue]="g[0]">{{ g[1] }}</option>
                      }
                    </select>
                    <button mat-button type="button" [disabled]="!grund[e.id] || laeuft()"
                            (click)="tun(e.id, a.schluessel === 'offen' ? 'ablehnung' : 'zurueckziehen', grund[e.id])">
                      {{ a.schluessel === 'offen' ? 'Ablehnen' : 'Zurückziehen' }}
                    </button>
                  }
                </div>
              </li>
            }
          </ul>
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
  readonly listen = signal<RedaktionListen | null>(null);
  readonly laeuft = signal(false);
  readonly meldung = signal('');
  grund: Record<string, string | undefined> = {};

  ngOnInit(): void {
    this.service.listen().subscribe({
      next: (listen) => this.listen.set(listen),
      error: (fehler) => this.meldung.set(fehlertext(fehler)),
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
      },
    });
  }
}
