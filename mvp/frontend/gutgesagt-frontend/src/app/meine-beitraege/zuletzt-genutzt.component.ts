import { ChangeDetectionStrategy, Component, DestroyRef, ElementRef, Injector, OnInit, computed, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { CommonModule } from '@angular/common';
import { RouterLink } from '@angular/router';
import { HttpErrorResponse } from '@angular/common/http';
import { MatButtonModule } from '@angular/material/button';
import { from, of } from 'rxjs';
import { catchError, map, mergeMap, toArray } from 'rxjs/operators';

import { ContentService } from '../services/content.service';
import { ZuletztGenutztService } from '../shared/zuletzt-genutzt.service';
import { tageZwischen, tagVon } from '../shared/zuletzt-genutzt-merker';

export const ZULETZT_TEXTE = {
  titel: 'Zuletzt von dir genutzt',
  hinweis: 'Nur in diesem Browser, nicht bei uns gespeichert.',
  leeren: 'Liste leeren',
  geleert: 'Liste geleert.',
} as const;

/** „heute“, „gestern“ oder „am 26.11.“, aus dem gemerkten Tag. */
export function tagText(tag: string, heute: string): string {
  const abstand = tageZwischen(tag, heute);
  if (abstand <= 0) {
    return 'heute';
  }
  if (abstand === 1) {
    return 'gestern';
  }
  const [, monat, tagImMonat] = tag.split('-');
  return `am ${Number(tagImMonat)}.${Number(monat)}.`;
}

interface Zeile {
  id: string;
  titel: string;
  wann: string;
}

/** Der Titel einer Antwort für die Liste: der Titel, sonst der Anfang des Texts. */
function titelVon(titel: string | null | undefined, text: string | null | undefined): string {
  const t = titel?.trim();
  if (t) {
    return t;
  }
  const anfang = (text ?? '').trim().replace(/\s+/g, ' ');
  return anfang.length > 80 ? `${anfang.slice(0, 79)}…` : anfang || 'Beitrag';
}

/**
 * „Zuletzt von dir genutzt“ in „Meine Beiträge“ (Rundgang 28.11.): die zuletzt kopierten
 * oder geteilten Antworten aus diesem Browser, mit Link auf ihre Seite und dem Tag. Die
 * Liste selbst liegt nur im Gerät (ZuletztGenutztService); für die Titel lädt die Seite
 * jede Antwort über ihre öffentliche Adresse wie „Gemerkt“. Was dort nicht mehr da ist
 * (gesperrt, gelöscht: 404), fällt aus der Liste im Gerät; bei anderen Fehlern fehlt es
 * nur diesmal. Ohne Einträge, ohne Anmeldung oder mit Not-Aus leer.
 */
@Component({
  selector: 'app-zuletzt-genutzt',
  standalone: true,
  imports: [CommonModule, RouterLink, MatButtonModule],
  changeDetection: ChangeDetectionStrategy.OnPush,
  // Nach „Liste leeren“ verschwindet der Abschnitt samt Knopf: Der Fokus geht dann auf
  // diese Stelle, statt auf die Seite zu fallen, und die Meldung sagt, was geschah.
  host: { tabindex: '-1', class: 'zuletzt-genutzt-host' },
  template: `
    <p class="cdk-visually-hidden" aria-live="polite">{{ meldung() }}</p>
    <section *ngIf="zeilen().length" class="zuletzt-genutzt" aria-labelledby="zuletzt-genutzt-titel" data-testid="zuletzt-genutzt">
      <h2 id="zuletzt-genutzt-titel" class="zuletzt-titel">{{ texte.titel }}</h2>
      <ul class="zuletzt-liste">
        <li *ngFor="let zeile of zeilen(); trackBy: kennung">
          <a class="zuletzt-link" [routerLink]="['/beitrag', zeile.id]">{{ zeile.titel }}</a>
          <span class="zuletzt-wann">{{ zeile.wann }}</span>
        </li>
      </ul>
      <div class="zuletzt-fuss">
        <span class="zuletzt-hinweis">{{ texte.hinweis }}</span>
        <button mat-button type="button" class="zuletzt-leeren" (click)="leeren()">{{ texte.leeren }}</button>
      </div>
    </section>
  `,
  styles: [
    `
      :host { display: block; }
      :host:focus { outline: none; }
      .zuletzt-genutzt {
        margin: 24px 0;
        padding: 12px 16px;
        border: 1px solid var(--linie);
        border-radius: 12px;
        background: var(--flaeche);
        color: var(--text);
      }
      .zuletzt-titel { margin: 0 0 8px; font-size: 1.05rem; }
      .zuletzt-liste { list-style: none; margin: 0; padding: 0; display: grid; grid-template-columns: minmax(0, 1fr); gap: 4px; }
      .zuletzt-liste li {
        display: flex;
        align-items: baseline;
        justify-content: space-between;
        gap: 12px;
        min-width: 0;
        min-height: 32px;
      }
      .zuletzt-link {
        flex: 1 1 auto;
        display: block;
        min-width: 0;
        overflow: hidden;
        text-overflow: ellipsis;
        white-space: nowrap;
      }
      .zuletzt-wann { flex: none; color: var(--text-leise); font-size: 0.875rem; }
      .zuletzt-fuss {
        display: flex;
        align-items: center;
        justify-content: space-between;
        flex-wrap: wrap;
        gap: 8px;
        margin-top: 8px;
      }
      .zuletzt-hinweis { color: var(--text-leise); font-size: var(--schrift-meta); }
      .zuletzt-leeren { min-height: 44px; }
    `,
  ],
})
export class ZuletztGenutztComponent implements OnInit {
  readonly texte = ZULETZT_TEXTE;
  private readonly dienst = inject(ZuletztGenutztService);
  private readonly injector = inject(Injector);
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
  /** Meldung für Screenreader nach „Liste leeren“. */
  readonly meldung = signal('');
  private readonly destroyRef = inject(DestroyRef);
  /** Titel je geladener Antwort; null: nicht mehr da oder nicht ladbar. */
  private readonly titel = signal(new Map<string, string | null>());

  /** In der Reihenfolge der Liste, nur Antworten, die sich laden ließen. */
  readonly zeilen = computed<Zeile[]>(() => {
    const titel = this.titel();
    const heute = tagVon(this.dienst.heute());
    return this.dienst
      .eintraege()
      .filter((e) => !!titel.get(e.id))
      .map((e) => ({ id: e.id, titel: titel.get(e.id)!, wann: tagText(e.tag, heute) }));
  });

  readonly kennung = (_i: number, zeile: Zeile) => zeile.id;

  ngOnInit(): void {
    const eintraege = this.dienst.laden();
    if (!eintraege.length) {
      return;
    }
    // Erst mit Einträgen: ohne sie (Not-Aus, ohne Anmeldung) braucht die Seite keinen Abruf.
    const content = this.injector.get(ContentService);
    from(eintraege)
      .pipe(
        mergeMap(
          (e) =>
            content.beitragLaden(e.id).pipe(
              map((b) => [e.id, titelVon(b.title, b.text), false] as const),
              // Gesperrt, gelöscht oder gerade nicht ladbar: ausblenden. Nicht mehr da (404,
              // auch eine ID, die keine ist: 422) fällt ganz aus der Liste, damit nicht
              // jedes Öffnen erneut eine 404 je Eintrag erzeugt.
              catchError((fehler: HttpErrorResponse) =>
                of([e.id, null, fehler?.status === 404 || fehler?.status === 422] as const),
              ),
            ),
          4,
        ),
        toArray(),
        takeUntilDestroyed(this.destroyRef),
      )
      .subscribe((ergebnisse) => {
        this.titel.set(new Map(ergebnisse.map(([id, titel]) => [id, titel] as const)));
        this.dienst.entfernen(ergebnisse.filter(([, , weg]) => weg).map(([id]) => id));
      });
  }

  leeren(): void {
    this.dienst.leeren();
    this.meldung.set(ZULETZT_TEXTE.geleert);
    this.host.nativeElement.focus();
  }
}
