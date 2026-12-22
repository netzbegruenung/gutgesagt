-- "Das will ich" (Maintainer 22.12.2026; Schalter uebung_wunsch)
--
-- Je Zeile: wer (user_id) selbst Uebungen vorschlagen moechte, mit dem Tag. Eine Stimme
-- je Konto. Geht mit dem Zuruecknehmen und mit dem Konto
-- (mvp/scripts/manual/person_loeschen.sql).
--
-- Neue Datenbanken brauchen dieses Skript nicht: create_all legt die Tabelle beim
-- Start an, auch in bestehenden Datenbanken.
--
-- Vorhandene Daten: keine.
--
-- Anwenden: siehe README.md in diesem Verzeichnis.

BEGIN;

CREATE TABLE IF NOT EXISTS uebung_wuensche (
    user_id VARCHAR(255) NOT NULL,
    angelegt_am DATE NOT NULL,
    PRIMARY KEY (user_id)
);

COMMIT;
