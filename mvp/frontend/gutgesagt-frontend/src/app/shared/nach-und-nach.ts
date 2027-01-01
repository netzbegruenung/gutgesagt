import { Injectable, signal } from '@angular/core';

/**
 * Schalter „Nach und nach entdecken“ (GLOSSARY.md; kleine Fassung, Maintainer 23.12.2026). Er
 * wirkt an drei Stellen: Begrüßung auf der Startseite nach der ersten Einwilligung, zugeklapptes
 * „Direkt verfassen“ beim ersten Mitschreiben, Punkte erst nach der ersten Übung. Alles nur
 * Anzeige, nichts gespeichert.
 */
export const NACH_UND_NACH_SCHALTER = 'nach_und_nach';

/**
 * Merker für die Begrüßung: Die erste Einwilligung setzt ihn, die einfache Startseite liest ihn
 * beim Aufbau und setzt ihn beim Verlassen zurück. Er lebt nur im Arbeitsspeicher dieses Tabs
 * (kein Gerätespeicher, kein Server); nach einem Neuladen ist die Startseite wieder voll.
 */
@Injectable({ providedIn: 'root' })
export class ErsteBegruessung {
  readonly anstehend = signal(false);
}
