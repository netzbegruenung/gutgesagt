-- Fundstueck-Woche: Goldnugget oder Braunbrocken, Wege am Braunbrocken, Ziele eines Funds
--
-- 1. raw_inputs.art: Wer ablegt, waehlt "Gutes gefunden" (gold) oder "Mist gefunden"
--    (braun). Braunbrocken sind nur fuer Angemeldete da und nie oeffentlich.
-- 2. braunbrocken_wege: wer an einem Braunbrocken welchen Weg gewaehlt hat (Uebertoenen,
--    Antworten, Ignorieren, Melden, Anzeigen), je Person, Fund und Weg einmal. Fuer Punkte
--    im Spielgefuehl und ein spaeteres Lagebild; Gut gesagt schickt nichts weiter.
-- 3. einwurf_ziele: Fund -> Aussage (Weg Antworten) und Goldnugget -> Herkunft an einem
--    vorhandenen Beitrag (Schalter fund_als_herkunft). Beide gehen per CASCADE mit dem
--    Einwurf.
-- Der neue Status "ignored" braucht nichts: raw_inputs.status hat keinen CHECK.
--
-- Neue Datenbanken brauchen dieses Skript nicht: create_all legt Tabellen und Spalte an.
-- Bestehende brauchen es fuer die Spalte art, denn create_all ergaenzt keine Spalten. Alle
-- vorhandenen Einwuerfe werden Goldnuggets (Standardwert); bis heute gab es nur sie.
-- Wiederholbar.
--
-- Anwenden: siehe README.md in diesem Verzeichnis.

BEGIN;

ALTER TABLE raw_inputs ADD COLUMN IF NOT EXISTS art VARCHAR(10) DEFAULT 'gold' NOT NULL;
CREATE INDEX IF NOT EXISTS idx_raw_inputs_art ON raw_inputs (art);

CREATE TABLE IF NOT EXISTS braunbrocken_wege (
    raw_input_id UUID NOT NULL,
    user_id VARCHAR(255) NOT NULL,
    weg VARCHAR(20) NOT NULL,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT now() NOT NULL,
    PRIMARY KEY (raw_input_id, user_id, weg),
    FOREIGN KEY (raw_input_id) REFERENCES raw_inputs (id) ON DELETE CASCADE
);
CREATE INDEX IF NOT EXISTS idx_braunbrocken_wege_user_id ON braunbrocken_wege (user_id);

CREATE TABLE IF NOT EXISTS einwurf_ziele (
    raw_input_id UUID NOT NULL,
    art VARCHAR(20) NOT NULL,
    ziel_id UUID NOT NULL,
    created_by VARCHAR(255),
    created_at TIMESTAMP WITH TIME ZONE DEFAULT now() NOT NULL,
    PRIMARY KEY (raw_input_id, art, ziel_id),
    FOREIGN KEY (raw_input_id) REFERENCES raw_inputs (id) ON DELETE CASCADE
);
CREATE INDEX IF NOT EXISTS idx_einwurf_ziele_ziel_id ON einwurf_ziele (ziel_id);

COMMIT;
