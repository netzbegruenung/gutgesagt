-- Team umbenennen im Admin-Dashboard (Admin -> Einladungen, "Team umbenennen")
--
-- team_mitgliedschaften.umbenennung_hinweis: Nachdem ein Admin ein Team in ein Team
-- nach Gruppe umbenannt hat, sehen seine Mitglieder in "Meine Teams" einmal einen
-- Hinweis (Jura-Nachfrage 08.12.2026); danach setzt der Dienst den Merker zurueck.
-- Nur ein Merker an der eigenen Mitgliedschaft, keine neue Angabe zur Person.
--
-- team_umbenennungen: Nachweis je Umbenennung ohne Personendaten (Zeitpunkt, Saison,
-- neuer Name, Teamart vorher und nachher, Zahl der Mitglieder). Kein alter Name,
-- keine Kennung, auch nicht die des Admins.
--
-- Neue Datenbanken: create_all legt Tabelle und Spalte an; dann laeuft das Skript
-- ohne Wirkung durch. Bestehende Datenbanken brauchen es fuer die neue Spalte.
--
-- Vorhandene Mitgliedschaften bekommen false (kein Hinweis). Rueckweg:
--   ALTER TABLE team_mitgliedschaften DROP COLUMN umbenennung_hinweis;
--   DROP TABLE team_umbenennungen;
--
-- Anwenden: siehe README.md in diesem Verzeichnis.

BEGIN;

ALTER TABLE team_mitgliedschaften
    ADD COLUMN IF NOT EXISTS umbenennung_hinweis BOOLEAN DEFAULT false NOT NULL;

CREATE TABLE IF NOT EXISTS team_umbenennungen (
    id UUID NOT NULL,
    umbenannt_am TIMESTAMP WITH TIME ZONE NOT NULL,
    saison VARCHAR(20) NOT NULL,
    neuer_name VARCHAR(40) NOT NULL,
    art_vorher VARCHAR(16) NOT NULL,
    art_nachher VARCHAR(16) NOT NULL,
    mitglieder INTEGER NOT NULL,
    PRIMARY KEY (id)
);

COMMIT;
