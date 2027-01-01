"""
mvp/scripts/manual/person_loeschen.sql ohne Datenbank: Die Pflichtvariable
``pruefung`` steht vor dem ersten Loeschen, und die Anleitung uebergibt sie. Das
Verhalten gegen PostgreSQL prueft app/tests/integration/test_eigene_inhalte.py.
"""

from pathlib import Path

WURZEL = Path(__file__).resolve().parents[2]
SKRIPT = WURZEL / "mvp" / "scripts" / "manual" / "person_loeschen.sql"


def _ohne_kommentare() -> str:
    zeilen = SKRIPT.read_text(encoding="utf-8").splitlines()
    return "\n".join(z for z in zeilen if not z.startswith("--"))


def test_pruefung_in_der_transaktion_vor_dem_ersten_loeschen():
    skript = _ohne_kommentare()

    beginn = skript.index("BEGIN;")
    pruefung = skript.index("INSERT INTO loeschung_pruefung")
    assert beginn < pruefung < skript.index("DELETE FROM")
    assert skript.index("\\if :{?pruefung}") < beginn


def test_vermerk_nimmt_die_erklaerte_pruefung():
    assert "current_date, 'konto', :'pruefung'," in _ohne_kommentare()


def test_loeschkonzept_uebergibt_die_pruefung():
    text = (WURZEL / "docs" / "LOESCHKONZEPT.md").read_text(encoding="utf-8")

    aufruf = text[: text.index("< person_loeschen.sql")].rsplit("docker exec", 1)[1]
    assert '-v pruefung="$PRUEFUNG"' in aufruf
