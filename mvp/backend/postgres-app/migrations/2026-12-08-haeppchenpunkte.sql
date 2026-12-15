-- Kontern-Haeppchen mit Punkten (Schalter haeppchen_punkte)
--
-- haeppchen_geuebt: je Kennung, Woche (ihr Montag, Europe/Berlin) und Art eine Zeile mit
-- den gutgeschriebenen Punkten (15 fuer die beste Wahl, 5 fuers Dranbleiben, #931); nie
-- der Tipp selbst. Daraus rechnet der Punktestand die Haeppchen-Punkte und den
-- Meilenstein "Drei Haeppchen"
-- (mvp/backend/semantic-search-service/app/services/haeppchen_punkte_service.py).
-- create_all legt die Tabelle beim Start an; hier steht sie zur Dokumentation.
--
-- team_wochen.haeppchen: geuebte Haeppchen der Mitglieder je Woche, wie die anderen
-- Spalten nur eine Zahl, ohne Kennung. create_all ergaenzt keine Spalten, deshalb
-- ALTER TABLE.
--
-- Nachtragen: nichts.
--
-- Loeschen: haeppchen_geuebt nach 400 Tagen (Loeschfristen), bei Spielgefuehl "Aus" und
-- mit dem Konto (docs/LOESCHKONZEPT.md, Schritt 2); team_wochen wie bisher.
--
-- Rueckweg: DROP TABLE IF EXISTS haeppchen_geuebt; ALTER TABLE team_wochen DROP COLUMN
-- IF EXISTS haeppchen; nur zusammen mit einem Code-Revert.
--
-- Anwenden: siehe README.md in diesem Verzeichnis.

BEGIN;

CREATE TABLE IF NOT EXISTS haeppchen_geuebt (
    user_id VARCHAR(255) NOT NULL,
    woche DATE NOT NULL,
    art VARCHAR(20) NOT NULL,
    punkte SMALLINT NOT NULL,
    PRIMARY KEY (user_id, woche, art),
    CONSTRAINT ck_haeppchen_geuebt_art CHECK (art IN ('antworten', 'nachfragen', 'einladen'))
);
CREATE INDEX IF NOT EXISTS ix_haeppchen_geuebt_woche ON haeppchen_geuebt (woche);

ALTER TABLE team_wochen ADD COLUMN IF NOT EXISTS haeppchen INTEGER NOT NULL DEFAULT 0;

COMMIT;
