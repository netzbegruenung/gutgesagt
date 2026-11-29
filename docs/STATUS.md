# Stand – Gut gesagt

Kurze Lageseite. Stand: **29.11.2026**. Planung und offene Aufgaben stehen in den
[Meilensteinen auf Forgejo](https://git.verdigado.com/Netzbegruenung/gutgesagt/milestones),
die Richtung in [`ROADMAP.md`](./ROADMAP.md) und [`VISION.md`](./VISION.md). Diese Seite nennt
Versionen nur mit Datum; wer die laufende Version braucht, liest sie frisch nach.

## Was live ist (Stand 29.11.2026)

- Letztes Release: **v0.9.17**, getaggt am 28.11.2026
  ([Releases](https://git.verdigado.com/Netzbegruenung/gutgesagt/releases)); die Produktion
  war am 29.11.2026 auf diesen Stand gepinnt.
- Phase: interner Launch (Meilenstein „Interner Launch (v0.9)“) für Mitglieder von
  Netzbegrünung; öffentlicher Launch mit v1.0.0 folgt nach der juristischen Prüfung.
- Umfang: Suche ohne Anmeldung, Beiträge (Kommentar, Hintergrundinfo, Bild, Post), Einwurf,
  Fangkorb und Destillieren, Melden und Moderation, Admin-Bereich mit Kennzahlen,
  Anmeldung über Keycloak mit eigener Zustimmung zu Nutzungsbedingungen und Art.-9-Einwilligung.

## Umgebungen

- **Test:** https://gutgesagt-test.netzbegruenung.de – folgt `:main`, Ausrollen von Hand.
- **Produktion:** https://gutgesagt.netzbegruenung.de – pinnt ein Release (`:X.Y.Z`) per
  Digest; Ablauf in [`DEPLOYMENT.md`](./DEPLOYMENT.md).

## Nächste Schritte (Stand 29.11.2026, Details in den Meilensteinen)

1. Interner Launch abschließen: Startbestand auf Produktion (#288), Altbestand im
   Zugriffslog bereinigen (#315).
2. Rechtliches vor dem öffentlichen Launch: Prüfliste und DSB-Fragen (#296), AV-Vertrag (#506),
   Tagespseudonym (#495), Log-Frist (#485), Folgenabschätzung für Punkte und Ranglisten (#374);
   offene Punkte der Rechtstexte in [`rechtstexte-luecken/`](./rechtstexte-luecken/).
3. Launch-Release v1.0.0 (#419).

Wie der Erfolg nach dem Launch gemessen wird: [`BILANZ.md`](./BILANZ.md).
