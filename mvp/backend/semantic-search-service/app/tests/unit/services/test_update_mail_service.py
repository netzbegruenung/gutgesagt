"""
Update-Mail (services/update_mail_service.py, Jura-Akte 09.12.2026): Empfaenger nur mit
Einwilligung und bestaetigter Adresse, Testversand nur an die eigene Adresse,
hoechstens alle 28 Tage, Abmelden ueber das Token, nichts davon mit Adressen im Log.
"""

import logging
from datetime import datetime, timedelta, timezone
from unittest.mock import MagicMock
from uuid import uuid4

import pytest

from core.config import Settings
from domain.update_mail import (
    AKTUELLER_WORTLAUT,
    Inhalt,
    WEG_LINK,
    abmelde_token,
)
from infrastructure.mail.versand import MailNichtVerschickt
from repositories.update_mail_repository import UpdateMailAntwort, Versand
from services.update_mail_service import (
    token_karte_verwerfen,
    AnzahlGeaendert,
    KeineAdresse,
    NichtEingerichtet,
    UpdateMailService,
    ZuFrueh,
)

pytestmark = pytest.mark.unit

GEHEIMNIS = "g" * 40
INHALT = Inhalt(betreff="Drei Neuigkeiten", text="Hallo **alle**")
ADRESSEN = {"kim-1": "kim@example.org", "admin-9": "admin@example.org"}


class Realm:
    def __init__(self, adressen=ADRESSEN):
        self.adressen = adressen
        self.gefragt = []

    def bestaetigte_adressen(self, kennungen):
        kennungen = list(kennungen)
        self.gefragt.append(kennungen)
        return {k: self.adressen[k] for k in kennungen if k in self.adressen}

    def email_bestaetigt(self, kennung):
        return kennung in self.adressen


class Postausgang:
    def __init__(self, fehler_an=()):
        self.mails = []
        self.fehler_an = set(fehler_an)

    def senden(self, mail):
        if mail.an in self.fehler_an:
            raise MailNichtVerschickt("SMTPRecipientsRefused")
        self.mails.append(mail)


def _settings(**extra):
    werte = dict(
        smtp_host="smtp.example.org",
        mail_absender="Gut gesagt <gg@example.org>",
        app_url="https://gutgesagt.example",
        update_mail_geheimnis=GEHEIMNIS,
        update_mail_anschrift="Verein e. V.|Weg 1|12345 Ort",
    )
    werte.update(extra)
    return Settings(**werte)


def _dienst(repo=None, realm=None, post=None, **settings):
    if repo is None:
        repo = MagicMock()
        repo.eingewilligte.return_value = ["kim-1", "bo-2"]
    return UpdateMailService(
        repo,
        Realm() if realm is None else realm,
        Postausgang() if post is None else post,
        _settings(**settings),
    )


class TestEingerichtet:
    def test_alles_da(self):
        assert _dienst().fehlt() == []

    @pytest.mark.parametrize(
        "feld,name",
        [
            ("update_mail_geheimnis", "geheimnis"),
            ("update_mail_anschrift", "anschrift"),
            ("app_url", "app_url"),
        ],
    )
    def test_ohne_einstellung(self, feld, name):
        assert name in _dienst(**{feld: None}).fehlt()

    def test_kurzes_geheimnis_zaehlt_nicht(self):
        assert "geheimnis" in _dienst(update_mail_geheimnis="kurz").fehlt()

    def test_ohne_smtp_und_realm(self):
        dienst = UpdateMailService(MagicMock(), None, None, _settings())
        assert {"smtp", "realm"} <= set(dienst.fehlt())

    def test_versand_ohne_einrichtung_geht_nicht(self):
        with pytest.raises(NichtEingerichtet):
            _dienst(update_mail_anschrift=None).versand_vorbereiten(INHALT, 1)


class TestEmpfaenger:
    def test_nur_mit_einwilligung_und_bestaetigter_adresse(self):
        realm = Realm()
        dienst = _dienst(realm=realm)
        # bo-2 hat eingewilligt, aber keine bestaetigte Adresse; admin-9 nicht eingewilligt
        assert dienst.empfaenger() == {"kim-1": "kim@example.org"}
        assert realm.gefragt == [["kim-1", "bo-2"]]


class TestTestversand:
    def test_nur_an_die_eigene_adresse(self):
        post = Postausgang()
        _dienst(post=post).testversand("admin-9", INHALT)
        [mail] = post.mails
        assert mail.an == "admin@example.org"
        assert mail.betreff == "[Test] Gut gesagt-Update: Drei Neuigkeiten"

    def test_ohne_bestaetigte_eigene_adresse(self):
        with pytest.raises(KeineAdresse):
            _dienst().testversand("niemand-0", INHALT)


