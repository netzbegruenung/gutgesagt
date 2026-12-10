-- Loeschantraege: Rueckzug ohne Kennung (GLOSSARY.md "Loeschantrag", Jura 10.12.2026)
--
-- Zieht eine Person ihren Loeschantrag zurueck, bleibt nur der Tag des Rueckzugs als
-- Nachweiszeile: keine Kennung, kein beantragt am, keine Frist. Dafuer die Spalte
-- zurueckgezogen_am, und beantragt_am und frist duerfen leer sein.
-- docs/LOESCHKONZEPT.md, "Konto loeschen in der App".
--
-- Ein zweiter Lauf aendert nichts.
--
-- Anwenden: siehe README.md in diesem Verzeichnis.

BEGIN;

ALTER TABLE loeschantraege ADD COLUMN IF NOT EXISTS zurueckgezogen_am TIMESTAMP WITH TIME ZONE;
ALTER TABLE loeschantraege ALTER COLUMN beantragt_am DROP NOT NULL;
ALTER TABLE loeschantraege ALTER COLUMN frist DROP NOT NULL;

COMMIT;
