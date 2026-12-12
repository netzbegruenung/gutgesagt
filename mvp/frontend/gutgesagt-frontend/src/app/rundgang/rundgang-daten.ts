/**
 * Willkommen und Rundgänge (#389) als Daten: Ein neuer Rundgang ist eine neue
 * Schrittliste hier, keine neue Komponente (#514 baut darauf auf).
 *
 * Gestaltung und Texte nach Variante B des Klickdummys (Entscheidung 02.11.2026).
 */

import { STARTBEISPIEL } from '../shared/startbeispiel';
import { VORSCHAU_SCHRITTE } from '../mit-konto/vorschau-schritte';
import {
  FANGKORB_RUNDGANG_SCHLUESSEL,
  FORTSCHRITT_RUNDGANG_SCHLUESSEL,
  HOME_HINWEIS_SCHLUESSEL,
  MITMACHEN_SCHLUESSEL,
  MODERATION_RUNDGANG_SCHLUESSEL,
  WILLKOMMEN_SCHLUESSEL,
} from './rundgang-merker';

/** Ein Wert, der sich zwischen breitem Kopf (Desktop) und mobilem Kopf unterscheidet. */
export type JeGeraet<T> = T | { desktop: T; mobil: T };

export function jeGeraet<T>(wert: JeGeraet<T>, mobil: boolean): T {
  if (wert && typeof wert === 'object' && 'desktop' in wert && 'mobil' in wert) {
    return mobil ? wert.mobil : wert.desktop;
  }
  return wert as T;
}

/**
 * Selektor für einen Anker `data-rundgang="<name>"` in einem Template. Jedes Ziel eines Schritts
 * enthält mindestens einen Anker (rundgang-logik.spec.ts); dass jeder Anker in einem Template steht
 * und jeder dort gesetzte genutzt wird, prüft scripts/tests/test_rundgang_anker.py.
 */
export function anker(name: string): string {
  return `[data-rundgang="${name}"]`;
}

/** Wer einen Schritt oder Rundgang sieht. */
export type Rolle = 'besucher' | 'angemeldet' | 'admin';

export interface RundgangSchritt {
  titel: string;
  text: JeGeraet<string>;
  /**
   * Symbol aus dem Icon-Satz der App (Material Icons, Name der Ligatur) vor dem Titel in der
   * Sprechblase (Erfahrung aus anderen Apps: Symbol je Schritt, 07.12.2026).
   */
  symbol: string;
  /**
   * CSS-Selektor des Elements, auf das der Schritt zeigt, gebaut mit `anker()`. Mehrere durch
   * Komma: Der Rundgang nimmt das erste sichtbare, so deckt ein Selektor Desktop- und mobilen
   * Kopf ab. Eine Liste nennt Ersatzziele in Rangfolge: Fehlt das erste (keine Meldung offen,
   * Fangkorb leer), zeigt der Schritt auf das nächste, statt wegzufallen. So bleibt die
   * Schrittzahl fest.
   */
  ziel: string | readonly string[];
  /** Seite, auf der das Ziel steht; ohne Angabe bleibt der Rundgang, wo er ist. */
  seite?: { pfad: string; query?: Record<string, string> };
  /** Nur für Besucher bzw. nur angemeldet; so hat ein Rundgang je Rolle eine feste Schrittzahl. */
  nurFuer?: 'besucher' | 'angemeldet';
  /** Nur am Computer bzw. nur am Handy (mobiler Kopf, unter 960 px); sonst fällt der Schritt weg. */
  nurDesktop?: boolean;
  nurMobil?: boolean;
  /**
   * Text, den der Schritt in das Eingabefeld im Ziel schreibt, wenn es leer ist: ein
   * Beispiel zum Ausprobieren. Was jemand schon eingetippt hat, bleibt stehen.
   */
  vorbelegen?: string;
  /**
   * Lernen durch Tun (Spiel-Tutorial, 08.12.2026): Der Schritt ist eine Handlung, „Weiter“ heißt
   * dann wie sie (etwa „Suchen“), eine Hand tippt aufs Ziel, und ein Tipp in den Lichtkegel tut
   * sie auch. Nur für Schritte, deren Handlung der nächste Schritt ohnehin ausführt (Seitenwechsel):
   * Der Rundgang klickt nichts Echtes an, schreibt also nichts (keine Stimme, keine Nutzung).
   */
  tun?: string;
  /** Element im Ziel, auf das die Hand bei `tun` tippt (etwa der Knopf „Suchen“); sonst die Mitte des Ziels. */
  tunZiel?: string;
  /**
   * Erscheint auf der Seite statt des Ziels dieses Element (ohneTreffer.ziel), gilt der
   * Schritt als „ohne Treffer“: Der Rundgang nimmt dann diesen Ersatzschritt und lässt die
   * Schritte mit `nurMitTreffern` weg; Zählung und Balken passen sich an (Rundgang 2, V2:
   * vorher „Schritt 2, 2, 5“ über „noch nichts drin“).
   */
  ohneTreffer?: RundgangSchritt;
  /** Fällt weg, wenn ein früherer Schritt keine Treffer fand (ohneTreffer). */
  nurMitTreffern?: boolean;
}