class TestVersand:
    def _repo(self, beginnen=True):
        repo = MagicMock()
        repo.eingewilligte.return_value = ["kim-1", "bo-2"]
        repo.versand_beginnen.return_value = uuid4() if beginnen else None
        repo.sperrender_versand.return_value = (
            None
            if beginnen
            else Versand(
                versendet_am=datetime.now(timezone.utc) - timedelta(days=3),
                betreff="Alt",
                anzahl=4,
                fehlgeschlagen=0,
                laeuft=False,
            )
        )
        repo.lesen.return_value = UpdateMailAntwort(
            eingewilligt=True,
            wortlaut=AKTUELLER_WORTLAUT,
            beantwortet_am=datetime.now(timezone.utc),
        )
        return repo

    def test_bestaetigte_zahl_muss_stimmen(self):
        repo = self._repo()
        with pytest.raises(AnzahlGeaendert) as fehler:
            _dienst(repo=repo).versand_vorbereiten(INHALT, 5)
        assert fehler.value.anzahl == 1
        repo.versand_beginnen.assert_not_called()

    def test_zu_frueh(self):
        repo = self._repo(beginnen=False)
        with pytest.raises(ZuFrueh) as fehler:
            _dienst(repo=repo).versand_vorbereiten(INHALT, 1)
        erwartet = repo.sperrender_versand.return_value.versendet_am + timedelta(
            days=28
        )
        assert fehler.value.ab == erwartet
        # Erst die Sperre, ohne den Realm zu fragen
        repo.eingewilligte.assert_not_called()
        repo.versand_beginnen.assert_not_called()

    def test_zu_frueh_beim_beginnen_trotz_freier_anzeige(self):
        # Zwei Klicks zugleich: die Tabellensperre entscheidet
        repo = self._repo()
        repo.versand_beginnen.return_value = None
        with pytest.raises(ZuFrueh):
            _dienst(repo=repo).versand_vorbereiten(INHALT, 1)

    def test_widerruf_waehrend_des_versands_wird_beachtet(self):
        repo = self._repo()
        realm = Realm({**ADRESSEN, "bo-2": "bo@example.org"})
        post = Postausgang()
        dienst = _dienst(repo=repo, realm=realm, post=post)
        vorbereitet = dienst.versand_vorbereiten(INHALT, 2)
        nein = UpdateMailAntwort(
            eingewilligt=False,
            wortlaut=AKTUELLER_WORTLAUT,
            beantwortet_am=datetime.now(timezone.utc),
        )
        repo.lesen.side_effect = lambda k: (
            nein if k == "bo-2" else repo.lesen.return_value
        )
        dienst.versenden(vorbereitet)
        assert [m.an for m in post.mails] == ["kim@example.org"]
        repo.versand_abschliessen.assert_called_once_with(vorbereitet.versand_id, 1, 0)

    def test_zwischenstand_zaehlt_mit(self, monkeypatch):
        import domain.update_mail as um_modul

        monkeypatch.setattr(um_modul, "ZWISCHENSTAND_ALLE", 2)
        repo = self._repo()
        realm = Realm({**ADRESSEN, "bo-2": "bo@example.org"})
        dienst = _dienst(repo=repo, realm=realm, post=Postausgang())
        vorbereitet = dienst.versand_vorbereiten(INHALT, 2)
        dienst.versenden(vorbereitet)
        assert repo.versand_abschliessen.call_args_list[0].kwargs == {"fertig": False}
        assert repo.versand_abschliessen.call_args_list[-1].args == (
            vorbereitet.versand_id,
            2,
            0,
        )

    def test_versand_an_alle_mit_abmeldelink_und_kopfzeilen(self, caplog):
        repo = self._repo()
        post = Postausgang()
        dienst = _dienst(repo=repo, post=post)
        vorbereitet = dienst.versand_vorbereiten(INHALT, 1)
        with caplog.at_level(logging.DEBUG):
            dienst.versenden(vorbereitet)

        [mail] = post.mails
        token = abmelde_token("kim-1", GEHEIMNIS)
        assert mail.an == "kim@example.org"
        assert mail.absender_name == "Netzbegrünung e.V. / Gut gesagt"
        assert f"#t={token}" in mail.text and f"#t={token}" in mail.html
        kopf = dict(mail.kopfzeilen)
        assert kopf["List-Unsubscribe"] == (
            f"<https://gutgesagt.example/api/v1/update-mail/abbestellen?t={token}>"
        )
        assert kopf["List-Unsubscribe-Post"] == "List-Unsubscribe=One-Click"
        # Keine Kennung und kein Tracking in den Links
        assert "kim-1" not in mail.html and "kim-1" not in mail.text
        repo.versand_abschliessen.assert_called_once_with(vorbereitet.versand_id, 1, 0)
        # Nie eine Adresse im Log
        assert "@example.org" not in caplog.text

    def test_fehlschlaege_werden_gezaehlt_nicht_genannt(self, caplog):
        repo = self._repo()
        realm = Realm({**ADRESSEN, "bo-2": "bo@example.org"})
        post = Postausgang(fehler_an={"bo@example.org"})
        dienst = _dienst(repo=repo, realm=realm, post=post)
        vorbereitet = dienst.versand_vorbereiten(INHALT, 2)
        with caplog.at_level(logging.DEBUG):
            dienst.versenden(vorbereitet)
        repo.versand_abschliessen.assert_called_once_with(vorbereitet.versand_id, 1, 1)
        assert "bo@example.org" not in caplog.text and "bo-2" not in caplog.text


