# Löschkonzept (Art. 17 DSGVO)

> **Noch keine erprobte Prozedur.** Produktion läuft, mit Anmeldung über die Netzbegrünung
> und mit Beta-Zugängen (`docs/DEPLOYMENT.md`, `docs/STATUS.md`); spätestens mit dem internen Start
> (`v0.9.0`) legen echte Personen Konten, Beiträge, Stimmen und Meldungen an, auch Daten nach
> Art. 9. Ab dann ist jedes Löschverlangen zu erfüllen, und dieses Konzept ist der Weg dafür.
> Wie viele Konten und Daten es in Produktion schon gibt, steht nicht im Repo (**offen**).
> Ein Codepfad, der eine Person mit Konto löscht, fehlt. Es gibt nur vier Teilwege: das
> Einzellöschen von Feedback im Admin-Dashboard (unter „Feedback“), „Angaben löschen“ für
> Meldende (`POST /api/v1/moderation/melder/angaben-loeschen`, unter „Fristen“, Meldungen),
> den Löschauftrag nach dem Widerruf der Art.-9-Einwilligung (unter „Löschauftrag nach dem
> Widerruf“) und das automatische Löschen nie benutzter Konten aus Einladungen (#538, unter
> „Fristen“). Was
> hier sonst steht, sind Handkommandos gegen PostgreSQL und Qdrant. Sie sind aus dem
> Code hergeleitet und gegen ein leeres Dev-System gelesen, der PostgreSQL-Teil
> zusätzlich gegen Testdaten geprüft (`tests/integration/test_loeschkommando.py`), der
> Qdrant-Teil gegen eine Collection im Speicher und gegen einen echten Qdrant
> (`tests/unit/services/test_beitraege_anonymisieren.py`,
> `tests/integration/test_beitraege_anonymisieren_qdrant.py`), aber
> **nie an echten Daten gelaufen**. Wer sie zum ersten Mal ausführt, macht vorher ein Backup und
> protokolliert jede Zeilenzahl mit.

## Ausgangspunkt

