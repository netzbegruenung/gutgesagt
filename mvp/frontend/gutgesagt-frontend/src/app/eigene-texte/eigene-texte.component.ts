import { ChangeDetectionStrategy, Component, ElementRef, OnInit, computed, inject, signal, viewChild } from '@angular/core';
import { MatButtonModule } from '@angular/material/button';
import { MatCheckboxModule } from '@angular/material/checkbox';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { AuthService } from '../auth/auth.service';
import { Art9EinwilligungService } from '../services/art9-einwilligung.service';
import { KontoLoeschenService } from '../einwilligung/konto-loeschen.service';
import { Anlass, EigeneTexteService, EigenerText, TextSchluessel } from './eigene-texte.service';
import { ABSCHNITTE, EIGENE_TEXTE, LOESCH_FASSUNG, anzahlTexte, schluessel, typName } from './eigene-texte.texte';
import { EigenerTextComponent } from './eigener-text.component';

/** So viele Texte je Abschnitt stehen zuerst da; der Rest mit einem Klick. */
export const ERSTE_TEXTE = 20;

type Schritt = 'laedt' | 'ladefehler' | 'auswahl' | 'zusammenfassung' | 'sendet' | 'antrag_fehlt' | 'fertig';

/**
 * „Was soll ganz weg?“: vor dem Ende des Widerrufs oder vor dem Löschantrag alle eigenen Texte
 * ansehen, einzelne ganz löschen und dem Rest ausdrücklich zustimmen (docs/LOESCHKONZEPT.md
 * „Selbstbedienung“). Nichts ist vorausgewählt. Wer abbricht oder überspringt, dessen Texte
 * sieht das Team von Hand durch.
 */
