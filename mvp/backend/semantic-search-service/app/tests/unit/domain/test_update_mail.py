"""
Update-Mail (Jura-Akte 09.12.2026): Wortlaut, Abmelde-Token und die Mail selbst, ohne
Datenbank, Realm und SMTP.
"""

import pytest

from domain import update_mail as um
from domain.update_mail import (
    Bild,
    Fuss,
    Inhalt,
    UngueltigerInhalt,
    abmelde_token,
    kennung_zum_token,
    rendern,
)

pytestmark = pytest.mark.unit

GEHEIMNIS = "x" * 40
FUSS = Fuss(
    anschrift=("Netzbegrünung e. V.", "Beispielweg 1", "12345 Beispielstadt"),
    app_url="https://gutgesagt.example/",
)
PNG = b"\x89PNG\r\n\x1a\n" + b"0" * 20


def test_wortlaut_wie_vorgeschlagen():
    text = um.WORTLAUTE[um.AKTUELLER_WORTLAUT]
    assert text.startswith("Ich möchte höchstens alle vier Wochen eine Mail")
    assert "„Datenschutz-Einstellungen“" in text
    assert "über den Link in jeder Mail abbestellen" in text
    assert um.AKTUELLER_WORTLAUT in um.GELTENDE_WORTLAUTE


def test_mindestabstand_28_tage():
    assert um.MINDESTABSTAND_TAGE == 28


class TestToken:
    def test_ohne_kennung_im_klartext(self):
        token = abmelde_token("kim-1234-abcd", GEHEIMNIS)
        assert "kim" not in token and "1234" not in token
        assert um.token_form_gueltig(token)

    def test_findet_die_kennung(self):
        token = abmelde_token("bo-2", GEHEIMNIS)
        assert kennung_zum_token(token, ["kim-1", "bo-2"], GEHEIMNIS) == "bo-2"

    def test_anderes_geheimnis_passt_nicht(self):
        token = abmelde_token("bo-2", "y" * 40)
        assert kennung_zum_token(token, ["kim-1", "bo-2"], GEHEIMNIS) is None

    @pytest.mark.parametrize("falsch", ["", "bo-2", "v1.abc", "v2." + "a" * 43, None])
    def test_kaputtes_token(self, falsch):
        assert kennung_zum_token(falsch, ["bo-2"], GEHEIMNIS) is None

    def test_link_traegt_token_hinter_raute(self):
        link = um.abbestellen_link("https://g.example/", "v1.TOKEN")
        assert link == "https://g.example/update-mail/abbestellen#t=v1.TOKEN"

    def test_list_unsubscribe_one_click(self):
        kopf = dict(um.abbestellen_kopf("https://g.example", "v1.T"))
        assert kopf["List-Unsubscribe"] == (
            "<https://g.example/api/v1/update-mail/abbestellen?t=v1.T>"
        )
        assert kopf["List-Unsubscribe-Post"] == "List-Unsubscribe=One-Click"

    def test_geheimnis_braucht_32_zeichen(self):
        assert not um.geheimnis_gueltig("kurz")
        assert not um.geheimnis_gueltig(None)
        assert um.geheimnis_gueltig(GEHEIMNIS)


class TestPruefen:
    def test_betreff_und_text_pflicht(self):
        with pytest.raises(UngueltigerInhalt):
            um.pruefen(Inhalt(betreff=" ", text="x"))
        with pytest.raises(UngueltigerInhalt):
            um.pruefen(Inhalt(betreff="Neu", text="  "))

    def test_bild_braucht_beschreibung(self):
        inhalt = Inhalt("Neu", "![](bild1)", (Bild("bild1", "image/png", PNG),))
        with pytest.raises(UngueltigerInhalt, match="Beschreibung"):
            um.pruefen(inhalt)

    def test_bild_muss_angehaengt_sein(self):
        with pytest.raises(UngueltigerInhalt, match="nicht angehängt"):
            um.pruefen(Inhalt("Neu", "![Ein Bild](bild2)"))

    def test_nur_png_und_jpeg(self):
        gif = Bild("bild1", "image/png", b"GIF89a....")
        with pytest.raises(UngueltigerInhalt, match="PNG oder JPEG"):
            um.pruefen(Inhalt("Neu", "![x](bild1)", (gif,)))

    def test_bild_hoechstens_1_mb(self):
        gross = Bild("bild1", "image/png", PNG + b"0" * um.BILD_BYTES_MAX)
        with pytest.raises(UngueltigerInhalt, match="200 KB"):
            um.pruefen(Inhalt("Neu", "![x](bild1)", (gross,)))

    def test_links_nur_https(self):
        with pytest.raises(UngueltigerInhalt, match="https"):
            um.pruefen(Inhalt("Neu", "[hier](http://example.org)"))
        with pytest.raises(UngueltigerInhalt, match="https"):
            um.pruefen(Inhalt("Neu", "[hier](javascript:alert(1))"))


