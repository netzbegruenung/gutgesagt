-- Anteils-Schalter: Stufen statt an/aus, die intern-Liste und die Widerspruchsliste (#1097, #1098)
--
-- 1. schalter.stufe: je Schalter eine der Stufen aus, intern, haelfte (50/50), an
--    (GLOSSARY.md "Stufe"). schalter.an bleibt und steht genau bei der Stufe "an"; ein
--    aelterer Dienst liest weiter nur an und sieht intern und 50/50 als aus.
-- 2. schalter.salz: Salz der Gruppen auf 50/50 (services/schalter_service.py
--    in_neuer_gruppe); leer auf jeder anderen Stufe. Kein Personenbezug.
-- 3. schalter_verlauf.stufe: die neue Stufe je Aenderung, leer in Eintraegen von vorher.
-- 4. schalter_intern: die intern-Liste, nur die Kennung, eingetragen von einem Admin.
--    Geht mit dem Konto (mvp/scripts/manual/person_loeschen.sql).
-- 5. schalter_widerspruch: die Widerspruchsliste (Art. 21 DSGVO), Kennung und Tag des
--    Eingangs, eingetragen von einem Admin nach einer Mail. Geht mit dem Konto.
--
-- Neue Datenbanken brauchen dieses Skript nicht: create_all legt Spalten und Tabelle an.
-- Bestehende brauchen es fuer die drei Spalten, denn create_all ergaenzt keine Spalten.
-- Vorhandene Zeilen bekommen ihre Stufe aus an: an=true wird "an", sonst "aus"; nur
-- Zeilen ohne Stufe, darum wiederholbar ohne Datenverlust.
--
-- Anwenden: siehe README.md in diesem Verzeichnis.

BEGIN;

ALTER TABLE schalter ADD COLUMN IF NOT EXISTS stufe VARCHAR(10);
ALTER TABLE schalter ADD COLUMN IF NOT EXISTS salz VARCHAR(64);
ALTER TABLE schalter_verlauf ADD COLUMN IF NOT EXISTS stufe VARCHAR(10);

UPDATE schalter SET stufe = CASE WHEN an THEN 'an' ELSE 'aus' END WHERE stufe IS NULL;

CREATE TABLE IF NOT EXISTS schalter_intern (
    kennung VARCHAR(255) NOT NULL,
    eingetragen_am TIMESTAMP WITH TIME ZONE NOT NULL,
    eingetragen_von VARCHAR(255),
    PRIMARY KEY (kennung)
);

CREATE TABLE IF NOT EXISTS schalter_widerspruch (
    kennung VARCHAR(255) NOT NULL,
    eingegangen_am DATE NOT NULL,
    eingetragen_am TIMESTAMP WITH TIME ZONE NOT NULL,
    eingetragen_von VARCHAR(255),
    PRIMARY KEY (kennung)
);

COMMIT;
