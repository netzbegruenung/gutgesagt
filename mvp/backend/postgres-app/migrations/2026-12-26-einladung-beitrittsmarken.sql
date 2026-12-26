-- Beitrittsmarke (GLOSSARY.md "Beitrittsmarke")
--
-- einladung_beitrittsmarken: beim Einloesen einer Einladung mit Team eine Marke, mit der
-- der spaetere Beitritt im angemeldeten Konto nicht ein zweites Mal gezaehlt wird.
-- Nur der Hash der Marke, der Code der Einladung und der letzte Tag der Gueltigkeit:
-- kein Konto, keine Adresse, kein Name, kein Zeitstempel. Geloescht beim Beitritt,
-- abgelaufene vom taeglichen Lauf der Loeschfristen (docs/LOESCHKONZEPT.md).
--
-- Neue Datenbanken brauchen dieses Skript nicht: create_all legt die Tabelle beim
-- Start an, auch in bestehenden Datenbanken, vor dem Einspielen der Migrationen.
-- Das Skript dokumentiert das Schema und laeuft dann ohne Wirkung durch.
-- Vorhandene Daten gibt es keine. Ein aelterer Dienst laesst die Tabelle unbeachtet.
--
-- Anwenden: siehe README.md in diesem Verzeichnis.

BEGIN;

CREATE TABLE IF NOT EXISTS einladung_beitrittsmarken (
    marke_hash VARCHAR(64) NOT NULL,
    code VARCHAR(64) NOT NULL,
    gueltig_bis DATE NOT NULL,
    PRIMARY KEY (marke_hash)
);

COMMIT;
