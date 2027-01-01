import { AfterViewInit, ChangeDetectorRef, Component, ElementRef, Input, ChangeDetectionStrategy, NgZone, OnDestroy, OnInit, TemplateRef, ViewChild } from '@angular/core';
import { HOT_TAKES } from '../shared/startbeispiel';
import { NavigationService } from '../services/navigation.service';
import { LoggingService } from '../services/logging.service';
import { SearchService } from '../services/search.service';
import { Router, RouterLink } from '@angular/router';
import { BreakpointObserver } from '@angular/cdk/layout';
import { TextFieldModule } from '@angular/cdk/text-field';
import { SHARED_IMPORTS } from '../shared/shared-imports';
import { Subject } from 'rxjs';
import { takeUntil } from 'rxjs/operators';

/**
 * Was ins Suchfeld gehoert, als Beschriftung des Feldes (#644): der fremde Text, auf den man
 * antworten will. "Text oder Post einfügen" lasen Testerinnen als "mein Post?" (Ersteindruck-Test 14.11.).
 */
export const SUCHFELD_NAME = 'Worauf willst du antworten? Text einfügen';
/** Kurz fuer das kompakte Feld ueber den Treffern: Daneben steht der Such-Knopf (#644). */
export const SUCHFELD_NAME_KOMPAKT = 'Worauf antworten? Text einfügen';
/** Der eine Knopf unter dem Feld auf dem Start, wie der Bereich (Maintainer 10.12.2026). */
export const SUCHKNOPF_START = 'Antwort finden';
/** Der Knopf neben dem kompakten Feld über den Treffern. */
export const SUCHKNOPF_KOMPAKT = 'Suchen';
/**
 * Unter dem Feld (Designwichtel Nr. 5, Basisfunktion seit dem Schalter-Umbau 27.11.): eine
 * Zeile, dahinter der Link „Datenschutz“ auf den Abschnitt der Datenschutzerklärung mit den
 * Einzelheiten (Persona-Test Gerd). Wortlaut nach der vorläufigen juristischen Einschätzung vom
 * 26.11.2026: „Ohne Namen gespeichert“ nur, wenn Suchen auch bei Angemeldeten nicht an der
 * Kennung hängen. Das tun sie: Die Aussage zur Suche trägt zwar den Systemautor, das
 * Suchereignis aber bis zum Tagesende ein Tagespseudonym, das bei Angemeldeten aus Kennung und
 * Datum mit dem festen Server-Schlüssel berechnet wird (services/search_tracking_service.py,
 * _derive_actor_hash). Deshalb der neutrale
 * Verweis. Nie „anonym“, kein „nur“: Proxy-Logs halten Suchtexte mit IP befristet (siehe
 * Löschkonzept).
 */
export const HINWEISZEILE_KURZ = 'Wie wir Suchen speichern';
/**
 * Dass Suchtexte nach der Vormoderation (#664) sichtbar werden können, steht auf dem Start:
 * aufklappbar hinter dem Info-Knopf HINWEIS_MEHR_KNOPF, und Screenreader lesen ihn mit dem Feld
 * immer vor (aria-describedby auf die zugeklappte Zeile). Über den Treffern fehlt er wie seit E5
 * (Freigabe 14.11.2026: mobil schob der volle Hinweis die erste Antwort aus dem Bildschirm).
 */
export const HINWEISZEILE_MEHR = 'Nach Prüfung können Suchtexte öffentlich werden.';
/** Name des Info-Knopfs, eigenständig verständlich auch in der Liste der Bedienelemente. */
export const HINWEIS_MEHR_KNOPF = 'Was mit Suchtexten passiert';
/** Sprungmarke des Abschnitts „Deine Suchanfragen“ in der Datenschutzerklärung. */
export const SUCHANFRAGEN_ABSCHNITT = 'suchanfragen';
/** Ab hier abwärts wird das Feld mehrzeilig (Designrunde 18.11.). */
export const SCHMAL = '(max-width: 599px)';
/** Zaehler fuer eindeutige Kennungen des Hinweises, falls mehrere Suchfelder zugleich da sind. */
let naechsterHinweis = 0;