class TestRendern:
    def _mail(self, text="Hallo", token="v1.TOKEN", bilder=()):
        return rendern(Inhalt("Drei Neuigkeiten", text, bilder), FUSS, token)

    def test_betreff_als_update_erkennbar(self):
        assert self._mail().betreff == "Gut gesagt-Update: Drei Neuigkeiten"
        doppelt = rendern(Inhalt("Gut gesagt-Update: X", "t"), FUSS, None)
        assert doppelt.betreff == "Gut gesagt-Update: X"

    def test_testmail_ist_markiert(self):
        mail = rendern(Inhalt("X", "t"), FUSS, None, test=True)
        assert mail.betreff == "[Test] Gut gesagt-Update: X"

    def test_fuss_mit_anschrift_impressum_dse_und_grund(self):
        mail = self._mail()
        for teil in (mail.html, mail.text):
            assert "Beispielweg 1" in teil
            assert "https://gutgesagt.example/impressum" in teil
            assert "https://gutgesagt.example/datenschutz" in teil
            assert um.FUSS_GRUND in teil
            assert "update-mail/abbestellen#t=v1.TOKEN" in teil

    def test_kein_html_aus_dem_text(self):
        mail = self._mail('<script>x</script> <img src="https://t.example/p.gif">')
        assert "<script>" not in mail.html
        assert '<img src="https://t' not in mail.html

    def test_markdown(self):
        mail = self._mail(
            "## Neu\n\n**Fett** und *schräg* mit [Link](https://a.example/x?y=1)\n\n- eins\n- zwei"
        )
        assert '<h2 style="' in mail.html and ">Neu</h2>" in mail.html
        assert "<strong>Fett</strong>" in mail.html
        assert "<em>schräg</em>" in mail.html
        assert 'href="https://a.example/x?y=1"' in mail.html
        assert "<li" in mail.html and "zwei</li>" in mail.html
        assert "Link (https://a.example/x?y=1)" in mail.text
        assert "- eins\n- zwei" in mail.text

    def test_bilder_eingebettet_mit_beschreibung(self):
        bild = Bild("bild1", "image/png", PNG)
        mail = self._mail("![Die neue Startseite](bild1)", bilder=(bild,))
        assert 'src="cid:bild1"' in mail.html
        assert 'alt="Die neue Startseite"' in mail.html
        assert mail.bilder == (bild,)
        assert "[Bild: Die neue Startseite]" in mail.text
        # Nichts wird von aussen nachgeladen
        assert 'src="http' not in mail.html

    def test_nicht_eingebundenes_bild_geht_nicht_mit(self):
        bild = Bild("bild1", "image/png", PNG)
        assert self._mail("ohne Bild", bilder=(bild,)).bilder == ()

    def test_vorschau_mit_eigenen_bildquellen(self):
        bild = Bild("bild1", "image/png", PNG)
        mail = rendern(
            Inhalt("X", "![B](bild1)", (bild,)),
            FUSS,
            None,
            bildquellen={"bild1": "data:image/png;base64,AAA"},
        )
        assert 'src="data:image/png;base64,AAA"' in mail.html
        assert 'update-mail/abbestellen"' in mail.html

    def test_html_hat_sprache_und_titel(self):
        mail = self._mail()
        assert '<html lang="de">' in mail.html
        assert "<h1" in mail.html and "Drei Neuigkeiten</h1>" in mail.html


def test_anschrift_aus_konfiguration():
    assert um.anschrift_zeilen("Verein e. V.| Weg 1 |12345 Ort") == (
        "Verein e. V.",
        "Weg 1",
        "12345 Ort",
    )
    assert um.anschrift_zeilen(None) == ()
