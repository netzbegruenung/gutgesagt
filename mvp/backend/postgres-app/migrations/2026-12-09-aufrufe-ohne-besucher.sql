-- Seitenaufrufe ohne Besucher (#761, Umbau nach Jura 09.12.2026)
--
-- aufrufe_seiten: je UTC-Tag und Seite ("start", "suche", "thema|<Schluessel>",
-- "beitrag|<ID>") die Zahl der Aufrufe. Kein Tagespseudonym, keine IP-Adresse, keine
-- Kennung. Die Besucher zaehlt der Dienst nicht mehr.
--
-- Neue Datenbanken brauchen dieses Skript nicht: create_all legt aufrufe_seiten beim
-- Start an. Bestehende brauchen es nur fuers Leeren unten.
--
-- Vorhandene Daten: aufrufe_heute (Tagespseudonyme) wird geleert, niemand schreibt
-- mehr hinein. aufrufe_tage bleibt mit den Tageszahlen eines frueheren Probebetriebs
-- (ohne Personenbezug), die Admin-Seite liest sie nicht mehr. Auf Prod war der
-- Schalter aus, dort sind beide leer. Ein zweiter Lauf aendert nichts.
--
-- Anwenden: siehe README.md in diesem Verzeichnis.

BEGIN;

CREATE TABLE IF NOT EXISTS aufrufe_seiten (
    tag DATE NOT NULL,
    seite VARCHAR(200) NOT NULL,
    aufrufe INTEGER NOT NULL,
    PRIMARY KEY (tag, seite)
);

DELETE FROM aufrufe_heute;

COMMIT;
