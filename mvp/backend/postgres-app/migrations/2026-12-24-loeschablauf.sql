-- Selbstbedienung beim Loeschablauf (Widerruf und Konto loeschen)
--
-- loesch_bestaetigungen: je Kennung und Anlass, dass die Person ihre Texte gesehen und
-- dem Stehenbleiben des Rests zugestimmt hat; geht mit dem Konto
-- (mvp/scripts/manual/person_loeschen.sql).
-- loesch_admin_zaehler: Zahl der von Admins an einem offenen Auftrag geloeschten Texte.
-- loesch_vermerke: Vermerk ohne Kennung (Tag, Anlass, bestaetigt oder von Hand, Zahl),
-- ein Jahr. Ueber den Loeschauftrag desselben Tages kann er zuordenbar sein; beide werden
-- nach 365 Tagen geloescht.
--
-- Neue Datenbanken brauchen dieses Skript nicht: create_all legt die Tabellen beim
-- Start an, auch in bestehenden Datenbanken.
--
-- Vorhandene Daten: keine. Vor diesem Stand gestellte Auftraege haben keine
-- Bestaetigung, sie werden von Hand durchgesehen.
--
-- Anwenden: siehe README.md in diesem Verzeichnis.

BEGIN;

CREATE TABLE IF NOT EXISTS loesch_bestaetigungen (
    user_id VARCHAR(255) NOT NULL,
    anlass VARCHAR(16) NOT NULL,
    fassung VARCHAR(32),
    bestaetigt_am TIMESTAMPTZ,
    geloescht INTEGER NOT NULL DEFAULT 0,
    behalten INTEGER NOT NULL DEFAULT 0,
    stand JSON,
    PRIMARY KEY (user_id, anlass)
);

CREATE TABLE IF NOT EXISTS loesch_admin_zaehler (
    auftrag_id UUID PRIMARY KEY,
    geloescht INTEGER NOT NULL DEFAULT 0
);

CREATE TABLE IF NOT EXISTS loesch_vermerke (
    id UUID PRIMARY KEY,
    tag DATE NOT NULL,
    anlass VARCHAR(16) NOT NULL,
    art VARCHAR(16) NOT NULL,
    geloescht INTEGER NOT NULL
);

COMMIT;
