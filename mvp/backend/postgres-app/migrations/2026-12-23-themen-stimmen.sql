-- Themen gemeinsam zuordnen (Maintainer 23.12.2026; Schalter themen_gemeinsam)
--
-- Je Zeile: die Themenwahl eines Kontos zu einer Aussage, mit dem Tag der ersten Wahl.
-- erste_themen und blind halten die erste Wahl fest (nur sie bringt Punkte). Zeilen
-- gehen nach 400 Tagen, beim Widerruf der Art.-9-Einwilligung und mit dem Konto
-- (mvp/scripts/manual/person_loeschen.sql). Die geltenden Themen (aussage_themen)
-- bleiben ohne Kennung.
--
-- Neue Datenbanken brauchen dieses Skript nicht: create_all legt die Tabelle beim
-- Start an, auch in bestehenden Datenbanken.
--
-- Vorhandene Daten: keine. Bisherige Zuordnungen tragen keine Person und bleiben.
--
-- Anwenden: siehe README.md in diesem Verzeichnis.

BEGIN;

CREATE TABLE IF NOT EXISTS themen_stimmen (
    user_id VARCHAR(255) NOT NULL,
    statement_id UUID NOT NULL,
    themen VARCHAR(40)[] NOT NULL,
    erste_themen VARCHAR(40)[] NOT NULL,
    blind BOOLEAN NOT NULL,
    tag DATE NOT NULL,
    PRIMARY KEY (user_id, statement_id)
);

CREATE INDEX IF NOT EXISTS idx_themen_stimmen_statement ON themen_stimmen (statement_id);

-- Aussagen, deren Themen die Redaktion alle entfernt hat: Ohne Zeile in aussage_themen
-- saehe man die Entscheidung sonst nicht, und die naechste Wahl setzte das Thema wieder.
CREATE TABLE IF NOT EXISTS themen_redaktion_leer (
    statement_id UUID PRIMARY KEY
);

COMMIT;
