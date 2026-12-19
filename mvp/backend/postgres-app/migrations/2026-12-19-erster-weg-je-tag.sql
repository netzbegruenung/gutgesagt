-- Erster Weg je Kampagnenwort und Tag (GLOSSARY.md "Erster Weg", "Kampagnenwort")
--
-- erster_weg_je_tag: je Kampagnenwort aus der Positivliste (SEMANTIC_SEARCH_K_WOERTER),
-- UTC-Tag und erstem Schritt (perle_finden, perle_ueben, perle_mitschreiben, gesucht,
-- kopiert, gepostet) nur die Zahl, wie oft eine mit ?k=<wort> geoeffnete Seite mit
-- diesem Schritt begann. Keine Kennung, kein Konto, keine Adresse, kein Beitrag, kein
-- Suchtext. Frist zwoelf Monate nach dem Tag (docs/LOESCHKONZEPT.md), geloescht vom
-- Task der Loeschfristen. Schalter k_erster_weg, Standard aus.
--
-- Neue Datenbanken brauchen dieses Skript nicht: create_all legt die Tabelle beim
-- Start an, auch in bestehenden Datenbanken, vor dem Einspielen der Migrationen.
-- Das Skript dokumentiert das Schema und laeuft dann ohne Wirkung durch.
-- Vorhandene Daten gibt es keine.
--
-- Anwenden: siehe README.md in diesem Verzeichnis.

BEGIN;

CREATE TABLE IF NOT EXISTS erster_weg_je_tag (
    k VARCHAR(20) NOT NULL,
    tag DATE NOT NULL,
    schritt VARCHAR(20) NOT NULL,
    anzahl INTEGER NOT NULL,
    PRIMARY KEY (k, tag, schritt)
);

COMMIT;