Alles hängt am Wert des Headers `X-User`. Das BFF setzt ihn ausschließlich aus dem
Claim `sub`, ersatzweise `NameIdentifier` (`BFF/Program.cs:659`, `ClaimUtilities.GetUserId`,
aufgerufen in `BFF/Proxy/IdentityHeaderTransform.cs:79`).
Mit Keycloak ist das die Keycloak-UUID, bei einem Beta-Zugang aus `managed-users.json`
(Direktanmeldung; nach dem Umzug in den Realm, #488, nur noch in der Entwicklung) dessen
`userId` (`user-001`). **Vorher prüfen, welche Form die
Umgebung benutzt** — die Kommandos sind identisch, nur der eingesetzte Wert nicht.

## Zwei Wege, einen Beitrag zu löschen

- **Der Autor löscht** (`DELETE /api/v1/content/{id}`, „Beitrag löschen“ in „Meine
  Antworten“): Der Beitrag bekommt nur den Zustand „gelöscht“
  (`services/content/beitrag_loeschen_service.py`). Er verschwindet aus Suche, Ansicht,
  Listen, Bestandszählern und „Meine Antworten“, bleibt aber gespeichert, damit Verknüpfungen und
  Stimmen nicht ins Leere zeigen. Nur die Verweise der Aussagen auf ihn (Antwortvorschläge)
  gehen weg, damit eine Aussage ohne weiteren Beitrag nicht mehr als beantwortet zählt.
  Scheitert das, bleibt der Beitrag sichtbar und der Autor bekommt einen Fehler mit der Bitte,
  es erneut zu versuchen; wie beim Admin-Weg unten räumt erst der zweite Versuch fertig auf.
  Das ist **kein Löschen im Sinne von Art. 17**: Text und
  Kennung stehen weiter in Qdrant, bis die Frist für gelöschte Beiträge (30 Tage, unter
  „Fristen“) abläuft. Ein Löschantrag erfasst gelöschte Beiträge deshalb
  genauso wie sichtbare und gesperrte; der Lauf in Schritt 3 filtert nur nach der Kennung,
  nicht nach dem Zustand.
- **Ein Admin entfernt endgültig**
  (`DELETE /api/v1/moderation/content/{content_type}/{id}`): Der Punkt ist danach aus
  Qdrant weg, mit ihm seine Stimmen (`votes`), das „ausformuliert in“ der Einwürfe
  zu ihm (`raw_input_content_links`) und die Einträge in Merklisten (`merkliste`, #758); offene Meldungen zu ihm stehen danach auf
  bearbeitet, bearbeitete und abgewiesene behalten ihre Entscheidung. Das ist der Weg
  für Schritt 3, wenn ein Text die Person erkennbar macht, und sonst für nichts:
  Gemeldete Beiträge sperrt ein Admin, statt sie zu entfernen. Denselben Weg nimmt die
  Frist für gelöschte Beiträge (unten).

## Ablauf

**Vorab: Durchsicht.** Vor Schritt 1 unter „Moderation“, „Löschaufträge“ beim Antrag nachsehen: Ohne
„Bestätigt am …“ (oder mit neuen Texten seither) die Texte dort ansehen und ganz löschen, was die
Person erkennbar macht ([Selbstbedienung](#selbstbedienung-was-soll-ganz-weg)). Die Skripte unten
prüfen das nicht, und nach Schritt 2 ist am Antrag nichts mehr zu sehen. Bei einem Antrag per Mail
zuerst den Antrag anlegen (unten), dann durchsehen.

**Vorab: Sitzung beenden.** Vor allem anderen, damit die Person zwischen den Schritten
nichts Neues anlegt. Das BFF prüft bei jeder Anfrage mit Anmelde-Cookie, ob das Konto noch
besteht (`BFF/Services/KontoPruefung.cs`), und weist das Cookie sonst ab und löscht es:

- **Beta-Zugang, solange er in `managed-users.json` steht:** Die `userId` notieren (Schritt
  1 bis 3 brauchen sie als Kennung), dann den Eintrag aus `mvp/config/managed-users.json`
  entfernen (Details unter Schritt 4). Nach dem Umzug in den Realm (#488) ist er ein Konto
  im Realm wie eines aus einer Einladung.
- **Netzbegrünung-Login und Konto aus einer Einladung:** Die Kennung als eigene Zeile in
  `geloeschte-konten.txt` im Konfigurationsverzeichnis des BFF eintragen
  (`GELOESCHTE_KONTEN_PATH`, Standard `/config/geloeschte-konten.txt`; im Dev-Stack `mvp/config/`, gitignoriert). Zeilen mit
  `#` und Leerzeilen zählen nicht. Das Cookie trägt keine Tokens, deshalb kann das BFF
  Keycloak nicht selbst fragen; das Löschen in Keycloak (Schritt 4) allein beendet die
  Sitzung nicht.
- **Nach dem Umstellen der Kennungen auf den Realm** (`docs/KEYCLOAK_REALM.md`,
  „Kennungen umstellen“) hat ein Mitglied der Netzbegrünung zwei Kennungen: die im Realm
  und die alte, die im Realm am Konto als Kennung beim Identity Provider `netzbegruenung`
  steht. Ein Cookie mit der alten weist das BFF ab, weil es aus dem alten Realm stammt
  (`BFF/Services/AnmeldeAussteller.cs`); vor dieser Prüfung galt es bis zu 14 Tage nach dem
  Umstellen der BFF, und was die Person darunter anlegte, trägt die alte. Deshalb weiter
  beide Kennungen in `geloeschte-konten.txt` eintragen und Schritt 1 bis 3 für beide ausführen.

Beide Dateien liest das BFF spätestens nach fünf Minuten neu
(`BFF/Services/ManagedUserService.cs:16`, `BFF/Services/GeloeschteKontenService.cs`), nach
einem Neustart sofort; also danach das BFF neu starten. Ob es die Liste liest, zeigt die
Zeile „Loaded N deleted accounts from …“ im BFF-Log, eine abgewiesene Sitzung die Zeile
„Session of user … ended“ mit dem Pseudonym der Kennung. Der Eintrag in
`geloeschte-konten.txt` wird überflüssig, sobald zweierlei 14 Tage zurückliegt: der
Neustart, nach dem das BFF ihn gelesen hat, und das Löschen des Keycloak-Kontos
(Schritt 4). Ab dann kann kein Cookie mehr gelten, denn ohne Anfrage läuft es nach 14
Tagen ab, und jede Anfrage seit dem Neustart wurde abgewiesen. Dann wieder entfernen.
Solange das Keycloak-Konto besteht, kann sich die Person neu anmelden; die Liste weist
dann jede folgende Anfrage ab, nach dem Entfernen nicht mehr.

1. **Sitzungskennung sichern.** `content_reports` ist die einzige Zeile im System,
   die `reported_by_user_id` und `reported_by_session_id` nebeneinander führen kann
   (geschrieben bis #446). Nur über sie sind die `usage_events` einer Person
   erreichbar. Seit #446 gibt es keine Sitzungskennung mehr: Neue Meldungen und neue
   `usage_events` tragen keine, der Schritt findet also nur noch ältere Zeilen.
   Anonyme offene Meldungen tragen stattdessen ein Tagespseudonym; es hat keinen
   Bezug zu einem Konto und wird beim Abschluss der Meldung gelöscht.
2. **PostgreSQL.** `usage_events` (über die Sitzungen aus Schritt 1), `votes` und
   `content_reports` löschen (ein von der Person gemeldeter, inzwischen gesperrter
   Beitrag bleibt über die Moderationsansicht „Gesperrt“ erreichbar);
   `reviewed_by`, `raw_input_content_links.created_by` und `einwurf_ziele.created_by`
   auf `NULL` setzen statt löschen — die Zeilen gehören inhaltlich anderen;
   in `sperren` `autor` und `widerspruch` sowie `gesperrt_von` und `geprueft_von` auf
   `NULL` setzen — die Sperre bleibt, solange der Beitrag gesperrt ist (#448);
   `themen_stimmen` der Person löschen (geltende Themen bleiben ohne Kennung);
   `raw_inputs` der Person löschen (CASCADE räumt deren Links, Themen, Ziele und die Sätze daran mit
   ab); in **Sätzen an fremden Einwürfen** (`raw_input_drafts`) und in
   `raw_inputs.destilled_by` die Kennung ersetzen (unten); die Zeile in
   `users` (Anzeigename), die in `gesehene_nutzung` (Stände für „Seit deinem
   letzten Besuch“, nur Zählerstände) und die in `art9_einwilligungen` (jede Art.-9-Einwilligung mit
   Zeitpunkt und Wortlaut, auch widerrufene; #489), die in `art9_ohne_einwilligung` („ohne
   Einwilligung weiter“ mit dem Wortlaut, PR #670), in `abzeichen_sichtbarkeit` (jede
   Antwort auf die Frage nach der Sichtbarkeit der Abzeichen, auch ein Nein; #351), in
   `punkte_einwilligung` (jede Antwort auf die Einwilligung „Punkte und Meilensteine“, auch
   ein Widerruf; #351), in `rangliste_einwilligung` (jede Antwort auf die Einwilligung zur
   Rangliste samt Wahl des Anzeigenamens und Ranglistenname, auch ein Nein; #793), in
   `rangliste_einladung` (Vermerke der früheren Einladungskarte; die Migration
   `2026-12-16-rangliste-einladung-leeren.sql` löscht sie für alle, neue entstehen nicht), in
   `update_mail_einwilligung` (jede Antwort auf „Neuigkeiten per Mail“, auch ein Widerruf über
   den Abmeldelink; Update-Mail), in
   `spielgefuehl` (jede Antwort auf die Frage „Spielgefühl“ samt Stufe, Namenswahl und
   Ranglistenname, auch „Aus“), in `nutzungsbedingungen_zustimmungen` (jede Zustimmung zu den
   Nutzungsbedingungen in der App mit Zeitpunkt und Stand), in `team_mitgliedschaften` (jede
   Mitgliedschaft in einem Team samt Kennung des Wortlauts und Zeitpunkt der Einwilligung), in
   `team_oeffentlich` (die Antwort auf „Team öffentlich am Namen zeigen“), in `blockierungen`
   (wen die Person blockiert und wer sie blockiert hat), in `uebung_wuensche` (die Stimme
   „Das will ich“), in `uebung_einreichungen` (alle eigenen eingereichten Übungen; wer über
   fremde entschieden hat, `entschieden_von`, auf `NULL`), in `merkliste`
   (gemerkte Beiträge mit Zeitpunkt, #758), in `spickzettel` (Spickzettel im Konto: Häppchen
   und Tag, kein Text), in `auswertung_widerspruch` (Widerspruch gegen die Auswertung für
   Admins, Art. 21 Abs. 6) und die in
   `loeschauftraege` (offene und erledigte Löschaufträge nach einem Widerruf)
   löschen; in `loeschantraege` (der Löschantrag) die Kennung herausnehmen und `erledigt_am`
   setzen, mit neuer ID und nur den Tagen (der Nachweis bleibt, siehe „Konto löschen in der App“); in `einstellungen` die Kennung eines Admins (`geaendert_von`) auf `NULL` setzen,
   der Wert bleibt; ebenso jeden Muster-Hinweis
   (`muster_hinweise`, #352), der die Person nennt. Der Anzeigename steht **nur dort** — weder in Qdrant
   noch in `raw_inputs` noch im Log —, die Karten lesen ihn beim Ausliefern dazu und
   zeigen nach Schritt 3 „ehemalige Person“.

   **Sätze an fremden Einwürfen bleiben stehen**, nur der Personenbezug geht: Jeder
   Satz bekommt statt der Kennung einen eigenen Platzhalter `ehemalige-person-<UUID>`,
   und zu jedem Platzhalter legt das Kommando eine Zeile in `users` mit dem Anzeigenamen
   „ehemalige Person“ an — so steht es im Fangkorb. Ein Platzhalter je Satz statt eines
   gemeinsamen, weil der eindeutige Index `(raw_input_id, user_id)` zwei Sätze mit
   derselben Kennung am selben Einwurf nicht zulässt (zwei gelöschte Personen am selben
   Einwurf) und weil so auch nichts die Sätze einer Person untereinander verbindet.
   Eine Freigabe für die Startseite (Satz-Feed, `startseite_freigabe_am`,
   `startseite_wortlaut`) wird dabei geleert, ebenso beim Löschauftrag nach einem
   Widerruf (schon der Widerruf selbst hebt sie auf); Sperren der Moderation an Sätzen der
   Person (`startseite_sperren`) gehen ganz. `destilled_by` bekommt den Platzhalter des eigenen Satzes; hat die Person ihren Satz
   inzwischen geleert, einen eigenen, ohne Zeile in `users` — kein Codepfad zeigt einen
   Namen zu `destilled_by`. Verknüpfungen auf
   den Satz (`raw_input_content_links.draft_id`) bleiben gültig, weil die Zeile bleibt.
   Das gilt gleich, ob die Person selbst oder jemand anderes mit ihrem Satz ausformuliert
   hat (Ausformulieren mit fremdem Satz, seit 28.11.2026): Die Verknüpfung zeigt weiter auf
   die Zeile, angezeigt wird „ehemalige Person“. Wird ein Satz geleert, setzt
   `ON DELETE SET NULL` die `draft_id` der Verknüpfung auf `NULL`; geht der Einwurf, löscht
   `CASCADE` die Verknüpfung selbst. Beides unabhängig davon, wer ausformuliert hat.
   Platzhalter, deren Satz nicht mehr existiert (Sätze früher Gelöschter an den eben
   gelöschten Einwürfen der Person), räumt das Kommando aus `users` ab.
3. **Qdrant.** Beiträge werden **anonymisiert, nicht gelöscht.** `original_author`,
   `last_modified_by`, `authors[].name` und `edit_history[].editor` bekommen den
   Platzhalter `ehemalige-person`; Karten und Detailansichten zeigen dazu wie im
   Fangkorb „ehemalige Person“. Anders als bei den Sätzen ist es ein gemeinsamer
   Platzhalter für alle Gelöschten und ohne Zeile in `users`: Den Namen setzt der
   Dienst selbst (`services/anzeigename_service.py`), und ein gemeinsamer Wert
   verbindet nichts, was nicht alle Gelöschten teilen. Damit bleiben
   Antwortvorschläge, Referenzen und Nutzungszähler intakt und der Personenbezug ist
   trotzdem weg. Kniff, „Darum wirkt’s“ (intern `lernpunkte`) und Kopiervorlage eines Posts (Anregungen, #804)
   gehören zum Beitrag und bleiben wie sein Text. **Gelöscht wird nur,
   wo der Text selbst die Person erkennbar macht** — das ist eine Einzelfallprüfung,
   kein Filterlauf.

   **Vor Schritt 4: Bestätigung per Mail** (Art. 12 Abs. 3 DSGVO, Jura 10.12.2026). Eine
   kurze Mail an die bestätigte Adresse aus dem Realm: „Dein Konto bei Gut gesagt ist
   gelöscht.“ Jetzt, weil es die Adresse nach Schritt 4 nicht mehr gibt:
   `docker exec -i gutgesagt-semantic-search python - <kennung> < loeschung_bestaetigen.py`
   (`mvp/scripts/manual/loeschung_bestaetigen.py`, Aufruf in dessen README). Die Mail danach
   nicht aufbewahren: Das Skript legt keine Kopie ab und nennt die Adresse weder in der
   Ausgabe noch im Log; landet eine Kopie oder eine Antwort im Postfach des Absenders, sie
   löschen. Ohne bestätigte Adresse (etwa ein Beta-Zugang aus `managed-users.json`) geht
   keine Mail; dann ohne sie weiter. Bei zwei Kennungen (nach dem Umstellen auf den Realm)
   die Kennung im Realm nehmen, nur sie hat eine Adresse.
4. **Konto.** Keycloak-Konto im Realm löschen, bzw. Eintrag aus
   `mvp/config/managed-users.json` entfernen, falls nicht schon vorab geschehen, und das
   BFF neu starten (Cache 5 min, `BFF/Services/ManagedUserService.cs:16`). Die Datei ist
   **nicht mehr eingecheckt** (`.gitignore:19`); getrackt ist nur
   `managed-users.example.json`. Was bis zur Umbenennung in `b993b0c4` darin stand, bleibt in der Git-Historie
   (`git log --follow -- mvp/config/managed-users.example.json`).
   Die Platzhalter sind als `userId` gesperrt: Einen Beta-Zugang mit `ehemalige-person`
   oder `ehemalige-person-…` lässt das BFF nicht zu und protokolliert einen Fehler
   (`BFF/Services/ManagedUserService.cs:128`).
   Steht die Kennung im **Archiv der Keycloak-Zeitpunkte** (unten), dort ihre Zeile löschen:
   `sed -i '/^<kennung>,/d' /opt/gutgesagt-archiv/nb-zeitpunkte-keycloak.txt`.

## Selbstbedienung: „Was soll ganz weg?“

Vor dem Ende des Widerrufs und vor dem Löschantrag zeigt die App der Person ihre **eigenen Texte**
mit vollem Wortlaut (`/einwilligung/texte`, `GET /api/v1/konto/inhalte`): Beiträge (auch gesperrte
und selbst gelöschte), Aussagen, Herkünfte samt Notiz, Sätze an fremden Einwürfen, erschienene
Übungen; Einwürfe und nicht erschienene Einreichungen nur zum Ansehen, sie gehen in jedem Fall.
Sie hakt an, was ganz gelöscht wird, nichts ist vorausgewählt. Bleibt etwas stehen, braucht es ihr
eigenes Pflichthäkchen (ausdrückliche Einwilligung, Art. 6 Abs. 1 lit. a, Art. 9 Abs. 2 lit. a
DSGVO; Wortlaut in `eigene-texte.texte.ts`, Fassung `LOESCH_FASSUNG`). `POST
/api/v1/konto/inhalte/loeschen` löscht die Auswahl **sofort und endgültig** (nicht der 30-Tage-Weg
der Autorin); fremde IDs werden abgelehnt, bevor etwas geschieht. Gelingt alles, hält
`loesch_bestaetigungen` fest: Kennung, Anlass (`widerruf` oder `konto`), Fassung, Zeitpunkt, Zahl
gelöschter und behaltener Texte und je behaltenem Text einen Prüfwert (bis zum Ausführen). Scheitert
ein Teil, gilt nichts als bestätigt; der Versuch ist wiederholbar.

- **Aussage ganz löschen:** auch wenn andere darauf geantwortet haben; deren Antworten bleiben,
  ohne die Aussage.
- **Herkunft ganz löschen:** verschwindet samt Notiz aus den eigenen Beiträgen. Nennen auch andere
  sie (eine Herkunft je Adresse), bleiben deren Verweise und Notizen; an der Herkunft bleibt nur die
  Adresse, ohne Kennung und eigene Notiz.
- **Erschienene Übung ganz löschen:** auch das Häppchen aus der Einreichung geht.
- **Merklisten anderer:** Der Eintrag bleibt und zeigt „Ein gemerkter Beitrag ist nicht mehr da
  (gelöscht oder gesperrt).“ Was andere kopiert oder weitergeschrieben haben, bleibt deren Text.

**Durchsicht** von Hand braucht es nur **ohne bestätigte Auswahl**, und zwar **vor** dem Ersetzen
der Kennung: Anträge per Mail, abgebrochene oder übersprungene Fälle, vor diesem Stand angelegte
Aufträge, Texte, die seit der Bestätigung neu oder geändert sind. Unter „Moderation“,
„Löschaufträge“ steht je Auftrag und Antrag „Bestätigt am …“ oder „Ohne Bestätigung der Person:
erst durchsehen“; „Texte ansehen“ zeigt alle Texte mit „Ganz löschen“ je Text. Ausführen und
„Erledigt“ gehen ohne Bestätigung erst nach dem Ansehen (`durchgesehen`, sonst 409).
`person_loeschen.sql` verlangt dieselbe Erklärung als Variable `pruefung` (unter „Kommandos“) und
bricht ohne sie ab. Im Zweifel
wird gelöscht. Beim Ausführen entsteht ein **Vermerk ohne Kennung** (`loesch_vermerke`: Tag, Anlass,
`bestaetigt` oder `durchgesehen`, Zahl ganz gelöschter Texte), 365 Tage. Über den Löschauftrag desselben Tages kann er zuordenbar sein; beide werden nach 365 Tagen gelöscht.

Die Zustimmung zum Rest lässt sich widerrufen: Die Person schickt Link oder Text an die
Kontaktadresse (zuordnen lässt er sich dann nicht mehr), ein Admin entfernt ihn.

## Konto löschen in der App (Löschantrag)

Seit Dezember 2026 (App-Stores: Apple 5.1.1(v), Google Play „Kontolöschung“) beantragt eine
Person die Löschung selbst: „Konto löschen“ auf den Datenschutz-Einstellungen
(`/einwilligung#konto-loeschen`, auch im Profilmenü), eine Rückfrage, dann
[„Was soll ganz weg?“](#selbstbedienung-was-soll-ganz-weg), darauf
`POST /api/v1/konto/loeschantrag` und die Abmeldung. Das legt einen **Löschantrag** an
(Tabelle `loeschantraege`: Kennung, beantragt am, Frist; je Person höchstens einer, ein zweiter
Klick legt keinen neuen an). Er braucht keine Art.-9-Einwilligung.

- **Frist:** unverzüglich, spätestens nach einem Monat (Art. 12 Abs. 3 DSGVO, so in der DSE);
  intern 30 Tage, nie später als ein Kalendermonat (`FRIST_TAGE` in
  `repositories/loeschantrag_repository.py`).
- **Antrag per Mail:** vor dem Ablauf einen Antrag mit dem Eingangsdatum der Mail anlegen, damit
  auch er als Nachweis bleibt (die Mail selbst nach dem Ablauf löschen):
  `INSERT INTO loeschantraege (id, user_id, beantragt_am, frist) VALUES (gen_random_uuid(), '<kennung>', '<JJJJ-MM-TT>', LEAST('<JJJJ-MM-TT>'::date + 30, '<JJJJ-MM-TT>'::date + interval '1 month')) ON CONFLICT (user_id) DO NOTHING;`
- **Zurückgezogen** („Doch nicht?“ per Mail): unter „Moderation“, „Löschaufträge“ beim Antrag
  „Zurückgezogen“ (`POST /api/v1/moderation/loeschauftraege/antraege/{id}/zurueckgezogen`),
  dann die Mail sofort löschen (Jura 10.12.2026). Als Nachweiszeile bleibt nur „zurückgezogen
  am <Tag>“ (`zurueckgezogen_am`), mit neuer ID, ohne Kennung, ohne beantragt am und Frist;
  365 Tage wie erledigte Anträge. Danach kann die Person wieder einen Antrag stellen.
- **Admins** sehen offene Anträge unter „Moderation“, „Löschaufträge“, Abschnitt „Konto
  löschen“, überfällige hervorgehoben; der tägliche Löschfrist-Task meldet überfällige als
  WARNING (nur die Zahl).
- **Ausführen:** der ganze [Ablauf](#ablauf) oben für die Kennung des Antrags, mit der
  Bestätigung per Mail vor Schritt 4 (die App sagt der Person „Wenn wir eine bestätigte Adresse
  von dir haben, schreiben wir dir eine kurze Mail, sobald es erledigt ist.“, die DSE nennt die
  Mail und den Rückzug ohne Bezug; Jura 10.12.2026). `person_loeschen.sql` erledigt den Antrag dabei; „Erledigt“
  (`POST /api/v1/moderation/loeschauftraege/antraege/{id}/erledigt`) braucht es nur, wenn die
  Löschung anders lief. Beides nimmt die Kennung heraus, vergibt eine neue ID (das Log kennt
  die alte mit dem Pseudonym) und kürzt die Zeitpunkte auf den Tag: Als Nachweis bleiben
  beantragt am, Frist und erledigt am, ohne Person, 365 Tage (Jura 10.12.2026). Nachsehen:
  `SELECT beantragt_am, frist, erledigt_am, zurueckgezogen_am FROM loeschantraege WHERE user_id IS NULL ORDER BY coalesce(beantragt_am, zurueckgezogen_am);`
- Die Löschung selbst bleibt Handarbeit; automatisch läuft nichts.

## Konten zusammenführen

Führt ein Admin auf Wunsch einer Person zwei ihrer Konten zusammen (`docs/KEYCLOAK_REALM.md`,
„Konten zusammenführen“), entsteht nichts Neues: Was unter der Quelle stand, steht danach
unter dem Ziel, mit denselben Fristen. Doppeltes geht (es bleibt das des Ziels). Die Quelle
wird im Realm deaktiviert, nicht gelöscht; Adresse und Name bleiben dort bis zur Löschung.
Ihre Kennung steht nach dem Zusammenführen nur noch an Sätzen, die stehen bleiben, weil das
Ziel am selben Einwurf schon einen hat, an ihrer Zeile in `users` für diese Sätze und an
Muster-Hinweisen (`muster_hinweise` wird wie beim Umstellen nicht umgeschrieben und geht nach
acht Wochen).

14 Tage nach dem Zusammenführen: zuerst ein Probelauf mit derselben Quelle und demselben Ziel. Nur wenn er außer stehen gebliebenen Sätzen nichts mehr unter der Quelle zählt, folgt der Löschablauf für ihre Kennung (Schritte 1–4, ohne die Mail über die Löschung); sonst erst das Zusammenführen nachholen. Danach aus `geloeschte-konten.txt` austragen. Verlangt die Person vorher die Löschung des verbleibenden Kontos, gehört die Quelle dazu. (Jura 16.12.2026, Punkt 3; den Termin beim Zusammenführen als Todo notieren.)

## Löschauftrag nach dem Widerruf

Widerruft eine Person ihre Art.-9-Einwilligung, fehlt für die Zuordnung ihrer Beiträge,
Einwürfe und Sätze die Rechtsgrundlage (DSFA V2, R9; `docs/ART9_EINWILLIGUNG.md`). Der Widerruf
löscht sofort ihre Stimmen, ihre Merkliste (#758) und ihren Spickzettel im Konto (`spickzettel`) und legt in derselben Transaktion einen **Löschauftrag** an: Kennung,
Zeitpunkt und Frist, sieben Tage später (Tabelle `loeschauftraege`,
`Art9EinwilligungService.widerrufen`). Einen Auftrag gibt es nur, wenn dabei eine geltende
Einwilligung widerrufen wurde; je Person höchstens einen offenen, ein zweiter Widerruf legt
keinen zweiten an. Wer vor diesem Stand irgendwann widerrufen hat, auch wer seither neu
eingewilligt hat, bekommt den Auftrag beim Einspielen der Migration
(`2026-11-13-loeschauftraege.sql`): angelegt zum Zeitpunkt des jüngsten Widerrufs, Frist sieben
Tage ab dem Einspielen (entschieden 13.11.2026). Die Datenschutzerklärung sagt dazu: „Wer vor dem 18. November 2026 widerrufen hat, dessen Beiträge, Einwürfe und Sätze lösen wir innerhalb von sieben Tagen ab diesem Tag von ihm.“
Das Datum ist der Tag, an dem v0.9.0 in Produktion geht und die Migration dort einspielt; bis zum
Release stand dort ein Platzhalter (bei Tags prüft `scripts/release_platzhalter.py`, dass keiner mehr steht). Was nach einer neuen Einwilligung gespeichert
wurde, schützt die Obergrenze (unten). Beim Umstellen der Kennungen
zieht der Auftrag mit; haben alte und neue Kennung je einen offenen, bleibt der der neuen.

Admins sehen offene Aufträge unter „Moderation“, „Löschaufträge“, mit der frühesten Frist
zuerst; überfällige stehen hervorgehoben, die Zahl offener steht am Umschalter. Liste und
Zahl laden selbst nach. Hat die Person nach dem Widerruf neu eingewilligt, steht „Neu
eingewilligt am …“ daneben (die erste Einwilligung nach dem jüngsten Widerruf); der Auftrag
bleibt, erfasst aber nur, was davor gespeichert wurde (Entscheidung Maintainer,
13.11.2026, unten „Obergrenze“). „Widerrufen am“ ist der jüngste Widerruf. Überfällige
meldet der tägliche Löschfrist-Task zusätzlich als WARNING im Log, nur mit ihrer Zahl. „Löschablauf ausführen“ (`POST /api/v1/moderation/loeschauftraege/{id}/ausfuehren`)
macht für diese Person dasselbe wie der Ablauf oben, beschränkt auf die Mitwirkung:

- **Qdrant wie Schritt 3:** Beiträge anonymisieren (`services/wartung/beitraege_anonymisieren.py`,
  dieselbe Logik wie das Skript).
- **PostgreSQL wie Schritt 2, nur Einwürfe und Sätze:** eigene Einwürfe löschen (samt Sätzen und
  „ausformuliert in“ daran), Sätze an fremden Einwürfen und `destilled_by` mit Platzhalter,
  `raw_input_content_links.created_by` und `einwurf_ziele.created_by` leer, an Sperren ihrer Beiträge `autor` und
  `widerspruch` leer, Platzhalter ohne Satz abräumen (`LoeschauftragRepository.ausfuehren`).
  In derselben Transaktion bekommt der Auftrag den Zeitpunkt der Ausführung.
- **Obergrenze:** die früheste Einwilligung nach dem jüngsten Widerruf und nicht vor dem Anlegen
  des Auftrags, zu irgendeinem Wortlaut (`Loeschauftrag.obergrenze`): Jede gespeicherte
  Einwilligung galt, als sie gegeben wurde (neu einwilligen geht nur zu einem geltenden Wortlaut),
  und die Zusage „Was ich nach einer neuen Einwilligung beitrage, bleibt“ hängt nicht daran, ob
  später ein neuer Wortlaut kommt. Was ab ihr gespeichert ist, bleibt an der Person; gibt es sie
  nicht oder fehlt eine Zeile mit Widerruf, erfasst der Auftrag alles, auch Nachzügler, die kurz vor dem
  Widerruf geprüft und erst danach gespeichert wurden (lieber zu viel als zu wenig). Widerruft
  die Person nach einer neuen Einwilligung erneut, bleibt es bei einem Auftrag, und die
  Obergrenze fällt weg. Verglichen werden Beiträge nach `created` im Qdrant-Payload (ohne
  lesbares `created` zählt ein Beitrag als früher, ohne Zeitzone als UTC), Einwürfe und
  Verknüpfungen nach `created_at`, Sätze nach `updated_at` (einen Zeitpunkt des Anlegens hat ein
  Satz nicht; wer ihn nach einer neuen Einwilligung neu speichert, hat ihn unter ihr beigetragen).
  An Sperren geht der Autor, außer an Beiträgen ab der Obergrenze, die in Qdrant an der Person
  bleiben. Eigene Einwürfe von vor der Obergrenze gehen samt allen Sätzen daran, auch Sätzen der
  Person von danach. Ein früherer Beitrag bleibt als Ganzes anonymisiert, auch wenn die Person
  ihn nach der neuen Einwilligung noch geändert hat.
- **Gleichzeitig widerrufen:** Der PostgreSQL-Teil sperrt die Zeile des Auftrags (`FOR UPDATE`)
  und liest Widerruf und Obergrenze neu. Haben sie sich seit dem Laden geändert, bricht er ab
  (409, „erneut ausführen“), der Auftrag bleibt offen, und der nächste Klick nimmt den neuen
  Stand. Ein Widerruf sperrt den offenen Auftrag ebenso, bevor er einen anlegt: Läuft gerade die
  Ausführung, wartet er und legt danach einen neuen Auftrag an. Bekannte Grenze, zwei
  Restfenster von Millisekunden: Ein Schreibzugriff, der die Einwilligung kurz vor dem Widerruf
  geprüft hat, kann erst nach dem PostgreSQL-Teil gespeichert werden, und ein Beitrag kann
  zwischen dem Qdrant-Teil und dem PostgreSQL-Teil entstehen. Beides bleibt dann an der Person,
  obwohl der Auftrag erledigt ist; auf Hinweis der Person wird es einzeln entfernt.

Was **bleibt**: das Konto, der Anzeigename in `users`, die Einwilligungen samt Widerruf als
Nachweis (Art. 7 Abs. 1; der Vermerk „ohne Einwilligung weiter“ in `art9_ohne_einwilligung`
geht dagegen mit dem Löschablauf), Meldungen der Person und Muster-Hinweise (beide gehen mit ihrer
Frist) sowie `gesehene_nutzung` (nur Zählerstände: Nutzung, Einwürfe anderer, Wirkungs-Echo und Danke beim letzten Besuch, kein Zeitpunkt, ohne Frist, geht mit dem Konto). Erst Qdrant, dann PostgreSQL: Scheitert ein Schritt, bleibt der Auftrag offen,
und ein zweiter Klick holt nach, was fehlt; beide Teile sind wiederholbar. Ohne bestätigte
Auswahl werden die Texte **vorher** durchgesehen ([Selbstbedienung](#selbstbedienung-was-soll-ganz-weg)).
Die Beiträge stehen danach nicht mehr in „Meine Antworten“ der Person, sie kann sie also nicht mehr
selbst ändern oder löschen. Nach dem Freeze soll der Ablauf ohne Admin laufen (**offen**).

## Fristen

Ein täglicher Task löscht nach festen Fristen, sofort beim Start des Dienstes, dann
täglich und zusätzlich um Mitternacht (UTC). Die Zahlen stehen an einer Stelle im Code,
`services/loeschfristen_service.py`; dort steht auch die Begründung. Wie beim Feedback
hängt der Task nicht am abschaltbaren Bereinigungsjob. Was gelöscht ist, steht in Backups
bis zu 28 Tage weiter (unter „Was nicht gelöscht wird“).

| Datenart | Frist | Gerechnet ab |
|---|---|---|
| Meldungen (`content_reports`, samt `resolution_notes` und `nachricht_an_melder`), bearbeitet oder abgewiesen | 180 Tage | Bearbeitung (`reviewed_at`; ohne sie, im Altbestand, der Eingang) |
| Suchereignisse (`search_events`) samt Tagespseudonym | bis zum Ende ihres UTC-Tages | dann zum Tageszähler der Suchen verdichtet, ohne Pseudonym (#495, `SearchTrackingRepository.verdichten_vor`; Einzelheiten unter „Was nicht gelöscht wird“) |
| Seitenaufrufe je Seite und Tag (`aufrufe_seiten`, #761, Basisfunktion ohne Schalter, seit Jura 09.12.2026) | zwölf Monate | Löschfrist-Task (`AUFRUFE_TAGE`, `services/loeschfristen_service.py`); nur Zahlen je Seite und Tag, ohne Pseudonym, Adresse oder Kennung. Die früheren Tabellen `aufrufe_heute` (Tagespseudonyme, leert die Migration `2026-12-09-aufrufe-ohne-besucher.sql`) und `aufrufe_tage` werden nicht mehr beschrieben |
| Tagespseudonym an anonymen Meldungen (`reported_by_session_id`, `besucher:…`) | bis zum Abschluss der Meldung | Bearbeiten oder Abweisen ersetzt es durch einen Zufallswert (`anon:…`), angemeldete Meldungen verlieren den Wert (#446, `repositories/content_report_repository.py`) |
| Meldungen, offen | keine | — sie sind Arbeit und bleiben, bis ein Admin sie bearbeitet oder ihr Beitrag endgültig entfernt wird (dann bearbeitet, Frist wie oben) |
| Einwürfe (`raw_inputs`), die in keinem Beitrag ausformuliert sind, samt Sätzen, Themen und Zielen (`einwurf_ziele`); auch ignorierte Braunbrocken | 365 Tage | letzte Arbeit daran: Einwerfen oder zuletzt gespeicherter Satz (ein gewählter Weg verlängert nicht) |
| Summen der Braunbrocken-Wege je Monat (`braunbrocken_wege_summen`) | keine | nur Monat, Weg und Anzahl, ohne Kennung, ohne Einwurf; Zahlen unter zehn zeigen wir in keiner Ansicht, die eines Monats erst, wenn er vorbei ist. Bleiben nach der Löschfrist des Einwurfs bestehen (Jura 17.12.2026, Frage 6) |
| Einwürfe, die in einem Beitrag ausformuliert sind | solange dieser Beitrag besteht | — danach wie die anderen |
| Gelöschte Beiträge (Zustand „gelöscht“, Qdrant) | 30 Tage, dann endgültig entfernt | Tag im Payload-Feld `geloescht_am` |
| Sperren (`sperren`), aufgehoben, samt Widerspruch | 180 Tage | Aufhebung (`aufgehoben_am`) |
| Sperren, aktiv | keine | — der Beitrag ist gesperrt |
| Stimmen (`votes`) | solange der Beitrag besteht; trifft ein geänderter Titel eine andere Behauptung (NLI-Stufe, #427) oder ist der Text ein ganz anderer (#636, seit dem Schalter-Umbau 27.11.2026 ohne Schalter, nur mit `dieselbe_aussage_nli = an`), sofort; widerruft die Person ihre Art.-9-Einwilligung, sofort alle ihre Stimmen (`Art9EinwilligungService.widerrufen`) | — gehen mit ihm |
| Prüfwerte der entdoppelten Nutzung (`nutzung_heute`) | ihr Tag | verworfen beim ersten Lauf nach Mitternacht (UTC) |
| Paar-Prüfwerte der Muster-Hinweise (`muster_pruefwerte`) | 7 Tage | letzte Nutzung oder Zustimmung in dieser Richtung (`tag`) |
| Prüfwerte „Ja, gepostet“ (`gepostet_pruefwerte`, #643) | ihre Kalenderwoche | zur Zahl der Woche verdichtet und gelöscht beim ersten täglichen Lauf nach Wochenende (Montag, UTC; derselbe Task wie für `nutzung_heute`), spätestens bei der nächsten Meldung; der Wochenschlüssel liegt nur im Arbeitsspeicher |
| Zahl je Woche „Ja, gepostet“ (`gepostet_wochen`) | keine | — nur eine Zahl je Woche, ohne Personenbezug |
| Meldungen ohne Konto je Woche (`gepostet_ohne_konto_wochen`, #799) | keine | — nur die Zahl der Klicks je Woche, ohne Prüfwert, Beitrag oder Adresse; die Drosselung liegt nur im Arbeitsspeicher und vergisst nach einer Sekunde |
| Ankünfte je Kampagnenwort und Tag (`ankuenfte_je_tag`, Basisfunktion ohne Schalter) | 12 Monate (365 Tage), so in der Datenschutzerklärung („Die Zahlen löschen wir nach zwölf Monaten.“, Jura-Akte 08.12.2026) | der Tag (`tag`); gelöscht vom täglichen Task der Löschfristen (`services/loeschfristen_service.py`, `ANKUNFT_TAGE` in `services/ankunft_service.py`). Nur Wort, Tag und Zahl, ohne Kennung, Konto, Adresse oder Beitrag; die Drosselung liegt nur im Arbeitsspeicher und vergisst nach einer Sekunde. Das Kampagnenwort selbst (`?k=`) hält die App nur im Arbeitsspeicher; die Begrüßung (`k_begruessung`) und der Gruß zur Sticker-Aktion (`k_gruss`) speichern nichts, auch nicht im Browser. Im Zugriffsprotokoll des vorgelagerten Webservers steht die aufgerufene Adresse samt `?k=` wie jeder Aufruf (Frist dort: 14 Tage) |
| Vorgangszähler (`vorgaenge_je_tag`, Basisfunktion, Schalter `aufrufe_zaehlen`) | 12 Monate (365 Tage), so in der Datenschutzerklärung | der Tag; gelöscht vom täglichen Löschfrist-Task (`VORGAENGE_TAGE`). Nur Tag, Vorgang, Stufe und Zahl, ohne Kennung, Konto, Adresse, Code oder Verknüpfung der Stufen; die Drosselung liegt nur im Arbeitsspeicher (15-Minuten-Fenster). Im Zugriffsprotokoll des vorgelagerten Webservers steht der Aufruf wie jeder Aufruf (14 Tage). |
| Geübte Häppchen je Tag und Art (`haeppchen_tage`, Schalter `mehr_auswertung`, Standard aus) | 12 Monate (365 Tage), so in der Datenschutzerklärung | der Tag (`tag`); gelöscht vom täglichen Löschfrist-Task (`HAEPPCHEN_TAGE_TAGE`). Nur Tag, Art und Zahl, ohne Kennung, Konto, Adresse, Tipp oder Angabe, ob er passte; die Drosselung liegt nur im Arbeitsspeicher, in einem Fenster von Sekunden und ohne Adresse. Im Zugriffsprotokoll des vorgelagerten Webservers steht der Aufruf wie jeder Aufruf (14 Tage). |
| Geübte Häppchen je Woche und Art (`haeppchen_wochen`) | keine | — nur Woche, Art, Anzahl, ohne Personenbezug |
| Einstiegs-Auswertung | nichts gespeichert; `auswertung_widerspruch` bis Kontolöschung | wie heute |
| Erster Weg je Kampagnenwort und Tag (`erster_weg_je_tag`, Not-Aus `SEMANTIC_SEARCH_K_ERSTER_WEG_AKTIV`) | 12 Monate (365 Tage), wie die Ankünfte; der DSE-Satz zum ersten Weg nennt die Frist | der Tag (`tag`); gelöscht vom täglichen Task der Löschfristen (`services/loeschfristen_service.py`, `ERSTER_WEG_TAGE` in `services/erster_weg_service.py`). Nur Wort, Tag, Schritt und Zahl, ohne Kennung, Konto, Adresse, Beitrag oder Suchtext; keine Verknüpfung mit einer Ankunft. Ob der erste Schritt der Seite vorbei ist, hält die App nur im Arbeitsspeicher; der Frontend-nginx schreibt für `POST /api/v1/erster-weg` keine Zeile |
| Wirkungs-Echo und Danke je Beitrag (`wirkung_je_beitrag`, #790, #791) | keine | — nur zwei Summen je Beitrag, ohne Kennung und Zeitpunkt; die Tages-Prüfwerte des Danke liegen in `nutzung_heute` und gehen mit ihnen nach dem Tageswechsel, die des Wirkungs-Echos nur im Arbeitsspeicher |
| Muster-Hinweise (`muster_hinweise`) | 56 Tage (8 Wochen) | letzter Tag mit gegenseitiger Nutzung bzw. Zustimmung (`letzter_tag`, je Art eine Zeile); sofort: alle Hinweise der Person bei Spielgefühl „Aus“ (bzw. „Punkte und Meilensteine“ Nein), die der Art `zustimmung` beim Widerruf der Art.-9-Einwilligung oder bei einer Antwort zu einem Wortlaut ohne Zustimmungen; sonst spätestens der nächste tägliche Lauf, wenn nicht mehr beide Konten wirksam eingewilligt haben |
| Löschaufträge (`loeschauftraege`), offen | keine | — sie sind Arbeit und bleiben, bis ein Admin den Löschablauf ausführt (Frist dafür: sieben Tage ab dem Widerruf, unter „Löschauftrag nach dem Widerruf“) |
| Löschaufträge, erledigt | 365 Tage (entschieden 13.11.2026) | Ausführung (`erledigt_am`); mit dem Konto sofort (Schritt 2) |
| Bestätigungen beim Löschablauf (`loesch_bestaetigungen`): Kennung, Anlass (`widerruf` oder `konto`), Fassung, Zeitpunkt, Zahl ganz gelöschter und behaltener Texte, Prüfwerte der behaltenen Texte | bis zur Kontolöschung; die Prüfwerte bis zum Ausführen oder „Erledigt“ | Mit dem Konto (Schritt 2, `person_loeschen.sql`); kein Fristenlauf. Früher gehen sie nur beim Anlass `konto`: wenn die Person den Antrag ohne Auswahl stellt oder ein Admin „Zurückgezogen“ vermerkt. Der Widerruf der Art.-9-Einwilligung lässt die Zeile stehen. Je Person und Anlass eine Zeile; eine neue Bestätigung ersetzt die frühere. Was sie auslöst: Ohne gültige Bestätigung müssen Admins vor dem Ausführen die Texte durchsehen |
| Zähler der von Admins ganz gelöschten Texte (`loesch_admin_zaehler`): ID des Auftrags oder Antrags, Zahl | bis zum Vermerk | Geht mit dem Vermerk (Ausführen, „Erledigt“) und mit dem Konto (Schritt 2). Zieht die Person ihren Antrag zurück, bleibt die Zeile stehen (ohne Kennung und ohne Frist, der Antrag trägt dann keine Person mehr) |
| Vermerke zum Löschablauf (`loesch_vermerke`): Tag, Anlass, `bestaetigt` oder `durchgesehen`, Zahl ganz gelöschter Texte; ohne Kennung | 365 Tage | der Tag (`tag`); entsteht beim Ausführen, bei „Erledigt“ und durch `person_loeschen.sql` bei offenem Antrag; gelöscht vom täglichen Task der Löschfristen (`vermerke_loeschen_vor`, `ERLEDIGTER_LOESCHAUFTRAG_TAGE`) |
| Löschanträge (`loeschantraege`), offen | bis zur Kontolöschung | „Erledigt“ oder `person_loeschen.sql` nimmt die Kennung heraus; Frist für die Löschung: unverzüglich, spätestens ein Monat ab Antrag (intern 30 Tage) |
| Löschanträge, erledigt (Nachweis ohne Kennung) | 365 Tage | Erledigt (`erledigt_am`); vom täglichen Task der Löschfristen gelöscht (Jura 10.12.2026: jeder Antrag mit Datum nachvollziehbar) |
| Löschanträge, zurückgezogen (nur der Tag, ohne Kennung) | 365 Tage | Rückzug (`zurueckgezogen_am`); vom täglichen Task der Löschfristen gelöscht. Die Mail mit dem Rückzug sofort löschen (Jura 10.12.2026) |
| Mail „Konto ist gelöscht“ (vor Schritt 4) | keine | — nicht aufbewahrt, Adresse weder in der App noch im Log |
| Merkliste (`merkliste`, #758): gemerkter Beitrag und Zeitpunkt | solange die Person ihn gemerkt hat | — geht beim Entfernen aus der Merkliste, mit dem Konto (Schritt 2), beim Widerruf der Art.-9-Einwilligung und mit dem endgültig entfernten Beitrag. Ausnahme: Wird der Beitrag beim Widerruf oder bei der Kontolöschung der Person, die ihn geschrieben hat, ganz gelöscht (von ihr selbst oder vom Team bei der Durchsicht), bleibt der Eintrag als „nicht mehr da“ stehen, bis die merkende Person ihn entfernt; höchstens 500 Einträge je Person. Basisfunktion ohne Schalter seit 14.12.2026; die DSE nennt die Merkliste immer |
| Blockieren (`blockierungen`, Schalter `blockieren`): wer wen blockiert, seit wann | solange die Person blockiert | — geht beim Aufheben in „Meine Antworten“ und mit dem Konto einer der beiden Seiten (Schritt 2); schaltet ein Admin den Schalter wieder aus, bleiben die Einträge. Bleibt der Schalter `blockieren` länger als 3 Monate am Stück aus, löscht ein Admin alle Einträge, denn ohne Funktion gibt es keinen Zweck (Befehl: `docker exec -i gutgesagt-semantic-search python - --ausfuehren < blockierungen_leeren.py`, Skript `mvp/scripts/manual/blockierungen_leeren.py`); eine feste Höchstdauer gibt es nicht (Jura 10.12.2026). Zweckbindung: Blockierungen dienen nur dem Ausblenden für die blockierende Person, auch aus dem, was allein ihr gezählt oder als Hinweis gezeigt wird (Zahl neuer Antworten, „Gleicher Link“); sie fließen nicht in Moderation oder Ranglisten ein und ändern nichts an dem, was andere sehen; Admins sehen keine Liste (Jura 10.12., ergänzt 23.12.2026). Sichtbar bleiben Posts, Bilder, direkt Geöffnetes und erschienene Übungen (ohne Namen; ein Ausblenden würde verraten, wer sie schrieb; Jura 23.12.2026). |
| Themenwahl je Konto (`themen_stimmen`, Schalter `themen_gemeinsam`) | 400 Tage ab Tag der ersten Wahl | Löschfrist-Task; sofort beim Art.-9-Widerruf und mit dem Konto (`person_loeschen.sql`); bei Missbrauch löscht ein Admin die Wahlen eines Kontos (`DELETE /api/v1/statement/themen/stimmen`, Kennung im Body, ohne Oberfläche), die Themen werden neu berechnet. Geltende Themen (`aussage_themen`) bleiben ohne Kennung. Auskunft (Art. 15) von Hand: `SELECT statement_id, themen, erste_themen, blind, tag FROM themen_stimmen WHERE user_id = …` |
| „Das will ich“ (`uebung_wuensche`, Schalter `uebung_wunsch`): Kennung und Tag | bis zur Rücknahme, längstens bis das Vorschlagen von Übungen gebaut oder aufgegeben ist | — erneutes Tippen löscht sofort; ist der Knopf nicht zu sehen (es gibt eine Übung, oder der Schalter ist aus), löscht ein Admin auf Bitte per Mail (`DELETE FROM uebung_wuensche WHERE user_id = …`), mit dem Konto (Schritt 2, `person_loeschen.sql`). Ist das Vorschlagen gebaut oder aufgegeben, löscht ein Admin alle Zeilen (Knopf „Alle Stimmen löschen“ beim Schalter). Der Widerruf der Art.-9-Einwilligung lässt die Stimme stehen. Auskunft (Art. 15) wird von Hand erteilt: `SELECT angelegt_am FROM uebung_wuensche WHERE user_id = …` |
| Eingereichte Übungen (`uebung_einreichungen`, Schalter `uebung_einreichen`): Kennung, Text, CC0-Fassung, Status, Grund, Zeitpunkte, Kennung der Person der Redaktion | offene und freigegebene bis zur Entscheidung oder zum Erscheinen; erschienene, solange das Konto besteht (Grundlage der Punkte); abgelehnte 90 Tage nach der Entscheidung | Fristenlauf (`abgelehnte_loeschen_vor`). Selbst löschbar, solange nicht erschienen. Mit dem Konto (Schritt 2) alle eigenen. Beim Widerruf der Art.-9-Einwilligung sofort alle nicht erschienenen; erschienene bleiben für die [Selbstbedienung](#selbstbedienung-was-soll-ganz-weg) stehen, bis der Löschauftrag ausgeführt wird (nach einer neuen Einwilligung Eingereichte bleiben). Wer eine erschienene dort ganz löscht, nimmt auch das Häppchen mit; sonst bleibt das erschienene Häppchen ohne Kennung (CC0); Admins löschen es auf der Seite „Häppchen“, auch aus früheren Wochen. Auskunft (Art. 15) von Hand: `SELECT id, art, inhalt, cc0_wortlaut, status, grund, eingereicht_am, entschieden_am, vorgezogen, woche FROM uebung_einreichungen WHERE user_id = …` (ohne `entschieden_von`, die Kennung einer anderen Person) |
| Zustimmung zur Sichtbarkeit der Abzeichen (`abzeichen_sichtbarkeit`) | solange das Konto besteht | — Nachweis der Zustimmung (Art. 7 Abs. 1 DSGVO), geht mit dem Konto (Schritt 2) |
| Einwilligung „Punkte und Meilensteine“ (`punkte_einwilligung`, #351) | solange das Konto besteht | — Nachweis der Einwilligung und des Widerrufs (Art. 7 Abs. 1 DSGVO), geht mit dem Konto (Schritt 2) |
| Einwilligung zur Rangliste (`rangliste_einwilligung`, #793) | solange das Konto besteht | — Nachweis der Einwilligung und des Widerrufs (Art. 7 Abs. 1 DSGVO), geht mit dem Konto (Schritt 2); Plätze und Punkte werden nicht gespeichert |
| Einwilligung „Neuigkeiten per Mail“ (`update_mail_einwilligung`, Update-Mail): Kennung, ja/nein, Kennung des Wortlauts, Zeitpunkt, Weg (App oder Abmeldelink), ob die Adresse im Realm bestätigt war | bis zum Widerruf, der Nachweis danach drei Jahre (Jura-Akte 09.12.2026) | Fristenlauf (`nachweise_loeschen_vor`): alle Zeilen einer Kennung, deren jüngste Antwort ein Nein von vor drei Jahren ist; mit dem Konto sofort (Schritt 2). Die Adresse steht nie in der App |
| Versand der Update-Mail (`update_mail_versand`): Zeitpunkt, Betreff, Anzahl versandt und fehlgeschlagen | unbefristet (kein Personenbezug) | — keine Kennung, keine Adresse |
| Spielgefühl (`spielgefuehl`): Kennung, Stufe, Namenswahl, Kennung des Wortlauts, Zeitpunkt, Ranglistenname | solange das Konto besteht | — Nachweis jeder gewählten Stufe (Art. 7 Abs. 1 DSGVO), geht mit dem Konto (Schritt 2); ein neu gewürfelter Name ist eine neue Zeile, frühere Namen stehen nur im Nachweis. Plätze und Punkte werden nicht gespeichert |
| Mitgliedschaften in Teams (`team_mitgliedschaften`): Kennung, Teamname, Motiv, Saison, Nummer, Tag des Beitritts, Kennung des Wortlauts und Zeitpunkt der Einwilligung, Merker für den einmaligen Hinweis nach einer Umbenennung in ein Team nach Gruppe (gelöscht, sobald gezeigt), Antwort auf die Duell-Frage mit Kennung des Wortlauts und Zeitpunkt (`duell_antwort`, `duell_kennung`, `duell_zeitpunkt`, Schalter `team_duelle`; Nachweis der Duell-Einwilligung; beim Zurücknehmen steht „nein“, Kennung und Zeitpunkt des letzten Ja bleiben als Nachweis nach Art. 7 Abs. 1 DSGVO, wie bei `team_oeffentlich`) | bis „Team verlassen“ (sofort gelöscht, Widerruf der Einwilligung für dieses Team) oder bis zur Löschung des Kontos | — die Einwilligung `team-2026-11-26` steht an der Mitgliedschaft und geht mit ihr; kein Bezug zur Einladung. Mit dem Konto sofort (Schritt 2), unter „Teams“ |
| Einwilligung „Team öffentlich am Namen zeigen“ (`team_oeffentlich`): Kennung, ja/nein, Kennung des Wortlauts, Zeitpunkt | solange das Konto besteht | — nur die jüngste Antwort je Konto; Nachweis der Einwilligung und des Widerrufs (Art. 7 Abs. 1 DSGVO), geht mit dem Konto (Schritt 2) |
| Zähler je Team und Saison (`team_nummern`): Teamname, Saison, zuletzt vergebene Nummer | keine | — kein Personenbezug (keine Kennung); hält fest, dass eine Nummer nach „Team verlassen“ nicht neu vergeben wird. Geht mit dem Team, wenn ein Admin dessen letzten, nie eingelösten Link löscht und es keine Mitglieder hat |
| Saisons (`saisons`, #782): Name, erster und letzter Tag, Ziel, Anlegezeitpunkt | keine | — kein Personenbezug, auch keine Kennung des Admins; löschen lässt sich eine Saison nur vor ihrem Beginn |
| Aktionen, früher Saal-Sprüche (`saal_sprueche`, Basisfunktion ohne Schalter): Tag, Text, Anlass-Titel, Änderungszeit | keine | — kein Personenbezug, auch keine Kennung des Admins; nur öffentlicher Text. die Admin-Seite listet und entfernt Aktionen ab heute; vergangene bleiben stehen und werden nirgends mehr gezeigt. Der Import aus einer Aktionen-Datei speichert nur Tag, Aussage und Anlass |
| Geübte Kontern-Häppchen (`haeppchen_geuebt`, #931): Kennung, Woche, Art, Punkte (15 oder 5) | 400 Tage | Montag der Woche; bei Spielgefühl „Aus“, beim Widerruf der Art.-9-Einwilligung und mit dem Konto (Schritt 2, `person_loeschen.sql`) sofort. Der Tipp wird nie gespeichert; aus den Punkten lässt sich ablesen, ob der erste Tipp passte |
| Spickzettel im Konto (`spickzettel`, Schalter `spickzettel_konto`, nur mit Art.-9-Einwilligung): Kennung, Häppchen (Woche, Art), Tag; kein Text | solange die Person ihn behält (keine Höchstdauer: der Zweck dauert an, Jura 10.12.2026) | — durch die Person („Entfernen“ im Reiter „Spickzettel“), beim Widerruf der Art.-9-Einwilligung sofort (in derselben Transaktion), mit dem Häppchen (`HaeppchenRepository.loeschen`, dieselbe Transaktion) und mit dem Konto (Schritt 2, `person_loeschen.sql`). Spielgefühl „Aus“ ändert nichts (Lernhilfe, kein Spiel). Der Eintrag im Browser (`gutgesagt-haeppchen`) geht weiter beim Abmelden |
| Widerspruch gegen die Auswertung für Admins (`auswertung_widerspruch`, #1019, Art. 21 Abs. 6 DSGVO): Kennung, Tag des Eingangs | solange das Konto besteht | — ein Admin trägt ihn ein, wenn ein Widerspruch per E-Mail kommt (`mvp/scripts/manual/auswertung_widerspruch.sql`) und antwortet der Person binnen eines Monats (Art. 12 Abs. 3 DSGVO); Rechtsgrundlage Art. 6 Abs. 1 lit. c i. V. m. Art. 21 Abs. 6 DSGVO (Jura 13.12.2026); das Konto zählt dann weder in „Kommen Leute wieder?“ noch in „Wie weit kommen Leute?“ mit. Mit dem Konto (Schritt 2, `person_loeschen.sql`) |
| team_wochen, team_quests: ohne Personenbezug, unbefristet; entfallen mit dem Team | keine | — Wochenzähler (Teamname, Saison, Woche, Zahl der Beiträge, Bewertungen, Meldungen „Ja, gepostet“ und geübten Häppchen) und Team-Quests (Teamname, Saison, Woche, Thema, Ziel), ohne Kennung, ohne Beitrag, ohne Zeitpunkt; bleiben bei „Team verlassen“ und bei der Löschung des Kontos. Entdoppelt wird über einen Wochen-Prüfwert nur im Arbeitsspeicher, der mit dem Wochenwechsel verfällt. Ein Team verschwindet, wenn ein Admin seinen letzten, nie eingelösten Link löscht und es keine Mitglieder hat; dann gehen die Zeilen mit (`TeamFortschrittRepository.team_loeschen`). Verlässt dagegen das letzte Mitglied ein Team, dessen Links schon gelöscht sind, bleiben die Zeilen ohne Personenbezug stehen |
| Nachweis „Team umbenennen“ (`team_umbenennungen`): Zeitpunkt, Saison, neuer Teamname, Teamart vorher und nachher, Zahl der Mitglieder | keine | — kein Personenbezug: keine Kennung, auch nicht die des Admins, kein alter Name; unbefristet als Nachweis, dass ein Team nach Widerruf neutral umbenannt oder nach Zustimmung zum Team nach Gruppe wurde |
| Duell der Woche (`team_duell_wochen`, `team_duelle`, Schalter `team_duelle`, ADR 0004 Ergänzung 10.12.2026): je Team und Woche Teamname, Saison, Woche, Mitglieder mit Duell-Einwilligung am Montag, Summe, Partnerteam; je Duell die beiden Teams, Thema, Liste der Aussagen und die beantworteten Aussagen | 400 Tage | die Woche (`woche`); gelöscht vom täglichen Task der Löschfristen. Ohne Kennung, ohne Beitrag, ohne Zeitpunkt; bleiben bei „Team verlassen“ und bei der Löschung des Kontos. Entdoppelt und gedeckelt wird über HMAC-Prüfwerte nur im Arbeitsspeicher (Schlüssel je Woche), sie verfallen mit dem Wochenwechsel und nach einem Neustart. Gehen mit dem Team (`TeamFortschrittRepository.team_loeschen`; beim Partnerteam bleibt dessen Wochenzeile, der Name des gelöschten Teams darin wird geleert) |
| Duell je Team, Admin (`team_duell_einstellungen`, Jura 10.12.2026): Teamname, Saison, Häkchen „nicht ins Duell“ (Widerspruch der Gruppenleitung), Tag, an dem die einmalige Info an die Gruppenleitung verschickt ist | unbefristet, ohne Personenbezug | — kein Name der Gruppenleitung, keine Kennung, auch nicht die des Admins. Gilt über die Saison hinaus: Ohne eigene Zeile erbt ein Team gleichen Namens die Zeile der jüngsten früheren Saison (Beginn laut `saisons`, Entscheidung 10.12.2026). Wird mit dem Team umbenannt (`TEAM_TABELLEN`); die Zeile einer Saison entfällt, wenn das Team dieser Saison gelöscht wird (`TeamFortschrittRepository.team_loeschen`). Vor Umbenennen und Löschen bekommen erbende Saisons mit einem Team dieses Namens eine eigene Zeile, damit nichts verloren geht (`repositories/duell_einstellungen.py`) |
| Tages- und Stundenzähler von Team live (`team_stunden`, Basisfunktion seit v1.8.0, Jura-Akte 28.11.2026 und 19.12.2026): Teamname, Saison, Blockbeginn, Zahl, Stand der Vorberechnung, freigegebene Zahl (im Alltag nur am letzten Block des Tags, also die Tageszahl), Mitgliederzahl | bis zum Wochenwechsel | der Blockbeginn (`block_beginn`); gelöscht vom täglichen Task der Löschfristen, alles vor dem Montag (UTC) der laufenden Woche, danach bleibt nur der Wochenzähler (auch die Tageszeilen). Ohne Kennung, ohne Beitrag; bleibt bei „Team verlassen“ und bei der Löschung des Kontos bis zum Wochenwechsel. Die verschiedenen Beitragenden je Stunde zählt der Dienst über HMAC-Prüfwerte nur im Arbeitsspeicher (Schlüssel je Tag); sie verfallen mit der Freigabe ihres Blocks, sonst mit dem Tag, und nach einem Neustart. Geht mit dem Team (`TeamFortschrittRepository.team_loeschen`) |
| Admin-Einstellungen (`einstellungen`, etwa die aktuelle Saison): Wert, Zeitpunkt, Kennung des Admins | keine | — der Wert bleibt; die Kennung des Admins wird mit seinem Konto geleert (Schritt 2) |
| Zustimmung zu den Nutzungsbedingungen in der App (`nutzungsbedingungen_zustimmungen`) | solange das Konto besteht | — Nachweis des Vertragsschlusses und des Stands, dem die Person zugestimmt hat (Art. 6 Abs. 1 lit. b DSGVO); geht mit dem Konto (Schritt 2) |
| Archiv der Keycloak-Zeitpunkte der Zustimmung zu den Nutzungsbedingungen (bis 0.9.8): Kennung und Zeitpunkt | bis zur Löschung des Kontos (Entscheidung Maintainer 20.11.2026) | — am Rollout-Tag von 0.9.8 exportiert, zuletzt direkt vor dem Abschalten der Pflichtaktion, nach `/opt/gutgesagt-archiv/nb-zeitpunkte-keycloak.txt` auf dem Prod-Host (Verzeichnis 0700 root, nicht in einen Container gemountet und nicht Teil der Backups), Datei 0600 root (`mvp/scripts/manual/keycloak_nb_zeitpunkte.py --zeitpunkte`); danach wird das Attribut in Keycloak gelöscht. Mit dem Konto geht die Zeile (Schritt 4). Nachweis, wann die Person bis 0.9.8 zugestimmt hat |
| Neue Antworten auf eigene Aussagen und „Meine Aussagen“ (#760, Basisfunktion) | keine Speicherung | — beim Besuch bzw. Aufruf aus den Antwortvorschlägen der Aussagen berechnet |
| Meilenstein-Abzeichen in der Rangliste (#351) | keine Speicherung | — nur im Arbeitsspeicher, alle 15 Minuten neu berechnet, nach einem Neustart leer; nach dem Löschkommando (Schritt 2) höchstens noch bis zum nächsten Lauf |
| Schalter (`schalter`) und ihr Verlauf (`schalter_verlauf`, #708): Admin-Wert, Zeitpunkt, Kennung des Admins | Verlauf: 12 Monate ab der Änderung, Bereinigungslauf (Task der Löschfristen, `SCHALTER_VERLAUF_TAGE` in `services/loeschfristen_service.py`, unabhängig vom abschaltbaren Bereinigungsjob; Entscheidung Maintainer 18.11.2026). Der aktuelle Stand in `schalter` bleibt. | Kennung des Admins: mit seinem Konto geleert (`person_loeschen.sql`), beim Umstellen der Kennungen mit umgeschrieben (#487) — betrifft nur Admins, nicht Nutzende; die Kennung steht nur dort, kein Klarname |
| intern-Liste der Schalter (`schalter_intern`, Anteils-Schalter, nur mit Zustimmung der Person): Kennung eines Kontos, das eine Funktion auf der Stufe intern oder 50/50 schon sieht, Zeitpunkt, Kennung des eintragenden Admins | Bis ein Admin den Eintrag auf der Admin-Seite „Schalter“ austrägt | Mit dem Konto gelöscht, die Kennung des Admins an fremden Einträgen geleert (`person_loeschen.sql`); beim Umstellen der Kennungen mit umgeschrieben (#487). Die Vergleichsgruppe auf 50/50 wird je Anfrage gerechnet und nicht gespeichert; das Salz je Schalter (`schalter.salz`) trägt keinen Personenbezug und geht mit dem Verlassen der Stufe |
| Widerspruchsliste der Schalter (`schalter_widerspruch`, Art. 21 DSGVO, Anteils-Schalter): Kennung eines Kontos, das der Zuordnung zu einer Vergleichsgruppe per Mail widersprochen hat, Tag des Eingangs, Zeitpunkt und Kennung des eintragenden Admins | Bis zur Löschung des Kontos (ein Admin kann einen Eintrag aus Versehen austragen) | Mit dem Konto gelöscht, die Kennung des Admins an fremden Einträgen geleert (`person_loeschen.sql`); beim Umstellen der Kennungen mit umgeschrieben (#487) |
| Herkunft prüfen (`herkunft_pruefung`, #759): Adresse einer Herkunft, Ergebnis, HTTP-Status, Weiterleitungsziel, Zeitpunkte | solange die Herkunft sichtbar ist | — kein Personenbezug (keine Kennung, kein Beitrag); jeder Lauf löscht die Zeilen zu gelöschten oder gesperrten Herkünften. Basisfunktion mit Not-Aus (`SEMANTIC_SEARCH_HERKUNFT_PRUEFEN_AKTIV=false`): Dann entsteht nichts, und der stündliche Takt leert die Tabelle (`services/herkunft_pruefen.py`) |
| Offene Team-Einladungen (`offene_team_einladungen`, ADR 0008): Kennung eines beim Einlösen neu angelegten Kontos, Code der Einladung, Ablauftag | bis zur Antwort, höchstens 14 Tage ab dem Einlösen; spätestens am 15. Tag gelöscht | Gelöscht bei Ja und Nein; beim nächsten Abruf, wenn sich die Frage erübrigt (Einladung abgeschaltet oder ohne Team, Schalter `teams` aus, schon Mitglied); sonst nach dem Ablauftag vom täglichen Löschfrist-Task. Geht mit dem Konto (`person_loeschen.sql`, Löschen nie benutzter Konten) und wird beim Umstellen der Kennungen mit umgeschrieben. Beim Zusammenführen ans Ziel. Im Admin-Bereich nicht angezeigt (auch nicht im Probelauf), andere sehen ihn nicht, kein Export, kein Log; wer die Datenbank betreibt, könnte ihn technisch lesen. In Sicherungen bis zu deren Ablauf |
| Konten aus Einladungen im Realm, nie benutzt (#538) | 30 Tage nach Ablauf des Links, also etwa 33 Tage | Anlegen des Kontos beim Einlösen (`createdTimestamp` in Keycloak; der Link gilt drei Tage) |

- **Meldungen:** Sechs Monate, weil eine Entscheidung über eine Meldung so lange
  angefochten werden kann (Art. 20 Abs. 1 DSA). Danach braucht niemand mehr die
  meldende Person, ihre Sitzungskennung, ihren Namen und ihre E-Mail-Adresse (freiwillig,
  seit #438) oder den Freitext. Verlangt jemand ohne Konto Auskunft über diese Angaben
  oder ihre Löschung, finden sich seine Meldungen nur über Name und E-Mail-Adresse:
  in der Moderation unter „Nach Person“ (#494, `POST /api/v1/moderation/melder/meldungen`).
  Gesucht wird die ganze Angabe ohne Rücksicht auf Groß- und Kleinschreibung (gespeichert
  ist die Adresse, wie sie eingegeben wurde, nur die Domain normalisiert; die Suche
  normalisiert die Eingabe genauso); sind beide angegeben,
  müssen beide passen. Die Liste ist die Auskunft. „Angaben löschen“
  (`POST /api/v1/moderation/melder/angaben-loeschen`) nimmt nur die gezeigten Treffer, die
  noch zu den Angaben passen. Bearbeitete und abgewiesene gehen ganz; **offene** bleiben
  stehen, weil sie noch Arbeit sind und der Beitrag sonst ungeprüft bliebe (Art. 16 DSA),
  und verlieren Name, E-Mail-Adresse und das Tagespseudonym (Zufallswert wie beim
  Abschluss). Wer nur nach dem Namen sucht, prüft vorher, ob alle Treffer dieselbe Person
  sind, und bestätigt das in der Rückfrage; ohne diese Bestätigung löscht der Dienst nicht. Die Entscheidung kann der Person dann niemand mehr mitteilen; Grund und
  Beschreibung der offenen Meldung bleiben bis zu ihrer Frist. Ohne solches Verlangen haben
  offene Meldungen keine Frist, Name und E-Mail-Adresse bleiben also, bis die Meldung
  bearbeitet ist. Der Zähler am Beitrag
  (`report_count`) bleibt; er trägt keinen Personenbezug. Das gilt auch für Meldungen zu
  gesperrten Beiträgen: Die Sperre selbst hat keine Frist, ihr Anlass in der Meldung
  (samt `resolution_notes` und `nachricht_an_melder`) geht nach 180 Tagen.
  `nachricht_an_melder` ist die eigene Nachricht eines Admins an die meldende Person beim
  Abweisen oder Sperren (16.12.2026); sie steht nur an Meldungen mit E-Mail-Adresse, kommt
  in keine Log-Zeile und geht mit der Zeile, also mit derselben Frist wie `resolution_notes`,
  beim Löschen der Angaben einer Person und mit ihrem Konto.
- **Sperren (#448):** Sperrgrund, Begründung, Kennung des Autors, Widerspruch und
  Ergebnis der erneuten Prüfung gehören zur Entscheidung über die Sperre. Solange der
  Beitrag gesperrt ist, gilt sie; nach dem Entsperren kann sie wie eine Meldung noch sechs
  Monate angefochten werden (Art. 20 Abs. 1 DSA). Wird ein gesperrter Beitrag endgültig
  entfernt, gilt seine Sperre als aufgehoben, und ihre 180 Tage beginnen.
- **Einwürfe:** Verworfene zählen wie offene und destillierte; ein Einwurf, an dem ein
  Jahr niemand gearbeitet hat, ist kein Arbeitsvorrat mehr. Verwerfen selbst setzt
  keinen Zeitpunkt; ein alter Einwurf, der eben verworfen wurde, geht also mit dem
  nächsten Lauf. Auch das Ausformulieren setzt keinen Zeitpunkt am Einwurf: Wird der
  Beitrag endgültig entfernt, zählt für den Einwurf wieder die letzte Arbeit davor; ist
  die älter als 365 Tage, geht er mit dem nächsten Lauf. Platzhalter ehemaliger Personen (`ehemalige-person-<UUID>` in
  `users`), deren Satz dabei mitgeht, räumt der Task ab wie `person_loeschen.sql`.
- **Gelöschte Beiträge:** Der erste Lauf, der einen Beitrag gelöscht findet, schreibt den
  UTC-Tag nach `geloescht_am`; die 30 Tage zählen ab dann, also höchstens einen Tag nach
  dem Löschen. Das gilt auch für Altbestand, der vor #421 gelöscht wurde. Entfernt wird
  über `ModerationService.delete_content`, denselben Weg wie beim Admin: erst Verweise der
  Aussagen, Stimmen, „ausformuliert in“ und Merkliste, dann der Punkt. Wie beim Admin stehen offene
  Meldungen zum Beitrag danach auf bearbeitet, hier ohne Admin (`reviewed_by` leer), und
  ihre 180 Tage beginnen. Bearbeitete und abgewiesene behalten Entscheidung und Frist.
  Scheitert ein Schritt, bleibt der Beitrag stehen und der nächste Lauf versucht es erneut. Gesperrte Beiträge
  haben keine Frist: Admins brauchen sie für die Moderation.
- **Prüfwerte und Muster-Hinweise (#352):** Ein Prüfwert ist ein HMAC über Kennung
  (bei Besuchern das Besuchermerkmal aus #446), Beitrag und Tag; er entdoppelt nur an seinem Tag und geht danach.
  Für ein Konto ohne Art.-9-Einwilligung entsteht keiner; ein Paar-Prüfwert nur, wenn beide
  Konten eingewilligt haben (#559). Was vor einem Widerruf entstand, geht mit den Fristen
  unten.
  Ein Paar-Prüfwert ist ein HMAC über die Kennungen zweier Konten („A hat einen
  Beitrag von B genutzt“, welcher steht nirgends); er bleibt sieben Tage, damit sich
  gegenseitige Nutzung über mehrere Tage erkennen lässt. Beide Schlüssel (Tagesschlüssel
  der Prüfwerte, Fensterschlüssel der Paar-Prüfwerte) liegen nur im Arbeitsspeicher, nicht in
  der Konfiguration: Mit Datenbank und Konfiguration lässt sich kein Wert nachrechnen, und
  nach einem Neustart passt keiner mehr. Ein Paar-Prüfwert ist nicht per Kennung
  löschbar (`person_loeschen.sql` kennt den Schlüssel nicht) und geht nach spätestens
  sieben Tagen von selbst; ein gelöschtes Konto nutzt nichts mehr, ein Hinweis kann
  aus ihm also nicht mehr entstehen. Ein Muster-Hinweis nennt zwei Kennungen und soll Admins
  helfen, Punkte gegen Absprachen zu schützen; nach acht Wochen ohne neuen auffälligen
  Tag ist er dafür nicht mehr nötig (DSFA zu #374). Widerruft eine der beiden Personen
  („Punkte und Meilensteine“ Nein, Spielgefühl „Aus“), gehen alle Hinweise, die sie nennen,
  sofort (`MusterHinweiseService.vergessen`); das Admin-Dashboard zeigt ohnehin nur Paare, bei
  denen beide aktuell eingewilligt haben. Ihre Paar-Prüfwerte gehen erst mit der Frist von
  sieben Tagen (nicht per Kennung löschbar, siehe oben); ein neuer Hinweis entsteht trotzdem
  nicht, weil beim Erzeugen die Einwilligung beider Konten geprüft wird
  (`api/v1/usage.py`, vor `nutzung_melden`; bei Zustimmungen `api/v1/voting.py`). Entsteht ein
  Hinweis doch genau während eines Widerrufs (Prüfung und Schreiben laufen getrennt), löscht
  ihn der tägliche Lauf: Er löscht alle Hinweise, bei denen nicht mehr beide Konten wirksam
  eingewilligt haben, Nutzungen nach der Einwilligung „Punkte und Meilensteine“ bzw. dem
  Spielgefühl ab „Nur für mich“, Zustimmungen nach dem Wortlaut `spielgefuehl-2026-11-27` ab
  „Nur für mich“ und der Art.-9-Einwilligung (`MusterHinweiseService.ohne_einwilligung_loeschen`,
  Bedingung Jura zu #863, Art. 17 DSGVO); der Abruf des Admin-Dashboards räumt die Hinweise,
  die er liest, nebenbei genauso auf. Welches Einwilligungsmodell gilt (Schalter
  `spielgefuehl_buehne`), entscheidet der Stand zum Zeitpunkt des Laufs; lässt sich der Stand der
  Schalter nicht lesen, löscht der Lauf nichts und versucht es beim nächsten Mal. Wortgleich in der Datenschutzerklärung:
  „Die Prüfwerte, mit denen wir Muster erkennen, lassen sich keinem Konto zuordnen und verfallen nach sieben Tagen; nach deinem Widerruf werten wir sie für dich nicht mehr aus.“ Prüfwerte verwirft ein eigener
  Task (`services/entdoppelung.py`), Paar-Prüfwerte und Hinweise ein zweiter
  (`services/muster_hinweise_service.py`), beide unabhängig vom abschaltbaren Bereinigungsjob.
  Punkte selbst werden nicht gespeichert, sondern bei jedem Abruf berechnet
  (`services/punkte_service.py`); sie brauchen keine Frist.
- **Löschaufträge:** Ein Jahr nach der Ausführung, damit sich auf eine Nachfrage der Person
  oder eine Beschwerde belegen lässt, wann der Löschablauf lief. Der Auftrag trägt nur Kennung
  und drei Zeitpunkte, keinen Inhalt; den Widerruf selbst belegt weiter die Zeile in
  `art9_einwilligungen`, solange das Konto besteht.
- **Nie benutzte Konten aus Einladungen (#538):** Wer den Link drei Tage ungenutzt lässt oder
  nach dem Öffnen nie ein Passwort setzt, hat sich vertippt, eine fremde Adresse eingegeben oder es sich anders überlegt; einen
  Monat lang kommt die Person noch über „Passwort vergessen“ hinein. Gezählt wird in ganzen
  UTC-Tagen ab dem Anlegen, der tägliche Lauf löscht also 33 bis 35 Tage danach. Was „nie
  benutzt“ heißt, steht unter „Einladungen“.
- **Stimmen:** Aus ihnen entsteht die Güte; ohne Kennung ließe sich nicht verhindern, dass
  eine Person zweimal stimmt. Sie leben deshalb so lange wie der Beitrag, oder bis die Person
  ihre Art.-9-Einwilligung widerruft. Weil Güte, Stimmenzähler und die Punkte anderer (Zustimmung
  zu ihren Beiträgen) beim Abruf aus `votes` berechnet werden, sinken sie nach einem Widerruf
  sofort; gespeichert ist davon nichts, das nachgezogen werden müsste.

### Fristen außerhalb des täglichen Tasks

Diese Fristen setzt nicht der Task oben, sondern die Anwendung, der Browser oder der Betrieb am
Host. Sie stehen hier, damit alle Fristen an einer Stelle stehen (Pflegeregel im
Verzeichnis der Verarbeitungstätigkeiten).

| Datenart | Frist | Wer löscht, Beleg |
|---|---|---|
| Nutzungsereignisse (`usage_events`), Einzelzeilen | 90 Tage, danach nur Zähler je Beitrag | abschaltbarer Bereinigungsjob (`SEMANTIC_SEARCH_ENABLE_BEREINIGUNGSJOB`, Standard an), `usage_retention_days` in `core/config.py`; Datenschutzerklärung „Verwendung von Beiträgen“ |
| Anmelde-Cookie | 14 Tage nach letzter Nutzung | Browser und BFF; Datenschutzerklärung „Anmelde-Cookie“ |
| Angefangener Kommentar im Browser (sessionStorage `gutgesagt-kommentar-entwurf`, E1) | bis zum Schließen des Tabs, höchstens 1 Stunde ab dem ersten Sichern (beim Wechsel in eine andere App oder auf eine andere Seite); sofort beim Speichern, Leeren, Abmelden und Widerruf der Art.-9-Einwilligung, danach wird nichts neu gesichert | Anwendung im Browser (`beitragsformular/kommentar-entwurf.ts`); Datenschutzerklärung „Im Browser gespeichert“ |
| Probe im Browser (sessionStorage `gutgesagt-probe`, Probiermodus, Basisfunktion ohne Schalter) | bis zum Schließen des Tabs; sofort bei „Verwerfen“, nach dem letzten veröffentlichten oder verworfenen Entwurf, beim Abmelden und wenn die Person nach dem Anmelden ohne Art.-9-Einwilligung weitergeht | Anwendung im Browser (`probieren/probe-speicher.ts`); Datenschutzerklärung „Im Browser gespeichert“ |
| Ausblende-Vermerk des Wegweisers (bis 17.12.2026 Weg-Zeile) im Browser (localStorage `gutgesagt-weg-ausgeblendet`): **entfallen am 19.12.2026**, der Wegweiser hat kein „×“ mehr und schreibt den Vermerk nicht mehr; bis dahin nur „geschlossen“, keine Kennung, kein Zeitpunkt, geschrieben erst beim Klick auf „×“ | ein noch vorhandener Vermerk beim nächsten Start der App | die Anwendung im Browser (`alterWegVermerkEntfernen` in `start-einfach/weg-merker.ts`, beim Start in `app.config.ts`); Datenschutzerklärung nennt ihn nicht mehr |
| Richtung des Wegweisers im Browser (localStorage `gutgesagt-richtung`, einfache Startseite, seit 17.12.2026): gewählte Richtung, schon angetippte Richtungen, schon gezeigte Rundgänge; keine Kennung, kein Zeitpunkt; geschrieben erst beim Tipp auf eine Perle | bis die Person die Websitedaten löscht; § 25 Abs. 2 Nr. 2 TDDDG (auf Tipp, für die gewählte Funktion), Jura 17.12.2026, Kurzprüfung | die Person im Browser (`wegweiser/richtung.service.ts`, Not-Aus `RICHTUNG_MERKER_AKTIV`); Datenschutzerklärung „Im Browser gespeichert“ (Absatz hinter dem Schalter) |
| Leise Zeichen der Navigation im Browser (localStorage `gutgesagt-besuchszahl-letzter-besuch`, `gutgesagt-antwort-kopiert-gesehen`, `gutgesagt-mitschreiben-perle-angetippt-gesehen`, sessionStorage `gutgesagt-besuch-gezaehlt-gesehen`): nur eine Zahl oder „1“, keine Kennung | bis die Person die Websitedaten löscht (der sessionStorage-Eintrag bis zum Schließen des Tabs); Admin: „Mein Konto wie neu ansehen“; § 25 Abs. 2 Nr. 2 TDDDG, Entscheidung Betreiber 21.12.2026 | Anwendung im Browser (`shared/components/hauptnavigation/nav-hinweise.service.ts`); Datenschutzerklärung |
| Rundgang-Angebote im Browser (localStorage `gutgesagt-angebot-…-angeboten`, je Auslöser ein Schlüssel): nur „1“, keine Kennung, geschrieben erst nach Handlung der Person | bis die Person die Websitedaten löscht; Admin: „Mein Konto wie neu ansehen“; § 25 Abs. 2 Nr. 2 TDDDG, Jura 21.12.2026, Kurzprüfung | Anwendung im Browser (`rundgang/rundgang-angebot.service.ts`); Datenschutzerklärung |
| Helle oder dunkle Darstellung im Browser (localStorage `gutgesagt-farbschema`): nur „light“ oder „dark“, keine Kennung, geschrieben erst, wenn die Person selbst wählt | bis die Darstellung wieder dem Gerät folgt („Automatisch“) oder die Person die Websitedaten löscht; § 25 Abs. 2 Nr. 2 TDDDG, Jura 22.12.2026, Kurzprüfung | Anwendung im Browser (`services/farbschema.service.ts`); Datenschutzerklärung |
| Einladung zur Nutzerumfrage im Browser (localStorage `gutgesagt-umfrage-weggeklickt`): nur der erste Tag der Umfragerunde, keine Kennung; geschrieben erst beim Klick auf „✕“ oder auf den Link zur Umfrage und nur, solange das Zeitfenster der Zeile läuft | bis die Person die Websitedaten löscht oder ein Klick in einer späteren Runde ihn überschreibt; Admin: „Mein Konto wie neu ansehen“; § 25 Abs. 2 Nr. 2 TDDDG (Entwurf, Prüfung offen) | Anwendung im Browser (`shared/umfrage/umfrage.service.ts`); Datenschutzerklärung „Weitere Einträge“ (nur mit hinterlegtem Link) |
| Merker „neue Version geladen“ im Browser (sessionStorage, nur ein Zeitpunkt) | zehn Minuten nach dem Neuladen (die geöffnete App löscht ihn dann; ist sie zu dem Zeitpunkt nicht offen, beim nächsten Aufruf), spätestens beim Schließen des Tabs | Anwendung im Browser (`shared/neue-version.ts`); Datenschutzerklärung „Weitere Einträge“ |
| Zugriffsprotokolle des vorgelagerten Webservers | 14 Tage | Betrieb am Host; Datenschutzerklärung „Protokolldateien“ |
| Zugriffsprotokolle des Webservers der Anwendung, Protokolle der Anwendung | **keine**; Ziel 14 Tage, noch nicht ausgerollt | Betrieb am Host; unter „Was nicht gelöscht wird“ (#485, #336) |
| Zähler der Rate-Limits | höchstens etwa 16 Minuten, nur im Arbeitsspeicher (Suche, Suchrückmeldung sowie Ignorieren und Wege laden am Braunbrocken höchstens elf Minuten) | Anwendung; Datenschutzerklärung zu Suche, Rückmeldung zur Suche, Meldungen, Feedback, Einladungen, Gegenlesen, Braunbrocken (Wege) |
| Zähler des Tagesdeckels (Kennung und Zahl der Anlagen des laufenden UTC-Tages) | bis zum Ende des UTC-Tages plus ein Aufräumtakt (eine Minute), nur im Arbeitsspeicher; ein Neustart verwirft sie | Anwendung (`utils/tagesdeckel.py`); Datenschutzerklärung noch ohne eigenen Satz (Fachfrage im PR) |
| Monatszähler der Braunbrocken-Wege (Kennung und Zahl der mitgezählten Wege des laufenden UTC-Monats, weder Weg noch Einwurf, #1148) | bis zum Ende des UTC-Monats plus ein Aufräumtakt (eine Minute), nur im Arbeitsspeicher; ein Neustart verwirft sie | Anwendung (`wege_monatsdeckel` in `utils/tagesdeckel.py`); Jura 22. und 23.12.2026, Kurzprüfung; Datenschutzerklärung im Absatz zur Drosselung am Braunbrocken |
| Einladung mit Team im Browser (localStorage `gutgesagt-einladung-team`): Code, Ablauf | drei Tage gültig | gelöscht bei Nein oder gespeichertem Beitritt, wenn die offene Team-Einladung am Konto die Frage übernimmt, wenn schon dabei oder wenn die Seite angemeldet sagt, dass die Einladung nicht mehr gilt; beim Abmelden und wenn sich in diesem Browser ein anderes Konto anmeldet (`auth/auth.service.ts`); abgelaufene Einträge beim nächsten Aufruf der Einladung; `einladung/team-merker.ts` |
| Code einer Einladung im Verlaufseintrag des Tabs (`history.state`): nur der Code | solange der Browser den Eintrag behält | der Browser; „Nein“ zur Team-Frage und „Anderen Link einfügen“ nehmen ihn aus dem aktuellen Eintrag; frühere Einträge behalten ihn; `einladung/einladung.component.ts` |
| Sicherungskopien | bis zu 28 Tage (7 Tages-, 4 Wochenstände) | `mvp/scripts/backup/backup.sh`; unter „Was nicht gelöscht wird“ |
| Beta-Zugänge (`managed-users.json`) | auf Test und Produktion seit dem Realm-Umzug (20.11.2026) entfernt, die Zugänge sind Konten im Realm (#488); in der Entwicklung nur Beispielkonten | Schritt 4 im „Ablauf“ |

## Feedback

Die Tabelle `feedback` (Knopf „Feedback“ im Kopf der App, #343) trägt nur den Freitext,
eine **optionale Kontaktangabe**, den UTC-Tag und den Merker „erledigt“ (#425), keine
Kennung und keine Sitzung, auch bei angemeldeten Personen. Feedback über „Melden“ an
einer Karte (Kategorie `hinweis`, 16.12.2026) trägt dazu `inhalt_id` und `inhalt_typ`, den
Beitrag oder die Aussage, um die es geht, und nie einen Kontakt; Frist wie alles Feedback. Über die Kennung aus
„Ausgangspunkt“ ist Feedback deshalb nicht zu finden, und der Ablauf oben erfasst es
nicht.

- **Frist:** Nach 180 Tagen löscht ein täglicher Task die ganze Zeile samt Kontakt
  (`services/feedback_service.py`, `loeschen_im_takt`, `AUFBEWAHRUNG_TAGE`). Er hängt
  nicht am abschaltbaren Bereinigungsjob. Die Frist gilt für offenes wie für
  erledigtes Feedback; „erledigt“ ändert an ihr nichts.
- **Frist „Was hat dich gestört?“:** Feedback mit der Kategorie `gestoert` (Knopf der
  Startphase, Basisfunktion mit Not-Aus `SEMANTIC_SEARCH_FEEDBACK_GESTOERT_AKTIV`) trägt nie einen Kontakt. Ab dem 31.12.2026
  (UTC) löscht derselbe Task alle Zeilen dieser Kategorie, gleich wie alt
  (`domain/feedback_gestoert.py`, `GESTOERT_GELOESCHT_AB`); ab demselben Tag nimmt der
  Dienst keine neuen an (Datumsprüfung, unabhängig vom Not-Aus).
- **Einzeln:** Ein Admin löscht ein einzelnes Feedback samt Kontakt in der
  Feedback-Karte des Admin-Dashboards („Löschen“, mit Rückfrage), etwa wenn es
  beantwortet ist und nicht bis zur Frist bleiben soll (#425). Nur Admins
  (`DELETE /api/v1/feedback/{id}`).
- **Auf Antrag:** Die Person nennt die Kontaktangabe, die sie hinterlassen hat; ein
  Admin löscht die Zeilen mit dieser Angabe, ohne Rücksicht auf Groß- und
  Kleinschreibung und Leerzeichen am Rand
  (`DELETE FROM feedback WHERE lower(btrim(kontakt)) = lower(btrim('<angabe>'));`,
  vorher mit `SELECT` prüfen). Zeigt das `SELECT` nur einen Eintrag, geht das auch
  über „Löschen“ im Admin-Dashboard (unter „Offen“ oder „Erledigt“; die Karte sucht
  nicht nach Kontakt).
  Ohne Kontaktangabe ist Feedback keiner Person zuzuordnen. Nennt der Freitext selbst
  die Person, ist das wie bei Beiträgen eine Einzelfallprüfung.
- Backups: wie unten unter „Was nicht gelöscht wird“, bis zu 28 Tage.

## Suchrückmeldung

Stand 30.11.2026, Wortlaut der Datenschutzerklärung „Rückmeldung zur Suche“: Jura
30.11.2026. Die Tabelle `suche_rueckmeldung` („Passt nicht zu meiner Suche“, „Nichts
Passendes dabei?“; GLOSSARY.md „Suchrückmeldung“) trägt den Suchtext (höchstens 500
Zeichen), die erkannte Aussage (ID und Wortlaut), den Themenfilter, die gezeigten Treffer
(Beitrags-IDs mit Gruppe und Rohscore), den markierten Treffer oder keinen, einen
optionalen Freitext (höchstens 300 Zeichen), den UTC-Tag und den Merker „erledigt“. Keine
Kennung, keine Sitzung, kein Pseudonym und keine Adresse, auch bei angemeldeten Personen;
der Ablauf oben erfasst sie deshalb nicht.

- **Frist:** 90 Tage ab dem Eingangstag. Ein täglicher Task (dazu um Mitternacht UTC)
  löscht die ganze Zeile (`services/suche_rueckmeldung_service.py`, `loeschen_im_takt`,
  `AUFBEWAHRUNG_TAGE`), offen oder erledigt. Er hängt weder am abschaltbaren
  Bereinigungsjob noch am Not-Aus `SEMANTIC_SEARCH_SUCHE_RUECKMELDUNG_AKTIV`.
- **Einzeln:** Ein Admin löscht eine Rückmeldung in der Karte „Unpassende Treffer“ des
  Admin-Dashboards („Löschen“, mit Rückfrage; `DELETE /api/v1/suchrueckmeldung/{id}`).
- **Auf Antrag:** Die Person nennt Suchtext und Tag; ein Admin sucht die Zeile
  (`SELECT id, suchtext, eingegangen_am FROM suche_rueckmeldung WHERE eingegangen_am =
  '<tag>' AND suchtext ILIKE '%<teil>%';`) und löscht sie im Admin-Dashboard oder mit
  `DELETE FROM suche_rueckmeldung WHERE id = '<id>';`. Nennt der Such- oder Freitext eine
  dritte Person, ist das eine Einzelfallprüfung wie bei Beiträgen.
- **Beiträge:** Die gezeigten Treffer sind nur Beitrags-IDs. Wird ein Beitrag gelöscht
  oder anonymisiert, bleibt seine ID in der Rückmeldung stehen, bis deren Frist abläuft;
  sie verweist dann ins Leere und trägt keinen Personenbezug.
- **Aussagen:** Anders als die Treffer ist die erkannte Aussage auch als Wortlaut kopiert
  (`aussage_text`). Wird eine Aussage auf Antrag gelöscht oder geändert, etwa weil sie
  eine dritte Person nennt, bleibt ihr Wortlaut sonst bis zu 90 Tage hier stehen. Mit
  dem Antrag deshalb auch die Rückmeldungen dazu löschen
  (`DELETE FROM suche_rueckmeldung WHERE aussage_id = '<id>';`, vorher mit `SELECT`
  prüfen); der Suchtext kann denselben Wortlaut tragen
  (`... WHERE suchtext ILIKE '%<teil>%'`).
- Backups: wie unten unter „Was nicht gelöscht wird“, bis zu 28 Tage.

## Einladungen

Die Tabelle `einladungen` (#429) trägt eine Notiz, die Zahl erlaubter und erfolgter Einlösungen,
den letzten gültigen Tag und ob die Einladung abgeschaltet ist. Sie enthält **keine
Mail-Adresse und keine Kennung**: Wer eine Einladung einlöst, erhöht nur den
Zähler. Wird bei einem Teamlink ein Konto neu angelegt, entsteht dazu befristet eine offene
Team-Einladung mit der Kennung dieses Kontos (Tabelle `offene_team_einladungen`, siehe
„Fristen“). Die Mail-Adresse geht beim Einlösen an Keycloak und wird in Gut gesagt weder
gespeichert noch geloggt. Über die Kennung aus „Ausgangspunkt“ ist in `einladungen` deshalb
nichts zu finden, und der Ablauf oben erfasst diese Tabelle nicht; die offenen
Team-Einladungen erfasst er.

- **Notiz:** Das Dashboard bittet, keine Namen oder Mail-Adressen einzutragen. Steht doch
  einer darin, ist das eine Einzelfallprüfung; die Notiz lässt sich in der Datenbank
  ändern.
- **Aufbewahrung:** ohne Frist. Einladungen bleiben stehen, auch abgelaufene; sie tragen
  keinen Personenbezug.
- **Löschen:** Eine nie eingelöste Einladung löscht ein Admin im Dashboard mit „Löschen“
  (`DELETE /api/v1/einladungen/{id}`), samt Notiz und Team. Eingelöste bleiben (409), sie
  lassen sich nur beenden. Pflicht beim vorbereiteten Teamlink nach Gruppe (abgeschaltet,
  ohne Tag der Zustimmung): Lehnt die Gruppe ab oder antwortet sie bis zur Frist nicht, löscht
  ein Admin ihn, damit der Name der Gruppe nicht stehen bleibt (Jura 08.12.2026).
- **Konto im Realm:** Löschen wie bisher in Keycloak; dass es über eine Einladung entstand,
  steht nirgends. Wer Keycloak-Admin ist, kann bei einem persönlichen Link aber den
  Zeitpunkt der Kontoanlage (oder einer Anfrage an `/einloesen` im Access-Log) mit dem
  Zähler vergleichen.
- **Nie benutzte Konten:** Sie löscht der tägliche Task unter „Fristen“ (#538): kein Passwort
  (kein Credential), keine Verknüpfung mit einem Identity Provider, und dazu entweder
  Mail-Adresse nicht bestätigt und Pflichtaktion „Terms and Conditions“ offen (Konten von vor
  0.9.8, als Keycloak die Nutzungsbedingungen noch fragte), oder „Passwort festlegen“ noch am
  Konto (`KeycloakKonten.nie_benutzte_loeschen`). Vorab
  angelegte Konten der Netzbegrünung sind verknüpft und bleiben. Woher ein Konto stammt,
  sieht der Task nicht: Ein in Keycloak von Hand angelegtes Konto ohne Passwort geht nach der
  Frist ebenso, wenn es „Passwort festlegen“ trägt (oder, aus der Zeit vor 0.9.8, unbestätigt die
  alte Pflichtaktion); ohne eine davon bleibt es. Ohne Zugang zur
  Keycloak-Admin-Schnittstelle (Dev-Stack) läuft dieser Teil nicht.
- **Link geöffnet, aber kein Passwort:** Der Link in der Mail bestätigt die Adresse, sobald die
  Person ihn öffnet und bestätigt (Pflichtaktion `VERIFY_EMAIL` im Link), noch vor dem Passwort.
  Bricht sie danach ab, ist die Adresse bestätigt, aber „Passwort festlegen“
  (`UPDATE_PASSWORD`) steht noch am Konto; Keycloak nimmt es erst weg, wenn ein Passwort gesetzt
  ist. Auch ein solches Konto gilt als nie benutzt und geht nach derselben Frist (Entscheidung
  20.11.), auch wenn sie den Nutzungsbedingungen schon zugestimmt hat. Beta-Zugänge (#488)
  tragen „Passwort festlegen“ nicht am Konto und bleiben, auch ohne Passwort: Ihre Beiträge
  sind schon dorthin umgezogen. Das Merkmal tragen erst Konten, die nach dieser Änderung
  über eine Einladung entstehen; ältere mit bestätigter Adresse und ohne Passwort bleiben.
  Wird ein solches Konto später mit dem Netzbegrünung-Login verknüpft, fragt Keycloak beim
  ersten Anmelden einmal nach einem Passwort.

## Teams

Eine Einladung kann zu einem Team gehören (GLOSSARY „Teamlink“): An `einladungen` stehen dann
zusätzlich Teamname, Motiv, Saison und Teamart, bei einem Team nach Gruppe dazu der Tag der
schriftlichen Zustimmung der Gruppenleitung (Nachweis nur für Admins, ohne Namen; bleibt mit der
Einladung stehen, siehe „Einladungen“), weiter ohne Mail-Adresse und ohne Kennung. Eine
Mitgliedschaft (`team_mitgliedschaften`) entsteht nur, wenn die Person angemeldet auf der Seite
der Einladung ausdrücklich einwilligt (Wortlaut `team-2026-11-28`, vorher `team-2026-11-26`, gespeichert mit Kennung und Zeitpunkt an
der Mitgliedschaft). Sie trägt **keinen Bezug zur Einladung**. An der Mitgliedschaft steht nicht,
welche Einladung jemand genutzt hat. Befristet steht sie nur als offene Team-Einladung an einem neu angelegten Konto
(ADR 0008); ohne Ja entsteht keine Mitgliedschaft.

- **Widerruf der Zustimmung einer Gruppe (Team nach Gruppe):** Ein Admin benennt das Team im
  Admin-Dashboard mit „Team umbenennen“ in einen neutralen Namen nach Anlass, Ort oder Saison um
  (in eine andere Gruppe nur mit neuer Einwilligung der Mitglieder), an Einladungen,
  Mitgliedschaften, Nummernzähler, Wochen- und Stundenzählern und Quests zugleich; die
  Einladungen werden zu einem Team nach Anlass, Ort oder Saison, das Datum der Zustimmung wird
  geleert. Mitgliedschaften, Nummern und Einwilligungen bleiben. Der Nachweis
  `team_umbenennungen` hält nur den neuen Namen fest, nicht den der Gruppe.
- **„Team verlassen“:** Die Person löscht ihre Mitgliedschaft unter „Meine Teams“ selbst; der
  Eintrag ist sofort gelöscht (`DELETE /api/v1/teams/meine/{id}`). Das ist der Widerruf der Einwilligung für dieses Team. Die Nummer wird
  nicht neu vergeben (`team_nummern` zählt weiter, ohne Kennung).
- **Löschung des Kontos:** Alle Mitgliedschaften und die Antwort auf „Team öffentlich am
  Namen zeigen“ gehen sofort mit (Schritt 2, `person_loeschen.sql`).
- **Nie benutzte Konten (#538):** Mitgliedschaften, die vor dem Ausrollen der Frage im
  angemeldeten Konto schon beim Anlegen entstanden sind, können an Konten hängen, die nie benutzt
  wurden.
  Löscht der tägliche Lauf ein nie benutztes Konto im Realm, löscht er
  danach auch dessen Mitgliedschaften und `team_oeffentlich`
  (`TeamRepository.konten_loeschen`), auch wenn der Lauf im Realm mittendrin abbricht.
- **Widerruf der Art.-9-Einwilligung:** erfasst die Mitgliedschaften nicht, denn sie hängen an
  ihrer eigenen Einwilligung; die Person widerruft sie mit „Team verlassen“.
- **Teams am Namen:** werden nicht gespeichert, sondern beim Ausliefern eines Beitrags aus den
  Mitgliedschaften der aktuellen Saison und `team_oeffentlich` gelesen; nach „Team verlassen“
  oder einem Nein verschwinden sie mit der nächsten Antwort.
- **Admins:** sehen je Team nur die Zahl der Mitglieder. Eine Liste, einen Export oder eine
  API auf fremde Mitgliedschaften gibt es nicht; die Daten liegen nur in der Datenbank.
- **Sicherungskopien:** Gelöschte Mitgliedschaften stehen dort bis zu deren Ablauf weiter (bis
  zu 28 Tage, unter „Was nicht gelöscht wird“).
- **Kennungen umstellen:** Die Tabellen `team_mitgliedschaften` und `team_oeffentlich` stellt
  das Umstellen der Kennungen mit um (`services/wartung/kennungen_umstellen.py`).

## Vier Fallen

- **Sitzungskennung vor `content_reports`.** Wird Schritt 2 vor Schritt 1 ausgeführt,
  ist der einzige Weg von der UUID zu den `usage_events` dauerhaft weg. Findet
  Schritt 1 nichts, sind die Ereignisse dieser Person nicht bestimmbar — das gehört
  so ins Protokoll, es ist kein Fehler des Laufs.
- **Anonymisieren vor Löschen.** Erst der Payload-Lauf über alle vier Felder, dann
  die Einzelfall-Löschungen. Andersherum fehlen die gelöschten Punkte im
  Anonymisierungslauf, und ein Punkt mit fremden Mitautoren wäre schon weg.
- **Erst die Sitzung, dann die Daten.** Der Semantic-Service legt den Anzeigenamen aus
  dem Header `X-User-Display-Name` neu an, sobald er ihn nicht im Prozess-Cache hat
  (`services/anzeigename_service.py`), und solange das Anmelde-Cookie gilt, kann die Person
  neue Sätze, Stimmen, Einwürfe und Beiträge anlegen. Das Cookie läuft **gleitend**: 14 Tage
  ab der letzten Nutzung (`BFF/Program.cs`, `ExpireTimeSpan` und `SlidingExpiration`, in
  beiden Zweigen). Deshalb steht „Sitzung beenden“ vor Schritt 1: Ist das Cookie
  abgewiesen, kommt nichts mehr nach, und ein Lauf genügt. Wer die Reihenfolge vertauscht
  oder die Prüfung im BFF-Log nicht sieht, lässt Schritt 1 bis 3 nach dem Beenden der
  Sitzung noch einmal laufen; alle drei sind wiederholbar.
- **`VACUUM FULL` danach.** `DELETE` markiert in PostgreSQL nur; die alten Kennungen
  stehen bis zum Table-Rewrite physisch auf der Platte.

## Was nicht gelöscht wird

- **`search_events`** trägt seit der Migration vom 19.08.2026 (unten) nur `actor_hash`,
  ein täglich rotierendes HMAC-SHA256 über Kennung + UTC-Datum
  (`services/search_tracking_service.py`, `tagespseudonym`).
  Ohne Geheimnis nicht umkehrbar, mit Geheimnis nur für den laufenden Tag nachrechenbar
  (ältere Tage tragen kein Pseudonym mehr, siehe Frist): Löschen auf Antrag ist unmöglich
  und mangels Personenbezug auch nicht geschuldet.
  **Vorher prüfen, ob die Zielumgebung migriert ist** — auf einem Stand ohne
  `actor_hash` stehen dort Suchanfrage im Klartext, Kennung und IP-Hash, und dann ist
  `DELETE FROM search_events WHERE user_id = …` sehr wohl nötig
  (`mvp/backend/postgres-app/migrations/2026-08-19-search-events-pseudonymisieren.sql`).
  Der Zeitstempel trägt nur den UTC-Tag, keine Uhrzeit: Sonst ließe sich eine Aussage,
  die eine Suche angelegt hat, über ihren Anlagezeitpunkt einem Suchereignis und damit
  einem Tagespseudonym zuordnen. Bestandsumgebungen schneiden alte Uhrzeiten mit
  `mvp/backend/postgres-app/migrations/2026-10-26-search-events-nur-tag.sql` ab (samt
  `VACUUM FULL search_events`). In Backups stehen die alten Uhrzeiten, bis diese
  herausrotiert sind; ebenso in Anwendungsprotokollen älterer Stände die Zeilen je
  Suche („Tracking search“, „Search request“, „Statement already exists with ID …“,
  „Successfully created new statement with ID …“, „Found entry with id …“, „Query
  polarity …“ mit Wörtern aus dem Suchtext), die der Dienst auf INFO nicht mehr schreibt.
  Die Spalte `id` ist seit #275 eine zufällige UUID, keine fortlaufende Nummer: Eine
  Nummer ergab die Reihenfolge der Suchen eines Tages, und die ließ sich an ruhigen
  Tagen mit der Reihenfolge der Aussagen aus Suchen abgleichen. Bestandsumgebungen
  stellen mit `mvp/backend/postgres-app/migrations/2026-10-27-suchereignisse-reihenfolge.sql`
  um; dabei wird die Tabelle neu geschrieben, die alten Nummern stehen danach nicht mehr
  in ihr. In Backups und im WAL stehen sie, bis diese herausrotiert sind.
  Auch die physische Reihenfolge der Zeilen (`SELECT` ohne `ORDER BY`, `ctid`, die
  Reihenfolge in `pg_dump`) und die Systemspalte `xmin` folgen dem Einfügen: Jede Suche
  schreibt ihr Suchereignis in einer eigenen Transaktion, deren Nummer mit jeder Suche
  steigt. Das gilt seit der Umstellung zu #495 nur noch für den laufenden Tag, denn
  abgeschlossene Tage haben keine Einzelzeilen mehr (siehe Frist). Von #337 bis dahin schrieb
  der Bereinigungsjob jeden abgeschlossenen Tag gemischt neu; das entfällt. Die alten
  Zeilenversionen und ihre Einträge im Index auf `timestamp` stehen physisch in der Datei,
  bis ein `VACUUM` ihren Platz freigibt (nur mit Werkzeugen lesbar, die Seiten roh auslesen);
  in Backups und im WAL, bis diese herausrotiert sind.
  **Frist:** Suchereignisse bleiben nur bis zum Ende ihres UTC-Tages als Einzelzeilen
  (#495). Den Tag danach verdichtet der tägliche Task der Löschfristen
  (`services/loeschfristen_service.py`, `SearchTrackingRepository.verdichten_vor`) zu
  einem Tageszähler und löscht die Einzelzeilen samt Pseudonym und `id` (#289). Er läuft
  beim Start des Dienstes, täglich und kurz nach Mitternacht (UTC) und hängt wie die
  übrigen Fristen nicht am abschaltbaren Bereinigungsjob. Der erste Lauf nach dem Update
  verdichtet auch alle älteren Tage, die bis dahin 90 Tage als Einzelzeilen blieben; eine
  Migration braucht es dafür nicht, das Schema bleibt. `SEMANTIC_SEARCH_SEARCH_EVENT_RETENTION_DAYS`
  gibt es nicht mehr; ist sie noch gesetzt, wird sie nicht beachtet. Scheitert ein Lauf,
  folgt der nächste nach einer Stunde. Geht eine Suche kurz vor Mitternacht erst nach dem
  Lauf ein, holt sie ein zweiter Lauf fünf Minuten später ab (`NACHZUEGLER_SEKUNDEN`) und
  addiert sie zum Tageszähler (die Personen dieses Tages können dabei eine Person doppelt
  zählen). `GET /metrics/searches-per-user` rechnet seitdem aus den Tageszählern (Suchen je
  Personentag) und liefert keinen Median mehr. Physisch verschwinden die gelöschten Zeilen
  erst, wenn PostgreSQL den Platz wiederverwendet (Autovacuum); in Backups stehen sie bis zu
  28 Tage weiter.
- **`suchen_je_tag`** (Tageszähler der Suchen) trägt je UTC-Tag nur die Zahl der Suchen,
  die Zahl der Suchen ohne Treffer (seit #467, für die Bilanz) und die Zahl der Personen
  (verschiedene Tagespseudonyme, beim Verdichten gezählt; Besucher je Anschluss), kein
  Pseudonym: nichts, was sich einer Person zuordnen ließe. Keine Frist. Aus ihm kommen für
  abgeschlossene Tage die Personen pro Tag und ihr Wochenmittel in der Bilanz.
- **`suchen_ohne_treffer`** trägt nur Aussage-ID, Montag der Woche, Anzahl der Suchen
  und Anzahl der Personen, weder Kennung noch Pseudonym: nichts, was sich einer Person
  zuordnen ließe. Welche Tagespseudonyme (dieselben wie in `search_events` am laufenden Tag)
  eine Aussage heute schon gezählt haben, liegt nur im Arbeitsspeicher (als SHA-256-Prüfwert)
  und wird um Mitternacht (UTC) verworfen. Weil das Tagespseudonym eines Besuchers nur noch
  aus dem Anschluss entsteht, zählt je Anschluss und Aussage höchstens eine Person; den
  Anschluss-Prüfwert aus #496 braucht es dafür nicht mehr. Die Personen einer Woche sind die
  Summe der Personen je Tag, ein Pseudonym über Tagesgrenzen gibt es auch hier nicht. Wochen älter als acht löscht ein täglicher Task von
  selbst (`services/suchen_ohne_treffer_service.py`, `loeschen_im_takt`).
- **`suchanfrage_freigaben`** (Vormoderation, Entscheidung des Maintainers vom 13.11.2026)
  trägt je geprüfter unbeantworteter Suchanfrage nur Aussage-ID, ob sie freigegeben oder
  abgelehnt ist, und den Zeitpunkt der Entscheidung, weder Text noch Kennung des Admins:
  nichts, was sich einer Person zuordnen ließe. Beim Einspielen wird nichts nachgetragen;
  eine Zeile entsteht erst mit der Entscheidung. Keine eigene Frist: Die Zeile bleibt, solange
  die Aussage besteht, und geht mit ihr, wenn ein Admin sie endgültig entfernt
  (`ModerationService.delete_content`, `repositories/suchanfrage_freigabe_repository.py`).
- **`aussage_themen`** (#363) trägt je Zuordnung nur Aussage-ID, Thema und
  Zuordnungsart, weder Kennung noch Zeitpunkt: nichts, was sich einer Person zuordnen
  ließe. Keine Frist. Aussagen werden nicht gelöscht; wird eine gesperrt, bleiben ihre
  Zeilen stehen, gehen aber nicht mehr ins Testset. Das **Testset**
  (`GET /statement/themen/testset`, nur Admins, Knopf „Testset herunterladen“ unter
  Admin → Themen) ist eine Datei mit Aussage-ID, Text der Aussage, Themen und
  Zuordnungsart, ohne Aussagen aus Suchanfragen (`services/aussage_themen_service.py`,
  `fuers_testset`). Wer es herunterlädt, verwaltet die Kopie selbst; der Text einer
  vorab angelegten Aussage stammt von einer Person und kann, wie jeder Beitrag, Namen
  enthalten.
- **`einwurf_themen`** trägt je Thema eines Einwurfs nur Einwurf-ID und Thema, weder Kennung
  noch Zeitpunkt. Gewählt beim Einwerfen, danach von jeder angemeldeten Person änderbar
  (`PUT /api/v1/rawinput/{id}/themen`); wer gewählt oder geändert hat, wird nicht gespeichert,
  nur der Einwerfer steht am Einwurf. Keine eigene Frist:
  Die Zeilen gehen per CASCADE mit dem Einwurf, durch die Löschfrist der Einwürfe wie durch das
  Löschkommando (Schritt 2).
- **Braunbrocken-Wege** (Fundstück-Feature, Jura 17.12.2026, Entscheidung „C Nur Summen“): Welchen
  Weg eine Person an einem Braunbrocken wählt, wird nicht gespeichert, auch nicht „Ignoriert“ mit
  Person. Ausnahme Antworten: Der Weg führt ins normale Beitragsformular (Sebastian 18.12.2026);
  Aussage und Antwort sind ein Beitrag wie jeder andere und tragen die Person als Autorin, mit den
  Fristen und dem Löschkommando für Beiträge (Jura 18.12.2026, M1). Am Braunbrocken hängt davon
  nichts; gezählt wird nur die Summe. „Ignoriert“ ist ein Zustand des Braunbrockens (`raw_inputs.status`) ohne
  Person. Die Einwurf-ID eines Wegs steht im Body (`POST /rawinput/weg`), nicht in der Adresse,
  und der Webserver der Anwendung schreibt für diesen Pfad keine Zeile (Jura 18.12.2026, M3).
  Der vorgelagerte Webserver protokolliert weiter Adresse und Zeit der Anfrage, aber weder Einwurf noch Weg (V16).
  Anders das Laden der Wege (`GET /rawinput/{id}/wege`): Beide Webserver protokollieren es mit der
  Einwurf-ID im Pfad, wie jeden Abruf eines Einwurfs. Daraus geht hervor, dass eine Adresse einen
  Braunbrocken geöffnet hat, nicht, welchen Weg sie gewählt hat; Fristen wie bei den
  Zugriffsprotokollen (#1148).
  **`braunbrocken_wege_summen`** trägt nur Monat, Weg und Anzahl, keine Kennung, keinen Einwurf,
  keine Zeit genauer als der Monat; Zahlen unter zehn zeigen wir in keiner Ansicht, den
  laufenden Monat gar nicht (Jura 18.12.2026, M2). Wir zählen ignorierte
  Braunbrocken je Monat, ohne Namen und ohne Bezug zur Person; diese Zahlen bleiben nach der
  Löschfrist des Einwurfs bestehen. Keine Frist, nichts zu löschen beim Löschkommando.
- **`einwurf_ziele`** (Fundstück-Feature) hängt einen Goldnugget als „Dazu passt ein Fundstück“ an
  einen Beitrag (Schalter `fund_als_herkunft`, aus); dazu wer und wann. Die Person, die verknüpft
  hat, oder ein Admin löst sie (`DELETE /rawinput/{id}/herkunft/{content_id}`). Geht per CASCADE
  mit dem Einwurf; die Kennung wird beim Löschkommando und Löschauftrag geleert.
- **`varianten`** (#356) trägt je Variante nur ihre ID und die ID des Originals, weder
  Kennung noch Zeitpunkt: nichts, was sich einer Person zuordnen ließe. Wer die Variante
  gespeichert hat, steht an ihr selbst. Löscht der Autor einen Beitrag oder entfernt ihn ein
  Admin oder die Löschfrist, gehen seine Zeilen mit, als Variante wie als Original, und zwar
  vor dem Beitrag (`BeitragLoeschenService.loeschen`, `ModerationService.delete_content`);
  gesperrte zählen am Original nicht mit. Keine Frist.
- **Backups** unter `/opt/gutgesagt-backups` halten 7 Tages- und 4 Wochenstände
  (`mvp/scripts/backup/backup.sh:12,28-29`), gelöschte Daten leben dort bis zu 28 Tage
  weiter. Selektives Editieren von
  `pg_dump`-Archiven und Qdrant-Snapshots ist nicht praktikabel: nach jedem
  `restore.sh` ist der Löschlauf zu wiederholen. **Vor** `restore.sh` die Zeilen
  „Content … deleted“ aus dem Anwendungsprotokoll sichern und diese IDs danach erneut löschen.
  Grenzen: Ausgetragene Herkunftsnotizen stehen so nicht im Protokoll; ist der Host weg, ist es
  auch das Protokoll; kommt die 14-Tage-Frist für Anwendungsprotokolle, reicht es nicht mehr für
  28 Tage. Ganz gelöschte Sätze und Übungen stehen nicht im Protokoll; nach einem Restore können
  sie wieder auftauchen.
- **Logs.** Einzelne Zeilen zu entfernen ist nicht vorgesehen. Was darin stehen kann,
  am Code geprüft am 26.10.2026 (Stand nach #284):
  - **Kennungen:** Ab INFO steht in BFF und Semantic-Service keine Kennung im Klartext,
    nur ihr achtstelliges Pseudonym. Beide Dienste rechnen dasselbe (erste acht
    Hex-Zeichen von SHA-256): `log_pseudonym()` in `app/core/logging.py` und
    `LogPseudonym.Of()` in `BFF/Logging/LogPseudonym.cs`; dieselbe Kennung hat also in
    beiden Logs dasselbe Pseudonym. Das Pseudonym ist ein ungesalzener Hash: über Zeilen
    verkettbar und bei bekanntem Kennungsraum zurückrechenbar (Docstring von
    `log_pseudonym()`), bei Kennungen wie `user-001` also kein Schutz. Das gilt auch für
    Admins (manueller Cleanup, `api/v1/usage.py`); die Moderationsaktionen nennen sie seit
    #271 gar nicht mehr, sie steht nur in `content_reports.reviewed_by`.
  - **BFF:** keine E-Mail-Adressen. Beim Beta-Zugang stehen erfolgreiche Anmeldungen und
    Fehlversuche mit falschem Passwort mit dem Pseudonym der `UserId` im Log
    (`BFF/Services/ManagedUserService.cs`, `BFF/Controllers/AuthController.cs`, Level
    Information/Warning), ebenso ein Beta-Zugang mit reservierter Kennung (Error). Über
    `managed-users.json` ist die `UserId` einer Adresse zugeordnet; wer die Datei hat,
    rechnet das Pseudonym durch Ausprobieren der wenigen `UserId`s zurück. Auf
    Debug steht das Pseudonym bei jeder angemeldeten Anfrage
    (`BFF/Proxy/IdentityHeaderTransform.cs`). Warnzeilen nennen den Pfad unverändert
    (Fehlerzeilen seit #422 nicht mehr, `BFF/Program.cs`); seit #284 trägt kein Pfad,
    den das Frontend aufruft, eine Kennung (die
    Nutzungsstatistik unter „Meine Antworten“ heißt `/api/v1/usage/users/me/usage-stats`,
    der Besuch beim Anmelden `/api/v1/usage/users/me/besuch`, die Person kommt aus
    der Anmeldung). Unabhängig davon sind die Zeilen unterdrückt, in
    denen YARP jede Weiterleitung mit Ziel-URL und ASP.NET Core jede Anfrage mit Pfad
    („Request starting“) protokolliert: Die Kategorien `Yarp` und
    `Microsoft.AspNetCore` stehen im Code auf `Warning` (`BFF/Program.cs`), unabhängig von
    `BFF/appsettings.json`. Ein Log-Level von außen für genau diese Kategorien ändert daran
    nichts. Eines für eine Unterkategorie (etwa `Logging__LogLevel__Yarp.ReverseProxy` oder
    `Logging__LogLevel__Microsoft.AspNetCore.Hosting`) übersteuert die Regel aber und bringt
    die Pfade zurück.
  - **Semantic-Service, Texte:** Ab INFO steht weder die Suchanfrage (`api/v1/search.py`,
    nur `limit`; Fehlerzweig in
    `repositories/implementations/qdrant/statement_repository.py`) noch der Text einer
    Aussage. Auf DEBUG stehen die ersten 50 Zeichen jeder Aussage, die die Suche unter der
    Schwelle aussortiert (`services/search/search_orchestrator.py`); da jede Suchanfrage
    als Aussage gespeichert wird (`api/v1/search.py`), sind das auch frühere Suchanfragen
    anderer, ohne Bezug zu einer Person. Ebenfalls auf DEBUG steht die Suchanfrage selbst,
    wenn sie eine aufgehobene Verneinung enthält (`utils/negation_detector.py`; nur bei
    eingeschaltetem Polaritätsfilter, Default an, `core/config.py`, und wenn die Suche
    Treffer hat, `services/polarity_filter_service.py`). Der Dev-Stack läuft auf DEBUG
    (`mvp/docker-compose.dev.yml`). Auf INFO steht die Herkunft eines neuen Kommentars
    oder einer neuen Hintergrundinfo als eingegebener Text (`reference_string`,
    `api/v1/commentary.py`, `api/v1/generic_text.py`), also meist ein Link oder eine
    Fundstelle, ohne Bezug zu einer Person. Beim Seeding stehen auf INFO die Titel der
    eingespielten Beiträge (`services/orchestration/content_orchestrator.py`), kuratierte
    Daten aus dem Repo. Die Zugriffszeilen von uvicorn sind unterdrückt
    (`uvicorn.access` auf `WARNING`, `app/core/logging.py`).
  - **Fehlerzeilen (BFF und Semantic-Service):** Seit #422 nennen sie von einer Ausnahme
    nur Typ und Stack, nicht ihren Fehlertext, der oft Eingabewerte trägt (eine
    Validierungsmeldung den abgelehnten Wert, ein Datenbankfehler die Parameter der
    Abfrage). Im Semantic-Service schreibt der Formatter Tracebacks so
    (`ausnahme_ohne_fehlertext()` in `app/core/logging.py`, auch für unbehandelte Ausnahmen,
    die uvicorn meldet), und die Log-Aufrufe setzen statt der Ausnahme nur
    `type(e).__name__` in den Text. Für Aufrufe im `except`-Block, die die Ausnahme
    direkt verwenden, prüft das `tests/unit/core/test_kein_fehlertext_im_log.py`
    am Quelltext; einen Fehlertext, der erst über eine Variable ins Log geht, sieht der
    Test nicht. Ebenso seit #422 ohne Eingabe: abgelehnte und bereinigte Herkunfts-Adressen
    (`utils/url_validator.py`, `services/content/reference_service.py`), ein unbekannter
    Meldegrund und ungültige IDs von Beiträgen und Meldungen
    (`services/moderation_service.py`, `services/usage_tracking_service.py`, Test
    `tests/unit/services/test_ungueltige_id_nicht_im_log.py`). Die Skripte für
    Sicherung und Wiederherstellung von Qdrant (`scripts/backup_qdrant.py`,
    `scripts/restore_qdrant.py`) schreiben mit demselben Formatter. Im BFF schreibt die
    Konsole mit `AusnahmeOhneFehlertextFormatter`
    (`BFF/Logging/`), im Code gesetzt, sodass ein `Logging__Console__FormatterName` von
    außen ihn nicht ersetzt; Fehlerzeilen zu einer Anfrage nennen den Pfad nicht.
    **Altbestand:** Zeilen von vor #422 können Fehlertexte samt Eingabewerten tragen,
    bis sie aus dem `json-file`-Strom rotiert sind (Frist unten).
  - **Frontend-nginx:** schreibt seit #275 das Format `ohne_suchtext`
    (`mvp/frontend/gutgesagt-frontend/nginx.protokoll.conf`, für `nginx.conf` und
    `nginx.docker.conf` gemeinsam) nach stdout: Absenderadresse, Zeitpunkt,
    Methode, Pfad ohne Adresszusatz, Status, Größe und User-Agent, aber keinen Adresszusatz und keinen
    Referrer. Beide trugen den Suchtext: die Adresse bei jedem direkten Aufruf von
    `/result?searchQuery=…`, der Referrer bei jeder Anfrage, die diese Seite auslöst. Für
    die Suche selbst (`/api/v1/search/searchByText`, nur im Dev-Stack über dieses nginx)
    und für jeden direkten Aufruf der Ergebnisseite (`/result`, löst eine Suche aus)
    schreibt es keine Zeile: Ihre genaue Uhrzeit ließe sich, je Tag durchgezählt, mit dem
    Anlagezeitpunkt der Aussage aus derselben Suche verbinden. Ins Fehlerprotokoll
    (stderr, im selben `json-file`-Strom) schreibt es für fehlende Dateien keine Zeile
    (`log_not_found off`); die trug Adresse samt Adresszusatz und Referrer. Seit #422
    schreibt es überhaupt keine Fehlerzeile zu einer Anfrage mehr (`error_log … emerg` im
    http-Block): nginx kennt für Fehlerzeilen kein eigenes Format, und jede trüge Adresse,
    Anfrage samt Adresszusatz und Referrer, etwa im Dev-Stack `connect() failed …`, wenn
    das BFF nicht antwortet. Den Ausgang einer solchen Anfrage zeigt das Zugriffsprotokoll
    mit dem Status (413, 502 …). Zeilen außerhalb einer Anfrage (Start, Konfiguration,
    Worker) schreibt nginx weiter. Für die Linkvorschau der Ergebnisseite (#360) reicht
    es den Suchtext in einer internen Anfrage weiter: Die schreibt keine Zeile
    (`log_subrequest` ist aus), und beim Suchdienst kommt der Suchtext im Header
    `X-Suchtext` an, nicht in der Adresse; der Suchdienst loggt ihn nicht
    (`app/api/v1/linkvorschau.py`, `app/tests/integration/test_linkvorschau_nginx.py`). Belegt mit
    `app/tests/integration/test_webserver_protokoll.py` gegen das Image aus
    `mvp/frontend/gutgesagt-frontend/Dockerfile`. **Altbestand:** Bis #275 stehen
    Suchtexte in Adresse und Referrer im `json-file`-Strom (Frist siehe unten). Hinter dem
    vorgelagerten Reverse Proxy steht dort dessen Adresse, nicht die des Besuchers. Eine
    Kennung steht im Pfad nicht: Die Nutzungsstatistik
    unter „Meine Antworten“ fragt `/api/v1/usage/users/me/usage-stats`, die Rückmeldung
    beim Anmelden `/api/v1/usage/users/me/besuch` (`usage-tracking.service.ts`), und der
    Suchdienst nimmt die Person aus `X-User` (`api/v1/usage.py`). Das gilt ebenso für
    das Zugriffsprotokoll des vorgelagerten Reverse Proxy. **Altbestand:** Bis #284 stand die Kennung in beiden Protokollen im
    Klartext. Beim vorgelagerten Reverse Proxy verschwinden diese Zeilen mit dessen Frist.
    Das Frontend-nginx schreibt dagegen in den `json-file`-Strom, für den in Produktion
    keine Frist gilt (siehe Fristen unten); dort bleiben die alten Zeilen mit Kennung
    stehen, bis jemand den Strom am Host rotiert oder leert. Bei einer Auskunft oder
    Löschung also am Host nach der Kennung im Pfad `/api/v1/usage/users/` suchen; das
    gilt auch für Aufrufe aus einem noch zwischengespeicherten alten Frontend, die die
    alte Adresse weiter anfragen (Antwort 404).
  - **Vorgelagerter Reverse Proxy:** Sein Format steht nicht im Repo. Seit #275 schicken
    Browser als Referrer nur noch den Ursprung (`<meta name="referrer"
    content="strict-origin">` in `src/index.html`), der Suchtext kommt also nicht mehr
    über den Referrer hinein. **Offen:** Direkte Aufrufe von `/result?searchQuery=…`
    stehen dort weiter mit Suchtext, und je Suche steht eine Zeile
    `POST /api/v1/search/searchByText` mit voller IP und genauer Uhrzeit, die sich mit
    dem Anlagezeitpunkt der Aussage aus derselben Suche verbinden lässt. Abhilfe am Host:
    für diesen Pfad kein Zugriffsprotokoll, sonst ein Format ohne Adresszusatz und
    Referrer, wie im Frontend-nginx.
  - **Fristen:** Im Repo begrenzt nur der Dev-Stack die Größe der `json-file`-Logs
    (`mvp/docker-compose.dev.yml`, 20 MB × 3) — eine Größe, keine Frist. Die
    Produktionskonfiguration liegt nicht im Repo.
    - **Ziel (#422): höchstens 14 Tage** für alles im `json-file`-Strom (Anwendung,
      Frontend-nginx) und für die Protokolle des vorgelagerten Reverse Proxy. Der
      `json-file`-Treiber rotiert nur nach Größe; im Betrieb ist dafür eine Grenze von
      10 MB × 3 Dateien je Container vorgesehen, vorläufig, bis das Wachstum je Tag
      gemessen ist. Die Grenze hält die Frist nur, solange drei Dateien höchstens
      14 Tage Protokoll fassen; wächst ein Container langsamer, bleiben seine Zeilen
      länger stehen. **Noch nicht ausgerollt** (Stand 30.10.2026); bis dahin gilt der
      Stand darunter, und die Datenschutzerklärung nennt noch keine Frist
      (`docs/rechtstexte-luecken/pruefliste/P7.md`). Im Repo nicht belegbar, deshalb nur als
    Stand der Bestandsaufnahme (`docs/archiv/DATENSCHUTZ_BESTANDSAUFNAHME.md`, 1.10.4):
    - **Stand 04.09.2026, vom Maintainer am Host geprüft:** Die Zugriffsprotokolle des
      vorgelagerten Reverse Proxy, die als einzige die volle Client-IP enthalten, löscht
      `logrotate` nach 14 Tagen.
    - **Undatierte Auskunft des Maintainers, vor dem 04.09.2026:** Alles aus dem
      `json-file`-Treiber ist in Produktion unbegrenzt.

    Beides vor einer Auskunft am Host nachprüfen.

## Kommandos

Schritt 1 und 2 stehen als Skript in `mvp/scripts/manual/person_loeschen.sql`, getestet
gegen PostgreSQL in `tests/integration/test_loeschkommando.py`. Auf den Hosts liegt kein
Repo-Checkout, und das Repo ist nicht anonym lesbar: Die Datei aus einem angemeldeten Checkout
(Stand der laufenden Version) auf den Host kopieren.
Die Variable heißt `KENNUNG`, nicht `UID`: `UID` ist in bash schreibgeschützt.

```bash
KENNUNG=a1b2c3d4-0000-0000-0000-000000000000
# Pflicht, vor dem Aufruf in der Admin-Liste ablesen (danach ist der Antrag erledigt):
# "bestaetigt", wenn beim Antrag "Keine Durchsicht nötig" steht, sonst erst alle Texte
# durchsehen und "durchgesehen" (ohne Antrag, etwa per Mail: immer "durchgesehen")
PRUEFUNG=
# person_loeschen.sql liegt im Arbeitsverzeichnis (siehe oben)
docker exec -i gutgesagt-app-postgres psql -U app_user -d gutgesagt_app \
  -v ON_ERROR_STOP=1 -v uid="$KENNUNG" -v pruefung="$PRUEFUNG" < person_loeschen.sql   # Ausgabe protokollieren
# Nur auf unmigriertem Schema (Spalte user_id vorhanden):
# echo "DELETE FROM search_events WHERE user_id = :'uid';" | \
#   docker exec -i gutgesagt-app-postgres psql -U app_user -d gutgesagt_app \
#   -v ON_ERROR_STOP=1 -v uid="$KENNUNG"

docker exec -i gutgesagt-app-postgres psql -U app_user -d gutgesagt_app -c \
  "VACUUM FULL uebung_einreichungen, uebung_wuensche, votes, content_reports, raw_inputs, raw_input_content_links, raw_input_drafts, usage_events, users, gesehene_nutzung, muster_hinweise, art9_einwilligungen, art9_ohne_einwilligung, abzeichen_sichtbarkeit, punkte_einwilligung, rangliste_einwilligung, rangliste_einladung, update_mail_einwilligung, spielgefuehl, spickzettel, auswertung_widerspruch, nutzungsbedingungen_zustimmungen, team_mitgliedschaften, team_oeffentlich, merkliste, blockierungen, loeschauftraege, themen_stimmen, loesch_bestaetigungen, loesch_admin_zaehler;"
```

```bash
# Schritt 3: Beitraege anonymisieren. Vor jeder Einzelfall-Loeschung.
# Liegt im Image, nichts herunterzuladen. Erst zeigen, dann schreiben:
docker exec gutgesagt-semantic-search \
  python -m services.wartung.beitraege_anonymisieren "$KENNUNG"
docker exec gutgesagt-semantic-search \
  python -m services.wartung.beitraege_anonymisieren "$KENNUNG" --ausfuehren   # Ausgabe protokollieren
```

Anders als `person_loeschen.sql` kommt die Logik aus dem laufenden Container. Ein Image von vor
dem Löschablauf mit Selbstbedienung kennt den Aufruf mit `-m` nicht (er tut dann nichts, ohne
Ausgabe); dann erst das neue Image ausrollen.

Bis #236 hieß der Platzhalter in Qdrant `geloeschter-nutzer`, und die Karten zeigten
dazu „Mitglied“. Bestand mit dem alten Wert stellt derselbe Lauf einmalig um: statt
`"$KENNUNG"` die Kennung `geloeschter-nutzer` übergeben. Er ist wiederholbar; ein
Lauf ohne Treffer zeigt, dass nichts mehr umzustellen ist.

Ohne bestätigte Auswahl sind die Texte zu diesem Zeitpunkt schon durchgesehen („Vorab: Durchsicht“
oben). Außerhalb der „Löschaufträge“ wird ein Text, der die Person
erkennbar macht, einzeln über `DELETE /api/v1/moderation/content/{content_type}/{id}` gelöscht — nicht
direkt gegen Qdrant: nur der Endpunkt räumt verwaiste Antwortvorschläge auf
(`repositories/implementations/qdrant/moderation_repository.py`, `aus_aussagen_entfernen`),
für jeden Beitragstyp, und schreibt einen Moderationsvermerk. Scheitert das Aufräumen,
antwortet der Endpunkt mit 500 und lässt den Punkt stehen; den Aufruf dann wiederholen.
Bricht das Aufräumen mitten im Lauf ab, sind manche Aussagen schon ohne Verweis auf den
stehengebliebenen Punkt; erst der wiederholte Aufruf macht das Bild wieder stimmig
(`services/content/verweise_entfernen.py`).
