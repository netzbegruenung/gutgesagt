import {
  AfterViewInit,
  ChangeDetectionStrategy,
  Component,
  ElementRef,
  EventEmitter,
  Input,
  Output,
  ViewChild,
  inject,
} from '@angular/core';
import { ActivatedRoute } from '@angular/router';

import { REIHE_PARAM, Vorbefuellung } from '../../destillieren/destillier-uebergabe.service';
import { resolveContentType } from '../../shared/content-type-registry';
import { FormularTyp } from '../../shared/formular-adresse';
import { tabMitTasteWaehlen } from '../../shared/tab-tasten';
import { BeitragAnsehenService } from '../beitrag-ansehen.service';

/** Die Reiter in ihrer Reihenfolge, „Antwort“ zuerst (Entscheidung Maintainer 23.12.2026). */
export const FORMULAR_REITER_LISTE: ReadonlyArray<{ typ: FormularTyp; name: string }> = [
  { typ: 'commentary', name: 'Antwort' },
  { typ: 'generictext', name: 'Hintergrund' },
  { typ: 'image', name: 'Bild' },
  { typ: 'post', name: 'Post' },
];

/** ID des Formularbereichs, den die Reiter steuern (``role="tabpanel"`` in den Workflows). */
export const FORMULAR_FLAECHE_ID = 'formular-flaeche';

/** ID des Reiters eines Typs, für ``aria-labelledby`` am Formularbereich. */
export function reiterId(typ: FormularTyp): string {
  return `formular-reiter-${typ}`;
}

/**
 * Die Reiter über den Beitragsformularen, statt der Seite zur Typwahl davor. Nur die Bedienung
 * nach dem WAI-ARIA-Tab-Muster; den Wechsel macht der Workflow (ReiterWechsel).
 */
@Component({
  selector: 'app-formular-reiter',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  styleUrls: ['../../shared/tabs.css', './formular-reiter.component.css'],
  template: `
    <div #tablist class="tabs" role="tablist" aria-label="Was wird daraus?" (keydown)="taste($event)">
      @for (eintrag of reiter; track eintrag.typ) {
        <button type="button" role="tab" class="tab" [id]="reiterId(eintrag.typ)" [class.aktiv]="eintrag.typ === typ"
                [attr.aria-selected]="eintrag.typ === typ" [attr.aria-controls]="eintrag.typ === typ ? flaeche : null"
                [attr.aria-describedby]="vorschlag && eintrag.typ === typ ? 'formular-reiter-vorschlag' : null"
                [tabindex]="eintrag.typ === typ ? 0 : -1" (click)="gewaehlt.emit(eintrag.typ)">{{ eintrag.name }}</button>
      }
    </div>
    @if (vorschlag) {
      <p id="formular-reiter-vorschlag" class="typ-vorschlag">{{ vorschlag }}</p>
    }
    @if (vorbefuellung?.verknuepft; as beitrag) {
      <p class="schon-verknuepft" role="status">
        Zu diesem Fundstück gibt es schon {{ istAntwort(beitrag.contentType) ? 'eine Antwort' : 'einen Beitrag' }}.
        @if (ansehbar(beitrag.contentType)) {
          <button type="button" class="text-link beitrag-ansehen"
                  (click)="ansehen(beitrag.contentId, beitrag.contentType)">Ansehen</button>
        }
      </p>
    }
    @if (inReihe) {
      <button type="button" class="text-link naechster-einwurf" (click)="naechstes.emit()">Nächstes Fundstück</button>
    }
  `,
})
export class FormularReiterComponent implements AfterViewInit {
  private readonly beitragAnsehen = inject(BeitragAnsehenService);
  private readonly route = inject(ActivatedRoute);

  @Input({ required: true }) typ!: FormularTyp;
  /** Der Fund, aus dem der Beitrag entsteht; null ohne. */
  @Input() vorbefuellung: Vorbefuellung | null = null;
  /** Warum dieser Reiter vorgewählt ist; null, wenn die Person selbst gewählt hat. */
  @Input() vorschlag: string | null = null;
  /** Eben gewechselt: Der Fokus bleibt auf dem Reiter, obwohl die Seite neu ist. */
  @Input() fokus = false;
  /** Speichert gerade oder ist gespeichert: Dann bleibt auch der Fokus, wo er ist. */
  @Input() gesperrt = false;
  @Output() readonly gewaehlt = new EventEmitter<FormularTyp>();
  @Output() readonly naechstes = new EventEmitter<void>();

  @ViewChild('tablist', { static: true }) private tablist!: ElementRef<HTMLElement>;

  readonly reiter = FORMULAR_REITER_LISTE;
  readonly reiterId = reiterId;
  readonly flaeche = FORMULAR_FLAECHE_ID;
  /** Serie beim Ausformulieren (``?reihe=ausformulieren``). */
  readonly inReihe = this.route.snapshot?.queryParamMap?.get(REIHE_PARAM) === 'ausformulieren';

  ngAfterViewInit(): void {
    if (this.fokus) {
      this.tablist.nativeElement.querySelector<HTMLElement>('[aria-selected="true"]')?.focus({ preventScroll: true });
    }
  }

  taste(event: KeyboardEvent): void {
    if (this.gesperrt) {
      return;
    }
    const jetzt = this.reiter.findIndex((r) => r.typ === this.typ);
    tabMitTasteWaehlen(event, jetzt, this.reiter.length, (ziel) => this.gewaehlt.emit(this.reiter[ziel].typ));
  }

  /** Ohne bekannten Typ (ältere Verknüpfungen) wie bisher „Antwort“. */
  istAntwort(contentType: string | null): boolean {
    return (resolveContentType(contentType) ?? 'commentary') === 'commentary';
  }

  ansehbar(contentType: string | null): boolean {
    return this.beitragAnsehen.kannAnsehen(contentType);
  }

  ansehen(contentId: string, contentType: string | null): void {
    this.beitragAnsehen.oeffnen(contentId, contentType);
  }
}
