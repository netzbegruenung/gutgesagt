import { ChangeDetectionStrategy, Component, EventEmitter, Input, Output } from '@angular/core';
import { CommonModule } from '@angular/common';
import { MatIconModule } from '@angular/material/icon';

import { Thema } from '../../services/dtos/themenDtos';
import { ZeichenComponent } from '../zeichen/zeichen.component';

/**
 * „Thema (optional)“: die Zeile, hinter der eine Themenauswahl eingeklappt steht. Beim Ablegen
 * und, mit dem Schalter formular_reiter, am Satz und in den Beitragsformularen. Zu zeigt sie die
 * gewählten Themen; die Auswahl selbst kommt als Inhalt.
 */
@Component({
  selector: 'app-themen-aufklapper',
  standalone: true,
  imports: [ZeichenComponent, CommonModule, MatIconModule],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './themen-aufklapper.component.html',
  styleUrls: ['./themen-aufklapper.component.css'],
})
export class ThemenAufklapperComponent {
  /** Die Themen, aus denen gewählt wird. */
  @Input() themen: readonly Thema[] = [];
  /** Die gewählten Schlüssel für die Zeile; null, wenn ``themen`` schon die gewählten sind. */
  @Input() gewaehlt: readonly string[] | null = null;
  @Input() offen = false;
  @Input({ required: true }) bereichId!: string;
  @Output() readonly offenChange = new EventEmitter<boolean>();

  /** Mit Name und Motiv, in der Reihenfolge der Wahl. */
  get gezeigt(): readonly Thema[] {
    return (
      this.gewaehlt?.map((s) => this.themen.find((t) => t.schluessel === s)).filter((t): t is Thema => !!t) ?? this.themen
    );
  }
}
