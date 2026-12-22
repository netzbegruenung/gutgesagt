import {
  AfterViewInit,
  Component,
  DestroyRef,
  ElementRef,
  HostBinding,
  HostListener,
  Input,
  OnInit,
  computed,
  inject,
  signal,
} from '@angular/core';
import { AsyncPipe, NgTemplateOutlet } from '@angular/common';
import { NavigationEnd, Router } from '@angular/router';
import { takeUntilDestroyed, toSignal } from '@angular/core/rxjs-interop';
import { MatMenuModule } from '@angular/material/menu';
import { filter } from 'rxjs/operators';

import { AuthService } from '../../../auth/auth.service';
import { NavigationService } from '../../../services/navigation.service';
import { ROUTES } from '../../constants/app.constants';
import { KontoMenueComponent } from '../konto-menue/konto-menue.component';
import { ProfilbildService } from '../../../services/profilbild.service';
import { vornameAus } from '../../../auth/konto-angaben';
import { FangkorbNeuService, fangkorbZusatz } from './fangkorb-neu.service';
import { AntwortenNeuService } from './antworten-neu.service';
import { FortschrittStandService } from '../../../fortschritt/fortschritt-navigation';
import { BuehneService } from '../../buehne/buehne.service';
import { NavHinweiseService, ZEICHEN_RANG } from './nav-hinweise.service';

/**
 * Kopf: Textmenü im Kopf am Desktop (v1.9.1). Leiste: feste untere Leiste am Handy und Tablet, mit
 * „Ablegen“ als fünftem Platz in der Mitte. Start: die drei Perlen als runde Ziele unter der
 * Begrüßung der Startseite am Desktop.
 */
export type NavModus = 'kopf' | 'leiste' | 'start';

export type ZielId = 'finden' | 'mitschreiben' | 'ablegen' | 'ueben';

export interface NavZiel {
  id: ZielId;
  /** Beschriftung unter der Perle (Handy) bzw. neben ihr (Desktop). */
  text: string;
  /** Eigene Zeichnung in der Perle (public/perlen), ragt leicht über die Scheibe. */
  bild: string;
  pfad: string;
  /** Weitere Seiten, auf denen das Ziel als aktiv gilt. */
  auch?: string[];
}

/**
 * Die Ziele der Hauptnavigation seit v1.9.0 (Entwurf 20.12.2026), für alle von Anfang an, Desktop
 * und Handy in derselben Reihenfolge (WCAG 3.2.3): Finden · Üben · Mitschreiben; das Profilbild
 * (anonym „Anmelden“) folgt als vierte Perle. Mitschreiben und Üben führen auf ihre Adresse; die
 * Landelogik „nächster offener Schritt“ liegt bei der Seite dahinter.
 *
 * „Mehr“ und der Knopf „+“ gibt es nicht mehr: Einwerfen, Stapel und eigene Antworten sind die
 * Schritte von Mitschreiben, Hilfe und Co. stehen im Profilmenü.
 */
export const NAV_ZIELE: readonly NavZiel[] = [
  { id: 'finden', text: 'Finden', bild: 'perlen/finden.svg', pfad: ROUTES.SEARCH, auch: [ROUTES.RESULT, ROUTES.BEITRAG, ROUTES.AUSSAGE] },
  {
    id: 'ueben',
    text: 'Üben',
    bild: 'perlen/ueben.svg',
    pfad: ROUTES.UEBEN,
    auch: [ROUTES.HAEPPCHEN, ROUTES.KONTER_PROBE, ROUTES.GARTEN],
  },
  {
    id: 'mitschreiben',
    text: 'Mitschreiben',
    bild: 'perlen/mitschreiben.svg',
    pfad: ROUTES.MITSCHREIBEN,
    auch: [
      ROUTES.RAW_INPUT_LIST,
      ROUTES.RAW_INPUT,
      ROUTES.DESTILLIEREN,
      ROUTES.MEINE_BEITRAEGE,
      ROUTES.HIER_FEHLT_EINE_ANTWORT,
      ROUTES.SORTIERRUNDE,
      ROUTES.CONTRIBUTE,
      '/workflow',
    ],
  },
];

/**
 * „Ablegen“ (Fundstück einwerfen) hat nur in der unteren Leiste einen eigenen Platz: in der Mitte, flach.
 * Am Desktop steht es neben der Schrittanzeige von Mitschreiben (RichtungKopfComponent).
 */
export const ABLEGEN_ZIEL: NavZiel = { id: 'ablegen', text: 'Ablegen', bild: 'perlen/ablegen.svg', pfad: ROUTES.RAW_INPUT };

/** Ziele, die ohne Konto gesperrt sind: Sie führen zur Vorschau der Seite und tragen ein kleines Schloss. */
const OHNE_KONTO_GESPERRT: readonly ZielId[] = ['mitschreiben', 'ablegen'];

