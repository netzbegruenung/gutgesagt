/**
 * Willkommen und Rundgänge (#389) als Daten: Ein neuer Rundgang ist eine neue
 * Schrittliste hier, keine neue Komponente (#514 baut darauf auf).
 *
 * Gestaltung und Texte nach Variante B des Klickdummys (Entscheidung 02.11.2026).
 */

import { STARTBEISPIEL } from '../shared/startbeispiel';
import { VORSCHAU_SCHRITTE } from '../mit-konto/vorschau-schritte';
import { HOME_HINWEIS_SCHLUESSEL, WILLKOMMEN_SCHLUESSEL } from './rundgang-merker';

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
  /** Fällt weg, wenn der Fangkorb als Stapel steht (Schalter `fangkorb_stapel`): Dort fehlt das Ziel. */
  nichtImStapel?: boolean;
  /** Ziel, wenn der Fangkorb als Stapel steht: Die Arbeitslisten gibt es dort nicht, der Schritt wartete sonst auf sie. */
  zielImStapel?: string;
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
export type RundgangId = 'antwort-finden' | 'mitmachen' | 'fangkorb' | 'fortschritt' | 'moderation' | RichtungRundgangId;

/** Die Rundgänge der drei Perlen des Wegweisers (wegweiser/, Entwurf 17.12.2026). */
export type RichtungRundgangId = 'richtung-finden' | 'richtung-ueben' | 'richtung-mitschreiben';

export interface Rundgang {
  id: RundgangId;
  /** Name für Screenreader, etwa „Rundgang Antwort finden“. */
  name: string;
  /** Kurzname in Hilfe und Menü, etwa „Antwort finden“ (#644). */
  titel: string;
  /** Für wen es ihn gibt: ohne Angabe alle; „angemeldet“ schließt Admins ein. */
  fuer?: 'angemeldet' | 'admin';
  /**
   * Nur über die Perle des Wegweisers (beim ersten Tipp darauf), nicht in Hilfe und Menü: Er zeigt
   * dieselben Stellen wie die großen Rundgänge, nur kürzer.
   */
  nurWegweiser?: boolean;
  schritte: RundgangSchritt[];
}

/** Ein Schritt eines Rundgangs, bei dem er beginnen kann; `schritt` ist der Titel des Schritts. */
export interface RundgangStelle {
  rundgang: RundgangId;
  schritt: string;
}

/**
 * Wohin „Im Rundgang zeigen“ in den Erklärungen hinter dem Info-Symbol führt (Sebastian
 * 15.12.2026). Nur wo es einen passenden Schritt gibt: Zu Hintergrundinfo, Post und Bild hat kein
 * Rundgang einen. Dass es jeden Schritt gibt, prüft rundgang-logik.spec.ts.
 */
export const IM_RUNDGANG = {
  /** Beitragen, „Vom Fundstück zur Antwort“: Man muss nicht alle Schritte selbst machen. */
  kette: { rundgang: 'fangkorb', schritt: 'Weitermachen' },
  /** Fundstücke: Die Erklärung nennt alle Schritte, also von vorn. */
  fundstuecke: { rundgang: 'fangkorb', schritt: 'Fundstück ablegen' },
  satz: { rundgang: 'fangkorb', schritt: 'In einem Satz sagen' },
  /** Formularhilfe beim Kommentar: „Antwort schreiben“ zeigte den Weg ins Formular, in dem man schon ist. */
  antwort: { rundgang: 'mitmachen', schritt: 'Weiterschreiben' },
} as const satisfies Record<string, RundgangStelle>;

/**
 * Wie Hilfe und Menü einen Rundgang nennen: Kurzname und Schrittzahl, damit man vorher
 * sieht, was er zeigt und wie lang er ist (#644). Die Zahl gilt für Rolle, Gerät und Fangkorb-Ansicht.
 */
export function rundgangBeschriftung(id: RundgangId, angemeldet = true, mobil = false, stapel = false): string {
  const r = RUNDGAENGE[id];
  // Ohne Konto ist Selbst beitragen die Vorschau aus VORSCHAU_SCHRITTE (17.11.)
  if (id === 'mitmachen' && !angemeldet) return `${r.titel} (${VORSCHAU_SCHRITTE.length} Bilder)`;
  const zahl = schritteFuer(r, { rolle: angemeldet ? 'angemeldet' : 'besucher', mobil, stapel }).length;
  return `${r.titel} (${zahl} Schritte)`;
}

