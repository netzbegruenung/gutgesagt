"""
Update-Mail (domain/update_mail.py) gegen ein echtes PostgreSQL: Nachweis der
Einwilligung, Liste der Eingewilligten, Mindestabstand der Versaende und die Frist des
Nachweises nach dem Widerruf. Wegwerf-Schema aus der Fixture ``datenbank`` von
``test_loeschkommando.py``.
"""

from datetime import datetime, timedelta, timezone

import pytest
from sqlalchemy import text

from domain.update_mail import AKTUELLER_WORTLAUT, WEG_APP, WEG_LINK
from repositories.update_mail_repository import UpdateMailRepository
from tests.integration.test_loeschkommando import datenbank  # noqa: F401

pytestmark = pytest.mark.integration

W = AKTUELLER_WORTLAUT


class TestEinwilligung:
    def test_gibt_antworten_auch_nach_widerruf(self, datenbank):  # noqa: F811
        repo = UpdateMailRepository(datenbank)
        assert repo.gibt_antworten() is False
        repo.antworten("kim-1", False, W, WEG_APP)
        assert repo.gibt_antworten() is True

    def test_nie_gefragt(self, datenbank):  # noqa: F811
        assert UpdateMailRepository(datenbank).lesen("kim-1") is None

    def test_juengste_antwort_gilt_und_alle_bleiben_als_nachweis(
        self, datenbank  # noqa: F811
    ):
        repo = UpdateMailRepository(datenbank)
        repo.antworten("kim-1", True, W, WEG_APP, email_bestaetigt=True)
        repo.antworten("kim-1", True, W, WEG_APP)  # dieselbe: keine neue Zeile
        repo.antworten("kim-1", False, W, WEG_LINK)

        assert repo.lesen("kim-1").eingewilligt is False
        with datenbank.get_session() as c:
            zeilen = c.execute(
                text(
                    "SELECT eingewilligt, weg, email_bestaetigt FROM"
                    " update_mail_einwilligung WHERE user_id = 'kim-1'"
                    " ORDER BY beantwortet_am, id"
                )
            ).all()
        assert sorted(map(tuple, zeilen)) == [
            (False, "link", None),
            (True, "app", True),
        ]

    def test_eingewilligte_nur_mit_juengstem_ja_zu_geltendem_wortlaut(
        self, datenbank  # noqa: F811
    ):
        repo = UpdateMailRepository(datenbank)
        repo.antworten("kim-1", True, W, WEG_APP)
        repo.antworten("bo-2", True, W, WEG_APP)
        repo.antworten("bo-2", False, W, WEG_APP)
        repo.antworten("ali-3", True, "update-mail-alt", WEG_APP)

        assert repo.eingewilligte() == ["kim-1"]
        assert repo.beantwortete() == {"kim-1", "bo-2", "ali-3"}

    def test_nachweis_geht_nach_frist_nur_nach_widerruf(self, datenbank):  # noqa: F811
        repo = UpdateMailRepository(datenbank)
        repo.antworten("kim-1", True, W, WEG_APP)
        repo.antworten("kim-1", False, W, WEG_APP)
        repo.antworten("bo-2", True, W, WEG_APP)

        morgen = datetime.now(timezone.utc) + timedelta(days=1)
        assert repo.nachweise_loeschen_vor(morgen) == 2
        assert repo.lesen("kim-1") is None
        assert repo.lesen("bo-2").eingewilligt is True

        repo.antworten("ali-3", False, W, WEG_APP)
        gestern = datetime.now(timezone.utc) - timedelta(days=1)
        assert repo.nachweise_loeschen_vor(gestern) == 0


class TestVersand:
    def test_zweiter_versand_innerhalb_von_28_tagen_geht_nicht(
        self, datenbank  # noqa: F811
    ):
        repo = UpdateMailRepository(datenbank)
        assert repo.letzter_versand() is None

        erster = repo.versand_beginnen("Gut gesagt-Update: Eins", 28)
        assert erster is not None
        assert repo.versand_beginnen("Gut gesagt-Update: Zwei", 28) is None

        repo.versand_abschliessen(erster, anzahl=5, fehlgeschlagen=1)
        letzter = repo.letzter_versand()
        assert (letzter.betreff, letzter.anzahl, letzter.fehlgeschlagen) == (
            "Gut gesagt-Update: Eins",
            5,
            1,
        )
        assert letzter.laeuft is False

    def test_nach_28_tagen_wieder(self, datenbank):  # noqa: F811
        repo = UpdateMailRepository(datenbank)
        erster = repo.versand_beginnen("Eins", 28)
        with datenbank.get_session() as c:
            c.execute(
                text(
                    "UPDATE update_mail_versand SET versendet_am ="
                    " now() - interval '28 days 1 minute' WHERE id = :id"
                ),
                {"id": erster},
            )
        assert repo.versand_beginnen("Zwei", 28) is not None

    def test_versand_ohne_zugestellte_mail_sperrt_nicht(self, datenbank):  # noqa: F811
        # SMTP falsch eingerichtet: jede Mail scheitert, der naechste Versuch geht gleich
        repo = UpdateMailRepository(datenbank)
        erster = repo.versand_beginnen("Eins", 28)
        repo.versand_abschliessen(erster, anzahl=0, fehlgeschlagen=7)
        assert repo.sperrender_versand() is None
        assert repo.letzter_versand().fehlgeschlagen == 7
        assert repo.versand_beginnen("Zwei", 28) is not None

    def test_abgebrochener_versand_sperrt_nur_mit_gezaehlten_mails(
        self, datenbank  # noqa: F811
    ):
        repo = UpdateMailRepository(datenbank)
        erster = repo.versand_beginnen("Eins", 28)
        with datenbank.get_session() as c:
            c.execute(
                text(
                    "UPDATE update_mail_versand SET versendet_am ="
                    " now() - interval '25 hours' WHERE id = :id"
                ),
                {"id": erster},
            )
        # Laeuft seit 25 Stunden ohne Mail: abgebrochen, sperrt nicht
        assert repo.letzter_versand().abgebrochen is True
        assert repo.sperrender_versand() is None
        # Mit Zwischenstand zaehlt er: Es sind schon Mails raus
        repo.versand_abschliessen(erster, anzahl=3, fehlgeschlagen=0, fertig=False)
        assert repo.sperrender_versand() is not None
        assert repo.versand_beginnen("Zwei", 28) is None

    def test_protokoll_kennt_keine_adressen(self, datenbank):  # noqa: F811
        with datenbank.get_session() as c:
            spalten = set(
                c.execute(
                    text(
                        "SELECT column_name FROM information_schema.columns"
                        " WHERE table_name = 'update_mail_versand'"
                        " AND table_schema = current_schema()"
                    )
                ).scalars()
            )
        assert spalten == {
            "id",
            "versendet_am",
            "betreff",
            "anzahl",
            "fehlgeschlagen",
            "laeuft",
        }