/**
 * Die ids stehen in Startlinks (`?rundgang=<id>`) und bleiben deshalb fest, auch wenn sich
 * der Titel ändert.
 */
export type RundgangId = 'antwort-finden' | 'mitmachen' | 'fangkorb' | 'fortschritt' | 'moderation';

export interface Rundgang {
  id: RundgangId;
  /** Name für Screenreader, etwa „Rundgang Antwort finden“. */
  name: string;
  /** Kurzname in Hilfe und Menü, etwa „Antwort finden“ (#644). */
  titel: string;
  /** Für wen es ihn gibt: ohne Angabe alle; „angemeldet“ schließt Admins ein. */
  fuer?: 'angemeldet' | 'admin';
  /**
   * Startet einmal von selbst, wenn die Person zum ersten Mal auf einer dieser Seiten ankommt
   * (Pfadanfang); danach steht unter `schluessel` ein Vermerk im Browser. Ohne Angabe nie von selbst.
   * Mit `nurErsterBesuch` nur beim allerersten Besuch des Kontos (Server, `erster_besuch`); wer
   * zurückkehrt (neues Gerät, Angebot nie beantwortet), bekommt ihn nur als Band angeboten.
   */
  autostart?: { seiten: readonly string[]; schluessel: string; nurErsterBesuch?: boolean };
  schritte: RundgangSchritt[];
}

/**
 * Wie Hilfe und Menü einen Rundgang nennen: Kurzname und Schrittzahl, damit man vorher
 * sieht, was er zeigt und wie lang er ist (#644). Die Zahl gilt für Rolle und Gerät.
 */
export function rundgangBeschriftung(id: RundgangId, angemeldet = true, mobil = false): string {
  const r = RUNDGAENGE[id];
  // Ohne Konto ist Selbst beitragen die Vorschau aus VORSCHAU_SCHRITTE (17.11.)
  if (id === 'mitmachen' && !angemeldet) return `${r.titel} (${VORSCHAU_SCHRITTE.length} Bilder)`;
  const zahl = schritteFuer(r, { rolle: angemeldet ? 'angemeldet' : 'besucher', mobil }).length;
  return `${r.titel} (${zahl} Schritte)`;
}

/**
 * Die Schritte, die es für diese Rolle und dieses Gerät gibt. Ein Rundgang wählt sie beim
 * Start einmal aus; so bleibt die Schrittzahl während des Rundgangs fest.
 */
export function schritteFuer(rundgang: Rundgang, lage: { rolle: Rolle; mobil: boolean }): RundgangSchritt[] {
  const angemeldet = lage.rolle !== 'besucher';
  return rundgang.schritte.filter(
    (s) =>
      (s.nurFuer === undefined || (s.nurFuer === 'angemeldet') === angemeldet) &&
      !(s.nurDesktop && lage.mobil) &&
      !(s.nurMobil && !lage.mobil),
  );
}

/** Was der Neu-Punkt an „Beitragen“ bedeutet, als Tooltip und für Screenreader (#644). */
export const NEU_HINWEIS = 'Neu: so geht Beitragen';