/**
 * Die Schritte, die es für diese Rolle, dieses Gerät und diese Fangkorb-Ansicht gibt. Ein Rundgang wählt sie beim
 * Start einmal aus; so bleibt die Schrittzahl während des Rundgangs fest.
 */
export function schritteFuer(rundgang: Rundgang, lage: { rolle: Rolle; mobil: boolean; stapel?: boolean }): RundgangSchritt[] {
  const angemeldet = lage.rolle !== 'besucher';
  return rundgang.schritte
    .filter(
      (s) =>
        (s.nurFuer === undefined || (s.nurFuer === 'angemeldet') === angemeldet) &&
        !(s.nurDesktop && lage.mobil) &&
        !(s.nurMobil && !lage.mobil) &&
        !(s.nichtImStapel && lage.stapel),
    )
    .map((s) => (lage.stapel && s.zielImStapel ? { ...s, ziel: s.zielImStapel } : s));
}

/** Was der Neu-Punkt an „Beitragen“ bedeutet, als Tooltip und für Screenreader (#644). */
export const NEU_HINWEIS = 'Neu: so geht Beitragen';

/**
 * Das Band, das einen Rundgang anbietet (#587): das Willkommen auf der Startseite, dort auch der
 * Hinweis „Gut gesagt als App“. Auf Beitragen steht keins mehr: Die Seite erklärt sich selbst
 * (Sebastian 15.12.2026), „Selbst beitragen“ startet über Hilfe und Menü.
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
  // Dort steht das Band unter dem Suchfeld: darüber stand das Suchfeld mobil erst bei y 489 von 844
  // (Nutzerführung 13.11.)
  // Mit Dauer: Ungeduldige ueberspringen Rundgaenge sonst (Ersteindruck-Test 14.11.)
  ja: 'Rundgang (1 Min.)',
  nein: 'Ausblenden',
  neinLabel: 'Willkommen ausblenden',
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

/*
 * Bühnenregel, Pacing des Einstiegs (14.12.2026): Wer über einen geteilten Link oder einen
 * Direktlink auf einer Antwort ankommt, hat genau eine Aufgabe, kopieren. Dort steht kein
 * Willkommen mehr (früher WILLKOMMEN_GETEILT auf Beitrag und Varianten, WILLKOMMEN_DIREKTLINK
 * über der besten Antwort); die Einladung zum Konto kommt erst nach dem Kopieren im Kopiert-Kasten.
 */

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
  const passt = angebot.schluessel === WILLKOMMEN.schluessel;
  const begruessung = wort && passt ? K_BEGRUESSUNG[wort] : undefined;
  return begruessung ? { ...angebot, ...begruessung, begruessung: true } : angebot;
}

