-- Vermerke der Einladungskarte zur Rangliste loeschen (#1039)
--
-- rangliste_einladung: je Person und Saison der Vermerk, dass die Einladungskarte zur
-- Rangliste gezeigt wurde (Kennung, Saison). Die Karte, ihr Schalter und ihre Endpunkte
-- gibt es seit 14.12.2026 nicht mehr, niemand schreibt oder liest die Vermerke noch.
-- Damit ist ihr Zweck weg (Art. 17 Abs. 1 lit. a DSGVO). In der Tabelle steht nichts
-- anderes; andere Tabellen fasst das Skript nicht an, auch nicht rangliste_einwilligung.
--
-- Neue Datenbanken brauchen dieses Skript nicht: Dort ist die Tabelle leer. Sie selbst
-- bleibt stehen (Modell, Kennungen umstellen und Kontoloeschung kennen sie weiter).
--
-- Vorhandene Daten: alle Zeilen werden geloescht und nicht nachgetragen. Ein zweiter
-- Lauf aendert nichts.
--
-- Anwenden: siehe README.md in diesem Verzeichnis.

BEGIN;

DELETE FROM rangliste_einladung;

COMMIT;