/**
 * Das Band, das einen Rundgang anbietet (#587): Willkommen auf Startseite und
 * Treffern, Mitmachen, sobald jemand zum ersten Mal auf Beitragen ankommt (seit #644 nicht im Fangkorb).
 */
export interface Angebot {
  /** Ohne Rundgang ist das Band nur ein Hinweis mit „Ausblenden“ (Home-Bildschirm). */
  rundgang?: RundgangId;
  /** Unter diesem Schlüssel merkt sich der Browser, dass das Angebot beantwortet wurde. */
  schluessel: string;
  titel: string;
  satz: string;
  /** Hinter dem Satz das Teilen-Symbol von iOS und danach dieser Text. */
  nachTeilenSymbol?: string;
  /** Bild links im Band; ohne Angabe der Wegweiser. */
  bild?: string;
  /** Seiten (Pfadanfang), auf denen das Band steht. */
  seiten: string[];
  /** Beschriftung der beiden Knöpfe: Rundgang starten bzw. ausblenden. */
  ja?: string;
  nein: string;
  /** Name des Ausblenden-Knopfs für Screenreader, wenn „nein“ allein nicht reicht. */
  neinLabel?: string;
  /** Erster Schritt des Rundgangs, wenn er aus dem Band startet. */
  ab: number;
  /**
   * Die Seite stellt das Band selbst in ihren Inhalt (app-rundgang-band ort="start"),
   * statt dass es ueber dem Inhalt steht.
   */
  imInhalt?: boolean;
  /**
   * Eine schlanke Zeile statt des Kastens: Titel, Rundgang als Link, Satz und ein
   * Schliessen-Kreuz (Persona-Runde 18.11.). Nur fuer kurze Saetze.
   */
  schlank?: boolean;
  /** Der Knopf „ja“ öffnet den Installieren-Dialog des Browsers statt eines Rundgangs. */
  installieren?: boolean;
  /**
   * Begrüßung nach dem Kampagnenwort in der schlanken Zeile: Titel und Satz stehen als ein
   * Satz vorn und dürfen umbrechen, der Knopf zum Rundgang folgt danach.
   */
  begruessung?: boolean;
  /** Ohne Begrüßung zum Kampagnenwort (?k=): Sie spricht vom Beispiel im Suchfeld. */
  ohneKampagne?: boolean;
  /** Startet der Rundgang aus diesem Band, führt sein Ende zurück auf die Seite, auf der es stand. */
  zurueckNachRundgang?: boolean;
}

export const WILLKOMMEN: Angebot = {
  rundgang: 'antwort-finden',
  schluessel: WILLKOMMEN_SCHLUESSEL,
  // Eine Zeile statt Kasten (Persona-Runde 18.11.): Vielbeschaeftigte am Handy wollen zuerst
  // suchen; was Gut gesagt ist, zeigt der Rundgang selbst.
  titel: 'Neu hier?',
  satz: 'Ein Konto brauchst du nicht',
  schlank: true,
  // Ohne Konto vollwertig: Gespräch am Stand, am Familientisch, am Stammtisch (14.11.)
  // Nur die Startseite: über den Treffern schob das Band mobil Suchfeld und Treffer weg (#599)
  seiten: ['/search'],
  // Dort unter dem Suchfeld: darüber stand das Suchfeld mobil erst bei y 489 von 844
  // (Nutzerführung 13.11.)
  imInhalt: true,
  // Mit Dauer: Ungeduldige ueberspringen Rundgaenge sonst (Ersteindruck-Test 14.11.)
  ja: 'Rundgang (1 Min.)',
  nein: 'Ausblenden',
  neinLabel: 'Willkommen ausblenden',
  ab: 0,
};

/**
 * Dasselbe Willkommen für Angemeldete (Review Spielgefühl 25.11., Vorschlag 3): Wer gerade
 * ein Konto angelegt hat, liest sonst „Ein Konto brauchst du nicht“. Gleicher Schlüssel,
 * gleicher Rundgang: Beantwortet ist beantwortet, egal ob mit oder ohne Konto.
 */
export const WILLKOMMEN_ANGEMELDET: Angebot = {
  ...WILLKOMMEN,
  // Höchstens so lang wie der Satz für Besucher: Die Zeile bricht nicht um (rundgang-band.component.css)
  satz: 'In Sekunden zur Antwort',
};

