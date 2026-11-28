-- Gesehenes Danke: Stand fuer "Seit deinem letzten Besuch" auf der Startseite (#791,
-- Rundgang 28.11. Fund 8)
--
-- Neben Nutzung, Einwuerfen und Wirkungs-Echo haelt gesehene_nutzung je Kennung fest,
-- wie oft sich andere beim letzten Besuch insgesamt fuer die eigenen Beitraege bedankt
-- hatten; die Startseite nennt nur den Zuwachs. Ein Zaehlerstand, kein Zeitpunkt.
--
-- Nachtragen: nichts. NULL heisst "noch kein Stand": Der naechste Besuch setzt ihn und
-- nennt nichts als neu (die Danke davor stehen schon unter "Meine Beitraege").
--
-- Loeschen: mit der Zeile, docs/LOESCHKONZEPT.md, Schritt 2.
--
-- Rueckweg: ALTER TABLE gesehene_nutzung DROP COLUMN IF EXISTS danke; nur zusammen
-- mit einem Code-Revert, der die Spalte aus dem Modell nimmt.
--
-- Anwenden: siehe README.md in diesem Verzeichnis.

BEGIN;

ALTER TABLE gesehene_nutzung ADD COLUMN IF NOT EXISTS danke INTEGER;

COMMIT;
