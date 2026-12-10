-- Blockieren (App-Stores 09.12.2026: Apple 1.2, Google Play UGC; Schalter blockieren)
--
-- Je Zeile: wer (user_id) wen (blockiert) blockiert und seit wann. Die Person sieht
-- Beitraege, Einwuerfe und Saetze der blockierten nicht mehr; die blockierte erfaehrt
-- nichts. Je Paar hoechstens eine Zeile. Geht mit dem Aufheben in "Meine Beitraege"
-- und mit dem Konto beider Seiten (mvp/scripts/manual/person_loeschen.sql).
--
-- Neue Datenbanken brauchen dieses Skript nicht: create_all legt die Tabelle beim
-- Start an, auch in bestehenden Datenbanken.
--
-- Anwenden: siehe README.md in diesem Verzeichnis.

BEGIN;

CREATE TABLE IF NOT EXISTS blockierungen (
    id UUID NOT NULL,
    user_id VARCHAR(255) NOT NULL,
    blockiert VARCHAR(255) NOT NULL,
    angelegt_am TIMESTAMP WITH TIME ZONE NOT NULL,
    PRIMARY KEY (id),
    CONSTRAINT uq_blockierungen_paar UNIQUE (user_id, blockiert)
);

CREATE INDEX IF NOT EXISTS idx_blockierungen_blockiert ON blockierungen (blockiert);

COMMIT;