/**
 * Dasselbe Willkommen auf Beitrags- und Variantenseiten (ux-offen P2 P02, 08.12.2026): Wer einen
 * geteilten Link öffnet, landet nicht auf der Startseite und erfuhr nicht, wo er ist. Oben eine
 * Zeile, die sagt, was Gut gesagt ist; der Satz darf am Handy umbrechen (wie die Begrüßung).
 * Gleicher Schlüssel und Rundgang wie das Willkommen: Beantwortet ist beantwortet. Nach dem
 * Rundgang (er spielt auf Startseite und Treffern) geht es zurück zum Beitrag.
 */
export const WILLKOMMEN_GETEILT: Angebot = {
  ...WILLKOMMEN,
  titel: 'Neu bei Gut gesagt?',
  satz: 'Hier findest du fertige Antworten auf Aussagen, die dir oft begegnen.',
  begruessung: true,
  seiten: ['/beitrag/', '/varianten/'],
  imInhalt: false,
  ohneKampagne: true,
  zurueckNachRundgang: true,
};

/**
 * Ankunft über einen Direktlink auf Treffer (/result?searchQuery=…, v1.1.1): Wer so kommt, ist
 * meist zum ersten Mal da und hat einen Spruch vor Augen. Über der besten Antwort eine Zeile, was
 * Gut gesagt ist, ohne Rundgang-Knopf. Nur wenn die erste Seite des Besuchs Treffer waren
 * (RundgangService). Das Kreuz merkt sich der Browser unter dem Schlüssel des Willkommens (kein
 * neuer Eintrag); das erste Kopieren nimmt die Zeile nur für diesen Besuch weg.
 */
export const WILLKOMMEN_DIREKTLINK: Angebot = {
  schluessel: WILLKOMMEN_SCHLUESSEL,
  titel: 'Neu hier?',
  satz: 'Gut gesagt sammelt Antworten mit Quelle. Kopieren, posten, fertig.',
  schlank: true,
  begruessung: true,
  seiten: ['/result'],
  // In den Treffern über der besten Antwort (result-view), nicht über dem Suchfeld (#599)
  imInhalt: true,
  ohneKampagne: true,
  nein: 'Ausblenden',
  neinLabel: 'Hinweis ausblenden',
  ab: 0,
};

/**
 * Begrüßung nach dem Kampagnenwort (?k=, Schalter `k_begruessung`): Wer über den Sticker oder
 * die BDK kommt, liest statt „Neu hier?“ eine passende Zeile; Rundgang, Schlüssel und
 * Ausblenden bleiben wie beim Willkommen. Das Beispiel steht schon im Suchfeld (Hot Takes,
 * shared/startbeispiel.ts). Nur Anzeige, gespeichert wird nichts (vorläufige
 * Jura-Einschätzung 26.11.2026). Andere Wörter zeigen das allgemeine Willkommen.
 */
export const K_BEGRUESSUNG: Readonly<Record<string, { titel: string; satz: string }>> = {
  sticker: { titel: 'Vom Sticker?', satz: 'Probier’s direkt aus – das Beispiel steht schon drin.' },
  bdk: { titel: 'Von der BDK?', satz: 'Probier’s direkt aus – das Beispiel steht schon drin.' },
};

/** Das Willkommen mit der Begrüßung zum Kampagnenwort, sonst das Angebot unverändert. */
export function mitBegruessung(angebot: Angebot, wort: string | null): Angebot {
  // Nicht auf Beitragsseiten: Dort steht kein Beispiel im Suchfeld
  const passt = angebot.schluessel === WILLKOMMEN.schluessel && !angebot.ohneKampagne;
  const begruessung = wort && passt ? K_BEGRUESSUNG[wort] : undefined;
  return begruessung ? { ...angebot, ...begruessung, begruessung: true } : angebot;
}

