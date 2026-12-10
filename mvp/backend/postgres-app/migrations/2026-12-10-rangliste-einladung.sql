-- Einladungskarte zur Rangliste (Schalter rangliste_einladung_karte, 10.12.2026)
--
-- rangliste_einladung: je Person und Saison eine Zeile, sobald die Karte gezeigt wurde.
-- Nur die Kennung und die Kennung der laufenden Saison (UUID als Text), kein Zeitpunkt,
-- keine Antwort. Heute zaehlt jede Zeile (die Karte kommt einmal); die Saison steht
-- dabei, damit eine spaetere Fassung je Saison einladen kann, ohne neues Schema.
-- Geloescht wird mit dem Konto (docs/LOESCHKONZEPT.md, Schritt 2).
--
-- Neue Datenbanken brauchen dieses Skript nicht: create_all legt die Tabelle beim
-- Start an, auch in bestehenden Datenbanken, vor dem Einspielen der Migrationen.
-- Das Skript dokumentiert das Schema und laeuft dann ohne Wirkung durch.
-- Vorhandene Daten gibt es keine.
--
-- Rueckweg: Die Tabelle steht fuer sich, kein anderer Teil des Schemas verweist auf
-- sie. Ein aelterer Dienst ignoriert sie; DROP TABLE nimmt nur die Merker mit (die
-- Karte kaeme dann bei eingeschaltetem Schalter noch einmal).
--
-- Anwenden: siehe README.md in diesem Verzeichnis.

BEGIN;

CREATE TABLE IF NOT EXISTS rangliste_einladung (
    user_id VARCHAR(255) NOT NULL,
    saison VARCHAR(64) NOT NULL,
    PRIMARY KEY (user_id, saison)
);

COMMIT;
