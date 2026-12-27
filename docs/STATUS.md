# Stand – Gut gesagt

Kurze Lageseite. Stand: **14.12.2026**. Planung und offene Aufgaben stehen in den
[Meilensteinen auf Forgejo](https://git.verdigado.com/Netzbegruenung/gutgesagt/milestones),
die Richtung in [`ROADMAP.md`](./ROADMAP.md) und [`VISION.md`](./VISION.md). Diese Seite nennt
Versionen nur mit Datum; wer die laufende Version braucht, liest sie frisch nach.

## Was getaggt ist (Stand 14.12.2026)

- Letztes Release: **v1.1.2**, getaggt am 13.12.2026; **v1.0.0** am 01.12.2026
  ([Releases](https://git.verdigado.com/Netzbegruenung/gutgesagt/releases)). Welchen Stand
  die Produktion pinnt, steht nicht hier, sondern im Deployment (siehe unten).
- Kernweg: Finden → Kopieren → Wirkung. Auf Treffer, Beitrag und Varianten hat die Antwort zum
  Kopieren das Wort (Bühne, seit 14.12.2026); die Einladung zum Konto kommt erst nach dem
  Kopieren.
- Umfang: Suche ohne Anmeldung, Beiträge (Antwort, Hintergrundinfo, Bild, Post), Fundstücke
  ablegen und „In einem Satz sagen“, Melden und Moderation, Teams, Spielgefühl mit Erfolgen
  vorn und Offenem nur grau, Häppchen, Merkliste, Admin-Bereich mit Kennzahlen und zwölf Schaltern
  (Schalter-Diäten 14.12. und 19.12.2026, dazu `uebung_wunsch`, `uebung_einreichen`, `fortschritt_zeile`, `formular_reiter`, `themen_gemeinsam`, `mehr_auswertung` und `nach_und_nach`; `k_erster_weg` und `wege_monatsdeckel` sind seit dem 23.12.2026 fest eingebaut (der erste Weg mit Not-Aus); sechs Release-Schalter und sechs Instanz-Optionen, Stand 27.12.2026, Liste in [`ARCHITECTURE.md`](./ARCHITECTURE.md)), Anmeldung über
  Keycloak mit eigener Zustimmung zu Nutzungsbedingungen und Art.-9-Einwilligung.
- Vision, Mission und die vier Verhaltensregeln (14.12.2026) stehen in
  [`VISION.md`](./VISION.md); sichtbare Begriffe folgen dem Wörterbuch
  `scripts/sichtbare-woerter.txt`.

## Umgebungen

- **Test:** https://gutgesagt-test.netzbegruenung.de – folgt `:main`, Ausrollen von Hand.
- **Produktion:** https://gutgesagt.netzbegruenung.de – pinnt ein Release (`:X.Y.Z`) per
  Digest; Ablauf in [`DEPLOYMENT.md`](./DEPLOYMENT.md).

## Offen (Stand 14.12.2026, Details in den Meilensteinen)

1. Startbestand auf Produktion (#288), Altbestand im Zugriffslog bereinigen (#315).
2. Rechtliches: Prüfliste und DSB-Fragen (#296), AV-Vertrag (#506), Tagespseudonym (#495),
   Log-Frist (#485), Folgenabschätzung für Punkte und Ranglisten (#374); offene Punkte der
   Rechtstexte in [`rechtstexte-luecken/`](./rechtstexte-luecken/).
3. Das Launch-Ticket #419 ist noch offen, obwohl v1.0.0 seit dem 01.12.2026 getaggt ist.

Wie der Erfolg nach dem Launch gemessen wird: [`BILANZ.md`](./BILANZ.md).
