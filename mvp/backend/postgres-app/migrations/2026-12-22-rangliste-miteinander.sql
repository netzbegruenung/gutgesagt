-- Rangliste miteinander (Schalter rangliste_klein, rangliste_team, herausforderung)
--
-- rangliste_freigaben: Einwilligung zur kleinen Rangliste und zu Herausforderungen, je
-- Person und Art eine Zeile, erst mit dem ersten Ja; geht mit dem Konto
-- (mvp/scripts/manual/person_loeschen.sql).
-- team_rangliste_freigaben: Einwilligung zur Rangliste im Team, je Mitgliedschaft eine
-- Zeile, dazu ein Zufallsname nur fuer dieses Team; geht von selbst mit der
-- Mitgliedschaft.
-- herausforderungen: wer wen fuer eine Woche herausgefordert hat; geht mit dem Ende der
-- Woche, mit dem Nein und mit dem Konto einer der beiden.
--
-- Neue Datenbanken brauchen dieses Skript nicht: create_all legt die Tabellen beim
-- Start an, auch in bestehenden Datenbanken.
--
-- Vorhandene Daten: keine.
--
-- Anwenden: siehe README.md in diesem Verzeichnis.

BEGIN;

CREATE TABLE IF NOT EXISTS rangliste_freigaben (
    user_id VARCHAR(255) NOT NULL,
    art VARCHAR(20) NOT NULL,
    ja BOOLEAN NOT NULL,
    wortlaut VARCHAR(64) NOT NULL,
    zugestimmt_am TIMESTAMP WITH TIME ZONE NOT NULL,
    zurueckgenommen_am TIMESTAMP WITH TIME ZONE,
    adresse UUID NOT NULL,
    PRIMARY KEY (user_id, art),
    CONSTRAINT uq_rangliste_freigaben_adresse UNIQUE (adresse)
);

CREATE TABLE IF NOT EXISTS team_rangliste_freigaben (
    mitgliedschaft_id UUID NOT NULL,
    ja BOOLEAN NOT NULL,
    wortlaut VARCHAR(64) NOT NULL,
    zugestimmt_am TIMESTAMP WITH TIME ZONE NOT NULL,
    zurueckgenommen_am TIMESTAMP WITH TIME ZONE,
    name VARCHAR(64),
    PRIMARY KEY (mitgliedschaft_id),
    FOREIGN KEY (mitgliedschaft_id) REFERENCES team_mitgliedschaften (id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS herausforderungen (
    id UUID NOT NULL,
    von VARCHAR(255) NOT NULL,
    an VARCHAR(255) NOT NULL,
    woche DATE NOT NULL,
    thema VARCHAR(64) NOT NULL,
    fragen VARCHAR(36)[] NOT NULL,
    erstellt_am TIMESTAMP WITH TIME ZONE NOT NULL,
    angenommen_am TIMESTAMP WITH TIME ZONE,
    abgelehnt_am TIMESTAMP WITH TIME ZONE,
    PRIMARY KEY (id),
    CONSTRAINT uq_herausforderungen_paar_woche UNIQUE (von, an, woche)
);

CREATE INDEX IF NOT EXISTS idx_herausforderungen_an ON herausforderungen (an);

COMMIT;
