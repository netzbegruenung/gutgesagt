/** Ein Thema aus der festen Liste (domain/themen.json im Backend). */
export interface Thema {
    /** Was an der Aussage gespeichert wird. */
    schluessel: string;
    /** Die Anzeige. */
    name: string;
    /**
     * Pfad eines SVG unter public/, etwa „themen/klima.svg“: rein dekorativ, der Name
     * steht immer daneben. Einzige Quelle ist domain/themen.json im Backend.
     */
    motiv?: string;
}

export interface ThemenResponse {
    themen: Thema[];
    /** Ob Themenvorschlaege (#401) an sind; fehlt bei aelteren Diensten (dann aus). */
    vorschlaege?: boolean;
}

export interface ThemenZuordnenRequest {
    statement_id: string;
    themen: string[];
    /** „Themen gemeinsam zuordnen“: als eigene Wahl abgeschickt, mit dem Hinweis zum Speichern. */
    wahl?: boolean;
}

export interface ThemenZuordnenResponse {
    statement_id: string;
    themen: Thema[];
    /** Nur mit „Themen gemeinsam zuordnen“. */
    stimme?: ThemenStimme;
}

export interface ThemaZahl extends Thema {
    anzahl: number;
}

/** Die eigene Wahl; `andere` (ohne Namen) ist erst nach ihr gefüllt. */
export interface ThemenStimme {
    meine: string[];
    andere: ThemaZahl[];
    /** Die eigene Aussage: Hier wählen nur andere. */
    eigene: boolean;
    /** Startkonto: Seine Wahl wird nicht gespeichert. */
    startkonto?: boolean;
}

/** GET /api/v1/statement/themen/stimme; aktiv false: Schalter themen_gemeinsam aus. */
export interface ThemenStimmeResponse {
    aktiv: boolean;
    themen: Thema[];
    stimme?: ThemenStimme;
}

export interface AussageMitThemen {
    statement_id: string;
    statement_text: string;
    themen: Thema[];
    /** Ob die Zuordnung von Hand ins Testset geht; Aussagen aus Suchanfragen nicht. */
    im_testset: boolean;
    /** Sichtbare Antworten; die ohne Thema stehen danach geordnet. Fehlt bei aelteren Diensten. */
    antworten?: number;
    /** Themen vom Wartungsskript, noch nicht von Hand gesetzt: nicht im Testset. Fehlt bei aelteren Diensten. */
    vorgeschlagen?: boolean;
}

export interface AussagenMitThemenResponse {
    aussagen: AussageMitThemen[];
}

/** Eine Zeile des Testsets, ohne Autor, Kennung und Zeitpunkt. */
export interface ThemenZuordnung {
    statement_id: string;
    text: string;
    themen: string[];
    zuordnungsart: string;
}

export interface ThemenTestsetResponse {
    zuordnungen: ThemenZuordnung[];
}

/** Themenvorschlaege (#401): Text und wie viele hoechstens (Aussage 3, Einwurf 2). */
export interface ThemenVorschlagRequest {
    text: string;
    hoechstens: number;
}

export interface ThemenVorschlagResponse {
    /** Die vorgeschlagenen Schluessel, das naechste zuerst. */
    themen: string[];
}

/** Eine Aussage ohne Thema fuer die Themen-Runde. */
export interface AussageZumSortieren {
    statement_id: string;
    statement_text: string;
    antworten: number;
}

/** GET /api/v1/statement/themen/sortierrunde; aktiv false: Schalter sortierrunde aus. */
export interface SortierrundeResponse {
    aktiv: boolean;
    aussagen: AussageZumSortieren[];
    /** true: Nach diesen kommen noch weitere ohne Thema (nachladen mit größerem ab). */
    weitere?: boolean;
}

export interface SortierrundeZuordnenResponse {
    statement_id: string;
    /** Die Themen, die die Aussage jetzt hat. */
    themen: Thema[];
    /** false: Jemand war schneller, die Aussage hatte schon Themen. */
    uebernommen: boolean;
    /** Nur mit „Themen gemeinsam zuordnen“. */
    stimme?: ThemenStimme;
}
