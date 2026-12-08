-- Satz-Feed: Freigabe eines Satzes fuer die Startseite (Jura-Akte 08.12.2026)
--
-- Die Autorin eines Satzes kann ihn mit "Ja, ohne Namen auf die Startseite" freigeben
-- (domain/satz_feed.py im Semantic-Service). Als Nachweis der Einwilligung stehen am
-- Satz der Zeitpunkt und die Kennung des Erklaerungstexts ueber dem Knopf; die
-- Nutzerkennung steht schon in user_id. Aendern des Satzes oder "Von der Startseite
-- nehmen" setzt beide Spalten auf NULL.
--
-- Neue Datenbanken brauchen dieses Skript nicht: create_all legt die Tabelle mit den
-- Spalten an. Bestehende brauchen es, weil create_all keine Spalten ergaenzt.
--
-- Vorhandene Saetze behalten NULL: Bestand ist nie freigegeben.
--
-- Anwenden: siehe README.md in diesem Verzeichnis.

BEGIN;

ALTER TABLE raw_input_drafts ADD COLUMN IF NOT EXISTS startseite_freigabe_am TIMESTAMP WITH TIME ZONE;
ALTER TABLE raw_input_drafts ADD COLUMN IF NOT EXISTS startseite_wortlaut VARCHAR(64);
CREATE INDEX IF NOT EXISTS idx_raw_input_drafts_startseite ON raw_input_drafts (startseite_freigabe_am);

COMMIT;
