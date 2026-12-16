/**
 * Vollbild fuer das Netz (Sebastian 16.12.: „der Vollbild-Knopf geht nicht“). Mit der Fullscreen-API,
 * wo der Browser sie fuer Elemente kann (Android, Desktop); sonst (iPhone-Safari kennt sie nur fuer
 * Videos) oder wenn der Browser ablehnt, als festes Overlay ueber das ganze Fenster. Schliessen per
 * Knopf, Escape und Zurueck: Die API bringt Escape und Zurueck selbst mit, das Overlay legt dafuer
 * einen Eintrag in den Verlauf (gleiche Adresse, der Router laesst ihn liegen).
 *
 * Das Overlay ist modal wie das echte Vollbild: Alles ausserhalb ist `inert` (weder Tab noch
 * Screenreader kommen hinaus), ausgenommen Dialoge, Menues und Ansagen der CDK. Wechselt die Seite,
 * waehrend es offen ist, schliesst es und nimmt seinen Verlaufseintrag zurueck (verlassen).
 */
type MitWebkit = HTMLElement & { webkitRequestFullscreen?: () => Promise<void> | void };
type DokumentMitWebkit = Document & {
  webkitFullscreenElement?: Element | null;
  webkitExitFullscreen?: () => Promise<void> | void;
  webkitFullscreenEnabled?: boolean;
};

/** Markiert den Verlaufseintrag des Overlays. */
export const VOLLBILD_EINTRAG = 'gutgesagtNetzVollbild';

export class Vollbild {
  /** Offen, gleich wie (API oder Overlay). */
  offen = false;
  /** Offen als Overlay (ohne API). */
  ersatz = false;
  private readonly abmelden: (() => void)[] = [];
  /** Was das Overlay inert gesetzt hat (beim Schliessen wieder frei). */
  private gesperrt: HTMLElement[] = [];

  /**
   * @param element was ins Vollbild geht
   * @param geaendert nach jedem Wechsel (auch durch Escape, Zurueck oder den Browser)
   */
  constructor(
    private readonly element: HTMLElement,
    private readonly geaendert: () => void,
    private readonly dokument: Document = document,
  ) {
    const wechsel = () => {
      const api = this.apiElement() === this.element;
      if (api !== (this.offen && !this.ersatz)) {
        this.offen = api;
        this.geaendert();
      }
    };
    this.an(this.dokument, 'fullscreenchange', wechsel);
    this.an(this.dokument, 'webkitfullscreenchange', wechsel);
    this.an(this.dokument, 'keydown', (e) => {
      // Im echten Vollbild faengt der Browser Escape meist selbst ab; kommt es doch an, auch hier zu
      if (this.offen && (e as KeyboardEvent).key === 'Escape') {
        e.preventDefault();
        this.schliessen();
      }
    });
    const fenster = this.dokument.defaultView;
    if (fenster) {
      this.an(fenster, 'popstate', () => {
        if (this.ersatz) {
          this.ersatzZu();
        }
      });
    }
  }

  umschalten(): void {
    if (this.offen) {
      this.schliessen();
    } else {
      this.oeffnen();
    }
  }

  oeffnen(): void {
    if (this.offen) {
      return;
    }
    const el = this.element as MitWebkit;
    const dok = this.dokument as DokumentMitWebkit;
    const kann = (dok.fullscreenEnabled ?? dok.webkitFullscreenEnabled) !== false;
    const anfrage = kann ? (el.requestFullscreen?.bind(el) ?? el.webkitRequestFullscreen?.bind(el)) : undefined;
    if (!anfrage) {
      this.ersatzAuf();
      return;
    }
    // Sofort offen zeigen (der Knopf wechselt), fullscreenchange bestaetigt; lehnt der Browser ab, das Overlay
    this.offen = true;
    this.geaendert();
    try {
      const antwort = anfrage({ navigationUI: 'hide' } as FullscreenOptions);
      Promise.resolve(antwort).catch(() => this.abgelehnt());
    } catch {
      this.abgelehnt();
    }
  }