export const MITMACHEN_ANGEBOT: Angebot = {
  rundgang: 'mitmachen',
  schluessel: MITMACHEN_SCHLUESSEL,
  titel: 'Kurz zeigen, wie Beitragen geht?',
  // Was der Rundgang seit 07.12.2026 zeigt; die Kette im Fangkorb hat einen eigenen Rundgang
  satz: 'Antwort schreiben, auf Vorhandenem aufbauen, bewerten: so machst du mit.',
  // Wer hier ist, hat „Beitragen“ schon gefunden: Der Rundgang beginnt bei „Antwort schreiben“.
  // Beim ersten Besuch des Kontos kommt er meist von selbst; das Band bleibt für den Fall, dass er
  // dabei nicht starten konnte (offener Dialog, schon ein Rundgang in diesem Besuch), und ist der
  // Weg für alle, die zurückkehren, ohne ihn beantwortet zu haben (nurErsterBesuch, 08.12.2026).
  // Nicht auf /einwerfen: Das ist ein Formular (oft per Teilen schon gefüllt), und der
  // Rundgang spielt auf /contribute; „Zeig mir’s“ würde den Einwurf verwerfen.
  // Nur auf Beitragen: Im Fangkorb stand es zusaetzlich und sagte dasselbe wie der
  // Neu-Punkt im Kopf (#644).
  seiten: ['/contribute'],
  ja: 'Zeig mir’s',
  nein: 'Nein danke',
  ab: 1,
};

/**
 * Nur auf iPhone und iPad in Safari (14.11.2026): Dort bietet der Browser das Installieren
 * nicht von selbst an. Erst wenn der Vermerk für Willkommen oder Mitmachen im Speicher
 * steht, nicht nach Willkommen oder Mitmachen im selben Besuch; einmal ausgeblendet,
 * kommt es nicht wieder.
 */
export const HOME_ANGEBOT: Angebot = {
  schluessel: HOME_HINWEIS_SCHLUESSEL,
  titel: 'Gut gesagt als App',
  // Ab iOS 26 kann „Teilen“ im Menü „···“ liegen
  satz: 'Tippe in Safari auf Teilen',
  // Geschütztes Leerzeichen: „auf“ und „···“ bleiben in einer Zeile
  nachTeilenSymbol: '(oder erst auf ···) und dann auf „Zum Home-Bildschirm“.',
  bild: 'marke/apple-touch-icon-180-v3.png',
  // Wie das Willkommen nur auf der Startseite unter dem Suchfeld, nicht über Treffern (#599)
  seiten: ['/search'],
  imInhalt: true,
  nein: 'Ausblenden',
  neinLabel: 'Hinweis ausblenden',
  ab: 0,
};

/**
 * Dasselbe Band für Chrome und Edge auf Android und Computer (18.11.2026), nur wenn der
 * Browser das Installieren anbietet (`beforeinstallprompt`): mit echtem Knopf statt
 * Anleitung. Gleicher Vermerk wie HOME_ANGEBOT, gleiche Regeln.
 */
export const APP_INSTALLIEREN_ANGEBOT: Angebot = {
  schluessel: HOME_HINWEIS_SCHLUESSEL,
  titel: 'Gut gesagt als App',
  satz: 'Mit eigenem Symbol öffnest du Gut gesagt mit einem Tipp, ohne Adressleiste.',
  bild: 'marke/apple-touch-icon-180-v3.png',
  seiten: ['/search'],
  imInhalt: true,
  installieren: true,
  ja: 'Installieren',
  nein: 'Ausblenden',
  neinLabel: 'Hinweis ausblenden',
  ab: 0,
};


/** Seite der Beispielsuche, auf der die Treffer-Schritte spielen (#601). */
const BEISPIEL_TREFFER = { pfad: '/result', query: { searchQuery: STARTBEISPIEL } };

/**
 * Wo die Hilfe mit allen Rundgängen steht: ohne Konto direkt in der Navigation, angemeldet unter
 * „Mehr“. Ein Rang mit Komma: Es zählt das erste sichtbare, ohne auf ein Ersatzziel zu warten.
 */
const ZUR_HILFE = `${anker('hilfe')}, ${anker('mehr')}`;