@Component({
  selector: 'app-search',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [...SHARED_IMPORTS, RouterLink, TextFieldModule],
  templateUrl: './search.component.html',
  styleUrls: ['./search.component.css'],
})
export class SearchComponent implements OnInit, AfterViewInit, OnDestroy {
  @Input() searchQuery: string = '';
  @Input() compactMode: boolean = false; // Enable compact mode on result view
  /**
   * Fokus beim Laden ins Feld. Nur der Start setzt es, und nur am Desktop: Mobil
   * sprang sonst gleich die Tastatur auf (#644).
   */
  @Input() autofokus = false;
  /** Ziel des Skip-Links „Zur Suche“ im Kopf; nur das Feld auf dem Start traegt es (leer: eigene Kennung von Material). */
  @Input() feldId = '';
  /**
   * Am Handy stellt die Ergebnisseite die Datenschutz-Zeile neben „Beste Antwort“ (hinweisVorlage): Dann
   * steht sie hier nicht noch einmal. Sie bleibt dieselbe Zeile, auch fuer aria-describedby am Feld.
   */
  @Input() hinweisWoanders = false;
  /** Id eines Texts außerhalb, der das Feld zusätzlich beschreibt (Begrüßung der Startseite). */
  @Input() beschreibungId = '';
  /**
   * Am Handy die kurze Beschriftung auch ohne compactMode. Nur die einfache Startseite setzt es
   * (start-einfach): Die lange lief dort bei 360 px rechts aus dem Feld (16.12.2026). In der Tuer
   * „Antwort finden“ der bisherigen Startseite passt die lange und bleibt (Review #1084).
   */
  @Input() kurzAmHandy = false;
  @ViewChild('hinweis', { static: true }) readonly hinweisVorlage?: TemplateRef<unknown>;
  private feld?: ElementRef<HTMLInputElement | HTMLTextAreaElement>;
  /** Beim Wechsel der Breite (Handy drehen) war das Feld fokussiert: das neue Feld übernimmt den Fokus. */
  private fokusZurueck = false;
  @ViewChild('feld') private set feldRef(ref: ElementRef<HTMLInputElement | HTMLTextAreaElement> | undefined) {
    this.feld = ref;
    if (ref && this.fokusZurueck) {
      this.fokusZurueck = false;
      const el = ref.nativeElement;
      el.focus({ preventScroll: true });
      // ngModel schreibt den Wert erst nach einem Mikrotask ins neue Feld; danach ans Ende
      Promise.resolve().then(() => el.setSelectionRange(el.value.length, el.value.length));
    }
  }
  /**
   * Unter 600 px ein mitwachsendes Textfeld (2 bis 4 Zeilen) statt der einen Zeile: Der
   * vorgetippte Hot Take bricht um, statt aus dem Feld zu laufen (Designrunde 18.11.).
   */
  schmal = false;
  /**
   * Auf dem Start tippt das leere Feld typische Hot Takes als Platzhalter ein (Designrunde
   * 17.11.). Solange das Feld leer ist, sucht der eine Knopf „Antwort finden“ den gezeigten
   * Hot Take (sein Name sagt das Beispiel dazu), mit Text im Feld den Text (Designrunde
   * 18.11., Name seit 10.12.2026). Die Vorführung stoppt, sobald man ins Feld klickt, tippt oder einfügt; Fokus
   * auf den Knopf hält sie beim aktuellen Beispiel an (WCAG 2.2.2); spätestens nach zwei
   * Durchläufen bleibt das erste Beispiel stehen. Tab beendet sie nicht, damit der Knopf
   * per Tastatur im Beispielzustand erreichbar bleibt. Bei reduzierter Bewegung kein
   * Tippen, nur das Beispiel.
   */
  @Input() beispielAnimation = false;
  /**
   * Angemeldete Rückkehrende kennen die Suche: kein Vortippen, der Knopf sucht gleich den Feldinhalt
   * (UX-Blick 08.12.2026). Kann nach dem ersten Zeichnen kommen (Antwort auf den Besuch); dann
   * endet die Vorführung wie bei eigener Eingabe.
   */
  @Input() set ohneBeispiel(ohne: boolean) {
    if (ohne) {
      this.beispielBeenden();
    }
  }
  beispielText = '';
  private beispielAus = false;
  private beispielTimer?: ReturnType<typeof setTimeout>;
  /** Der Hot Take, der gerade getippt wird oder steht; den sucht der Knopf ganz. */
  private beispielNr = 0;
  /**
   * Beispielzustand: Das Feld ist leer und zeigt einen Hot Take. Der Text bleibt von
   * Anfang an, auch zwischen zwei Hot Takes, damit der Knopf nicht flackert.
   */
  get beispielZustand(): boolean {
    return this.beispielAnimation && !this.compactMode && !this.beispielAus && !this.searchQuery;
  }
  /** Der ganze Hot Take, den der Knopf im Beispielzustand sucht. */
  get beispielSatz(): string {
    return HOT_TAKES[this.beispielNr].text;
  }
  readonly suchanfragenAbschnitt = SUCHANFRAGEN_ABSCHNITT;
  readonly hinweiszeile = HINWEISZEILE_KURZ;
  readonly hinweiszeileMehr = HINWEISZEILE_MEHR;
  readonly mehrKnopfName = HINWEIS_MEHR_KNOPF;
  /** Ob der Satz zur Veröffentlichung unter der kurzen Zeile aufgeklappt ist. */
  mehrOffen = false;
  /** Screenreader lesen den Hinweis mit dem Feld vor (aria-describedby). */
  private readonly hinweisNr = naechsterHinweis++;
  readonly hinweisId = `such-hinweis-${this.hinweisNr}`;
  readonly hinweisMehrId = `such-hinweis-mehr-${this.hinweisNr}`;
  /**
   * Auf dem Start auch der zugeklappte Satz: Direkt per aria-describedby verwiesen,
   * liest ihn ein Screenreader trotz hidden vor, so geht der Hinweis auf die Veröffentlichung nicht verloren.
   */
  get beschreibungIds(): string {
    const hinweise = !this.compactMode ? `${this.hinweisId} ${this.hinweisMehrId}` : this.hinweisId;
    return this.beschreibungId ? `${this.beschreibungId} ${hinweise}` : hinweise;
  }
  /** Kurz ueber den Treffern und am Handy auf der einfachen Startseite (kurzAmHandy), sonst lang. */
  get feldName(): string {
    return this.compactMode || (this.schmal && this.kurzAmHandy) ? SUCHFELD_NAME_KOMPAKT : SUCHFELD_NAME;
  }
  /**
   * Auf dem Start heißt der Knopf wie sein Bereich, „Antwort finden“, mit und ohne Beispiel
   * (Startseite mobil ruhig, A1, Maintainer 10.12.2026); über den Treffern bleibt „Suchen“.
   */
  get knopfName(): string {
    return this.compactMode ? SUCHKNOPF_KOMPAKT : SUCHKNOPF_START;
  }
  /** Im Beispielzustand sagt der Name, welchen Satz der Knopf sucht (beginnt mit der Aufschrift, WCAG 2.5.3). */
  get knopfLabel(): string | null {
    return this.beispielZustand ? `${this.knopfName}, Beispiel: ${this.beispielSatz}` : null;
  }
  private destroy$ = new Subject<void>();

