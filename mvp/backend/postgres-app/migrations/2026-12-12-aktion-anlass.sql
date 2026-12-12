-- Aktionen: Anlass-Titel je Tag (GLOSSARY.md "Aktion (frueher Saal-Spruch)", v1.1.2)
--
-- saal_sprueche bekommt die Spalte anlass_titel, etwa "Eis am Windrad" mit einem Emoji
-- davor: An ihrem eigenen Tag heisst die Karte auf der Startseite dann "Heute im Netz:
-- <anlass_titel>" statt "Aussage der Woche:". Hoechstens ein Emoji und 30 Zeichen Text,
-- geprueft in services/saal_spruch_service.py (anlass_bereinigen); die Spalte fasst 40.
-- Nur oeffentlicher Text, nichts zur Person.
--
-- Neue Datenbanken brauchen das Skript nicht: create_all legt die Tabelle mit der Spalte an.
-- Bestehende Eintraege bleiben ohne Anlass (NULL) und zeigen weiter "Aussage der Woche:".
-- Ein zweiter Lauf aendert nichts.
--
-- Rueckweg: Ein aelterer Dienst liest die Spalte nicht und schreibt sie nicht; sie stoert
-- ihn nicht.
--
-- Anwenden: siehe README.md in diesem Verzeichnis.

BEGIN;

ALTER TABLE saal_sprueche ADD COLUMN IF NOT EXISTS anlass_titel VARCHAR(40);

COMMIT;
