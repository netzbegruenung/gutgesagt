-- Loeschkommando, PostgreSQL-Teil: Schritt 1 und 2 aus docs/LOESCHKONZEPT.md.
--
-- Die Kennung kommt als psql-Variable uid, das Skript per stdin; der Aufruf steht
-- in docs/LOESCHKONZEPT.md unter "Kommandos".
--
-- Pflichtvariable pruefung, sonst bricht das Skript ab, ohne etwas zu loeschen; sie
-- steht im Vermerk. Vor dem Aufruf in der Admin-Liste "Loeschauftraege" ablesen:
--   -v pruefung=bestaetigt    beim Antrag steht "Keine Durchsicht noetig": Die Person
--                             hat bestaetigt, seither ist kein Text neu oder geaendert
--   -v pruefung=durchgesehen  sonst: alle Texte der Person wurden durchgesehen
-- Ob seit der Bestaetigung etwas neu oder geaendert ist, sieht nur die App (die Texte
-- stehen auch in Qdrant). Das Skript prueft bei "bestaetigt" nur, dass zum offenen
-- Antrag eine Bestaetigung vorliegt.
--
-- Wiederholbar: Ein zweiter Lauf findet nichts mehr, was die Kennung traegt.
-- Getestet in tests/integration/test_loeschkommando.py.

\if :{?pruefung}
\else
  \echo 'Abbruch: -v pruefung=durchgesehen oder -v pruefung=bestaetigt fehlt (Kopf des Skripts). Nichts geloescht.'
  \set pruefung 'fehlt'
\endif

-- Schritt 1: Sitzungskennungen sichern. VOR jedem DELETE.
CREATE TEMP TABLE loeschung_sessions AS
SELECT DISTINCT reported_by_session_id AS session_id FROM content_reports
WHERE reported_by_user_id = :'uid' AND reported_by_session_id IS NOT NULL;
SELECT * FROM loeschung_sessions;

-- Schritt 2
BEGIN;
-- Zuerst die Pruefung: Scheitert sie, ist die Transaktion abgebrochen und nichts
-- darin geschieht. Der Name der verletzten Bedingung nennt den Grund.
CREATE TEMP TABLE loeschung_pruefung (
    pruefung text
        CONSTRAINT abbruch_pruefung_fehlt_oder_unbekannt
        CHECK (pruefung IN ('durchgesehen', 'bestaetigt')),
    belegt boolean
        CONSTRAINT abbruch_keine_bestaetigung_zum_antrag CHECK (belegt)
) ON COMMIT DROP;
INSERT INTO loeschung_pruefung SELECT :'pruefung',
    :'pruefung' <> 'bestaetigt' OR NOT EXISTS (SELECT 1 FROM loeschantraege AS a
        WHERE a.user_id = :'uid' AND NOT EXISTS (SELECT 1 FROM loesch_bestaetigungen AS b
            WHERE b.user_id = a.user_id AND b.anlass = 'konto'
            AND b.bestaetigt_am >= a.beantragt_am - interval '1 day'));