  schliessen(): void {
    if (!this.offen) {
      return;
    }
    if (this.ersatz) {
      // Den eigenen Verlaufseintrag zuruecknehmen; popstate schliesst dann
      if ((this.dokument.defaultView?.history.state as Record<string, unknown> | null)?.[VOLLBILD_EINTRAG]) {
        this.dokument.defaultView!.history.back();
      }
      this.ersatzZu();
      return;
    }
    const dok = this.dokument as DokumentMitWebkit;
    this.offen = false;
    this.geaendert();
    if (this.apiElement()) {
      const ende = dok.exitFullscreen?.bind(dok) ?? dok.webkitExitFullscreen?.bind(dok);
      Promise.resolve(ende?.()).catch(() => undefined);
    }
  }

  /**
   * Die Seite wechselt (NavigationStart), waehrend das Overlay offen ist: schliessen, ohne
   * zurueckzugehen. Steht der eigene Eintrag noch oben, wird er per replaceState wieder zum
   * gewoehnlichen Eintrag der Seite; sonst bliebe ein Zurueck-Schritt, der nur das Overlay
   * schloesse, das es nicht mehr gibt. Nach Zurueck (popstate) steht er nicht mehr oben.
   */
  verlassen(): void {
    if (!this.ersatz) {
      return;
    }
    const verlauf = this.dokument.defaultView?.history;
    const stand = verlauf?.state as Record<string, unknown> | null | undefined;
    if (verlauf && stand?.[VOLLBILD_EINTRAG]) {
      const ohne = { ...stand };
      delete ohne[VOLLBILD_EINTRAG];
      verlauf.replaceState(ohne, '');
    }
    this.ersatzZu();
  }

  /** Beim Abbau: Vollbild verlassen, Listener weg. */
  abbauen(): void {
    if (this.offen) {
      this.schliessen();
    }
    this.abmelden.forEach((weg) => weg());
    this.abmelden.length = 0;
  }

  private abgelehnt(): void {
    if (this.offen && !this.ersatz && this.apiElement() !== this.element) {
      this.offen = false;
      this.ersatzAuf();
    }
  }

  private ersatzAuf(): void {
    this.offen = true;
    this.ersatz = true;
    const fenster = this.dokument.defaultView;
    if (fenster) {
      fenster.history.pushState({ ...(fenster.history.state ?? {}), [VOLLBILD_EINTRAG]: true }, '');
    }
    // Die Seite darunter rollt nicht mit
    this.dokument.documentElement.style.overflow = 'hidden';
    this.sperren();
    this.geaendert();
  }

  private ersatzZu(): void {
    this.offen = false;
    this.ersatz = false;
    this.dokument.documentElement.style.overflow = '';
    this.freigeben();
    this.geaendert();
  }

  /** Alles ausser dem Overlay und seinen Vorfahren inert: Geschwister auf jeder Ebene bis body. */
  private sperren(): void {
    let el: HTMLElement = this.element;
    while (el.parentElement && el !== this.dokument.body) {
      for (const nachbar of Array.from(el.parentElement.children)) {
        if (nachbar !== el && nachbar instanceof HTMLElement && !nachbar.inert && !ausgenommen(nachbar)) {
          nachbar.inert = true;
          this.gesperrt.push(nachbar);
        }
      }
      el = el.parentElement;
    }
  }

  private freigeben(): void {
    this.gesperrt.forEach((el) => (el.inert = false));
    this.gesperrt = [];
  }

  private apiElement(): Element | null {
    const dok = this.dokument as DokumentMitWebkit;
    return dok.fullscreenElement ?? dok.webkitFullscreenElement ?? null;
  }

  private an(ziel: EventTarget, typ: string, fn: (e: Event) => void): void {
    ziel.addEventListener(typ, fn);
    this.abmelden.push(() => ziel.removeEventListener(typ, fn));
  }
}

/** Dialoge und Menues (cdk-overlay, ueber dem Overlay) und Ansagen fuer Screenreader bleiben bedienbar. */
function ausgenommen(el: HTMLElement): boolean {
  return el.classList.contains('cdk-overlay-container') || el.classList.contains('cdk-live-announcer-element') || el.tagName === 'SCRIPT';
}