/** Seiten, die zum Profilbild-Menü gehören: Steht man auf einer, ist die Profil-Perle hervorgehoben. */
const PROFIL_SEITEN = [ROUTES.FORTSCHRITT, '/admin', '/einwilligung'];

/** Felder, für die das Handy die Bildschirmtastatur öffnet. */
const KEINE_TASTATUR = new Set(['button', 'checkbox', 'color', 'file', 'image', 'radio', 'range', 'reset', 'submit']);

export function oeffnetTastatur(ziel: EventTarget | null): boolean {
  if (!(ziel instanceof HTMLElement)) {
    return false;
  }
  if (ziel instanceof HTMLTextAreaElement || ziel.isContentEditable) {
    return true;
  }
  return ziel instanceof HTMLInputElement && !KEINE_TASTATUR.has(ziel.type);
}

/**
 * Die Bildschirmtastatur ist offen: Der sichtbare Ausschnitt (visualViewport) ist deutlich
 * niedriger als das Fenster, wie bei der Formular-Leiste (#616). Gezoomt zählt die
 * Höhe mal Zoom, damit Zoomen allein nicht als Tastatur gilt.
 */
export function tastaturSichtbar(): boolean {
  const ausschnitt = window.visualViewport;
  return !!ausschnitt && window.innerHeight - ausschnitt.height * ausschnitt.scale > 120;
}

