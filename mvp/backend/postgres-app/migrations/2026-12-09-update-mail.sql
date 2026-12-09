-- Update-Mail (Schalter update_mail, Jura-Akte 09.12.2026)
--
-- update_mail_einwilligung: je Antwort auf die Einwilligung "Neuigkeiten per Mail" eine
-- Zeile: ob eingewilligt, die Kennung des Wortlauts
-- (mvp/backend/semantic-search-service/app/domain/update_mail.py), wann, auf welchem Weg
-- ("app" oder "link" fuer den Abmeldelink) und ob die Adresse des Kontos im Realm beim
-- Einwilligen bestaetigt war (leer: Realm nicht erreichbar). Es gilt die juengste Zeile
-- einer Kennung. Die Adresse steht nie hier; der Versand liest sie aus dem Realm.
-- Geloescht wird mit dem Konto (docs/LOESCHKONZEPT.md, Schritt 2) und drei Jahre nach
-- dem Widerruf (Fristenlauf).
--
-- update_mail_versand: je Versand Zeitpunkt, Betreff und Anzahlen, keine Adressen und
-- keine Kennungen. Der juengste Zeitpunkt sperrt den naechsten Versand fuer 28 Tage.
--
-- Neue Datenbanken brauchen dieses Skript nicht: create_all legt die Tabellen beim
-- Start an, auch in bestehenden Datenbanken, vor dem Einspielen der Migrationen.
-- Das Skript dokumentiert das Schema und laeuft dann ohne Wirkung durch.
-- Vorhandene Daten gibt es keine.
--
-- Rueckweg: Beide Tabellen stehen fuer sich, kein anderer Teil des Schemas verweist
-- auf sie. Ein aelterer Dienst ignoriert sie; DROP TABLE nimmt alle Antworten samt
-- Nachweis und das Protokoll mit.
--
-- Anwenden: siehe README.md in diesem Verzeichnis.

BEGIN;

CREATE TABLE IF NOT EXISTS update_mail_einwilligung (
    id UUID NOT NULL,
    user_id VARCHAR(255) NOT NULL,
    eingewilligt BOOLEAN NOT NULL,
    wortlaut VARCHAR(64) NOT NULL,
    beantwortet_am TIMESTAMP WITH TIME ZONE NOT NULL,
    weg VARCHAR(16) NOT NULL,
    email_bestaetigt BOOLEAN,
    PRIMARY KEY (id)
);
CREATE INDEX IF NOT EXISTS idx_update_mail_einwilligung_user
    ON update_mail_einwilligung (user_id, beantwortet_am);

CREATE TABLE IF NOT EXISTS update_mail_versand (
    id UUID NOT NULL,
    versendet_am TIMESTAMP WITH TIME ZONE NOT NULL,
    betreff VARCHAR(200) NOT NULL,
    anzahl INTEGER NOT NULL,
    fehlgeschlagen INTEGER NOT NULL,
    laeuft BOOLEAN NOT NULL,
    PRIMARY KEY (id)
);

COMMIT;