  constructor(
    private navigationService: NavigationService,
    private logger: LoggingService,
    private searchService: SearchService,
    private router: Router,
    private zone: NgZone,
    private cdr: ChangeDetectorRef,
    private breakpointObserver: BreakpointObserver
  ) { }

  /** Bei reduzierter Bewegung steht das Beispiel schon vor dem ersten Zeichnen. */
  private ruhig = false;

  ngOnInit(): void {
    this.ruhig = typeof window !== 'undefined' && !!window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    if (this.beispielAnimation && this.ruhig && !this.beispielAus) {
      this.beispielText = HOT_TAKES[0].text;
    }
    this.breakpointObserver.observe(SCHMAL).pipe(takeUntil(this.destroy$)).subscribe((stand) => {
      if (stand.matches !== this.schmal && this.feld && document.activeElement === this.feld.nativeElement) {
        this.fokusZurueck = true;
      }
      this.schmal = stand.matches;
      this.cdr.markForCheck();
    });
  }

  /** Enter wurde in diesem Task schon per keydown behandelt; ein folgendes beforeinput sucht nicht noch einmal. */
  private enterBehandelt = false;

  /**
   * Enter im Feld sucht den Feldinhalt, auch im mehrzeiligen Feld; Umschalt+Enter macht keine
   * neue Zeile. Im leeren Feld tut Enter nichts, auch während der Vorführung: Den Hot Take sucht
   * nur ein Klick auf „Antwort finden“ im Beispielzustand (Maintainer 18.11.). Das preventDefault verhindert
   * auch das implizite Absenden des Formulars (ngSubmit) am Desktop mit Autofokus.
   * Während einer IME-Komposition (isComposing oder keyCode 229) bestätigt Enter das Zeichen;
   * kommt der Umbruch danach doch an (Android-Tastaturen), entscheidet umbruchImFeld.
   */
  enterImFeld(ereignis: Event): void {
    const taste = ereignis as KeyboardEvent;
    if (taste.isComposing || taste.keyCode === 229) {
      return;
    }
    ereignis.preventDefault();
    this.enterBehandelt = true;
    setTimeout(() => (this.enterBehandelt = false));
    this.feldSuchen();
  }

