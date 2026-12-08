-- Kontern-Haeppchen der Woche (Schalter haeppchen)
--
-- haeppchen: je Woche (ihr Montag, Europe/Berlin) und Art (antworten, nachfragen,
-- einladen) hoechstens ein Uebungs-Haeppchen, das ein Admin pflegt
-- (mvp/backend/semantic-search-service/app/services/haeppchen_service.py). Nur der
-- Inhalt als JSON und der Zeitpunkt der letzten Aenderung; nichts zur Person, weder wer
-- es gepflegt noch wer es geuebt hat.
--
-- Neue Datenbanken brauchen dieses Skript nicht: create_all legt die Tabelle beim
-- Start an, auch in bestehenden Datenbanken, vor dem Einspielen der Migrationen. Das
-- Skript dokumentiert das Schema und laeuft dann ohne Wirkung durch.
--
-- Rueckweg: Die Tabelle steht fuer sich, kein anderer Teil des Schemas verweist auf
-- sie. Ein aelterer Dienst ignoriert sie; wer sie loswerden will, loescht nur die
-- Tabelle haeppchen.
--
-- Anwenden: siehe README.md in diesem Verzeichnis.

BEGIN;

CREATE TABLE IF NOT EXISTS haeppchen (
    woche DATE NOT NULL,
    art VARCHAR(20) NOT NULL,
    inhalt JSON NOT NULL,
    geaendert_am TIMESTAMP WITH TIME ZONE NOT NULL,
    PRIMARY KEY (woche, art),
    CONSTRAINT ck_haeppchen_art CHECK (art IN ('antworten', 'nachfragen', 'einladen')),
    CONSTRAINT ck_haeppchen_montag CHECK (EXTRACT(ISODOW FROM woche) = 1)
);

COMMIT;
