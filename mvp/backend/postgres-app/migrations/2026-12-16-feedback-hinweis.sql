-- Feedback-Kategorie "hinweis": "Hinweis geben" an einer Karte (16.12.2026)
--
-- "Hinweis geben" an einer Beitrags- oder Aussagekarte bietet "Fehler oder Idee zur
-- Verbesserung" an: ein Freitext ohne Kontakt, gespeichert als Feedback mit
-- kategorie = 'hinweis' und dem Inhalt, um den es geht (inhalt_id, inhalt_typ), damit
-- Admins ihn in der Feedback-Liste verlinkt sehen. Keine Kennung der Person, keine
-- Meldung im Sinne von Art. 16 DSA. Frist wie Feedback (180 Tage,
-- services/feedback_service.py, docs/LOESCHKONZEPT.md).
--
-- Neue Datenbanken brauchen dieses Skript nicht: create_all legt die Tabelle mit den
-- Spalten an (infrastructure/database/connection.py), und das Skript laeuft dann ohne
-- Wirkung durch. Bestehende Datenbanken brauchen es, denn create_all ergaenzt keine
-- Spalten. Vorhandenes Feedback bleibt ohne Inhalt. Wiederholbar.
--
-- Anwenden: siehe README.md in diesem Verzeichnis.

BEGIN;

ALTER TABLE feedback ADD COLUMN IF NOT EXISTS inhalt_id UUID;
ALTER TABLE feedback ADD COLUMN IF NOT EXISTS inhalt_typ TEXT;

COMMIT;