/**
 * Fünf Rundgänge mit je höchstens fünf Schritten (07.12.2026, nach den Erfahrungen aus anderen
 * Apps: lieber fünf bis sieben kurze als viele). Die Texte nennen den Nutzen, nicht die Funktion;
 * wo die Hilfe alle Rundgänge neu startet, sagt je Rolle genau ein Schritt: ohne Konto „Antwort finden“,
 * angemeldet „Selbst beitragen“, der von selbst startet (Geschwaetzigkeit 09.12.2026). Neue Texte sind
 * Entwürfe, bis
 * der Maintainer sie freigibt.
 *
 * Zeigen statt erklären (Spiel-Tutorial, 08.12.2026): Das Bild ist das echte Element im Lichtkegel
 * mit Puls, der Text je Schritt ein Satz, höchstens zwei ganz kurze (rundgang-logik.spec.ts). Was man durch
 * Ausprobieren entdeckt (Kurz, Mittel, Lang), erklärt kein Schritt.
 */
export const RUNDGAENGE: Record<RundgangId, Rundgang> = {
  'antwort-finden': {
    id: 'antwort-finden',
    name: 'Rundgang Antwort finden',
    titel: 'Antwort finden',
    schritte: [
      {
        titel: 'Aussage eingeben',
        symbol: 'search',
        // Lernen durch Tun: Das Beispiel steht drin, „Antwort finden“ zeigt die Treffer (Schritt 2)
        text: 'Das Beispiel steht schon drin. Tipp auf „Antwort finden“.',
        tun: 'Antwort finden',
        // Feld und Knopf „Antwort finden“ zusammen: Der Schritt ist das Suchen selbst (08.12.2026); vorher
        // nur der umrandete Kasten, weil der Rahmen sonst halb über dem Knopf stand (Rundgang 2, V1)
        ziel: `${anker('startsuche')} .search-form`,
        tunZiel: '.search-button',
        seite: { pfad: '/search' },
        // Dieselbe Aussage suchen die Schritte 2 bis 4 (#601)
        vorbelegen: STARTBEISPIEL,
      },
      {
        titel: 'Passende Treffer',
        symbol: 'checklist',
        // Ein Satz (ux-offen R26 #17): Das Siegel fiel sonst nicht auf (Ersteindruck-Test 14.11.);
        // was es bedeutet, erklärt ein Tipp darauf, Kurz, Mittel und Lang entdeckt man selbst
        // „Antwort“, nicht „Kommentar“: ein Wort je Sache (UX 08.12.2026)
        text: 'Das sind fertige Antworten. Das Siegel oben rechts zeigt, wie gut sie sind.',
        // Nur Treffer: Unter „noch nichts drin“ stehen sonst andere Karten (Rundgang 2)
        ziel: `${anker('treffer')} app-beitragskarte`,
        seite: BEISPIEL_TREFFER,
        ohneTreffer: {
          titel: 'Noch keine Antwort',
          symbol: 'edit',
          text: 'Hierzu ist noch nichts drin – mit Konto schreibst du hier die erste Antwort.',
          ziel: `${anker('keine-treffer')} app-nicht-dabei`,
        },
      },
      {
        titel: 'Antwort kopieren',
        symbol: 'content_copy',
        text: 'Kopieren legt die Antwort in deine Zwischenablage. Du fügst sie nur noch unter dem Post ein.',
        ziel: `${anker('treffer')} ${anker('kopieren')}`,
        seite: BEISPIEL_TREFFER,
        nurMitTreffern: true,
      },
      {
        titel: 'Abstimmen',
        symbol: 'thumb_up',
        text: '👍 zeigt anderen, was wirkt. Abstimmen geht mit Konto.',
        ziel: `${anker('treffer')} ${anker('bewerten')}`,
        seite: BEISPIEL_TREFFER,
        nurMitTreffern: true,
      },
      {
        // Ohne Konto zuletzt der Weg zum Mitmachen (07.12.2026); die Hilfe nennt der Satz, und nur
        // hier: einmal im ersten Rundgang reicht (Geschwaetzigkeit 09.12.)
        titel: 'Mit Konto mitmachen',
        symbol: 'person_add',
        text: 'Mit Konto schreibst du eigene Antworten. Alle Rundgänge findest du unter Hilfe.',
        ziel: [anker('anmelden'), ZUR_HILFE],
        seite: { pfad: '/search' },
        nurFuer: 'besucher',
      },
    ],
  },
  mitmachen: {
    id: 'mitmachen',
    name: 'Rundgang Selbst beitragen',
    titel: 'Selbst beitragen',
    // Ohne Konto zeigt starten() die Vorschau auf /mit-konto (17.11.)
    // Nur beim ersten Besuch des Kontos (08.12.2026): Zurückkehrenden verdeckte er sonst die
    // Startseite mit ihrer Wirkung; sie bekommen ihn auf Beitragen als Band (MITMACHEN_ANGEBOT)
    autostart: { seiten: ['/search', '/contribute'], schluessel: MITMACHEN_SCHLUESSEL, nurErsterBesuch: true },
    schritte: [
      {
        titel: 'Beitragen',
        symbol: 'add_circle',
        // Lernen durch Tun: Schritt 2 öffnet Beitragen ohnehin
        text: 'Fehlt dir eine gute Antwort, tipp hier auf „Beitragen“.',
        tun: 'Beitragen',
        ziel: anker('beitragen'),
      },
      {
        titel: 'Antwort schreiben',
        symbol: 'chat',
        text: 'Schreib eine Antwort auf eine Aussage, die dir oft begegnet, dann hat die nächste Person sie gleich zur Hand.',
        ziel: anker('kommentar-schreiben'),
        seite: { pfad: '/contribute' },
      },
      {
        titel: 'Darauf aufbauen',
        symbol: 'edit_note',
        text: 'Passt eine Antwort fast, nimm sie über ⋮ und „Darauf aufbauen“ als Vorlage für deine Fassung, schneller als von vorn.',
        // Der Anker sitzt am ⋮-Knopf einer Karte, die Vorlage sein kann (Variante A, 09.12.). Ohne Treffer der Hinweis „noch nichts drin“: Der Zähler bleibt fest
        ziel: [`${anker('treffer')} ${anker('aufbauen')}`, `${anker('treffer')} app-beitragskarte`, anker('keine-treffer')],
        seite: BEISPIEL_TREFFER,
      },
      {
        titel: 'Bewerten',
        symbol: 'thumb_up',
        text: 'Deine Stimme hebt gute Antworten nach oben, so finden andere schneller, was wirkt.',
        ziel: [`${anker('treffer')} ${anker('bewerten')}`, anker('keine-treffer')],
        seite: BEISPIEL_TREFFER,
      },
      {
        titel: 'Deine Beiträge',
        symbol: 'person',
        text: 'Unter „Meine“ siehst du, wie oft deine Beiträge genutzt wurden; alle Rundgänge findest du unter „Mehr“.',
        ziel: [anker('meine'), ZUR_HILFE],
      },
    ],
  },
  fangkorb: {
    id: 'fangkorb',
    name: 'Rundgang Fangkorb',
    titel: 'Fangkorb',
    fuer: 'angemeldet',
    autostart: { seiten: ['/fangkorb'], schluessel: FANGKORB_RUNDGANG_SCHLUESSEL },
    schritte: [
      {
        titel: 'Einwerfen',
        symbol: 'move_to_inbox',
        text: 'Braucht etwas eine Antwort, wirf es hier ein – ein Link oder ein Satz reicht.',
        ziel: anker('einwerfen'),
        seite: { pfad: '/fangkorb' },
      },
      {
        titel: 'Destillieren',
        symbol: 'filter_alt',
        text: 'Hier bringst du Funde in einem Satz auf den Punkt.',
        ziel: [anker('tab-destillieren'), anker('fangkorb-liste')],
        seite: { pfad: '/fangkorb' },
      },
      {
        titel: 'Ausformulieren',
        symbol: 'edit',
        text: 'Hier wird aus einem Satz eine fertige Antwort, die alle über die Suche finden.',
        ziel: [anker('tab-ausformulieren'), anker('fangkorb-liste')],
        seite: { pfad: '/fangkorb' },
      },
      {
        titel: 'Weitermachen',
        symbol: 'touch_app',
        text: 'Tipp auf eine Karte, um weiterzumachen – du musst nichts allein fertig machen.',
        ziel: anker('fangkorb-liste'),
        seite: { pfad: '/fangkorb' },
      },
      {
        titel: 'Deine Funde',
        symbol: 'filter_list',
        text: 'Mit „Nur meine“ siehst du, was aus deinen Funden wurde.',
        ziel: anker('nur-meine'),
        seite: { pfad: '/fangkorb' },
      },
    ],
  },
  fortschritt: {
    id: 'fortschritt',
    name: 'Rundgang Fortschritt und Teams',
    titel: 'Fortschritt und Teams',
    fuer: 'angemeldet',
    autostart: { seiten: ['/fortschritt'], schluessel: FORTSCHRITT_RUNDGANG_SCHLUESSEL },
    // Was davon da ist, hängt am Spielgefühl: Fehlt ein Reiter, zeigt der Schritt auf die Seite
    schritte: [
      {
        titel: 'Deine Punkte',
        symbol: 'stars',
        text: 'Hier stehen deine Punkte, am meisten zählt, wenn andere deine Beiträge nutzen.',
        ziel: [anker('punkte'), anker('fortschritt')],
        seite: { pfad: '/fortschritt' },
      },
      {
        titel: 'Rangliste',
        symbol: 'leaderboard',
        text: 'Spielst du mit, stehst du hier in der Rangliste der Saison, und darunter steht, wofür es Punkte gibt.',
        ziel: [anker('tab-rangliste'), anker('fortschritt')],
        seite: { pfad: '/fortschritt' },
      },
      {
        titel: 'Teams',
        symbol: 'groups',
        text: 'Im Team macht ihr gemeinsam mit, und über „Leute einladen“ holst du andere dazu.',
        ziel: [anker('tab-teams'), anker('fortschritt')],
        seite: { pfad: '/fortschritt' },
      },
      {
        titel: 'Meilensteine',
        symbol: 'emoji_events',
        text: 'Meilensteine zeigen, was du geschafft hast, ein Punkt am Reiter heißt: da ist etwas Neues.',
        ziel: [anker('tab-meilensteine'), anker('fortschritt')],
        seite: { pfad: '/fortschritt' },
      },
      {
        titel: 'Dein Spielgefühl',
        symbol: 'tune',
        text: 'Wie viel Spiel du willst, stellst du beim Spielgefühl ein.',
        ziel: anker('spielgefuehl'),
        seite: { pfad: '/fortschritt' },
      },
    ],
  },
  moderation: {
    id: 'moderation',
    name: 'Rundgang Moderation',
    titel: 'Moderation',
    fuer: 'admin',
    autostart: { seiten: ['/admin/moderation'], schluessel: MODERATION_RUNDGANG_SCHLUESSEL },
    // Nur zeigen, nicht klicken: Ohne offene Meldung zeigen die Schritte 2 bis 4 auf die Liste
    schritte: [
      {
        titel: 'Offene Meldungen',
        symbol: 'inbox',
        text: 'Hier landen neue Meldungen, die Zahl zeigt, wie viele noch warten.',
        ziel: anker('mod-offen'),
        seite: { pfad: '/admin/moderation' },
      },
      {
        titel: 'Erst lesen',
        symbol: 'expand_more',
        text: 'Klapp eine Meldung auf und lies den ganzen Beitrag, bevor du entscheidest.',
        ziel: [anker('mod-aufklappen'), anker('mod-liste')],
        seite: { pfad: '/admin/moderation' },
      },
      {
        titel: 'Abweisen',
        symbol: 'close',
        text: 'Trifft die Meldung nicht zu, weist du sie ab, und der Beitrag bleibt stehen.',
        ziel: [anker('mod-abweisen'), anker('mod-liste')],
        seite: { pfad: '/admin/moderation' },
      },
      {
        titel: 'Sperren',
        symbol: 'block',
        text: 'Verstößt ein Beitrag gegen die Regeln, sperrst du ihn mit Grund und kurzer Begründung.',
        ziel: [anker('mod-sperren'), anker('mod-liste')],
        seite: { pfad: '/admin/moderation' },
      },
      {
        titel: 'Gesperrt',
        symbol: 'lock_open',
        text: 'Unter „Gesperrt“ entsperrst du, was sich geklärt hat.',
        ziel: anker('mod-gesperrt'),
        seite: { pfad: '/admin/moderation' },
      },
    ],
  },
};
