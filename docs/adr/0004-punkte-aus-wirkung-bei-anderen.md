---
status: accepted
---

# Punkte gibt es für die Wirkung bei anderen, nicht für Menge

Punkte, Ranglisten und Meilensteine entstehen aus dem, was andere mit einem Beitrag tun: Nutzung durch andere (der Hauptanteil), Zustimmung durch andere und abgeschlossene Quests. Ein Beitrag, den niemand nutzt, bringt keine Punkte, auch nicht fürs Schreiben. Grund ist, dass Ranglisten ausdrücklich gewollt sind, aber Masse und Schärfe belohnen würden, wenn schon das Anlegen zählte: Der Bestand würde voller und schlechter, und das Ziel, Unentschiedene mitzunehmen, ginge verloren.

Damit die Punkte nicht zu fälschen sind, zählt eine Nutzung für Punkte höchstens einmal je Person (bei Besuchern je Sitzung), Beitrag und Tag. Eigene Nutzung und Nutzung durch Startkonten zählen nicht, Startkonten sammeln selbst keine. Ablehnung zieht nichts ab, damit niemand gezielt nach unten drückt. Gesperrte oder endgültig entfernte Beiträge verlieren ihre Punkte, und Punkte für Quest-Beiträge gibt es erst, wenn der Beitrag drei Tage ohne Sperre steht. Auffällige Muster, etwa zwei Konten, die sich gegenseitig nutzen, sehen Admins als Hinweis; eine Automatik straft niemanden ab.

## Drei Stufen (Ergänzung 28.10.2026)

Damit auch Neue sofort eine Rückmeldung sehen, gibt es Punkte in drei Stufen:

- **Tun** bringt kleine Punkte, gedeckelt je Tag: ein gespeicherter Beitrag, ein Einwurf, der ausformuliert wird (für die einwerfende Person). Ein Beitrag zählt erst, wenn er drei Tage ohne Sperre steht. Bewerten bringt keine Punkte, damit Stimmen ein echtes Signal bleiben (überholt, siehe Ergänzung 20.11.2026).
- **Explizite Aufgaben** (abgeschlossene Quests) bringen mehr, ebenfalls gedeckelt.
- **Wirkung bei anderen** (Nutzung, Zustimmung) bringt die großen Punkte und bleibt der Hauptanteil.

Unterstützungsarbeit ohne eigene Nutzung (Einwerfen, Destillieren, Fangkorb) erkennen zusätzlich Meilensteine an. Gewichte und Deckel stehen in der Konfiguration.

## Besucher ohne Sitzung (Ergänzung 30.10.2026, #446)

Die Sitzung, über die oben Nutzungen von Besuchern entdoppelt werden, gibt es seit #446 nicht mehr: Der Browser trägt keine Kennung, und Nutzungsereignisse halten keine fest. Wie Nutzungen von Besuchern für Punkte entdoppelt werden, ist damit offen und wird mit der Punktezählung entschieden. Das Tagespseudonym wäre ein Kandidat; es müsste dann an der Nutzung gespeichert werden, was die Datenschutzerklärung heute ausschließt.

## Entdoppelung ohne gespeicherte Nutzung (Ergänzung 05.11.2026, #352)

