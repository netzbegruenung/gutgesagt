-- Loeschantraege: Konto loeschen in der App (GLOSSARY.md "Loeschantrag")
--
-- Je Person hoechstens ein Antrag: Kennung, wann beantragt und bis wann ein Admin den
-- Ablauf des Loeschkonzepts ausfuehrt (ein Monat, Art. 12 Abs. 3 DSGVO). Ist er
-- ausgefuehrt, loescht der Admin die Zeile mit ("Erledigt"); mit dem Konto geht sie
-- ohnehin (mvp/scripts/manual/person_loeschen.sql, docs/LOESCHKONZEPT.md).
--
-- Neue Datenbanken brauchen dieses Skript nicht: create_all legt die Tabelle beim
-- Start an, auch in bestehenden Datenbanken, vor dem Einspielen der Migrationen.
-- Ein zweiter Lauf aendert nichts.
--
-- Anwenden: siehe README.md in diesem Verzeichnis.

BEGIN;

CREATE TABLE IF NOT EXISTS loeschantraege (
    id UUID NOT NULL,
    user_id VARCHAR(255) NOT NULL,
    beantragt_am TIMESTAMP WITH TIME ZONE NOT NULL,
    frist TIMESTAMP WITH TIME ZONE NOT NULL,
    PRIMARY KEY (id),
    UNIQUE (user_id)
);

COMMIT;
