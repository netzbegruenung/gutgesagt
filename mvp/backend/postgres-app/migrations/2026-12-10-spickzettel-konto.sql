-- Spickzettel im Konto (Schalter spickzettel_konto, ADR 0007, Ergaenzung 10.12.2026)
--
-- Je Kennung und Kontern-Haeppchen (Woche, Art) eine Zeile mit dem Tag, an dem die
-- Regel hineinkam. Kein Text: Regel, Masche und Antwort kommen beim Lesen aus dem
-- freigegebenen Haeppchen. Nur mit Art.-9-Einwilligung (api/v1/spickzettel.py).
--
-- Neue Datenbanken brauchen dieses Skript nicht: create_all legt die Tabelle beim
-- Start an. Vorhandene Daten: keine. Ein zweiter Lauf aendert nichts.
--
-- Loeschen (docs/LOESCHKONZEPT.md): durch die Person ("Entfernen"), beim Widerruf der
-- Art.-9-Einwilligung, mit dem Haeppchen und mit dem Konto (person_loeschen.sql).
--
-- Rueckweg: DROP TABLE IF EXISTS spickzettel;
--
-- Anwenden: siehe README.md in diesem Verzeichnis.

BEGIN;

CREATE TABLE IF NOT EXISTS spickzettel (
    user_id VARCHAR(255) NOT NULL,
    woche DATE NOT NULL,
    art VARCHAR(20) NOT NULL,
    tag DATE NOT NULL,
    PRIMARY KEY (user_id, woche, art),
    CONSTRAINT ck_spickzettel_art CHECK (art IN ('antworten', 'nachfragen', 'einladen'))
);
CREATE INDEX IF NOT EXISTS idx_spickzettel_haeppchen ON spickzettel (woche, art);

COMMIT;
