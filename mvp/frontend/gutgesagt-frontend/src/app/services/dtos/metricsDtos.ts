
//TODO: Evaluate usage of camel case and transformation in the backend




// GetMetrics

/** Zuwachs zur Bestandszahl (Basisfunktion, ohne Schalter); null nach einem Fehler, fehlt bei älterem Server. */
export interface ZuwachsDto {
    /** Neue Kommentare der letzten 7 Tage, genau, nur ab 3 */
    neu_7_tage: number | null;
    /** Tag (JJJJ-MM-TT, deutsche Zeit) des neuesten Kommentars, nur unter 3 neuen */
    zuletzt_ergaenzt: string | null;
}

export interface GetMetricsResponse {
    content_count: number;
    statement_count: number;
    commentary_count: number;
    reference_count: number;
    zuwachs?: ZuwachsDto | null;
}


// Suchen ohne Treffer (nur Admins)

// Text der Aussage, auf der die Suchanfragen gelandet sind; bewusst ohne ID.
export interface SucheOhneTreffer {
    text: string;
    anzahl: number;
}

export interface SuchenOhneTrefferResponse {
    wochen: number;
    /** Verschiedene Personen, ab denen eine Aussage erscheint (nicht Suchen). */
    mindestanzahl: number;
    suchanfragen: SucheOhneTreffer[];
}

/** Ein Muster-Hinweis (#352): zwei Konten, die sich innerhalb von sieben Tagen gegenseitig genutzt haben. */
export interface MusterHinweis {
    konto_a: string;
    name_a: string | null;
    konto_b: string;
    name_b: string | null;
    /** Woran das Muster auffiel: gegenseitig genutzt oder einander zugestimmt (muster_stimmen). */
    art?: 'nutzung' | 'zustimmung';
    /** Tage mit gegenseitiger Nutzung bzw. Zustimmung. */
    tage: number;
    erster_tag: string;
    letzter_tag: string;
}

export interface MusterHinweiseResponse {
    /** Ohne eingeschaltete Punkte entstehen keine Hinweise. */
    aktiv: boolean;
    frist_tage: number;
    hinweise: MusterHinweis[];
}

// Bilanz (nur Admins, #467): Kennzahlen je Kalenderwoche, ohne Zielwerte.
// null heisst unbekannt, nicht 0.

export interface BilanzWoche {
    /** Montag der Woche (UTC), JJJJ-MM-TT. */
    woche_ab: string;
    /** Tage der Woche bis heute; unter 7 nur in der laufenden. */
    tage: number;
    suchen: number;
    /** K1 Personen pro Tag, die suchen: verschiedene Tagespseudonyme je Tag, Wochenmittel. */
    personen_pro_tag: number;
    /** K2 Nutzungen der Woche (Nutzungsereignisse). */
    nutzungen: number | null;
    /** K3 Anteil der Suchen ohne Treffer, in Prozent. */
    anteil_ohne_treffer: number | null;
    /** H Nutzungen je Suche: Nutzungen geteilt durch Suchen der Woche. */
    nutzungen_je_suche: number | null;
}

// Nordstern (#643, nur Admins): je Kalenderwoche verschiedene Personen mit Konto, die nach
// dem Kopieren „Ja, gepostet“ gemeldet haben; Meldungen ohne Konto getrennt, nie addiert.
export interface GepostetWoche {
    /** Montag der Woche (UTC), JJJJ-MM-TT. */
    woche: string;
    personen: number;
    meldungen_ohne_konto: number;
    /** Geübte Kontern-Häppchen der Woche (#935), reine Summe ohne Personenbezug; fehlt bei älteren Diensten. */
    haeppchen_geuebt?: number;
}

export interface GepostetResponse {
    aktiv: boolean;
    ohne_konto_aktiv: boolean;
    woechentlich: GepostetWoche[];
}

export interface BilanzResponse {
    wochen: number;
    /** Die laufende Woche zuerst. */
    woechentlich: BilanzWoche[];
}

/** Dieselben Kennzahlen je UTC-Tag; null heisst unbekannt, nicht 0. */
export interface BilanzTag {
    /** UTC-Tag, JJJJ-MM-TT. */
    tag: string;
    /** Heute: der Tag läuft noch. */
    unvollstaendig: boolean;
    suchen: number;
    /** Verschiedene Tagespseudonyme des Tages. */
    personen: number;
    nutzungen: number | null;
    anteil_ohne_treffer: number | null;
    nutzungen_je_suche: number | null;
}

export interface BilanzTageResponse {
    tage: number;
    /** Heute zuerst. */
    taeglich: BilanzTag[];
}

// Admin-Dashboard der Bilanz: Teamlinks und Wiederkehr beim Häppchen-Üben, nur Summen.

/** Ein Link: Name (Team, sonst Notiz), Zähler und bei Teamlinks Eintritte je Tag, ältester zuerst. */
export interface Teamlink {
    name: string;
    ist_team: boolean;
    einloesungen: number;
    plaetze: number;
    /** false: abgeschaltet, abgelaufen oder aufgebraucht */
    aktiv: boolean;
    /** Eintritte ins Team je UTC-Tag, gilt für alle Links desselben Teams; null bei reinen Kontolinks */
    eintritte: number[] | null;
}

export interface TeamlinksResponse {
    tage: number;
    links: Teamlink[];
}

export interface HaeppchenWiederkehrResponse {
    wochen: number;
    /** false: Häppchen-Punkte sind aus, nichts messbar */
    aktiv: boolean;
    /** Abgeschlossene Wochen (Montag, Europe/Berlin), älteste zuerst; unter 5 ohne Zahl (V28) */
    woechentlich: { woche: string; personen: number | null; unter_schwelle: boolean }[];
    /** Konten, die in mindestens zwei Wochen des Zeitraums geübt haben; null unter 5 */
    mehrfach: number | null;
    mehrfach_unter_schwelle: boolean;
}

/** Neue Einträge einer Kalenderwoche (Montag, UTC); nur Zahlen. */
export interface Wochenzahl {
    woche_ab: string;
    laeuft: boolean;
    beitraege: number;
    einwuerfe: number;
    saetze: number;
    haeppchen: number;
}

export interface WochenzahlenResponse {
    /** Die laufende Woche zuerst. */
    wochen: Wochenzahl[];
}

/** Ein Vorgang an einem UTC-Tag: wie oft begonnen und abgeschlossen. */
export interface VorgangTag {
    tag: string;
    vorgang: string;
    angefangen: number;
    fertig: number;
}

export interface VorgaengeResponse {
    /** false: Zählschalter aus. */
    aktiv: boolean;
    zeilen: VorgangTag[];
}

/** Neue Einträge eines UTC-Tags; nur Zahlen. */
export interface Tageszahl {
    tag: string;
    laeuft: boolean;
    beitraege: number;
    einwuerfe: number;
    saetze: number;
    /** null: an dem Tag nicht je Tag gezählt. */
    haeppchen?: number | null;
}

export interface TageszahlenResponse {
    /** Der heutige Tag zuerst. */
    tage: Tageszahl[];
}

/** Eine Eintrittswoche (oder mehrere zusammen); gerundet, null heißt unter 5. */
export interface Einstiegszeile {
    von: string;
    bis: string;
    zugestimmt: number | null;
    eingewilligt: number | null;
    beigetragen: number | null;
    mehrtaegig: number | null;
    wieder: number | null;
    wieder_offen: boolean;
    median_tage: number | null;
}

export interface EinstiegResponse {
    aktiv: boolean;
    /** Erster ausgewerteter Montag. */
    ab?: string | null;
    zeilen: Einstiegszeile[];
}