  /**
   * Rückfallebene für das mehrzeilige Feld: Manche Handytastaturen schicken Enter als keydown
   * mit isComposing/229 und dann nur einen Umbruch (beforeinput insertLineBreak/insertParagraph).
   * Der würde sonst still zum Leerzeichen; er gilt hier wie Enter. Hat keydown schon gesucht,
   * wird nur der Umbruch verworfen.
   */
  umbruchImFeld(ereignis: Event): void {
    const eingabe = ereignis as InputEvent;
    if (eingabe.inputType !== 'insertLineBreak' && eingabe.inputType !== 'insertParagraph') {
      return;
    }
    ereignis.preventDefault();
    if (this.enterBehandelt) {
      return;
    }
    this.feldSuchen();
  }

  /** Enter (oder Umbruch) sucht nur, was im Feld steht, nie den Hot Take. */
  private feldSuchen(): void {
    this.performSearch(this.searchQuery);
  }

  /**
   * Ein Suchtext ist eine Zeile: Zeilenumbrueche aus eingefuegtem Text werden zu Leerzeichen.
   * Er landet in der Adresse der Trefferseite und dort wieder im Feld, und er wird als eine
   * Zeile gespeichert und angezeigt; fuer die Suche tragen Umbrueche nichts bei.
   */
  einzeilig(text: string): string {
    return (text ?? '').replace(/[^\S\r\n]*[\r\n]+[^\S\r\n]*/g, ' ');
  }

  /**
   * Eingabe im mehrzeiligen Feld: Umbrüche gleich im Feld ersetzen und den Cursor dort lassen,
   * wo er nach dem Einfügen stand, statt ihn ans Ende springen zu lassen.
   */
  feldGeaendert(text: string): void {
    const sauber = this.einzeilig(text);
    this.searchQuery = sauber;
    const el = this.feld?.nativeElement;
    if (el && sauber !== text && el.value === text) {
      const cursor = this.einzeilig(text.slice(0, el.selectionStart ?? text.length)).length;
      el.value = sauber;
      el.setSelectionRange(cursor, cursor);
    }
  }

  /**
   * Fokus nicht verdeckt (WCAG 2.4.11): Beim Tabben ins mehrzeilige Feld
   * scrollt der Browser nur die Schreibmarke über die feste Tab-Leiste, die untere Hälfte des Feldes
   * und sein Fokusrahmen blieben darunter (gemessen bei 360 px: 26 px). Steht der Rahmen unter der
   * Leiste, holt ihn `scrollIntoView` hoch; das hält das `scroll-padding-bottom` der Seite ein.
   * Nach dem eigenen Scrollen des Browsers, darum im nächsten Bild.
   */
  feldImBlick(): void {
    requestAnimationFrame(() => {
      const rahmen = this.feld?.nativeElement.closest<HTMLElement>('.mat-mdc-text-field-wrapper');
      if (!rahmen) {
        return;
      }
      const frei = window.innerHeight - (parseFloat(getComputedStyle(document.documentElement).scrollPaddingBottom) || 0);
      const lage = rahmen.getBoundingClientRect();
      if (lage.bottom > frei && lage.top >= 0) {
        rahmen.scrollIntoView({ block: 'nearest' });
      }
    });
  }

