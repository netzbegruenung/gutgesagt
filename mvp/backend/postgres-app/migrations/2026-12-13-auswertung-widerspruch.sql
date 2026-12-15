-- Widerspruch gegen die Auswertung fuer Admins "Kommen Leute wieder?" (#1019, Jura
-- 13.12.2026): neue Tabelle, je Kennung eine Zeile mit dem Tag des Eingangs. Konten
-- mit Zeile zaehlen in der Auswertung nicht mit (Art. 21 Abs. 6 DSGVO). Eintragen:
-- mvp/scripts/manual/auswertung_widerspruch.sql.
--
-- Neue Datenbanken brauchen dieses Skript nicht: create_all legt die Tabelle beim
-- Start an. Vorhandene Daten: keine. Ein zweiter Lauf aendert nichts.
--
-- Anwenden: siehe README.md in diesem Verzeichnis.

BEGIN;

CREATE TABLE IF NOT EXISTS auswertung_widerspruch (
    user_id VARCHAR(255) PRIMARY KEY,
    seit DATE NOT NULL
);

COMMIT;
