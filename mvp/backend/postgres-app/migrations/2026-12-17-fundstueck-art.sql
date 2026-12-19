-- Fundstueck-Feature: Goldnugget oder Braunbrocken, Lagebild der Wege, Ziele
--
-- 1. raw_inputs.art: Wer ablegt, waehlt "Gutes gefunden" (gold) oder "Mist gefunden"
--    (braun). Braunbrocken sind nur fuer Angemeldete da und nie oeffentlich.
-- 2. braunbrocken_wege_summen: Lagebild ohne Personen (Jura 17.12.2026, Entscheidung
--    "C Nur Summen"): je Monat und Weg nur die Anzahl. Keine Kennung, kein Einwurf, keine
--    Zeit genauer als der Monat. Welchen Weg eine Person waehlt, wird nicht gespeichert.
-- 3. einwurf_ziele: Goldnugget -> "Dazu passt ein Fundstueck" an einem vorhandenen Beitrag
--    (Schalter fund_als_herkunft). Geht per CASCADE mit dem Einwurf.
-- Der neue Status "ignored" braucht nichts: raw_inputs.status hat keinen CHECK.
--
-- Fruehere Fassungen dieses Skripts (nur auf dem Branch, nie ausgerollt) legten
-- braunbrocken_wege mit Kennung je Person und fund_aussagen (Weg Antworten mit Wartezeit)
-- an; beide fallen weg (DROP unten). Seit 18.12.2026 fuehrt Antworten ins normale
-- Beitragsformular, die Aussage ist ein Beitrag wie jeder andere.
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

DROP TABLE IF EXISTS braunbrocken_wege;
DROP TABLE IF EXISTS fund_aussagen;

CREATE TABLE IF NOT EXISTS braunbrocken_wege_summen (
    monat DATE NOT NULL,
    weg VARCHAR(20) NOT NULL,
    anzahl INTEGER DEFAULT 0 NOT NULL,
    PRIMARY KEY (monat, weg)
);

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
