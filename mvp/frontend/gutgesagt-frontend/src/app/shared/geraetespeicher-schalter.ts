import { InjectionToken } from '@angular/core';

/**
 * Schalter für Einträge, die die App auf dem Gerät der Person speichert und deren
 * Zulässigkeit nach § 25 TDDDG noch geprüft wird. Andere Funktionen legen ihre
 * Schalter in diese Datei.
 */

/**
 * Merker der angezeigten Meilensteine im localStorage (#351). Nach § 25 TDDDG geprüft am
 * 13.11.2026: fester Schlüssel ohne Angaben über die Person, gelöscht bei jedem An- und
 * Abmelden. Auf false: kein Zugriff auf den Speicher dafür, keine Meilenstein-Hinweise
 * und kein Absatz dazu in der Datenschutzerklärung.
 */
export const MEILENSTEIN_MERKER_AKTIV = true;

/** Derselbe Schalter zum Einspritzen, damit Tests beide Stellungen prüfen können. */
export const MEILENSTEIN_MERKER = new InjectionToken<boolean>('MEILENSTEIN_MERKER', {
  providedIn: 'root',
  factory: () => MEILENSTEIN_MERKER_AKTIV,
});

/**
 * Hinweis „Gut gesagt als App“ auf iPhone und iPad (14.11.2026): ein Merker im
 * localStorage, dass er ausgeblendet wurde, ohne Angaben über die Person, nur auf diesen
 * Geräten im Browser und erst mit „Ausblenden“ geschrieben. Als Komfortfunktion nach
 * § 25 Abs. 2 Nr. 2 TDDDG ohne Einwilligung. Der Absatz dazu in der
 * Datenschutzerklärung steht nur, solange der Schalter an ist; das Einschalten ist eine
 * Änderung an der Erklärung. Auf false: kein Zugriff auf den Speicher dafür, kein
 * Hinweis und kein Absatz.
 * Seit 18.11.2026 nutzt auch der Knopf „Installieren“ in Chrome und Edge (Android und
 * Computer) denselben Merker. Der Absatz nennt bisher nur iPhone und iPad: Vor dem
 * Einschalten muss er auch diese Browser nennen (eigenes Ticket, Rechtstext).
 */
export const HOME_HINWEIS_MERKER_AKTIV = false;

export const HOME_HINWEIS_MERKER = new InjectionToken<boolean>('HOME_HINWEIS_MERKER', {
  providedIn: 'root',
  factory: () => HOME_HINWEIS_MERKER_AKTIV,
});

/**
 * Liste „Zuletzt von dir genutzt“ in „Meine Beiträge“ (Rundgang 28.11., zuletzt-genutzt.ts):
 * die Nummern der zuletzt kopierten oder geteilten Antworten, höchstens zehn, mit dem
 * Tag, im localStorage, nur angemeldet.
 * Prüfvermerk: Jura 28.11.2026, § 25 Abs. 2 Nr. 2 TDDDG, Löschzeitpunkte siehe oben:
 * beim Abmelden, beim nächsten Anmelden, beim Widerruf der Art.-9-Einwilligung und mit
 * „Liste leeren“; Einträge über 14 Tage verwirft das Lesen. Ohne Schalter „Zuletzt
 * genutzte merken“ (Entscheidung @BanSe 28.11.2026). Auf false: kein Lesen und Schreiben
 * dafür, keine Liste und kein Absatz in der Datenschutzerklärung; das Entfernen beim An-
 * und Abmelden und beim Widerruf läuft auch dann, als Aufräumen (nur removeItem).
 */
export const ZULETZT_GENUTZT_MERKER_AKTIV = true;

export const ZULETZT_GENUTZT_MERKER = new InjectionToken<boolean>('ZULETZT_GENUTZT_MERKER', {
  providedIn: 'root',
  factory: () => ZULETZT_GENUTZT_MERKER_AKTIV,
});

/**
 * Wegmarken auf dem Gerät (28.11.2026): „Erste Antwort gepostet“ und „Neugier befriedigt“
 * merkt sich nur der Browser, unter dem festen Schlüssel „gutgesagt-wegmarken-geraet“
 * (shared/wegmarken-geraet/wegmarken-geraet.ts), ohne Kennung und ohne Prüfwert. Geschrieben
 * nur für Angemeldete mit Spielgefühl ab „Nur für mich“; gelöscht beim An- und Abmelden, bei
 * Spielgefühl „Aus“ und beim Widerruf der Art.-9-Einwilligung. Als Komfortfunktion nach
 * § 25 Abs. 2 Nr. 2 TDDDG geprüft am 28.11.2026. Auf false: kein Speicherzugriff dafür
 * (außer dem Aufräumen mit removeItem, wie beim Meilenstein-Merker), kein Medaillon, kein
 * Hinweis nach „Ja, gepostet“ und kein Absatz in der Datenschutzerklärung; den Moment nach
 * dem Rundgang gibt es dann nur noch ohne Vermerk.
 */
export const WEGMARKEN_GERAET_AKTIV = true;

/** Derselbe Schalter zum Einspritzen, damit Tests beide Stellungen prüfen können. */
export const WEGMARKEN_GERAET = new InjectionToken<boolean>('WEGMARKEN_GERAET', {
  providedIn: 'root',
  factory: () => WEGMARKEN_GERAET_AKTIV,
});

/**
 * Kontern-Häppchen (haeppchen/haeppchen-geraet.ts): Spickzettel (die geübten Regeln),
 * welche Arten diese Woche geübt sind und der Stand nach „Später“, nur im Browser unter dem
 * festen Schlüssel „gutgesagt-haeppchen“, ohne Kennung, ohne Konto, ohne Tipp-Verlauf. Nur
 * wirksam mit dem Schalter „haeppchen“, der bis zur Kurzprüfung (§ 25 Abs. 2 Nr. 2 TDDDG)
 * und dem DSE-Satz aus bleibt (einschalt_hinweis). Auf false: kein Lesen und Schreiben
 * dafür; das Häppchen läuft dann ohne Spickzettel-Zahl und ohne „Später“.
 */
export const HAEPPCHEN_GERAET_AKTIV = true;

export const HAEPPCHEN_GERAET = new InjectionToken<boolean>('HAEPPCHEN_GERAET', {
  providedIn: 'root',
  factory: () => HAEPPCHEN_GERAET_AKTIV,
});

/**
 * Neu-Punkt am Plus (Persona-Test P56, UX zu #947): Am Handy erklärt er sich einmal von
 * selbst. Mit Merker heißt einmal „insgesamt“: ein Vermerk im localStorage unter dem festen
 * Schlüssel NEU_HINWEIS_SCHLUESSEL, Wert „1“, ohne Angaben über die Person, wie die Vermerke
 * des Rundgangs (rundgang-merker.ts). Die Datenschutzerklärung zählt dort „fünf Vermerke“:
 * Vor dem Einschalten braucht es die Kurzprüfung (§ 25 Abs. 2 Nr. 2 TDDDG) und den
 * angepassten Absatz (eigenes Ticket, Rechtstext). Auf false: kein Lesen und Schreiben
 * dafür; die Erklärung kommt dann einmal je App-Start.
 */
export const NEU_HINWEIS_MERKER_AKTIV = false;

export const NEU_HINWEIS_MERKER = new InjectionToken<boolean>('NEU_HINWEIS_MERKER', {
  providedIn: 'root',
  factory: () => NEU_HINWEIS_MERKER_AKTIV,
});
