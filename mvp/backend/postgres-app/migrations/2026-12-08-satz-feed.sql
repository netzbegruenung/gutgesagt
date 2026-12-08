-- Satz-Feed: Freigabe eines Satzes fuer die Startseite (Jura-Akte 08.12.2026)
--
-- Die Autorin eines Satzes kann ihn mit "Ja, ohne Namen auf die Startseite" freigeben
-- (domain/satz_feed.py im Semantic-Service). Als Nachweis der Einwilligung stehen am
-- Satz der Zeitpunkt und die Kennung des Erklaerungstexts ueber dem Knopf; die
-- Nutzerkennung steht schon in user_id. Aendern des Satzes oder "Von der Startseite
-- nehmen" setzt beide Spalten auf NULL.
--
-- Neue Datenbanken brauchen dieses Skript nicht: create_all legt die Tabellen mit den
-- Spalten an. Bestehende brauchen es, weil create_all keine Spalten ergaenzt.
--
-- Vorhandene Saetze behalten NULL: Bestand ist nie freigegeben.
--
-- startseite_sperren: "Aus dem Feed nehmen" durch einen Admin, je Einwurf und Person,
-- damit ein geleerter und neu geschriebener Satz (neue ID) gesperrt bleibt; mit dem
-- Sperrgrund, den die Autorin am Satz sieht (Art. 17 DSA).
--
-- Anwenden: siehe README.md in diesem Verzeichnis.

BEGIN;

SET LOCAL lock_timeout = '5s';

ALTER TABLE raw_input_drafts ADD COLUMN IF NOT EXISTS startseite_freigabe_am TIMESTAMP WITH TIME ZONE;
ALTER TABLE raw_input_drafts ADD COLUMN IF NOT EXISTS startseite_wortlaut VARCHAR(64);
CREATE INDEX IF NOT EXISTS idx_raw_input_drafts_startseite ON raw_input_drafts (startseite_freigabe_am)
  WHERE startseite_freigabe_am IS NOT NULL;
CREATE TABLE IF NOT EXISTS startseite_sperren (
  raw_input_id UUID NOT NULL REFERENCES raw_inputs (id) ON DELETE CASCADE,
  user_id VARCHAR(255) NOT NULL,
  gesperrt_am TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
  grund VARCHAR(40) NOT NULL,
  PRIMARY KEY (raw_input_id, user_id)
);
CREATE INDEX IF NOT EXISTS idx_startseite_sperren_user_id ON startseite_sperren (user_id);

COMMIT;
