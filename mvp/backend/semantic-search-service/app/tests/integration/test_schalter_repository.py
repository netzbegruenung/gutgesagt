"""
Admin-Werte der Schalter und ihr Verlauf (#708), gegen ein echtes PostgreSQL.
Wegwerf-Schema aus der Fixture ``datenbank`` von ``test_loeschkommando.py``.
"""

from datetime import date, datetime, timedelta, timezone

import pytest
from sqlalchemy import text

from repositories.schalter_repository import SchalterRepository
from tests.integration.test_loeschkommando import datenbank  # noqa: F401

pytestmark = pytest.mark.integration


def _zahl(datenbank, tabelle):  # noqa: F811
    with datenbank.get_session() as s:
        return s.execute(text(f"SELECT count(*) FROM {tabelle}")).scalar()


class TestSchalterRepository:
    def test_ohne_zeile_kein_admin_wert(self, datenbank):  # noqa: F811
        assert SchalterRepository(datenbank).admin_werte() == {}

    def test_zweimal_setzen_eine_zeile_zwei_im_verlauf(self, datenbank):  # noqa: F811
        repo = SchalterRepository(datenbank)
        repo.setzen("punkte", True, "admin-1")
        repo.setzen("punkte", False, "admin-2")

        assert repo.admin_werte() == {"punkte": False}
        assert _zahl(datenbank, "schalter") == 1
        with datenbank.get_session() as s:
            von = s.execute(text("SELECT geaendert_von FROM schalter")).scalar()
            verlauf = s.execute(
                text("SELECT an, geaendert_von FROM schalter_verlauf ORDER BY an DESC")
            ).all()
        assert von == "admin-2"
        assert [tuple(z) for z in verlauf] == [(True, "admin-1"), (False, "admin-2")]

    def test_mehrere_schalter_getrennt(self, datenbank):  # noqa: F811
        repo = SchalterRepository(datenbank)
        repo.setzen("punkte", True, "admin-1")
        repo.setzen("gepostet", False, "admin-1")

        assert repo.admin_werte() == {"punkte": True, "gepostet": False}

    def test_verlauf_vor_der_grenze_geht_stand_bleibt(self, datenbank):  # noqa: F811
        repo = SchalterRepository(datenbank)
        repo.setzen("punkte", True, "admin-1")
        repo.setzen("punkte", False, "admin-1")
        with datenbank.get_session() as s:
            s.execute(
                text("UPDATE schalter_verlauf SET geaendert_am = :alt WHERE an"),
                {"alt": datetime.now(timezone.utc) - timedelta(days=400)},
            )

        grenze = datetime.now(timezone.utc) - timedelta(days=365)
        assert repo.verlauf_loeschen_vor(grenze) == 1

        assert _zahl(datenbank, "schalter_verlauf") == 1
        assert repo.admin_werte() == {"punkte": False}

    def test_eingeschaltet_am_bleibt_beim_erneuten_an(self, datenbank):  # noqa: F811
        """Der Tag fuer die Datenschutzerklaerung (muster_stimmen) wandert nicht."""
        repo = SchalterRepository(datenbank)
        assert repo.eingeschaltet_am("muster_stimmen") is None
        repo.setzen("muster_stimmen", True, "admin-1")
        alt = datetime.now(timezone.utc) - timedelta(days=3)
        with datenbank.get_session() as s:
            s.execute(text("UPDATE schalter SET geaendert_am = :alt"), {"alt": alt})

        repo.setzen("muster_stimmen", True, "admin-2")

        assert repo.eingeschaltet_am("muster_stimmen") == alt
        assert _zahl(datenbank, "schalter_verlauf") == 2

        repo.setzen("muster_stimmen", False, "admin-1")
        assert repo.eingeschaltet_am("muster_stimmen") is None
        repo.setzen("muster_stimmen", True, "admin-1")
        assert repo.eingeschaltet_am("muster_stimmen") > alt


class TestStufenUndInternListe:
    """Anteils-Schalter: Stufe und Salz je Schalter, an genau bei "an", intern-Liste."""

    def test_stufe_mit_salz_und_an_nur_bei_an(self, datenbank):  # noqa: F811
        repo = SchalterRepository(datenbank)
        repo.stufe_setzen("blockieren", "haelfte", "a" * 32, "admin-1")

        assert repo.stufen()["blockieren"].stufe == "haelfte"
        assert repo.stufen()["blockieren"].salz == "a" * 32
        assert repo.admin_werte() == {"blockieren": False}

        repo.stufe_setzen("blockieren", "an", None, "admin-1")
        assert repo.admin_werte() == {"blockieren": True}
        assert repo.stufen()["blockieren"].salz is None
        with datenbank.get_session() as s:
            verlauf = s.execute(
                text("SELECT stufe FROM schalter_verlauf ORDER BY geaendert_am, an")
            ).scalars()
            assert sorted(verlauf) == ["an", "haelfte"]

    def test_zeile_ohne_stufe_gilt_nach_an(self, datenbank):  # noqa: F811
        with datenbank.get_session() as s:
            s.execute(
                text(
                    "INSERT INTO schalter (name, an, geaendert_am) VALUES"
                    " ('punkte', true, now()), ('gepostet', false, now())"
                )
            )

        stufen = SchalterRepository(datenbank).stufen()
        assert (stufen["punkte"].stufe, stufen["gepostet"].stufe) == ("an", "aus")

    def test_intern_liste(self, datenbank):  # noqa: F811
        repo = SchalterRepository(datenbank)

        assert repo.intern_eintragen("konto-1", "admin-1") is True
        assert repo.intern_eintragen("konto-1", "admin-2") is False
        assert repo.intern_kennungen() == frozenset({"konto-1"})
        assert [k for k, _ in repo.intern_liste()] == ["konto-1"]
        assert repo.intern_austragen("konto-1") is True
        assert repo.intern_austragen("konto-1") is False
        assert repo.intern_kennungen() == frozenset()

    def test_widerspruchsliste(self, datenbank):  # noqa: F811
        repo = SchalterRepository(datenbank)

        assert repo.widerspruch_eintragen("konto-1", date(2026, 12, 18), "admin-1")
        assert not repo.widerspruch_eintragen("konto-1", date(2026, 12, 19), "admin-2")
        assert repo.widerspruch_eintragen("konto-2", date(2026, 12, 17), "admin-1")
        assert repo.widerspruch_kennungen() == frozenset({"konto-1", "konto-2"})
        # Aelteste zuerst; der erste Eingangstag bleibt
        assert repo.widerspruch_liste() == [
            ("konto-2", date(2026, 12, 17)),
            ("konto-1", date(2026, 12, 18)),
        ]
        assert repo.widerspruch_austragen("konto-1") is True
        assert repo.widerspruch_austragen("konto-1") is False
        assert repo.widerspruch_kennungen() == frozenset({"konto-2"})
