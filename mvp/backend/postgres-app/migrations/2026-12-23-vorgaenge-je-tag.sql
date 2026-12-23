-- Vorgangszaehler (GLOSSARY.md "Vorgangszähler")
--
-- vorgaenge_je_tag: je UTC-Tag, Vorgang und Stufe aus der festen Liste in
-- services/vorgaenge_service.py nur die Zahl, gezaehlt am Server aus Abrufen, die die App
-- ohnehin macht. Keine Kennung, kein Konto, keine Adresse, kein Code. Frist zwoelf Monate
-- nach dem Tag (docs/LOESCHKONZEPT.md), geloescht vom Task der Loeschfristen.
--
-- Neue Datenbanken brauchen dieses Skript nicht: create_all legt die Tabelle beim
-- Start an, auch in bestehenden Datenbanken, vor dem Einspielen der Migrationen.
-- Das Skript dokumentiert das Schema und laeuft dann ohne Wirkung durch.
-- Vorhandene Daten gibt es keine. Ein aelterer Dienst laesst die Tabelle unbeachtet.
--
-- Anwenden: siehe README.md in diesem Verzeichnis.

BEGIN;

CREATE TABLE IF NOT EXISTS vorgaenge_je_tag (
    tag DATE NOT NULL,
    vorgang VARCHAR(20) NOT NULL,
    stufe VARCHAR(20) NOT NULL,
    anzahl INTEGER NOT NULL,
    PRIMARY KEY (tag, vorgang, stufe)
);

COMMIT;
