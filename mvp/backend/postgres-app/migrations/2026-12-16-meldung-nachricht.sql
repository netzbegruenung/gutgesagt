-- Eigene Nachricht an die meldende Person (16.12.2026)
--
-- Beim Abweisen und beim Sperren kann ein Admin der meldenden Person zusaetzlich zum
-- festen Text der Entscheidungsmail (Art. 16 Abs. 5 DSA, services/meldung_mitteilen.py)
-- eine eigene Nachricht schreiben. Sie steht an der Meldung in nachricht_an_melder,
-- nur bei Meldungen mit E-Mail-Adresse, und geht mit der Meldung 180 Tage nach ihrer
-- Bearbeitung, wie resolution_notes (docs/LOESCHKONZEPT.md).
--
-- Neue Datenbanken brauchen dieses Skript nicht: create_all legt die Tabelle mit der
-- Spalte an (infrastructure/database/connection.py). Bestehende Datenbanken brauchen
-- es, denn create_all ergaenzt keine Spalten. Vorhandene Meldungen bleiben ohne
-- Nachricht. Wiederholbar.
--
-- Anwenden: siehe README.md in diesem Verzeichnis.

BEGIN;

ALTER TABLE content_reports ADD COLUMN IF NOT EXISTS nachricht_an_melder TEXT;

COMMIT;
