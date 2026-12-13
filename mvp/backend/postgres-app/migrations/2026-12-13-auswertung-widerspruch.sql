-- Widerspruch gegen die Admin-Auswertung "Kommen Leute wieder?" (#1019, Jura 13.12.2026)
--
-- Rechtsgrundlage der Auswertung ist Art. 9 Abs. 2 lit. j DSGVO mit § 27 BDSG
-- (Statistik); die Datenschutzerklaerung nennt das Widerspruchsrecht nach Art. 21
-- Abs. 6 DSGVO. Je Kennung eine Zeile mit dem Tag des Eingangs; Konten mit Zeile zaehlen
-- in der Auswertung nicht mit (repositories/dashboard_repository.py).
--
-- Neue Datenbanken brauchen dieses Skript nicht: create_all legt die Tabelle beim
-- Start an. Vorhandene Daten: keine. Ein zweiter Lauf aendert nichts.
--
-- Widerspruch per E-Mail eintragen: die Kennung des Kontos mit dieser Adresse im Realm
-- (bei zwei Kennungen beide), dann:
--   INSERT INTO auswertung_widerspruch (user_id, seit)
--   VALUES ('<kennung>', CURRENT_DATE) ON CONFLICT (user_id) DO NOTHING;
--
-- Loeschen (docs/LOESCHKONZEPT.md): mit dem Konto (person_loeschen.sql).
--
-- Rueckweg: DROP TABLE IF EXISTS auswertung_widerspruch;
--
-- Anwenden: siehe README.md in diesem Verzeichnis.

BEGIN;

CREATE TABLE IF NOT EXISTS auswertung_widerspruch (
    user_id VARCHAR(255) PRIMARY KEY,
    seit DATE NOT NULL
);

COMMIT;
