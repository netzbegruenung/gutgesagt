-- Geuebte Kontern-Haeppchen je Tag und Art (Schalter mehr_auswertung, Standard aus)
--
-- haeppchen_tage: je UTC-Tag und Art nur die Zahl, neben dem Wochenzaehler
-- haeppchen_wochen. Keine Kennung, kein Tipp, keine Adresse. Frist zwoelf Monate nach
-- dem Tag (docs/LOESCHKONZEPT.md), geloescht vom Task der Loeschfristen.
--
-- Neue Datenbanken brauchen dieses Skript nicht: create_all legt die Tabelle beim
-- Start an, auch in bestehenden Datenbanken, vor dem Einspielen der Migrationen.
-- Das Skript dokumentiert das Schema und laeuft dann ohne Wirkung durch.
-- Vorhandene Daten gibt es keine. Ein aelterer Dienst laesst die Tabelle unbeachtet.
--
-- Anwenden: siehe README.md in diesem Verzeichnis.

BEGIN;

CREATE TABLE IF NOT EXISTS haeppchen_tage (
    tag DATE NOT NULL,
    art VARCHAR(20) NOT NULL,
    geuebt INTEGER NOT NULL,
    PRIMARY KEY (tag, art)
);

COMMIT;
