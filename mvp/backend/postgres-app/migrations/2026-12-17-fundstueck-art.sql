-- Fundstueck-Woche: Goldnugget oder Braunbrocken, Lagebild der Wege, Weg Antworten, Ziele
--
-- 1. raw_inputs.art: Wer ablegt, waehlt "Gutes gefunden" (gold) oder "Mist gefunden"
--    (braun). Braunbrocken sind nur fuer Angemeldete da und nie oeffentlich.
-- 2. braunbrocken_wege_summen: Lagebild ohne Personen (Jura 17.12.2026, Entscheidung
--    "C Nur Summen"): je Monat und Weg nur die Anzahl. Keine Kennung, kein Einwurf, keine
--    Zeit genauer als der Monat. Welchen Weg eine Person waehlt, wird nicht gespeichert.
-- 3. fund_aussagen: Weg Antworten. Die Aussage in eigenen Worten wartet hier die Wartezeit
--    des Satz-Feeds ab und wird erst dann angelegt; eine neu angelegte ohne Antwort geht
--    365 Tage nach dem Vormerken. Geht der Einwurf, wird raw_input_id NULL (SET NULL).
--    Hat sie bei Ablauf eine Antwort, bleibt die Zeile fuer die Punkte, ohne Text, Themen
--    und Einwurf (beantwortet = true).
-- 4. einwurf_ziele: Goldnugget -> "Dazu passt ein Fundstueck" an einem vorhandenen Beitrag
--    (Schalter fund_als_herkunft). Geht per CASCADE mit dem Einwurf.
-- Der neue Status "ignored" braucht nichts: raw_inputs.status hat keinen CHECK.
--
-- Eine fruehere Fassung dieses Skripts (nur auf dem Branch, nie ausgerollt) legte
-- braunbrocken_wege mit Kennung je Person an; die Tabelle faellt weg (DROP unten).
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

CREATE TABLE IF NOT EXISTS braunbrocken_wege_summen (
    monat DATE NOT NULL,
    weg VARCHAR(20) NOT NULL,
    anzahl INTEGER DEFAULT 0 NOT NULL,
    PRIMARY KEY (monat, weg)
);

CREATE TABLE IF NOT EXISTS fund_aussagen (
    id UUID PRIMARY KEY,
    raw_input_id UUID,
    user_id VARCHAR(255),
    text TEXT,
    themen VARCHAR(40)[],
    angelegt_am TIMESTAMP WITH TIME ZONE DEFAULT now() NOT NULL,
    aussage_id UUID,
    neu BOOLEAN,
    erschienen_am TIMESTAMP WITH TIME ZONE,
    beantwortet BOOLEAN DEFAULT false NOT NULL,
    FOREIGN KEY (raw_input_id) REFERENCES raw_inputs (id) ON DELETE SET NULL
);
-- Fuer Datenbanken mit der Fassung vom 17.12. (nur Dev und Test, nie ausgerollt)
ALTER TABLE fund_aussagen ADD COLUMN IF NOT EXISTS beantwortet BOOLEAN DEFAULT false NOT NULL;
ALTER TABLE fund_aussagen ALTER COLUMN text DROP NOT NULL;
CREATE INDEX IF NOT EXISTS idx_fund_aussagen_raw_input_id ON fund_aussagen (raw_input_id);
CREATE INDEX IF NOT EXISTS idx_fund_aussagen_user_id ON fund_aussagen (user_id);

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