/** Pfad ohne Query und Fragment. */
function ohneQuery(url: string): string {
  return url.split(/[?#]/)[0];
}

function liegtUnter(pfad: string, ziel: string): boolean {
  return pfad === ziel || pfad.startsWith(ziel + '/');
}

/**
 * Die Hauptnavigation (v1.9.0, Sebastian 20.12.2026): Am Handy und Tablet eine feste untere Leiste
 * aus vier Perlen (Emoji-Kreise: aktiv in Tanne gefüllt, sonst gestrichelt), am Desktop dieselben
 * Perlen im Kopf. Die vierte ist das Profilbild mit dem einen Menü, anonym „Anmelden“.
 *
 * Die Ziele navigieren über den NavigationService, damit eine offene Destillier-Ansicht
 * ihren Satz vorher speichert; als echte Links mit href gehen Strg-Klick und Mittelklick
 * weiter in einen neuen Tab.
 */
@Component({
  selector: 'app-hauptnavigation',
  standalone: true,
  imports: [AsyncPipe, NgTemplateOutlet, MatMenuModule, KontoMenueComponent],
  templateUrl: './hauptnavigation.component.html',
  styleUrls: ['./hauptnavigation.component.css'],
})
export class HauptnavigationComponent implements OnInit, AfterViewInit {
  @Input() modus: NavModus = 'kopf';
  /** Auf /login* und /einladung* fehlt „Anmelden“ (die App entscheidet, siehe ohneAnmeldeKnopf). */
  @Input() aufAnmeldeseite = false;

  @HostBinding('class')
  get hostKlasse(): string {
    return `hauptnavigation hauptnavigation--${this.modus}` + (this.tastaturOffen() ? ' versteckt' : '');
  }

  private readonly router = inject(Router);
  private readonly navigation = inject(NavigationService);
  private readonly host = inject(ElementRef<HTMLElement>);
  private readonly destroyRef = inject(DestroyRef);
  private readonly profilbild = inject(ProfilbildService);
  protected readonly profilbildUrl = this.profilbild.bild;
  /** Das Profilmenü ist offen: die Profil-Perle gilt als gewählt (wie im Entwurf). */
  protected readonly menueOffen = signal(false);
  protected readonly fangkorbNeu$ = inject(FangkorbNeuService).anzahl$;
  /**
   * Punkt an „Meine“: neue Antworten auf eigene Aussagen (#760, Schalter antworten_hinweis),
   * Echo und Danke (Schalter wirkungs_echo); der Wert ist der Zusatz zum zugänglichen Namen.
   */
  protected readonly meineZusatz$ = inject(AntwortenNeuService).zusatz$;
  /**
   * Stand für „Fortschritt“. Keine Punktzahl am Eintrag (Sebastian 01.12.: „sieht aus wie 34
   * Notifications“); die Punkte stehen im Kopf der Seite und im Deckel von „Meine Beiträge“.
   */
  private readonly fortschritt = inject(FortschrittStandService);
  /** Punkt an „Fortschritt“: ein erreichter Meilenstein, der noch nicht angezeigt wurde. */
  protected readonly neuerMeilenstein$ = this.fortschritt.neuerMeilenstein$;
  /**
   * Die Zeichen an der Navigation (Zähler, Punkte, Puls) sind auf der Bühne leise: höchstens eines zugleich
   * (ZEICHEN_RANG), zu sehen nur, solange sonst niemand spricht und kein Kernweg offen ist (Treffer,
   * Beitrag, Varianten). Der zugängliche Name nennt sie weiter, er ruft nicht.
   */
  private readonly buehne = inject(BuehneService);
  protected readonly fangkorbNeu = toSignal(this.fangkorbNeu$, { initialValue: 0 });
  private readonly meineZusatz = toSignal(this.meineZusatz$, { initialValue: null });
  private readonly meilensteinNeu = toSignal(this.neuerMeilenstein$, { initialValue: false });
  protected readonly zaehlerZeigen = this.buehne.leisesZeichen('zaehler', ZEICHEN_RANG.zaehler, () => !!this.fangkorbNeu());
  protected readonly meinePunktZeigen = this.buehne.leisesZeichen('antworten-punkt', ZEICHEN_RANG.antworten, () => !!this.meineZusatz());
  protected readonly meilensteinPunktZeigen = this.buehne.leisesZeichen('meilenstein-punkt', ZEICHEN_RANG.meilenstein, () => !!this.meilensteinNeu());
  private readonly hinweise = inject(NavHinweiseService);
  /** Perle „Mitschreiben“ pulst (dreimal) und ruhiger Punkt an „Üben“: leise Zeichen, nie zugleich mit einem anderen. */
  protected readonly perlePulst = computed(() => this.hinweise.perlePulstJetzt() || this.hinweise.fundAbgelegt());
  protected readonly uebenPunkt = this.hinweise.uebenPunktJetzt;
  private readonly auth = inject(AuthService);
  protected readonly person = toSignal(this.auth.userInfo$, { initialValue: null });

  /** Kopf und Start: Finden · Üben · Mitschreiben; die Leiste hat dazu „Ablegen“ in der Mitte. */
  protected get ziele(): readonly NavZiel[] {
    return this.modus === 'leiste' ? [NAV_ZIELE[0], NAV_ZIELE[1], ABLEGEN_ZIEL, NAV_ZIELE[2]] : NAV_ZIELE;
  }
  protected readonly fangkorbZusatz = fangkorbZusatz;

  /** Pfad der aktuellen Seite, für aria-current und die Hervorhebung. */
  protected readonly pfad = signal(ohneQuery(this.router.url ?? ''));
  /** Am Handy: Ein Textfeld hat den Fokus, die Tastatur ist offen; die Leiste weicht. */
  protected readonly tastaturOffen = signal(false);
  private fokusImFeld = false;

  ngOnInit(): void {
    // Punkt an „Fortschritt“ (neuer Meilenstein): einmal nach dem Anmelden, danach beim Seitenwechsel (gedrosselt)
    this.auth.userInfo$.pipe(takeUntilDestroyed(this.destroyRef)).subscribe((info) => {
      if (info?.isAuthenticated) {
        this.fortschritt.aktualisieren();
      }
    });
    this.router.events
      .pipe(
        filter((e): e is NavigationEnd => e instanceof NavigationEnd),
        takeUntilDestroyed(this.destroyRef),
      )
      .subscribe((e) => {
        this.pfad.set(ohneQuery(e.urlAfterRedirects));
        if (this.angemeldet) {
          this.fortschritt.aktualisieren();
        }
      });
  }

  ngAfterViewInit(): void {
    if (this.modus === 'leiste') {
      this.hoeheMelden();
    }
  }

  get angemeldet(): boolean {
    return !!this.person()?.isAuthenticated;
  }

  get vorname(): string | null {
    return vornameAus(this.person());
  }

  aktiv(ziel: NavZiel): boolean {
    const pfad = this.pfad();
    // In der Leiste hat Ablegen einen eigenen Platz: Dort gilt /einwerfen nicht zugleich als Mitschreiben
    const auch = (ziel.auch ?? []).filter((p) => !(this.modus === 'leiste' && ziel.id === 'mitschreiben' && p === ROUTES.RAW_INPUT));
    return [ziel.pfad, ...auch].some((p) => liegtUnter(pfad, p));
  }

  /** Braucht ein Konto: Nur das trägt ein Schloss. */
  gesperrt(ziel: NavZiel): boolean {
    return !this.angemeldet && OHNE_KONTO_GESPERRT.includes(ziel.id);
  }

  /** Auf /login*: In der Leiste steht „Anmelden“ als aktiver Platz, sonst bliebe er leer (Maintainer 22.12.2026). */
  get anmeldenAktiv(): boolean {
    return liegtUnter(this.pfad(), ROUTES.LOGIN);
  }

  get profilAktiv(): boolean {
    const pfad = this.pfad();
    return PROFIL_SEITEN.some((p) => liegtUnter(pfad, p));
  }

  /** Normaler Klick: über den NavigationService; mit Strg, Umschalt oder Mittelklick wie ein Link. */
  gehe(event: MouseEvent, pfad: string): void {
    if (event.button !== 0 || event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) {
      return;
    }
    event.preventDefault();
    if (pfad === ROUTES.MITSCHREIBEN) {
      this.hinweise.perleAngetippt();
    }
    // Die aktive Perle noch einmal: Der Router ignoriert dieselbe Adresse, also nach oben scrollen (R10)
    if (ohneQuery(this.router.url ?? '') === pfad) {
      this.nachOben();
      return;
    }
    if (pfad === ROUTES.SEARCH) {
      void this.navigation.navigateHome();
    } else {
      void this.navigation.navigiereZu(pfad);
    }
  }

  /** Seite nach oben; mit prefers-reduced-motion ohne sanftes Scrollen. */
  private nachOben(): void {
    const fenster = this.host.nativeElement.ownerDocument.defaultView;
    const reduziert = !!fenster?.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    fenster?.scrollTo({ top: 0, behavior: reduziert ? 'instant' : 'smooth' });
  }

  /** Anonym: zur Anmeldung, danach zurück auf diese Seite. */
  anmelden(): void {
    if (this.anmeldenAktiv) {
      this.nachOben();
      return;
    }
    const aktuell = this.router.url;
    void this.router.navigate([ROUTES.LOGIN], { queryParams: { returnUrl: aktuell } });
  }

  /**
   * Die Leiste weicht nur, wenn ein Textfeld den Fokus hat und die Tastatur wirklich offen
   * ist: Am Tablet mit Tastatur, bei Fokus per Code ohne Tastatur oder nach dem Schließen
   * der Tastatur mit „Zurück“ (Feld bleibt fokussiert) bleibt sie stehen.
   */
  @HostListener('document:focusin', ['$event'])
  fokusRein(event: FocusEvent): void {
    this.fokusImFeld = oeffnetTastatur(event.target);
    this.tastaturPruefen();
  }

  @HostListener('document:focusout')
  fokusRaus(): void {
    this.fokusImFeld = false;
    this.tastaturPruefen();
  }

  tastaturPruefen(): void {
    if (this.modus !== 'leiste') {
      return;
    }
    this.tastaturOffen.set(this.fokusImFeld && tastaturSichtbar());
    this.sichtbarMelden();
  }

  /** Was die Leiste unten gerade belegt (0, solange sie der Tastatur weicht), für Formular-Leiste und FAB. */
  private sichtbarMelden(): void {
    const hoehe = this.tastaturOffen() ? 0 : this.host.nativeElement.offsetHeight;
    document.documentElement.style.setProperty('--unterleiste-sichtbar', `${hoehe}px`);
  }

  /**
   * Die Namen unter den Perlen brechen nie um (12 px, unter 340 px 11 px). Passt einer bei sehr
   * großer Schrift (200 %) trotzdem nicht in seine Spalte, darf er umbrechen: Lieber zwei Zeilen als
   * ein abgeschnittener Name. Gemessen wird am Zustand „ohne Umbruch“, dann entscheidet die Klasse `eng`.
   */
  private beschriftungPruefen(): void {
    const leiste = (this.host.nativeElement as HTMLElement).querySelector<HTMLElement>('.ziele');
    if (!leiste) {
      return;
    }
    leiste.classList.remove('eng');
    const passt = Array.from(leiste.querySelectorAll<HTMLElement>('.ziel')).every((z) => {
      const text = z.querySelector<HTMLElement>('.ziel-text');
      return !text || text.scrollWidth <= text.clientWidth + 1;
    });
    if (!passt) {
      leiste.classList.add('eng');
    }
  }

  /**
   * Die Höhe der Leiste (mit Safe Area und bei großer Schrift) als --unterleiste-hoehe am
   * Dokument: Danach richten sich der Platz unter dem Inhalt und scroll-padding-bottom,
   * damit die Leiste weder Inhalt noch Fokus verdeckt (WCAG 2.4.11).
   */
  private hoeheMelden(): void {
    const wurzel = document.documentElement;
    const setzen = () => {
      this.beschriftungPruefen();
      wurzel.style.setProperty('--unterleiste-hoehe', `${this.host.nativeElement.offsetHeight}px`);
      this.sichtbarMelden();
    };
    setzen();
    const ausschnitt = window.visualViewport;
    const beiGroesse = () => this.tastaturPruefen();
    ausschnitt?.addEventListener('resize', beiGroesse);
    const beobachter = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(setzen);
    beobachter?.observe(this.host.nativeElement);
    this.destroyRef.onDestroy(() => {
      beobachter?.disconnect();
      ausschnitt?.removeEventListener('resize', beiGroesse);
      wurzel.style.removeProperty('--unterleiste-hoehe');
      wurzel.style.removeProperty('--unterleiste-sichtbar');
    });
  }
}
