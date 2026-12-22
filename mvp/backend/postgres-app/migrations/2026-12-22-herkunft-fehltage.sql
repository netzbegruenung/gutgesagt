-- Fehltage je Herkunft (#1094)
--
-- An wie vielen verschiedenen Tagen ein Link gescheitert ist, seit er zuletzt ging, und
-- wann zuletzt. Die Auswertung nennt einen Link erst ab mehreren Tagen tot
-- (mvp/backend/semantic-search-service/app/domain/herkunft_einordnung.py). Nichts zur
-- Person. Gezaehlt wird nur mit dem Schalter herkunft_zustand (Standard aus).
--
-- Neue Datenbanken brauchen dieses Skript nicht: create_all legt die Spalten an.
-- Bestehende brauchen es, denn create_all ergaenzt keine Spalten.
--
-- Vorhandene Daten: alle beginnen bei 0 Tagen. Ein zweiter Lauf aendert nichts.
--
-- Anwenden: siehe README.md in diesem Verzeichnis.

BEGIN;

ALTER TABLE herkunft_pruefung ADD COLUMN IF NOT EXISTS fehltage INTEGER DEFAULT 0 NOT NULL;
ALTER TABLE herkunft_pruefung ADD COLUMN IF NOT EXISTS letzter_fehltag DATE;

COMMIT;