Entschieden mit der Punktezählung (PR #476, BanSe/todo#266): Besucher werden über ihr Besuchermerkmal entdoppelt, angemeldete Personen über ihre Kennung. An der Nutzung wird dafür weder Kennung noch Tagespseudonym gespeichert, sondern nur ein Prüfwert für den laufenden Tag, gebildet mit einem eigenen Schlüssel, der nur im Arbeitsspeicher liegt; die Muster-Hinweise vergleichen ebenso Paar-Prüfwerte mit dem Fensterschlüssel. Preis: Nach einem Neustart zählt eine Nutzung am selben Tag ein zweites Mal, und ein Muster beginnt neu. Bestand von vor der Umstellung, der keine Sitzung trägt, zählt je Beitrag und Tag einmal.

## Ranglisten nur mit Zustimmung (Ergänzung 05.11.2026)

Ranglisten erscheinen nur bei Personen, die ausdrücklich zugestimmt haben. Die Zustimmung ist freiwillig, nichts ist vorbelegt, und sie lässt sich jederzeit widerrufen. Meilenstein-Abzeichen, die anderen sichtbar sind, brauchen ebenfalls eine gesonderte Zustimmung. Grund: Schon die Teilnahme an einer Rangliste verrät eine politische Haltung (DSGVO Art. 9), und Ranglisten zeigen anderen nur den Anzeigenamen. Die Entscheidung steht in `docs/VISION.md` und `docs/DSFA.md`. Der Satz in Consequences unten ist entsprechend ersetzt.

## Abzeichen am Anzeigenamen (Ergänzung 09.11.2026, #351)

Die gesonderte Zustimmung für sichtbare Meilenstein-Abzeichen ist gebaut, als eigene Einwilligung neben der Art.-9-Einwilligung (GLOSSARY.md „Zustimmung zur Sichtbarkeit“): einmal gefragt ab dem ersten erreichten Meilenstein, zwei gleichwertige Knöpfe, nichts vorbelegt, jederzeit änderbar, ein Nein wirkt sofort. Andere sehen nur die Zahl der erreichten Meilensteine neben dem Anzeigenamen, nur Angemeldete. Die Zahl wird nicht gespeichert, sondern im Arbeitsspeicher alle 15 Minuten neu berechnet, weil sie an jeder Karte jeder Suche hängt. Eine Wartezeit wie bei den Punkten fürs Tun gilt nicht, weder #351 noch `docs/VISION.md` verlangen sie: Die meisten Meilensteine entstehen aus Nutzung und Zustimmung anderer. Der Meilenstein „10 Einwürfe anderer ausformuliert“ ist eigenes Tun; er bringt aber keine Punkte, zählt nur Einwürfe anderer mit nicht gesperrtem Beitrag, eine Sperre nimmt ihn sofort weg, und andere sehen nur die Gesamtzahl. Wie die Punkte bleibt alles hinter Schaltern aus, bis die DSFA beschlossen ist (`docs/DSFA.md`).

## Wegmarken für eigenes Tun (Ergänzung 13.11.2026, #351, Entscheidung Maintainer)

Neben den Meilensteinen für die Wirkung bei anderen und für Unterstützungsarbeit gibt es Wegmarken (Art `weg`) für das eigene Tun: den ersten Einwurf, den ersten Beitrag, der heute sichtbar und mindestens drei Tage alt ist, und den ersten Kommentar, den eine Aussage als Antwort führt. Grund: Bisher brachte der erste Einwurf gar nichts, weder Punkte noch Meilenstein, weil alles an der Wirkung bei anderen oder an zehnfachem Tun hing. Wegmarken sieht nur die Person selbst. Sie bringen keine Punkte, zählen nicht für das Abzeichen am Anzeigenamen und nicht für die Krone und lösen die Frage nach der Zustimmung zur Sichtbarkeit nicht aus; so zeigt die Zahl am Namen weiter Anerkennung durch andere (`docs/DSFA.md` V22) und die Krone bleibt selten. Keine Serien, kein Countdown, nichts verfällt, keine Erinnerungen: Ein neu erreichter Meilenstein wird direkt nach dem eigenen Tun genannt; was schon angezeigt wurde, merkt sich nur der Browser unter einem festen Schlüssel ohne Angaben über die Person. Der Vermerk wird bei jedem Anmelden und beim Abmelden gelöscht (§ 25 TDDDG, geprüft 13.11.2026); nach dem Anmelden gilt alles bis dahin Erreichte still als gesehen, sodass nichts zweimal genannt wird. Der Preis: Ein zwischen zwei Anmeldungen erreichter Meilenstein, etwa eine Zustimmung, bekommt keinen Hinweis und steht nur in „Meine Beiträge“. Jeder Meilenstein hat einen sprechenden Namen, einen Untertitel mit Redewendung, eine kurze Beschreibung und ein Bild, das sich je Meilenstein austauschen lässt. Wie alles hier bleibt es hinter `punkte_aktiv`.

## Bewerten bringt kleine Punkte (Ergänzung 20.11.2026, Entscheidung Maintainer)

Bisher brachte Bewerten keine Punkte, damit Stimmen ein echtes Signal bleiben („Drei Stufen“ oben). Abstimmen wirkte damit am Anfang vergebens: Die Güte zählt Stimmen erst ab drei verschiedenen Stimmenden (DSFA, M5), nach der ersten Stimme tat sich nichts Sichtbares. Jetzt bringt jede Stimme zu einem fremden Beitrag einen kleinen Punkt fürs Tun (`punkte_bewertung`, Standard 1), je Tag eigens gedeckelt (`punkte_deckel_bewertungen_je_tag`, Standard 3) und getrennt vom Deckel für Beiträge und Einwürfe. Die Richtung zählt nicht: „Nicht hilfreich“ bringt so viel wie „hilfreich“, damit Punkte keine Richtung belohnen. Stimmen zu eigenen sichtbaren Beiträgen zählen nicht, eine zurückgenommene Stimme fällt weg, gezählt wird der Tag ihrer letzten Änderung; wer eine alte Stimme umdreht, verschiebt sie damit auf heute, mehr als der Tagesdeckel kommt so nicht zusammen. Stimmen zu gesperrten Beiträgen zählen mit (bekannte Lücke, klein unter dem Deckel). Dazu kommt die Wegmarke „Erste 10 Bewertungen“; wie alle Wegmarken zählt sie nicht fürs Abzeichen. Das Signal der Stimmen bleibt geschützt, weil drei Punkte am Tag kaum zum Massenklicken reizen und die großen Punkte weiter aus der Wirkung bei anderen kommen. Die Sätze „Bewerten bringt keine Punkte“ oben sind damit überholt.

## Nutzung ohne Anmeldung gedeckelt (Ergänzung 26.11.2026, Entscheidung Maintainer)

Ohne Anmeldung ist eine eigene Kopie nicht zu erkennen, und das Besuchermerkmal wechselt mit Handynetz, WLAN oder VPN: Wer abgemeldet die eigenen Beiträge kopierte, bekam je Anschluss 10 Punkte je Beitrag und Tag, ohne Deckel (Gamification-Check 26.11., Befund 9). Jetzt zählt eine Nutzung ohne Anmeldung nur dann entdoppelt, wenn sie einen von höchstens drei Plätzen je Beitrag und UTC-Tag belegt (`punkte_nutzung_ohne_anmeldung_je_tag`, Standard 3, also höchstens 30 Punkte). Die Plätze sind Prüfwerte aus Beitrag, Tag und Platznummer, ohne Merkmal der Besuchenden (Bedingung Jura, § 25 TDDDG) und ohne geheimen Schlüssel, damit der Deckel auch einen Neustart am selben Tag übersteht: Die Kappung gilt für alle zusammen, egal von wem. Weil die Plätze an der Entdoppelung hängen, zählt „Diese Woche oft genutzt“ Nutzungen ohne Anmeldung ebenso höchstens dreimal je Beitrag und Tag. Angemeldete Nutzung bleibt ungedeckelt, eigene Kopien erkennt dort die Kennung.

## Zwei Wegmarken nur auf dem Gerät (Ergänzung 28.11.2026, Entscheidung Maintainer, Jura-Kurzprüfung)

Zwei Momente hatten bisher keine Wegmarke: das erste „Ja, gepostet“ und ein Rundgang bis zum letzten Schritt. Der Server kann sie nicht rechnen, und das soll so bleiben: „Ja, gepostet“ hält absichtlich nicht fest, wer gemeldet hat (nur ein HMAC-Prüfwert der Woche mit Schlüssel im Speicher, `services/gepostet_service.py`), die Datenschutzerklärung verspricht, dass sich die Meldung nicht auf die Person zurückführen lässt, und den Rundgang sieht der Server gar nicht. Deshalb gibt es „Erste Antwort gepostet“ und „Neugier befriedigt“ nur im Browser: eine Liste der erreichten Kennungen unter dem festen Schlüssel `gutgesagt-wegmarken-geraet`, ohne Kennung der Person und ohne Prüfwert (§ 25 Abs. 2 Nr. 2 TDDDG, Not-Aus `WEGMARKEN_GERAET` in `shared/geraetespeicher-schalter.ts`). Geschrieben und als Medaillon „auf diesem Gerät“ in „Meine Beiträge“ gezeigt wird nur, wenn die Person angemeldet ist und das Spielgefühl ab „Nur für mich“ an ist; „Erste Antwort gepostet“ erst nach erfolgreichem `POST /users/me/gepostet` mit Konto, nie auf dem Weg ohne Konto; „Neugier befriedigt“ nur nach „Fertig“ am letzten Schritt, nicht beim Beenden. Ohne Anmeldung oder Spielgefühl kommt nach dem Rundgang nur einmal je Besuch ein kleiner Moment (Keim wie bei „Lücke zu!“, ohne Ton), gespeichert wird nichts; „Ja, gepostet“ ohne Spielgefühl löst gar nichts aus. Gelöscht wird der Eintrag wie der Meilenstein-Merker beim An- und Abmelden, bei Spielgefühl „Aus“ und beim Widerruf der Art.-9-Einwilligung. Die beiden bringen keine Punkte, zählen nicht fürs Abzeichen, nicht für die Rangliste und nicht für die Teamsumme und gehen in keinen Server-Aufruf und nicht in den Merker der gesehenen Meilensteine. Der Preis: Auf einem anderen Gerät oder nach dem Abmelden fehlen sie, und wer zwischen zwei Anmeldungen postet, holt sie erst beim nächsten Mal; das ist gewollt, denn eine Wegmarke ist es nicht wert, „Ja, gepostet“ personenbezogen zu speichern.

## Considered Options

- Punkte für jede Tätigkeit in voller Höhe (Schreiben, Einwerfen, Bewerten): am einfachsten, belohnt aber Menge statt Qualität. Übernommen ist nur die gedeckelte Form (siehe „Drei Stufen“).
- Keine Ranglisten, nur persönliche Meilensteine: kein Wettbewerb um Masse, verschenkt aber den Antrieb, den Ranglisten nach den Testsessions haben.
- Abzug für Ablehnung: macht Punkte zum Ziel von Absprachen gegen Einzelne.

## Consequences

Der Zähler an der Karte darf weiter jede Nutzung zählen, die Punkte brauchen aber eine eigene, entdoppelte Zählung. Die Gewichte stehen in der Konfiguration, nicht im Code. Ranglisten zeigen Anzeigenamen; die Datenschutzerklärung braucht dafür einen Abschnitt, und die Teilnahme an Ranglisten braucht die Zustimmung der Person (siehe Ergänzung vom 05.11.2026).
