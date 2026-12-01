-- Suchrueckmeldung: "Passt nicht zu meiner Suche" / "Nichts Passendes dabei"
--
-- Auf der Ergebnisseite sagt eine Person, auch ohne Konto, dass ein Treffer nicht zu
-- ihrer Suche passt oder nichts Passendes dabei ist. Die Zeile haelt fest, was die
-- Seite gezeigt hat (Suchtext, erkannte Aussage, Themenfilter, die gezeigten Treffer
-- mit Gruppe und Rohscore), den markierten Treffer (NULL: nichts passend), optional
-- einen Freitext bis 300 Zeichen und statt eines Zeitpunkts nur den Tag. Keine
-- Kennung, keine Sitzung, kein Pseudonym, keine Adresse. Admins lesen es in der
-- Liste "Unpassende Treffer"; nach 90 Tagen loescht der taegliche Loeschlauf des
-- Dienstes die Zeile ganz (services/suche_rueckmeldung_service.py,
-- docs/LOESCHKONZEPT.md).
--
-- Neue Datenbanken brauchen dieses Skript nicht: create_all legt die Tabelle beim
-- Start an (infrastructure/database/connection.py), auch in bestehenden Datenbanken,
-- vor dem Einspielen der Migrationen. Das Skript dokumentiert das Schema und laeuft
-- dann ohne Wirkung durch. Rein hinzufuegend, vorhandene Tabellen bleiben unberuehrt.
-- Wiederholbar.
--
-- Anwenden: siehe README.md in diesem Verzeichnis.

BEGIN;

CREATE TABLE IF NOT EXISTS suche_rueckmeldung (
    id UUID NOT NULL,
    suchtext TEXT NOT NULL,
    aussage_id TEXT,
    aussage_text TEXT,
    themenfilter TEXT,
    gezeigte_treffer JSON NOT NULL,
    markierter_treffer TEXT,
    freitext TEXT,
    eingegangen_am DATE NOT NULL,
    erledigt BOOLEAN NOT NULL DEFAULT false,
    PRIMARY KEY (id)
);

CREATE INDEX IF NOT EXISTS idx_suche_rueckmeldung_eingegangen_am
    ON suche_rueckmeldung(eingegangen_am);

COMMIT;
