-- Kontern-Haeppchen der Woche (Schalter haeppchen)
--
-- haeppchen: je Woche (ihr Montag, Europe/Berlin) und Art (antworten, nachfragen,
-- einladen) hoechstens ein Uebungs-Haeppchen, das ein Admin pflegt; erscheinen darf es
-- erst, wenn ein Admin es freigegeben hat (freigegeben), jede Aenderung macht es wieder
-- zum Entwurf
-- (mvp/backend/semantic-search-service/app/services/haeppchen_service.py). Nur der
-- Inhalt als JSON und der Zeitpunkt der letzten Aenderung; nichts zur Person, weder wer
-- es gepflegt noch wer es geuebt hat.
--
-- haeppchen_wochen (#935): je Woche und Art nur die Zahl der geuebten Haeppchen, fuer die
-- Admin-Bilanz; keine Kennung, kein Tipp, keine Richtigkeit.
--
-- Neue Datenbanken brauchen dieses Skript nicht: create_all legt die Tabelle beim
-- Start an, auch in bestehenden Datenbanken, vor dem Einspielen der Migrationen. Das
-- Skript dokumentiert das Schema und laeuft dann ohne Wirkung durch.
--
-- Rueckweg: Die Tabellen stehen fuer sich, kein anderer Teil des Schemas verweist auf
-- sie. Ein aelterer Dienst ignoriert sie; wer sie loswerden will, loescht nur die
-- Tabellen haeppchen und haeppchen_wochen.
--
-- Anwenden: siehe README.md in diesem Verzeichnis.

BEGIN;

CREATE TABLE IF NOT EXISTS haeppchen (
    woche DATE NOT NULL,
    art VARCHAR(20) NOT NULL,
    inhalt JSON NOT NULL,
    geaendert_am TIMESTAMP WITH TIME ZONE NOT NULL,
    freigegeben BOOLEAN NOT NULL DEFAULT false,
    PRIMARY KEY (woche, art),
    CONSTRAINT ck_haeppchen_art CHECK (art IN ('antworten', 'nachfragen', 'einladen')),
    CONSTRAINT ck_haeppchen_montag CHECK (EXTRACT(ISODOW FROM woche) = 1)
);

-- Fuer Datenbanken, in denen haeppchen schon ohne Freigabe-Spalte steht (fruehere
-- Testlaeufe dieses Zweigs); create_all ergaenzt keine Spalten
ALTER TABLE haeppchen ADD COLUMN IF NOT EXISTS freigegeben BOOLEAN NOT NULL DEFAULT false;

CREATE TABLE IF NOT EXISTS haeppchen_wochen (
    woche DATE NOT NULL,
    art VARCHAR(20) NOT NULL,
    geuebt INTEGER NOT NULL,
    PRIMARY KEY (woche, art)
);

COMMIT;
