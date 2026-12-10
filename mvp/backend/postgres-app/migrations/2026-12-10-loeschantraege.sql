-- Loeschantraege: Konto loeschen in der App (GLOSSARY.md "Loeschantrag")
--
-- Je Person hoechstens ein Antrag: Kennung, wann beantragt und bis wann ein Admin den
-- Ablauf des Loeschkonzepts ausfuehrt (ein Monat, Art. 12 Abs. 3 DSGVO). Ist er
-- ausgefuehrt ("Erledigt" oder mvp/scripts/manual/person_loeschen.sql), bleibt die Zeile
-- ohne Kennung mit erledigt_am als Nachweis, 365 Tage lang (docs/LOESCHKONZEPT.md).
--
-- Neue Datenbanken brauchen dieses Skript nicht: create_all legt die Tabelle beim
-- Start an, auch in bestehenden Datenbanken, vor dem Einspielen der Migrationen.
-- Ein zweiter Lauf aendert nichts.
--
-- Anwenden: siehe README.md in diesem Verzeichnis.

BEGIN;

CREATE TABLE IF NOT EXISTS loeschantraege (
    id UUID NOT NULL,
    user_id VARCHAR(255),
    beantragt_am TIMESTAMP WITH TIME ZONE NOT NULL,
    frist TIMESTAMP WITH TIME ZONE NOT NULL,
    erledigt_am TIMESTAMP WITH TIME ZONE,
    PRIMARY KEY (id),
    UNIQUE (user_id)
);

-- Datenbanken, in denen create_all die Tabelle vor dem Nachweis angelegt hat
ALTER TABLE loeschantraege ADD COLUMN IF NOT EXISTS erledigt_am TIMESTAMP WITH TIME ZONE;
ALTER TABLE loeschantraege ALTER COLUMN user_id DROP NOT NULL;

COMMIT;
