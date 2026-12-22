-- Uebungen einreichen und freigeben (Sebastian 22.12.2026; Schalter uebung_einreichen)
--
-- Je Zeile eine eingereichte Uebung mit Entscheidung der Redaktion. Freigegebene warten,
-- bis sie ohne Kennung als Haeppchen erscheinen. Loeschen: die Person selbst (solange
-- nicht erschienen), mit dem Konto (mvp/scripts/manual/person_loeschen.sql) und beim
-- Widerruf der Art.-9-Einwilligung; abgelehnte nach 90 Tagen.
--
-- Neue Datenbanken brauchen dieses Skript nicht: create_all legt die Tabelle beim
-- Start an, auch in bestehenden Datenbanken.
--
-- Vorhandene Daten: keine.
--
-- Anwenden: siehe README.md in diesem Verzeichnis.

BEGIN;

CREATE TABLE IF NOT EXISTS uebung_einreichungen (
    id VARCHAR(36) NOT NULL,
    user_id VARCHAR(255) NOT NULL,
    art VARCHAR(20) NOT NULL,
    inhalt JSON NOT NULL,
    cc0_wortlaut VARCHAR(64),
    status VARCHAR(16) NOT NULL,
    grund VARCHAR(20),
    eingereicht_am TIMESTAMP WITH TIME ZONE NOT NULL,
    entschieden_am TIMESTAMP WITH TIME ZONE,
    entschieden_von VARCHAR(255),
    vorgezogen BOOLEAN DEFAULT false NOT NULL,
    woche DATE,
    PRIMARY KEY (id),
    CONSTRAINT ck_uebung_einreichungen_status
        CHECK (status IN ('offen', 'freigegeben', 'erschienen', 'abgelehnt')),
    CONSTRAINT ck_uebung_einreichungen_art
        CHECK (art IN ('antworten', 'nachfragen', 'einladen'))
);

CREATE INDEX IF NOT EXISTS ix_uebung_einreichungen_user_id
    ON uebung_einreichungen (user_id);

COMMIT;
