---
status: accepted
---

# Offene Team-Einladung befristet am neuen Konto

Ergänzt [ADR 0006](0006-eigener-realm-zaehler-statt-zuordnung.md). Dauerhaft steht weiter nicht am Konto, über welche Einladung es entstand. Befristet, bis zur Antwort und höchstens 14 Tage, hängen an einem Konto, das beim Einlösen eines Teamlinks neu angelegt wird, **offene Team-Einladungen** (eine oder mehrere). So kommt nach der Anmeldung die Frage „Ins Team?“ auf jedem Gerät, ohne dass die Person den Teamlink noch einmal öffnen muss (Entscheidung des Maintainers, 26.12.2026).

Solange ein solcher Eintrag offen ist, verbindet er Konto und Einladung, bei einem Team nach Gruppe also mit der Gruppe (Art. 9 DSGVO). Deshalb:

- gespeichert werden nur Konto-Kennung, Code der Einladung und Ablauftag (Tabelle `offene_team_einladungen`), kein Teamname und kein Zeitpunkt; das Team wird bei jeder Frage von der Einladung gelesen;
- im Admin-Bereich wird der Eintrag nicht angezeigt (auch nicht im Probelauf „Konten zusammenführen“, der ihn mit umzieht), kein Export, keine Statistik, keine Zeile im Log, und er zählt in keiner Teamzahl und bei keiner Nummer; wer die Datenbank betreibt, könnte ihn technisch lesen;
- der Code steht in keiner Anfrage im Pfad, weil Pfade mit Adresse und Zeit protokolliert werden;
- nur neu angelegte Konten; an ein vorhandenes Konto wird nichts geschrieben, und Antwort und Zähler sind in beiden Fällen gleich;
- gelöscht bei Ja, bei Nein, nach Ablauf, wenn sich die Frage erübrigt (Einladung abgeschaltet oder ohne Team, Schalter `teams` aus, schon Mitglied) und mit dem Konto.

Ein Ja zu einer offenen Einladung zählt nicht als zweite Einlösung. Rechtsgrundlage ist Art. 6 Abs. 1 lit. b DSGVO; die Einwilligung ins Team bleibt davon getrennt und kommt erst mit dem Ja.

## Considered Options

- Zufallszeichen im Browser statt Eintrag am Konto (Beitrittsmarke): kein Kontobezug, aber in einem anderen Browser kommt keine Frage, und das erneute Öffnen des Teamlinks zählt ein zweites Mal.
- Rücksprung über den Link der Keycloak-Mail: datensparsamer, aber technisch ungeprüft, und wer die Mail nicht bis zum Ende durchklickt, würde nicht gefragt.
- Den Eintrag auch an vorhandenen Konten anlegen: Eine fremde Person könnte damit einem bestehenden Konto einen Gruppenbezug anhängen.

## Consequences

Wer schon ein Konto hat und einen Teamlink ohne Anmeldung einlöst, wird wie bisher nur im selben Browser gefragt (Eintrag mit Code, drei Tage), und ein Ja zählt ein zweites Mal. Das gilt auch für einen zweiten Teamlink, den jemand vor der ersten Anmeldung mit derselben Adresse einlöst: Das Konto besteht dann schon. Am neuen Konto liegt deshalb über das Einlösen höchstens ein Eintrag; das Datenmodell trägt mehrere. „Jetzt beenden“ an der Einladung stoppt offene Einträge nicht, „Abschalten“ tut es.

- Lässt sich der Eintrag beim Einlösen nicht schreiben, gelingt das Einlösen trotzdem; dann wird trotz der Ankündigung im Formular nur über den Browser-Eintrag gefragt.
- Auch ein neu angelegtes Konto kann zu einer fremden Adresse gehören; der Eintrag verfällt dann nach höchstens 14 Tagen, das unbenutzte Konto nach etwa 33 Tagen.
- Zwei Geräte: Sagt eines Nein und das andere danach auf der noch offenen Frage Ja, zählt dieser Beitritt wie ein normaler angemeldeter Beitritt oder scheitert, wenn die Einladung aufgebraucht ist.
- Abschalten löscht die offene Einladung beim nächsten Abruf endgültig; ein späteres Wiedereinschalten bringt die Frage nicht zurück.
- Bei einem Team nach Gruppe kann der befristete Eintrag als Angabe nach Art. 9 DSGVO gelesen werden, und vor dem Ja gibt es dafür keine Einwilligung. Der Maintainer hat dieses Restrisiko am 26.12.2026 angenommen, für alle Teams gleich und mit der Frist von 14 Tagen; es trägt die Netzbegrünung.
