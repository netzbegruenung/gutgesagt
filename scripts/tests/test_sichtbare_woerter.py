"""Die Prüfung auf alte Wörter in sichtbaren Texten (Wörterbuch 13.12.2026): was zählt, was nicht."""

import sichtbare_woerter as sw


def texte_html(vorlage):
    return " | ".join(t for _, t in sw.vorlage_texte(vorlage))


def texte_ts(quelle):
    return " | ".join(t for _, t in sw.ts_texte(quelle))


def test_html_zaehlt_text_und_sichtbare_attribute():
    vorlage = '<button aria-label="Fangkorb filtern" title="Mehr">Einwerfen</button>'
    gefunden = texte_html(vorlage)
    assert "Fangkorb filtern" in gefunden
    assert "Einwerfen" in gefunden


def test_html_ueberspringt_code_kommentare_und_steuerung():
    vorlage = (
        "<!-- Fangkorb im Kommentar -->"
        '<a class="fangkorb-knopf" routerLink="/fangkorb" data-testid="einwurf" (click)="einwerfen()"'
        ' [class.einwurf]="x">'
        "@if (einwurf.status === 'offen') { Weiter }</a>"
    )
    gefunden = texte_html(vorlage)
    assert "angkorb" not in gefunden
    assert "inwurf" not in gefunden
    assert "Weiter" in gefunden


def test_html_nimmt_aus_bindungen_nur_texte_fuer_menschen():
    vorlage = "<p>{{ typ === 'kommentar' ? 'Neuer Einwurf' : 'Satz' }}</p>"
    gefunden = texte_html(vorlage)
    assert "Neuer Einwurf" in gefunden
    assert "kommentar" not in gefunden


def test_ts_ueberspringt_logs_schluessel_und_kommentare():
    quelle = (
        "// Der Fangkorb im Kommentar\n"
        "this.logger.error('Fangkorb konnte nicht geladen werden', e);\n"
        "const tab = 'destillieren';\n"
        "this.ansage = 'Fangkorb wieder geladen.';\n"
    )
    gefunden = texte_ts(quelle)
    assert gefunden == "Fangkorb wieder geladen."


def test_ts_liest_texte_in_platzhaltern():
    quelle = "return `${n} ${n === 1 ? 'Einwurf' : 'Einwürfe'}`;"
    assert "Einwurf" in texte_ts(quelle)


def test_ts_liest_inline_vorlagen_wie_html():
    quelle = "@Component({ template: `<span aria-label=\"Fangkorb\">{{ x }}</span>`, styles: [`.fangkorb { color: red; }`] })"
    gefunden = texte_ts(quelle)
    assert gefunden == "Fangkorb"


def test_frei_gilt_nur_fuer_die_genannte_regel(tmp_path, monkeypatch):
    app = tmp_path / "mvp/frontend/gutgesagt-frontend/src"
    (app / "app/formular").mkdir(parents=True)
    (app / "app/formular/f.component.html").write_text("<h2>Kommentar</h2><p>Fangkorb</p>", encoding="utf-8")
    liste = tmp_path / "liste.txt"
    liste.write_text(
        "kommentar: (?<![a-zäöüß])kommentar(?!spalte) -> Antwort\nfangkorb: fangkorb -> Fundstücke\n"
        "frei mvp/frontend/gutgesagt-frontend/src/app/formular/: kommentar\n",
        encoding="utf-8",
    )
    monkeypatch.setattr(sw, "ROOT", tmp_path)
    monkeypatch.setattr(sw, "APP", app)
    monkeypatch.setattr(sw, "LIST", liste)
    rules, frei = sw.load()
    woerter = [wort for _, _, wort, _, _ in sw.treffer(rules, frei)]
    assert woerter == ["Fangkorb"]


def test_die_app_ist_sauber():
    rules, frei = sw.load()
    assert list(sw.treffer(rules, frei)) == []
