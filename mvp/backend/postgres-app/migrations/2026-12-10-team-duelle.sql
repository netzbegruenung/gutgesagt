-- Duell der Woche (Schalter team_duelle, ADR 0004 Ergaenzung 10.12.2026)
--
-- team_mitgliedschaften.duell_*: die eigene, freiwillige Duell-Einwilligung je Person und
-- Team (Antwort, Kennung des Wortlauts, Zeitpunkt). Geht mit der Mitgliedschaft.
-- create_all ergaenzt keine Spalten, deshalb ALTER TABLE.
--
-- team_duell_wochen: je Team, Saison und Woche nur der Duellwert (Summe der gewichteten
-- Wirkung bei anderen), die Mitglieder mit Duell-Einwilligung am Montag und der Partner.
-- team_duelle: je Duell die beiden Teams, die gemeinsame Liste (IDs offener Aussagen)
-- und welche davon zu sind. Keine Kennung, kein Beitrag
-- (mvp/backend/semantic-search-service/app/services/team_duell_service.py).
-- team_duell_einstellungen: je Team, was ein Admin festhaelt (Jura 10.12.2026): das
-- Haekchen "nicht ins Duell" (Widerspruch der Gruppenleitung) und den Tag, an dem die
-- einmalige Info an die Gruppenleitung verschickt ist. Nichts zur Person.
-- create_all legt die Tabellen beim Start an; hier stehen sie zur Dokumentation.
--
-- Nachtragen: nichts. Loeschen: team_duell_wochen und team_duelle nach 400 Tagen
-- (Loeschfristen); team_duell_einstellungen mit dem Team.
--
-- Rueckweg: DROP TABLE IF EXISTS team_duelle, team_duell_wochen,
-- team_duell_einstellungen; ALTER TABLE
-- team_mitgliedschaften DROP COLUMN IF EXISTS duell_antwort, DROP COLUMN IF EXISTS
-- duell_kennung, DROP COLUMN IF EXISTS duell_zeitpunkt; nur zusammen mit einem Code-Revert.
--
-- Anwenden: siehe README.md in diesem Verzeichnis.

BEGIN;

ALTER TABLE team_mitgliedschaften ADD COLUMN IF NOT EXISTS duell_antwort BOOLEAN;
ALTER TABLE team_mitgliedschaften ADD COLUMN IF NOT EXISTS duell_kennung VARCHAR(64);
ALTER TABLE team_mitgliedschaften ADD COLUMN IF NOT EXISTS duell_zeitpunkt TIMESTAMP WITH TIME ZONE;

CREATE TABLE IF NOT EXISTS team_duell_wochen (
    team_name VARCHAR(40) NOT NULL,
    saison VARCHAR(20) NOT NULL,
    woche DATE NOT NULL,
    mitglieder INTEGER NOT NULL,
    punkte INTEGER DEFAULT 0 NOT NULL,
    partner VARCHAR(40),
    PRIMARY KEY (team_name, saison, woche)
);
CREATE INDEX IF NOT EXISTS idx_team_duell_wochen_woche ON team_duell_wochen (woche);

CREATE TABLE IF NOT EXISTS team_duelle (
    saison VARCHAR(20) NOT NULL,
    woche DATE NOT NULL,
    team_a VARCHAR(40) NOT NULL,
    team_b VARCHAR(40) NOT NULL,
    thema VARCHAR(64),
    liste VARCHAR(36)[] DEFAULT '{}' NOT NULL,
    zu VARCHAR(36)[] DEFAULT '{}' NOT NULL,
    PRIMARY KEY (saison, woche, team_a)
);

CREATE TABLE IF NOT EXISTS team_duell_einstellungen (
    team_name VARCHAR(40) NOT NULL,
    saison VARCHAR(20) NOT NULL,
    nicht_im_duell BOOLEAN DEFAULT false NOT NULL,
    info_am DATE,
    PRIMARY KEY (team_name, saison)
);

COMMIT;
