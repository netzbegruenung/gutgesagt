---
status: accepted
---

# Spickzettel fürs Lernen, Merkliste für Inhalte: zwei Reiter, Spickzettel nur im Gerät

Der Spickzettel bekommt einen festen Ort: den Reiter „Spickzettel“ in „Meine Beiträge“ (Entscheidung des Maintainers 09.12.2026). Er sammelt, was die Person in Kontern-Häppchen gelernt hat. Zu jeder Regel zeigt er die Masche und die beste Antwort des Häppchens („So klingt das“), die sich kopieren lässt. Mit „Wiederholen“ deckt man bis zu fünf Karten wie Karteikarten auf. Eine Regel kommt wie bisher automatisch hinein, sobald ein Häppchen geschafft ist.

Spickzettel und Merkliste bleiben getrennt. Der Spickzettel ist Lernen: gepflegter Übungstext aus den Häppchen. Die Merkliste („Gemerkt“) ist Inhalt: Beiträge anderer, die die Person sich vorgemerkt hat. Aus dem Spickzettel führt ein Link zum Reiter „Gemerkt“. Grund: Für die Person sind das zwei verschiedene Dinge. Zusammengelegt hätten die Merkliste einen neuen Zweck und der Spickzettel ein Konto gebraucht.

Welche Regeln im Spickzettel stehen, weiß weiter nur der Browser (`gutgesagt-haeppchen`, gelöscht beim Abmelden, Jura 08.12.2026). Masche und beste Antwort holt der Reiter mit `GET /api/v1/haeppchen/regeln`. Diese Liste enthält Regel, beste Antwort und Masche aller freigegebenen Häppchen bis heute, ohne die Aussage selbst, und ist für alle gleich. Der Browser schickt nicht mit, welche Regeln er hat; die Zuordnung geschieht im Browser. Damit entstehen keine neuen Daten zur Person, und weder der Eintrag im Browser noch die Datenschutzerklärung ändern sich.

## Considered Options

- Spickzettel und Merkliste zu einem Ort zusammenlegen (Klickdummy 09.12., Variante A): ein Verb, aber Lernen und Inhalte vermischt. Häppchen-Regeln im Konto wären neue Art.-9-nahe Daten.
- Masche und Antwort mit in den Browser-Eintrag schreiben: ein Abruf weniger, ändert aber, was der Browser speichert (Datenschutzerklärung, Jura).
- Den Spickzettel ins Konto übernehmen: geht auch auf anderen Geräten, braucht aber neue Daten je Konto. Das ist als Frage an Jura gerichtet und kommt erst danach.

## Consequences

Auf einem anderen Gerät oder nach dem Abmelden ist der Spickzettel leer. Sollen gemerkte Antworten „passend zur Masche“ erscheinen, braucht es eine Zuordnung von Beiträgen zu Maschen. Die gibt es heute nicht, deshalb gibt es vorerst nur den Link. Wiederholen speichert nichts und bringt keine Punkte (ADR 0004, „Wiederholen bringt nichts“).