DELETE FROM usage_events WHERE session_id IN (SELECT session_id FROM loeschung_sessions);
DELETE FROM votes            WHERE user_id             = :'uid';
DELETE FROM content_reports  WHERE reported_by_user_id = :'uid';
UPDATE content_reports         SET reviewed_by = NULL WHERE reviewed_by = :'uid';
UPDATE raw_input_content_links SET created_by  = NULL WHERE created_by  = :'uid';
-- Fundstueck-Feature: "Dazu passt ein Fundstueck" bleibt, wer verknuepft hat, geht. Wege je
-- Person gibt es nicht (braunbrocken_wege_summen traegt keine Kennung); der Weg Antworten
-- ist ein normaler Beitrag und geht mit den Beitraegen.
UPDATE einwurf_ziele SET created_by = NULL WHERE created_by = :'uid';
-- Sperren an Beitraegen der Person bleiben, solange der Beitrag gesperrt ist; ihr
-- Widerspruch geht mit der Kennung, ohne Autor sieht niemand die Sperrnachricht.
UPDATE sperren SET autor = NULL, widerspruch = NULL WHERE autor = :'uid';
UPDATE sperren SET gesperrt_von = NULL WHERE gesperrt_von = :'uid';
UPDATE sperren SET geprueft_von = NULL WHERE geprueft_von = :'uid';
-- Schalter (#708): Stand und Verlauf bleiben, die Kennung des Admins geht.
UPDATE schalter         SET geaendert_von = NULL WHERE geaendert_von = :'uid';
UPDATE schalter_verlauf SET geaendert_von = NULL WHERE geaendert_von = :'uid';
-- intern-Liste der Schalter: der Eintrag der Person geht, an fremden die Kennung des Admins.
DELETE FROM schalter_intern WHERE kennung = :'uid';
UPDATE schalter_intern SET eingetragen_von = NULL WHERE eingetragen_von = :'uid';
-- Widerspruchsliste (Art. 21): der Eintrag der Person geht mit dem Konto.
DELETE FROM schalter_widerspruch WHERE kennung = :'uid';
UPDATE schalter_widerspruch SET eingetragen_von = NULL WHERE eingetragen_von = :'uid';
DELETE FROM raw_inputs       WHERE submitted_by        = :'uid';
-- Saetze an fremden Einwuerfen bleiben, die Kennung wird ersetzt: je Satz ein
-- eigener Platzhalter, weil der eindeutige Index (raw_input_id, user_id) keinen
-- gemeinsamen zulaesst und so auch nichts die Saetze untereinander verbindet.
-- Der Fangkorb zeigt dazu den Anzeigenamen "ehemalige Person" (derselbe wie
-- EHEMALIGE_PERSON_NAME in services/anzeigename_service.py fuer Beitraege).
CREATE TEMP TABLE loeschung_saetze AS
SELECT id, raw_input_id, 'ehemalige-person-' || gen_random_uuid() AS ersatz
FROM raw_input_drafts WHERE user_id = :'uid';
-- Satz-Feed: eine Freigabe fuer die Startseite endet mit der Person
UPDATE raw_input_drafts AS d SET user_id = s.ersatz,
  startseite_freigabe_am = NULL, startseite_wortlaut = NULL
FROM loeschung_saetze AS s WHERE d.id = s.id;
INSERT INTO users (user_id, anzeigename)
SELECT ersatz, 'ehemalige Person' FROM loeschung_saetze;
-- Destillierer: der Platzhalter des eigenen Satzes; wer den ersten Satz spaeter
-- geleert hat, bekommt einen eigenen. Der braucht keine Zeile in users: Kein
-- Codepfad zeigt einen Namen zu destilled_by.
UPDATE raw_inputs AS r SET destilled_by = s.ersatz
FROM loeschung_saetze AS s WHERE r.id = s.raw_input_id AND r.destilled_by = :'uid';
UPDATE raw_inputs SET destilled_by = 'ehemalige-person-' || gen_random_uuid()
WHERE destilled_by = :'uid';
-- Platzhalter ohne Satz: Saetze anderer Geloeschter an den eben geloeschten
-- Einwuerfen der Person.
DELETE FROM users AS u WHERE u.user_id LIKE 'ehemalige-person-%'
AND NOT EXISTS (SELECT 1 FROM raw_input_drafts AS d WHERE d.user_id = u.user_id);
DELETE FROM users           WHERE user_id             = :'uid';
DELETE FROM gesehene_nutzung WHERE user_id            = :'uid';
-- Muster-Hinweise (#352) nennen die Person neben einer anderen; der Hinweis geht
-- ganz, ohne die Person ist er keiner mehr.
DELETE FROM muster_hinweise WHERE konto_a = :'uid' OR konto_b = :'uid';
DELETE FROM art9_einwilligungen WHERE user_id         = :'uid';
-- "Ohne Einwilligung weiter" am Konto (B2, PR #670)
DELETE FROM art9_ohne_einwilligung WHERE user_id      = :'uid';
-- Satz-Feed: Sperren der Moderation an Saetzen der Person
DELETE FROM startseite_sperren WHERE user_id          = :'uid';
DELETE FROM abzeichen_sichtbarkeit WHERE user_id      = :'uid';
DELETE FROM punkte_einwilligung WHERE user_id         = :'uid';
-- Merkliste (#758): nur fuers eigene Konto, geht ganz
DELETE FROM merkliste WHERE user_id                   = :'uid';
DELETE FROM rangliste_einwilligung WHERE user_id      = :'uid';
-- Einladungskarte zur Rangliste: Vermerk "gezeigt", seit der Migration vom 16.12.2026 leer
DELETE FROM rangliste_einladung WHERE user_id         = :'uid';
-- Update-Mail: jede Antwort auf "Neuigkeiten per Mail" samt Nachweis (die Adresse
-- steht nie in der App, sie geht mit dem Konto im Realm)
DELETE FROM update_mail_einwilligung WHERE user_id    = :'uid';
-- Spielgefuehl: jede Antwort samt Ranglistennamen
DELETE FROM spielgefuehl WHERE user_id                = :'uid';
-- Geuebte Kontern-Haeppchen mit Punkten (#931): Woche, Art, Punkte
DELETE FROM haeppchen_geuebt WHERE user_id            = :'uid';
-- Spickzettel im Konto (spickzettel_konto): Haeppchen und Tag, kein Text
DELETE FROM spickzettel WHERE user_id                 = :'uid';
-- Widerspruch gegen die Admin-Auswertung (Art. 21 Abs. 6): Kennung und Tag
DELETE FROM auswertung_widerspruch WHERE user_id      = :'uid';
-- Zustimmung zu den Nutzungsbedingungen in der App
DELETE FROM nutzungsbedingungen_zustimmungen WHERE user_id = :'uid';
-- Teams: Mitgliedschaften samt Einwilligungsnachweis und die Einwilligung "Team
-- oeffentlich am Namen zeigen". Die vergebenen Nummern bleiben vergeben (team_nummern
-- traegt keine Kennung).
DELETE FROM team_mitgliedschaften WHERE konto_kennung = :'uid';
DELETE FROM team_oeffentlich WHERE konto_kennung      = :'uid';
-- Offene Team-Einladungen: noch unbeantwortete Fragen "Ins Team?"
DELETE FROM offene_team_einladungen WHERE konto_kennung = :'uid';
-- Admin-Einstellungen: der Wert bleibt, die Kennung des Admins geht.
UPDATE einstellungen SET geaendert_von = NULL WHERE geaendert_von = :'uid';
-- Loeschablauf: Vermerk ohne Person (Tag, Anlass, bestaetigt oder von Hand, Zahl der
-- ganz geloeschten Texte), dann die Bestaetigungen samt Pruefwerten und die Zaehler.
-- Nur zu einem offenen Antrag, damit ein zweiter Lauf keinen zweiten Vermerk schreibt.
INSERT INTO loesch_vermerke (id, tag, anlass, art, geloescht)
SELECT gen_random_uuid(), current_date, 'konto', :'pruefung',
    COALESCE((SELECT geloescht FROM loesch_bestaetigungen
        WHERE user_id = :'uid' AND anlass = 'konto'), 0)
    + COALESCE((SELECT z.geloescht FROM loesch_admin_zaehler AS z
        JOIN loeschantraege AS a ON a.id = z.auftrag_id WHERE a.user_id = :'uid'), 0)
FROM loeschantraege WHERE user_id = :'uid';
DELETE FROM loesch_admin_zaehler WHERE auftrag_id IN (
    SELECT id FROM loeschantraege WHERE user_id = :'uid'
    UNION SELECT id FROM loeschauftraege WHERE user_id = :'uid');
DELETE FROM loesch_bestaetigungen WHERE user_id      = :'uid';
-- Loeschauftraege nach einem Widerruf, offene wie erledigte: Die Kontoloeschung
-- erledigt mehr als jeder Auftrag.
DELETE FROM loeschauftraege WHERE user_id             = :'uid';
-- "Das will ich": die Stimme, selbst Uebungen vorzuschlagen
DELETE FROM uebung_wuensche WHERE user_id             = :'uid';
-- Eingereichte Uebungen (uebung_einreichen): alle eigenen gehen; ein erschienenes Haeppchen
-- bleibt, es traegt keine Kennung (CC0). Wer ueber fremde entschieden hat, wird geleert.
DELETE FROM uebung_einreichungen WHERE user_id        = :'uid';
UPDATE uebung_einreichungen SET entschieden_von = NULL WHERE entschieden_von = :'uid';
-- Themenwahlen je Konto ("Themen gemeinsam zuordnen"); geltende Themen bleiben ohne Kennung
DELETE FROM themen_stimmen WHERE user_id              = :'uid';
-- Blockieren: wen die Person blockiert und wer sie blockiert hat
DELETE FROM blockierungen WHERE user_id = :'uid' OR blockiert = :'uid';
-- Loeschantrag (Konto loeschen): mit der Loeschung erledigt. Als Nachweis bleiben nur
-- die Tage, mit neuer ID und ohne Kennung (wie repositories/loeschantrag_repository.py;
-- Loeschfristen: 365 Tage)
UPDATE loeschantraege SET id = gen_random_uuid(), user_id = NULL,
    beantragt_am = date_trunc('day', beantragt_am), frist = date_trunc('day', frist),
    erledigt_am = date_trunc('day', now())
    WHERE user_id = :'uid';
COMMIT;