@Component({
  selector: 'app-eigene-texte',
  standalone: true,
  imports: [MatButtonModule, MatCheckboxModule, RouterLink, EigenerTextComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './eigene-texte.component.html',
  styleUrl: './eigene-texte.component.scss',
})
export class EigeneTexteComponent implements OnInit {
  private readonly dienst = inject(EigeneTexteService);
  private readonly konto = inject(KontoLoeschenService);
  private readonly auth = inject(AuthService);
  private readonly einwilligung = inject(Art9EinwilligungService);
  private readonly router = inject(Router);
  private readonly route = inject(ActivatedRoute);
  private readonly ueberschrift = viewChild<ElementRef<HTMLElement>>('ueberschrift');

  readonly texte = EIGENE_TEXTE;
  readonly anzahlTexte = anzahlTexte;
  readonly schluessel = schluessel;
  readonly typName = typName;

  anlass: Anlass = 'widerruf';
  private stand = '';

  readonly schritt = signal<Schritt>('laedt');
  readonly eintraege = signal<EigenerText[]>([]);
  readonly gewaehlt = signal<ReadonlySet<string>>(new Set());
  private readonly ganz = signal<ReadonlySet<number>>(new Set());
  readonly zugestimmt = signal(false);
  /** Meldung nach einem Fehlschlag; wird vorgelesen. */
  readonly meldung = signal('');
  readonly geloescht = signal(0);

  readonly abschnitte = computed(() =>
    ABSCHNITTE.map((a, nr) => {
      const alle = this.eintraege().filter((e) => a.arten.includes(e.art));
      const zeigeAlle = this.ganz().has(nr) || alle.length <= ERSTE_TEXTE;
      return {
        nr,
        titel: a.titel,
        waehlbar: alle.some((e) => e.waehlbar),
        anzahl: alle.length,
        sichtbar: zeigeAlle ? alle : alle.slice(0, ERSTE_TEXTE),
        verdeckt: zeigeAlle ? 0 : alle.length - ERSTE_TEXTE,
        alleGewaehlt: alle.length > 0 && alle.every((e) => this.gewaehlt().has(schluessel(e))),
        einigeGewaehlt: alle.some((e) => this.gewaehlt().has(schluessel(e))),
      };
    }).filter((a) => a.anzahl > 0)
  );

  private readonly waehlbare = computed(() => this.eintraege().filter((e) => e.waehlbar));
  readonly zuLoeschen = computed(() => this.waehlbare().filter((e) => this.gewaehlt().has(schluessel(e))));
  readonly bleiben = computed(() => this.waehlbare().length - this.zuLoeschen().length);
  readonly inJedemFall = computed(() => this.eintraege().length - this.waehlbare().length);
  /** Texte, die noch nie angezeigt wurden: ohne sie keine Zustimmung zum Rest. */
  readonly verdeckt = computed(() => this.abschnitte().reduce((n, a) => n + (a.waehlbar ? a.verdeckt : 0), 0));
  readonly darfBestaetigen = computed(() => this.bleiben() === 0 || (this.zugestimmt() && this.verdeckt() === 0));

  ngOnInit(): void {
    this.anlass = this.route.snapshot.queryParamMap.get('anlass') === 'konto' ? 'konto' : 'widerruf';
    this.starten();
  }

  /**
   * Ohne Kontoweg nur nach einem Widerruf: Die Seite verspricht am Ende „innerhalb von sieben
   * Tagen“, und bei geltender Einwilligung gäbe es dafür keinen Auftrag.
   */
  starten(): void {
    if (this.anlass === 'konto') {
      this.laden();
      return;
    }
    this.schritt.set('laedt');
    this.einwilligung.stand().subscribe({
      next: (stand) => {
        if (!stand.eingewilligt && stand.widerrufen_am) {
          this.laden();
        } else {
          this.router.navigateByUrl('/einwilligung', { replaceUrl: true });
        }
      },
      error: () => this.wechseln('ladefehler'),
    });
  }

  laden(): void {
    this.schritt.set('laedt');
    this.dienst.liste().subscribe({
      next: (antwort) => {
        this.stand = antwort.stand;
        this.eintraege.set(antwort.eintraege);
        // Eine frühere Auswahl bleibt, soweit es die Texte noch gibt; die Zustimmung nie
        const da = new Set(antwort.eintraege.filter((e) => e.waehlbar).map(schluessel));
        this.gewaehlt.set(new Set([...this.gewaehlt()].filter((s) => da.has(s))));
        this.zugestimmt.set(false);
        this.wechseln('auswahl');
      },
      error: () => this.wechseln('ladefehler'),
    });
  }

  waehlen(text: EigenerText, an: boolean): void {
    this.setzen([text], an);
  }

  abschnittWaehlen(nr: number, an: boolean): void {
    const arten = ABSCHNITTE[nr].arten;
    this.setzen(this.waehlbare().filter((e) => arten.includes(e.art)), an);
  }

  alleZeigen(nr: number): void {
    this.ganz.update((alt) => new Set([...alt, nr]));
  }

  alleAbschnitteZeigen(): void {
    this.ganz.set(new Set(ABSCHNITTE.map((_, nr) => nr)));
    this.wechseln('auswahl');
  }

  alleGanzLoeschen(): void {
    this.setzen(this.waehlbare(), true);
    this.zusammenfassen();
  }

  zusammenfassen(): void {
    this.meldung.set('');
    this.zugestimmt.set(false);
    this.wechseln('zusammenfassung');
  }

  zurueck(): void {
    this.wechseln('auswahl');
  }

  bestaetigen(): void {
    if (this.schritt() !== 'zusammenfassung' || !this.darfBestaetigen()) return;
    this.wechseln('sendet');
    const auswahl: TextSchluessel[] = this.zuLoeschen().map(({ art, id }) => ({ art, id }));
    this.dienst
      .loeschen({
        anlass: this.anlass,
        stand: this.stand,
        fassung: LOESCH_FASSUNG,
        auswahl,
        rest_bestaetigt: this.bleiben() > 0 && this.zugestimmt(),
      })
      .subscribe({
        next: (antwort) => {
          this.geloescht.update((n) => n + antwort.geloescht);
          if (antwort.fehlgeschlagen.length > 0) {
            this.meldung.set(
              `${anzahlTexte(antwort.fehlgeschlagen.length)} ${antwort.fehlgeschlagen.length === 1 ? 'ließ' : 'ließen'} sich nicht löschen. Die Auswahl steht noch da, ` +
                'versuch es noch einmal.'
            );
            this.laden();
          } else if (this.anlass === 'konto') {
            this.beantragen(false);
          } else {
            this.wechseln('fertig');
          }
        },
        error: (fehler) => {
          if (fehler?.status === 409 && fehler?.error?.detail === 'eigene_inhalte_stand_geaendert') {
            this.meldung.set('Deine Texte haben sich inzwischen geändert. Bitte sieh sie noch einmal an.');
            this.laden();
          } else {
            // Nicht wissen, was schon weg ist: neu laden, die Auswahl bleibt
            this.meldung.set('Das hat nicht geklappt. Bitte versuch es noch einmal.');
            this.laden();
          }
        },
      });
  }

  /** Schritt überspringen: Beim Konto gilt der Löschantrag, das Team sieht die Texte durch. */
  ueberspringen(): void {
    if (this.anlass === 'konto') {
      this.beantragen(true);
    } else {
      this.router.navigateByUrl('/einwilligung');
    }
  }

  beantragen(ohneAuswahl: boolean): void {
    this.wechseln('sendet');
    this.konto.beantragen(ohneAuswahl).subscribe({
      // Abmelden: Die Sitzung endet hier, wie bisher nach dem Löschantrag
      next: () => this.auth.logout(),
      error: () => {
        this.meldung.set('Dein Konto ist noch nicht zur Löschung angemeldet. Bitte versuch es noch einmal.');
        this.wechseln('antrag_fehlt');
      },
    });
  }

  private setzen(texte: EigenerText[], an: boolean): void {
    this.gewaehlt.update((alt) => {
      const neu = new Set(alt);
      for (const t of texte) {
        if (an) neu.add(schluessel(t));
        else neu.delete(schluessel(t));
      }
      return neu;
    });
    this.zugestimmt.set(false);
  }

  /** Neuer Schritt: Fokus auf die Überschrift, damit Tastatur und Screenreader folgen. */
  private wechseln(schritt: Schritt): void {
    this.schritt.set(schritt);
    if (schritt !== 'sendet') {
      setTimeout(() => this.ueberschrift()?.nativeElement.focus());
    }
  }
}
