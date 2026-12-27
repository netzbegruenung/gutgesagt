-- Offene Team-Einladung (GLOSSARY.md "Offene Team-Einladung", ADR 0008)
--
-- offene_team_einladungen: beim Einloesen eines Teamlinks, wenn dabei ein Konto neu
-- angelegt wird, je Konto und Code eine Zeile, damit die App nach der Anmeldung auf jedem
-- Geraet fragen kann, ob die Person ins Team will. Nur Kennung, Code der Einladung und der
-- letzte Tag der Frage: kein Teamname, kein Motiv, keine Adresse, kein Zeitstempel.
-- Geloescht bei der Antwort, mit dem Konto, abgelaufene vom taeglichen Lauf der
-- Loeschfristen (docs/LOESCHKONZEPT.md).
--
-- Neue Datenbanken brauchen dieses Skript nicht: create_all legt die Tabelle beim
-- Start an, auch in bestehenden Datenbanken, vor dem Einspielen der Migrationen.
-- Das Skript dokumentiert das Schema und laeuft dann ohne Wirkung durch.
-- Vorhandene Daten gibt es keine. Ein aelterer Dienst laesst die Tabelle unbeachtet.
--
-- Anwenden: siehe README.md in diesem Verzeichnis.

BEGIN;

CREATE TABLE IF NOT EXISTS offene_team_einladungen (
    konto_kennung VARCHAR(255) NOT NULL,
    code VARCHAR(64) NOT NULL,
    gueltig_bis DATE NOT NULL,
    PRIMARY KEY (konto_kennung, code)
);

COMMIT;