  ngAfterViewInit(): void {
    if (this.autofokus) {
      this.feld?.nativeElement.focus({ preventScroll: true });
    }
    if (this.beispielAnimation && !this.ruhig && !this.beispielAus) {
      // Erst nach dem ersten Zeichnen anfangen, ausserhalb der Zone
      this.zone.runOutsideAngular(() => {
        this.beispielTimer = setTimeout(() => this.tippen(0, 0, 0));
      });
    }
  }

  /** Eigene Eingabe beendet die Vorführung und leert den Platzhalter. */
  beispielBeenden(): void {
    if (this.beispielAus) {
      return;
    }
    this.beispielAus = true;
    clearTimeout(this.beispielTimer);
    this.beispielZeigen('');
  }

  /**
   * Fokus auf den Knopf im Beispielzustand: beim aktuellen Hot Take stehen bleiben und ihn
   * ganz zeigen, damit Feld und Knopf dasselbe meinen.
   */
  beispielAnhalten(): void {
    if (!this.beispielZustand) {
      return;
    }
    clearTimeout(this.beispielTimer);
    this.beispielTimer = undefined;
    this.beispielZeigen(this.beispielSatz);
  }

  private beispielAusprobieren(): void {
    const text = this.beispielSatz;
    this.beispielBeenden();
    this.performSearch(text);
  }

  /**
   * Die Vorführung läuft außerhalb der Zone: nur diese Komponente (OnPush) neu zeichnen,
   * nicht alle 45 ms die ganze App. Aus Template-Ereignissen (in der Zone) genügt markForCheck.
   */
  private beispielZeigen(text: string): void {
    this.beispielText = text;
    if (NgZone.isInAngularZone()) {
      this.cdr.markForCheck();
    } else {
      this.cdr.detectChanges();
    }
  }

  private tippen(nr: number, zeichen: number, runde: number): void {
    if (this.beispielAus) {
      return;
    }
    this.beispielNr = nr;
    const satz = HOT_TAKES[nr].text;
    if (zeichen <= satz.length) {
      this.beispielZeigen(satz.slice(0, zeichen));
      this.beispielTimer = setTimeout(() => this.tippen(nr, zeichen + 1, runde), zeichen === satz.length ? 2600 : 45);
      return;
    }
    const naechster = (nr + 1) % HOT_TAKES.length;
    const neueRunde = naechster === 0 ? runde + 1 : runde;
    if (neueRunde >= 2) {
      this.beispielNr = 0;
      this.beispielZeigen(HOT_TAKES[0].text);
      return;
    }
    this.beispielZeigen('');
    this.beispielTimer = setTimeout(() => this.tippen(naechster, 0, neueRunde), 400);
  }

  /**
   * Absenden über den Knopf: Im Beispielzustand sucht er den Hot Take, sonst den Feldinhalt.
   * Enter im Feld kommt hier nicht an (enterImFeld verhindert das implizite Absenden).
   */
  onSearch(): void {
    if (this.beispielZustand) {
      this.beispielAusprobieren();
      return;
    }
    this.performSearch(this.searchQuery);
  }

  private performSearch(query: string): void {
    if (!query.trim()) {
      this.logger.warn('Search query is empty.');
      // Sonst tut der Knopf scheinbar nichts: Der Fokus im Feld zeigt, wo es weitergeht.
      this.feld?.nativeElement.focus();
      return;
    }

    this.logger.debug('Performing search for:', query);

    // Always navigate to update the URL, even if already on result page
    // The navigation service will handle the actual search
    this.navigationService.navigateToResult(query);
  }

  ngOnDestroy(): void {
    clearTimeout(this.beispielTimer);
    this.destroy$.next();
    this.destroy$.complete();
  }
}
