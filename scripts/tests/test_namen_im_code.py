"""scripts/namen_im_code.py: Vornamen von Beteiligten in neuen Zeilen (alle Namen hier erfunden)."""

import namen_im_code
import pytest

UEBER = '<img alt="Berta Beispiel"><h3>Berta Beispiel</h3><h3>Die Idee</h3><img alt="Ein Screenshot">'
PERSONEN = namen_im_code.people(
    {"Alwine Muster", "Alwine Probe", "renovate Bot", "kuerzel"}, UEBER
)


def test_people_aus_autoren_und_portraets():
    assert PERSONEN == {
        ("Alwine", "Muster"),
        ("Alwine", "Probe"),
        ("Berta", "Beispiel"),
    }


def gemeldet(zeile, pfad="a.ts"):
    return list(
        namen_im_code.hits([(pfad, 7, zeile)], namen_im_code.build_pattern(PERSONEN))
    )


@pytest.mark.parametrize(
    "zeile",
    [
        "// Alwine 22.12.2026: Knopf links",
        "// Entscheidung Berta",
        "// Alwines Wunsch",
        "// (Alwine Probe 3.12.2026)",
        "// Berta Beispiel, 3.12.",
    ],
)
def test_hits_vorname_im_kommentar(zeile):
    assert gemeldet(zeile) == [("a.ts", 7)]


@pytest.mark.parametrize(
    "zeile",
    [
        "// Maintainer 22.12.2026: Knopf links",
        "// Jura 19.12.: Stand 22.12.",
        "Copyright Alwine Muster und Alwine Probe",
        "const Bertarium = 1;",
        "// Berta  name-ok",
    ],
)
def test_hits_ohne_fehlalarm(zeile):
    assert gemeldet(zeile) == []


def test_hits_geaenderte_zeile_mit_altem_namen():
    muster = namen_im_code.build_pattern(PERSONEN)
    zeilen = [("a.ts", 7, "// Berta: neuer Text")]
    assert not list(namen_im_code.hits(zeilen, muster, {"a.ts": "// Berta: alt"}))
    assert list(namen_im_code.hits(zeilen, muster, {"a.ts": "// Alwine: alt"}))
    assert list(namen_im_code.hits(zeilen, muster, {"b.ts": "// Berta: alt"}))


def test_hits_verschobene_zeile_auch_aus_anderer_datei():
    muster = namen_im_code.build_pattern(PERSONEN)
    zeilen = [("neu.ts", 7, "    // Berta: Knopf links")]
    entfernt = {"alt.ts": "// vorher\n// Berta: Knopf links\n"}
    assert not list(namen_im_code.hits(zeilen, muster, entfernt))
    geaendert = [("neu.ts", 7, "// Berta: Knopf rechts")]
    assert list(namen_im_code.hits(geaendert, muster, entfernt))


def test_portraits_der_echten_seite_gefunden():
    seite = namen_im_code.ROOT / namen_im_code.ABOUT / "about.component.html"
    assert namen_im_code.portraits(seite.read_text(encoding="utf-8"))


def test_hits_ueber_seite_ausgenommen():
    assert gemeldet("<p>Berta</p>", namen_im_code.ABOUT + "about.component.html") == []


def test_main_nennt_den_namen_nicht(monkeypatch, capsys):
    monkeypatch.setattr(namen_im_code, "people", lambda autoren, ueber: PERSONEN)
    monkeypatch.setattr(
        namen_im_code, "added_lines", lambda args: [("a.ts", 7, "// Berta 1.2.")]
    )
    monkeypatch.setattr(
        namen_im_code.subprocess, "run", lambda *a, **k: type("L", (), {"stdout": ""})
    )
    monkeypatch.setattr("sys.argv", ["namen_im_code.py", "--staged"])
    assert namen_im_code.main() == 1
    aus = capsys.readouterr().out
    assert "a.ts:7" in aus and "Berta" not in aus
