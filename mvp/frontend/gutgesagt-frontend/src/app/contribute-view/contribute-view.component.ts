import { ChangeDetectorRef, Component, DestroyRef, OnInit, inject } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { Router, ActivatedRoute } from '@angular/router';
import { MatIconModule } from '@angular/material/icon';
import { CommonModule } from '@angular/common';
import { typBeschreibung, typLabel } from '../shared/content-type-registry';
import {
  EINWERFEN_TITEL,
  ERSTNUTZER_SATZ,
  FANGKORB_KURZ,
  KETTEN_ICONS,
} from '../shared/fangkorb-texte';
import { FANGKORB_TAB_PARAM, FangkorbTab } from '../fangkorb/fangkorb-filter';
import { FORMULAR_PFAD, FormularTyp, SUCHTEXT_PARAM, aussageParameter, istFormularTyp } from '../shared/formular-adresse';
import { HilfeUmschalterComponent } from '../shared/components/hilfe-umschalter/hilfe-umschalter.component';
import { ImRundgangComponent } from '../rundgang/im-rundgang.component';
import { MEINE_TAB_PARAM } from '../services/navigation.service';
import { UsageTrackingService } from '../services/usage-tracking.service';
import type { MeineTab } from '../meine-beitraege/meine-beitraege.component';

/** Untertitel der Kachel „Meine Beiträge“ im Abschnitt „Deins“ (Rundgang 28.11.). */
export const MEINE_BEITRAEGE_SATZ = 'Was du schon beigetragen hast und wie oft es genutzt wurde';

/**
 * Die Kacheln im Abschnitt „Deins“: je ein Reiter von „Meine Beiträge“ (Sebastian 28.11.).
 * „Meine Aussagen“ nur, solange es den Reiter gibt (Besuch beim App-Start, wie dort).
 */
export interface DeinsKachel {
  tab: Exclude<MeineTab, 'gemerkt' | 'spickzettel'>;
  icon: string;
  titel: string;
  satz: string;
  klasse: string;
}

export const DEINS_KACHELN: ReadonlyArray<DeinsKachel> = [
  { tab: 'beitraege', icon: '📦', titel: 'Meine Antworten', satz: MEINE_BEITRAEGE_SATZ, klasse: 'meine-beitraege-kachel' },
  { tab: 'einwuerfe', icon: KETTEN_ICONS.einwerfen, titel: 'Meine Fundstücke', satz: 'Was du abgelegt hast und was daraus wurde', klasse: 'meine-einwuerfe-kachel' },
  { tab: 'aussagen', icon: '🗨️', titel: 'Meine Aussagen', satz: 'Was andere auf deine Aussagen geantwortet haben', klasse: 'meine-aussagen-kachel' },
];

/**
 * Die Beitragen-Seite: nur Uebersicht, auf Desktop und Handy gleich - erst die Kette in drei
 * Schritten, dann zugeklappt Verfassen, darunter der Abschnitt „Deins“ mit den eigenen Beitraegen (Rundgang
 * 28.11., zuvor Sebastian 20.11.; davor
 * Designrunde 12.11., #620 hatte es umgekehrt). Die Formulare sind eigene Seiten unter
 * /workflow/add-*; hier wird keins eingebettet.
 */
@Component({
  selector: 'app-contribute-view',
  standalone: true,
  imports: [
    CommonModule,
    MatIconModule,
    HilfeUmschalterComponent, ImRundgangComponent,
  ],
  templateUrl: './contribute-view.component.html',
  styleUrls: ['../shared/aufklapp.css', '../shared/erklaerung.css', './contribute-view.component.css']
})
export class ContributeViewComponent implements OnInit {
  /** Erklärung hinter dem Info-Symbol an der Kette; anfangs zu. */
  ketteErklaert = false;
  readonly typLabel = typLabel;
  readonly typBeschreibung = typBeschreibung;
  readonly fangkorbKurz = FANGKORB_KURZ;
  readonly kettenIcons = KETTEN_ICONS;
  readonly einwerfenTitel = EINWERFEN_TITEL;
  /** Die Route verlangt eine Anmeldung, der Satz braucht deshalb keine eigene Pruefung. */
  readonly erstnutzerSatz = ERSTNUTZER_SATZ;
  private destroyRef = inject(DestroyRef);
  private cdr = inject(ChangeDetectorRef);
  private usageTracking = inject(UsageTrackingService);
  /** Den Reiter „Meine Aussagen“ gibt es (wie in meine-beitraege.component). */
  private aussagenAn = false;

  /** Die Kacheln in „Deins“; „Meine Aussagen“ nur mit Reiter. */
  get deinsKacheln(): ReadonlyArray<DeinsKachel> {
    return DEINS_KACHELN.filter((kachel) => kachel.tab !== 'aussagen' || this.aussagenAn);
  }

  constructor(
    private router: Router,
    private route: ActivatedRoute,
  ) {}

  /**
   * Alte Adressen: ``?form=<typ>`` (Formular am Handy) und ``?panel=<typ>``
   * (Akkordeon am Desktop, Ziel der Suche) fuehren jetzt direkt ins Formular.
   * replaceUrl, damit das Zurueck nicht wieder hier landet und weiterleitet.
   */
  ngOnInit(): void {
    // Kein eigener Abruf: der Besuch beim App-Start sagt, ob es „Meine Aussagen“ gibt.
    this.usageTracking.besuchStand$.pipe(takeUntilDestroyed(this.destroyRef)).subscribe((stand) => {
      this.aussagenAn = typeof stand?.antworten_auf_eigene_aussagen === 'number';
      this.cdr.markForCheck();
    });
    // Reaktiv: auch ein spaeterer Aufruf von /contribute?form=... auf der schon
    // offenen Seite wird weitergeleitet, nicht nur der erste.
    this.route.queryParamMap
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe((params) => {
        const typ = [params.get('form'), params.get('panel')].find(istFormularTyp);
        if (typ) {
          this.router.navigate([FORMULAR_PFAD[typ]], {
            queryParams: aussageParameter(null, params.get(SUCHTEXT_PARAM)),
            replaceUrl: true,
          });
        }
      });
  }

  /**
   * Der Fangkorb ist kein vierter Beitragstyp, sondern der Weg daran vorbei:
   * er fuehrt aus dieser Auswahl heraus statt in ein weiteres Formular.
   */
  navigateToEinwerfen(): void {
    this.router.navigate(['/einwerfen']);
  }

  /**
   * Destillieren und Ausformulieren: der Fangkorb, gleich in der Arbeitsliste des Schritts.
   * Der Fangkorb liest den Tab aus der Adresse und nimmt ihn danach wieder heraus.
   */
  fangkorbOeffnen(tab: FangkorbTab): void {
    this.router.navigate(['/fangkorb'], { queryParams: { [FANGKORB_TAB_PARAM]: tab } });
  }

  /**
   * Kein Kettenschritt: die eigene Sammlung - frueher das Ordner-Icon in der Kopfzeile. Die
   * anderen Reiter ueber ?tab= (MEINE_TAB_PARAM); „Meine Beiträge“ liest ihn, er bleibt fuer den Seitentitel stehen.
   */
  meineOeffnen(tab: DeinsKachel['tab']): void {
    if (tab === 'beitraege') {
      this.router.navigate(['/contributions']);
    } else {
      this.router.navigate(['/contributions'], { queryParams: { [MEINE_TAB_PARAM]: tab } });
    }
  }

  formularOeffnen(typ: FormularTyp): void {
    this.router.navigate([FORMULAR_PFAD[typ]]);
  }
}
