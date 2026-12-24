-- Widerspruch gegen die Auswertung fuer Admins eintragen ("Kommen Leute wieder?",
-- #1019, Art. 21 Abs. 6 DSGVO; VVT T16 "Auswertung fuer Admins"). Derselbe Vermerk gilt
-- fuer "Wie weit kommen Leute?" (VVT T25).
--
-- Wenn ein Widerspruch per E-Mail kommt: die Kennung des Kontos mit dieser Adresse im
-- Realm (bei zwei Kennungen nach dem Umstellen auf den Realm beide, je ein Lauf). Ab dem
-- naechsten Abruf zaehlt das Konto in der Auswertung nicht mehr mit
-- (repositories/dashboard_repository.py). Die Zeile geht mit dem Konto
-- (person_loeschen.sql).
--
-- Ablauf: Eingang per E-Mail, Eintrag von Hand mit diesem Skript, Antwort an die Person
-- binnen eines Monats (Art. 12 Abs. 3 DSGVO). Rechtsgrundlage des Vermerks: Art. 6
-- Abs. 1 lit. c i. V. m. Art. 21 Abs. 6 DSGVO (Jura 13.12.2026).
--
-- Die Kennung kommt als psql-Variable uid, das Skript per stdin; der Aufruf steht in
-- mvp/scripts/manual/README.md unter "Widerspruch gegen die Auswertung".
--
-- Wiederholbar: Ein zweiter Lauf behaelt den Tag des ersten Eingangs.
-- Getestet in tests/integration/test_dashboard_postgres.py.

INSERT INTO auswertung_widerspruch (user_id, seit)
VALUES (:'uid', CURRENT_DATE)
ON CONFLICT (user_id) DO NOTHING;
SELECT user_id, seit FROM auswertung_widerspruch WHERE user_id = :'uid';
