import { Component, inject } from '@angular/core';
import { NgFor } from '@angular/common';
import { MatButtonModule } from '@angular/material/button';
import { MatIconModule } from '@angular/material/icon';
import { RouterModule } from '@angular/router';
import { MatDialog } from '@angular/material/dialog';
import { hilfeOeffnen } from '../help-dialog/help-dialog.component';
import { feedbackDialogOeffnen } from '../shared/feedback/feedback-dialog.component';
import { UmfrageService } from '../shared/umfrage/umfrage.service';
import { ORGANISATION, beitrittLink } from '../shared/organisation';
import { KEINE_GENERATIVE_KI, SUCHE_MIT_SPRACHMODELLEN } from '../shared/ki-saetze';
import { MISSION, VISION } from '../shared/leitbild';
import { SiegelComponent } from '../shared/components/siegel/siegel.component';

/**
 * Die Über-Seite: wofür Gut gesagt da ist, für wen, wie Qualität entsteht und wer dahintersteht
 * (docs/VISION.md, #345). Wie man es bedient, steht in der Hilfe (Designrunde 17.11.).
 */
@Component({
  selector: 'app-about',
  standalone: true,
  imports: [
    NgFor,
    SiegelComponent,
    MatButtonModule,
    MatIconModule,
    RouterModule
  ],
  templateUrl: './about.component.html',
  styleUrls: ['./about.component.scss']
})
export class AboutComponent {
  readonly organisation = ORGANISATION;
  /** „Mitglied werden“ am Ende des Community-Abschnitts; ohne Beitrittsadresse `null` und unsichtbar. */
  mitgliedWerdenLink = beitrittLink(ORGANISATION.beitrittUrl);
  readonly keineGenerativeKi = KEINE_GENERATIVE_KI;
  readonly sucheMitSprachmodellen = SUCHE_MIT_SPRACHMODELLEN;
  /** Vision und Mission, wörtlich wie entschieden (14.12.2026). */
  readonly vision = VISION;
  readonly mission = MISSION;
  /** Beispielsiegel unter „Bewerten“: neu, dann Güte 1 bis 10 (#427). */
  readonly beispielGueten: (number | null)[] = [null, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10];

  private readonly umfrage = inject(UmfrageService);
  readonly umfrageLink = this.umfrage.link;

  constructor(private dialog: MatDialog) {}

  umfrageGeklickt(): void {
    this.umfrage.weggeklickt();
  }

  openHelpDialog(): void {
    hilfeOeffnen(this.dialog);
  }

  openFeedbackDialog(): void {
    feedbackDialogOeffnen(this.dialog);
  }
}