/**
 * Nur auf iPhone und iPad in Safari (14.11.2026): Dort bietet der Browser das Installieren
 * nicht von selbst an. Erst wenn der Vermerk für Willkommen oder Beitragen im Speicher
 * steht, nicht nach Willkommen oder dem ersten Öffnen von Beitragen im selben Besuch; einmal ausgeblendet,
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
  nein: 'Ausblenden',
  neinLabel: 'Hinweis ausblenden',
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
  installieren: true,
  ja: 'Installieren',
  nein: 'Ausblenden',
  neinLabel: 'Hinweis ausblenden',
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
 * angemeldet „Selbst beitragen“ (Geschwaetzigkeit 09.12.2026). Neue Texte sind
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
        text: 'Das sind fertige Antworten. Die Bewertung oben rechts zeigt, wie gut sie sind.',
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
    // Ohne Konto zeigt starten() die Vorschau auf /mit-konto (17.11.). Nie von selbst (Einführung
    // A+, 12.12.2026): angeboten in Hilfe und Menü (bis 15.12.2026 auch als Band auf Beitragen)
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
        // Das Ziel ist die Zeile zum Aufklappen, die Kacheln darunter sind zugeklappt (15.12.2026)
        text: 'Unter „Direkt verfassen“ antwortest du auf eine Aussage, die dir oft begegnet, dann hat die nächste Person die Antwort gleich zur Hand.',
        ziel: anker('kommentar-schreiben'),
        seite: { pfad: '/contribute' },
      },
      {
        titel: 'Weiterschreiben',
        symbol: 'edit_note',
        text: 'Passt eine Antwort fast, nimm sie über ⋮ und „Weiterschreiben“ als Vorlage für deine Fassung, schneller als von vorn.',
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
    name: 'Rundgang Fundstücke',
    titel: 'Fundstücke',
    fuer: 'angemeldet',
    schritte: [
      {
        titel: 'Fundstück ablegen',
        symbol: 'move_to_inbox',
        text: 'Braucht etwas eine Antwort, leg es hier ab – ein Link oder ein Satz reicht.',
        ziel: anker('einwerfen'),
        seite: { pfad: '/fangkorb' },
      },
      {
        titel: 'In einem Satz sagen',
        symbol: 'filter_alt',
        // Dieser und der nächste Text nennen den Ablauf, nicht die Karte: Im Stapel zeigen beide auf
        // dieselbe Karte, und die kann gerade nach dem Satz oder nach der Antwort fragen
        text: 'Erst bringt jemand den Fund in einem Satz auf den Punkt.',
        ziel: [anker('tab-destillieren'), anker('fangkorb-liste')],
        zielImStapel: anker('fangkorb-liste'),
        seite: { pfad: '/fangkorb' },
      },
      {
        titel: 'Antwort schreiben',
        symbol: 'edit',
        text: 'Dann wird aus dem Satz eine fertige Antwort, die alle über die Suche finden.',
        ziel: [anker('tab-ausformulieren'), anker('fangkorb-liste')],
        zielImStapel: anker('fangkorb-liste'),
        seite: { pfad: '/fangkorb' },
      },
      {
        titel: 'Weitermachen',
        symbol: 'touch_app',
        // Passt zum Stapel (eine Karte, nichts anzutippen) und zur Liste; im Stapel stehen eigene Fundstücke vorn
        text: 'Mach bei einem Fundstück weiter – du musst nichts allein fertig machen.',
        ziel: anker('fangkorb-liste'),
        seite: { pfad: '/fangkorb' },
      },
      {
        titel: 'Deine Funde',
        symbol: 'filter_list',
        text: 'Mit „Nur meine“ siehst du, was aus deinen Funden wurde.',
        ziel: anker('nur-meine'),
        nichtImStapel: true,
        seite: { pfad: '/fangkorb' },
      },
    ],
  },
  fortschritt: {
    id: 'fortschritt',
    name: 'Rundgang Fortschritt und Teams',
    titel: 'Fortschritt und Teams',
    fuer: 'angemeldet',
    // Was davon da ist, hängt am Spielgefühl: Fehlt ein Reiter, zeigt der Schritt auf die Seite
    schritte: [
      {
        titel: 'Deine Punkte',
        symbol: 'stars',
        text: 'Hier stehen deine Punkte; hinter ⓘ steht, wofür es welche gibt.',
        ziel: [anker('punkte'), anker('fortschritt')],
        seite: { pfad: '/fortschritt' },
      },
      {
        titel: 'Rangliste',
        symbol: 'leaderboard',
        text: 'Spielst du mit, stehst du hier in der Rangliste der Saison.',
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
  'richtung-finden': {
    id: 'richtung-finden',
    name: 'Rundgang Finden',
    titel: 'Finden',
    nurWegweiser: true,
    // Kurz aus „Antwort finden“ (Entwurf Wegweiser 17.12.2026): Ziel-Karte, Kopieren, Abstimmen
    schritte: [
      {
        titel: 'Heute im Netz',
        symbol: 'campaign',
        text: 'Oben steht, was gerade oft im Netz auftaucht. Hol dir die Antwort dazu.',
        ziel: [anker('start-ziel'), anker('startsuche')],
        seite: { pfad: '/search' },
        nurFuer: 'angemeldet',
      },
      {
        titel: 'Aussage eingeben',
        symbol: 'search',
        text: 'Das Beispiel steht schon drin. Tipp auf „Antwort finden“.',
        tun: 'Antwort finden',
        ziel: `${anker('startsuche')} .search-form`,
        tunZiel: '.search-button',
        seite: { pfad: '/search' },
        vorbelegen: STARTBEISPIEL,
        nurFuer: 'besucher',
      },
      {
        titel: 'Antwort kopieren',
        symbol: 'content_copy',
        text: 'Kopieren legt die Antwort in deine Zwischenablage. Du fügst sie nur noch unter dem Post ein.',
        ziel: `${anker('treffer')} ${anker('kopieren')}`,
        seite: BEISPIEL_TREFFER,
        ohneTreffer: {
          titel: 'Noch keine Antwort',
          symbol: 'edit',
          text: 'Hierzu ist noch nichts drin – mit Konto schreibst du hier die erste Antwort.',
          ziel: `${anker('keine-treffer')} app-nicht-dabei`,
        },
      },
      {
        titel: 'Abstimmen',
        symbol: 'thumb_up',
        text: '👍 zeigt anderen, was wirkt. Abstimmen geht mit Konto.',
        ziel: `${anker('treffer')} ${anker('bewerten')}`,
        seite: BEISPIEL_TREFFER,
        nurMitTreffern: true,
      },
    ],
  },
  'richtung-ueben': {
    id: 'richtung-ueben',
    name: 'Rundgang Üben',
    titel: 'Üben',
    nurWegweiser: true,
    // Häppchen, Spickzettel, Fortschritt (neu, statt „Fortschritt und Teams“)
    schritte: [
      {
        titel: 'Dein Häppchen',
        symbol: 'sports_score',
        text: 'Oben steht jetzt dein Häppchen: in einer Minute üben, wie du gut antwortest.',
        ziel: [anker('start-ziel'), anker('startsuche')],
        seite: { pfad: '/search' },
      },
      {
        titel: 'Spickzettel',
        symbol: 'description',
        text: 'Was du übst, sammelt dein Spickzettel; er steht nur in deinem Browser.',
        ziel: [anker('start-ziel'), anker('startsuche')],
        seite: { pfad: '/search' },
      },
      {
        titel: 'Fortschritt',
        symbol: 'eco',
        text: 'Unter „Fortschritt“ siehst du, was du geschafft hast.',
        ziel: [anker('fortschritt-nav'), ZUR_HILFE],
        nurFuer: 'angemeldet',
      },
      {
        titel: 'Mit Konto mitmachen',
        symbol: 'person_add',
        text: 'Mit Konto siehst du, was du geschafft hast, und schreibst eigene Antworten.',
        ziel: [anker('anmelden'), ZUR_HILFE],
        nurFuer: 'besucher',
      },
    ],
  },
  'richtung-mitschreiben': {
    id: 'richtung-mitschreiben',
    name: 'Rundgang Mitschreiben',
    titel: 'Mitschreiben',
    fuer: 'angemeldet',
    nurWegweiser: true,
    // Hier gebraucht, Fundstücke, „+“; ohne Konto öffnet die Perle die Vorschau (WegweiserComponent)
    schritte: [
      {
        titel: 'Hier wirst du gebraucht',
        symbol: 'edit_note',
        text: 'Oben steht jetzt immer, was gerade eine Antwort braucht.',
        ziel: [anker('start-ziel'), anker('startsuche')],
        seite: { pfad: '/search' },
      },
      {
        titel: 'Fundstücke',
        symbol: 'move_to_inbox',
        text: 'Unter „Fundstücke“ liegt, was andere gefunden haben. Mach bei einem weiter.',
        ziel: [anker('fundstuecke'), ZUR_HILFE],
      },
      {
        titel: 'Selbst schreiben',
        symbol: 'add_circle',
        text: 'Mit „+“ schreibst du selbst eine Antwort oder legst ein Fundstück ab.',
        ziel: anker('beitragen'),
      },
    ],
  },
  moderation: {
    id: 'moderation',
    name: 'Rundgang Moderation',
    titel: 'Moderation',
    fuer: 'admin',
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

/** Welcher Rundgang zu welcher Perle des Wegweisers gehört. */
export const RICHTUNG_RUNDGANG = {
  finden: 'richtung-finden',
  ueben: 'richtung-ueben',
  mitschreiben: 'richtung-mitschreiben',
} as const satisfies Record<string, RichtungRundgangId>;