class TestAbbestellen:
    @pytest.fixture(autouse=True)
    def _frische_karte(self):
        token_karte_verwerfen()
        yield
        token_karte_verwerfen()

    def _repo(self):
        repo = MagicMock()
        repo.beantwortete.return_value = {"kim-1", "bo-2"}
        antworten = {
            "kim-1": UpdateMailAntwort(
                eingewilligt=True,
                wortlaut=AKTUELLER_WORTLAUT,
                beantwortet_am=datetime.now(timezone.utc),
            ),
            "bo-2": UpdateMailAntwort(
                eingewilligt=False,
                wortlaut=AKTUELLER_WORTLAUT,
                beantwortet_am=datetime.now(timezone.utc),
            ),
        }
        repo.lesen.side_effect = antworten.get
        return repo

    def test_token_meldet_ab(self):
        repo = self._repo()
        assert _dienst(repo=repo).abbestellen(abmelde_token("kim-1", GEHEIMNIS))
        repo.antworten.assert_called_once_with(
            "kim-1", False, AKTUELLER_WORTLAUT, WEG_LINK
        )

    def test_schon_abgemeldet_ist_auch_ok(self):
        repo = self._repo()
        assert _dienst(repo=repo).abbestellen(abmelde_token("bo-2", GEHEIMNIS))
        repo.antworten.assert_not_called()

    def test_fremdes_token(self):
        repo = self._repo()
        assert not _dienst(repo=repo).abbestellen(abmelde_token("kim-1", "x" * 40))
        assert not _dienst(repo=repo).abbestellen("unsinn")
        repo.antworten.assert_not_called()

    def test_geratene_tokens_kosten_keine_neue_rechnung(self):
        repo = self._repo()
        dienst = _dienst(repo=repo)
        for i in range(20):
            assert not dienst.abbestellen("v1." + ("A" * 42) + str(i % 10))
        assert repo.beantwortete.call_count == 1

    def test_neue_einwilligung_baut_die_karte_neu(self):
        repo = self._repo()
        dienst = _dienst(repo=repo)
        assert not dienst.abbestellen(abmelde_token("neu-3", GEHEIMNIS))
        repo.beantwortete.return_value = {"kim-1", "bo-2", "neu-3"}
        token_karte_verwerfen()
        assert dienst.abbestellen(abmelde_token("neu-3", GEHEIMNIS))

    def test_get_fuehrt_zur_seite_mit_token_hinter_raute(self):
        token = abmelde_token("kim-1", GEHEIMNIS)
        assert _dienst().abbestellen_seite(token) == (
            f"https://gutgesagt.example/update-mail/abbestellen#t={token}"
        )
        assert _dienst().abbestellen_seite("<script>") == (
            "https://gutgesagt.example/update-mail/abbestellen"
        )

    def test_ohne_geheimnis_geht_kein_token(self):
        repo = self._repo()
        dienst = _dienst(repo=repo, update_mail_geheimnis=None)
        assert not dienst.abbestellen(abmelde_token("kim-1", GEHEIMNIS))


class TestVorschau:
    def test_bilder_als_data_url_und_fuss(self):
        from domain.update_mail import Bild

        png = b"\x89PNG\r\n\x1a\n0000"
        inhalt = Inhalt("X", "![Neu](bild1)", (Bild("bild1", "image/png", png),))
        vorschau = _dienst().vorschau(inhalt)
        assert 'src="data:image/png;base64,' in vorschau.html
        assert "Weg 1" in vorschau.html

    def test_vorschau_ohne_anschrift_sagt_was_fehlt(self):
        vorschau = _dienst(update_mail_anschrift=None).vorschau(INHALT)
        assert "SEMANTIC_SEARCH_UPDATE_MAIL_ANSCHRIFT" in vorschau.html
